import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, reloadMcpEnv } from './env.mjs';
import { readKnowledgeDocs } from './knowledge.mjs';
import { getMcpConfigStatus, runRealMcpAudit } from './mcp.mjs';
import { getAmoraStatus, normalizeWebhookPayload, syncAmoraTasks } from './amora.mjs';
import { createAiSettingsStore } from './ai-settings.mjs';
import { createTicketExecutor } from './executor.mjs';
import { createSkillsStore } from './skills.mjs';
import { createWorkflowStore } from './store.mjs';
import { createAppDatabase } from './storage.mjs';
import {
  SECURITY_HEADERS,
  SESSION_COOKIE_NAME,
  authorizeApiRequest,
  buildSessionCookieHeader,
  createLoginThrottle,
  createRateLimiter,
  createSessionToken,
  getAuthConfig,
  parseCookies,
  resolveCorsOrigin,
  resolveMasterKey,
  shouldUseSecureCookie,
  verifyAuthCredentials,
  verifySessionToken,
} from './security.mjs';
import {
  cleanupTicketWorktrees,
  commitTicketBranch,
  getTicketDiffSnapshot,
  mergeTicketWorktreeToBase,
  resolveAppRepoPath,
  resolveTicketWorkDir,
  runRepoQaVerification,
} from './repo-tools.mjs';
import { APP_CATALOG, OWNER_LABEL, STAGE_INFO, findApp, formatIndoDateShort, roleKeyForApp } from '../src/workflow.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

loadEnv(rootDir);

const PORT = Number(process.env.WORKER_PORT || 3001);
const WORKER_HOST = (process.env.WORKER_HOST || '127.0.0.1').trim();
const internalApiToken = crypto.randomBytes(24).toString('hex');
const defaultDb = createAppDatabase(rootDir);
const defaultStore = createWorkflowStore(rootDir, { db: defaultDb });
const defaultAiStore = createAiSettingsStore(rootDir, { db: defaultDb });
const defaultSkillsStore = createSkillsStore(rootDir);
const defaultExecutor = createTicketExecutor(rootDir, defaultAiStore, {
  skillsStore: defaultSkillsStore,
  internalToken: internalApiToken,
});
defaultAiStore
  .getAccountStatus?.(false)
  .then((acct) => {
    if (acct?.signedIn) {
      defaultAiStore.getModels(false).catch(() => undefined);
      defaultAiStore.getQuota(false).catch(() => undefined);
    }
  })
  .catch(() => undefined);

export function createDeskCoordinator() {
  let lastUiSeenAt = 0;
  let phases = {};
  const pendingActors = new Map();
  const waiters = new Map();

  const resolveFor = (actorKey) => {
    const set = waiters.get(actorKey);
    if (!set) return;
    for (const done of [...set]) done();
  };

  return {
    markUiActive: () => {
      lastUiSeenAt = Date.now();
    },
    isUiActive: (maxAgeMs = 8000) => lastUiSeenAt > 0 && Date.now() - lastUiSeenAt < maxAgeMs,
    getPhases: () => ({ ...phases }),
    getPendingActors: () => {
      const now = Date.now();
      return [...pendingActors.entries()].filter(([, exp]) => exp > now).map(([k]) => k);
    },
    updatePhases: (nextPhases) => {
      lastUiSeenAt = Date.now();
      if (nextPhases && typeof nextPhases === 'object') {
        for (const [k, v] of Object.entries(nextPhases)) {
          if (typeof v === 'string') {
            phases[k] = v;
            if (v === 'ready') resolveFor(k);
          }
        }
      }
      return { ...phases };
    },
    invalidateActor: (actorKey) => {
      if (actorKey) phases[actorKey] = 'walking_to_desk';
    },
    waitForReady: (actorKey, timeoutMs = 6500) => {
      if (!actorKey || !lastUiSeenAt || Date.now() - lastUiSeenAt >= 8000) return Promise.resolve();
      if (phases[actorKey] === 'ready') return Promise.resolve();
      return new Promise((resolve) => {
        pendingActors.set(actorKey, Date.now() + timeoutMs + 500);
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          pendingActors.delete(actorKey);
          const set = waiters.get(actorKey);
          if (set) {
            set.delete(finish);
            if (set.size === 0) waiters.delete(actorKey);
          }
          resolve();
        };
        const timer = setTimeout(finish, timeoutMs);
        let set = waiters.get(actorKey);
        if (!set) {
          set = new Set();
          waiters.set(actorKey, set);
        }
        set.add(finish);
      });
    },
  };
}

const defaultCoordinator = createDeskCoordinator();

