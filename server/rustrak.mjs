/**
 * server/rustrak.mjs — Integrasi Native Observability (Rustrak + rrweb-hub) untuk Kantor AI.
 *
 * Alur kerja (Anomali -> PM -> Dev -> Tester -> Tech Writer):
 * 1. Menerima alert real-time via POST /api/rustrak/webhook ATAU polling periodik (default 2 menit).
 * 2. Mendukung dual-protocol Rustrak: REST API (/api/*) & fallback otomatis MCP JSON-RPC (/mcp).
 * 3. Meringkas rekaman rrweb-hub (.json.gz) secara LOKAL menjadi <= 60 baris teks kronologis
 *    (port 1:1 summarize_replay.py). Raw JSON rrweb / HTML / CSS / MouseMove TIDAK PERNAH masuk LLM.
 * 4. Korelasi otomatis berdasarkan request_id (Frontend /1 + Backend /2 digabung jadi 1 tiket utuh).
 * 5. Agen Anomali membaca isu & melaporkannya ke PM (handoff 3D Anomali -> PM, tiket di intake_pm).
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { findApp, OWNER_LABEL, roleKeyForApp } from '../src/workflow.ts';

const execFileAsync = promisify(execFile);

const REQ_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SENSITIVE_WORDS = [
  'password',
  'passwd',
  'pwd',
  'pass_enc',
  'token',
  'secret',
  'otp',
  'pin',
  'cvv',
  'auth',
  'cookie',
  'authorization',
  'csrf',
];
const ERROR_WORDS = [
  'error',
  'gagal',
  'kesalahan',
  'sqlstate',
  'tidak valid',
  'exception',
  'denied',
  'forbidden',
  'invalid',
  'fatal',
  '500',
  'warning',
  'null',
  'tidak boleh',
  'harus diisi',
  'required',
];
const NOTY_CLASSES = ['notyf', 'swal', 'alert-danger', 'alert-warning', 'alert-success', 'toast', 'modal', 'alert'];
const MAX_REPLAY_LINES = 60;
const TEXT_CAP = 46;
const DEFAULT_TIMEOUT_MS = 15_000;

function trimSlash(raw = '') {
  return String(raw || '').trim().replace(/\/+$/, '');
}

function parseProjectIds(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))];
  }
  return [
    ...new Set(
      String(raw || '')
        .split(/[,\s;]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];
}

function normalizeFloor(floorOrApp) {
  if (floorOrApp === 2 || String(floorOrApp) === '2' || String(floorOrApp).toLowerCase() === 'akuntansi') return 2;
  return 1;
}

function appKeyForFloor(floor) {
  return floor === 2 ? 'akuntansi' : 'inventori';
}

function readStoredConfig(db) {
  if (!db || typeof db.getJson !== 'function') return {};
  try {
    const raw = db.getJson('rustrak_config', {});
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function resolveRustrakFloorConfig(floorOrApp, env = process.env, ctx = {}) {
  const floor = normalizeFloor(floorOrApp);
  const appKey = appKeyForFloor(floor);
  const db = ctx?.db || null;
  const stored = readStoredConfig(db);
  const flStored = stored?.floors?.[String(floor)] || {};

  const dbToken =
    db && typeof db.getSecret === 'function' ? String(db.getSecret(`rustrak_api_token_${floor}`, '') || '').trim() : '';
  const envToken = String(env[`RUSTRAK_API_TOKEN_${floor}`] || (floor === 2 ? env.RUSTRAK_API_TOKEN || '' : '')).trim();
  const apiToken = dbToken || envToken;

  const baseUrl = trimSlash(
    flStored.baseUrl || stored.baseUrl || env[`RUSTRAK_BASE_URL_${floor}`] || env.RUSTRAK_BASE_URL || 'http://127.0.0.1:8090',
  );
  const publicUrl = trimSlash(
    flStored.publicUrl ||
      stored.publicUrl ||
      env[`RUSTRAK_PUBLIC_URL_${floor}`] ||
      env.RUSTRAK_PUBLIC_URL ||
      baseUrl,
  );
  const rrwebBaseUrl = trimSlash(
    flStored.rrwebBaseUrl || stored.rrwebBaseUrl || env.RRWEB_BASE_URL || 'http://127.0.0.1:8091',
  );
  const rrwebPublicUrl = trimSlash(
    flStored.rrwebPublicUrl || stored.rrwebPublicUrl || env.RRWEB_PUBLIC_URL || rrwebBaseUrl,
  );
  const rrwebContainer = String(flStored.rrwebContainer || stored.rrwebContainer || env.RRWEB_CONTAINER || 'rrweb-hub').trim();
  const rrwebDataDir = String(env.RRWEB_DATA_DIR || '').trim();
  const projectIds = parseProjectIds(
    flStored.projectIds !== undefined
      ? flStored.projectIds
      : env[`RUSTRAK_PROJECTS_${floor}`] || (floor === 2 ? env.RUSTRAK_PROJECTS || '' : ''),
  );
  const autoSync =
    typeof flStored.autoSync === 'boolean'
      ? flStored.autoSync
      : String(env[`RUSTRAK_AUTO_SYNC_${floor}`] ?? env.RUSTRAK_AUTO_SYNC ?? 'true').toLowerCase() !== 'false';
  const configured = Boolean(baseUrl && apiToken && projectIds.length > 0);

  return {
    floor,
    appKey,
    configured,
    autoSync,
    baseUrl,
    publicUrl,
    rrwebBaseUrl,
    rrwebPublicUrl,
    rrwebContainer,
    rrwebDataDir,
    projectIds,
    apiToken,
    tokenSource: dbToken ? 'db_encrypted' : envToken ? 'env' : 'none',
  };
}

export function resolveRustrakWebhookSecret(env = process.env, ctx = {}) {
  const db = ctx?.db || null;
  const dbSecret =
    db && typeof db.getSecret === 'function' ? String(db.getSecret('rustrak_webhook_secret', '') || '').trim() : '';
  return dbSecret || String(env.RUSTRAK_WEBHOOK_SECRET || '').trim();
}

export function getRustrakStatus(env = process.env, ctx = {}) {
  const f1 = resolveRustrakFloorConfig(1, env, ctx);
  const f2 = resolveRustrakFloorConfig(2, env, ctx);
  const webhookSecret = resolveRustrakWebhookSecret(env, ctx);
  const toPublic = (cfg) => ({
    floor: cfg.floor,
    appKey: cfg.appKey,
    configured: cfg.configured,
    autoSync: cfg.autoSync,
    baseUrl: cfg.baseUrl,
    publicUrl: cfg.publicUrl,
    rrwebBaseUrl: cfg.rrwebBaseUrl,
    rrwebPublicUrl: cfg.rrwebPublicUrl,
    projectIds: cfg.projectIds,
    tokenConfigured: Boolean(cfg.apiToken),
    tokenSource: cfg.tokenSource,
  });
  return {
    configured: f1.configured || f2.configured,
    webhookSecretConfigured: Boolean(webhookSecret),
    webhookPath: '/api/rustrak/webhook',
    floors: {
      '1': toPublic(f1),
      '2': toPublic(f2),
    },
  };
}

export function saveRustrakConfig(db, payload = {}, env = process.env) {
  if (!db || typeof db.getJson !== 'function' || typeof db.setJson !== 'function') {
    throw new Error('Penyimpanan database tidak tersedia.');
  }
  const floor = normalizeFloor(payload.floor ?? payload.appKey ?? 2);
  const prev = readStoredConfig(db);
  const prevFloor = prev?.floors?.[String(floor)] || {};
  const nextFloor = { ...prevFloor };

  if (payload.baseUrl !== undefined) nextFloor.baseUrl = trimSlash(payload.baseUrl);
  if (payload.publicUrl !== undefined) nextFloor.publicUrl = trimSlash(payload.publicUrl);
  if (payload.rrwebBaseUrl !== undefined) nextFloor.rrwebBaseUrl = trimSlash(payload.rrwebBaseUrl);
  if (payload.rrwebPublicUrl !== undefined) nextFloor.rrwebPublicUrl = trimSlash(payload.rrwebPublicUrl);
  if (payload.projectIds !== undefined) nextFloor.projectIds = parseProjectIds(payload.projectIds);
  if (payload.autoSync !== undefined) nextFloor.autoSync = Boolean(payload.autoSync);

  const next = {
    ...prev,
    floors: {
      ...(prev.floors || {}),
      [String(floor)]: nextFloor,
    },
    updatedAt: new Date().toISOString(),
  };
  db.setJson('rustrak_config', next);

  if (payload.apiToken !== undefined && typeof db.setSecret === 'function') {
    const tok = String(payload.apiToken || '').trim();
    if (tok) {
      db.setSecret(`rustrak_api_token_${floor}`, tok);
      db.logSecurityEvent?.('rustrak', 'token_updated', `Token API Rustrak Lt.${floor} diperbarui via Setting UI`);
    } else if (payload.clearToken) {
      db.deleteKey?.(`rustrak_api_token_${floor}`);
      db.logSecurityEvent?.('rustrak', 'token_cleared', `Token API Rustrak Lt.${floor} dihapus via Setting UI`);
    }
  }
  if (payload.webhookSecret !== undefined && typeof db.setSecret === 'function') {
    const sec = String(payload.webhookSecret || '').trim();
    if (sec) {
      db.setSecret('rustrak_webhook_secret', sec);
      db.logSecurityEvent?.('rustrak', 'webhook_secret_updated', 'Webhook secret Rustrak diperbarui via Setting UI');
    }
  }

  return getRustrakStatus(env, { db });
}

// ─── HTTP / Dual-Protocol Rustrak Client (REST /api/* + MCP /mcp fallback) ────

async function fetchJsonWithTimeout(url, opts = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...opts, signal: controller.signal });
    const text = await resp.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: resp.ok, status: resp.status, headers: resp.headers, text, data };
  } finally {
    clearTimeout(timer);
  }
}

function parseSseOrJson(rawText = '', contentType = '') {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;
  if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    for (const ln of trimmed.split(/\r?\n/)) {
      const s = ln.trim();
      if (s.startsWith('data:')) {
        const chunk = s.slice(5).trim();
        if (chunk && chunk !== '[DONE]') {
          try {
            return JSON.parse(chunk);
          } catch {
            /* lanjut */
          }
        }
      }
    }
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

