import { callHttpMcp, parseTabularMcp } from './mcp.mjs';

/** Mapping target Amora `vw_tasks` per PDAM & aplikasi/lantai (`read-only`). */
export const AMORA_TASK_TARGETS = [
  { clientId: 51, productId: 44, appKey: 'inventori', pdam: 'PDAM Tirta Sukapura' },
  { clientId: 51, productId: 21, appKey: 'akuntansi', pdam: 'PDAM Tirta Sukapura' },
];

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

/** Bangun query read-only ke view `vw_tasks` Amora untuk client & product yang dipetakan. */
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

/** Adapter koneksi ke Aplikasi Amora (HTTP MCP Server utama + REST/Webhook kompatibel). */
export function getAmoraStatus(env = process.env) {
  const mcp = getAmoraMcpEnv(env);
  const baseUrl = (env.AMORA_BASE_URL || '').trim().replace(/\/+$/, '');
  const hasToken = Boolean((env.AMORA_API_TOKEN || '').trim());
  const hasCreds = Boolean((env.AMORA_USERNAME || '').trim() && (env.AMORA_PASSWORD || '').trim());
  const restConfigured = Boolean(baseUrl && (hasToken || hasCreds));
  const mode = mcp.configured ? 'mcp' : restConfigured ? 'rest' : 'none';
  return {
    configured: mcp.configured || restConfigured,
    mode,
    mcpConfigured: mcp.configured,
    mcpUrl: mcp.url,
    database: mcp.database,
    tool: mcp.tool || (mcp.configured ? 'list_tasks' : ''),
    view: mcp.configured && (!mcp.tool || mcp.tool.startsWith('query_')) ? 'vw_tasks' : undefined,
    baseUrl,
    hasAuth: Boolean(mcp.token || hasToken || hasCreds),
    webhookEnabled: true,
  };
}

/** Uji koneksi read-only ke Amora MCP Server (atau REST) tanpa mengimpor task. */
export async function testAmoraConnection(env = process.env) {
  const st = getAmoraStatus(env);
  if (!st.configured) {
    return { ok: false, configured: false, mode: 'none', database: st.database, message: 'Belum disetel (.env)' };
  }
  if (st.mode === 'mcp') {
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
          message: `Terhubung (${mcp.database} · vw_tasks: ${aktif} task aktif)`,
        };
      }
      await callHttpMcp(mcp.url, mcp.token, toolName, {});
      return { ok: true, configured: true, mode: 'mcp', database: mcp.database, message: `Terhubung (${toolName})` };
    } catch (e) {
      return {
        ok: false,
        configured: true,
        mode: 'mcp',
        database: mcp.database,
        message: e instanceof Error ? e.message : String(e),
      };
    }
  }
  try {
    const tasksPath = env.AMORA_TASKS_PATH || '/api/tasks';
    const headers = (env.AMORA_API_TOKEN || '').trim()
      ? { Authorization: `Bearer ${(env.AMORA_API_TOKEN || '').trim()}`, Accept: 'application/json' }
      : { Accept: 'application/json' };
    const res = await fetch(`${st.baseUrl}${tasksPath}`, { headers });
    return {
      ok: res.ok,
      configured: true,
      mode: 'rest',
      message: res.ok ? `Terhubung (${st.baseUrl})` : `HTTP ${res.status}`,
    };
  } catch (e) {
    return { ok: false, configured: true, mode: 'rest', message: e instanceof Error ? e.message : String(e) };
  }
}

const VALID_KINDS = new Set(['request', 'bug', 'error']);

function resolveKind(rawKind) {
  const v = String(rawKind || '').trim().toLowerCase();
  if (VALID_KINDS.has(v)) return v;
  if (v === 'normal' || v === 'fitur' || v === 'feature' || v === 'permintaan') return 'request';
  if (v === 'bugs') return 'bug';
  if (v === 'urgent' || v === 'err') return 'error';
  return 'bug';
}

