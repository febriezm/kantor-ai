import fs from 'node:fs';
import path from 'node:path';
import { callHttpMcp, parseTabularMcp } from './mcp.mjs';

/** Mapping target Amora per PDAM & aplikasi/lantai. */
export const AMORA_TASK_TARGETS = [
  { clientId: 51, productId: 44, appKey: 'inventori', floor: 1, pdam: 'PDAM Tirta Sukapura' },
  { clientId: 51, productId: 21, appKey: 'akuntansi', floor: 2, pdam: 'PDAM Tirta Sukapura' },
];

export const AMORA_FLOOR_APP_KEY = { 1: 'inventori', 2: 'akuntansi' };

export function resolveAmoraFloor(ctx = {}) {
  const rawFloor = Number(ctx?.floor || 0);
  if (rawFloor === 1 || rawFloor === 2) return rawFloor;
  const app = String(ctx?.appKey || '').trim().toLowerCase();
  if (app === 'inventori') return 1;
  if (app === 'akuntansi') return 2;
  return null;
}

const DEFAULT_AMORA_REST_BASE = 'https://task-api.erpsystempdam.com';
const DEFAULT_AMORA_ORIGIN = 'https://task.erpsystempdam.com';

const FORBIDDEN_WRITE_SQL_RE = /\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|RENAME|CALL|EXEC|EXECUTE|MERGE|GRANT|REVOKE|LOCK|UNLOCK|INTO\s+OUTFILE|INTO\s+DUMPFILE)\b|\bCREATE\s+(TEMPORARY\s+)?(TABLE|VIEW|INDEX|DATABASE|SCHEMA|FUNCTION|PROCEDURE|TRIGGER|EVENT|USER)\b|\bREPLACE\s+(LOW_PRIORITY\s+|DELAYED\s+)?INTO\b|\bLOAD\s+(DATA|XML)\b/i;

/** Pastikan SQL ke MCP Amora murni read-only (`SELECT` / `WITH`), menolak mutasi apa pun. */
export function assertReadOnlyAmoraSql(sql) {
  const clean = String(sql || '').trim();
  if (!clean) throw new Error('Query MCP Amora kosong.');
  const stripped = clean.replace(/^(\/\*[\s\S]*?\*\/\s*|--[^\r\n]*[\r\n]+)*/g, '').trim();
  if (!/^(SELECT|WITH)\b/i.test(stripped)) {
    throw new Error('MCP Amora hanya mengizinkan query SELECT (read-only); perintah lain ditolak.');
  }
  const withoutStrings = stripped.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"/g, "''");
  if (withoutStrings.replace(/;\s*$/, '').includes(';')) {
    throw new Error('MCP Amora menolak multi-statement SQL.');
  }
  if (FORBIDDEN_WRITE_SQL_RE.test(withoutStrings)) {
    throw new Error('MCP Amora hanya read-only: INSERT/UPDATE/DELETE/DDL dilarang.');
  }
  return clean;
}

/** Bangun query read-only ke view `vw_tasks` Amora untuk client & product yang dipetakan (mode MCP fallback). */
export function buildAmoraVwTasksSql(targets = AMORA_TASK_TARGETS) {
  const list = targets.length ? targets : AMORA_TASK_TARGETS;
  const filter = list
    .map((t) => `(client_id = ${Number(t.clientId)} AND product_id = ${Number(t.productId)})`)
    .join(' OR ');
  return `SELECT id, title, REPLACE(REPLACE(REPLACE(LEFT(COALESCE(description, ''), 4000), CHAR(13), ' '), CHAR(10), ' '), CHAR(9), ' ') AS description, REPLACE(REPLACE(REPLACE(COALESCE(CAST(to_do_list AS CHAR), ''), CHAR(13), ' '), CHAR(10), ' '), CHAR(9), ' ') AS to_do_list, REPLACE(REPLACE(REPLACE(COALESCE(CAST(comments AS CHAR), ''), CHAR(13), ' '), CHAR(10), ' '), CHAR(9), ' ') AS comments, type, is_done, client_id, client_name, product_id, product_name, COALESCE(NULLIF(created_by_name, ''), NULLIF(assigned_by_name, ''), assigned_to_name, '') AS reporter FROM vw_tasks WHERE is_done = 0 AND (${filter}) ORDER BY id DESC LIMIT 100`;
}

const getAmoraMcpEnv = (env = process.env) => {
  const url = (env.AMORA_MCP_URL || '').trim();
  const token = (env.AMORA_MCP_TOKEN || '').trim();
  const database = (env.AMORA_MCP_DATABASE || '').trim();
  const tool = (env.AMORA_MCP_TOOL || (database ? `query_${database}` : '')).trim();
  const query = (env.AMORA_MCP_QUERY || '').trim();
  const argsRaw = (env.AMORA_MCP_ARGS || '').trim();
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url);
  const configured = Boolean(url && (token || isLocal));
  return { url, token, database, tool, query, argsRaw, configured };
};

/** Decode metadata aman dari payload JWT Amora tanpa mengekspose raw token ke UI. */
export function decodeAmoraJwtMeta(token) {
  const clean = String(token || '').trim();
  if (!clean) return null;
  const parts = clean.split('.');
  if (parts.length < 2) {
    return { valid: false, expired: false, reason: 'Format token bukan JWT' };
  }
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const json = JSON.parse(Buffer.from(b64 + pad, 'base64').toString('utf8'));
    const expSec = Number(json?.exp || 0);
    const iatSec = Number(json?.iat || 0);
    const nowSec = Math.floor(Date.now() / 1000);
    const expired = Boolean(expSec && expSec <= nowSec);
    const expiresInDays = expSec ? Math.max(0, Math.round(((expSec - nowSec) / 86400) * 10) / 10) : null;
    return {
      valid: true,
      expired,
      username: json?.username ? String(json.username) : null,
      userId: json?.user_id !== undefined ? String(json.user_id) : json?.id !== undefined ? String(json.id) : json?.sub ? String(json.sub) : null,
      name: json?.name ? String(json.name) : json?.full_name ? String(json.full_name) : null,
      role: json?.role ? String(json.role) : null,
      roleLevel: json?.role_level !== undefined ? Number(json.role_level) : null,
      issuedAt: iatSec ? new Date(iatSec * 1000).toISOString() : null,
      expiresAt: expSec ? new Date(expSec * 1000).toISOString() : null,
      expiresInDays,
    };
  } catch {
    return { valid: false, expired: false, reason: 'Payload JWT gagal didecode' };
  }
}

function readTokenFromAuthFile(rawFile, rootDir) {
  const clean = String(rawFile || '').trim();
  if (!clean) return '';
  const candidate = path.isAbsolute(clean) || !rootDir ? clean : path.resolve(rootDir, clean);
  try {
    if (fs.existsSync(candidate)) {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      return String(parsed?.token || '').trim();
    }
  } catch {
    /* abaikan auth file tidak terbaca */
  }
  return '';
}

/**
 * Ambil token Bearer JWT Amora per lantai dari sumber eksplisit saja (tanpa fallback silang antar-lantai):
 * 1. Encrypted DB (`amora_api_token_1` / `amora_api_token_2`) dari UI Setting → Koneksi
 * 2. `.env` (`AMORA_API_TOKEN_1` / `AMORA_API_TOKEN_2`)
 * 3. `AMORA_AUTH_FILE_1` / `AMORA_AUTH_FILE_2` (hanya jika path file diisi eksplisit di `.env`)
 */
