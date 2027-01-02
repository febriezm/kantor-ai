import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, reloadMcpEnv } from './env.mjs';
import { readKnowledgeDocs } from './knowledge.mjs';
import { getMcpConfigStatus, runRealMcpAudit, testMcpConnections } from './mcp.mjs';
import {
  fetchAmoraNotifications,
  findDeletedAmoraTaskIds,
  getAmoraStatus,
  normalizeWebhookPayload,
  syncAmoraTasks,
  syncTicketProgressToAmora,
  testAmoraConnection,
  writeBackAmoraComment,
} from './amora.mjs';
import {
  cleanupTicketAttachments,
  clearAllTaskAttachments,
  clearChatAttachments,
  prepareTaskAttachmentsContext,
  resolveAttachmentsDir,
  saveUploadedAttachments,
} from './attachments.mjs';
import { processAgentChat } from './chat.mjs';
import { createAiSettingsStore } from './ai-settings.mjs';
import { createProviderMonitor } from './providers.mjs';
import { createTicketExecutor } from './executor.mjs';
import { createSkillsStore } from './skills.mjs';
import { createWorkflowStore } from './store.mjs';
import { createAppDatabase } from './storage.mjs';
import { createAmoraTaskNotifier } from './notifications.mjs';
import {
  getRustrakStatus,
  ingestRustrakWebhookEvent,
  resolveRustrakFloorConfig,
  resolveRustrakIssue,
  resolveRustrakWebhookSecret,
  saveRustrakConfig,
  summarizeRrwebReplay,
  syncAllRustrakIssues,
  syncRustrakIssuesForFloor,
  testRustrakConnection,
} from './rustrak.mjs';
import {
  getEmailStatus,
  resolveEmailConfig,
  saveStoredEmailConfig,
  sendAnomalyEmails,
  sendTaskCompletedEmails,
  sendTestEmail,
  verifySmtpConnection,
} from './mailer.mjs';
import {
  createTelegramBotManager,
  getTelegramStatus,
  notifyTelegramAnomalyAudit,
  notifyTelegramNewTasks,
  notifyTelegramPmClarify,
  notifyTelegramTaskDone,
  saveTelegramConfig,
  sendTelegramTest,
} from './telegram.mjs';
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
  getGitCredentialsStatus,
  getTicketDiffSnapshot,
  inspectTicketDbDiffHints,
  mergeTicketWorktreeToBase,
  pushBranchToOrigin,
  resolveAppRepoPath,
  resolveFloorGitCredentials,
  resolveTicketWorkDir,
  runRepoQaVerification,
} from './repo-tools.mjs';
import {
  APP_CATALOG,
  OWNER_LABEL,
  STAGE_INFO,
  detectDbMigrationNeed,
  extractSqlFromText,
  findApp,
  getClockPartsInZone,
  hasSystemMenuAndAuthSql,
  looksLikeSqlStatements,
  normalizeSqlQuery,
  roleKeyForApp,
} from '../src/workflow.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

loadEnv(rootDir);

const PORT = Number(process.env.WORKER_PORT || 3001);
const WORKER_HOST = (process.env.WORKER_HOST || '127.0.0.1').trim();
const internalApiToken = crypto.randomBytes(24).toString('hex');
const defaultDb = createAppDatabase(rootDir);
const defaultStore = createWorkflowStore(rootDir, { db: defaultDb });
const defaultAiStore = createAiSettingsStore(rootDir, { db: defaultDb });
const defaultProviderMonitor = createProviderMonitor(defaultAiStore, { db: defaultDb });
const defaultSkillsStore = createSkillsStore(rootDir);
let onTelegramClarifyMessageHook = () => {};
const defaultExecutor = createTicketExecutor(rootDir, defaultAiStore, {
  skillsStore: defaultSkillsStore,
  internalToken: internalApiToken,
  db: defaultDb,
  onTelegramClarifyMessage: (chatId, msgId, tid) => onTelegramClarifyMessageHook(chatId, msgId, tid),
});
const defaultTelegramManager = createTelegramBotManager({
  env: process.env,
  db: defaultDb,
  store: defaultStore,
  aiStore: defaultAiStore,
  executor: defaultExecutor,
  getBaseUrl: () => `http://127.0.0.1:${PORT}`,
  runAuditFn: (appKey) => executeAudit(defaultStore, appKey),
  runRustrakSyncFn: (fl) =>
    syncRustrakIssuesForFloor(defaultStore, fl, process.env, {
      db: defaultDb,
      amoraNotifier: defaultAmoraNotifier,
      origin: 'telegram_cmd',
    }),
  resolveRustrakFn: async (tk) => {
    const flNum = floorOfApp(tk.appKey);
    const cfg = resolveRustrakFloorConfig(flNum, process.env, { db: defaultDb });
    const list =
      Array.isArray(tk?.observability?.correlatedIssues) && tk.observability.correlatedIssues.length > 0
        ? tk.observability.correlatedIssues
        : tk?.observability?.projectId && tk?.observability?.issueId
          ? [{ projectId: Number(tk.observability.projectId), issueId: String(tk.observability.issueId) }]
          : [];
    if (list.length === 0) return { ok: false, error: 'Issue Rustrak tidak tersedia pada tiket.' };
    let okCount = 0;
    let lastErr = '';
    for (const pair of list) {
      const r = await resolveRustrakIssue(cfg, pair.projectId, pair.issueId);
      if (r.ok) okCount++;
      else lastErr = r.error || 'gagal';
    }
    if (okCount > 0) defaultStore.markRustrakResolved(tk.id);
    return { ok: okCount > 0 && !lastErr, error: lastErr || undefined };
  },
});
onTelegramClarifyMessageHook = (chatId, msgId, tid) =>
  defaultTelegramManager.rememberClarifyMessage(chatId, msgId, tid);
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
export const defaultAmoraNotifier = createAmoraTaskNotifier();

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