const sendJson = (req, res, status, data, extraHeaders = {}) => {
  const corsOrigin = resolveCorsOrigin(req, process.env);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    ...SECURITY_HEADERS,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Api-Token,X-Webhook-Secret',
    ...extraHeaders,
  };
  if (corsOrigin) headers['Access-Control-Allow-Origin'] = corsOrigin;
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
};

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function resolveSafeStaticFile(distDir, pathname) {
  let decoded = '';
  try {
    decoded = decodeURIComponent(pathname || '/');
  } catch {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  if (rel.includes('\0')) return null;
  const distRoot = path.resolve(distDir);
  const candidate = path.resolve(distRoot, rel || 'index.html');
  if (candidate !== distRoot && !candidate.startsWith(`${distRoot}${path.sep}`)) {
    return null;
  }
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  if (!path.extname(rel)) {
    const fallbackHtml = path.join(distRoot, 'index.html');
    if (fs.existsSync(fallbackHtml)) return fallbackHtml;
  }
  return null;
}

// Wrapper kompatibel agar seluruh handler memakai sendJson dengan guard CORS & header keamanan.
const makeJsonResponder = (req) => (res, status, data, extraHeaders) => sendJson(req, res, status, data, extraHeaders);

const readBody = (req) => {
  if (typeof req.__rawBody === 'string') {
    if (!req.__rawBody.trim()) return Promise.resolve({});
    try {
      return Promise.resolve(JSON.parse(req.__rawBody));
    } catch {
      return Promise.reject(new Error('Body JSON tidak valid'));
    }
  }
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error('Payload terlalu besar'));
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Body JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
};

async function executeAudit(targetStore, appKey = 'inventori') {
  reloadMcpEnv(rootDir);
  const mcpResult = await runRealMcpAudit(process.env, appKey);
  if (mcpResult.ok) {
    const now = new Date();
    const reportedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const reportedDate = formatIndoDateShort(now);
    const count = mcpResult.totalCount ?? mcpResult.details.reduce((s, d) => s + d.jumlah, 0);
    const next = targetStore.auditAnomalies({
      pdam: mcpResult.pdam,
      appKey: mcpResult.appKey,
      count,
      reportedAt,
      reportedDate,
      details: mcpResult.details,
      summary: `[MCP Live: ${mcpResult.liveSources.join(', ')}] ${mcpResult.details.map((d) => `${d.jumlah} ${d.judul}`).join('; ')}`,
    });
    return { state: next, mode: 'mcp_live', mcp: mcpResult };
  }
  return { state: targetStore.get(), mode: 'error', mcp: mcpResult };
}

