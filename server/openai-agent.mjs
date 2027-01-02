/**
 * server/openai-agent.mjs — Native Node.js Tool-Calling Coding Agent untuk Kantor AI.
 *
 * Mendukung 2 protokol HTTP secara native (zero dependency eksternal, lintas OS Linux/Windows):
 * 1. OpenAI-Compatible Chat Completions (`/v1/chat/completions`) — CipRouter (Hermes VPS),
 *    DeepSeek, OpenRouter, OpenAI, Ollama, Groq, LiteLLM, Custom URL.
 * 2. Anthropic Messages API (`/v1/messages`) — Claude Sonnet/Opus/Haiku resmi maupun proxy.
 *
 * Menyediakan coding tools aman yang terisolasi dalam `cwd` (worktree tiket):
 * - read_file, edit_file, write_file, list_files, grep_search, run_shell (guard anti-push/destructive).
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PROTECTED_PATH_RE = /(^|[\\/])(\.env(\..*)?|composer\.lock|vendor|node_modules|\.git|\.aurora-master\.key)([\\/]|$)/i;
const DANGEROUS_CMD_RE =
  /\b(git\s+push|git\s+reset\s+--hard|git\s+checkout\s+(main|master|development|production)\b|git\s+branch\s+-D|rm\s+-rf\s+\/|sudo\s+|mkfs\.|dd\s+if=|shutdown\b|reboot\b)/i;
const DEFAULT_MAX_TURNS = 26;
const HTTP_TIMEOUT_MS = 120_000;

export function normalizeProviderBaseUrl(rawUrl = '', apiFormat = 'openai') {
  let u = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!u) return apiFormat === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1';
  u = u.replace(/\/(chat\/completions|responses|messages|models)$/i, '');
  return u;
}

export function buildChatEndpoint(baseUrl, apiFormat = 'openai', apiMode = '') {
  const mode = String(apiMode || '').trim().toLowerCase();
  const effFormat = mode === 'anthropic_messages' ? 'anthropic' : apiFormat;
  const norm = normalizeProviderBaseUrl(baseUrl, effFormat);
  if (effFormat === 'anthropic') {
    return norm.endsWith('/v1') ? `${norm}/messages` : `${norm}/v1/messages`;
  }
  if (mode === 'responses' || mode === 'codex_responses') {
    return /\/v\d+$/i.test(norm) ? `${norm}/responses` : `${norm}/v1/responses`;
  }
  return /\/v\d+$/i.test(norm) ? `${norm}/chat/completions` : `${norm}/v1/chat/completions`;
}

export function buildModelsEndpoint(baseUrl, apiFormat = 'openai') {
  const norm = normalizeProviderBaseUrl(baseUrl, apiFormat);
  if (apiFormat === 'anthropic') {
    return norm.endsWith('/v1') ? `${norm}/models` : `${norm}/v1/models`;
  }
  return /\/v\d+$/i.test(norm) ? `${norm}/models` : `${norm}/v1/models`;
}

export async function fetchProviderModels({ apiFormat = 'openai', baseUrl = '', apiKey = '', timeoutMs = 15_000 } = {}) {
  const url = buildModelsEndpoint(baseUrl, apiFormat);
  const headers = { Accept: 'application/json' };
  if (apiFormat === 'anthropic') {
    if (apiKey) headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    const text = await resp.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!resp.ok) {
      if (apiFormat === 'anthropic' && resp.status === 404) {
        return {
          ok: true,
          models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'],
          message: 'Endpoint tercapai (daftar model default Anthropic)',
        };
      }
      const errDetail = data?.error?.message || data?.message || text.slice(0, 180) || `HTTP ${resp.status}`;
      return { ok: false, models: [], error: `HTTP ${resp.status}: ${errDetail}` };
    }
    const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : Array.isArray(data) ? data : [];
    const models = rawList
      .map((m) => (typeof m === 'string' ? m : m?.id || m?.name || ''))
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, 100);
    return {
      ok: true,
      models,
      message: models.length > 0 ? `Terhubung · ${models.length} model tersedia` : 'Terhubung (endpoint tidak mengembalikan daftar model)',
    };
  } catch (err) {
    return { ok: false, models: [], error: err instanceof Error ? err.message : 'Gagal menghubungi endpoint API' };
  } finally {
    clearTimeout(timer);
  }
}

// ─── Sandboxed Workspace Tools ────────────────────────────────────────────────

function resolveJailedPath(cwd, relPath) {
  const raw = String(relPath || '').trim();
  if (!raw) throw new Error('Parameter path wajib diisi.');
  const base = path.resolve(cwd);
  const full = path.resolve(base, raw);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new Error(`Akses ditolak: path "${raw}" berada di luar workspace proyek.`);
  }
  const rel = path.relative(base, full);
  return { full, rel: rel.replace(/\\/g, '/') };
}

function assertWritablePath(rel) {
  if (PROTECTED_PATH_RE.test(rel)) {
    throw new Error(`Modifikasi ditolak: file "${rel}" termasuk file terlindungi (.env/vendor/node_modules/.git).`);
  }
}

function walkWorkspace(baseDir, currentDir, out, maxFiles = 200) {
  if (out.length >= maxFiles || !fs.existsSync(currentDir)) return;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const ent of entries) {
    if (out.length >= maxFiles) break;
    if (ent.name === '.git' || ent.name === 'node_modules' || ent.name === 'vendor') continue;
    const full = path.join(currentDir, ent.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (ent.isDirectory()) {
      walkWorkspace(baseDir, full, out, maxFiles);
    } else {
      out.push(rel);
    }
  }
}

export async function executeAgentTool(name, args = {}, { cwd, env = process.env, signal } = {}) {
  const base = path.resolve(cwd);
  if (name === 'read_file') {
    const { full, rel } = resolveJailedPath(base, args.path);
    if (/(^|[\\/])(\.env(\..*)?|\.aurora-master\.key)$/i.test(rel)) {
      return { ok: false, error: `File sensitif "${rel}" tidak boleh dibaca.` };
    }
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      return { ok: false, error: `File tidak ditemukan: ${rel}` };
    }
    const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
    const start = Math.max(1, Number(args.start_line) || 1);
    const end = Math.min(lines.length, Number(args.end_line) || start + 249);
    const slice = lines.slice(start - 1, end).map((ln, idx) => `${start + idx}: ${ln}`);
    return {
      ok: true,
      path: rel,
      total_lines: lines.length,
      range: `${start}-${end}`,
      content: slice.join('\n').slice(0, 20_000),
    };
  }

  if (name === 'edit_file') {
    const { full, rel } = resolveJailedPath(base, args.path);
    assertWritablePath(rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      return { ok: false, error: `File tidak ditemukan: ${rel}` };
    }
    const oldStr = String(args.old_string ?? '');
    const newStr = String(args.new_string ?? '');
    if (!oldStr) return { ok: false, error: 'Parameter old_string wajib diisi.' };
    const raw = fs.readFileSync(full, 'utf8');
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const normRaw = raw.replace(/\r\n/g, '\n');
    const normOld = oldStr.replace(/\r\n/g, '\n');
    const normNew = newStr.replace(/\r\n/g, '\n');
    const occurrences = normRaw.split(normOld).length - 1;
    if (occurrences === 0) {
      return { ok: false, error: `old_string tidak ditemukan di ${rel}. Baca ulang file dulu agar teks cocok persis.` };
    }
    if (occurrences > 1) {
      return { ok: false, error: `old_string muncul ${occurrences}x di ${rel}. Sertakan baris konteks lebih panjang agar unik.` };
    }
    const updated = normRaw.replace(normOld, normNew).replace(/\n/g, eol);
    fs.writeFileSync(full, updated, 'utf8');
    return { ok: true, path: rel, message: `Berhasil mengubah ${rel}.` };
  }

  if (name === 'write_file') {
    const { full, rel } = resolveJailedPath(base, args.path);
    assertWritablePath(rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, String(args.content ?? ''), 'utf8');
    return { ok: true, path: rel, bytes: Buffer.byteLength(String(args.content ?? ''), 'utf8') };
  }

  if (name === 'list_files') {
    const target = args.dir ? resolveJailedPath(base, args.dir).full : base;
    const files = [];
    walkWorkspace(base, target, files, 220);
    const pat = String(args.pattern || '').trim().toLowerCase();
    const filtered = pat ? files.filter((f) => f.toLowerCase().includes(pat)) : files;
    return { ok: true, count: filtered.length, files: filtered.slice(0, 120) };
  }

  if (name === 'grep_search') {
    const patRaw = String(args.pattern || '').trim();
    if (!patRaw) return { ok: false, error: 'Parameter pattern wajib diisi.' };
    let re;
    try {
      re = new RegExp(patRaw, 'i');
    } catch {
      re = new RegExp(patRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }
    const target = args.dir ? resolveJailedPath(base, args.dir).full : base;
    const files = [];
    walkWorkspace(base, target, files, 600);
    const matches = [];
    for (const rel of files) {
      if (matches.length >= 40) break;
      if (!/\.(php|volt|phtml|js|ts|tsx|mjs|json|css|md|sql|html)$/i.test(rel)) continue;
      try {
        const lines = fs.readFileSync(path.join(base, rel), 'utf8').split(/\r?\n/);
        for (let i = 0; i < lines.length && matches.length < 40; i++) {
          if (re.test(lines[i])) {
            matches.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 160)}`);
          }
        }
      } catch {
        /* skip binary/unreadable */
      }
    }
    return { ok: true, count: matches.length, matches };
  }

  if (name === 'run_shell') {
    const cmd = String(args.command || '').trim();
    if (!cmd) return { ok: false, error: 'Parameter command wajib diisi.' };
    if (DANGEROUS_CMD_RE.test(cmd)) {
      return { ok: false, error: `Perintah diblokir guardrail keamanan: "${cmd.slice(0, 120)}".` };
    }
    const shellBin = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
    const shellArgs = process.platform === 'win32' ? ['/d', '/s', '/c', cmd] : ['-c', cmd];
    try {
      const { stdout, stderr } = await execFileAsync(shellBin, shellArgs, {
        cwd: base,
        env,
        timeout: 60_000,
        maxBuffer: 4 * 1024 * 1024,
        signal,
        windowsHide: true,
      });
      return {
        ok: true,
        exitCode: 0,
        stdout: String(stdout || '').slice(0, 10_000),
        stderr: String(stderr || '').slice(0, 3_000),
      };
    } catch (err) {
      return {
        ok: false,
        exitCode: typeof err?.code === 'number' ? err.code : 1,
        stdout: String(err?.stdout || '').slice(0, 6_000),
        stderr: String(err?.stderr || err?.message || 'Perintah gagal').slice(0, 4_000),
      };
    }
  }

  return { ok: false, error: `Tool tidak dikenal: ${name}` };
}