export function resolveAmoraRestAuth(env = process.env, ctx = {}) {
  const floorNum = resolveAmoraFloor(ctx);
  let token = '';
  let tokenSource = 'none';

  const pickFloorToken = (fl) => {
    const dbTok =
      typeof ctx?.db?.getSecret === 'function' ? String(ctx.db.getSecret(`amora_api_token_${fl}`, '') || '').trim() : '';
    if (dbTok) return { token: dbTok, tokenSource: 'db_secret' };
    const envTok = String(env[`AMORA_API_TOKEN_${fl}`] || '').trim();
    if (envTok) return { token: envTok, tokenSource: 'env' };
    const fileTok = readTokenFromAuthFile(env[`AMORA_AUTH_FILE_${fl}`], ctx?.rootDir);
    if (fileTok) return { token: fileTok, tokenSource: 'auth_json' };
    return { token: '', tokenSource: 'none' };
  };

  if (floorNum === 1 || floorNum === 2) {
    ({ token, tokenSource } = pickFloorToken(floorNum));
  } else {
    for (const fl of [1, 2]) {
      const res = pickFloorToken(fl);
      if (res.token) {
        ({ token, tokenSource } = res);
        break;
      }
    }
    if (!token) {
      const dbLegacy =
        typeof ctx?.db?.getSecret === 'function' ? String(ctx.db.getSecret('amora_api_token', '') || '').trim() : '';
      if (dbLegacy) {
        token = dbLegacy;
        tokenSource = 'db_secret';
      } else if (String(env.AMORA_API_TOKEN || '').trim()) {
        token = String(env.AMORA_API_TOKEN || '').trim();
        tokenSource = 'env';
      } else {
        const fileTok = readTokenFromAuthFile(env.AMORA_AUTH_FILE, ctx?.rootDir);
        if (fileTok) {
          token = fileTok;
          tokenSource = 'auth_json';
        }
      }
    }
  }

  const baseUrl = String(env.AMORA_BASE_URL || (token ? DEFAULT_AMORA_REST_BASE : '')).trim().replace(/\/+$/, '');
  const origin = String(env.AMORA_ORIGIN || DEFAULT_AMORA_ORIGIN).trim().replace(/\/+$/, '');
  const referer = String(env.AMORA_REFERER || `${origin}/kanban`).trim();
  const mineOnly = ['1', 'true', 'yes', 'on'].includes(String(env.AMORA_MINE_ONLY || '').trim().toLowerCase());
  const writeBackPref = String(env.AMORA_WRITE_BACK ?? 'true').trim().toLowerCase();
  const writeBackDisabled = ['0', 'false', 'off', 'no'].includes(writeBackPref);
  const tokenMeta = token ? decodeAmoraJwtMeta(token) : null;
  const configured = Boolean(baseUrl && token);

  return {
    floor: floorNum,
    configured,
    token,
    tokenSource,
    tokenMeta,
    baseUrl,
    origin,
    referer,
    mineOnly,
    writeBackEnabled: configured && !writeBackDisabled && !tokenMeta?.expired,
  };
}

/** Adapter koneksi ke Aplikasi Amora (REST API Bearer JWT per lantai + HTTP MCP Server fallback). */
export function getAmoraStatus(env = process.env, ctx = {}) {
  const mcp = getAmoraMcpEnv(env);
  const floor1 = resolveAmoraRestAuth(env, { ...ctx, floor: 1 });
  const floor2 = resolveAmoraRestAuth(env, { ...ctx, floor: 2 });
  const scopedFloor = resolveAmoraFloor(ctx);
  const rest = scopedFloor ? (scopedFloor === 2 ? floor2 : floor1) : floor1.configured ? floor1 : floor2.configured ? floor2 : resolveAmoraRestAuth(env, ctx);
  const modePref = String(env.AMORA_MODE || 'auto').trim().toLowerCase();

  const anyRestConfigured = scopedFloor ? rest.configured : Boolean(floor1.configured || floor2.configured || rest.configured);
  let mode = 'none';
  if (modePref === 'mcp') {
    mode = mcp.configured ? 'mcp' : 'none';
  } else if (modePref === 'rest') {
    mode = 'rest';
  } else {
    mode = anyRestConfigured ? 'rest' : mcp.configured ? 'mcp' : 'none';
  }

  const buildFloorStatus = (fl, auth) => {
    const cachedSelf = getCachedAmoraSelfUser(auth);
    return {
      floor: fl,
      appKey: AMORA_FLOOR_APP_KEY[fl],
      label: fl === 1 ? 'Lt. 1 · Inventori' : 'Lt. 2 · Akuntansi',
      configured: auth.configured,
      hasAuth: Boolean(auth.token),
      tokenSource: auth.tokenSource,
      tokenMeta: auth.tokenMeta,
      userId: cachedSelf?.id ?? auth.tokenMeta?.userId ?? null,
      userName: cachedSelf?.name ?? auth.tokenMeta?.name ?? null,
      writeBackEnabled: Boolean(mode === 'rest' && auth.writeBackEnabled),
    };
  };

  const configured =
    modePref === 'rest' ? anyRestConfigured : modePref === 'mcp' ? mcp.configured : anyRestConfigured || mcp.configured;

  return {
    configured,
    mode,
    modePreference: modePref || 'auto',
    restConfigured: anyRestConfigured,
    mcpConfigured: mcp.configured,
    mcpFallbackAvailable: Boolean(modePref !== 'rest' && mode === 'rest' && mcp.configured),
    mcpUrl: mcp.url,
    database: mcp.database,
    tool: mcp.tool || (mcp.configured ? 'list_tasks' : ''),
    view: mode === 'mcp' && (!mcp.tool || mcp.tool.startsWith('query_')) ? 'vw_tasks' : undefined,
    baseUrl: rest.baseUrl,
    hasAuth: Boolean((scopedFloor ? rest.token : floor1.token || floor2.token || rest.token) || mcp.token),
    tokenSource: rest.tokenSource,
    tokenMeta: rest.tokenMeta,
    writeBackEnabled: Boolean(
      mode === 'rest' && (scopedFloor ? rest.writeBackEnabled : floor1.writeBackEnabled || floor2.writeBackEnabled || rest.writeBackEnabled),
    ),
    floors: {
      1: buildFloorStatus(1, floor1),
      2: buildFloorStatus(2, floor2),
    },
    mineOnly: rest.mineOnly,
    webhookEnabled: true,
  };
}

const USER_DIR_TTL_MS = 10 * 60_000;
const amoraUserDirCache = new Map();

function userDirCacheKey(rest) {
  return rest?.token ? `${rest.baseUrl || ''}::${rest.token}` : '';
}

function indexUsersIntoDir(dir, rawList) {
  const list = Array.isArray(rawList)
    ? rawList
    : Array.isArray(rawList?.data)
      ? rawList.data
      : Array.isArray(rawList?.users)
        ? rawList.users
        : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rawId = item.id ?? item.user_id ?? item.userId;
    const id = rawId !== undefined && rawId !== null && String(rawId).trim() ? String(rawId).trim() : '';
    const name = String(item.name || item.full_name || item.display_name || item.employee_name || '').trim();
    const username = item.username !== undefined && item.username !== null ? String(item.username).trim() : '';
    if (!id) continue;
    const prev = dir.byId.get(id) || { id, name: '' };
    const merged = {
      id,
      name: name || prev.name || (username ? `User #${username}` : `User #${id}`),
      ...(username || prev.username ? { username: username || prev.username } : {}),
    };
    dir.byId.set(id, merged);
    if (merged.username) dir.byUsername.set(merged.username.toLowerCase(), merged);
  }
}

function absorbDetailUsers(dir, detail) {
  if (!dir || !detail || typeof detail !== 'object') return;
  const arr = [];
  if (detail.creator && typeof detail.creator === 'object') arr.push(detail.creator);
  if (detail.created_by && typeof detail.created_by === 'object') arr.push(detail.created_by);
  if (detail.assigned_to && typeof detail.assigned_to === 'object') arr.push(detail.assigned_to);
  if (Array.isArray(detail.assignees)) arr.push(...detail.assignees);
  if (Array.isArray(detail.watchers)) arr.push(...detail.watchers);
  if (detail.created_by && detail.created_by_name && typeof detail.created_by !== 'object') {
    arr.push({ id: detail.created_by, name: detail.created_by_name });
  }
  if (detail.assigned_by && detail.assigned_by_name) {
    arr.push({ id: detail.assigned_by, name: detail.assigned_by_name });
  }
  indexUsersIntoDir(dir, arr);
}

function getCachedAmoraSelfUser(rest) {
  const key = userDirCacheKey(rest);
  if (!key) return null;
  return amoraUserDirCache.get(key)?.selfUser ?? null;
}