export function createApiHandler(opts = {}) {
  const ownDb = opts.dbPath ? createAppDatabase(rootDir, { dbPath: opts.dbPath }) : null;
  const db = opts.db ?? ownDb ?? (!opts.stateFile && !opts.aiStore ? defaultDb : null);
  const masterKey = db?.masterKey ?? opts.masterKey ?? resolveMasterKey(rootDir);
  const internalToken = opts.internalToken ?? internalApiToken;
  const distDir = opts.distDir ?? path.join(rootDir, 'dist');
  const store = opts.stateFile ? createWorkflowStore(rootDir, { stateFile: opts.stateFile, db }) : db && db !== defaultDb ? createWorkflowStore(rootDir, { db }) : defaultStore;
  const aiStore = opts.aiStore ?? (db && db !== defaultDb ? createAiSettingsStore(rootDir, { db }) : defaultAiStore);
  const skillsStore = opts.skillsStore ?? defaultSkillsStore;
  const executor = opts.executor ?? defaultExecutor;
  const coordinator = opts.coordinator ?? createDeskCoordinator();
  const rateLimiter = opts.rateLimiter ?? createRateLimiter({ maxRequests: 180, windowMs: 60_000 });
  const loginThrottle = opts.loginThrottle ?? createLoginThrottle();
  return async (req, res) => {
    const json = makeJsonResponder(req);
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const p = url.pathname;
    if (req.method === 'OPTIONS') {
      const origin = String(req.headers?.origin || '').trim();
      if (origin && !resolveCorsOrigin(req, process.env)) {
        return json(res, 403, { ok: false, error: 'Origin tidak diizinkan oleh CORS policy.' });
      }
      return json(res, 204, {});
    }

    if (!p.startsWith('/api/')) {
      if ((req.method === 'GET' || req.method === 'HEAD') && fs.existsSync(distDir)) {
        const filePath = resolveSafeStaticFile(distDir, p);
        if (filePath) {
          const ext = path.extname(filePath).toLowerCase();
          const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
          const cacheCtrl = ext === '.html' ? 'no-store' : 'public, max-age=3600';
          res.writeHead(200, {
            'Content-Type': mime,
            'Cache-Control': cacheCtrl,
            ...SECURITY_HEADERS,
          });
          if (req.method === 'HEAD') return res.end();
          return res.end(fs.readFileSync(filePath));
        }
      }
      return json(res, 404, { error: `Halaman/endpoint tidak ditemukan: ${p}` });
    }

    const auth = authorizeApiRequest(req, p, process.env, { masterKey, internalToken });
    if (!auth.ok) {
      db?.logSecurityEvent?.('http', 'auth_denied', `${auth.status} ${req.method} ${p}`);
      return json(res, auth.status, { ok: false, error: auth.error });
    }

    if (req.method && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
      const clientKey = req.socket?.remoteAddress || 'local';
      const rl = rateLimiter.check(clientKey);
      if (!rl.allowed) {
        db?.logSecurityEvent?.('http', 'rate_limited', `${clientKey} ${p}`);
        return json(res, 429, { ok: false, error: 'Terlalu banyak permintaan mutasi. Coba lagi sebentar.' });
      }
    }

    try {
      if (req.method === 'GET' && p === '/api/auth/session') {
        const cfg = getAuthConfig(process.env);
        const cookies = parseCookies(req);
        const sess = cfg.enabled
          ? verifySessionToken(cookies[SESSION_COOKIE_NAME], masterKey)
          : { valid: true, username: 'operator', expiresAt: null };
        return json(res, 200, {
          ok: true,
          authRequired: cfg.enabled,
          authenticated: !cfg.enabled || Boolean(sess.valid),
          usernameRequired: cfg.usernameRequired,
          username: sess.valid ? sess.username : null,
          expiresAt: sess.expiresAt || null,
        });
      }

      if (req.method === 'POST' && p === '/api/auth/login') {
        const clientKey = req.socket?.remoteAddress || 'local';
        const lockState = loginThrottle.isLocked(clientKey);
        if (lockState.locked) {
          return json(res, 429, {
            ok: false,
            locked: true,
            retryAfterSec: lockState.retryAfterSec,
            error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${lockState.retryAfterSec} detik.`,
          });
        }
        const body = await readBody(req);
        const ver = verifyAuthCredentials(body.username, body.password ?? body.token, process.env);
        if (!ver.ok) {
          const fail = loginThrottle.recordFailure(clientKey);
          db?.logSecurityEvent?.('auth', fail.locked ? 'login_locked' : 'login_failed', clientKey);
          return json(res, fail.locked ? 429 : 401, {
            ok: false,
            locked: fail.locked,
            remainingAttempts: fail.remainingAttempts,
            retryAfterSec: fail.retryAfterSec,
            error: fail.locked
              ? `Terlalu banyak percobaan salah. Login dikunci sementara ${fail.retryAfterSec} detik.`
              : `${ver.error} (Sisa ${fail.remainingAttempts} percobaan)`,
          });
        }
        loginThrottle.reset(clientKey);
        const cfg = getAuthConfig(process.env);
        const issued = createSessionToken({ username: ver.username, ttlMs: cfg.sessionTtlMs, masterKey });
        const cookieHeader = buildSessionCookieHeader({
          token: issued.token,
          maxAgeSec: Math.floor(cfg.sessionTtlMs / 1000),
          secure: shouldUseSecureCookie(req, process.env),
        });
        db?.logSecurityEvent?.('auth', 'login_success', `${ver.username} @ ${clientKey}`);
        return json(
          res,
          200,
          {
            ok: true,
            authRequired: cfg.enabled,
            authenticated: true,
            usernameRequired: cfg.usernameRequired,
            username: ver.username,
            expiresAt: issued.expiresAt,
          },
          { 'Set-Cookie': cookieHeader },
        );
      }

      if (req.method === 'POST' && p === '/api/auth/logout') {
        const cookieHeader = buildSessionCookieHeader({
          token: '',
          maxAgeSec: 0,
          secure: shouldUseSecureCookie(req, process.env),
        });
        db?.logSecurityEvent?.('auth', 'session_logout', req.socket?.remoteAddress || 'local');
        return json(
          res,
          200,
          { ok: true, authenticated: false },
          { 'Set-Cookie': cookieHeader },
        );
      }

      if (req.method === 'GET' && p === '/api/health') {
        reloadMcpEnv(rootDir);
        const authCfg = getAuthConfig(process.env);
        return json(res, 200, {
          ok: true,
          mode: 'tahap_2_worker',
          amora: getAmoraStatus(process.env),
          mcp: getMcpConfigStatus(process.env),
          skills: skillsStore.getSummary(),
          knowledgeCount: readKnowledgeDocs(rootDir).length,
          auditDailyTime: process.env.AUDIT_DAILY_TIME || '09:00',
          security: {
            sqliteWal: Boolean(db),
            journalMode: db?.getJournalMode?.() || 'json',
            encryption: 'aes-256-gcm',
            authEnabled: authCfg.enabled,
          },
        });
      }

      if (req.method === 'GET' && p === '/api/security/status') {
        const authCfg = getAuthConfig(process.env);
        return json(res, 200, {
          ok: true,
          sqliteWal: Boolean(db),
          journalMode: db?.getJournalMode?.() || 'json',
          dbFile: db ? path.basename(db.dbPath) : null,
          encryption: 'aes-256-gcm',
          corsRestricted: !(process.env.ALLOWED_ORIGINS || '').includes('*'),
          authEnabled: authCfg.enabled,
          usernameRequired: authCfg.usernameRequired,
          recentEvents: db?.listSecurityEvents?.(15) || [],
        });
      }

      if (req.method === 'GET' && p === '/api/state') {
        if (url.searchParams.get('ui') === '1') coordinator.markUiActive();
        const execStatus = executor.getStatus();
        if (execStatus.status === 'running') executor.refreshRepo?.().catch(() => undefined);
        aiStore.getQuota(false).catch(() => undefined);
        return json(res, 200, {
          state: store.get(),
          integrations: {
            amora: getAmoraStatus(process.env),
            mcp: getMcpConfigStatus(process.env),
            skills: skillsStore.getSummary(),
          },
          execution: execStatus,
          ai: aiStore.get(),
          pendingActors: coordinator.getPendingActors(),
        });
      }

      if (req.method === 'POST' && p === '/api/actors/desk-status') {
        const body = await readBody(req);
        return json(res, 200, { ok: true, phases: coordinator.updatePhases(body.phases) });
      }

      if (req.method === 'GET' && p === '/api/ai/settings') {
        const refreshQuota = url.searchParams.get('refresh') === '1';
        const refreshModels = url.searchParams.get('models') === '1';
        const acct = await (aiStore.getAccountStatus?.(refreshQuota) ?? Promise.resolve(aiStore.get().account));
        const curSession = aiStore.get().loginSession;
        const canFetch = Boolean(acct?.signedIn) && !curSession?.active;
        const [models] = canFetch
          ? await Promise.all([aiStore.getModels(refreshModels), aiStore.getQuota(refreshQuota)])
          : [[]];
        return json(res, 200, { ok: true, ai: aiStore.get(), models });
      }

      if (req.method === 'POST' && p === '/api/ai/settings') {
        const body = await readBody(req);
        return json(res, 200, { ok: true, ai: aiStore.updateSettings(body) });
      }

      if (req.method === 'GET' && p === '/api/ai/accounts') {
        const ai = aiStore.get();
        return json(res, 200, {
          ok: true,
          accounts: ai.accounts || [],
          activeAccountId: ai.activeAccountId || null,
          autoSwap: ai.autoSwap || null,
          ai,
        });
      }

      if (req.method === 'POST' && p === '/api/ai/accounts') {
        const body = await readBody(req);
        const out = aiStore.upsertAccount?.(body) ?? { ok: false, error: 'Pool akun belum didukung.', ai: aiStore.get() };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'DELETE' && p === '/api/ai/accounts') {
        const id = url.searchParams.get('id') || '';
        const out = aiStore.deleteAccount?.(id) ?? { ok: false, error: 'Pool akun belum didukung.', ai: aiStore.get() };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/accounts/activate') {
        const body = await readBody(req);
        executor.stopExecution?.();
        const out = await (aiStore.activateAccount?.(body.id, { mode: body.mode }) ?? {
          ok: false,
          error: 'Pool akun belum didukung.',
          ai: aiStore.get(),
        });
        const models = out.ai?.account?.signedIn && !out.ai?.loginSession?.active ? await aiStore.getModels(false) : [];
        return json(res, out.ok ? 200 : 400, { ...out, models });
      }

      if (req.method === 'POST' && p === '/api/ai/accounts/auto-swap') {
        const body = await readBody(req);
        const ai = aiStore.updateAutoSwap?.(body) ?? aiStore.get();
        return json(res, 200, { ok: true, autoSwap: ai.autoSwap, ai });
      }

      if (req.method === 'POST' && p === '/api/ai/account/login') {
        const body = await readBody(req);
        executor.stopExecution?.();
        const out = await (aiStore.startLogin?.({ mode: body.mode, switchAccount: Boolean(body.switchAccount) }) ?? {
          ok: false,
          error: 'Fitur login belum tersedia.',
          ai: aiStore.get(),
        });
        const models = out.ai?.account?.signedIn && !out.ai?.loginSession?.active ? await aiStore.getModels(false) : [];
        return json(res, out.ok ? 200 : 400, { ...out, models });
      }

      if (req.method === 'POST' && p === '/api/ai/account/code') {
        const body = await readBody(req);
        const out = await (aiStore.submitLoginCode?.(body.code) ?? {
          ok: false,
          error: 'Fitur login kode belum tersedia.',
          ai: aiStore.get(),
        });
        const models = out.ai?.account?.signedIn && !out.ai?.loginSession?.active ? await aiStore.getModels(true) : [];
        return json(res, out.ok ? 200 : 400, { ...out, models });
      }

      if (req.method === 'POST' && p === '/api/ai/account/login/cancel') {
        const ai = aiStore.cancelLogin?.() ?? aiStore.get();
        return json(res, 200, { ok: true, ai, models: [] });
      }

      if (req.method === 'POST' && p === '/api/ai/account/logout') {
        executor.stopExecution?.();
        db?.logSecurityEvent?.('auth', 'account_logout', 'Logout akun Antigravity');
        const out = await (aiStore.logoutAccount?.() ?? {
          ok: false,
          error: 'Fitur logout belum tersedia.',
          ai: aiStore.get(),
        });
        return json(res, out.ok ? 200 : 400, { ...out, models: [] });
      }

      if (req.method === 'GET' && p === '/api/knowledge') {
        return json(res, 200, {
          docs: readKnowledgeDocs(rootDir),
        });
      }

      if (req.method === 'GET' && p === '/api/skills') {
        return json(res, 200, {
          ok: true,
          skillsDir: 'skills',
          summary: skillsStore.getSummary(),
          skills: skillsStore.list(),
        });
      }

      if (req.method === 'POST' && p === '/api/skills') {
        const body = await readBody(req);
        const out = skillsStore.create(body);
        if (!out.ok) return json(res, out.status || 400, out);
        return json(res, 201, {
          ok: true,
          skill: out.skill,
          summary: skillsStore.getSummary(),
          skills: skillsStore.list(),
        });
      }

      if (req.method === 'PUT' && p === '/api/skills') {
        const body = await readBody(req);
        const id = body.id || url.searchParams.get('id') || '';
        const out = skillsStore.update(id, body);
        if (!out.ok) return json(res, out.status || 400, out);
        return json(res, 200, {
          ok: true,
          skill: out.skill,
          summary: skillsStore.getSummary(),
          skills: skillsStore.list(),
        });
      }

      if ((req.method === 'PATCH' || req.method === 'POST') && p === '/api/skills/toggle') {
        const body = await readBody(req);
        const id = body.id || url.searchParams.get('id') || '';
        const out = skillsStore.toggle(id, body.enabled);
        if (!out.ok) return json(res, out.status || 400, out);
        return json(res, 200, {
          ok: true,
          skill: out.skill,
          summary: skillsStore.getSummary(),
          skills: skillsStore.list(),
        });
      }

      if (req.method === 'DELETE' && p === '/api/skills') {
        const id = url.searchParams.get('id') || '';
        const out = skillsStore.remove(id);
        if (!out.ok) return json(res, out.status || 400, out);
        return json(res, 200, {
          ok: true,
          deletedId: out.deletedId,
          summary: skillsStore.getSummary(),
          skills: skillsStore.list(),
        });
      }

      if (req.method === 'POST' && p === '/api/toggle-enabled') {
        const body = await readBody(req);
        return json(res, 200, { state: store.toggleEnabled(body.enabled) });
      }

      if (req.method === 'POST' && p === '/api/tickets/select') {
        const body = await readBody(req);
        return json(res, 200, { state: store.selectTicket(String(body.id || '')) });
      }

      if (req.method === 'POST' && p === '/api/tickets') {
        const body = await readBody(req);
        const norm = normalizeWebhookPayload(body);
        return json(res, 201, { state: store.addTicket(norm) });
      }

      if (req.method === 'POST' && p === '/api/advance') {
        const body = await readBody(req);
        const beforeState = store.get();
        const targetId = body.ticketId || beforeState.activeTicketId;
        const prevTk = beforeState.tickets.find((t) => t.id === targetId);
        const prevOwnerKey = prevTk && prevTk.stage !== 'done' ? roleKeyForApp(STAGE_INFO[prevTk.stage].owner, prevTk.appKey) : null;

        let commitResult = null;
        if (body.autoCommit && prevTk && (prevTk.stage === 'dev_work' || prevTk.stage === 'qa_rework')) {
          const prevApp = findApp(prevTk.appKey);
          const slug = prevTk.devBranch || `${prevTk.kind === 'request' ? 'feat' : 'fix'}/${prevTk.id.toLowerCase()}-${prevApp.key}`;
          const workDir = resolveTicketWorkDir(resolveAppRepoPath(prevApp), prevTk.id);
          commitResult = await commitTicketBranch(workDir, slug, body.commitMessage);
        }

        const nextState = store.advance({
          ticketId: body.ticketId,
          failQa: body.failQa,
          rejectPm: body.rejectPm,
          reason: body.reason,
          summary: body.summary,
          toStage: body.toStage,
        });
        const tk = nextState.tickets.find((t) => t.id === targetId);
        const nextOwnerKey =
          tk && tk.stage !== 'done' && tk.stage !== 'pm_clarify'
            ? roleKeyForApp(STAGE_INFO[tk.stage].owner, tk.appKey)
            : null;
        executor.refreshRepo?.(tk?.appKey, tk?.id).catch(() => undefined);
        if (nextOwnerKey && nextOwnerKey !== prevOwnerKey && coordinator.isUiActive()) {
          coordinator.invalidateActor(nextOwnerKey);
          executor.notifyDeskPreparation?.(tk, OWNER_LABEL[nextOwnerKey] || nextOwnerKey);
          await coordinator.waitForReady(nextOwnerKey, 4000);
        }
        executor.notifyStageProgress?.(tk, 'advance');
        let qaResult = null;
        if (body.autoQa && tk) {
          const tkApp = findApp(tk.appKey);
          const workDir = resolveTicketWorkDir(resolveAppRepoPath(tkApp), tk.id);
          qaResult = await runRepoQaVerification(workDir, tk.devBranch || '');
          executor.notifyQaResult?.(tk, qaResult, commitResult?.commitHash || null);
        }
        return json(res, 200, {
          state: store.get(),
          ...(commitResult ? { commit: commitResult, commitHash: commitResult.commitHash || null } : {}),
          ...(qaResult ? { qa: qaResult } : {}),
        });
      }

      if (req.method === 'POST' && p === '/api/tickets/clarify') {
        const body = await readBody(req);
        const nextState = store.clarify({
          ticketId: body.ticketId,
          title: body.title,
          clarification: body.clarification,
        });
        const targetId = body.ticketId || nextState.activeTicketId;
        const tk = nextState.tickets.find((t) => t.id === targetId);
        executor.notifyStageProgress?.(tk, 'clarify');
        return json(res, 200, { ok: true, state: nextState });
      }

      if (req.method === 'POST' && p === '/api/tickets/execute') {
        const body = await readBody(req);
        const acct = await (aiStore.getAccountStatus?.(false) ?? Promise.resolve({ signedIn: true }));
        if (!acct?.signedIn || aiStore.get().loginSession?.active) {
          return json(res, 400, {
            ok: false,
            error: 'Akun Antigravity belum login atau sedang ganti akun. Login terlebih dahulu di Setting AI.',
            execution: executor.getStatus(),
            state: store.get(),
          });
        }
        const curState = store.get();
        const targetId = String(body.ticketId || curState.activeTicketId || '');
        const ticket = curState.tickets.find((t) => t.id === targetId) ?? null;
        if (ticket) {
          store.selectTicket(ticket.id);
          if (ticket.stage !== 'done' && coordinator.isUiActive()) {
            const ownerStage = ticket.stage === 'pm_clarify' ? 'intake_pm' : ticket.stage;
            const ownerKey = roleKeyForApp(STAGE_INFO[ownerStage].owner, ticket.appKey);
            if (coordinator.getPhases()[ownerKey] !== 'ready') {
              executor.notifyDeskPreparation?.(ticket, OWNER_LABEL[ownerKey] || ownerKey);
              await coordinator.waitForReady(ownerKey, 4000);
            }
          }
        }
        const localPort = req.socket?.localPort || PORT;
        const baseUrl = `http://127.0.0.1:${localPort}`;
        const out = await executor.startExecution(ticket, baseUrl, store);
        return json(res, out.ok ? 200 : 400, { ...out, state: store.get() });
      }

      if (req.method === 'GET' && p === '/api/tickets/diff') {
        const ticketId = url.searchParams.get('ticketId') || store.get().activeTicketId || '';
        if (!ticketId) {
          return json(res, 400, { ok: false, error: 'Parameter ticketId wajib diisi.' });
        }
        const tk = store.get().tickets.find((t) => t.id === ticketId);
        if (!tk) {
          return json(res, 404, { ok: false, error: `Tiket ${ticketId} tidak ditemukan.` });
        }
        const app = findApp(tk.appKey);
        const repoPath = resolveAppRepoPath(app);
        const diff = await getTicketDiffSnapshot(repoPath, tk.id, tk.devBranch || '');
        return json(res, diff.ok ? 200 : 400, {
          ticketId: tk.id,
          appKey: tk.appKey,
          appName: app.nama,
          mergeStatus: tk.mergeStatus || null,
          worktreeCleaned: Boolean(tk.worktreeCleaned),
          ...diff,
        });
      }

      if (req.method === 'POST' && p === '/api/tickets/git-merge') {
        const body = await readBody(req);
        const targetId = String(body.ticketId || store.get().activeTicketId || '');
        if (!targetId) {
          return json(res, 400, { ok: false, error: 'Parameter ticketId wajib diisi.' });
        }
        const tk = store.get().tickets.find((t) => t.id === targetId);
        if (!tk) {
          return json(res, 404, { ok: false, error: `Tiket ${targetId} tidak ditemukan.` });
        }
        if (tk.worktreeCleaned) {
          return json(res, 400, {
            ok: false,
            worktreeCleaned: true,
            error: 'Tidak dapat menggabungkan ke development karena worktree untuk task ini sudah dihapus.',
            state: store.get(),
          });
        }
        const app = findApp(tk.appKey);
        const repoPath = resolveAppRepoPath(app);
        const slug = tk.devBranch || `${tk.kind === 'request' ? 'feat' : 'fix'}/${tk.id.toLowerCase()}-${app.key}`;
        const out = await mergeTicketWorktreeToBase(repoPath, tk.id, slug, {
          cleanupAfter: body.cleanupAfter !== false,
          targetBranch: typeof body.targetBranch === 'string' ? body.targetBranch : '',
        });
        if (!out.ok) {
          return json(res, 400, { ...out, state: store.get() });
        }
        const targetKind = out.baseBranch === 'production' ? 'production' : 'development';
        const nextState = store.mergeBranch(targetKind, tk.id, out.branch || slug);
        db?.logSecurityEvent?.('git', 'merge_branch', `${out.branch || slug} -> ${out.baseBranch} (${out.mergeCommitHash || '-'})`);
        executor.refreshRepo?.(tk.appKey, tk.id).catch(() => undefined);
        return json(res, 200, { ...out, state: nextState });
      }

      if (req.method === 'POST' && p === '/api/tickets/worktree-cleanup') {
        const body = await readBody(req);
        const targetId = String(body.ticketId || store.get().activeTicketId || '');
        if (!targetId) {
          return json(res, 400, { ok: false, error: 'Parameter ticketId wajib diisi.' });
        }
        const tk = store.get().tickets.find((t) => t.id === targetId);
        if (!tk) {
          return json(res, 404, { ok: false, error: `Tiket ${targetId} tidak ditemukan.` });
        }
        if (tk.worktreeCleaned) {
          return json(res, 400, {
            ok: false,
            worktreeCleaned: true,
            error: 'Tidak dapat menggabungkan ke development karena worktree untuk task ini sudah dihapus.',
            state: store.get(),
          });
        }
        const app = findApp(tk.appKey);
        const repoPath = resolveAppRepoPath(app);
        const out = await cleanupTicketWorktrees(repoPath, tk.id, {
          requireClean: !body.force,
          force: Boolean(body.force),
        });
        if (!out.ok) {
          return json(res, 400, { ...out, state: store.get() });
        }
        const nextState = store.markWorktreeCleaned(tk.id, true);
        db?.logSecurityEvent?.('git', 'worktree_cleanup', `${tk.id} (cleaned=${out.cleaned ?? 0})`);
        executor.refreshRepo?.(tk.appKey, tk.id).catch(() => undefined);
        return json(res, 200, { ...out, worktreeCleaned: true, state: nextState });
      }

      if (req.method === 'GET' && p === '/api/execution/logs') {
        const ticketId = url.searchParams.get('ticketId') || store.get().activeTicketId || '';
        if (!ticketId) {
          return json(res, 400, { ok: false, error: 'Parameter ticketId wajib diisi.' });
        }
        const tail = Number(url.searchParams.get('tail') || 250);
        const logOut = executor.getExecutionLogs?.(ticketId, tail) ?? {
          ok: true,
          ticketId,
          exists: false,
          logFile: `server/logs/${ticketId}.log`,
          content: '',
          totalLines: 0,
        };
        return json(res, 200, logOut);
      }

      if (req.method === 'POST' && p === '/api/tickets/execute/stop') {
        await readBody(req);
        return json(res, 200, { ok: true, execution: executor.stopExecution(), state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/toggle-pm-reject') {
        return json(res, 200, { state: store.togglePmReject() });
      }

      if (req.method === 'POST' && p === '/api/tickets/db-adjusted') {
        const body = await readBody(req);
        return json(res, 200, { state: store.confirmDb(body.note) });
      }

      if (req.method === 'POST' && p === '/api/tickets/merge') {
        const body = await readBody(req);
        return json(res, 200, { state: store.mergeBranch(body.branch) });
      }

      if (req.method === 'POST' && p === '/api/toggle-bug') {
        return json(res, 200, { state: store.toggleNextBug() });
      }

      if (req.method === 'POST' && p === '/api/anomalies/audit') {
        const body = await readBody(req);
        const acct = await (aiStore.getAccountStatus?.(false) ?? Promise.resolve({ signedIn: true }));
        if (!acct?.signedIn || aiStore.get().loginSession?.active) {
          return json(res, 400, {
            ok: false,
            error: 'Akun Antigravity belum login atau sedang ganti akun. Cek anomali dinonaktifkan sementara.',
            state: store.get(),
          });
        }
        const appKey = body.appKey === 'akuntansi' ? 'akuntansi' : 'inventori';
        const anomKey = roleKeyForApp('anomali', appKey);
        if (coordinator.isUiActive() && coordinator.getPhases()[anomKey] !== 'ready') {
          await coordinator.waitForReady(anomKey, 6500);
        }
        const out = await executeAudit(store, appKey);
        return json(res, 200, out);
      }

      if (req.method === 'POST' && p === '/api/anomalies/clear') {
        const body = await readBody(req);
        const appKey = body.appKey === 'inventori' || body.appKey === 'akuntansi' ? body.appKey : undefined;
        return json(res, 200, { ok: true, state: store.clearAnomalies(appKey) });
      }

      if (req.method === 'POST' && p === '/api/amora/webhook') {
        const expected = (process.env.AMORA_WEBHOOK_SECRET || '').trim();
        if (expected && req.headers['x-webhook-secret'] !== expected) {
          return json(res, 401, { ok: false, error: 'Webhook secret tidak sesuai' });
        }
        const body = await readBody(req);
        const norm = normalizeWebhookPayload(body);
        return json(res, 201, { ok: true, state: store.addTicket(norm) });
      }

      if (req.method === 'POST' && p === '/api/amora/sync') {
        const sync = await syncAmoraTasks(process.env);
        if (!sync.ok) return json(res, 200, { ...sync, state: store.get() });
        const existingTitles = new Set(store.get().tickets.map((t) => `${t.pdam}:${t.title}`));
        let imported = 0;
        for (const tk of sync.tasks) {
          if (!existingTitles.has(`${tk.pdam}:${tk.title}`)) {
            store.addTicket(tk);
            existingTitles.add(`${tk.pdam}:${tk.title}`);
            imported++;
          }
        }
        return json(res, 200, { ok: true, imported, totalFetched: sync.tasks.length, state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/reset') {
        const execState = executor.resetExecution?.() ?? executor.getStatus?.() ?? null;
        const uniqueRepos = [...new Set(APP_CATALOG.map((a) => resolveAppRepoPath(a)).filter(Boolean))];
        await Promise.all(uniqueRepos.map((rp) => cleanupTicketWorktrees(rp).catch(() => undefined)));
        return json(res, 200, { state: store.reset(), ...(execState ? { execution: execState } : {}) });
      }

      return json(res, 404, { error: `Endpoint tidak ditemukan: ${p}` });
    } catch (e) {
      return json(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  };
}

export function createWorkerServer(opts = {}) {
  return http.createServer(createApiHandler(opts));
}

export function startAuditScheduler(targetStore = defaultStore, coord = defaultCoordinator) {
  let lastAuditDay = '';
  return setInterval(async () => {
    const now = new Date();
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const target = process.env.AUDIT_DAILY_TIME || '09:00';
    if (hm === target && lastAuditDay !== day) {
      lastAuditDay = day;
      const acct = await defaultAiStore.getAccountStatus?.(false).catch(() => null);
      if (!acct?.signedIn || defaultAiStore.get().loginSession?.active) return;
      if (coord.isUiActive()) await coord.waitForReady('anomali', 6500);
      executeAudit(targetStore).catch((err) => console.error('[Audit 09:00 gagal]', err));
    }
  }, 30_000);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const server = createWorkerServer({ coordinator: defaultCoordinator });
  server.listen(PORT, WORKER_HOST, () => {
    console.log(`[Aurora Worker Tahap 2] Aktif di http://${WORKER_HOST}:${PORT}`);
  });
  defaultExecutor.startOrphanSweep?.();
  startAuditScheduler(defaultStore, defaultCoordinator);
}