async function callRustrakMcpTool(cfg, toolName, args = {}) {
  const mcpUrl = `${cfg.baseUrl}/mcp`;
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...(cfg.apiToken ? { Authorization: `Bearer ${cfg.apiToken}` } : {}),
  };

  const initRes = await fetchJsonWithTimeout(mcpUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'dev-kantor-ai', version: '1.0' },
      },
    }),
  });
  if (!initRes.ok) {
    throw new Error(`Rustrak MCP initialize HTTP ${initRes.status}`);
  }
  const sid = initRes.headers.get('mcp-session-id');
  const callHeaders = sid ? { ...headers, 'Mcp-Session-Id': sid } : headers;
  const callRes = await fetchJsonWithTimeout(mcpUrl, {
    method: 'POST',
    headers: callHeaders,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    }),
  });
  if (!callRes.ok) {
    throw new Error(`Rustrak MCP ${toolName} HTTP ${callRes.status}`);
  }
  const parsed = parseSseOrJson(callRes.text, callRes.headers.get('content-type') || '');
  if (parsed?.error) {
    throw new Error(parsed.error.message || `Rustrak MCP error (${toolName})`);
  }
  const content = parsed?.result?.content;
  if (Array.isArray(content)) {
    const textPart = content.find((c) => typeof c?.text === 'string')?.text;
    if (textPart) {
      try {
        return JSON.parse(textPart);
      } catch {
        return textPart;
      }
    }
  }
  return parsed?.result ?? parsed;
}

async function rustrakRestRequest(cfg, apiPath, opts = {}) {
  const url = `${cfg.baseUrl}${apiPath}`;
  const headers = {
    Accept: 'application/json',
    ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    ...(cfg.apiToken ? { Authorization: `Bearer ${cfg.apiToken}` } : {}),
    ...(opts.headers || {}),
  };
  return fetchJsonWithTimeout(url, { ...opts, headers });
}

export async function fetchRustrakProjects(cfg) {
  const rest = await rustrakRestRequest(cfg, '/api/projects?per_page=50');
  if (rest.ok && rest.data) {
    return { protocol: 'rest', items: Array.isArray(rest.data.items) ? rest.data.items : Array.isArray(rest.data) ? rest.data : [] };
  }
  if (rest.status === 404) {
    const mcp = await callRustrakMcpTool(cfg, 'list_projects', {});
    return { protocol: 'mcp', items: Array.isArray(mcp?.items) ? mcp.items : Array.isArray(mcp) ? mcp : [] };
  }
  throw new Error(`Rustrak /api/projects gagal (HTTP ${rest.status})`);
}