/** Muat & cache direktori user Amora (`id` -> `name`, `username`) beserta profil user aktif JWT. */
async function resolveAmoraUserDirectory(rest, opts = {}) {
  const key = userDirCacheKey(rest);
  if (!key) return { byId: new Map(), byUsername: new Map(), selfUser: null, fetchedAt: 0 };
  const fetchFn = opts.fetchFn ?? fetch;
  let dir = amoraUserDirCache.get(key);
  const expired = !dir || Date.now() - dir.fetchedAt > USER_DIR_TTL_MS;

  if (!dir) {
    dir = { byId: new Map(), byUsername: new Map(), selfUser: null, fetchedAt: 0 };
    amoraUserDirCache.set(key, dir);
  }

  if (expired || opts.refresh) {
    dir.fetchedAt = Date.now();
    const refRes = await amoraRestRequest(rest, '/references/user?type=task', { fetchFn }).catch(() => null);
    if (refRes?.ok) {
      indexUsersIntoDir(dir, refRes.json);
    }
    const meta = rest.tokenMeta;
    let self = null;
    if (meta?.userId && dir.byId.has(String(meta.userId))) {
      self = dir.byId.get(String(meta.userId));
    } else if (meta?.username && dir.byUsername.has(String(meta.username).toLowerCase())) {
      self = dir.byUsername.get(String(meta.username).toLowerCase());
    }
    if (!self) {
      const notifRes = await amoraRestRequest(rest, '/notifications?page=1&page_size=3', { fetchFn }).catch(() => null);
      const items = Array.isArray(notifRes?.json?.data?.items) ? notifRes.json.data.items : [];
      const recId = items.find((it) => it?.recipient_id !== undefined && it?.recipient_id !== null)?.recipient_id;
      if (recId !== undefined && recId !== null) {
        const recStr = String(recId).trim();
        self = dir.byId.get(recStr) || {
          id: recStr,
          name: meta?.name || (meta?.username ? `User #${meta.username}` : `User #${recStr}`),
          ...(meta?.username ? { username: meta.username } : {}),
        };
      }
    }
    if (!self && (meta?.userId || meta?.name)) {
      self = {
        id: String(meta.userId || meta.username || ''),
        name: meta.name || `User #${meta.userId || meta.username}`,
        ...(meta.username ? { username: meta.username } : {}),
      };
    }
    if (self) dir.selfUser = self;
  }
  return dir;
}

function buildAmoraRestHeaders(rest, extra = {}) {
  return {
    Authorization: `Bearer ${rest.token}`,
    Accept: 'application/json',
    Origin: rest.origin,
    Referer: rest.referer,
    ...extra,
  };
}