function findTargetMapping(body = {}) {
  const clientId = Number(body.client_id ?? body.clientId ?? 0);
  const productId = Number(body.product_id ?? body.productId ?? 0);
  if (!productId) return undefined;
  return (
    AMORA_TASK_TARGETS.find((t) => t.productId === productId && (!clientId || t.clientId === clientId)) ||
    AMORA_TASK_TARGETS.find((t) => t.productId === productId)
  );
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

/** Parse array / JSON `to_do_list` dari `vw_tasks` menjadi item checklist terurut. */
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

/** Ekstrak daftar lampiran file/gambar dari JSON `comments` dan tag HTML `<img>`/`<a>` di deskripsi Amora. */
export function parseAmoraAttachments(rawComments, rawDescription = '') {
  const out = [];
  const seen = new Set();
  const pushItem = (item) => {
    if (!item || !item.name) return;
    const key = (item.url || item.localPath || item.name).toLowerCase();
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
      if (!Array.isArray(c?.attachments)) continue;
      for (const a of c.attachments) {
        const rawUrl = String(a?.file_url || a?.url || '').trim();
        const url = rawUrl.replace(/^http:\/\/(task-api\.erpsystempdam\.com\/)/i, 'https://$1');
        const name = String(a?.file_name || a?.name || (url ? url.split('/').pop() : '')).trim();
        if (!name && !url) continue;
        pushItem({
          ...(a?.id !== undefined && a?.id !== null ? { id: String(a.id) } : {}),
          name: name || 'lampiran',
          ...(url ? { url } : {}),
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

export function normalizeWebhookPayload(body = {}) {
  const kind = resolveKind(body.kind ?? body.jenis ?? body.type);
  const mapped = findTargetMapping(body);
  const appKey = resolveAppKey(body);
  const source = body.source === 'amora' || body.source === 'amora_mcp' ? 'amora' : 'whatsapp_amora';
  const extRaw = body.externalId ?? body.external_id ?? body.id ?? body.ticket_id ?? body.kode;
  const baseTitle = String(body.title || body.judul || 'Permintaan maintenance dari Amora').trim();
  const descRaw = body.description ?? body.deskripsi ?? body.keluhan ?? '';
  const descText = stripHtmlText(descRaw);
  const fullTitle =
    descText && !baseTitle.toLowerCase().includes(descText.toLowerCase()) && descText.toLowerCase() !== baseTitle.toLowerCase()
      ? `${baseTitle} — ${descText.length > 480 ? `${descText.slice(0, 477)}...` : descText}`
      : baseTitle;
  const pdamName = mapped?.pdam || String(body.pdam || body.pdam_name || body.client || body.klien || 'PDAM Tirta Sukapura');
  const toStrList = (v) =>
    Array.isArray(v)
      ? v.map((x) => String(x || '').trim()).filter(Boolean)
      : typeof v === 'string'
        ? v.split(',').map((x) => x.trim()).filter(Boolean)
        : [];
  const categories = toStrList(body.categories);
  const assignees = toStrList(body.assignees);
  const watchers = toStrList(body.watchers);
  const explicitAttachments = normalizeAttachmentsInput(body.attachments);
  const amoraAttachments = parseAmoraAttachments(body.comments, descRaw);
  const attachments = explicitAttachments.length ? explicitAttachments : amoraAttachments;
  const checklist = parseAmoraTodoList(body.to_do_list ?? body.checklist);
  return {
    externalId: extRaw !== undefined && extRaw !== null && String(extRaw).trim() ? String(extRaw).trim() : undefined,
    source,
    pdam: pdamName,
    appKey,
    kind,
    title: fullTitle,
    ...(descText ? { description: descText } : {}),
    ...(body.startDate ? { startDate: String(body.startDate).trim() } : {}),
    ...(body.deadline ? { deadline: String(body.deadline).trim() } : {}),
    ...(body.epic ? { epic: String(body.epic).trim() } : {}),
    ...(categories.length ? { categories } : {}),
    ...(assignees.length ? { assignees } : {}),
    ...(watchers.length ? { watchers } : {}),
    ...(checklist.length ? { checklist } : {}),
    ...(attachments.length ? { attachments } : {}),
    reporter: String(
      body.reporter ||
        body.pelapor ||
        body.sender ||
        body.created_by_name ||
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

/** Pastikan `vw_tasks` masih memiliki externalId tertentu; mengembalikan daftar ID yang sudah tidak ada (terhapus). */
export async function findDeletedAmoraTaskIds(env = process.env, externalIds = []) {
  const numericIds = [...new Set(externalIds.map((id) => String(id ?? '').trim()).filter((id) => /^\d+$/.test(id)))];
  if (numericIds.length === 0) return [];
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

/** Tarik daftar task aktif dari Amora melalui HTTP MCP Server (read-only) atau REST API klasik. */
export async function syncAmoraTasks(env = process.env, opts = {}) {
  const st = getAmoraStatus(env);
  if (!st.configured) {
    return {
      ok: false,
      configured: false,
      mode: 'none',
      tasks: [],
      reason: 'AMORA_MCP_URL / AMORA_MCP_TOKEN (atau AMORA_BASE_URL) di .env belum diisi.',
    };
  }

  if (st.mode === 'mcp') {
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

  let token = (env.AMORA_API_TOKEN || '').trim();
  if (!token && env.AMORA_USERNAME && env.AMORA_PASSWORD) {
    const loginPath = env.AMORA_LOGIN_PATH || '/api/auth/login';
    const loginRes = await fetch(`${st.baseUrl}${loginPath}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: env.AMORA_USERNAME, password: env.AMORA_PASSWORD }),
    });
    if (!loginRes.ok) {
      throw new Error(`Login Amora gagal (${loginRes.status})`);
    }
    const loginJson = await loginRes.json();
    token = loginJson.token || loginJson.accessToken || loginJson.data?.token || '';
  }

  const tasksPath = env.AMORA_TASKS_PATH || '/api/tasks';
  const res = await fetch(`${st.baseUrl}${tasksPath}`, {
    headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/json' } : { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Gagal mengambil task Amora (${res.status})`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : Array.isArray(json?.tasks) ? json.tasks : [];
  return {
    ok: true,
    configured: true,
    mode: 'rest',
    tasks: list.map(normalizeWebhookPayload),
  };
}