export async function fetchRustrakIssues(cfg, projectId, { limit = 20 } = {}) {
  const pid = Number(projectId);
  const rest = await rustrakRestRequest(cfg, `/api/projects/${pid}/issues?status=unresolved&per_page=${limit}`);
  if (rest.ok && rest.data) {
    const items = Array.isArray(rest.data.items) ? rest.data.items : Array.isArray(rest.data) ? rest.data : [];
    return items.filter((it) => !it?.is_resolved && String(it?.status || 'unresolved').toLowerCase() !== 'resolved');
  }
  if (rest.status === 404) {
    const mcp = await callRustrakMcpTool(cfg, 'list_issues', { project_id: pid, status: 'unresolved', per_page: limit });
    const items = Array.isArray(mcp?.items) ? mcp.items : Array.isArray(mcp) ? mcp : [];
    return items.filter((it) => !it?.is_resolved && String(it?.status || 'unresolved').toLowerCase() !== 'resolved');
  }
  throw new Error(`Rustrak list_issues project #${pid} gagal (HTTP ${rest.status})`);
}

export async function fetchRustrakIssueDetail(cfg, projectId, issueId) {
  const pid = Number(projectId);
  const iid = encodeURIComponent(String(issueId));
  const rest = await rustrakRestRequest(cfg, `/api/projects/${pid}/issues/${iid}`);
  if (rest.ok && rest.data) return rest.data;
  if (rest.status === 404) {
    try {
      return await callRustrakMcpTool(cfg, 'get_issue', { project_id: pid, issue_id: String(issueId) });
    } catch {
      return null;
    }
  }
  return null;
}

export async function fetchRustrakLatestEvent(cfg, projectId, issueId) {
  const pid = Number(projectId);
  const iid = encodeURIComponent(String(issueId));
  const listRes = await rustrakRestRequest(cfg, `/api/projects/${pid}/issues/${iid}/events?per_page=1`);
  if (listRes.ok && listRes.data) {
    const items = Array.isArray(listRes.data.items) ? listRes.data.items : Array.isArray(listRes.data) ? listRes.data : [];
    const latest = items[0] || null;
    if (!latest) return null;
    const eid = latest.id || latest.event_id;
    if (eid) {
      const detailRes = await rustrakRestRequest(cfg, `/api/projects/${pid}/issues/${iid}/events/${encodeURIComponent(String(eid))}`);
      if (detailRes.ok && detailRes.data) return detailRes.data;
    }
    return latest;
  }
  if (listRes.status === 404) {
    const listMcp = await callRustrakMcpTool(cfg, 'list_events', { project_id: pid, issue_id: String(issueId), per_page: 1 });
    const items = Array.isArray(listMcp?.items) ? listMcp.items : Array.isArray(listMcp) ? listMcp : [];
    const latest = items[0] || null;
    if (!latest) return null;
    const eid = latest.id || latest.event_id;
    if (eid) {
      try {
        return await callRustrakMcpTool(cfg, 'get_event', { project_id: pid, issue_id: String(issueId), id: String(eid) });
      } catch {
        return latest;
      }
    }
    return latest;
  }
  return null;
}

