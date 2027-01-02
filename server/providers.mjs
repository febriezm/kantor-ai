/**
 * server/providers.mjs — Backend Pengelola Provider AI (1:1 Parity dengan Plugin `custom-endpoints` Hermes v1.2).
 *
 * Fitur lengkap:
 * - Probe kesehatan & latensi ms (`/models` auto-resolve `/v1` vs root)
 * - Test Chat nyata (JSON & SSE stream) untuk 1 model atau batch Test All Models
 * - Support API Mode: auto, chat_completions, responses, anthropic_messages
 * - Custom Headers & extra_body JSON overrides & timeout kustom
 * - Paste Import (curl / JSON / URL + Bearer key -> auto-ekstrak + probe)
 * - Background Health Monitor berkala (5m / 15m / 30m / 1h / 2h / 6h)
 */
import { normalizeProviderBaseUrl } from './openai-agent.mjs';

export const MONITOR_INTERVALS_MS = {
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  '2h': 2 * 60 * 60_000,
  '6h': 6 * 60 * 60_000,
};

const BLOCKED_LOOPBACK_PORTS = new Set([22, 25, 80, 443, 3001, 3306, 5432, 6379, 8090, 8091, 9000, 27017]);

/** Guard anti-SSRF untuk URL provider (blokir metadata cloud & port layanan internal sensitif). */
export function assertSafeProviderUrl(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  if (!s) return { ok: false, error: 'URL provider wajib diisi.' };
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    return { ok: false, error: 'Format URL provider tidak valid.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Hanya protokol http:// atau https:// yang diizinkan.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === '0.0.0.0' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.startsWith('169.254.') ||
    host.startsWith('::ffff:169.254.') ||
    host.startsWith('fe80:')
  ) {
    return { ok: false, error: `Alamat "${host}" diblokir oleh kebijakan keamanan anti-SSRF.` };
  }
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
    const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
    if (BLOCKED_LOOPBACK_PORTS.has(port)) {
      return { ok: false, error: `Port lokal ${port} termasuk layanan internal dan diblokir untuk probe provider.` };
    }
  }
  return { ok: true, url: parsed };
}

export function resolveApiMode(apiMode = '', baseUrl = '', kind = '') {
  const m = String(apiMode || '').trim().toLowerCase();
  if (m === 'chat_completions' || m === 'responses' || m === 'codex_responses' || m === 'anthropic_messages') {
    return m === 'codex_responses' ? 'responses' : m;
  }
  if (kind === 'anthropic_api' || /api\.anthropic\.com/i.test(String(baseUrl || ''))) {
    return 'anthropic_messages';
  }
  return 'chat_completions';
}

export function sanitizeCustomHeaders(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 20) break;
    const key = String(k || '').trim().replace(/[\r\n:]/g, '');
    const val = String(v ?? '').trim().replace(/[\r\n]/g, '');
    if (!key || !val) continue;
    if (/^(host|content-length)$/i.test(key)) continue;
    out[key] = val.slice(0, 500);
    count++;
  }
  return out;
}

export function sanitizeExtraBody(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  try {
    const cloned = JSON.parse(JSON.stringify(raw));
    if (cloned && typeof cloned === 'object' && !Array.isArray(cloned)) {
      delete cloned.messages;
      delete cloned.tools;
      return cloned;
    }
  } catch {
    /* abaikan */
  }
  return {};
}

function buildAuthHeaders({ apiMode, apiKey, customHeaders }) {
  const headers = { Accept: 'application/json', ...sanitizeCustomHeaders(customHeaders) };
  if (apiMode === 'anthropic_messages') {
    if (apiKey && !headers['x-api-key']) headers['x-api-key'] = apiKey;
    if (!headers['anthropic-version']) headers['anthropic-version'] = '2023-06-01';
  } else if (apiKey && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

async function fetchTimed(url, opts = {}, timeoutMs = 15_000) {
  const t0 = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...opts, signal: controller.signal });
    const text = await resp.text();
    const latencyMs = Math.max(1, Date.now() - t0);
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return {
      ok: resp.ok,
      status: resp.status,
      contentType: resp.headers.get('content-type') || '',
      text,
      data,
      latencyMs,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - t0);
    return {
      ok: false,
      status: 0,
      contentType: '',
      text: '',
      data: null,
      latencyMs,
      networkError: err instanceof Error ? err.message : 'Koneksi gagal',
    };
  } finally {
    clearTimeout(timer);
  }
}