const TOOL_SPECS = [
  {
    name: 'read_file',
    description: 'Baca isi file di dalam workspace proyek dengan nomor baris.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path relatif file dari root repo' },
        start_line: { type: 'integer', description: 'Baris awal (1-indexed, default 1)' },
        end_line: { type: 'integer', description: 'Baris akhir (inklusif, default start_line+249)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'edit_file',
    description: 'Ganti potongan teks persis & unik di dalam file workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path relatif file' },
        old_string: { type: 'string', description: 'Teks lama yang cocok persis & unik' },
        new_string: { type: 'string', description: 'Teks pengganti baru' },
      },
      required: ['path', 'old_string', 'new_string'],
    },
  },
  {
    name: 'write_file',
    description: 'Buat atau timpa file baru di dalam workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path relatif file' },
        content: { type: 'string', description: 'Isi lengkap file' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'list_files',
    description: 'Daftar file di folder workspace (skip .git, vendor, node_modules).',
    parameters: {
      type: 'object',
      properties: {
        dir: { type: 'string', description: 'Subdirektori opsional' },
        pattern: { type: 'string', description: 'Filter substring nama file opsional' },
      },
    },
  },
  {
    name: 'grep_search',
    description: 'Cari teks/regex di file kode workspace.',
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Pola pencarian teks/regex' },
        dir: { type: 'string', description: 'Subdirektori opsional' },
      },
      required: ['pattern'],
    },
  },
  {
    name: 'run_shell',
    description: 'Jalankan perintah shell aman di root repo (mis. php -l, node --check, git diff, node -e fetch /api/advance).',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Perintah shell yang dijalankan' },
      },
      required: ['command'],
    },
  },
];