export async function resolveRustrakIssue(cfg, projectId, issueId) {
  const pid = Number(projectId);
  const iid = encodeURIComponent(String(issueId));
  const patchRes = await rustrakRestRequest(cfg, `/api/projects/${pid}/issues/${iid}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_resolved: true, status: 'resolved' }),
  });
  if (patchRes.ok) return { ok: true, protocol: 'rest' };
  try {
    await callRustrakMcpTool(cfg, 'resolve_issue', { project_id: pid, issue_id: String(issueId) });
    return { ok: true, protocol: 'mcp' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : `HTTP ${patchRes.status}` };
  }
}

export async function testRustrakConnection(env = process.env, ctx = {}, targetFloor = null) {
  const floorsToCheck = targetFloor ? [normalizeFloor(targetFloor)] : [1, 2];
  const floorResults = {};
  let anyConfigured = false;
  let allConfiguredOk = true;

  for (const fl of floorsToCheck) {
    const cfg = resolveRustrakFloorConfig(fl, env, ctx);
    if (!cfg.configured) {
      floorResults[String(fl)] = {
        floor: fl,
        appKey: cfg.appKey,
        configured: false,
        ok: true,
        message: `Belum dikonfigurasi untuk Lt. ${fl} (opsional)`,
        projects: [],
        rrwebOk: false,
      };
      continue;
    }
    anyConfigured = true;
    let rustrakOk = false;
    let protocol = 'rest';
    let projects = [];
    let rustrakMsg = '';
    try {
      const proj = await fetchRustrakProjects(cfg);
      protocol = proj.protocol;
      projects = proj.items.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        platform: p.platform,
        eventCount: p.stored_event_count ?? p.digested_event_count ?? 0,
      }));
      rustrakOk = true;
      const matched = projects.filter((p) => cfg.projectIds.includes(Number(p.id)));
      rustrakMsg = `Terhubung (${protocol.toUpperCase()}) · ${matched.length}/${cfg.projectIds.length} project cocok (${projects.length} total)`;
    } catch (err) {
      rustrakMsg = err instanceof Error ? err.message : 'Gagal konek Rustrak';
    }

    let rrwebOk = false;
    let rrwebFiles = 0;
    let rrwebMsg = '';
    try {
      const h = await fetchJsonWithTimeout(`${cfg.rrwebBaseUrl}/healthz`, {}, 6000);
      if (h.ok && h.data?.ok) {
        rrwebOk = true;
        rrwebFiles = Number(h.data.files || 0);
        rrwebMsg = `rrweb-hub aktif (${rrwebFiles} replay tersimpan)`;
      } else {
        rrwebMsg = `rrweb-hub HTTP ${h.status}`;
      }
    } catch (err) {
      rrwebMsg = err instanceof Error ? err.message : 'rrweb-hub tidak terjangkau';
    }

    const ok = rustrakOk && rrwebOk;
    if (!ok) allConfiguredOk = false;
    floorResults[String(fl)] = {
      floor: fl,
      appKey: cfg.appKey,
      configured: true,
      ok,
      rustrakOk,
      rrwebOk,
      rrwebFiles,
      protocol,
      projectIds: cfg.projectIds,
      projects,
      message: `${rustrakMsg} · ${rrwebMsg}`,
    };
  }

  return {
    ok: !anyConfigured || allConfiguredOk,
    configured: anyConfigured,
    message: !anyConfigured
      ? 'Observability Rustrak belum dikonfigurasi'
      : Object.values(floorResults)
          .filter((r) => r.configured)
          .map((r) => `Lt.${r.floor}: ${r.message}`)
          .join(' | '),
    floors: floorResults,
  };
}

// ─── Local rrweb Replay Summarizer (1:1 port of summarize_replay.py, <=60 lines) ─

function cleanText(txt, cap = 140) {
  return String(txt || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, cap);
}

function formatMmSs(ms) {
  const sec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function looksLikeErrorText(txt) {
  const low = String(txt || '').toLowerCase();
  return ERROR_WORDS.some((w) => low.includes(w));
}

function indexSnapshotNodes(rootNode, targetMap = new Map()) {
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    const nid = node.id;
    const tag = node.tagName;
    if (nid !== undefined && nid !== null) {
      let entry = targetMap.get(nid);
      if (!entry) {
        entry = { tag: String(tag || '').toLowerCase(), attrs: {}, text: '' };
        targetMap.set(nid, entry);
      }
      if (tag) entry.tag = String(tag).toLowerCase();
      const attrs = node.attributes && typeof node.attributes === 'object' ? node.attributes : {};
      for (const k of ['id', 'class', 'name', 'type', 'placeholder', 'href', 'data-url', 'value', 'aria-label', 'title']) {
        if (attrs[k] !== undefined && attrs[k] !== null) {
          entry.attrs[k] = String(attrs[k]).slice(0, 80);
        }
      }
    }
    if (node.type === 3) {
      const txt = String(node.textContent || '').trim();
      if (nid !== undefined && nid !== null && txt) {
        let entry = targetMap.get(nid);
        if (!entry) {
          entry = { tag: '', attrs: {}, text: '' };
          targetMap.set(nid, entry);
        }
        if (!entry.text) entry.text = txt.slice(0, 120);
      }
    }
    if (Array.isArray(node.childNodes)) {
      for (const ch of node.childNodes) walk(ch);
    }
  };
  walk(rootNode);
  return targetMap;
}

function applyMutationToNodes(nodes, data) {
  for (const add of data?.adds || []) {
    if (add?.node && typeof add.node === 'object') {
      indexSnapshotNodes(add.node, nodes);
    }
    for (const child of add?.nodes || []) {
      if (child && typeof child === 'object') indexSnapshotNodes(child, nodes);
    }
  }
  for (const attr of data?.attributes || []) {
    const nid = attr?.id;
    if (nid === undefined || nid === null) continue;
    let cur = nodes.get(nid);
    if (!cur) {
      cur = { tag: '', attrs: {}, text: '' };
      nodes.set(nid, cur);
    }
    const map = attr?.attributes && typeof attr.attributes === 'object' ? attr.attributes : {};
    for (const [k, v] of Object.entries(map)) {
      if (['id', 'class', 'name', 'type'].includes(k) && v !== undefined && v !== null) {
        cur.attrs[k] = String(v).slice(0, 80);
      }
    }
  }
  for (const txt of data?.texts || []) {
    const nid = txt?.id;
    if (nid === undefined || nid === null) continue;
    let cur = nodes.get(nid);
    if (!cur) {
      cur = { tag: '', attrs: {}, text: '' };
      nodes.set(nid, cur);
    }
    cur.text = String(txt?.value || '').trim().slice(0, 120);
  }
}

function nodeLabel(nodes, nid) {
  const n = nodes.get(nid);
  if (!n) return `node #${nid}`;
  const a = n.attrs || {};
  const bits = [];
  if (n.tag) bits.push(n.tag);
  if (a.id) bits.push(`#${a.id.slice(0, 28)}`);
  if (a.class) bits.push(`.${a.class.split(/\s+/).slice(0, 2).join(' ').slice(0, 32)}`);
  if (a.name) bits.push(`name=${a.name.slice(0, 24)}`);
  if (a.type) bits.push(`type=${a.type.slice(0, 14)}`);
  const txt = String(n.text || '').replace(/\n/g, ' ').trim();
  if (txt) bits.push(`"${txt.slice(0, TEXT_CAP)}"`);
  return bits.length ? bits.join(' ') : `node #${nid}`;
}

function isSensitiveNode(nodes, nid) {
  const n = nodes.get(nid);
  const a = n?.attrs || {};
  const hay = `${a.name || ''} ${a.id || ''} ${a.type || ''}`.toLowerCase();
  return SENSITIVE_WORDS.some((w) => hay.includes(w));
}

/**
 * Pure parser: ubah array event rrweb menjadi ringkasan teks kronologis <= 60 baris.
 * Membuang total HTML/CSS mentah dan MouseMove (source=1).
 */
export function summarizeRrwebEvents(events, requestId = 'unknown') {
  if (!Array.isArray(events) || events.length === 0) return '';
  const nodes = new Map();
  let t0 = null;
  let lastTs = 0;
  const page = { url: '', w: '', h: '' };
  const clicks = [];
  const inputs = [];
  const navs = [];

  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    const ts = Number(ev.timestamp || 0);
    if (t0 === null && ts) t0 = ts;
    if (ts > lastTs) lastTs = ts;
    const etype = ev.type;
    const data = ev.data && typeof ev.data === 'object' ? ev.data : {};
    const rel = ts - (t0 || ts);

    if (etype === 4) {
      if (data.href) page.url = String(data.href);
      if (data.width) page.w = String(data.width);
      if (data.height) page.h = String(data.height);
      if (page.url || navs.length === 0) navs.push([rel, page.url]);
      continue;
    }
    if (etype === 2) {
      if (data.node && typeof data.node === 'object') indexSnapshotNodes(data.node, nodes);
      continue;
    }
    if (etype !== 3) continue;

    const src = data.source;
    if (src === 1 || src === 15) continue; // MouseMove & StyleSheetRule DIBUANG total
    if (src === 0) {
      applyMutationToNodes(nodes, data);
      continue;
    }
    if (src === 2) {
      clicks.push([rel, nodeLabel(nodes, data.id)]);
      continue;
    }
    if (src === 5) {
      const sens = isSensitiveNode(nodes, data.id);
      const val = sens ? '"[disensor]"' : `"${cleanText(data.text || '', TEXT_CAP)}"`;
      inputs.push([rel, nodeLabel(nodes, data.id), val]);
      continue;
    }
  }

  const notices = [];
  for (const [, n] of nodes.entries()) {
    const txt = cleanText(n.text, 150);
    if (txt.length < 6) continue;
    const a = n.attrs || {};
    const hay = `${a.class || ''} ${a.id || ''} ${txt}`.toLowerCase();
    if (NOTY_CLASSES.some((k) => hay.includes(k)) || looksLikeErrorText(txt)) {
      notices.push(txt);
    }
  }

  const durMs = Math.max(0, lastTs - (t0 || lastTs));
  const out = [
    `REPLAY ${requestId}`,
    `URL   : ${page.url || '(tidak tercatat)'}`,
    `VIEW  : ${page.w || '?'}x${page.h || '?'} | DURASI: ${formatMmSs(durMs)}`,
    `KEJADIAN: ${clicks.length} klik, ${inputs.length} input, ${notices.length} notifikasi/error`,
  ];

  const uniqueNavs = [];
  const seenNav = new Set();
  for (const [rel, u] of navs) {
    if (!u || seenNav.has(u)) continue;
    seenNav.add(u);
    uniqueNavs.push([rel, u]);
    if (uniqueNavs.length >= 4) break;
  }
  if (uniqueNavs.length > 0) {
    out.push('', '-- NAVIGASI --');
    for (const [rel, u] of uniqueNavs) {
      out.push(`[${formatMmSs(rel)}] buka ${cleanText(u, 110)}`);
    }
  }

  const inter = [
    ...clicks.map(([rel, lbl]) => ({ rel, kind: 'click', lbl, val: '' })),
    ...inputs.map(([rel, lbl, val]) => ({ rel, kind: 'input', lbl, val })),
  ].sort((a, b) => a.rel - b.rel);

  if (inter.length > 0) {
    out.push('', '-- INTERAKSI USER (urut waktu, klik berulang digabung) --');
    const merged = [];
    for (const item of inter) {
      const key = `${item.kind}|${cleanText(item.lbl, 70)}|${item.val}`;
      const last = merged[merged.length - 1];
      if (last && last.key === key && item.rel - last.rel <= 2500) {
        last.count += 1;
        continue;
      }
      merged.push({ ...item, key, count: 1 });
    }
    for (const m of merged.slice(0, 24)) {
      if (m.kind === 'click') {
        out.push(`[${formatMmSs(m.rel)}] KLIK  ${cleanText(m.lbl, 100)}${m.count > 1 ? ` x${m.count}` : ''}`);
      } else {
        out.push(`[${formatMmSs(m.rel)}] INPUT ${cleanText(m.lbl, 70)} = ${m.val}`);
      }
    }
  }

  if (notices.length > 0) {
    out.push('', '-- NOTIFIKASI / PESAN ERROR DI LAYAR --');
    const seenNotice = new Set();
    let count = 0;
    for (const txt of notices) {
      const k = txt.toLowerCase();
      if (seenNotice.has(k)) continue;
      seenNotice.add(k);
      out.push(`  ! ${cleanText(txt, 150)}`);
      count += 1;
      if (count >= 8) break;
    }
  }

  if (out.length > MAX_REPLAY_LINES) {
    const truncated = out.slice(0, MAX_REPLAY_LINES - 1);
    truncated.push(`... (${out.length - (MAX_REPLAY_LINES - 1)} baris diringkas)`);
    return truncated.join('\n');
  }
  return out.join('\n');
}