function extractModelIdsFromPayload(data) {
  const rawList = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : [];
  const seen = new Set();
  const models = [];
  const meta = {};
  for (const item of rawList) {
    const id = String(typeof item === 'string' ? item : item?.id || item?.name || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    models.push(id);
    const ctxLen = Number(item?.context_length ?? item?.context_window ?? item?.max_context_length ?? item?.input_token_limit);
    if (Number.isFinite(ctxLen) && ctxLen > 0) {
      meta[id] = { contextLength: Math.round(ctxLen) };
    }
    if (models.length >= 250) break;
  }
  return { models, meta };
}

/**
 * Probe endpoint `/models` (auto-coba `<base>/models` lalu `<base>/v1/models`) + ukur latensi ms.
 */
export async function probeEndpoint({
  baseUrl = '',
  apiMode = '',
  kind = 'openai_compat',
  apiKey = '',
  headers: customHeaders = {},
  timeoutMs = 15_000,
} = {}) {
  const mode = resolveApiMode(apiMode, baseUrl, kind);
  const norm = normalizeProviderBaseUrl(baseUrl, mode === 'anthropic_messages' ? 'anthropic' : 'openai');
  const safe = assertSafeProviderUrl(norm);
  if (!safe.ok) {
    return {
      ok: false,
      status: 'down',
      httpStatus: 0,
      latencyMs: 0,
      baseUrl: norm,
      models: [],
      modelMeta: {},
      modelCount: 0,
      checkedAt: new Date().toISOString(),
      error: safe.error,
      message: `Diblokir: ${safe.error}`,
    };
  }
  const headers = buildAuthHeaders({ apiMode: mode, apiKey, customHeaders });

  const candidates = [];
  if (/\/v\d+$/i.test(norm)) {
    candidates.push({ resolvedBase: norm, modelsUrl: `${norm}/models` });
  } else {
    candidates.push({ resolvedBase: `${norm}/v1`, modelsUrl: `${norm}/v1/models` });
    candidates.push({ resolvedBase: norm, modelsUrl: `${norm}/models` });
  }

  let lastRes = null;
  for (const cand of candidates) {
    const res = await fetchTimed(cand.modelsUrl, { method: 'GET', headers }, timeoutMs);
    lastRes = { ...res, resolvedBase: cand.resolvedBase };
    if (res.ok) {
      const { models, meta } = extractModelIdsFromPayload(res.data);
      return {
        ok: true,
        status: 'up',
        httpStatus: res.status,
        latencyMs: res.latencyMs,
        baseUrl: cand.resolvedBase,
        models,
        modelMeta: meta,
        modelCount: models.length,
        checkedAt: new Date().toISOString(),
        message: `UP · ${res.latencyMs}ms · ${models.length} model`,
      };
    }
    if (res.status === 401 || res.status === 403) break;
  }

  if (mode === 'anthropic_messages' && lastRes?.status === 404) {
    const fallback = ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'];
    return {
      ok: true,
      status: 'up',
      httpStatus: 200,
      latencyMs: lastRes.latencyMs,
      baseUrl: norm,
      models: fallback,
      modelMeta: {},
      modelCount: fallback.length,
      checkedAt: new Date().toISOString(),
      message: `UP · ${lastRes.latencyMs}ms · Anthropic default (${fallback.length} model)`,
    };
  }

  const errMsg =
    lastRes?.networkError ||
    lastRes?.data?.error?.message ||
    lastRes?.data?.message ||
    (lastRes?.status ? `HTTP ${lastRes.status}` : 'Endpoint tidak terjangkau');
  return {
    ok: false,
    status: 'down',
    httpStatus: lastRes?.status || 0,
    latencyMs: lastRes?.latencyMs || 0,
    baseUrl: norm,
    models: [],
    modelMeta: {},
    modelCount: 0,
    checkedAt: new Date().toISOString(),
    error: String(errMsg).slice(0, 220),
    message: `DOWN · ${lastRes?.latencyMs || 0}ms · ${String(errMsg).slice(0, 120)}`,
  };
}

function extractChatReplyAndUsage(mode, rawText, json, contentType = '') {
  // Handle SSE stream fallback (beberapa router memaksa text/event-stream)
  if (!json && (contentType.includes('text/event-stream') || /^data:/m.test(rawText))) {
    let textOut = '';
    let usage = null;
    for (const line of String(rawText || '').split(/\r?\n/)) {
      const s = line.trim();
      if (!s.startsWith('data:')) continue;
      const chunk = s.slice(5).trim();
      if (!chunk || chunk === '[DONE]') continue;
      try {
        const obj = JSON.parse(chunk);
        const delta =
          obj?.choices?.[0]?.delta?.content ??
          obj?.choices?.[0]?.delta?.reasoning_content ??
          obj?.delta?.text ??
          obj?.output_text ??
          '';
        if (typeof delta === 'string') textOut += delta;
        if (obj?.usage) usage = obj.usage;
      } catch {
        /* abaikan chunk rusak */
      }
    }
    return { reply: textOut.trim(), usage };
  }

  if (!json || typeof json !== 'object') {
    return { reply: String(rawText || '').trim().slice(0, 200), usage: null };
  }
  if (mode === 'anthropic_messages') {
    const blocks = Array.isArray(json.content) ? json.content : [];
    const txt = blocks.filter((b) => b?.type === 'text' && b.text).map((b) => b.text).join('\n').trim();
    return { reply: txt, usage: json.usage || null };
  }
  if (mode === 'responses') {
    const direct = typeof json.output_text === 'string' ? json.output_text.trim() : '';
    if (direct) return { reply: direct, usage: json.usage || null };
    const outs = Array.isArray(json.output) ? json.output : [];
    const pieces = [];
    for (const item of outs) {
      for (const c of item?.content || []) {
        if (typeof c?.text === 'string') pieces.push(c.text);
      }
    }
    return { reply: pieces.join('\n').trim(), usage: json.usage || null };
  }
  const msg = json?.choices?.[0]?.message;
  const reply = String(msg?.content || msg?.reasoning_content || json?.choices?.[0]?.text || '').trim();
  return { reply, usage: json.usage || null };
}

/**
 * Uji kirim chat nyata ke model tertentu (dipakai oleh tombol Test Chat & Test All Models).
 */
export async function testEndpointChat({
  baseUrl = '',
  apiMode = '',
  kind = 'openai_compat',
  apiKey = '',
  headers: customHeaders = {},
  extraBody = {},
  model = '',
  maxTokens = 48,
  timeoutMs = 30_000,
} = {}) {
  const cleanModel = String(model || '').trim();
  if (!cleanModel) {
    return { ok: false, model: '', latencyMs: 0, error: 'Model belum dipilih untuk Test Chat.' };
  }
  const mode = resolveApiMode(apiMode, baseUrl, kind);
  const norm = normalizeProviderBaseUrl(baseUrl, mode === 'anthropic_messages' ? 'anthropic' : 'openai');
  const safe = assertSafeProviderUrl(norm);
  if (!safe.ok) {
    return { ok: false, model: cleanModel, httpStatus: 0, latencyMs: 0, error: safe.error, message: `Diblokir: ${safe.error}` };
  }
  const headers = {
    'Content-Type': 'application/json',
    ...buildAuthHeaders({ apiMode: mode, apiKey, customHeaders }),
  };
  const extra = sanitizeExtraBody(extraBody);

  let url;
  let bodyObj;
  if (mode === 'anthropic_messages') {
    url = norm.endsWith('/v1') ? `${norm}/messages` : `${norm}/v1/messages`;
    bodyObj = {
      ...extra,
      model: cleanModel,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: 'Reply with one word: OK' }],
    };
  } else if (mode === 'responses') {
    url = /\/v\d+$/i.test(norm) ? `${norm}/responses` : `${norm}/v1/responses`;
    bodyObj = {
      ...extra,
      model: cleanModel,
      max_output_tokens: maxTokens,
      input: 'Reply with one word: OK',
    };
  } else {
    url = /\/v\d+$/i.test(norm) ? `${norm}/chat/completions` : `${norm}/v1/chat/completions`;
    bodyObj = {
      ...extra,
      model: cleanModel,
      max_tokens: maxTokens,
      temperature: 0,
      messages: [{ role: 'user', content: 'Reply with one word: OK' }],
    };
  }

  const res = await fetchTimed(url, { method: 'POST', headers, body: JSON.stringify(bodyObj) }, timeoutMs);
  if (!res.ok) {
    const errMsg =
      res.networkError ||
      res.data?.error?.message ||
      res.data?.message ||
      res.text.slice(0, 220) ||
      `HTTP ${res.status}`;
    return {
      ok: false,
      model: cleanModel,
      httpStatus: res.status,
      latencyMs: res.latencyMs,
      error: String(errMsg).slice(0, 220),
      message: `Gagal (${res.latencyMs}ms): ${String(errMsg).slice(0, 140)}`,
    };
  }

  const { reply, usage } = extractChatReplyAndUsage(mode, res.text, res.data, res.contentType);
  const totalTokens = Number(usage?.total_tokens || (Number(usage?.input_tokens || usage?.prompt_tokens || 0) + Number(usage?.output_tokens || usage?.completion_tokens || 0))) || 0;
  return {
    ok: true,
    model: cleanModel,
    httpStatus: res.status,
    latencyMs: res.latencyMs,
    reply: reply.slice(0, 160) || '(balasan kosong — HTTP 200)',
    usage: usage || null,
    totalTokens,
    message: `OK · ${res.latencyMs}ms${totalTokens ? ` · ${totalTokens} tok` : ''} · "${(reply || 'OK').slice(0, 48)}"`,
  };
}