async function amoraRestRequest(rest, reqPath, opts = {}) {
  const fetchFn = opts.fetchFn ?? fetch;
  const controller = new AbortController();
  const timeoutMs = Number(opts.timeoutMs || 20_000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
    const headers = buildAmoraRestHeaders(
      rest,
      !isForm && opts.body !== undefined ? { 'Content-Type': 'application/json', ...(opts.headers || {}) } : opts.headers || {},
    );
    const body = opts.body === undefined ? undefined : isForm || typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    const res = await fetchFn(`${rest.baseUrl}${reqPath}`, {
      method: opts.method || 'GET',
      headers,
      ...(body !== undefined ? { body } : {}),
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

/** Uji koneksi ke Amora REST API per lantai (beserta cek token JWT & fallback MCP bila tersedia). */
export async function testAmoraConnection(env = process.env, ctx = {}) {
  const st = getAmoraStatus(env, ctx);
  if (!st.configured) {
    return {
      ok: false,
      configured: false,
      mode: st.mode === 'rest' ? 'rest' : 'none',
      database: st.database,
      floors: st.floors,
      message: 'Token JWT Amora Lt. 1 & Lt. 2 belum diisi.',
    };
  }

  const fetchFn = ctx.fetchFn ?? fetch;
  if (st.mode === 'rest') {
    const scopedFloor = resolveAmoraFloor(ctx);
    const floorsToCheck = scopedFloor ? [scopedFloor] : [1, 2];
    const floorResults = {};

    await Promise.all(
      floorsToCheck.map(async (fl) => {
        const rest = resolveAmoraRestAuth(env, { ...ctx, floor: fl });
        const appKey = AMORA_FLOOR_APP_KEY[fl];
        if (!rest.configured) {
          floorResults[fl] = {
            ok: false,
            configured: false,
            floor: fl,
            appKey,
            writeBackEnabled: false,
            tokenSource: rest.tokenSource,
            tokenMeta: null,
            message: `Lt.${fl}: Token JWT belum diisi`,
          };
          return;
        }
        if (rest.tokenMeta?.expired) {
          floorResults[fl] = {
            ok: false,
            configured: true,
            floor: fl,
            appKey,
            writeBackEnabled: false,
            tokenSource: rest.tokenSource,
            tokenMeta: rest.tokenMeta,
            message: `Lt.${fl}: Token JWT kedaluwarsa`,
          };
          return;
        }
        try {
          const boardRes = await amoraRestRequest(rest, buildRestBoardPath(env, rest), { fetchFn });
          if (!boardRes.ok) {
            const msg =
              boardRes.status === 401
                ? `Lt.${fl}: Token JWT ditolak (401)`
                : `Lt.${fl}: HTTP ${boardRes.status}`;
            floorResults[fl] = {
              ok: false,
              configured: true,
              floor: fl,
              appKey,
              writeBackEnabled: rest.writeBackEnabled,
              tokenSource: rest.tokenSource,
              tokenMeta: rest.tokenMeta,
              message: msg,
            };
            return;
          }
          const cards = extractRestBoardCards(boardRes.json).filter((c) => findTargetMapping(c)?.appKey === appKey);
          const doneCards = cards.filter((c) => String(c?.status || '').trim().toLowerCase() === 'done');
          const activeCards = cards.length - doneCards.length;
          await resolveAmoraUserDirectory(rest, { fetchFn }).catch(() => null);
          const selfUser = getCachedAmoraSelfUser(rest);
          floorResults[fl] = {
            ok: true,
            configured: true,
            floor: fl,
            appKey,
            activeTasks: activeCards,
            doneTasks: doneCards.length,
            writeBackEnabled: rest.writeBackEnabled,
            tokenSource: rest.tokenSource,
            tokenMeta: rest.tokenMeta,
            userId: selfUser?.id ?? rest.tokenMeta?.userId ?? null,
            userName: selfUser?.name ?? rest.tokenMeta?.name ?? null,
            message: `Lt.${fl}: Terhubung (${activeCards} aktif${doneCards.length ? `, ${doneCards.length} done` : ''})`,
          };
        } catch (e) {
          floorResults[fl] = {
            ok: false,
            configured: true,
            floor: fl,
            appKey,
            writeBackEnabled: rest.writeBackEnabled,
            tokenSource: rest.tokenSource,
            tokenMeta: rest.tokenMeta,
            message: `Lt.${fl}: ${e instanceof Error ? e.message : String(e)}`,
          };
        }
      }),
    );

    const checkedList = floorsToCheck.map((fl) => floorResults[fl]);
    const configuredChecked = checkedList.filter((r) => r.configured);
    const anyOk = configuredChecked.some((r) => r.ok);
    const allConfiguredOk = configuredChecked.length > 0 && configuredChecked.every((r) => r.ok);
    const totalActive = checkedList.reduce((sum, r) => sum + Number(r.activeTasks || 0), 0);
    const primary = scopedFloor ? floorResults[scopedFloor] : floorResults[1]?.configured ? floorResults[1] : floorResults[2];
    const summaryMsg = checkedList.map((r) => r.message).join(' · ');

    return {
      ok: allConfiguredOk || anyOk,
      allFloorsOk: allConfiguredOk,
      configured: configuredChecked.length > 0,
      mode: 'rest',
      baseUrl: st.baseUrl,
      activeTasks: totalActive,
      writeBackEnabled: Boolean(primary?.writeBackEnabled || st.writeBackEnabled),
      tokenMeta: primary?.tokenMeta ?? null,
      floors: floorResults,
      message: `REST API · ${summaryMsg}`,
    };
  }

  const mcp = getAmoraMcpEnv(env);
  const toolName = mcp.tool || 'list_tasks';
  try {
    if (toolName.startsWith('query_')) {
      const filter = AMORA_TASK_TARGETS
        .map((t) => `(client_id = ${Number(t.clientId)} AND product_id = ${Number(t.productId)})`)
        .join(' OR ');
      const pingSql = assertReadOnlyAmoraSql(`SELECT COUNT(*) AS aktif FROM vw_tasks WHERE is_done = 0 AND (${filter})`);
      const raw = await callHttpMcp(mcp.url, mcp.token, toolName, { query: pingSql, mask_pii: true });
      const rows = parseTabularMcp(raw);
      const aktif = Number(rows[0]?.aktif ?? 0);
      return {
        ok: true,
        configured: true,
        mode: 'mcp',
        database: mcp.database,
        activeTasks: Number.isFinite(aktif) ? aktif : undefined,
        writeBackEnabled: false,
        message: `Terhubung MCP (${mcp.database} · vw_tasks: ${aktif} task aktif · Read-Only)`,
      };
    }
    await callHttpMcp(mcp.url, mcp.token, toolName, {});
    return { ok: true, configured: true, mode: 'mcp', database: mcp.database, writeBackEnabled: false, message: `Terhubung (${toolName})` };
  } catch (e) {
    return {
      ok: false,
      configured: true,
      mode: 'mcp',
      database: mcp.database,
      writeBackEnabled: false,
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

const VALID_KINDS = new Set(['request', 'bug', 'error']);

function resolveKind(rawKind) {
  const v = String(rawKind || '').trim().toLowerCase();
  if (VALID_KINDS.has(v)) return v;
  if (v === 'normal' || v === 'fitur' || v === 'feature' || v === 'permintaan' || v === 'medium' || v === 'low') return 'request';
  if (v === 'bugs') return 'bug';
  if (v === 'urgent' || v === 'err' || v === 'high' || v === 'critical') return 'error';
  return 'bug';
}

function buildRestBoardPath(env = process.env, rest = {}) {
  const basePath = String(env.AMORA_TASKS_PATH || '/tasks/board').trim();
  const params = [];
  const targetClientIds = [...new Set(AMORA_TASK_TARGETS.map((t) => Number(t.clientId)).filter((n) => n > 0))];
  if (targetClientIds.length === 1 && !/client_id=/i.test(basePath)) {
    params.push(`client_id=${targetClientIds[0]}`);
  }
  if (rest.mineOnly && !/mine=/i.test(basePath)) {
    params.push('mine=true');
  }
  if (params.length === 0) return basePath;
  return `${basePath}${basePath.includes('?') ? '&' : '?'}${params.join('&')}`;
}

function extractRestBoardCards(json) {
  if (Array.isArray(json?.data)) return json.data;
  if (Array.isArray(json?.tasks)) return json.tasks;
  if (Array.isArray(json)) return json;
  return [];
}

function findTargetMapping(body = {}) {
  const clientId = Number(body.client_id ?? body.clientId ?? body.client?.id ?? 0);
  const productId = Number(body.product_id ?? body.productId ?? body.product?.id ?? 0);
  if (!productId || !clientId) return undefined;
  return AMORA_TASK_TARGETS.find((t) => t.clientId === clientId && t.productId === productId);
}

function resolveAppKey(body = {}) {
  const mapped = findTargetMapping(body);
  if (mapped) return mapped.appKey;
  const raw = String(body.appKey ?? body.app_key ?? body.app ?? body.aplikasi ?? body.product_name ?? '').trim().toLowerCase();
  const floorNum = Number(body.floor || 0);
  if (floorNum === 2 || raw.includes('akun') || raw.includes('accis') || raw.includes('aksara')) {
    return 'akuntansi';
  }
  return 'inventori';
}

function stripHtmlText(raw) {
  return String(raw || '')
    .replace(/<\/(p|li|div|h[1-6]|tr)>/gi, '; ')
    .replace(/<br\s*\/?>/gi, '; ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s*;\s*(;\s*)+/g, '; ')
    .replace(/\s+/g, ' ')
    .replace(/^[;\s]+|[;\s]+$/g, '')
    .trim();
}

/** Parse array / JSON `to_do_list` atau `checklist_items` dari Amora menjadi item checklist terurut. */
export function parseAmoraTodoList(rawTodo) {
  let items = rawTodo;
  if (typeof rawTodo === 'string') {
    const trimmed = rawTodo.trim();
    if (!trimmed || trimmed === 'null' || trimmed === '[]') return [];
    try {
      items = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(items)) return [];
  return [...items]
    .sort((a, b) => Number(a?.position ?? 0) - Number(b?.position ?? 0) || Number(a?.id ?? 0) - Number(b?.id ?? 0))
    .map((c) => {
      if (typeof c === 'string') return { text: c.trim(), done: false };
      const text = stripHtmlText(c?.title ?? c?.text ?? '');
      const id = c?.id !== undefined && c?.id !== null && String(c.id).trim() ? String(c.id).trim() : undefined;
      const done = Boolean(Number(c?.is_done ?? (c?.done ? 1 : 0)));
      return { ...(id ? { id } : {}), text, done };
    })
    .filter((c) => c.text);
}

/** Ekstrak daftar lampiran file/gambar dari komentar REST (`task_comments[].task_attachments[]`), `comments` JSON, dan HTML deskripsi. */
export function parseAmoraAttachments(rawComments, rawDescription = '', restBaseUrl = DEFAULT_AMORA_REST_BASE) {
  const out = [];
  const seen = new Set();
  const base = String(restBaseUrl || DEFAULT_AMORA_REST_BASE).replace(/\/+$/, '');
  const pushItem = (item) => {
    if (!item || !item.name) return;
    const key = (item.id ? `id:${item.id}` : item.url || item.localPath || item.name).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  let comments = rawComments;
  if (typeof rawComments === 'string') {
    const trimmed = rawComments.trim();
    if (trimmed && trimmed !== 'null' && trimmed !== '[]') {
      try {
        comments = JSON.parse(trimmed);
      } catch {
        comments = [];
      }
    } else {
      comments = [];
    }
  }
  if (Array.isArray(comments)) {
    for (const c of comments) {
      const attList = Array.isArray(c?.task_attachments) ? c.task_attachments : Array.isArray(c?.attachments) ? c.attachments : [];
      for (const a of attList) {
        const attId = a?.id !== undefined && a?.id !== null && String(a.id).trim() ? String(a.id).trim() : undefined;
        const rawUrl = String(a?.file_url || a?.url || '').trim();
        const normalizedStatic = rawUrl.replace(/^http:\/\/(task-api\.erpsystempdam\.com\/)/i, 'https://$1');
        // Endpoint resmi download lampiran di Amora adalah /tasks/attachments/{aid}/download (TASK-AUTOMATION.md §4.4)
        const url = attId && /^\d+$/.test(attId) ? `${base}/tasks/attachments/${attId}/download` : normalizedStatic;
        const name = String(a?.file_name || a?.name || (url ? url.split('/').pop() : '')).trim();
        if (!name && !url) continue;
        pushItem({
          ...(attId ? { id: attId } : {}),
          name: name || 'lampiran',
          ...(url ? { url } : {}),
          ...(a?.mime_type ? { mimeType: String(a.mime_type).trim() } : {}),
          ...(a?.file_size ? { size: Number(a.file_size) || undefined } : {}),
          source: 'amora_comment',
        });
      }
    }
  }

  const descStr = String(rawDescription || '');
  const tagRe = /(?:src|href)=["'](https?:\/\/[^"']+)["']/gi;
  let m;
  while ((m = tagRe.exec(descStr)) !== null) {
    const rawUrl = String(m[1] || '').trim();
    if (!rawUrl) continue;
    const cleanUrl = rawUrl.replace(/^http:\/\/(task-api\.erpsystempdam\.com\/)/i, 'https://$1');
    if (/\.(pdf|docx?|xlsx?|xlsm|ods|csv|txt|png|jpe?g|webp|gif|sql|xml|zip)(?:$|[?#])/i.test(cleanUrl) || /\/storage\//i.test(cleanUrl)) {
      const name = decodeURIComponent(cleanUrl.split('?')[0].split('/').pop() || 'lampiran').replace(/^\d+-/, '') || 'lampiran';
      pushItem({ name, url: cleanUrl, source: 'amora_description' });
    }
  }
  return out;
}

function normalizeAttachmentsInput(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item) => {
      if (typeof item === 'string') {
        const clean = item.trim();
        return clean ? { name: clean, source: 'manual_upload' } : null;
      }
      if (item && typeof item === 'object') {
        const name = String(item.name || item.file_name || '').trim();
        if (!name) return null;
        return {
          ...(item.id ? { id: String(item.id) } : {}),
          name,
          ...(item.url ? { url: String(item.url).trim() } : {}),
          ...(item.localPath ? { localPath: String(item.localPath).trim() } : {}),
          ...(item.mimeType ? { mimeType: String(item.mimeType).trim() } : {}),
          ...(typeof item.size === 'number' ? { size: item.size } : {}),
          ...(item.source ? { source: String(item.source) } : {}),
        };
      }
      return null;
    })
    .filter(Boolean);
}

function normalizeCommentAttachmentList(rawList, base) {
  if (!Array.isArray(rawList)) return [];
  const cleanBase = String(base || DEFAULT_AMORA_REST_BASE).replace(/\/+$/, '');
  return rawList
    .map((a) => {
      const attId = a?.id !== undefined && a?.id !== null && String(a.id).trim() ? String(a.id).trim() : undefined;
      const rawUrl = String(a?.file_url || a?.url || '').trim();
      const normalizedStatic = rawUrl.replace(/^http:\/\/(task-api\.erpsystempdam\.com\/)/i, 'https://$1');
      const url = attId && /^\d+$/.test(attId) ? `${cleanBase}/tasks/attachments/${attId}/download` : normalizedStatic;
      const name = String(a?.file_name || a?.name || (url ? url.split('/').pop() : '')).trim();
      if (!name && !url) return null;
      return {
        ...(attId ? { id: attId } : {}),
        name: name || 'lampiran',
        ...(url ? { url } : {}),
        ...(a?.mime_type || a?.mimeType ? { mimeType: String(a.mime_type || a.mimeType).trim() } : {}),
        ...(a?.file_size || a?.size ? { size: Number(a.file_size ?? a.size) || undefined } : {}),
        source: 'amora_comment',
      };
    })
    .filter(Boolean);
}

/** Parse daftar komentar & lampiran per bubble dari `task_comments` / `comments` Amora secara kronologis. */
export function parseAmoraComments(rawComments, restBaseUrl = DEFAULT_AMORA_REST_BASE, userDir = null) {
  let comments = rawComments;
  if (typeof rawComments === 'string') {
    const trimmed = rawComments.trim();
    if (!trimmed || trimmed === 'null' || trimmed === '[]') return [];
    try {
      comments = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(comments)) return [];
  return [...comments]
    .sort((a, b) => Number(a?.id ?? 0) - Number(b?.id ?? 0))
    .map((c) => {
      const text = stripHtmlText(c?.comment_text ?? c?.text ?? c?.message ?? '');
      const attachments = normalizeCommentAttachmentList(c?.task_attachments ?? c?.attachments, restBaseUrl);
      if (!text && attachments.length === 0) return null;
      const rawSenderId = c?.sender_user_id ?? c?.user_id ?? c?.sender?.id ?? c?.user?.id;
      const senderId =
        rawSenderId !== undefined && rawSenderId !== null && String(rawSenderId).trim()
          ? String(rawSenderId).trim()
          : undefined;
      const dirUser = senderId && userDir?.byId ? userDir.byId.get(senderId) : null;
      const author = String(
        c?.sender_name ||
          c?.user_name ||
          c?.sender?.name ||
          c?.sender?.full_name ||
          c?.user?.name ||
          dirUser?.name ||
          (senderId ? `User #${senderId}` : 'Amora'),
      ).trim();
      const createdAt = c?.created_at ? String(c.created_at).trim() : undefined;
      return {
        ...(c?.id !== undefined && c?.id !== null ? { id: String(c.id) } : {}),
        author,
        ...(senderId ? { senderId } : {}),
        text,
        ...(createdAt ? { createdAt } : {}),
        ...(attachments.length > 0 ? { attachments } : {}),
      };
    })
    .filter(Boolean);
}

/** Konversi status kolom Amora (`todo`/`in_progress`/`review`/`done`) <-> tahap workflow lokal. */
export function mapAmoraStatusToLocalStage(rawStatus, rawIsDone = false) {
  const s = String(rawStatus || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'done' || s === 'completed' || s === 'selesai' || s === 'finish' || s === 'finished' || Boolean(Number(rawIsDone || 0))) {
    return 'done';
  }
  if (s === 'review' || s === 'qa' || s === 'review_qa' || s === 'in_review' || s === 'testing') return 'qa_test';
  if (s === 'in_progress' || s === 'doing' || s === 'progress' || s === 'wip') return 'dev_work';
  return 'intake_pm';
}

export function mapLocalStageToAmoraStatus(stage) {
  if (stage === 'done') return 'done';
  if (stage === 'qa_test' || stage === 'tech_doc' || stage === 'pm_approve') return 'review';
  if (stage === 'mapping_pm' || stage === 'dev_work' || stage === 'qa_rework') return 'in_progress';
  return 'todo';
}

export function normalizeWebhookPayload(body = {}) {
  const kind = resolveKind(body.kind ?? body.jenis ?? body.type ?? body.priority);
  const mapped = findTargetMapping(body);
  const appKey = resolveAppKey(body);
  const source = body.source === 'amora' || body.source === 'amora_mcp' || body.source === 'amora_rest' ? 'amora' : 'whatsapp_amora';
  const extRaw = body.externalId ?? body.external_id ?? body.id ?? body.ticket_id ?? body.kode;
  const baseTitle = String(body.title || body.judul || 'Permintaan maintenance dari Amora').trim();
  const descRaw = body.description ?? body.deskripsi ?? body.keluhan ?? '';
  const descText = stripHtmlText(descRaw);
  const fullTitle =
    descText && !baseTitle.toLowerCase().includes(descText.toLowerCase()) && descText.toLowerCase() !== baseTitle.toLowerCase()
      ? `${baseTitle} — ${descText.length > 480 ? `${descText.slice(0, 477)}...` : descText}`
      : baseTitle;
  const pdamName = mapped?.pdam || String(body.pdam || body.pdam_name || body.client?.name || body.client_name || body.client || body.klien || 'PDAM Tirta Sukapura');
  const toStrList = (v) =>
    Array.isArray(v)
      ? v.map((x) => (typeof x === 'string' ? x.trim() : String(x?.name || x?.code || x?.title || '').trim())).filter(Boolean)
      : typeof v === 'string'
        ? v.split(',').map((x) => x.trim()).filter(Boolean)
        : [];
  const categories = toStrList(body.categories);
  const assignees = toStrList(body.assignees);
  const watchers = toStrList(body.watchers);
  const explicitAttachments = normalizeAttachmentsInput(body.attachments);
  const amoraAttachments = parseAmoraAttachments(body.task_comments ?? body.comments, descRaw, body._restBaseUrl);
  const attachments = explicitAttachments.length ? explicitAttachments : amoraAttachments;
  const amoraComments = parseAmoraComments(body.task_comments ?? body.comments, body._restBaseUrl, body._userDir);
  const checklist = parseAmoraTodoList(body.checklist_items ?? body.to_do_list ?? body.checklist);
  const deadlineRaw = body.deadline ?? body.planned_date ?? body.due_date;
  const deadline = deadlineRaw ? String(deadlineRaw).trim().slice(0, 10) : '';
  const startRaw = body.startDate ?? body.start_date ?? body.created_at;
  const startDate = startRaw ? String(startRaw).trim().slice(0, 10) : '';
  const initialStage =
    body.stage ||
    (body.status !== undefined || body.is_done !== undefined ? mapAmoraStatusToLocalStage(body.status, body.is_done) : undefined);

  return {
    externalId: extRaw !== undefined && extRaw !== null && String(extRaw).trim() ? String(extRaw).trim() : undefined,
    source,
    pdam: pdamName,
    appKey,
    kind,
    title: fullTitle,
    ...(initialStage ? { stage: initialStage } : {}),
    ...(descText ? { description: descText } : {}),
    ...(startDate ? { startDate } : {}),
    ...(deadline ? { deadline } : {}),
    ...(body.epic ? { epic: String(body.epic).trim() } : {}),
    ...(categories.length ? { categories } : {}),
    ...(assignees.length ? { assignees } : {}),
    ...(watchers.length ? { watchers } : {}),
    ...(checklist.length ? { checklist } : {}),
    ...(attachments.length ? { attachments } : {}),
    ...(amoraComments.length ? { amoraComments } : {}),
    reporter: String(
      body.reporter ||
        body.pelapor ||
        body.sender ||
        body.created_by_name ||
        body.creator?.name ||
        body.assigned_by_name ||
        body.assigned_to_name ||
        (source === 'whatsapp_amora' ? 'WA → Amora Webhook' : 'Aplikasi Amora'),
    ).trim(),
    requiresDbWrite: Boolean(body.requiresDbWrite ?? body.requires_db_write),
  };
}

function extractTaskRows(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    if (Array.isArray(raw.tasks)) return raw.tasks;
    if (Array.isArray(raw.data)) return raw.data;
    if (Array.isArray(raw.rows)) return raw.rows;
    if (Array.isArray(raw.items)) return raw.items;
    if (typeof raw.text === 'string') return parseTabularMcp(raw.text);
  }
  if (typeof raw === 'string') return parseTabularMcp(raw);
  return [];
}

async function runPool(items, limit, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      out[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Cek apakah task dengan externalId tertentu dihapus (404) atau berada di luar mapping PDAM/aplikasi target. */
export async function findDeletedAmoraTaskIds(env = process.env, externalIds = [], ctx = {}) {
  const numericIds = [...new Set(externalIds.map((id) => String(id ?? '').trim()).filter((id) => /^\d+$/.test(id)))];
  if (numericIds.length === 0) return [];

  const st = getAmoraStatus(env, ctx);
  const fetchFn = ctx.fetchFn ?? fetch;
  if (st.mode === 'rest') {
    const invalidPreSet = ctx.restOutOfScopeIds instanceof Set ? ctx.restOutOfScopeIds : new Set();
    const validPreSet = ctx.restValidIds instanceof Set ? ctx.restValidIds : null;
    const deleted = new Set(numericIds.filter((id) => invalidPreSet.has(id)));
    const toVerify = numericIds.filter((id) => !deleted.has(id) && (!validPreSet || !validPreSet.has(id)));
    if (toVerify.length === 0) return [...deleted];
    const appKeyMap = ctx.appKeyByExtId instanceof Map ? ctx.appKeyByExtId : null;
    await runPool(toVerify.slice(0, 40), 4, async (extId) => {
      const appKey = appKeyMap?.get(extId) || ctx.appKey;
      const rest = resolveAmoraRestAuth(env, { ...ctx, appKey });
      if (!rest.configured || rest.tokenMeta?.expired) return;
      const r = await amoraRestRequest(rest, `/tasks/${extId}`, { fetchFn }).catch(() => null);
      if (!r) return;
      if (r.status === 404) {
        deleted.add(extId);
        return;
      }
      if (r.ok) {
        const detail = r.json?.data || r.json || {};
        if (!findTargetMapping(detail)) deleted.add(extId);
      }
    });
    return [...deleted];
  }

  const mcp = getAmoraMcpEnv(env);
  if (!mcp.configured || mcp.query) return [];
  const toolName = mcp.tool || 'list_tasks';
  if (!toolName.startsWith('query_')) return [];

  const checkSql = assertReadOnlyAmoraSql(`SELECT id, is_done FROM vw_tasks WHERE id IN (${numericIds.join(', ')})`);
  const raw = await callHttpMcp(mcp.url, mcp.token, toolName, { query: checkSql, mask_pii: true });
  if (typeof raw === 'string' && !/Results:/i.test(raw) && !/Total rows:/i.test(raw)) {
    throw new Error('Respons cek eksistensi task vw_tasks tidak dikenali.');
  }
  const foundSet = new Set(
    extractTaskRows(raw)
      .map((r) => String(r.id ?? '').trim())
      .filter(Boolean),
  );
  return numericIds.filter((id) => !foundSet.has(id));
}

async function syncAmoraTasksViaMcp(env = process.env, opts = {}) {
  const mcp = getAmoraMcpEnv(env);
  const toolName = mcp.tool || 'list_tasks';
  let parsedArgs = {};
  if (mcp.argsRaw) {
    try {
      const parsed = JSON.parse(mcp.argsRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) parsedArgs = parsed;
    } catch {
      throw new Error('Format JSON AMORA_MCP_ARGS di .env tidak valid.');
    }
  }
  const filterKey = opts.appKey === 'inventori' || opts.appKey === 'akuntansi' ? opts.appKey : null;
  const targets = filterKey ? AMORA_TASK_TARGETS.filter((t) => t.appKey === filterKey) : AMORA_TASK_TARGETS;
  const effectiveQuery = toolName.startsWith('query_') ? assertReadOnlyAmoraSql(mcp.query || buildAmoraVwTasksSql(targets)) : mcp.query;
  const useMaskPii = Boolean(mcp.query);
  const callArgs = effectiveQuery ? { ...parsedArgs, query: effectiveQuery, mask_pii: useMaskPii } : parsedArgs;
  const raw = await callHttpMcp(mcp.url, mcp.token, toolName, callArgs);
  const list = extractTaskRows(raw);
  const tasks = list.map((item) => normalizeWebhookPayload({ source: 'amora_mcp', ...item }));
  return {
    ok: true,
    configured: true,
    mode: 'mcp',
    tool: toolName,
    database: mcp.database,
    querySource: mcp.query ? 'custom_env' : toolName.startsWith('query_') ? 'vw_tasks' : 'tool',
    tasks: filterKey ? tasks.filter((t) => t.appKey === filterKey) : tasks,
  };
}

/** Tarik daftar task (To Do, In Progress, Review & Done) dari Amora per lantai melalui REST API Bearer JWT atau MCP fallback. */
export async function syncAmoraTasks(env = process.env, opts = {}) {
  const st = getAmoraStatus(env, opts);
  const fetchFn = opts.fetchFn ?? fetch;
  const scopedFloor = resolveAmoraFloor(opts);
  const floorsToRun = scopedFloor ? [scopedFloor] : [1, 2];

  if (st.mode === 'rest') {
    const configuredFloors = [];
    const unconfiguredFloors = [];
    const floorErrors = {};
    const restValidIds = new Set();
    const restOutOfScopeIds = new Set();
    const allTasks = [];

    for (const fl of floorsToRun) {
      const floorAppKey = AMORA_FLOOR_APP_KEY[fl];
      const rest = resolveAmoraRestAuth(env, { ...opts, floor: fl });
      if (!rest.configured) {
        unconfiguredFloors.push(fl);
        continue;
      }
      configuredFloors.push(fl);
      if (rest.tokenMeta?.expired) {
        floorErrors[fl] = `Token JWT Amora Lantai ${fl} kedaluwarsa — perbarui token di Setting.`;
        continue;
      }
      try {
        const boardRes = await amoraRestRequest(rest, buildRestBoardPath(env, rest), { fetchFn });
        if (!boardRes.ok) {
          throw new Error(`REST API Amora Lantai ${fl} gagal (HTTP ${boardRes.status})`);
        }
        const rawCards = extractRestBoardCards(boardRes.json);
        for (const c of rawCards) {
          const cid = String(c?.id ?? '').trim();
          if (!cid) continue;
          const m = findTargetMapping(c);
          if (m) restValidIds.add(cid);
          else restOutOfScopeIds.add(cid);
        }

        const matchedCards = rawCards
          .filter((card) => findTargetMapping(card)?.appKey === floorAppKey)
          .sort((a, b) => {
            const aDone = String(a?.status || '').trim().toLowerCase() === 'done' ? 1 : 0;
            const bDone = String(b?.status || '').trim().toLowerCase() === 'done' ? 1 : 0;
            if (aDone !== bDone) return aDone - bDone;
            return Number(b?.id ?? 0) - Number(a?.id ?? 0);
          })
          .slice(0, 60);

        const userDir = await resolveAmoraUserDirectory(rest, { fetchFn }).catch(() => null);
        const enriched = await runPool(matchedCards, 4, async (card) => {
          const detRes = await amoraRestRequest(rest, `/tasks/${card.id}`, { fetchFn }).catch(() => null);
          const detail = detRes?.ok ? detRes.json?.data || detRes.json : null;
          if (detail) absorbDetailUsers(userDir, detail);
          return normalizeWebhookPayload({
            ...card,
            ...(detail && typeof detail === 'object' ? detail : {}),
            source: 'amora_rest',
            _restBaseUrl: rest.baseUrl,
            _userDir: userDir,
          });
        });
        allTasks.push(...enriched);

        // Verifikasi task existing milik lantai ini yang tidak muncul di /tasks/board
        const floorExisting = Array.isArray(opts.existingExternalIdsByFloor?.[fl])
          ? opts.existingExternalIdsByFloor[fl]
          : Array.isArray(opts.existingExternalIds)
            ? opts.existingExternalIds
            : [];
        const trackedExtraIds = [
          ...new Set(
            floorExisting
              .map((x) => String(x || '').trim())
              .filter((id) => /^\d+$/.test(id) && !restValidIds.has(id) && !restOutOfScopeIds.has(id)),
          ),
        ];
        if (trackedExtraIds.length > 0) {
          await runPool(trackedExtraIds.slice(0, 30), 4, async (extId) => {
            const detRes = await amoraRestRequest(rest, `/tasks/${extId}`, { fetchFn }).catch(() => null);
            if (!detRes) return;
            if (detRes.status === 404) {
              restOutOfScopeIds.add(extId);
              return;
            }
            if (!detRes.ok) return;
            const detail = detRes.json?.data || detRes.json || {};
            const mapped = findTargetMapping(detail);
            if (!mapped) {
              restOutOfScopeIds.add(extId);
              return;
            }
            restValidIds.add(extId);
            if (mapped.appKey === floorAppKey) {
              absorbDetailUsers(userDir, detail);
              allTasks.push(
                normalizeWebhookPayload({
                  ...detail,
                  source: 'amora_rest',
                  _restBaseUrl: rest.baseUrl,
                  _userDir: userDir,
                }),
              );
            }
          });
        }
      } catch (flErr) {
        floorErrors[fl] = flErr instanceof Error ? flErr.message : String(flErr);
      }
    }

    if (configuredFloors.length === 0) {
      return {
        ok: false,
        configured: false,
        mode: 'rest',
        querySource: 'rest_board',
        configuredFloors,
        unconfiguredFloors,
        restValidIds,
        restOutOfScopeIds,
        tasks: [],
        reason: 'Token JWT Amora belum diisi.',
      };
    }

    const okFloorCount = configuredFloors.length - Object.keys(floorErrors).length;
    if (okFloorCount <= 0) {
      if (st.mcpFallbackAvailable && st.modePreference !== 'rest') {
        const mcpRes = await syncAmoraTasksViaMcp(env, opts);
        return {
          ...mcpRes,
          fallbackFrom: 'rest',
          fallbackReason: Object.values(floorErrors).join('; '),
        };
      }
      throw new Error(Object.values(floorErrors).join('; ') || 'Sync REST API Amora gagal.');
    }

    return {
      ok: true,
      configured: true,
      mode: 'rest',
      querySource: 'rest_board',
      baseUrl: st.baseUrl,
      writeBackEnabled: st.writeBackEnabled,
      configuredFloors,
      unconfiguredFloors,
      floorErrors,
      restValidIds,
      restOutOfScopeIds,
      tasks: allTasks,
    };
  }

  if (!st.configured) {
    return {
      ok: false,
      configured: false,
      mode: 'none',
      unconfiguredFloors: floorsToRun,
      tasks: [],
      reason: 'AMORA_API_TOKEN_1/_2 atau AMORA_MCP_URL belum dikonfigurasi.',
    };
  }

  return syncAmoraTasksViaMcp(env, opts);
}

/** Tulis balik perubahan kolom Kanban (`todo` / `in_progress` / `review` / `done`) ke REST API Amora. */
export async function writeBackAmoraStatus(env = process.env, externalId, localStage, ctx = {}) {
  const cleanId = String(externalId || '').trim();
  if (!/^\d+$/.test(cleanId)) return { ok: false, skipped: 'non_amora' };
  const st = getAmoraStatus(env, ctx);
  if (st.mode !== 'rest' || !st.writeBackEnabled) {
    return { ok: false, skipped: st.mode !== 'rest' ? 'not_rest_mode' : 'write_back_disabled' };
  }
  const rest = resolveAmoraRestAuth(env, ctx);
  const fetchFn = ctx.fetchFn ?? fetch;
  const targetStatus = mapLocalStageToAmoraStatus(localStage);

  const detRes = await amoraRestRequest(rest, `/tasks/${cleanId}`, { fetchFn });
  if (!detRes.ok) {
    return { ok: false, status: detRes.status, error: `Gagal baca detail card #${cleanId} (${detRes.status})` };
  }
  const detail = detRes.json?.data || detRes.json || {};
  if (detail.can_edit === false) {
    return { ok: false, skipped: 'no_permission', error: `Akun tidak punya izin can_edit pada card #${cleanId}` };
  }
  if (String(detail.status || '').toLowerCase() === targetStatus) {
    return { ok: true, unchanged: true, status: 200, amoraStatus: targetStatus };
  }
  const body = {
    status: targetStatus,
    ...(detail.client_id ? { client_id: detail.client_id } : {}),
  };
  const upd = await amoraRestRequest(rest, `/tasks/${cleanId}/status`, {
    method: 'PATCH',
    body,
    fetchFn,
  });
  return {
    ok: upd.ok,
    status: upd.status,
    amoraStatus: targetStatus,
    ...(upd.ok ? {} : { error: upd.json?.message || `HTTP ${upd.status}` }),
  };
}

/** Tulis balik centang checklist selesai ke REST API Amora (satu item per request sesuai TASK-AUTOMATION.md §9). */
export async function writeBackAmoraChecklist(env = process.env, externalId, completedItems = [], ctx = {}) {
  const cleanId = String(externalId || '').trim();
  if (!/^\d+$/.test(cleanId) || !Array.isArray(completedItems) || completedItems.length === 0) {
    return { ok: true, toggled: 0 };
  }
  const st = getAmoraStatus(env, ctx);
  if (st.mode !== 'rest' || !st.writeBackEnabled) {
    return { ok: false, skipped: 'write_back_disabled', toggled: 0 };
  }
  const rest = resolveAmoraRestAuth(env, ctx);
  const fetchFn = ctx.fetchFn ?? fetch;

  const detRes = await amoraRestRequest(rest, `/tasks/${cleanId}`, { fetchFn });
  if (!detRes.ok) return { ok: false, toggled: 0, error: `HTTP ${detRes.status}` };
  const detail = detRes.json?.data || detRes.json || {};
  if (detail.can_edit === false && detail.can_interact === false) {
    return { ok: false, skipped: 'no_permission', toggled: 0 };
  }

  const remoteItems = Array.isArray(detail.checklist_items) ? detail.checklist_items : [];
  const wantedIds = new Set(completedItems.map((c) => (c?.id ? String(c.id).trim() : '')).filter(Boolean));
  const wantedTexts = new Set(completedItems.map((c) => stripHtmlText(c?.text || '').toLowerCase()).filter(Boolean));
  let toggled = 0;

  for (const rc of remoteItems) {
    if (Boolean(Number(rc?.is_done ?? 0))) continue;
    const rcId = rc?.id !== undefined && rc?.id !== null ? String(rc.id).trim() : '';
    const rcTitle = stripHtmlText(rc?.title ?? '').toLowerCase();
    if ((rcId && wantedIds.has(rcId)) || (rcTitle && wantedTexts.has(rcTitle))) {
      const res = await amoraRestRequest(rest, `/tasks/${cleanId}/checklists/${rcId}/toggle`, {
        method: 'PATCH',
        body: { is_done: true },
        fetchFn,
      }).catch(() => null);
      if (res?.ok) toggled++;
    }
  }
  return { ok: true, toggled };
}

/** Kirim komentar + opsional lampiran file ke card Amora (multipart/form-data + cek idempotensi). */
export async function writeBackAmoraComment(env = process.env, externalId, commentText, idempotencyTag = '', ctx = {}) {
  const cleanId = String(externalId || '').trim();
  const text = String(commentText || '').trim();
  const uploadFiles = Array.isArray(ctx.files) ? ctx.files.filter((f) => f && f.name && (f.dataBase64 || f.buffer)) : [];
  if (!/^\d+$/.test(cleanId) || (!text && uploadFiles.length === 0)) {
    return { ok: false, skipped: 'invalid_input' };
  }
  const st = getAmoraStatus(env, ctx);
  if (st.mode !== 'rest' || !st.writeBackEnabled) {
    return { ok: false, skipped: 'write_back_disabled' };
  }
  const rest = resolveAmoraRestAuth(env, ctx);
  const fetchFn = ctx.fetchFn ?? fetch;
  const userDir = await resolveAmoraUserDirectory(rest, { fetchFn }).catch(() => null);

  const detRes = await amoraRestRequest(rest, `/tasks/${cleanId}`, { fetchFn });
  if (!detRes.ok) return { ok: false, error: `HTTP ${detRes.status}` };
  const detail = detRes.json?.data || detRes.json || {};
  absorbDetailUsers(userDir, detail);
  if (detail.can_interact === false && detail.can_edit === false) {
    return { ok: false, skipped: 'no_permission' };
  }
  if (idempotencyTag) {
    const existing = Array.isArray(detail.task_comments) ? detail.task_comments : [];
    const alreadyPosted = existing.some((cm) => String(cm?.comment_text || '').includes(idempotencyTag));
    if (alreadyPosted) return { ok: true, deduplicated: true };
  }

  const form = new FormData();
  form.append('comment_text', text);
  form.append('mentioned_user_ids', '[]');
  for (const f of uploadFiles.slice(0, 6)) {
    const rawB64 = String(f.dataBase64 || '').replace(/^data:[^;]+;base64,/i, '').trim();
    const buf = Buffer.isBuffer(f.buffer) ? f.buffer : Buffer.from(rawB64, 'base64');
    if (buf.length === 0) continue;
    const mime = String(f.mimeType || 'application/octet-stream').trim();
    form.append('files', new Blob([buf], { type: mime }), String(f.name || 'lampiran.bin').trim());
  }
  const postRes = await amoraRestRequest(rest, `/tasks/${cleanId}/comments`, {
    method: 'POST',
    body: form,
    fetchFn,
  });
  const createdData = postRes.json?.data || null;
  let canonicalComment = null;
  if (postRes.ok && createdData?.id) {
    const afterRes = await amoraRestRequest(rest, `/tasks/${cleanId}`, { fetchFn }).catch(() => null);
    const afterDetail = afterRes?.ok ? afterRes.json?.data || afterRes.json || {} : null;
    if (afterDetail) {
      absorbDetailUsers(userDir, afterDetail);
      const list = Array.isArray(afterDetail.task_comments) ? afterDetail.task_comments : [];
      const found = list.find((cm) => String(cm?.id ?? '') === String(createdData.id));
      if (found) {
        canonicalComment = parseAmoraComments([found], rest.baseUrl, userDir)[0] || null;
        if (canonicalComment?.senderId && userDir && !userDir.selfUser) {
          userDir.selfUser = {
            id: canonicalComment.senderId,
            name: canonicalComment.author,
            ...(rest.tokenMeta?.username ? { username: rest.tokenMeta.username } : {}),
          };
        }
      }
    }
  }
  const selfUser = userDir?.selfUser ?? null;
  const createdAttachments = canonicalComment?.attachments
    ? canonicalComment.attachments
    : createdData
      ? normalizeCommentAttachmentList(createdData.task_attachments ?? createdData.attachments, rest.baseUrl)
      : [];
  const rawSenderId = canonicalComment?.senderId ?? createdData?.sender_user_id ?? createdData?.user_id ?? selfUser?.id ?? rest.tokenMeta?.userId ?? rest.tokenMeta?.username;
  const resolvedAuthor =
    canonicalComment?.author ||
    createdData?.sender_name ||
    createdData?.user_name ||
    selfUser?.name ||
    (rawSenderId && userDir?.byId?.get(String(rawSenderId))?.name) ||
    (rawSenderId ? `User #${rawSenderId}` : undefined);
  return {
    ok: postRes.ok,
    status: postRes.status,
    commentId: canonicalComment?.id ?? (createdData?.id ? String(createdData.id) : null),
    createdAt: canonicalComment?.createdAt ?? createdData?.created_at ?? null,
    senderId: rawSenderId ? String(rawSenderId) : undefined,
    author: resolvedAuthor,
    attachments: createdAttachments,
    ...(postRes.ok ? {} : { error: postRes.json?.message || `HTTP ${postRes.status}` }),
  };
}

/** Sinkronkan progres tiket lokal (status, checklist fokus selesai, & catatan laporan) ke Amora bila aktif. */
export async function syncTicketProgressToAmora(env = process.env, ticket, opts = {}) {
  if (!ticket?.externalId || !/^\d+$/.test(String(ticket.externalId).trim())) {
    return { ok: false, skipped: 'non_amora' };
  }
  const floorOpts = { ...opts, appKey: opts.appKey || ticket.appKey };
  const st = getAmoraStatus(env, floorOpts);
  if (st.mode !== 'rest' || !st.writeBackEnabled) {
    return { ok: false, skipped: st.mode !== 'rest' ? 'not_rest_mode' : 'write_back_disabled' };
  }

  const partialRemaining = Number(opts.remainingPendingCount || 0) > 0;
  const results = {};
  results.status = await writeBackAmoraStatus(
    env,
    ticket.externalId,
    partialRemaining ? 'dev_work' : ticket.stage,
    floorOpts,
  ).catch((e) => ({
    ok: false,
    error: e instanceof Error ? e.message : String(e),
  }));

  if ((ticket.stage === 'done' || partialRemaining) && Array.isArray(opts.completedChecklist) && opts.completedChecklist.length > 0) {
    results.checklist = await writeBackAmoraChecklist(env, ticket.externalId, opts.completedChecklist, floorOpts).catch((e) => ({
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    }));
  }

  const dbQueryBlock = ticket.dbQuery
    ? `\n\nQuery SQL Database (Eksekusi Manual):\n\`\`\`sql\n${String(ticket.dbQuery).trim()}\n\`\`\``
    : '';

  if (partialRemaining && ticket.reportSummary) {
    const progLabel = opts.doneCount && opts.totalCount ? `${opts.doneCount}/${opts.totalCount}` : 'Parsial';
    const marker = `[Kantor AI · ${ticket.id} · Checklist ${progLabel}]`;
    const branchLine = ticket.devBranch ? `\nBranch: ${ticket.devBranch}` : '';
    const commentBody = `${marker} Checklist selesai (${progLabel}; sisa ${opts.remainingPendingCount} belum selesai).\n${ticket.reportSummary}${branchLine}${dbQueryBlock}`;
    results.comment = await writeBackAmoraComment(env, ticket.externalId, commentBody, marker, floorOpts).catch((e) => ({
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    }));
  } else if (ticket.stage === 'done' && ticket.reportSummary) {
    const marker = `[Kantor AI · ${ticket.id}]`;
    const branchLine = ticket.devBranch ? `\nBranch: ${ticket.devBranch}` : '';
    const commentBody = `${marker} Task selesai diproses.\n${ticket.reportSummary}${branchLine}${dbQueryBlock}`;
    results.comment = await writeBackAmoraComment(env, ticket.externalId, commentBody, marker, floorOpts).catch((e) => ({
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    }));
  } else if (ticket.stage === 'pm_clarify' && Array.isArray(ticket.pmNotes) && ticket.pmNotes.length > 0) {
    const note = ticket.pmNotes[ticket.pmNotes.length - 1];
    const marker = `[Kantor AI · ${ticket.id} · Klarifikasi #${ticket.pmClarifyCount || 1}]`;
    const commentBody = `${marker}\n${note}`;
    results.comment = await writeBackAmoraComment(env, ticket.externalId, commentBody, marker, floorOpts).catch((e) => ({
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    }));
  }

  return { ok: Boolean(results.status?.ok || results.comment?.ok), ...results };
}

/** Ambil daftar notifikasi & jumlah belum terbaca dari Amora REST API (per lantai atau gabungan). */
export async function fetchAmoraNotifications(env = process.env, ctx = {}) {
  const st = getAmoraStatus(env, ctx);
  if (st.mode !== 'rest') {
    return { ok: false, mode: st.mode, unreadCount: 0, items: [], message: 'Notifikasi hanya tersedia pada mode REST API Amora.' };
  }
  const fetchFn = ctx.fetchFn ?? fetch;
  const scopedFloor = resolveAmoraFloor(ctx);
  const floorsToFetch = scopedFloor ? [scopedFloor] : [1, 2];
  let unreadCount = 0;
  let anyOk = false;
  const items = [];
  const seenIds = new Set();

  for (const fl of floorsToFetch) {
    const rest = resolveAmoraRestAuth(env, { ...ctx, floor: fl });
    if (!rest.configured || rest.tokenMeta?.expired) continue;
    const [unreadRes, listRes] = await Promise.all([
      amoraRestRequest(rest, '/notifications/unread-count', { fetchFn }).catch(() => null),
      amoraRestRequest(rest, `/notifications?page=1&page_size=${Math.min(50, Number(ctx.pageSize || 20))}`, { fetchFn }).catch(() => null),
    ]);
    if (listRes?.ok) anyOk = true;
    const u = Number(unreadRes?.json?.data?.unread_count ?? 0);
    if (Number.isFinite(u)) unreadCount += u;
    const list = Array.isArray(listRes?.json?.data?.items) ? listRes.json.data.items : [];
    for (const it of list) {
      const nid = it?.id !== undefined ? String(it.id) : '';
      if (nid && seenIds.has(nid)) continue;
      if (nid) seenIds.add(nid);
      items.push({ ...it, floor: fl });
    }
  }

  return {
    ok: anyOk,
    mode: 'rest',
    unreadCount,
    items,
  };
}