function openAiToolsSchema() {
  return TOOL_SPECS.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

function anthropicToolsSchema() {
  return TOOL_SPECS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));
}

function responsesToolsSchema() {
  return TOOL_SPECS.map((t) => ({
    type: 'function',
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  }));
}

function cleanHeadersInput(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const key = String(k || '').trim().replace(/[\r\n:]/g, '');
    const val = String(v ?? '').trim().replace(/[\r\n]/g, '');
    if (!key || !val || /^(host|content-length|content-type)$/i.test(key)) continue;
    out[key] = val.slice(0, 500);
  }
  return out;
}

function cleanExtraBodyInput(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  try {
    const c = JSON.parse(JSON.stringify(raw));
    if (c && typeof c === 'object' && !Array.isArray(c)) {
      delete c.model;
      delete c.messages;
      delete c.input;
      delete c.tools;
      delete c.stream;
      return c;
    }
  } catch {
    /* abaikan */
  }
  return {};
}

function summarizeToolFeed(name, args = {}) {
  if (name === 'read_file') return ['📖', 'Membaca File', `${args.path || ''}${args.start_line ? ` (baris ${args.start_line})` : ''}`];
  if (name === 'edit_file') return ['✏️', 'Mengedit File', String(args.path || '')];
  if (name === 'write_file') return ['📝', 'Menulis File', String(args.path || '')];
  if (name === 'grep_search') return ['🔍', 'Mencari Kode', `${args.pattern || ''}${args.dir ? ` di ${args.dir}` : ''}`];
  if (name === 'list_files') return ['📂', 'Memeriksa Direktori', String(args.dir || args.pattern || '.').slice(0, 80)];
  if (name === 'run_shell') return ['⚡', 'Menjalankan Perintah', String(args.command || '').slice(0, 110)];
  return ['🛠️', `Tool ${name}`, JSON.stringify(args).slice(0, 100)];
}