const readBody = (req, maxBytes = 1e6) => {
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
      if (raw.length > maxBytes) reject(new Error('Payload terlalu besar'));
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

const floorOfApp = (appKey) => findApp(appKey || 'inventori').floor || 1;

export function createApiHandler(opts = {}) {
  const ownDb = opts.dbPath ? createAppDatabase(rootDir, { dbPath: opts.dbPath }) : null;
  const db = opts.db ?? ownDb ?? (!opts.stateFile && !opts.aiStore ? defaultDb : null);
  const masterKey = db?.masterKey ?? opts.masterKey ?? resolveMasterKey(rootDir);
  const internalToken = opts.internalToken ?? internalApiToken;
  const distDir = opts.distDir ?? path.join(rootDir, 'dist');
  const store = opts.stateFile ? createWorkflowStore(rootDir, { stateFile: opts.stateFile, db }) : db && db !== defaultDb ? createWorkflowStore(rootDir, { db }) : defaultStore;
  const aiStore = opts.aiStore ?? (db && db !== defaultDb ? createAiSettingsStore(rootDir, { db }) : defaultAiStore);
  const providerMonitor =
    opts.providerMonitor ?? (aiStore === defaultAiStore ? defaultProviderMonitor : createProviderMonitor(aiStore, { db }));
  const skillsStore = opts.skillsStore ?? defaultSkillsStore;
  const executor = opts.executor ?? defaultExecutor;
  const telegramManager = opts.telegramManager ?? (db === defaultDb ? defaultTelegramManager : null);
  const coordinator = opts.coordinator ?? createDeskCoordinator();
  const amoraNotifier =
    opts.amoraNotifier ?? (opts.stateFile || opts.dbPath || opts.db ? createAmoraTaskNotifier() : defaultAmoraNotifier);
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
    const checkProviderAccess = (r, rs, authObj, accountId = '') => {
      const fa = resolveFloorAccess(r, authObj);
      if (!fa.anyRequired) return { ok: true, floorAccess: fa };
      const cleanId = String(accountId || '').trim().toLowerCase();
      const aiSnap = aiStore.get?.() || {};
      const boundFloors = [];
      if (cleanId) {
        for (const fl of ['1', '2']) {
          const usedByFloor = aiSnap.floorOverrides?.[fl]?.accountId === cleanId;
          const usedByRole = Object.values(aiSnap.roleOverrides?.[fl] || {}).some((ro) => ro?.accountId === cleanId);
          if (usedByFloor || usedByRole) boundFloors.push(fl);
        }
      }
      for (const fl of boundFloors) {
        const flInfo = fa.floors[fl];
        if (flInfo?.required && !flInfo.unlocked) {
          db?.logSecurityEvent?.('floor', 'provider_access_denied', `Lt.${fl} ${r.method} ${p} (${cleanId})`);
          json(rs, 403, {
            ok: false,
            floorLocked: true,
            floor: Number(fl),
            error: `Provider ini dipakai oleh Lantai ${fl}. Buka Key Lantai ${fl} terlebih dahulu untuk mengubahnya.`,
            floorAccess: toPublicFloorAccess(fa),
          });
          return { ok: false, floorAccess: fa };
        }
      }
      const anyUnlocked = Object.values(fa.floors).some((f) => f.unlocked);
      if (!anyUnlocked) {
        db?.logSecurityEvent?.('floor', 'provider_access_denied', `all_locked ${r.method} ${p}`);
        json(rs, 403, {
          ok: false,
          floorLocked: true,
          error: 'Semua lantai masih terkunci. Buka minimal satu Key Lantai terlebih dahulu untuk mengelola provider AI.',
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
          amora: getAmoraStatus(process.env, { db, rootDir }),
          mcp: getMcpConfigStatus(process.env),
          git: getGitCredentialsStatus(process.env, { db }),
          email: getEmailStatus(process.env, { db }),
          telegram: getTelegramStatus(process.env, { db, pollerStats: telegramManager?.getPollerStats?.() }),
          rustrak: getRustrakStatus(process.env, { db }),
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
            amora: getAmoraStatus(process.env, { db, rootDir }),
            mcp: getMcpConfigStatus(process.env),
            git: getGitCredentialsStatus(process.env, { db }),
            email: getEmailStatus(process.env, { db }),
            telegram: getTelegramStatus(process.env, { db, pollerStats: telegramManager?.getPollerStats?.() }),
            rustrak: getRustrakStatus(process.env, { db }),
            skills: skillsStore.getSummary(),
          },
          execution: execStatus,
          ai: aiStore.get(),
          pendingActors: coordinator.getPendingActors(),
          floorAccess: toPublicFloorAccess(resolveFloorAccess(req, auth)),
          amoraAlerts: amoraNotifier.listRecent(),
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
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out = aiStore.upsertAccount?.(body) ?? { ok: false, error: 'Pool akun belum didukung.', ai: aiStore.get() };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'DELETE' && p === '/api/ai/accounts') {
        const id = url.searchParams.get('id') || '';
        if (!checkProviderAccess(req, res, auth, id).ok) return;
        const out = aiStore.deleteAccount?.(id) ?? { ok: false, error: 'Pool akun belum didukung.', ai: aiStore.get() };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/accounts/activate') {
        const body = await readBody(req);
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        executor.stopExecution?.();
        const out = await (aiStore.activateAccount?.(body.id, { mode: body.mode }) ?? {
          ok: false,
          error: 'Pool akun belum didukung.',
          ai: aiStore.get(),
        });
        const models = out.ai?.account?.signedIn && !out.ai?.loginSession?.active ? await aiStore.getModels(false) : [];
        return json(res, out.ok ? 200 : 400, { ...out, models });
      }

      if (req.method === 'POST' && p === '/api/ai/accounts/test') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out = await (aiStore.testAccountConnection?.(body) ?? Promise.resolve({ ok: false, error: 'Tes provider belum didukung.' }));
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/floor-override') {
        const body = await readBody(req).catch(() => ({}));
        const floorNum = body.floor === 2 || String(body.floor) === '2' || body.appKey === 'akuntansi' ? 2 : 1;
        if (!checkFloorAccess(req, res, auth, floorNum).ok) return;
        const out = aiStore.setFloorOverride?.(floorNum, { accountId: body.accountId || '', model: body.model || '' }) ?? { ok: false, error: 'Override lantai belum didukung.' };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/floor-role-overrides') {
        const body = await readBody(req).catch(() => ({}));
        const floorNum = body.floor === 2 || String(body.floor) === '2' || body.appKey === 'akuntansi' ? 2 : 1;
        if (!checkFloorAccess(req, res, auth, floorNum).ok) return;
        const out = aiStore.setFloorRoleOverrides?.(floorNum, body.roles || {}, { reset: Boolean(body.reset) }) ?? {
          ok: false,
          error: 'Override engine per role belum didukung.',
        };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/accounts/auto-swap') {
        const body = await readBody(req);
        if (!checkProviderAccess(req, res, auth).ok) return;
        const ai = aiStore.updateAutoSwap?.(body) ?? aiStore.get();
        return json(res, 200, { ok: true, autoSwap: ai.autoSwap, ai });
      }

      // ─── Hermes-Parity Providers Manager API (`/api/ai/providers/*`) ────────
      if (req.method === 'POST' && p === '/api/ai/providers/probe') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        if (body.all) {
          const out = await providerMonitor.runCheck(true);
          return json(res, 200, out);
        }
        const out = await (aiStore.probeProvider?.(body) ?? Promise.resolve({ ok: false, error: 'Probe provider belum didukung.' }));
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/providers/refresh-models') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out = await (aiStore.refreshProviderModels?.(body.id) ?? Promise.resolve({ ok: false, error: 'Refresh model belum didukung.' }));
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/providers/test-chat') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out = await (aiStore.testProviderChat?.(body) ?? Promise.resolve({ ok: false, error: 'Test Chat belum didukung.' }));
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/providers/parse-import') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth).ok) return;
        const out = await (aiStore.parseImportText?.(body.text || '', { probe: body.probe !== false }) ?? Promise.resolve({ ok: false, message: 'Parse import belum didukung.' }));
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/providers/duplicate') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out = aiStore.duplicateProvider?.(body.id, body.label) ?? { ok: false, error: 'Duplikasi provider belum didukung.' };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'GET' && p === '/api/ai/providers/fallback') {
        return json(res, 200, { ok: true, chain: aiStore.getFallbackChain?.() || [], ai: aiStore.get() });
      }

      if (req.method === 'POST' && p === '/api/ai/providers/fallback') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out = aiStore.updateFallbackChain?.(body) ?? { ok: false, error: 'Fallback chain belum didukung.' };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'GET' && p === '/api/ai/providers/pool') {
        const id = url.searchParams.get('id') || '';
        const out = aiStore.getProviderKeyPool?.(id) ?? { ok: false, error: 'Key pool belum didukung.' };
        return json(res, out.ok ? 200 : 404, out);
      }

      if (req.method === 'POST' && p === '/api/ai/providers/pool') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out =
          body.action === 'remove'
            ? (aiStore.removeProviderPoolKey?.(body.id, body.keyId) ?? { ok: false, error: 'Key pool belum didukung.' })
            : (aiStore.addProviderPoolKey?.(body.id, { label: body.label, apiKey: body.apiKey }) ?? { ok: false, error: 'Key pool belum didukung.' });
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'POST' && p === '/api/ai/providers/models') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth, body.id || '').ok) return;
        const out = aiStore.updateProviderModels?.(body.id, {
          models: body.models,
          preferredModel: body.preferredModel,
          modelMeta: body.modelMeta,
        }) ?? { ok: false, error: 'Update model list belum didukung.' };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'GET' && p === '/api/ai/providers/export') {
        const out = aiStore.exportProvidersSafe?.() ?? { ok: true, version: 1, endpoints: [] };
        return json(res, 200, out);
      }

      if (req.method === 'POST' && p === '/api/ai/providers/import') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth).ok) return;
        const out = aiStore.importProvidersSafe?.(body.endpoints ?? body) ?? { ok: false, error: 'Import provider belum didukung.' };
        return json(res, out.ok ? 200 : 400, out);
      }

      if (req.method === 'GET' && p === '/api/ai/providers/monitor') {
        return json(res, 200, { ok: true, monitor: providerMonitor.getConfig() });
      }

      if (req.method === 'POST' && p === '/api/ai/providers/monitor') {
        const body = await readBody(req).catch(() => ({}));
        if (!checkProviderAccess(req, res, auth).ok) return;
        return json(res, 200, { ok: true, monitor: providerMonitor.saveConfig(body) });
      }

      if (req.method === 'POST' && p === '/api/ai/providers/monitor/test') {
        if (!checkProviderAccess(req, res, auth).ok) return;
        const out = await providerMonitor.runCheck(true);
        return json(res, 200, out);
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
        const body = await readBody(req, 25 * 1024 * 1024);
        const targetFloor = body.appKey ? floorOfApp(body.appKey) : body.floor ? Number(body.floor) : 'all';
        if (!checkFloorAccess(req, res, auth, targetFloor).ok) return;
        const files = Array.isArray(body.files) ? body.files : [];
        if (files.length === 0) return json(res, 400, { ok: false, error: 'Tidak ada file yang dikirim.' });
        const saved = saveUploadedAttachments(rootDir, files);
        return json(res, 201, { ok: true, attachments: saved });
      }

      if (req.method === 'GET' && p === '/api/attachments/download') {
        const ticketId = String(url.searchParams.get('ticketId') || '').trim();
        const attId = String(url.searchParams.get('attId') || '').trim();
        const index = Number(url.searchParams.get('index') ?? -1);
        const tk = store.get().tickets.find((t) => t.id === ticketId);
        let att = null;
        if (tk) {
          if (attId) {
            att =
              (tk.attachments || []).find((a) => typeof a === 'object' && String(a?.id || '') === attId) ||
              (tk.amoraComments || []).flatMap((c) => c.attachments || []).find((a) => String(a?.id || '') === attId) ||
              null;
          } else if (Array.isArray(tk.attachments) && index >= 0 && index < tk.attachments.length) {
            att = tk.attachments[index];
          }
        }
        if (!tk || !att) {
          return json(res, 404, { ok: false, error: 'Lampiran task tidak ditemukan.' });
        }
        const ctx = await prepareTaskAttachmentsContext([att], rootDir, tk.id, { db, appKey: tk.appKey });
        const item = ctx.items[0];
        if (!item?.absPath || !fs.existsSync(item.absPath)) {
          const attUrl = typeof att === 'string' ? att : att?.url;
          const msg = attUrl
            ? `Lampiran "${item?.name || 'file'}" gagal diunduh dari Amora (${attUrl} -> ${item?.extractedText || '404 Not Found'}). Pastikan Token JWT Amora aktif di menu Setting → Koneksi.`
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
        if (targetTk) {
          await purgeDeletedTicketsArtifacts([targetTk], out.state?.tickets || [], {
            rootDirPath: rootDir,
            execObj: executor,
            notifierObj: amoraNotifier,
          });
        }
        return json(res, 200, { ok: true, state: out.state });
      }

      if (req.method === 'POST' && p === '/api/tickets/stage') {
        const body = await readBody(req);
        const targetId = String(body.ticketId || body.id || '').trim();
        const stage = String(body.stage || '').trim();
        if (!targetId || !stage) {
          return json(res, 400, { ok: false, error: 'Parameter ticketId dan stage wajib diisi.' });
        }
        const targetTk = store.get().tickets.find((t) => t.id === targetId);
        if (!targetTk) return json(res, 404, { ok: false, error: 'Task tidak ditemukan.' });
        if (!checkFloorAccess(req, res, auth, floorOfApp(targetTk.appKey)).ok) return;
        if (executor.getStatus?.()?.runningTicketId === targetId) {
          return json(res, 409, { ok: false, error: `Task ${targetId} sedang dieksekusi AI; hentikan terlebih dahulu sebelum memindahkan kolom.` });
        }
        const prevStage = targetTk.stage;
        const out = store.moveTicketStage(targetId, stage);
        if (!out.moved && out.reason) {
          return json(res, 400, { ok: false, error: out.reason });
        }
        const movedTk = store.get().tickets.find((t) => t.id === targetId);
        let amoraSync = null;
        if (out.moved && movedTk?.externalId) {
          amoraSync = await syncTicketProgressToAmora(process.env, movedTk, { db, rootDir }).catch((e) => ({
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          }));
        }
        let emailNotify = null;
        if (out.moved && prevStage !== 'done' && movedTk?.stage === 'done') {
          reloadMcpEnv(rootDir);
          const emailCfg = resolveEmailConfig(process.env, { db });
          if (opts.sendTaskCompletedFn || emailCfg.configured) {
            emailNotify = await (opts.sendTaskCompletedFn ?? sendTaskCompletedEmails)({
              env: process.env,
              db,
              ticket: movedTk,
              trigger: 'kanban_manual',
              transportFactory: opts.emailTransportFactory,
            }).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
          notifyTelegramTaskDone({ env: process.env, db, ticket: movedTk }).catch(() => undefined);
        }
        return json(res, 200, {
          ok: true,
          moved: out.moved,
          state: store.get(),
          ...(amoraSync ? { amoraSync } : {}),
          ...(emailNotify ? { emailNotify } : {}),
        });
      }

      if (req.method === 'POST' && p === '/api/advance') {
        const body = await readBody(req);
        const beforeState = store.get();
        const targetId = body.ticketId || beforeState.activeTicketId;
        const prevTk = beforeState.tickets.find((t) => t.id === targetId);
        const prevStage = prevTk?.stage;
        const prevOwnerKey = prevTk && prevTk.stage !== 'done' ? roleKeyForApp(STAGE_INFO[prevTk.stage].owner, prevTk.appKey) : null;

        let commitResult = null;
        if (body.autoCommit && prevTk && (prevTk.stage === 'dev_work' || prevTk.stage === 'qa_rework')) {
          const prevApp = findApp(prevTk.appKey);
          const slug = prevTk.devBranch || `${prevTk.kind === 'request' ? 'feat' : 'fix'}/${prevTk.id.toLowerCase()}-${prevApp.key}`;
          const workDir = resolveTicketWorkDir(resolveAppRepoPath(prevApp), prevTk.id);
          const execCommitCtx = executor.getActiveCommitContext?.(prevTk.id);
          const resolvedCommitMsg =
            execCommitCtx?.hasFocusedChecklist && execCommitCtx?.commitMessage
              ? execCommitCtx.commitMessage
              : typeof body.commitMessage === 'string' && body.commitMessage.trim()
                ? body.commitMessage.trim()
                : execCommitCtx?.commitMessage || undefined;
          commitResult = await commitTicketBranch(workDir, slug, resolvedCommitMsg);
        }

        const rawDbQuery = typeof body.dbQuery === 'string' ? body.dbQuery : typeof body.sqlQuery === 'string' ? body.sqlQuery : '';
        let resolvedDbQuery = normalizeSqlQuery(rawDbQuery) || extractSqlFromText(body.summary);
        if (body.toStage === 'done' && prevTk) {
          const prevApp = findApp(prevTk.appKey);
          const dbHints = await inspectTicketDbDiffHints(resolveAppRepoPath(prevApp), prevTk.id).catch(() => null);
          if (!resolvedDbQuery && dbHints?.sqlFilesText) {
            resolvedDbQuery = normalizeSqlQuery(dbHints.sqlFilesText);
          }
          const hasReportOrExec = Boolean(
            body.summary || body.dbQuery || body.sqlQuery || executor.getStatus?.()?.runningTicketId === prevTk.id,
          );
          if (hasReportOrExec) {
            const checklistList = Array.isArray(prevTk.checklist) ? prevTk.checklist : [];
            const pendingChk = checklistList.filter((c) => !c.done);
            const activeChk = pendingChk.length > 0 ? pendingChk : checklistList;
            const allCl = Array.isArray(prevTk.clarifications) ? prevTk.clarifications : [];
            const lastCl = allCl[allCl.length - 1];
            const dbNeed = detectDbMigrationNeed({
              title: prevTk.title,
              description: prevTk.description,
              checklist: activeChk,
              summary: body.summary,
              requiresDbWrite: Boolean(prevTk.requiresDbWrite && !prevTk.dbAdjustedByUser),
              existingDbQuery: prevTk.dbQuery || null,
              latestFollowUp: lastCl?.kind === 'followup' ? lastCl.answer : null,
              diffHints: dbHints,
            });
            if (dbNeed.required && !looksLikeSqlStatements(resolvedDbQuery)) {
              return json(res, 400, {
                ok: false,
                requiresDbQuery: true,
                error: `Task ${prevTk.id} berhubungan dengan database (${dbNeed.reason}). Anda WAJIB melampirkan query SQL MySQL lengkap siap copy-paste di field "dbQuery" pada payload POST /api/advance (mis. CREATE TABLE / ALTER TABLE / INSERT / UPDATE / CREATE PROCEDURE). Gunakan HTTP MCP ${prevApp.mcpDb} secara Read-Only bila perlu mengecek struktur tabel referensi, lalu kirim ulang POST /api/advance beserta "dbQuery".`,
              });
            }
            if (dbNeed.requiresMenuSql && !hasSystemMenuAndAuthSql(resolvedDbQuery)) {
              return json(res, 400, {
                ok: false,
                requiresDbQuery: true,
                requiresMenuSql: true,
                error: `Task ${prevTk.id} membuat module baru (${dbNeed.reason}). Selain query tabel baru (bila ada), Anda WAJIB melampirkan query SQL INSERT untuk \`system_menu\` dan \`system_menu_otorisasi\` di dalam field "dbQuery" pada payload POST /api/advance. Cek \`parent_menu\`, \`link_menu\`, \`urutan\` pada \`system_menu\` serta \`id_role\` pada \`system_role\` via MCP ${prevApp.mcpDb} Read-Only, lalu kirim ulang POST /api/advance beserta query lengkapnya.`,
              });
            }
          }
        }

        const nextState = store.advance({
          ticketId: body.ticketId,
          failQa: body.failQa,
          rejectPm: body.rejectPm,
          reason: body.reason,
          summary: body.summary,
          dbQuery: resolvedDbQuery || undefined,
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
        const managedByExecutorDone = Boolean(tk?.stage === 'done' && executor.getStatus?.()?.runningTicketId === tk.id);
        if (tk?.externalId && tk.source !== 'rustrak' && !managedByExecutorDone) {
          syncTicketProgressToAmora(process.env, tk, { db, rootDir, appKey: tk.appKey }).catch(() => undefined);
        }
        let emailNotify = null;
        if (tk?.stage === 'done' && prevStage !== 'done' && !managedByExecutorDone) {
          reloadMcpEnv(rootDir);
          const emailCfg = resolveEmailConfig(process.env, { db });
          if (opts.sendTaskCompletedFn || emailCfg.configured) {
            emailNotify = await (opts.sendTaskCompletedFn ?? sendTaskCompletedEmails)({
              env: process.env,
              db,
              ticket: tk,
              trigger: 'workflow_advance',
              transportFactory: opts.emailTransportFactory,
            }).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
          notifyTelegramTaskDone({ env: process.env, db, ticket: tk }).catch(() => undefined);
        }
        if (tk?.stage === 'pm_clarify' && prevStage !== 'pm_clarify' && !managedByExecutorDone) {
          notifyTelegramPmClarify({
            env: process.env,
            db,
            ticket: tk,
            onMessageSent: (cid, mid, tid) => telegramManager?.rememberClarifyMessage?.(cid, mid, tid),
          }).catch(() => undefined);
        }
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
          ...(emailNotify ? { emailNotify } : {}),
        });
      }

      if (req.method === 'POST' && p === '/api/tickets/clarify') {
        const body = await readBody(req);
        const clarifyTargetId = body.ticketId || store.get().activeTicketId;
        const clarifyTk = store.get().tickets.find((t) => t.id === clarifyTargetId);
        if (clarifyTk && !checkFloorAccess(req, res, auth, floorOfApp(clarifyTk.appKey)).ok) return;
        const wasDone = clarifyTk?.stage === 'done';
        const nextState = store.clarify({
          ticketId: body.ticketId,
          title: body.title,
          clarification: body.clarification,
        });
        const targetId = body.ticketId || nextState.activeTicketId;
        const tk = nextState.tickets.find((t) => t.id === targetId);
        executor.notifyStageProgress?.(tk, 'clarify');
        if (tk?.externalId && body.clarification) {
          const cmtPrefix = wasDone
            ? `[Kantor AI · ${tk.id}] Prompt Lanjutan / Revisi dari Operator:`
            : `[Kantor AI · ${tk.id}] Klarifikasi dari Operator:`;
          writeBackAmoraComment(
            process.env,
            tk.externalId,
            `${cmtPrefix}\n${String(body.clarification).trim()}`,
            '',
            { db, rootDir, appKey: tk.appKey },
          ).catch(() => undefined);
        }
        return json(res, 200, { ok: true, state: nextState });
      }

      if (req.method === 'POST' && p === '/api/tickets/execute') {
        const body = await readBody(req);
        let curState = store.get();
        const targetId = String(body.ticketId || curState.activeTicketId || '');
        let ticket = curState.tickets.find((t) => t.id === targetId) ?? null;
        const targetFloorKey = ticket ? String(floorOfApp(ticket.appKey)) : '1';
        const acct = await (aiStore.getAccountStatus?.(false) ?? Promise.resolve({ signedIn: true }));
        const aiSnap = aiStore.get();
        const floorReady = Boolean(aiSnap?.floorReadiness?.[targetFloorKey]?.ready);
        if (!floorReady && (!acct?.signedIn || aiSnap?.loginSession?.active)) {
          return json(res, 400, {
            ok: false,
            error: 'Engine AI belum siap (login Antigravity atau pilih profil Claude / OpenAI-Compatible di Setting AI).',
            execution: executor.getStatus(),
            state: store.get(),
          });
        }
        if (ticket) {
          const fc = checkFloorAccess(req, res, auth, floorOfApp(ticket.appKey));
          if (!fc.ok) return;
          const opName = fc.floorAccess.floors[String(floorOfApp(ticket.appKey))]?.operator;
          if (opName) db?.logSecurityEvent?.('floor', 'execute_ticket', `${ticket.id} (Lt.${floorOfApp(ticket.appKey)}) oleh ${opName}`);
          if (typeof body.followUpPrompt === 'string' && body.followUpPrompt.trim()) {
            curState = store.clarify({ ticketId: ticket.id, clarification: body.followUpPrompt.trim() });
            ticket = curState.tickets.find((t) => t.id === ticket.id) ?? ticket;
            executor.notifyStageProgress?.(ticket, 'clarify');
          }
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
          mcpDb: app.mcpDb,
          mergeStatus: tk.mergeStatus || null,
          worktreeCleaned: Boolean(tk.worktreeCleaned),
          dbQuery: tk.dbQuery || null,
          requiresDbWrite: Boolean(tk.requiresDbWrite),
          dbAdjustedByUser: Boolean(tk.dbAdjustedByUser),
          ...diff,
        });
      }

      if (req.method === 'POST' && p === '/api/tickets/git-merge') {
        reloadMcpEnv(rootDir);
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
            error: 'Worktree sementara untuk task ini sudah dihapus.',
            state: store.get(),
          });
        }
        const app = findApp(tk.appKey);
        const repoPath = resolveAppRepoPath(app);
        const slug = tk.devBranch || `${tk.kind === 'request' ? 'feat' : 'fix'}/${tk.id.toLowerCase()}-${app.key}`;
        const out = await mergeTicketWorktreeToBase(repoPath, tk.id, slug, {
          cleanupAfter: body.cleanupAfter !== false,
          targetBranch: typeof body.targetBranch === 'string' ? body.targetBranch : '',
          pushAfter: body.pushAfter,
        });
        if (!out.ok) {
          return json(res, 400, { ...out, state: store.get() });
        }
        const targetKind = out.baseBranch === 'production' ? 'production' : 'development';
        const nextState = store.mergeBranch(targetKind, tk.id, out.branch || slug);
        db?.logSecurityEvent?.(
          'git',
          'merge_branch',
          `${out.branch || slug} -> ${out.baseBranch} (${out.mergeCommitHash || '-'})${out.pushed ? ' + pushed' : ''}`,
        );
        executor.refreshRepo?.(tk.appKey, tk.id).catch(() => undefined);
        return json(res, 200, { ...out, state: nextState });
      }

      if (req.method === 'POST' && p === '/api/tickets/git-push') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const targetId = String(body.ticketId || store.get().activeTicketId || '');
        if (!targetId) {
          return json(res, 400, { ok: false, error: 'Parameter ticketId wajib diisi.' });
        }
        const tk = store.get().tickets.find((t) => t.id === targetId);
        if (!tk) {
          return json(res, 404, { ok: false, error: `Tiket ${targetId} tidak ditemukan.` });
        }
        if (!checkFloorAccess(req, res, auth, floorOfApp(tk.appKey)).ok) return;
        const app = findApp(tk.appKey);
        const repoPath = resolveAppRepoPath(app);
        const branchSlug =
          typeof body.branch === 'string' && body.branch.trim()
            ? body.branch.trim()
            : tk.devBranch || `${tk.kind === 'request' ? 'feat' : 'fix'}/${tk.id.toLowerCase()}-${app.key}`;
        const out = await pushBranchToOrigin(repoPath, branchSlug, {
          db,
          floor: floorOfApp(tk.appKey),
          appKey: tk.appKey,
        });
        if (!out.pushed) {
          return json(res, 400, { ok: false, ...out, state: store.get() });
        }
        db?.logSecurityEvent?.('git', 'push_branch', `origin/${branchSlug} (${tk.id})`);
        return json(res, 200, { ok: true, ...out, state: store.get() });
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
            error: 'Worktree sementara untuk task ini sudah dihapus.',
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
        const targetId = String(body.ticketId || store.get().activeTicketId || '');
        const activeTk = store.get().tickets.find((t) => t.id === targetId);
        if (activeTk && !checkFloorAccess(req, res, auth, floorOfApp(activeTk.appKey)).ok) return;
        return json(res, 200, { state: store.confirmDb(body.note, targetId || undefined) });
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
        const auditFloorKey = String(floorOfApp(appKey));
        if (!checkFloorAccess(req, res, auth, floorOfApp(appKey)).ok) return;
        const acct = await (aiStore.getAccountStatus?.(false) ?? Promise.resolve({ signedIn: true }));
        const aiSnap = aiStore.get();
        const floorReady = Boolean(aiSnap?.floorReadiness?.[auditFloorKey]?.ready);
        if (!floorReady && (!acct?.signedIn || aiSnap.loginSession?.active)) {
          return json(res, 400, {
            ok: false,
            error: 'Engine AI lantai ini belum siap. Login Antigravity atau pilih provider di Setting → Providers.',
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
        const beforeIds = new Set((store.get()?.tickets || []).map((t) => t.id));
        const nextWebhookState = store.addTicket(norm);
        const createdWebhookTk =
          (nextWebhookState?.tickets || []).find((t) => !beforeIds.has(t.id)) ??
          nextWebhookState?.tickets?.[0] ??
          norm;
        amoraNotifier.recordNewTasks([createdWebhookTk], 'webhook');
        notifyTelegramNewTasks({ env: process.env, db, tickets: [createdWebhookTk], origin: 'amora_webhook' }).catch(() => undefined);
        return json(res, 201, { ok: true, state: nextWebhookState });
      }

      if (req.method === 'POST' && p === '/api/amora/token') {
        const body = await readBody(req).catch(() => ({}));
        const floorNum = body.floor === 2 || String(body.floor) === '2' || body.appKey === 'akuntansi' ? 2 : 1;
        if (!checkFloorAccess(req, res, auth, floorNum).ok) return;
        const token = String(body.token || '').trim();
        if (!db) {
          return json(res, 500, { ok: false, error: 'Penyimpanan terenkripsi tidak tersedia pada mode ini.' });
        }
        const secretKey = `amora_api_token_${floorNum}`;
        if (token) {
          db.setSecret(secretKey, token);
          db.logSecurityEvent?.('amora', 'token_updated', `Token JWT Amora Lt.${floorNum} diperbarui lewat Setting UI`);
        } else {
          db.deleteKey(secretKey);
          db.logSecurityEvent?.('amora', 'token_cleared', `Token JWT Amora Lt.${floorNum} dihapus lewat Setting UI`);
        }
        db.deleteKey?.('amora_api_token');
        const floorApp = floorNum === 2 ? 'akuntansi' : 'inventori';
        await syncAndImportAmoraTasks(store, process.env, { appKey: floorApp, db, rootDir, amoraNotifier }).catch(() => undefined);
        const connection = await testAmoraConnection(process.env, { db, rootDir });
        return json(res, 200, {
          ok: true,
          floor: floorNum,
          amora: getAmoraStatus(process.env, { db, rootDir }),
          connection,
          state: store.get(),
        });
      }

      if (req.method === 'POST' && p === '/api/git/credentials') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const floorNum = body.floor === 2 || String(body.floor) === '2' || body.appKey === 'akuntansi' ? 2 : 1;
        if (!checkFloorAccess(req, res, auth, floorNum).ok) return;
        if (!db) {
          return json(res, 500, { ok: false, error: 'Penyimpanan terenkripsi tidak tersedia pada mode ini.' });
        }
        const secretKey = `git_credentials_${floorNum}`;
        const clear = Boolean(body.clear);
        const rawUser = String(body.username ?? '').trim();
        const rawToken = String(body.token ?? '').trim();
        if (clear || (!rawUser && !rawToken)) {
          db.deleteKey(secretKey);
          db.logSecurityEvent?.('git', 'credentials_cleared', `Kredensial Git Lt.${floorNum} dihapus lewat Setting UI`);
          return json(res, 200, {
            ok: true,
            floor: floorNum,
            cleared: true,
            git: getGitCredentialsStatus(process.env, { db }),
          });
        }
        const curCred = resolveFloorGitCredentials(floorNum, process.env, { db, strictFloor: true });
        const curDbUser = curCred.source === 'db_secret' ? curCred.rawUsername : '';
        const curDbToken = curCred.source === 'db_secret' ? curCred.token : '';
        const finalUser = rawUser || curDbUser;
        const finalToken = rawToken || curDbToken;
        if (!finalUser || !finalToken) {
          return json(res, 400, {
            ok: false,
            error: !finalUser
              ? `GIT_USERNAME Lantai ${floorNum} wajib diisi.`
              : `GIT_TOKEN Lantai ${floorNum} wajib diisi.`,
          });
        }
        db.setSecret(
          secretKey,
          JSON.stringify({ username: finalUser, token: finalToken, updatedAt: new Date().toISOString() }),
        );
        db.logSecurityEvent?.('git', 'credentials_updated', `Kredensial Git Lt.${floorNum} (${finalUser}) diperbarui lewat Setting UI`);
        return json(res, 200, {
          ok: true,
          floor: floorNum,
          cleared: false,
          git: getGitCredentialsStatus(process.env, { db }),
        });
      }

      if (req.method === 'GET' && p === '/api/email/status') {
        reloadMcpEnv(rootDir);
        return json(res, 200, { ok: true, email: getEmailStatus(process.env, { db }) });
      }

      if (req.method === 'POST' && p === '/api/email/config') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const touchesF1 = 'toFloor1' in body;
        const touchesF2 = 'toFloor2' in body;
        const touchesGlobalOrSmtp = [
          'enabled',
          'host',
          'port',
          'secure',
          'user',
          'pass',
          'clearPass',
          'from',
          'toGlobal',
          'clearSmtp',
          'clearAll',
        ].some((k) => k in body);
        const accessScope =
          touchesGlobalOrSmtp || (touchesF1 && touchesF2)
            ? 'all'
            : touchesF1
              ? 1
              : touchesF2
                ? 2
                : 'all';
        if (!checkFloorAccess(req, res, auth, accessScope).ok) return;
        if (!db) {
          return json(res, 500, { ok: false, error: 'Penyimpanan terenkripsi tidak tersedia pada mode ini.' });
        }
        saveStoredEmailConfig(db, body);
        const touchesSmtp = ['host', 'port', 'secure', 'user', 'pass', 'clearPass', 'clearSmtp', 'clearAll'].some(
          (k) => k in body,
        );
        let verify = null;
        if (touchesSmtp || body.verify === true) {
          const curCfg = resolveEmailConfig(process.env, { db });
          if (curCfg.smtpConfigured) {
            verify = await verifySmtpConnection({
              env: process.env,
              db,
              transportFactory: opts.emailTransportFactory,
            });
          } else {
            db.deleteKey?.('email_last_verify_status');
          }
        }
        db.logSecurityEvent?.('email', 'config_updated', `Pengaturan email diperbarui (${accessScope})`);
        return json(res, 200, { ok: true, verify, email: getEmailStatus(process.env, { db }) });
      }

      if (req.method === 'POST' && p === '/api/email/test') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const rawScope = body.scope === 'floor1' || body.scope === 'floor2' || body.scope === 'global' ? body.scope : 'auto';
        const accessTarget = rawScope === 'floor1' ? 1 : rawScope === 'floor2' ? 2 : 'all';
        if (!checkFloorAccess(req, res, auth, accessTarget).ok) return;
        const out = await sendTestEmail({
          env: process.env,
          db,
          to: body.to,
          scope: rawScope,
          transportFactory: opts.emailTransportFactory,
        });
        return json(res, out.ok ? 200 : 400, { ...out, email: getEmailStatus(process.env, { db }) });
      }

      if (req.method === 'POST' && p === '/api/email/send-anomaly') {
        reloadMcpEnv(rootDir);
        if (!checkFloorAccess(req, res, auth, 'all').ok) return;
        const body = await readBody(req).catch(() => ({}));
        const clock = getClockPartsInZone(new Date(), getAuditTimezone());
        const mcpStatus = getMcpConfigStatus(process.env);
        let invRes = null;
        let akRes = null;
        if (body.runAudit !== false) {
          invRes = await executeAudit(store, 'inventori').catch((err) => ({
            mode: 'error',
            mcp: { ok: false, error: err instanceof Error ? err.message : String(err) },
          }));
          if (mcpStatus.akuntansi?.configured) {
            akRes = await executeAudit(store, 'akuntansi').catch((err) => ({
              mode: 'error',
              mcp: { ok: false, error: err instanceof Error ? err.message : String(err) },
            }));
          }
        }
        const floorReports = buildAnomalyEmailFloorReports({
          invResult: invRes,
          akResult: akRes,
          storeState: store.get(),
          mcpStatus,
          clock,
        });
        const sendOut = await sendAnomalyEmails({
          env: process.env,
          db,
          floorReports,
          dateLabel: clock.indoDate,
          timeLabel: clock.hm,
          transportFactory: opts.emailTransportFactory,
        });
        notifyTelegramAnomalyAudit({
          env: process.env,
          db,
          floorReports,
          dateLabel: clock.indoDate,
          timeLabel: clock.hm,
        }).catch(() => undefined);
        return json(res, sendOut.ok || sendOut.partialOk ? 200 : 400, {
          ...sendOut,
          state: store.get(),
          email: getEmailStatus(process.env, { db }),
        });
      }

      // ─── Notifikasi & Bot Telegram 2-Arah (`/api/telegram/*`) ───────────────
      if (req.method === 'GET' && p === '/api/telegram/status') {
        reloadMcpEnv(rootDir);
        return json(res, 200, {
          ok: true,
          telegram: getTelegramStatus(process.env, { db, pollerStats: telegramManager?.getPollerStats?.() }),
        });
      }

      if (req.method === 'POST' && p === '/api/telegram/config') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const touchesF1 = ['botToken1', 'clearToken1', 'chatFloor1'].some((k) => k in body);
        const touchesF2 = ['botToken2', 'clearToken2', 'chatFloor2'].some((k) => k in body);
        const touchesGlobal = ['botTokenGlobal', 'clearTokenGlobal', 'chatGlobal', 'enabled', 'interactiveEnabled', 'events'].some(
          (k) => k in body,
        );
        if (touchesF1 && !checkFloorAccess(req, res, auth, 1).ok) return;
        if (touchesF2 && !checkFloorAccess(req, res, auth, 2).ok) return;
        if ((touchesGlobal || (!touchesF1 && !touchesF2)) && !touchesF1 && !touchesF2) {
          if (!checkProviderAccess(req, res, auth).ok) return;
        }
        if (!db) {
          return json(res, 500, { ok: false, error: 'Penyimpanan terenkripsi tidak tersedia pada mode ini.' });
        }
        const out = await saveTelegramConfig(db, body, process.env, {
          verify: body.verify !== false,
          ...(opts.telegramFetchFn ? { fetchFn: opts.telegramFetchFn } : {}),
        });
        telegramManager?.syncPollers?.();
        return json(res, 200, {
          ...out,
          telegram: getTelegramStatus(process.env, { db, pollerStats: telegramManager?.getPollerStats?.() }),
        });
      }

      if (req.method === 'POST' && p === '/api/telegram/test') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const scope = body.scope === 'floor1' || body.scope === 'floor2' ? body.scope : 'global';
        if (scope === 'floor1') {
          if (!checkFloorAccess(req, res, auth, 1).ok) return;
        } else if (scope === 'floor2') {
          if (!checkFloorAccess(req, res, auth, 2).ok) return;
        } else {
          if (!checkProviderAccess(req, res, auth).ok) return;
        }
        const out = await sendTelegramTest({
          env: process.env,
          db,
          scope,
          ...(opts.telegramFetchFn ? { fetchFn: opts.telegramFetchFn } : {}),
        });
        telegramManager?.syncPollers?.();
        return json(res, out.ok ? 200 : 400, {
          ...out,
          telegram: getTelegramStatus(process.env, { db, pollerStats: telegramManager?.getPollerStats?.() }),
        });
      }

      if (req.method === 'GET' && p === '/api/amora/notifications') {
        const fl = Number(url.searchParams.get('floor') || 0);
        const out = await fetchAmoraNotifications(process.env, { db, rootDir, ...(fl === 1 || fl === 2 ? { floor: fl } : {}) });
        return json(res, 200, out);
      }

      if (req.method === 'POST' && p === '/api/amora/alerts/clear') {
        await readBody(req).catch(() => ({}));
        amoraNotifier.clear?.();
        return json(res, 200, { ok: true, amoraAlerts: [] });
      }

      if (req.method === 'POST' && p === '/api/amora/comment') {
        const body = await readBody(req, 25 * 1024 * 1024).catch(() => ({}));
        const targetId = String(body.ticketId || '').trim();
        const comment = String(body.comment || body.text || '').trim();
        const files = Array.isArray(body.files)
          ? body.files.filter((f) => f && f.name && f.dataBase64).slice(0, 6)
          : [];
        if (!targetId || (!comment && files.length === 0)) {
          return json(res, 400, { ok: false, error: 'Parameter ticketId dan komentar atau lampiran wajib diisi.' });
        }
        const tk = store.get().tickets.find((t) => t.id === targetId);
        if (!tk) return json(res, 404, { ok: false, error: 'Task tidak ditemukan.' });
        if (!checkFloorAccess(req, res, auth, floorOfApp(tk.appKey)).ok) return;
        if (!tk.externalId || !/^\d+$/.test(String(tk.externalId).trim())) {
          return json(res, 400, { ok: false, error: 'Task manual lokal tidak terhubung ke card Amora.' });
        }
        const textWithTag = !comment
          ? ''
          : comment.includes('[Kantor AI')
            ? comment
            : `[Kantor AI · ${tk.id}] ${comment}`;
        const out = await writeBackAmoraComment(process.env, tk.externalId, textWithTag, '', {
          db,
          rootDir,
          appKey: tk.appKey,
          files,
        });
        if (!out.ok) {
          return json(res, 400, { ok: false, error: out.error || (out.skipped === 'no_permission' ? 'Akun JWT tidak punya izin komentar pada card Amora ini.' : 'Write-Back komentar gagal.') });
        }
        const localAttachments =
          out.attachments?.length
            ? out.attachments
            : files.map((f) => ({
                name: String(f.name || 'lampiran'),
                ...(f.mimeType ? { mimeType: String(f.mimeType) } : {}),
                ...(typeof f.size === 'number' ? { size: f.size } : {}),
                source: 'amora_comment',
              }));
        const nextComments = [
          ...(tk.amoraComments || []),
          {
            ...(out.commentId ? { id: String(out.commentId) } : {}),
            author: out.author || 'Kantor AI (Write-Back)',
            ...(out.senderId ? { senderId: out.senderId } : {}),
            text: textWithTag,
            createdAt: out.createdAt || new Date().toISOString(),
            ...(localAttachments.length > 0 ? { attachments: localAttachments } : {}),
          },
        ];
        const nextAttachments = [...(tk.attachments || []), ...localAttachments.filter((la) => !la.id || !(tk.attachments || []).some((ea) => typeof ea === 'object' && ea?.id === la.id))];
        const syncedState =
          store.syncTicketChecklist(tk.id, tk.checklist || [], tk.description, nextAttachments, nextComments).state ?? store.get();
        return json(res, 201, { ok: true, commentId: out.commentId, state: syncedState });
      }

      if (req.method === 'POST' && p === '/api/amora/sync') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const appKey = body.appKey === 'inventori' || body.appKey === 'akuntansi' ? body.appKey : undefined;
        const result = await syncAndImportAmoraTasks(store, process.env, { appKey, db, rootDir, amoraNotifier });
        return json(res, 200, { ...result, state: store.get() });
      }

      if (req.method === 'POST' && p === '/api/rustrak/webhook') {
        const expected = resolveRustrakWebhookSecret(process.env, { db });
        const provided = String(req.headers['x-webhook-secret'] || url.searchParams.get('secret') || '').trim();
        if (expected) {
          const a = Buffer.from(provided);
          const b = Buffer.from(expected);
          if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            return json(res, 401, { ok: false, error: 'Webhook secret Rustrak tidak sesuai.' });
          }
        }
        const body = await readBody(req).catch(() => ({}));
        const out = await ingestRustrakWebhookEvent(store, body, url.searchParams, process.env, { db, amoraNotifier });
        if (out?.action === 'created' && out.ticket) {
          notifyTelegramNewTasks({ env: process.env, db, tickets: [out.ticket], origin: 'rustrak_webhook' }).catch(() => undefined);
        }
        return json(res, out?.action === 'created' ? 201 : 200, { ...out, state: store.get() });
      }

      if (req.method === 'GET' && p === '/api/rustrak/status') {
        reloadMcpEnv(rootDir);
        return json(res, 200, { ok: true, rustrak: getRustrakStatus(process.env, { db }) });
      }

      if (req.method === 'POST' && p === '/api/rustrak/config') {
        const body = await readBody(req).catch(() => ({}));
        const floorNum = body.floor === 2 || String(body.floor) === '2' || body.appKey === 'akuntansi' ? 2 : 1;
        if (!checkFloorAccess(req, res, auth, floorNum).ok) return;
        if (!db) return json(res, 500, { ok: false, error: 'Penyimpanan database tidak tersedia.' });
        const rustrak = saveRustrakConfig(db, { ...body, floor: floorNum }, process.env);
        const connection = await testRustrakConnection(process.env, { db }, floorNum).catch(() => null);
        return json(res, 200, { ok: true, floor: floorNum, rustrak, connection });
      }

      if (req.method === 'POST' && p === '/api/rustrak/test') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const floorNum = body.floor ? (Number(body.floor) === 2 ? 2 : 1) : body.appKey === 'akuntansi' ? 2 : body.appKey === 'inventori' ? 1 : null;
        const result = await testRustrakConnection(process.env, { db }, floorNum);
        return json(res, 200, { ...result, rustrak: getRustrakStatus(process.env, { db }) });
      }

      if (req.method === 'POST' && p === '/api/rustrak/sync') {
        reloadMcpEnv(rootDir);
        const body = await readBody(req).catch(() => ({}));
        const floorNum = body.floor === 2 || String(body.floor) === '2' || body.appKey === 'akuntansi' ? 2 : body.floor === 1 || String(body.floor) === '1' || body.appKey === 'inventori' ? 1 : null;
        if (floorNum && !checkFloorAccess(req, res, auth, floorNum).ok) return;
        if (!floorNum && !checkFloorAccess(req, res, auth, 'all').ok) return;
        if (floorNum) {
          const appKey = floorNum === 2 ? 'akuntansi' : 'inventori';
          const anomKey = roleKeyForApp('anomali', appKey);
          if (coordinator.isUiActive() && coordinator.getPhases()[anomKey] !== 'ready') {
            await coordinator.waitForReady(anomKey, 4500);
          }
          const out = await syncRustrakIssuesForFloor(store, floorNum, process.env, { db, amoraNotifier, origin: 'rustrak_manual' });
          if (out?.newTickets?.length > 0) {
            notifyTelegramNewTasks({ env: process.env, db, tickets: out.newTickets, origin: 'rustrak_sync' }).catch(() => undefined);
          }
          return json(res, 200, { ...out, state: store.get(), rustrak: getRustrakStatus(process.env, { db }) });
        }
        const out = await syncAllRustrakIssues(store, process.env, { db, amoraNotifier, origin: 'rustrak_manual' });
        if (out?.newTickets?.length > 0) {
          notifyTelegramNewTasks({ env: process.env, db, tickets: out.newTickets, origin: 'rustrak_sync' }).catch(() => undefined);
        }
        return json(res, 200, { ...out, state: store.get(), rustrak: getRustrakStatus(process.env, { db }) });
      }

      if (req.method === 'GET' && p === '/api/rustrak/replay-summary') {
        const reqId = String(url.searchParams.get('id') || url.searchParams.get('requestId') || '').trim();
        const floorNum = url.searchParams.get('floor') === '1' ? 1 : 2;
        const cfg = resolveRustrakFloorConfig(floorNum, process.env, { db });
        const out = await summarizeRrwebReplay(reqId, cfg);
        return json(res, out.ok ? 200 : 404, { ...out, replayUrl: reqId ? `${cfg.rrwebPublicUrl}/player?id=${encodeURIComponent(reqId)}` : '' });
      }

      if (req.method === 'POST' && p === '/api/rustrak/resolve') {
        const body = await readBody(req).catch(() => ({}));
        const ticketId = String(body.ticketId || '').trim();
        const tk = ticketId ? store.get()?.tickets?.find((t) => t.id === ticketId) : null;
        const floorNum = tk ? floorOfApp(tk.appKey) : body.floor === 1 ? 1 : 2;
        if (!checkFloorAccess(req, res, auth, floorNum).ok) return;
        const projectId = Number(body.projectId || tk?.observability?.projectId || 0);
        const issueId = String(body.issueId || tk?.observability?.issueId || '').trim();
        const correlatedList = Array.isArray(tk?.observability?.correlatedIssues) && tk.observability.correlatedIssues.length > 0
          ? tk.observability.correlatedIssues
          : projectId && issueId
            ? [{ projectId, issueId }]
            : [];
        if (correlatedList.length === 0) {
          return json(res, 400, { ok: false, error: 'Parameter projectId & issueId Rustrak wajib tersedia.' });
        }
        const cfg = resolveRustrakFloorConfig(floorNum, process.env, { db });
        const resolvedIssues = [];
        const errors = [];
        for (const pair of correlatedList) {
          const r = await resolveRustrakIssue(cfg, pair.projectId, pair.issueId);
          if (r.ok) resolvedIssues.push(pair);
          else errors.push(`#${pair.projectId}/${pair.issueId}: ${r.error || 'gagal'}`);
        }
        const ok = resolvedIssues.length > 0 && errors.length === 0;
        if (resolvedIssues.length > 0 && tk) store.markRustrakResolved(tk.id);
        return json(res, resolvedIssues.length > 0 ? 200 : 502, {
          ok,
          resolvedIssues,
          ...(errors.length ? { errors, error: errors.join('; ') } : {}),
          state: store.get(),
        });
      }

      if (req.method === 'POST' && p === '/api/connections/test') {
        reloadMcpEnv(rootDir);
        const [mcpRes, amoraRes, rustrakRes] = await Promise.all([
          testMcpConnections(process.env),
          testAmoraConnection(process.env, { db, rootDir }),
          testRustrakConnection(process.env, { db }),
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
          (!rustrakRes.configured || rustrakRes.ok) &&
          skillsOk;
        return json(res, 200, {
          ok: true,
          allOk,
          testedAt,
          mcpInventori: mcpRes.inventori,
          mcpAkuntansi: mcpRes.akuntansi,
          amora: amoraRes,
          rustrak: rustrakRes,
          skills: {
            ok: skillsOk,
            count: skillsSummary.count ?? 0,
            activeCount: skillsSummary.activeCount ?? 0,
            message: skillsMsg,
          },
        });
      }

      if (req.method === 'POST' && p === '/api/chat') {
        const body = await readBody(req, 25 * 1024 * 1024);
        const msg = String(body?.message || '').trim();
        const files = Array.isArray(body?.files) ? body.files.slice(0, 6) : [];
        const attachmentsContext = Array.isArray(body?.attachmentsContext) ? body.attachmentsContext.slice(0, 6) : [];
        if (!msg && files.length === 0 && attachmentsContext.length === 0) {
          return json(res, 400, { ok: false, error: 'Pesan atau lampiran file tidak boleh kosong.' });
        }
        if (msg.length > 4000) return json(res, 400, { ok: false, error: 'Pesan terlalu panjang (maks. 4000 karakter).' });
        const history = Array.isArray(body?.history) ? body.history.slice(-12) : [];
        const activeFloor = body?.activeFloor === 2 ? 2 : body?.activeFloor === 'all' ? 'all' : 1;
        const systemPrompt = typeof body?.systemPrompt === 'string' ? body.systemPrompt.slice(0, 1500) : '';
        const temperature = body?.temperature;
        const regenerate = Boolean(body?.regenerate);
        const variationSeed = body?.variationSeed ?? null;
        const result = await processAgentChat({
          message: msg,
          files,
          attachmentsContext,
          history,
          activeFloor,
          systemPrompt,
          temperature,
          regenerate,
          variationSeed,
          rootDir,
          state: store.get(),
          aiStore,
          integrations: {
            amora: getAmoraStatus(process.env, { db, rootDir }),
            mcp: getMcpConfigStatus(process.env),
            git: getGitCredentialsStatus(process.env, { db }),
            email: getEmailStatus(process.env, { db }),
            telegram: getTelegramStatus(process.env, { db, pollerStats: telegramManager?.getPollerStats?.() }),
            rustrak: getRustrakStatus(process.env, { db }),
            skills: skillsStore.getSummary(),
          },
          floorAccess: toPublicFloorAccess(resolveFloorAccess(req, auth)),
          execution: executor.getStatus(),
          skills: skillsStore.list(),
          knowledgeDocs: readKnowledgeDocs(rootDir),
        });
        return json(res, 200, result);
      }

      if (req.method === 'GET' && p === '/api/chat/attachments') {
        const rawFile = String(url.searchParams.get('file') || '').trim();
        const fileName = path.basename(rawFile);
        if (!fileName || fileName !== rawFile || rawFile.includes('\0')) {
          return json(res, 400, { ok: false, error: 'Nama file lampiran chat tidak valid.' });
        }
        const chatDir = path.resolve(resolveAttachmentsDir(rootDir), 'chat');
        const resolved = path.resolve(chatDir, fileName);
        if (
          !resolved.startsWith(`${chatDir}${path.sep}`) ||
          !fs.existsSync(resolved) ||
          !fs.statSync(resolved).isFile()
        ) {
          return json(res, 404, { ok: false, error: 'Lampiran chat tidak ditemukan.' });
        }
        const ext = path.extname(resolved).toLowerCase();
        const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
        const safeName = fileName.replace(/["\r\n]/g, '_');
        res.writeHead(200, {
          'Content-Type': mime,
          'Content-Disposition': `inline; filename="${safeName}"`,
          'Cache-Control': 'private, max-age=3600',
          ...SECURITY_HEADERS,
        });
        return res.end(fs.readFileSync(resolved));
      }

      if ((req.method === 'POST' || req.method === 'DELETE') && p === '/api/chat/clear') {
        const out = clearChatAttachments(rootDir);
        return json(res, 200, { ok: true, deletedCount: out.deletedCount });
      }

      if (req.method === 'POST' && p === '/api/reset') {
        if (!checkFloorAccess(req, res, auth, 'all').ok) return;
        const execState = executor.resetExecution?.({ clearLogs: true }) ?? executor.getStatus?.() ?? null;
        executor.clearAllLogs?.();
        amoraNotifier.clear?.();
        clearAllTaskAttachments(rootDir);
        clearChatAttachments(rootDir);
        const uniqueRepos = [...new Set(APP_CATALOG.map((a) => resolveAppRepoPath(a)).filter(Boolean))];
        await Promise.all(uniqueRepos.map((rp) => cleanupTicketWorktrees(rp, null, { force: true }).catch(() => undefined)));
        return json(res, 200, { state: store.reset(), ...(execState ? { execution: execState } : {}) });
      }

      return json(res, 404, { error: `Endpoint tidak ditemukan: ${p}` });
    } catch (e) {
      return json(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  };
}

async function purgeDeletedTicketsArtifacts(
  removedTickets = [],
  remainingTickets = [],
  { rootDirPath = rootDir, execObj = defaultExecutor, notifierObj = defaultAmoraNotifier } = {},
) {
  const list = (Array.isArray(removedTickets) ? removedTickets : []).filter((t) => t && t.id);
  if (list.length === 0) return;
  const ids = list.map((t) => t.id);
  notifierObj?.removeByTicketIds?.(ids);
  for (const tk of list) {
    cleanupTicketAttachments(rootDirPath, tk, remainingTickets);
    execObj?.clearTicketArtifacts?.(tk.id);
  }
  await Promise.allSettled(
    list.map((tk) => {
      const rp = resolveAppRepoPath(findApp(tk.appKey));
      return rp ? cleanupTicketWorktrees(rp, tk.id, { force: true }).catch(() => undefined) : Promise.resolve();
    }),
  );
}

export function createWorkerServer(opts = {}) {
  return http.createServer(createApiHandler(opts));
}

function buildAnomalyFloorEntry({ floor, appKey, appName, database, auditResult, storeState, clock }) {
  if (auditResult) {
    if (auditResult.mode === 'mcp_live') {
      const mcp = auditResult.mcp || {};
      let details = Array.isArray(mcp.details) && mcp.details.length > 0 ? mcp.details : null;
      let totalCount = mcp.totalCount;
      if (!details) {
        const latest = (storeState?.anomalies || []).find(
          (a) => a.appKey === appKey && (!clock?.indoDate || a.reportedDate === clock.indoDate),
        );
        if (latest) {
          details = latest.details || [];
          if (totalCount === undefined) totalCount = latest.count;
        }
      }
      if (!details || details.length === 0) {
        details = [
          {
            judul: `Database ${appName} Aman — Tidak Ada Anomali`,
            rincian: `Pemeriksaan audit harian pada ${database || appKey} selesai dengan 0 temuan.`,
            tabel: `Audit ${clock?.hm || '09:00'} · ${database || appKey}`,
            jumlah: 0,
            tingkat: 'sedang',
          },
        ];
      }
      const computedTotal =
        totalCount !== undefined ? Number(totalCount) : details.reduce((s, d) => s + Number(d.jumlah || 0), 0);
      return {
        floor,
        appKey,
        appName,
        pdam: mcp.pdam || 'PDAM Tirta Sukapura',
        database,
        ok: true,
        error: null,
        totalCount: computedTotal,
        details,
      };
    }
    return {
      floor,
      appKey,
      appName,
      pdam: 'PDAM Tirta Sukapura',
      database,
      ok: false,
      error: auditResult.mcp?.error || auditResult.mcp?.reason || 'Audit MCP gagal dijalankan.',
      totalCount: 0,
      details: [],
    };
  }

  const latest = (storeState?.anomalies || []).find((a) => a.appKey === appKey);
  if (latest) {
    return {
      floor,
      appKey,
      appName,
      pdam: latest.pdam || 'PDAM Tirta Sukapura',
      database,
      ok: true,
      error: null,
      totalCount: Number(latest.count ?? 0),
      details: latest.details || [],
    };
  }
  return {
    floor,
    appKey,
    appName,
    pdam: 'PDAM Tirta Sukapura',
    database,
    ok: true,
    error: null,
    totalCount: 0,
    details: [
      {
        judul: `Database ${appName} Aman — Tidak Ada Anomali`,
        rincian: `Belum ada temuan anomali tercatat pada ${database || appKey}.`,
        tabel: `Audit ${clock?.hm || '09:00'} · ${database || appKey}`,
        jumlah: 0,
        tingkat: 'sedang',
      },
    ],
  };
}

function buildAnomalyEmailFloorReports({ invResult, akResult, storeState, mcpStatus, clock }) {
  const reports = [
    buildAnomalyFloorEntry({
      floor: 1,
      appKey: 'inventori',
      appName: 'Inventori',
      database: mcpStatus?.http?.database || 'db_inventori_sukapura',
      auditResult: invResult,
      storeState,
      clock,
    }),
  ];
  if (akResult || mcpStatus?.akuntansi?.configured || (storeState?.anomalies || []).some((a) => a.appKey === 'akuntansi')) {
    reports.push(
      buildAnomalyFloorEntry({
        floor: 2,
        appKey: 'akuntansi',
        appName: 'Akuntansi',
        database: mcpStatus?.akuntansi?.database || 'db_akuntansi_sukapura',
        auditResult: akResult,
        storeState,
        clock,
      }),
    );
  }
  return reports;
}

export function createAuditSchedulerRunner(targetStore = defaultStore, coord = defaultCoordinator, opts = {}) {
  const aiStore = opts.aiStore ?? defaultAiStore;
  const db = opts.db === undefined ? defaultDb : opts.db;
  const auditFn = opts.auditFn ?? executeAudit;
  const sendEmailFn = opts.sendEmailFn ?? sendAnomalyEmails;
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
      const mcpStatus = getMcpConfigStatus(process.env);
      const invRes = await auditFn(targetStore, 'inventori').catch((err) => ({
        mode: 'error',
        mcp: { ok: false, error: err instanceof Error ? err.message : String(err) },
      }));
      let akRes = null;
      if (mcpStatus.akuntansi?.configured) {
        akRes = await auditFn(targetStore, 'akuntansi').catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          console.error('[Audit 09:00 akuntansi gagal]', msg);
          return { mode: 'error', mcp: { ok: false, error: msg } };
        });
      }
      const anyLive = invRes?.mode === 'mcp_live' || akRes?.mode === 'mcp_live';
      if (anyLive) {
        lastAuditDay = clock.dayKey;
        db?.setJson?.('audit_scheduler_meta', {
          lastAuditDay: clock.dayKey,
          reportedAt: clock.hm,
          updatedAt: new Date().toISOString(),
        });
        console.log(`[Audit Otomatis ${clock.hm} WIB] Selesai untuk ${clock.dayKey}`);
        let emailResult = null;
        try {
          reloadMcpEnv(rootDir);
          const floorReports = buildAnomalyEmailFloorReports({
            invResult: invRes,
            akResult: akRes,
            storeState: targetStore.get?.(),
            mcpStatus,
            clock,
          });
          notifyTelegramAnomalyAudit({
            env: opts.env || process.env,
            db,
            floorReports,
            dateLabel: clock.indoDate,
            timeLabel: clock.hm,
          }).catch(() => undefined);
          const emailCfg = resolveEmailConfig(opts.env || process.env, { db });
          if (opts.sendEmailFn || emailCfg.configured) {
            emailResult = await sendEmailFn({
              env: opts.env || process.env,
              db,
              floorReports,
              dateLabel: clock.indoDate,
              timeLabel: clock.hm,
              transportFactory: opts.emailTransportFactory,
            });
            if (emailResult?.ok && !emailResult.skipped && emailResult.deliveries?.length > 0) {
              console.log(`[Email Anomali ${clock.hm} WIB] Terkirim ke ${emailResult.deliveries.map((d) => `${d.scope}:${d.to.join(',')}`).join(' | ')}`);
            } else if (emailResult && !emailResult.ok && !emailResult.skipped) {
              console.warn('[Email Anomali gagal]', emailResult.error || 'tidak diketahui');
            }
          }
        } catch (emailErr) {
          console.error('[Email Anomali gagal]', emailErr instanceof Error ? emailErr.message : String(emailErr));
        }
        return { ran: true, dayKey: clock.dayKey, hm: clock.hm, email: emailResult };
      }
      return { ran: false, reason: 'audit_failed', error: invRes?.mcp?.error || akRes?.mcp?.error || 'unknown' };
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
  const runningIdBefore = defaultExecutor?.getStatus?.()?.runningTicketId || null;
  const initialTickets = targetStore.get().tickets || [];
  const trackedInitial = initialTickets.filter(
    (t) => t.externalId && /^\d+$/.test(String(t.externalId).trim()) && t.id !== runningIdBefore && (!opts.appKey || t.appKey === opts.appKey),
  );
  const existingExternalIds = trackedInitial.map((t) => String(t.externalId).trim());
  const existingExternalIdsByFloor = { 1: [], 2: [] };
  for (const t of trackedInitial) {
    const fl = floorOfApp(t.appKey);
    if (fl === 1 || fl === 2) existingExternalIdsByFloor[fl].push(String(t.externalId).trim());
  }
  const syncCtx = {
    appKey: opts.appKey,
    db: 'db' in opts ? opts.db : defaultDb,
    rootDir: 'rootDir' in opts ? opts.rootDir : rootDir,
    existingExternalIds,
    existingExternalIdsByFloor,
    ...(opts.fetchFn ? { fetchFn: opts.fetchFn } : {}),
  };
  const sync = await syncFn(env, syncCtx);

  let curTickets = targetStore.get().tickets || [];
  let removedIds = [];

  // Bersihkan task Amora lama untuk lantai yang Token JWT-nya belum diisi / dihapus
  const unconfiguredFloors = Array.isArray(sync?.unconfiguredFloors)
    ? sync.unconfiguredFloors
    : !sync?.ok && sync?.mode !== 'mcp'
      ? opts.appKey
        ? [floorOfApp(opts.appKey)]
        : [1, 2]
      : [];
  if (sync?.mode !== 'mcp' && unconfiguredFloors.length > 0 && typeof targetStore.removeTickets === 'function') {
    const unconfSet = new Set(unconfiguredFloors.map((x) => Number(x)));
    const staleIds = curTickets
      .filter(
        (t) =>
          t.source === 'amora' &&
          t.externalId &&
          /^\d+$/.test(String(t.externalId).trim()) &&
          t.id !== runningIdBefore &&
          unconfSet.has(floorOfApp(t.appKey)) &&
          (!opts.appKey || t.appKey === opts.appKey),
      )
      .map((t) => t.id);
    if (staleIds.length > 0) {
      const floorLbl = [...unconfSet].sort().map((f) => `Lt.${f}`).join('/');
      targetStore.removeTickets(staleIds, `Token JWT Amora ${floorLbl} belum diisi`);
      removedIds.push(...staleIds);
      curTickets = targetStore.get().tickets || [];
    }
  }

  if (!sync?.ok) {
    return {
      ...sync,
      ok: Boolean(sync?.ok),
      imported: 0,
      updated: 0,
      removed: removedIds.length,
      totalFetched: 0,
      newTickets: [],
      removedIds,
    };
  }

  if (sync.querySource === 'vw_tasks' || sync.querySource === 'rest_board' || opts.findDeletedFn) {
    const runningId = defaultExecutor?.getStatus?.()?.runningTicketId || null;
    const unconfSet = new Set((sync.unconfiguredFloors || []).map((x) => Number(x)));
    const tracked = curTickets.filter(
      (t) =>
        t.externalId &&
        /^\d+$/.test(String(t.externalId).trim()) &&
        t.id !== runningId &&
        !unconfSet.has(floorOfApp(t.appKey)) &&
        (!opts.appKey || t.appKey === opts.appKey),
    );
    if (tracked.length > 0) {
      const appKeyByExtId = new Map(tracked.map((t) => [String(t.externalId).trim(), t.appKey]));
      const checkDeleted = opts.findDeletedFn ?? findDeletedAmoraTaskIds;
      const deletedExtIds = await checkDeleted(
        env,
        tracked.map((t) => String(t.externalId).trim()),
        {
          db: syncCtx.db,
          rootDir: syncCtx.rootDir,
          appKeyByExtId,
          restValidIds: sync.restValidIds,
          restOutOfScopeIds: sync.restOutOfScopeIds,
          ...(opts.fetchFn ? { fetchFn: opts.fetchFn } : {}),
        },
      );
      if (deletedExtIds.length > 0 && typeof targetStore.removeTickets === 'function') {
        const deletedSet = new Set(deletedExtIds.map((x) => String(x).trim()));
        const removedTickets = tracked.filter((t) => deletedSet.has(String(t.externalId).trim()));
        const toRemoveIds = removedTickets.map((t) => t.id);
        if (toRemoveIds.length > 0) {
          const afterRemove = targetStore.removeTickets(toRemoveIds);
          removedIds.push(...toRemoveIds);
          curTickets = afterRemove?.tickets || targetStore.get().tickets || [];
          await purgeDeletedTicketsArtifacts(removedTickets, curTickets, {
            rootDirPath: syncCtx.rootDir || rootDir,
            execObj: opts.executor ?? defaultExecutor,
            notifierObj: syncCtx.amoraNotifier ?? defaultAmoraNotifier,
          });
        }
      }
    }
  }

  const existingByExternal = new Map(
    curTickets.filter((t) => t.externalId).map((t) => [`${t.appKey}:${t.externalId}`, t]),
  );
  const existingByExternalIdOnly = new Map(
    curTickets.filter((t) => t.externalId && /^\d+$/.test(String(t.externalId).trim())).map((t) => [String(t.externalId).trim(), t]),
  );
  let updated = 0;
  for (const tk of sync.tasks || []) {
    if (!tk.externalId) continue;
    const extStr = String(tk.externalId).trim();
    const existing =
      existingByExternal.get(`${tk.appKey}:${extStr}`) ||
      (/^\d+$/.test(extStr) ? existingByExternalIdOnly.get(extStr) : undefined);
    if (existing && typeof targetStore.syncTicketChecklist === 'function') {
      const syncOut = targetStore.syncTicketChecklist(
        existing.id,
        tk.checklist || [],
        tk.description,
        tk.attachments || [],
        tk.amoraComments || [],
        tk.stage,
        runningIdBefore,
        {
          title: tk.title,
          pdam: tk.pdam,
          appKey: tk.appKey,
          kind: tk.kind,
          startDate: tk.startDate,
          deadline: tk.deadline,
          epic: tk.epic,
          categories: tk.categories,
          assignees: tk.assignees,
          watchers: tk.watchers,
          reporter: tk.reporter,
          requiresDbWrite: tk.requiresDbWrite,
        },
      );
      if (syncOut?.changed) updated++;
    }
  }
  if (updated > 0) curTickets = targetStore.get().tickets || [];

  const existingTitles = new Set(curTickets.map((t) => `${t.pdam}:${t.appKey}:${t.title}`));
  const existingExternal = new Set();
  for (const t of curTickets) {
    if (!t.externalId) continue;
    const extStr = String(t.externalId).trim();
    existingExternal.add(`${t.appKey}:${extStr}`);
    if (/^\d+$/.test(extStr)) existingExternal.add(extStr);
  }
  const newTickets = [];
  for (const tk of sync.tasks || []) {
    const titleKey = `${tk.pdam}:${tk.appKey}:${tk.title}`;
    const extStr = tk.externalId ? String(tk.externalId).trim() : '';
    const extKey = extStr ? `${tk.appKey}:${extStr}` : null;
    const hasNumericExt = Boolean(extStr && /^\d+$/.test(extStr) && existingExternal.has(extStr));
    if (!existingTitles.has(titleKey) && (!extKey || !existingExternal.has(extKey)) && !hasNumericExt) {
      const prevIds = new Set((targetStore.get()?.tickets || []).map((t) => t.id));
      const nextAddState = targetStore.addTicket(tk);
      const createdTk =
        (nextAddState?.tickets || []).find((t) => !prevIds.has(t.id)) ??
        (tk.externalId
          ? (nextAddState?.tickets || []).find((t) => String(t.externalId || '') === String(tk.externalId) && t.appKey === tk.appKey)
          : null) ??
        tk;
      existingTitles.add(titleKey);
      if (extKey) existingExternal.add(extKey);
      newTickets.push(createdTk);
    }
  }
  if (newTickets.length > 0) {
    const notifier = opts.amoraNotifier === undefined ? (targetStore === defaultStore ? defaultAmoraNotifier : null) : opts.amoraNotifier;
    notifier?.recordNewTasks?.(newTickets, sync.querySource || 'amora_sync');
    notifyTelegramNewTasks({ env, db: syncCtx.db, tickets: newTickets, origin: 'amora_sync' }).catch(() => undefined);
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
      const runCtx = {
        db: 'db' in opts ? opts.db : opts.env ? null : defaultDb,
        rootDir: 'rootDir' in opts ? opts.rootDir : opts.env ? null : rootDir,
      };
      const amoraSt = getAmoraStatus(env, runCtx);
      const hasCachedAmora =
        amoraSt.mode !== 'mcp' &&
        (targetStore.get()?.tickets || []).some((t) => t.source === 'amora' && t.externalId && /^\d+$/.test(String(t.externalId).trim()));
      if (!amoraSt.configured && !hasCachedAmora) return { ran: false, reason: 'not_configured' };
      const res = await syncAndImportAmoraTasks(targetStore, env, {
        ...opts,
        ...runCtx,
        amoraNotifier: opts.amoraNotifier ?? defaultAmoraNotifier,
      });
      if (res.imported > 0) {
        const labels = res.newTickets.map((t) => `${t.appKey}#${t.externalId || '-'}`).join(', ');
        console.log(`[Amora Auto-Sync] ${res.imported} task baru masuk otomatis (${labels})`);
      }
      if (res.updated > 0) {
        console.log(`[Amora Auto-Sync] ${res.updated} task Amora diperbarui`);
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
  const rawMs = Number(process.env.AMORA_SYNC_INTERVAL_MS || opts.intervalMs || 5_000);
  const intervalMs = Number.isFinite(rawMs) && rawMs >= 5_000 ? rawMs : 5_000;
  const bootTimer = setTimeout(() => {
    runSync().catch((err) => console.error('[Amora Auto-Sync awal gagal]', err));
  }, 2000);
  bootTimer.unref?.();
  return setInterval(() => {
    runSync().catch((err) => console.error('[Amora Auto-Sync gagal]', err));
  }, intervalMs);
}

export function createRustrakSyncRunner(targetStore = defaultStore, opts = {}) {
  let inFlight = false;
  return async () => {
    if (inFlight) return { ran: false, reason: 'in_flight' };
    inFlight = true;
    try {
      const env = opts.env || process.env;
      if (!opts.env && opts.reloadEnv !== false) reloadMcpEnv(rootDir);
      const runDb = 'db' in opts ? opts.db : opts.env ? null : defaultDb;
      const st = getRustrakStatus(env, { db: runDb });
      if (!st.configured) return { ran: false, reason: 'not_configured' };
      const res = await syncAllRustrakIssues(targetStore, env, {
        db: runDb,
        amoraNotifier: opts.amoraNotifier ?? defaultAmoraNotifier,
        origin: 'rustrak_poll',
        scheduled: true,
      });
      if (res.imported > 0 || res.merged > 0) {
        console.log(`[Rustrak Auto-Sync] Anomali melaporkan ${res.imported} isu baru (+${res.merged} korelasi) ke PM`);
      }
      if (res.newTickets?.length > 0) {
        notifyTelegramNewTasks({ env, db: runDb, tickets: res.newTickets, origin: 'rustrak_poll' }).catch(() => undefined);
      }
      return { ran: true, ...res };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Rustrak Auto-Sync gagal]', msg);
      return { ran: false, reason: 'exception', error: msg };
    } finally {
      inFlight = false;
    }
  };
}

export function startRustrakSyncScheduler(targetStore = defaultStore, opts = {}) {
  const runSync = createRustrakSyncRunner(targetStore, opts);
  const rawMs = Number(process.env.RUSTRAK_SYNC_INTERVAL_MS || opts.intervalMs || 120_000);
  const intervalMs = Number.isFinite(rawMs) && rawMs >= 15_000 ? rawMs : 120_000;
  const bootTimer = setTimeout(() => {
    runSync().catch((err) => console.error('[Rustrak Auto-Sync awal gagal]', err));
  }, 8000);
  bootTimer.unref?.();
  return setInterval(() => {
    runSync().catch((err) => console.error('[Rustrak Auto-Sync gagal]', err));
  }, intervalMs);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const server = createWorkerServer({ coordinator: defaultCoordinator });
  server.listen(PORT, WORKER_HOST, () => {
    console.log(`[Aurora Worker Tahap 2] Aktif di http://${WORKER_HOST}:${PORT}`);
  });
  defaultExecutor.startOrphanSweep?.();
  defaultProviderMonitor.start?.();
  defaultTelegramManager.start?.();
  startAuditScheduler(defaultStore, defaultCoordinator);
  startAmoraSyncScheduler(defaultStore);
  startRustrakSyncScheduler(defaultStore);
}