async function loadRawReplayGzip(requestId, cfg) {
  if (!REQ_ID_RE.test(requestId)) {
    return { ok: false, error: 'request_id tidak valid' };
  }
  if (cfg.rrwebDataDir) {
    const localFile = path.join(cfg.rrwebDataDir, `${requestId}.json.gz`);
    if (fs.existsSync(localFile)) {
      return { ok: true, buffer: fs.readFileSync(localFile) };
    }
  }
  if (cfg.rrwebContainer) {
    try {
      const { stdout } = await execFileAsync('docker', ['exec', cfg.rrwebContainer, 'cat', `/data/${requestId}.json.gz`], {
        encoding: 'buffer',
        maxBuffer: 32 * 1024 * 1024,
        timeout: 20_000,
      });
      if (Buffer.isBuffer(stdout) && stdout.length > 0) {
        return { ok: true, buffer: stdout };
      }
    } catch {
      /* fallback laporkan tidak ditemukan */
    }
  }
  return { ok: false, error: `File replay /data/${requestId}.json.gz tidak ditemukan di ${cfg.rrwebContainer || 'rrweb-hub'}` };
}

export async function summarizeRrwebReplay(requestId, cfg) {
  const rid = String(requestId || '').trim();
  if (!rid || !REQ_ID_RE.test(rid)) {
    return { ok: false, available: false, summary: '', error: 'request_id kosong atau tidak valid' };
  }
  const raw = await loadRawReplayGzip(rid, cfg);
  if (!raw.ok || !raw.buffer) {
    return { ok: false, available: false, summary: '', error: raw.error };
  }
  try {
    const inflated = zlib.gunzipSync(raw.buffer, { maxOutputLength: 64 * 1024 * 1024 });
    const parsed = JSON.parse(inflated.toString('utf8'));
    const events = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.events) ? parsed.events : [];
    const summary = summarizeRrwebEvents(events, rid);
    return { ok: Boolean(summary), available: true, summary, eventCount: events.length };
  } catch (err) {
    return {
      ok: false,
      available: false,
      summary: '',
      error: err instanceof Error ? err.message : 'Gagal parse file replay gzip',
    };
  }
}

// ─── Event Extraction & Classification ────────────────────────────────────────

function tagsToMap(rawTags) {
  const map = {};
  if (Array.isArray(rawTags)) {
    for (const t of rawTags) {
      if (Array.isArray(t) && t.length >= 2) map[String(t[0])] = String(t[1] ?? '');
      else if (t && typeof t === 'object' && t.key) map[String(t.key)] = String(t.value ?? '');
    }
  } else if (rawTags && typeof rawTags === 'object') {
    for (const [k, v] of Object.entries(rawTags)) map[String(k)] = String(v ?? '');
  }
  return map;
}

function redactObject(obj, depth = 0) {
  if (depth > 3 || obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return obj.slice(0, 260);
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.slice(0, 10).map((v) => redactObject(v, depth + 1));
  const out = {};
  let keys = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (keys++ >= 16) break;
    const low = k.toLowerCase();
    if (SENSITIVE_WORDS.some((w) => low.includes(w))) {
      out[k] = '[disensor]';
    } else {
      out[k] = redactObject(v, depth + 1);
    }
  }
  return out;
}