// ─── Paste Import (1:1 Hermes /parse-import: curl / JSON / URL + Bearer key) ─

const IMPORT_URL_RE = /https?:\/\/[^\s"'<>)\]}]+/i;
const IMPORT_KEY_RES = [
  /(?:authorization\s*[:=]\s*bearer\s+|bearer\s+)([A-Za-z0-9._\-]{8,})/i,
  /x-api-key\s*[:=]\s*["']?([A-Za-z0-9._\-]{8,})/i,
  /"api[_-]?key"\s*:\s*"([^"]{8,})"/i,
  /--api[_-]?key["'=\s]+([A-Za-z0-9._\-]{8,})/i,
  /\b((?:sk|tip|or|gsk|xai|ak)-[A-Za-z0-9._\-]{8,})/,
];

export async function parsePastedImport(rawText = '', { probe = true } = {}) {
  const text = String(rawText || '').trim();
  if (!text) return { ok: false, message: 'Teks kosong. Tempel potongan curl, JSON, atau URL endpoint.' };

  const urlMatch = text.match(IMPORT_URL_RE);
  if (!urlMatch) return { ok: false, message: 'URL (http/https) tidak ditemukan pada teks yang ditempel.' };

  let baseUrl = urlMatch[0].replace(/[\/.,;]+$/, '');
  const safeUrl = assertSafeProviderUrl(baseUrl);
  if (!safeUrl.ok) return { ok: false, message: safeUrl.error };
  let detectedMode = '';
  for (const [suffix, modeHint] of [
    ['/chat/completions', 'chat_completions'],
    ['/completions', 'chat_completions'],
    ['/responses', 'responses'],
    ['/messages', 'anthropic_messages'],
    ['/models', ''],
    ['/embeddings', ''],
  ]) {
    if (baseUrl.toLowerCase().endsWith(suffix)) {
      baseUrl = baseUrl.slice(0, -suffix.length).replace(/\/+$/, '');
      if (modeHint) detectedMode = modeHint;
      break;
    }
  }

  let apiKey = '';
  for (const re of IMPORT_KEY_RES) {
    const m = text.match(re);
    if (m && m[1]) {
      apiKey = m[1].trim();
      break;
    }
  }

  const modelMatch = text.match(/"model"\s*:\s*"([^"]+)"/i) || text.match(/(?:^|\s)(?:-m|--model)\s+["']?([^\s"']+)["']?/i);
  let model = modelMatch ? modelMatch[1].trim() : '';

  // Ekstrak custom headers non-auth dari -H "Key: Value"
  const headers = {};
  const headerRe = /-H\s+["']([^:"'\r\n]+):\s*([^"'\r\n]+)["']/g;
  let hm;
  while ((hm = headerRe.exec(text)) !== null) {
    const k = hm[1].trim();
    const v = hm[2].trim();
    if (!/^(authorization|x-api-key|content-type|accept|anthropic-version)$/i.test(k)) {
      headers[k] = v;
    }
  }

  let name = 'Custom Endpoint';
  try {
    name = new URL(baseUrl).hostname || name;
  } catch {
    /* abaikan */
  }
  const kind = detectedMode === 'anthropic_messages' || /api\.anthropic\.com/i.test(baseUrl) ? 'anthropic_api' : 'openai_compat';

  let models = [];
  let probeMessage = '';
  let resolvedUrl = baseUrl;
  if (probe) {
    const pr = await probeEndpoint({ baseUrl, apiMode: detectedMode, kind, apiKey, headers, timeoutMs: 12_000 });
    if (pr.ok) {
      resolvedUrl = pr.baseUrl || baseUrl;
      models = pr.models || [];
      probeMessage = pr.message;
    } else {
      probeMessage = `Probe: ${pr.error || 'tidak terjangkau'} (tetap bisa disimpan)`;
    }
  }
  if (!model && models.length > 0) model = models[0];

  return {
    ok: true,
    endpoint: {
      name,
      kind,
      baseUrl: resolvedUrl,
      model,
      apiMode: detectedMode,
      apiKey,
      headers,
    },
    models,
    message: probeMessage || 'Endpoint berhasil diparse.',
  };
}

