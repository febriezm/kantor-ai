import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, reloadMcpEnv } from './env.mjs';
import { readKnowledgeDocs } from './knowledge.mjs';
import { getMcpConfigStatus, runRealMcpAudit, testMcpConnections } from './mcp.mjs';
import { getAmoraStatus, normalizeWebhookPayload, syncAmoraTasks, testAmoraConnection, findDeletedAmoraTaskIds } from './amora.mjs';
import { prepareTaskAttachmentsContext, resolveAttachmentsDir, saveUploadedAttachments } from './attachments.mjs';
import { createAiSettingsStore } from './ai-settings.mjs';
import { createTicketExecutor } from './executor.mjs';
import { createSkillsStore } from './skills.mjs';
import { createWorkflowStore } from './store.mjs';
import { createAppDatabase } from './storage.mjs';
import {
  SECURITY_HEADERS,
  SESSION_COOKIE_NAME,
  authorizeApiRequest,
  buildFloorCookieHeader,
  buildSessionCookieHeader,
  createFloorToken,
  createLoginThrottle,
  createRateLimiter,
  createSessionToken,
  getAuthConfig,
  getFloorAccessStatus,
  getFloorKeyConfig,
  parseCookies,
  resolveCorsOrigin,
  resolveMasterKey,
  shouldUseSecureCookie,
  verifyAuthCredentials,
  verifyFloorKey,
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
import { APP_CATALOG, OWNER_LABEL, STAGE_INFO, findApp, getClockPartsInZone, roleKeyForApp } from '../src/workflow.ts';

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
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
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

const getAuditTimezone = () => (process.env.AUDIT_TIMEZONE || 'Asia/Jakarta').trim() || 'Asia/Jakarta';

const parseTargetMinutes = (raw = '09:00') => {
  const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 9 * 60;
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  return hh * 60 + mm;
};

async function executeAudit(targetStore, appKey = 'inventori') {
  reloadMcpEnv(rootDir);
  const mcpResult = await runRealMcpAudit(process.env, appKey);
  if (mcpResult.ok) {
    const clock = getClockPartsInZone(new Date(), getAuditTimezone());
    const count = mcpResult.totalCount ?? mcpResult.details.reduce((s, d) => s + d.jumlah, 0);
    const next = targetStore.auditAnomalies({
      pdam: mcpResult.pdam,
      appKey: mcpResult.appKey,
      count,
      reportedAt: clock.hm,
      reportedDate: clock.indoDate,
      details: mcpResult.details,
      summary: `[MCP Live: ${mcpResult.liveSources.join(', ')}] ${mcpResult.details.map((d) => `${d.jumlah} ${d.judul}`).join('; ')}`,
    });
    return { state: next, mode: 'mcp_live', mcp: mcpResult };
  }
  console.warn(`[Audit MCP ${appKey} gagal]`, mcpResult.error || 'tidak diketahui');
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
  const toPublicFloorAccess = (fa) => ({
    anyRequired: fa.anyRequired,
    sessionHours: fa.sessionHours,
    floors: fa.floors,
  });
  const resolveFloorAccess = (req, auth) =>
    getFloorAccessStatus(req, process.env, {
      masterKey,
      bypass: auth?.via === 'api_token' || auth?.via === 'internal_token',
    });
  const floorOfApp = (appKey) => findApp(appKey || 'inventori').floor || 1;
  return async (req, res) => {
    const json = makeJsonResponder(req);
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const p = url.pathname;
    const checkFloorAccess = (r, rs, authObj, floorTarget) => {
      const fa = resolveFloorAccess(r, authObj);
      const list = Object.values(fa.floors);
      const denied =
        floorTarget === 'all'
          ? list.find((f) => f.required && !f.unlocked)
          : fa.floors[String(floorTarget)] && fa.floors[String(floorTarget)].required && !fa.floors[String(floorTarget)].unlocked
            ? fa.floors[String(floorTarget)]
            : null;
      if (denied) {
        db?.logSecurityEvent?.('floor', 'access_denied', `Lt.${denied.floor} ${r.method} ${p}`);
        json(rs, 403, {
          ok: false,
          floorLocked: true,
          floor: denied.floor,
          error: `Akses Lantai ${denied.floor} terkunci. Masukkan Key Lantai ${denied.floor} terlebih dahulu.`,
          floorAccess: toPublicFloorAccess(fa),
        });
        return { ok: false, floorAccess: fa };
      }
      return { ok: true, floorAccess: fa };
    };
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
        const fa = resolveFloorAccess(req, { via: sess.valid ? 'cookie_session' : null });
        return json(res, 200, {
          ok: true,
          authRequired: cfg.enabled,
          authenticated: !cfg.enabled || Boolean(sess.valid),
          usernameRequired: cfg.usernameRequired,
          username: sess.valid ? sess.username : null,
          expiresAt: sess.expiresAt || null,
          floorAccess: toPublicFloorAccess(fa),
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
        const secure = shouldUseSecureCookie(req, process.env);
        const cookieHeader = buildSessionCookieHeader({
          token: '',
          maxAgeSec: 0,
          secure,
        });
        const floorClearCookie = buildFloorCookieHeader({
          token: '',
          maxAgeSec: 0,
          secure,
        });
        db?.logSecurityEvent?.('auth', 'session_logout', req.socket?.remoteAddress || 'local');
        return json(
          res,
          200,
          { ok: true, authenticated: false },
          { 'Set-Cookie': [cookieHeader, floorClearCookie] },
        );
      }

      if (req.method === 'POST' && p === '/api/floors/unlock') {
        const body = await readBody(req);
        const floorStr = String(body.floor || '').trim();
        const floorCfg = getFloorKeyConfig(process.env);
        if (!floorStr || !Object.prototype.hasOwnProperty.call(floorCfg.floors, floorStr)) {
          return json(res, 400, { ok: false, error: 'Parameter floor tidak valid (1 atau 2).' });
        }
        const clientKey = `floor:${floorStr}:${req.socket?.remoteAddress || 'local'}`;
        const lockState = loginThrottle.isLocked(clientKey);
        if (lockState.locked) {
          return json(res, 429, {
            ok: false,
            locked: true,
            retryAfterSec: lockState.retryAfterSec,
            error: `Terlalu banyak percobaan Key Lantai ${floorStr} gagal. Coba lagi dalam ${lockState.retryAfterSec} detik.`,
          });
        }
        const ver = verifyFloorKey(floorStr, body.key ?? body.password, process.env);
        if (!ver.ok) {
          const failInfo = loginThrottle.recordFailure(clientKey);
          db?.logSecurityEvent?.('floor', 'unlock_denied', `Lt.${floorStr} ${req.socket?.remoteAddress || 'local'}`);
          return json(res, 401, {
            ok: false,
            remainingAttempts: failInfo.remainingAttempts,
            error: `Key Lantai ${floorStr} salah.`,
          });
        }
        loginThrottle.reset(clientKey);
        const curFa = resolveFloorAccess(req, auth);
        const operatorName = String(body.operator || auth.username || 'Operator').trim().slice(0, 48) || 'Operator';
        const nextGrants = {
          ...(curFa.rawGrants || {}),
          [floorStr]: { operator: operatorName, at: new Date().toISOString() },
        };
        const issued = createFloorToken({ grants: nextGrants, ttlMs: floorCfg.sessionTtlMs, masterKey });
        const cookieHeader = buildFloorCookieHeader({
          token: issued.token,
          maxAgeSec: Math.floor(floorCfg.sessionTtlMs / 1000),
          secure: shouldUseSecureCookie(req, process.env),
        });
        db?.logSecurityEvent?.('floor', 'unlock', `Lt.${floorStr} oleh ${operatorName}`);
        const nextFloors = { ...curFa.floors };
        nextFloors[floorStr] = {
          floor: Number(floorStr),
          required: Boolean(floorCfg.floors[floorStr]),
          unlocked: true,
          operator: operatorName,
          unlockedAt: nextGrants[floorStr].at,
        };
        return json(
          res,
          200,
          {
            ok: true,
            floor: Number(floorStr),
            operator: operatorName,
            floorAccess: {
              anyRequired: curFa.anyRequired || Boolean(floorCfg.floors[floorStr]),
              sessionHours: floorCfg.sessionHours,
              floors: nextFloors,
            },
          },
          { 'Set-Cookie': cookieHeader },
        );
      }

      if (req.method === 'POST' && p === '/api/floors/lock') {
        const body = await readBody(req).catch(() => ({}));
        const target = String(body.floor ?? 'all').trim();
        const curFa = resolveFloorAccess(req, auth);
        const floorCfg = getFloorKeyConfig(process.env);
        const nextGrants = { ...(curFa.rawGrants || {}) };
        if (target === 'all') {
          for (const k of Object.keys(nextGrants)) delete nextGrants[k];
        } else {
          delete nextGrants[target];
        }
        const hasAnyGrant = Object.keys(nextGrants).length > 0;
        const cookieHeader = hasAnyGrant
          ? buildFloorCookieHeader({
              token: createFloorToken({ grants: nextGrants, ttlMs: floorCfg.sessionTtlMs, masterKey }).token,
              maxAgeSec: Math.floor(floorCfg.sessionTtlMs / 1000),
              secure: shouldUseSecureCookie(req, process.env),
            })
          : buildFloorCookieHeader({
              token: '',
              maxAgeSec: 0,
              secure: shouldUseSecureCookie(req, process.env),
            });
        db?.logSecurityEvent?.('floor', 'lock', target === 'all' ? 'Semua lantai' : `Lt.${target}`);
        const nextFloors = {};
        for (const [fk, secret] of Object.entries(floorCfg.floors)) {
          const required = Boolean(secret);
          const g = nextGrants[fk];
          nextFloors[fk] = {
            floor: Number(fk),
            required,
            unlocked: !required || Boolean(g),
            operator: g?.operator || null,
            unlockedAt: g?.at || null,
          };
        }
        return json(
          res,
          200,
          {
            ok: true,
            floorAccess: {
              anyRequired: curFa.anyRequired,
              sessionHours: floorCfg.sessionHours,
              floors: nextFloors,
            },
          },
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
          floorAccess: toPublicFloorAccess(resolveFloorAccess(req, auth)),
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
        if (!checkFloorAccess(req, res, auth, floorOfApp(norm.appKey)).ok) return;
        return json(res, 201, { state: store.addTicket(norm) });
      }

      if (req.method === 'POST' && p === '/api/attachments/upload') {
        const body = await readBody(req);
        const targetFloor = body.appKey ? floorOfApp(body.appKey) : body.floor ? Number(body.floor) : 'all';
        if (!checkFloorAccess(req, res, auth, targetFloor).ok) return;
        const files = Array.isArray(body.files) ? body.files : [];
        if (files.length === 0) return json(res, 400, { ok: false, error: 'Tidak ada file yang dikirim.' });
        const saved = saveUploadedAttachments(rootDir, files);
        return json(res, 201, { ok: true, attachments: saved });
      }

      if (req.method === 'GET' && p === '/api/attachments/download') {
        const ticketId = String(url.searchParams.get('ticketId') || '').trim();
        const index = Number(url.searchParams.get('index') ?? -1);
        const tk = store.get().tickets.find((t) => t.id === ticketId);
        if (!tk || !Array.isArray(tk.attachments) || index < 0 || index >= tk.attachments.length) {
          return json(res, 404, { ok: false, error: 'Lampiran task tidak ditemukan.' });
        }
        const att = tk.attachments[index];
        const ctx = await prepareTaskAttachmentsContext([att], rootDir, tk.id);
        const item = ctx.items[0];
        if (!item?.absPath || !fs.existsSync(item.absPath)) {
          const attUrl = typeof att === 'string' ? att : att?.url;
          const msg = attUrl
            ? `Lampiran "${item?.name || 'file'}" gagal dibuka karena server Amora (${attUrl}) mengembalikan ${item?.extractedText || '404 Not Found'}. File path lama "resources/uploads/..." belum diekspos oleh server task-api.erpsystempdam.com.`
            : `File lampiran "${item?.name || 'file'}" belum tersedia di server.`;
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
          return res.end(msg);
        }
        const allowedBase = resolveAttachmentsDir(rootDir);
        const resolved = path.resolve(item.absPath);
        if (!resolved.startsWith(allowedBase)) {
          return json(res, 403, { ok: false, error: 'Path lampiran di luar folder yang diizinkan.' });
        }
        const ext = path.extname(resolved).toLowerCase();
        const mime = item.mimeType || MIME_BY_EXT[ext] || 'application/octet-stream';
        const safeName = (item.name || path.basename(resolved)).replace(/["\r\n]/g, '_');
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Disposition': `inline; filename="${safeName}"`,
          'Cache-Control': 'private, max-age=300',
          ...SECURITY_HEADERS,
        });
        return res.end(fs.readFileSync(resolved));
      }

      if (req.method === 'POST' && p === '/api/tickets/delete') {
        const body = await readBody(req);
        const targetId = String(body.ticketId || body.id || '').trim();
        if (!targetId) return json(res, 400, { ok: false, error: 'Parameter ticketId wajib diisi.' });
        const targetTk = store.get().tickets.find((t) => t.id === targetId);
        if (targetTk && !checkFloorAccess(req, res, auth, floorOfApp(targetTk.appKey)).ok) return;
        if (executor.getStatus?.()?.runningTicketId === targetId) {
          return json(res, 409, { ok: false, error: `Task ${targetId} sedang dieksekusi; hentikan eksekusi terlebih dahulu.` });
        }
        const out = store.deleteManualTicket(targetId);
        if (!out.deleted) {
          return json(res, 400, { ok: false, error: out.reason || 'Task tidak dapat dihapus.' });
        }
        return json(res, 200, { ok: true, state: out.state });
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
        const clarifyTargetId = body.ticketId || store.get().activeTicketId;
        const clarifyTk = store.get().tickets.find((t) => t.id === clarifyTargetId);
        if (clarifyTk && !checkFloorAccess(req, res, auth, floorOfApp(clarifyTk.appKey)).ok) return;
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
          const fc = checkFloorAccess(req, res, auth, floorOfApp(ticket.appKey));
          if (!fc.ok) return;
          const opName = fc.floorAccess.floors[String(floorOfApp(ticket.appKey))]?.operator;
          if (opName) db?.logSecurityEvent?.('floor', 'execute_ticket', `${ticket.id} (Lt.${floorOfApp(ticket.appKey)}) oleh ${opName}`);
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
        const focusChecklist = Array.isArray(body.focusChecklist) ? body.focusChecklist : [];
        const out = await executor.startExecution(ticket, baseUrl, store, { focusChecklist });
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
        if (!checkFloorAccess(req, res, auth, floorOfApp(tk.appKey)).ok) return;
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
        if (!checkFloorAccess(req, res, auth, floorOfApp(tk.appKey)).ok) return;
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
        const runningId = executor.getStatus?.()?.runningTicketId;
        const runningTk = runningId ? store.get().tickets.find((t) => t.id === runningId) : null;
        if (runningTk && !checkFloorAccess(req, res, auth, floorOfApp(runningTk.appKey)).ok) return;
        return json(res, 200, { ok: true, execution: executor.stopExecution(), state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/toggle-pm-reject') {
        const activeTk = store.get().tickets.find((t) => t.id === store.get().activeTicketId);
        if (activeTk && !checkFloorAccess(req, res, auth, floorOfApp(activeTk.appKey)).ok) return;
        return json(res, 200, { state: store.togglePmReject() });
      }

      if (req.method === 'POST' && p === '/api/tickets/db-adjusted') {
        const body = await readBody(req);
        const activeTk = store.get().tickets.find((t) => t.id === store.get().activeTicketId);
        if (activeTk && !checkFloorAccess(req, res, auth, floorOfApp(activeTk.appKey)).ok) return;
        return json(res, 200, { state: store.confirmDb(body.note) });
      }

      if (req.method === 'POST' && p === '/api/tickets/merge') {
        const body = await readBody(req);
        const activeTk = store.get().tickets.find((t) => t.id === store.get().activeTicketId);
        if (activeTk && !checkFloorAccess(req, res, auth, floorOfApp(activeTk.appKey)).ok) return;
        return json(res, 200, { state: store.mergeBranch(body.branch) });
      }

      if (req.method === 'POST' && p === '/api/toggle-bug') {
        const activeTk = store.get().tickets.find((t) => t.id === store.get().activeTicketId);
        if (activeTk && !checkFloorAccess(req, res, auth, floorOfApp(activeTk.appKey)).ok) return;
        return json(res, 200, { state: store.toggleNextBug() });
      }

      if (req.method === 'POST' && p === '/api/anomalies/audit') {
        const body = await readBody(req);
        const appKey = body.appKey === 'akuntansi' ? 'akuntansi' : 'inventori';
        if (!checkFloorAccess(req, res, auth, floorOfApp(appKey)).ok) return;
        const acct = await (aiStore.getAccountStatus?.(false) ?? Promise.resolve({ signedIn: true }));
        if (!acct?.signedIn || aiStore.get().loginSession?.active) {
          return json(res, 400, {
            ok: false,
            error: 'Akun Antigravity belum login atau sedang ganti akun. Cek anomali dinonaktifkan sementara.',
            state: store.get(),
          });
        }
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
        if (!checkFloorAccess(req, res, auth, appKey ? floorOfApp(appKey) : 'all').ok) return;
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
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const appKey = body.appKey === 'inventori' || body.appKey === 'akuntansi' ? body.appKey : undefined;
        const result = await syncAndImportAmoraTasks(store, process.env, { appKey });
        return json(res, 200, { ...result, state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/connections/test') {
        reloadMcpEnv(rootDir);
        const [mcpRes, amoraRes] = await Promise.all([
          testMcpConnections(process.env),
          testAmoraConnection(process.env),
        ]);
        let skillsOk = true;
        let skillsSummary = skillsStore.getSummary();
        let skillsMsg = '';
        try {
          const allSkills = skillsStore.list();
          skillsSummary = skillsStore.getSummary();
          const enabledCount = allSkills.filter((s) => s.enabled).length;
          skillsMsg = `${enabledCount} aktif dari ${allSkills.length} skill (skills/)`;
        } catch (err) {
          skillsOk = false;
          skillsMsg = err instanceof Error ? err.message : 'Folder skills gagal dibaca';
        }
        const testedAt = `${getClockPartsInZone(new Date(), getAuditTimezone()).hm} WIB`;
        const allOk =
          mcpRes.inventori.ok &&
          mcpRes.akuntansi.ok &&
          amoraRes.ok &&
          skillsOk;
        return json(res, 200, {
          ok: true,
          allOk,
          testedAt,
          mcpInventori: mcpRes.inventori,
          mcpAkuntansi: mcpRes.akuntansi,
          amora: amoraRes,
          skills: {
            ok: skillsOk,
            count: skillsSummary.count ?? 0,
            activeCount: skillsSummary.activeCount ?? 0,
            message: skillsMsg,
          },
        });
      }

      if (req.method === 'POST' && p === '/api/reset') {
        if (!checkFloorAccess(req, res, auth, 'all').ok) return;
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

export function createAuditSchedulerRunner(targetStore = defaultStore, coord = defaultCoordinator, opts = {}) {
  const aiStore = opts.aiStore ?? defaultAiStore;
  const db = opts.db === undefined ? defaultDb : opts.db;
  const auditFn = opts.auditFn ?? executeAudit;
  const cooldownMs = opts.cooldownMs ?? 5 * 60_000;
  let lastAuditDay = db?.getJson?.('audit_scheduler_meta', null)?.lastAuditDay || '';
  let lastAttemptMs = 0;
  let inFlight = false;

  return async (now = new Date()) => {
    if (inFlight) return { ran: false, reason: 'in_flight' };
    const tz = (opts.timeZone || getAuditTimezone()).trim() || 'Asia/Jakarta';
    const clock = getClockPartsInZone(now, tz);
    const targetMinutes = parseTargetMinutes(opts.targetTime || process.env.AUDIT_DAILY_TIME || '09:00');
    if (clock.minutesOfDay < targetMinutes) return { ran: false, reason: 'before_target' };

    const persistedDay = db?.getJson?.('audit_scheduler_meta', null)?.lastAuditDay || '';
    if (lastAuditDay === clock.dayKey || persistedDay === clock.dayKey) {
      lastAuditDay = clock.dayKey;
      return { ran: false, reason: 'already_ran_today' };
    }
    const existingToday = (targetStore.get()?.anomalies || []).some((a) => a.reportedDate === clock.indoDate);
    if (existingToday && !opts.ignoreExistingState) {
      lastAuditDay = clock.dayKey;
      db?.setJson?.('audit_scheduler_meta', {
        lastAuditDay: clock.dayKey,
        reportedAt: clock.hm,
        syncedFromState: true,
        updatedAt: new Date().toISOString(),
      });
      return { ran: false, reason: 'already_audited_today' };
    }

    const nowMs = now.getTime();
    if (lastAttemptMs > 0 && nowMs - lastAttemptMs < cooldownMs) {
      return { ran: false, reason: 'retry_cooldown' };
    }

    inFlight = true;
    lastAttemptMs = nowMs;
    try {
      const acct = await aiStore.getAccountStatus?.(false).catch(() => null);
      if (acct && (!acct.signedIn || aiStore.get?.().loginSession?.active)) {
        return { ran: false, reason: 'account_locked' };
      }
      if (coord?.isUiActive?.()) await coord.waitForReady('anomali', 6500);
      const res = await auditFn(targetStore, 'inventori');
      if (res?.mode === 'mcp_live') {
        const mcpStatus = getMcpConfigStatus(process.env);
        if (mcpStatus.akuntansi?.configured) {
          await auditFn(targetStore, 'akuntansi').catch((err) => console.error('[Audit 09:00 akuntansi gagal]', err));
        }
        lastAuditDay = clock.dayKey;
        db?.setJson?.('audit_scheduler_meta', {
          lastAuditDay: clock.dayKey,
          reportedAt: clock.hm,
          updatedAt: new Date().toISOString(),
        });
        console.log(`[Audit Otomatis ${clock.hm} WIB] Selesai untuk ${clock.dayKey}`);
        return { ran: true, dayKey: clock.dayKey, hm: clock.hm };
      }
      return { ran: false, reason: 'audit_failed', error: res?.mcp?.error || 'unknown' };
    } catch (err) {
      console.error('[Audit 09:00 gagal]', err);
      return { ran: false, reason: 'exception', error: err instanceof Error ? err.message : String(err) };
    } finally {
      inFlight = false;
    }
  };
}

export function startAuditScheduler(targetStore = defaultStore, coord = defaultCoordinator, opts = {}) {
  const runIfDue = createAuditSchedulerRunner(targetStore, coord, opts);
  const bootTimer = setTimeout(() => {
    runIfDue().catch((err) => console.error('[Audit catch-up gagal]', err));
  }, 3000);
  bootTimer.unref?.();
  return setInterval(() => {
    runIfDue().catch((err) => console.error('[Audit 09:00 gagal]', err));
  }, 30_000);
}

export async function syncAndImportAmoraTasks(targetStore = defaultStore, env = process.env, opts = {}) {
  const syncFn = opts.syncFn ?? syncAmoraTasks;
  const sync = await syncFn(env, { appKey: opts.appKey });
  if (!sync?.ok) {
    return { ...sync, ok: Boolean(sync?.ok), imported: 0, removed: 0, totalFetched: 0, newTickets: [], removedIds: [] };
  }

  let curTickets = targetStore.get().tickets || [];
  let removedIds = [];
  if (sync.querySource === 'vw_tasks' || opts.findDeletedFn) {
    const runningId = defaultExecutor?.getStatus?.()?.runningTicketId || null;
    const tracked = curTickets.filter(
      (t) =>
        t.externalId &&
        /^\d+$/.test(String(t.externalId).trim()) &&
        t.id !== runningId &&
        (!opts.appKey || t.appKey === opts.appKey),
    );
    if (tracked.length > 0) {
      const checkDeleted = opts.findDeletedFn ?? findDeletedAmoraTaskIds;
      const deletedExtIds = await checkDeleted(
        env,
        tracked.map((t) => String(t.externalId).trim()),
      );
      if (deletedExtIds.length > 0 && typeof targetStore.removeTickets === 'function') {
        const deletedSet = new Set(deletedExtIds.map((x) => String(x).trim()));
        const toRemoveIds = tracked.filter((t) => deletedSet.has(String(t.externalId).trim())).map((t) => t.id);
        if (toRemoveIds.length > 0) {
          targetStore.removeTickets(toRemoveIds);
          removedIds = toRemoveIds;
          curTickets = targetStore.get().tickets || [];
        }
      }
    }
  }

  const existingByExternal = new Map(
    curTickets.filter((t) => t.externalId).map((t) => [`${t.appKey}:${t.externalId}`, t]),
  );
  let updated = 0;
  for (const tk of sync.tasks || []) {
    if (!tk.externalId) continue;
    const existing = existingByExternal.get(`${tk.appKey}:${tk.externalId}`);
    if (existing && typeof targetStore.syncTicketChecklist === 'function') {
      const syncOut = targetStore.syncTicketChecklist(existing.id, tk.checklist || [], tk.description, tk.attachments || []);
      if (syncOut?.changed) updated++;
    }
  }
  if (updated > 0) curTickets = targetStore.get().tickets || [];

  const existingTitles = new Set(curTickets.map((t) => `${t.pdam}:${t.appKey}:${t.title}`));
  const existingExternal = new Set(
    curTickets.filter((t) => t.externalId).map((t) => `${t.appKey}:${t.externalId}`),
  );
  const newTickets = [];
  for (const tk of sync.tasks || []) {
    const titleKey = `${tk.pdam}:${tk.appKey}:${tk.title}`;
    const extKey = tk.externalId ? `${tk.appKey}:${tk.externalId}` : null;
    if (!existingTitles.has(titleKey) && (!extKey || !existingExternal.has(extKey))) {
      targetStore.addTicket(tk);
      existingTitles.add(titleKey);
      if (extKey) existingExternal.add(extKey);
      newTickets.push(tk);
    }
  }
  return {
    ok: true,
    mode: sync.mode || 'rest',
    querySource: sync.querySource,
    imported: newTickets.length,
    updated,
    removed: removedIds.length,
    totalFetched: (sync.tasks || []).length,
    newTickets,
    removedIds,
  };
}

export function createAmoraSyncRunner(targetStore = defaultStore, opts = {}) {
  let inFlight = false;
  return async () => {
    if (inFlight) return { ran: false, reason: 'in_flight' };
    inFlight = true;
    try {
      const env = opts.env || process.env;
      if (!opts.env && opts.reloadEnv !== false) reloadMcpEnv(rootDir);
      if (!getAmoraStatus(env).configured) return { ran: false, reason: 'not_configured' };
      const res = await syncAndImportAmoraTasks(targetStore, env, opts);
      if (res.imported > 0) {
        const labels = res.newTickets.map((t) => `${t.appKey}#${t.externalId || '-'}`).join(', ');
        console.log(`[Amora Auto-Sync] ${res.imported} task baru masuk otomatis (${labels})`);
      }
      if (res.updated > 0) {
        console.log(`[Amora Auto-Sync] ${res.updated} checklist task Amora diperbarui`);
      }
      if (res.removed > 0) {
        console.log(`[Amora Auto-Sync] ${res.removed} task dihapus dari Mission Board (${res.removedIds.join(', ')})`);
      }
      return { ran: true, ...res };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Amora Auto-Sync gagal]', msg);
      return { ran: false, reason: 'exception', error: msg };
    } finally {
      inFlight = false;
    }
  };
}

export function startAmoraSyncScheduler(targetStore = defaultStore, opts = {}) {
  const runSync = createAmoraSyncRunner(targetStore, opts);
  const rawMs = Number(process.env.AMORA_SYNC_INTERVAL_MS || opts.intervalMs || 10_000);
  const intervalMs = Number.isFinite(rawMs) && rawMs >= 5_000 ? rawMs : 10_000;
  const bootTimer = setTimeout(() => {
    runSync().catch((err) => console.error('[Amora Auto-Sync awal gagal]', err));
  }, 2000);
  bootTimer.unref?.();
  return setInterval(() => {
    runSync().catch((err) => console.error('[Amora Auto-Sync gagal]', err));
  }, intervalMs);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const server = createWorkerServer({ coordinator: defaultCoordinator });
  server.listen(PORT, WORKER_HOST, () => {
    console.log(`[Aurora Worker Tahap 2] Aktif di http://${WORKER_HOST}:${PORT}`);
  });
  defaultExecutor.startOrphanSweep?.();
  startAuditScheduler(defaultStore, defaultCoordinator);
  startAmoraSyncScheduler(defaultStore);
}