function extractStacktraceText(event) {
  const lines = [];
  const data = event?.data && typeof event.data === 'object' ? event.data : event || {};
  const excList = data?.exception?.values || event?.exception?.values || [];
  if (Array.isArray(excList)) {
    for (const exc of excList.slice(0, 2)) {
      const header = [exc?.type, exc?.value].filter(Boolean).join(': ');
      if (header) lines.push(cleanText(header, 240));
      const frames = exc?.stacktrace?.frames;
      if (Array.isArray(frames)) {
        const recent = frames.slice(-8).reverse();
        for (const f of recent) {
          const fname = f?.filename || f?.abs_path || '?';
          const lineno = f?.lineno ? `:${f.lineno}` : '';
          const fn = f?.function ? ` (${f.function})` : '';
          lines.push(`  at ${fname}${lineno}${fn}`);
        }
      }
    }
  }
  const reqObj = data?.request || event?.request;
  if (reqObj?.data && typeof reqObj.data === 'object') {
    const safePost = redactObject(reqObj.data);
    const serialized = JSON.stringify(safePost);
    if (serialized && serialized !== '{}') {
      lines.push(`Payload Request: ${serialized.slice(0, 480)}`);
    }
  }
  return lines.join('\n').slice(0, 1800);
}

export function extractRustrakEventInfo(issue = {}, event = {}, opts = {}) {
  const data = event?.data && typeof event.data === 'object' ? event.data : event || {};
  const tags = {
    ...tagsToMap(issue?.tags),
    ...tagsToMap(event?.tags),
    ...tagsToMap(data?.tags),
  };
  const extra = {
    ...(data?.extra && typeof data.extra === 'object' ? data.extra : {}),
    ...(event?.extra && typeof event.extra === 'object' ? event.extra : {}),
  };
  const contexts = {
    ...(data?.contexts && typeof data.contexts === 'object' ? data.contexts : {}),
    ...(event?.contexts && typeof event.contexts === 'object' ? event.contexts : {}),
  };
  const userObj = data?.user || event?.user || {};
  const breadcrumbs =
    data?.breadcrumbs?.values ||
    (Array.isArray(data?.breadcrumbs) ? data.breadcrumbs : []) ||
    event?.breadcrumbs?.values ||
    [];

  let requestId =
    tags.request_id ||
    extra.request_id ||
    contexts?.observability?.request_id ||
    contexts?.replay?.request_id ||
    '';
  if (!requestId && Array.isArray(breadcrumbs)) {
    for (let i = breadcrumbs.length - 1; i >= 0; i--) {
      const bc = breadcrumbs[i];
      const rid = bc?.data?.request_id || bc?.data?.replay_id;
      if (rid) {
        requestId = String(rid).trim();
        break;
      }
    }
  }
  requestId = REQ_ID_RE.test(String(requestId || '').trim()) ? String(requestId).trim() : '';

  const userReport = cleanText(
    extra.keterangan_user ||
      extra.user_report ||
      extra.description ||
      contexts?.user_report?.keterangan ||
      contexts?.user_report?.message ||
      tags.keterangan_user ||
      '',
    500,
  );

  const operator = cleanText(
    userObj?.username ||
      userObj?.name ||
      userObj?.email ||
      tags.operator ||
      tags.username ||
      extra.operator ||
      '',
    80,
  );

  const moduleName = cleanText(tags.module || extra.module || contexts?.module?.name || '', 80);
  const actionName = cleanText(tags.action || extra.action || contexts?.module?.action || '', 60);
  const moduleAction = [moduleName, actionName].filter(Boolean).join(' :: ');

  const reqObj = data?.request || event?.request || {};
  const endpoint = cleanText(
    [reqObj?.method, reqObj?.url || tags.url || extra.url].filter(Boolean).join(' '),
    200,
  );

  const rawTitle = cleanText(
    issue?.title ||
      data?.title ||
      event?.title ||
      data?.message ||
      event?.message ||
      issue?.calculated_type ||
      'Error terdeteksi oleh Rustrak',
    220,
  );
  const platform = String(opts.platform || issue?.platform || data?.platform || event?.platform || '').toLowerCase();
  const hay = `${tags.report_type || ''} ${tags.error_kind || ''} ${tags.symptom || ''} ${rawTitle} ${userReport}`.toLowerCase();

  let reportType = 'js_error';
  if (userReport || hay.includes('user_report') || hay.includes('lapor kendala') || hay.includes('laporan user')) {
    reportType = 'user_report';
  } else if (hay.includes('ux_symptom') || hay.includes('rage click') || hay.includes('slow ajax') || hay.includes('soft error')) {
    reportType = 'ux_symptom';
  } else if (
    platform === 'php' ||
    Number(opts.projectId) === 2 ||
    hay.includes('.php') ||
    hay.includes('pdoexception') ||
    hay.includes('databasespexception')
  ) {
    reportType = 'php_error';
  }

  const stacktrace = extractStacktraceText(event);
  const rrwebPublicUrl = trimSlash(opts.rrwebPublicUrl || 'https://replay.aurora-ai-rnd.web.id');
  const rustrakPublicUrl = trimSlash(opts.rustrakPublicUrl || 'https://rustrak.aurora-ai-rnd.web.id');
  const projectId = Number(opts.projectId || issue?.project_id || 1);
  const issueId = String(issue?.id || issue?.issue_id || event?.issue_id || '').trim();

  const replayUrl =
    String(extra.replay_url || tags.replay_url || contexts?.replay?.url || '').trim() ||
    (requestId ? `${rrwebPublicUrl}/player?id=${encodeURIComponent(requestId)}` : '');
  const rustrakUrl = issueId ? `${rustrakPublicUrl}/projects/${projectId}/issues/${encodeURIComponent(issueId)}` : rustrakPublicUrl;

  const badgePrefix =
    reportType === 'user_report'
      ? '[Lapor User]'
      : reportType === 'php_error'
        ? '[PHP 500]'
        : reportType === 'ux_symptom'
          ? '[UX Symptom]'
          : '[JS Error]';
  const displayTitle = userReport
    ? `${badgePrefix}${moduleAction ? ` ${moduleAction}:` : ''} ${cleanText(userReport, 160)}`
    : `${badgePrefix}${moduleAction ? ` ${moduleAction}:` : ''} ${rawTitle}`;

  const severity = reportType === 'ux_symptom' ? 'sedang' : 'tinggi';
  const kind = reportType === 'ux_symptom' ? 'bug' : 'error';

  return {
    projectId,
    issueId,
    eventId: String(event?.id || event?.event_id || '').trim() || undefined,
    shortId: String(issue?.short_id || issue?.digest_order || '').trim() || undefined,
    requestId: requestId || undefined,
    reportType,
    severity,
    kind,
    title: displayTitle.slice(0, 260),
    rawTitle,
    moduleAction: moduleAction || undefined,
    endpoint: endpoint || undefined,
    operator: operator || undefined,
    userReport: userReport || undefined,
    replayUrl: replayUrl || undefined,
    rustrakUrl,
    stacktrace: stacktrace || undefined,
    firstSeen: issue?.first_seen || event?.timestamp || undefined,
    lastSeen: issue?.last_seen || event?.timestamp || undefined,
    eventCount: Number(issue?.digested_event_count ?? issue?.event_count ?? issue?.count ?? 1) || 1,
  };
}