// ─── Background Health Monitor (5m / 15m / 30m / 1h / 2h / 6h) ────────────────

export function createProviderMonitor(aiStore, { db = null } = {}) {
  let timer = null;
  let running = false;

  const getConfig = () => {
    const stored = db?.getJson?.('provider_monitor_config', null) || {};
    const interval = stored.interval in MONITOR_INTERVALS_MS ? stored.interval : '15m';
    const enabled = Boolean(stored.enabled);
    const endpointIds = Array.isArray(stored.endpointIds) ? stored.endpointIds.map(String) : [];
    const lastRunAt = typeof stored.lastRunAt === 'string' ? stored.lastRunAt : null;
    const lastSummary = typeof stored.lastSummary === 'string' ? stored.lastSummary : '';
    return { enabled, interval, endpointIds, lastRunAt, lastSummary };
  };

  const saveConfig = (patch = {}) => {
    const cur = getConfig();
    const next = {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : cur.enabled,
      interval: patch.interval in MONITOR_INTERVALS_MS ? patch.interval : cur.interval,
      endpointIds: Array.isArray(patch.endpointIds) ? [...new Set(patch.endpointIds.map(String))] : cur.endpointIds,
      lastRunAt: patch.lastRunAt !== undefined ? patch.lastRunAt : cur.lastRunAt,
      lastSummary: patch.lastSummary !== undefined ? patch.lastSummary : cur.lastSummary,
    };
    db?.setJson?.('provider_monitor_config', next);
    reschedule(next);
    return next;
  };

  const runCheck = async (forceAll = false) => {
    if (running) return { ok: true, skipped: true, message: 'Health check sedang berjalan.' };
    running = true;
    try {
      const cfg = getConfig();
      const allAccounts = aiStore?.get?.()?.accounts || [];
      const candidates = allAccounts.filter((a) => {
        if (a.kind !== 'openai_compat' && a.kind !== 'anthropic_api') return false;
        if (!forceAll && cfg.endpointIds.length > 0) return cfg.endpointIds.includes(a.id);
        return true;
      });
      const results = [];
      let upCount = 0;
      for (const acc of candidates) {
        const res = await aiStore.probeProvider(acc.id);
        results.push({ id: acc.id, label: acc.label, ok: Boolean(res?.ok), latencyMs: res?.health?.latencyMs || 0, message: res?.message || res?.error || '' });
        if (res?.ok) upCount++;
      }
      const lastSummary = candidates.length
        ? `${upCount}/${candidates.length} provider UP (${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB)`
        : 'Belum ada provider API untuk dipantau';
      const updatedCfg = saveConfig({ lastRunAt: new Date().toISOString(), lastSummary });
      return { ok: true, upCount, total: candidates.length, results, monitor: updatedCfg, ai: aiStore.get() };
    } finally {
      running = false;
    }
  };

  const reschedule = (cfg = getConfig()) => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (!cfg.enabled) return;
    const ms = MONITOR_INTERVALS_MS[cfg.interval] || MONITOR_INTERVALS_MS['15m'];
    timer = setInterval(() => {
      runCheck(false).catch(() => undefined);
    }, ms);
    timer.unref?.();
  };

  const start = () => reschedule(getConfig());
  const stop = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  return { getConfig, saveConfig, runCheck, start, stop };
}