async function callModelTurn({
  protocol,
  url,
  apiKey,
  customHeaders = {},
  extraBody = {},
  timeoutMs = HTTP_TIMEOUT_MS,
  model,
  systemPrompt,
  messages,
  signal,
}) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener?.('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {
      ...cleanHeadersInput(customHeaders),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    const extra = cleanExtraBodyInput(extraBody);
    let bodyObj;
    if (protocol === 'anthropic_messages') {
      if (apiKey) headers['x-api-key'] = apiKey;
      if (!headers['anthropic-version']) headers['anthropic-version'] = '2023-06-01';
      bodyObj = {
        ...extra,
        model,
        stream: false,
        max_tokens: Number(extra.max_tokens) || 8192,
        system: systemPrompt,
        tools: anthropicToolsSchema(),
        messages,
      };
    } else if (protocol === 'responses') {
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      bodyObj = {
        ...extra,
        model,
        stream: false,
        instructions: systemPrompt,
        tools: responsesToolsSchema(),
        input: messages,
      };
    } else {
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      bodyObj = {
        ...extra,
        model,
        stream: false,
        temperature: extra.temperature ?? 0.15,
        tools: openAiToolsSchema(),
        tool_choice: 'auto',
        messages: [{ role: 'system', content: systemPrompt }, ...messages],
      };
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyObj),
      signal: controller.signal,
    });
    const rawText = await resp.text();
    const contentType = String(resp.headers.get('content-type') || '');
    let json = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      json = null;
    }
    if (!resp.ok) {
      const msg = json?.error?.message || json?.message || rawText.slice(0, 300) || `HTTP ${resp.status}`;
      const err = new Error(`API ${protocol} HTTP ${resp.status}: ${msg}`);
      err.status = resp.status;
      throw err;
    }
    if (!json && (contentType.includes('text/event-stream') || /^data:/m.test(rawText))) {
      // Fallback bila upstream tetap memaksa SSE meski stream=false
      let textAcc = '';
      let reasoningAcc = '';
      let usageAcc = null;
      const tcMap = new Map();
      for (const line of String(rawText || '').split(/\r?\n/)) {
        const s = line.trim();
        if (!s.startsWith('data:')) continue;
        const chunk = s.slice(5).trim();
        if (!chunk || chunk === '[DONE]') continue;
        try {
          const obj = JSON.parse(chunk);
          const d = obj?.choices?.[0]?.delta || {};
          if (typeof d.content === 'string') textAcc += d.content;
          if (typeof d.reasoning_content === 'string') reasoningAcc += d.reasoning_content;
          if (Array.isArray(d.tool_calls)) {
            for (const tc of d.tool_calls) {
              const idx = Number(tc.index ?? 0);
              const prev = tcMap.get(idx) || { id: tc.id || `call_${idx}`, type: 'function', function: { name: '', arguments: '' } };
              if (tc.id) prev.id = tc.id;
              if (tc.function?.name) prev.function.name += tc.function.name;
              if (tc.function?.arguments) prev.function.arguments += tc.function.arguments;
              tcMap.set(idx, prev);
            }
          }
          if (obj?.usage) usageAcc = obj.usage;
        } catch {
          /* abaikan chunk rusak */
        }
      }
      const assembledCalls = [...tcMap.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v).filter((c) => c.function.name);
      return {
        choices: [{ message: { role: 'assistant', content: textAcc || null, ...(reasoningAcc ? { reasoning_content: reasoningAcc } : {}), ...(assembledCalls.length ? { tool_calls: assembledCalls } : {}) } }],
        usage: usageAcc || undefined,
      };
    }
    if (!json || typeof json !== 'object') {
      throw new Error(`API ${protocol} mengembalikan respons bukan JSON valid: ${rawText.slice(0, 180) || '(kosong)'}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

/**
 * Jalankan loop coding agent lengkap berbasis OpenAI-Compatible (Chat Completions / Responses)
 * atau Anthropic Messages API dengan Custom Headers, extra_body, timeout kustom, & Key Pool auto-rotation (401/429).
 */
export async function runApiCodingAgent({
  apiFormat = 'openai',
  apiMode = '',
  baseUrl = '',
  apiKey = '',
  apiKeys = [],
  headers: customHeaders = {},
  extraBody = {},
  timeoutSec = null,
  model = '',
  prompt = '',
  cwd = process.cwd(),
  env = process.env,
  signal = null,
  maxTurns = DEFAULT_MAX_TURNS,
  onEvent = () => {},
  onLog = () => {},
} = {}) {
  if (!model) throw new Error('Model AI belum ditentukan untuk profil API ini.');
  const cleanMode = String(apiMode || '').trim().toLowerCase();
  const protocol =
    cleanMode === 'anthropic_messages' || (!cleanMode && apiFormat === 'anthropic')
      ? 'anthropic_messages'
      : cleanMode === 'responses' || cleanMode === 'codex_responses'
        ? 'responses'
        : 'chat_completions';
  const url = buildChatEndpoint(baseUrl, protocol === 'anthropic_messages' ? 'anthropic' : 'openai', protocol);
  const timeoutMs =
    Number.isFinite(Number(timeoutSec)) && Number(timeoutSec) >= 5
      ? Math.min(600, Math.round(Number(timeoutSec))) * 1000
      : HTTP_TIMEOUT_MS;
  const keyCandidates = [
    ...new Set([...(Array.isArray(apiKeys) ? apiKeys : []), apiKey].map((k) => String(k || '').trim()).filter(Boolean)),
  ];
  if (keyCandidates.length === 0) keyCandidates.push('');
  let activeKeyIdx = 0;

  const systemPrompt =
    'Kamu adalah software engineer otonom Kantor AI yang bekerja langsung di workspace proyek menggunakan tools yang tersedia (read_file, edit_file, write_file, list_files, grep_search, run_shell). ' +
    'Ikuti seluruh langkah workflow & panggilan POST /api/advance secara presisi via run_shell. ' +
    'DILARANG memodifikasi .env, vendor/, node_modules/, atau melakukan git push/merge ke development/production. ' +
    'Setelah seluruh langkah selesai, berikan ringkasan singkat dalam Bahasa Indonesia.';

  const usageTotal = { inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0 };
  const messages = [{ role: 'user', content: prompt }];

  let finalText = '';
  onLog(`[API Agent] Mulai (${protocol} · ${model} · ${url}${keyCandidates.length > 1 ? ` · Key Pool ${keyCandidates.length} key` : ''})`);

  const callWithKeyRotation = async () => {
    while (true) {
      try {
        return await callModelTurn({
          protocol,
          url,
          apiKey: keyCandidates[activeKeyIdx] || '',
          customHeaders,
          extraBody,
          timeoutMs,
          model,
          systemPrompt,
          messages,
          signal,
        });
      } catch (err) {
        const st = Number(err?.status || 0);
        if ((st === 401 || st === 429) && activeKeyIdx + 1 < keyCandidates.length) {
          activeKeyIdx++;
          onLog(`[API Agent] HTTP ${st} — otomatis rotasi ke Key Pool #${activeKeyIdx + 1}/${keyCandidates.length}`);
          onEvent({
            icon: '🔑',
            title: 'Rotasi Key Pool',
            detail: `Berpindah ke Key #${activeKeyIdx + 1}/${keyCandidates.length} setelah HTTP ${st}`,
            kind: 'info',
          });
          continue;
        }
        throw err;
      }
    }
  };

  for (let turn = 1; turn <= maxTurns; turn++) {
    if (signal?.aborted) {
      throw new Error('Eksekusi dihentikan oleh pengguna.');
    }
    const resp = await callWithKeyRotation();

    if (protocol === 'anthropic_messages') {
      const u = resp?.usage || {};
      usageTotal.inputTokens += Number(u.input_tokens || 0);
      usageTotal.outputTokens += Number(u.output_tokens || 0);
      usageTotal.cachedTokens += Number(u.cache_read_input_tokens || 0);
      usageTotal.totalTokens = usageTotal.inputTokens + usageTotal.outputTokens;

      const blocks = Array.isArray(resp?.content) ? resp.content : [];
      const textParts = blocks.filter((b) => b?.type === 'text' && b.text).map((b) => b.text);
      const toolUses = blocks.filter((b) => b?.type === 'tool_use');
      if (textParts.length) {
        finalText = textParts.join('\n').trim();
        onLog(`[Turn ${turn}] ${finalText.slice(0, 400)}`);
      }
      onEvent({ usage: { ...usageTotal }, model });

      if (toolUses.length === 0) {
        return { ok: true, output: finalText, usage: usageTotal, turns: turn };
      }

      messages.push({ role: 'assistant', content: blocks });
      const toolResults = [];
      for (const tu of toolUses) {
        if (signal?.aborted) throw new Error('Eksekusi dihentikan oleh pengguna.');
        const [icon, title, detail] = summarizeToolFeed(tu.name, tu.input || {});
        onEvent({ icon, title, detail, kind: 'tool', usage: { ...usageTotal } });
        onLog(`[Tool ${tu.name}] ${detail}`);
        const res = await executeAgentTool(tu.name, tu.input || {}, { cwd, env, signal });
        toolResults.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: JSON.stringify(res).slice(0, 18_000),
          is_error: !res.ok,
        });
      }
      messages.push({ role: 'user', content: toolResults });
    } else if (protocol === 'responses') {
      const u = resp?.usage || {};
      usageTotal.inputTokens += Number(u.input_tokens || 0);
      usageTotal.outputTokens += Number(u.output_tokens || 0);
      usageTotal.totalTokens = Number(u.total_tokens || 0) || usageTotal.inputTokens + usageTotal.outputTokens;

      const outs = Array.isArray(resp?.output) ? resp.output : [];
      const fnCalls = outs.filter((o) => o?.type === 'function_call');
      const textChunks = [];
      if (typeof resp?.output_text === 'string' && resp.output_text.trim()) textChunks.push(resp.output_text.trim());
      for (const item of outs) {
        if (item?.type === 'message') {
          for (const c of item?.content || []) {
            if (typeof c?.text === 'string' && c.text.trim()) textChunks.push(c.text.trim());
          }
        }
      }
      if (textChunks.length) {
        finalText = textChunks.join('\n').trim();
        onLog(`[Turn ${turn}] ${finalText.slice(0, 400)}`);
      }
      onEvent({ usage: { ...usageTotal }, model });

      if (fnCalls.length === 0) {
        return { ok: true, output: finalText, usage: usageTotal, turns: turn };
      }

      for (const item of outs) messages.push(item);
      for (const fc of fnCalls) {
        if (signal?.aborted) throw new Error('Eksekusi dihentikan oleh pengguna.');
        let parsedArgs = {};
        try {
          parsedArgs = fc.arguments ? JSON.parse(fc.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        const [icon, title, detail] = summarizeToolFeed(fc.name, parsedArgs);
        onEvent({ icon, title, detail, kind: 'tool', usage: { ...usageTotal } });
        onLog(`[Tool ${fc.name}] ${detail}`);
        const res = await executeAgentTool(fc.name, parsedArgs, { cwd, env, signal });
        messages.push({
          type: 'function_call_output',
          call_id: fc.call_id,
          output: JSON.stringify(res).slice(0, 18_000),
        });
      }
    } else {
      const u = resp?.usage || {};
      usageTotal.inputTokens += Number(u.prompt_tokens || u.input_tokens || 0);
      usageTotal.outputTokens += Number(u.completion_tokens || u.output_tokens || 0);
      usageTotal.cachedTokens += Number(u.prompt_tokens_details?.cached_tokens || 0);
      usageTotal.totalTokens = Number(u.total_tokens || 0) || usageTotal.inputTokens + usageTotal.outputTokens;

      const msg = resp?.choices?.[0]?.message || {};
      const contentStr = typeof msg.content === 'string' ? msg.content.trim() : '';
      const reasoningStr = typeof msg.reasoning_content === 'string' ? msg.reasoning_content.trim() : '';
      const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      if (contentStr) {
        finalText = contentStr;
        onLog(`[Turn ${turn}] ${contentStr.slice(0, 400)}`);
      } else if (reasoningStr) {
        if (toolCalls.length === 0) finalText = reasoningStr;
        onLog(`[Turn ${turn} · reasoning] ${reasoningStr.slice(0, 300)}`);
      }
      onEvent({ usage: { ...usageTotal }, model });

      if (toolCalls.length === 0) {
        return { ok: true, output: finalText, usage: usageTotal, turns: turn };
      }

      messages.push({
        role: 'assistant',
        content: msg.content ?? null,
        ...(typeof msg.reasoning_content === 'string' ? { reasoning_content: msg.reasoning_content } : {}),
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        if (signal?.aborted) throw new Error('Eksekusi dihentikan oleh pengguna.');
        const fnName = tc?.function?.name || '';
        let parsedArgs = {};
        let parseErr = null;
        try {
          parsedArgs = tc?.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch (e) {
          parseErr = e instanceof Error ? e.message : 'JSON tidak valid';
        }
        if (parseErr) {
          onLog(`[Tool ${fnName}] Argumen JSON rusak: ${parseErr}`);
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify({
              ok: false,
              error: `Argumen JSON untuk tool "${fnName}" tidak valid (${parseErr}). Kirim ulang pemanggilan tool dengan JSON lengkap & valid.`,
            }),
          });
          continue;
        }
        const [icon, title, detail] = summarizeToolFeed(fnName, parsedArgs);
        onEvent({ icon, title, detail, kind: 'tool', usage: { ...usageTotal } });
        onLog(`[Tool ${fnName}] ${detail}`);
        const res = await executeAgentTool(fnName, parsedArgs, { cwd, env, signal });
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(res).slice(0, 18_000),
        });
      }
    }
  }

  return {
    ok: true,
    output: finalText || `Selesai mencapai batas ${maxTurns} iterasi tool-calling.`,
    usage: usageTotal,
    turns: maxTurns,
  };
}