// ─── Webhook Payload Extraction ───────────────────────────────────────────────

function findDeepValue(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
      return obj[k];
    }
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') {
      const found = findDeepValue(v, keys, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

export function extractWebhookIssueRefs(body = {}, searchParams = null) {
  const qProject = searchParams?.get?.('project') || searchParams?.get?.('project_id') || '';
  const qAppKey = searchParams?.get?.('appKey') || searchParams?.get?.('app_key') || searchParams?.get?.('floor') || '';
  const rawProject = qProject && qProject !== 'auto' ? qProject : findDeepValue(body, ['project_id', 'projectId']);
  const rawIssue = findDeepValue(body, ['issue_id', 'issueId']) ?? body?.issue?.id ?? body?.event?.issue?.id ?? body?.data?.issue?.id;
  const projectId = Number(rawProject);
  return {
    projectId: Number.isInteger(projectId) && projectId > 0 ? projectId : null,
    issueId: rawIssue !== undefined && rawIssue !== null ? String(rawIssue).trim() : '',
    appKeyHint: String(qAppKey || body?.appKey || body?.app_key || '').trim().toLowerCase(),
  };
}

// ─── Sync & Anomali -> PM Orchestrator ────────────────────────────────────────

function loadSeenIssues(db) {
  if (!db || typeof db.getJson !== 'function') return {};
  try {
    const raw = db.getJson('rustrak_seen_issues', {});
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveSeenIssues(db, map) {
  if (!db || typeof db.setJson !== 'function') return;
  try {
    const entries = Object.entries(map || {});
    const trimmed = entries.length > 400 ? Object.fromEntries(entries.slice(-400)) : map;
    db.setJson('rustrak_seen_issues', trimmed);
  } catch {
    /* non-fatal */
  }
}

async function ingestSingleRustrakIssue(store, cfg, projectId, issue, { db, amoraNotifier, origin = 'rustrak_sync', platformMap = {} } = {}) {
  const issueId = String(issue?.id || issue?.issue_id || '').trim();
  if (!issueId) return { skipped: true, reason: 'missing_issue_id' };

  const seenMap = loadSeenIssues(db);
  const seenKey = `${cfg.appKey}:${projectId}:${issueId}`;
  const currentLastSeen = String(issue?.last_seen || issue?.updated_at || '');
  const prevSeen = seenMap[seenKey];
  const existingTickets = store.get()?.tickets || [];
  const externalId = `RST-${projectId}-${issueId}`;
  const existingByExt = existingTickets.find((t) => t.source === 'rustrak' && t.externalId === externalId);

  if (prevSeen && prevSeen.lastSeen === currentLastSeen && !existingByExt) {
    return { skipped: true, reason: 'already_seen' };
  }
  if (existingByExt && prevSeen && prevSeen.lastSeen === currentLastSeen && existingByExt.observability?.replaySummary) {
    return { skipped: true, reason: 'up_to_date' };
  }

  const latestEvent = await fetchRustrakLatestEvent(cfg, projectId, issueId).catch(() => null);
  const info = extractRustrakEventInfo(issue, latestEvent || {}, {
    projectId,
    platform: platformMap[projectId] || issue?.platform,
    rustrakPublicUrl: cfg.publicUrl,
    rrwebPublicUrl: cfg.rrwebPublicUrl,
  });

  let replayRes = { ok: false, available: false, summary: '' };
  if (info.requestId) {
    replayRes = await summarizeRrwebReplay(info.requestId, cfg);
  }

  const app = findApp(cfg.appKey);
  const anmActor = roleKeyForApp('anomali', app.key);
  const anmName = OWNER_LABEL[anmActor] || 'Anomali';
  const descParts = [
    `Dilaporkan oleh ${anmName} dari Rustrak Project #${projectId} (Issue #${issueId}).`,
    info.operator ? `Operator: ${info.operator}` : '',
    info.moduleAction ? `Modul/Action: ${info.moduleAction}` : '',
    info.endpoint ? `Endpoint: ${info.endpoint}` : '',
    info.userReport ? `Keterangan User: "${info.userReport}"` : '',
    info.requestId ? `Request ID: ${info.requestId}${replayRes.available ? ' (Replay tersedia)' : ' (Replay belum ditemukan)'}` : '',
    info.stacktrace ? `\nRingkasan Error:\n${info.stacktrace.slice(0, 700)}` : '',
  ].filter(Boolean);

  const observability = {
    provider: 'rustrak',
    projectId,
    issueId,
    ...(info.eventId ? { eventId: info.eventId } : {}),
    ...(info.shortId ? { shortId: info.shortId } : {}),
    ...(info.requestId ? { requestId: info.requestId } : {}),
    reportType: info.reportType,
    severity: info.severity,
    ...(info.moduleAction ? { moduleAction: info.moduleAction } : {}),
    ...(info.endpoint ? { endpoint: info.endpoint } : {}),
    ...(info.operator ? { operator: info.operator } : {}),
    ...(info.userReport ? { userReport: info.userReport } : {}),
    ...(info.replayUrl ? { replayUrl: info.replayUrl } : {}),
    replayAvailable: Boolean(replayRes.available),
    ...(replayRes.summary ? { replaySummary: replayRes.summary } : {}),
    ...(info.stacktrace ? { stacktrace: info.stacktrace } : {}),
    rustrakUrl: info.rustrakUrl,
    ...(info.firstSeen ? { firstSeen: info.firstSeen } : {}),
    ...(info.lastSeen ? { lastSeen: info.lastSeen } : {}),
    eventCount: info.eventCount,
    correlatedProjectIds: [projectId],
    triagedBy: anmName,
    triagedAt: new Date().toISOString(),
  };

  const result = store.reportRustrakBug({
    externalId,
    pdam: 'PDAM Tirta Sukapura',
    appKey: app.key,
    kind: info.kind,
    title: info.title,
    description: descParts.join('\n'),
    reporter: `${anmName} (Rustrak)`,
    categories: [
      'Rustrak',
      info.reportType === 'php_error'
        ? 'PHP 500'
        : info.reportType === 'user_report'
          ? 'Lapor User'
          : info.reportType === 'ux_symptom'
            ? 'UX Symptom'
            : 'JS Error',
    ],
    observability,
  });

  seenMap[seenKey] = {
    lastSeen: currentLastSeen,
    eventId: info.eventId || '',
    ticketId: result.ticket?.id || '',
    updatedAt: new Date().toISOString(),
  };
  saveSeenIssues(db, seenMap);

  if (result.action === 'created' && result.ticket) {
    amoraNotifier?.recordNewTasks?.([result.ticket], origin);
  }
  return result;
}

export async function syncRustrakIssuesForFloor(store, floorOrApp, env = process.env, ctx = {}) {
  const cfg = resolveRustrakFloorConfig(floorOrApp, env, ctx);
  if (!cfg.configured) {
    return {
      ok: true,
      configured: false,
      floor: cfg.floor,
      appKey: cfg.appKey,
      imported: 0,
      merged: 0,
      skipped: 0,
      message: `Rustrak Lantai ${cfg.floor} belum dikonfigurasi.`,
    };
  }

  let platformMap = {};
  try {
    const proj = await fetchRustrakProjects(cfg);
    for (const p of proj.items) platformMap[Number(p.id)] = String(p.platform || '').toLowerCase();
  } catch {
    /* lanjut dengan fallback platform */
  }

  let imported = 0;
  let merged = 0;
  let skipped = 0;
  const newTickets = [];
  const errors = [];

  for (const pid of cfg.projectIds) {
    try {
      const issues = await fetchRustrakIssues(cfg, pid, { limit: 15 });
      for (const issue of issues) {
        const res = await ingestSingleRustrakIssue(store, cfg, pid, issue, {
          db: ctx.db,
          amoraNotifier: ctx.amoraNotifier,
          origin: ctx.origin || 'rustrak_sync',
          platformMap,
        });
        if (res.action === 'created') {
          imported += 1;
          if (res.ticket) newTickets.push(res.ticket);
        } else if (res.action === 'merged') {
          merged += 1;
        } else {
          skipped += 1;
        }
      }
    } catch (err) {
      errors.push(`Project #${pid}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    ok: errors.length === 0,
    configured: true,
    floor: cfg.floor,
    appKey: cfg.appKey,
    imported,
    merged,
    skipped,
    newTickets,
    ...(errors.length ? { errors } : {}),
    message:
      errors.length > 0
        ? `Sync Rustrak Lt.${cfg.floor} sebagian gagal: ${errors.join('; ')}`
        : imported > 0
          ? `Anomali melaporkan ${imported} isu baru (+${merged} korelasi) dari Rustrak ke PM.`
          : merged > 0
            ? `Anomali memperbarui ${merged} tiket berkorelasi dari Rustrak.`
            : 'Tidak ada isu Rustrak baru yang belum dilaporkan.',
  };
}

export async function syncAllRustrakIssues(store, env = process.env, ctx = {}) {
  const floors = ctx.floor ? [normalizeFloor(ctx.floor)] : [1, 2];
  const results = [];
  let totalImported = 0;
  let totalMerged = 0;
  const newTickets = [];

  for (const fl of floors) {
    const cfg = resolveRustrakFloorConfig(fl, env, ctx);
    if (!cfg.configured) continue;
    if (ctx.scheduled && !cfg.autoSync) continue;
    const r = await syncRustrakIssuesForFloor(store, fl, env, ctx);
    results.push(r);
    totalImported += r.imported || 0;
    totalMerged += r.merged || 0;
    if (Array.isArray(r.newTickets)) newTickets.push(...r.newTickets);
  }

  return {
    ok: results.every((r) => r.ok),
    imported: totalImported,
    merged: totalMerged,
    newTickets,
    results,
  };
}

export async function ingestRustrakWebhookEvent(store, body = {}, searchParams = null, env = process.env, ctx = {}) {
  const refs = extractWebhookIssueRefs(body, searchParams);
  const candidateFloors = refs.appKeyHint ? [normalizeFloor(refs.appKeyHint)] : [2, 1];

  let targetCfg = null;
  for (const fl of candidateFloors) {
    const cfg = resolveRustrakFloorConfig(fl, env, ctx);
    if (!cfg.configured) continue;
    if (!refs.projectId || cfg.projectIds.includes(refs.projectId)) {
      targetCfg = cfg;
      break;
    }
  }
  if (!targetCfg) {
    targetCfg = resolveRustrakFloorConfig(refs.appKeyHint || 2, env, ctx);
  }

  if (!refs.issueId) {
    return syncRustrakIssuesForFloor(store, targetCfg.floor, env, { ...ctx, origin: 'rustrak_webhook' });
  }

  const projectCandidates = refs.projectId ? [refs.projectId] : targetCfg.projectIds.length ? targetCfg.projectIds : [1, 2];
  for (const pid of projectCandidates) {
    const issue = (await fetchRustrakIssueDetail(targetCfg, pid, refs.issueId)) || {
      id: refs.issueId,
      project_id: pid,
      title: body?.title || body?.issue?.title || body?.event?.title || `Rustrak Issue #${refs.issueId}`,
      last_seen: body?.timestamp || new Date().toISOString(),
    };
    const res = await ingestSingleRustrakIssue(store, targetCfg, pid, issue, {
      db: ctx.db,
      amoraNotifier: ctx.amoraNotifier,
      origin: 'rustrak_webhook',
    });
    if (!res.skipped || res.ticket) {
      return {
        ok: true,
        floor: targetCfg.floor,
        appKey: targetCfg.appKey,
        projectId: pid,
        issueId: refs.issueId,
        action: res.action || 'skipped',
        ticket: res.ticket || null,
      };
    }
  }
  return { ok: true, floor: targetCfg.floor, appKey: targetCfg.appKey, action: 'skipped' };
}
