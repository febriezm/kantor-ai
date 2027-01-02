import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { findApp, getClockPartsInZone } from '../src/workflow.ts';
import { syncTicketProgressToAmora } from './amora.mjs';
import { prepareTaskAttachmentsContext } from './attachments.mjs';
import { resolveEmailConfig, sendTaskCompletedEmails } from './mailer.mjs';
import { notifyTelegramPmClarify, notifyTelegramTaskDone } from './telegram.mjs';
import {
  commitTicketBranch,
  discoverCandidateModuleFiles,
  getWorktreeMode,
  prepareTicketWorkspace,
  pushBranchToOrigin,
  resolveAppRepoPath,
  resolveTicketWorkDir,
} from './repo-tools.mjs';
import { createSkillsStore } from './skills.mjs';
import { runApiCodingAgent } from './openai-agent.mjs';
import { redactSecrets } from './security.mjs';
import {
  buildCleanCliEnv,
  createOutputDeduper,
  createSafeLogStreamOps,
  isPidAlive,
  killPidTree,
} from './process-tools.mjs';

const execFileAsync = promisify(execFile);

function readNonNegInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

const RATE_LIMIT_RE = /429|rate[\s_-]?limit|quota\s+exceeded|resource_exhausted|too\s+many\s+requests/i;

export function markExecutedChecklistDone(allItems, executedItems) {
  if (!Array.isArray(allItems) || allItems.length === 0) return [];
  const execList = Array.isArray(executedItems) ? executedItems : [];
  const execIds = new Set(execList.map((c) => (c?.id ? String(c.id).trim() : '')).filter(Boolean));
  const execTexts = new Set(execList.map((c) => String(c?.text || '').trim().toLowerCase()).filter(Boolean));
  return allItems.map((item) => {
    if (item.done) return item;
    const itemId = item?.id ? String(item.id).trim() : '';
    const itemTxt = String(item?.text || '').trim().toLowerCase();
    const matched = (itemId && execIds.has(itemId)) || (itemTxt && execTexts.has(itemTxt));
    return matched ? { ...item, done: true } : item;
  });
}

export function buildChecklistCommitMessage(ticket, appKey, focusChecklist = []) {
  const prefix = ticket?.kind === 'request' ? 'feat' : 'fix';
  const scope = String(appKey || ticket?.appKey || 'app').trim() || 'app';
  const tid = String(ticket?.id || '').trim() || 'TASK';
  const cleanLine = (s) =>
    String(s || '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/"/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

  const items = Array.isArray(focusChecklist) ? focusChecklist.filter((c) => cleanLine(c?.text)) : [];
  if (items.length === 1) {
    const item = items[0];
    const itemTxt = cleanLine(item.text).slice(0, 68);
    const refTag = item.id ? `${tid} #${String(item.id).trim()}` : tid;
    return `${prefix}(${scope}): ${itemTxt} (${refTag})`;
  }
  if (items.length > 1) {
    const joined = items.map((c) => cleanLine(c.text)).join('; ').slice(0, 68);
    return `${prefix}(${scope}): ${joined} (${tid} · ${items.length} checklist)`;
  }
  const titleTxt = cleanLine(ticket?.title || 'Update task').slice(0, 68);
  return `${prefix}(${scope}): ${titleTxt} (${tid})`;
}

function isRateLimitError(errMsg) {
  return RATE_LIMIT_RE.test(String(errMsg || '').trim());
}

function classifyCliErrorHint(errMsg) {
  const raw = String(errMsg || '').trim();
  if (RATE_LIMIT_RE.test(raw)) {
    return ' (Kuota/rate limit akun Antigravity tercapai — cek Sisa Kuota atau Ganti Akun di Setting AI.)';
  }
  if (/401|unauthenticated|not\s+signed\s+in|login\s+required|invalid_grant/i.test(raw)) {
    return ' (Sesi akun CLI berakhir — silakan login ulang di Setting AI.)';
  }
  return '';
}

function resolveAgyBin() {
  if (process.env.AGY_BIN?.trim()) return process.env.AGY_BIN.trim();
  const winCandidate = path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe');
  if (winCandidate && fs.existsSync(winCandidate)) return winCandidate;
  return 'agy';
}

const hmNow = () => getClockPartsInZone(new Date(), 'Asia/Jakarta').hms;

function shortPath(p) {
  if (!p || typeof p !== 'string') return '';
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length > 4 ? parts.slice(-4).join('/') : parts.join('/');
}

function summarizeToolCall(toolName, toolArgs = {}, inlineUsage = null) {
  const lower = String(toolName || '').toLowerCase();
  const targetFile = shortPath(toolArgs.Path || toolArgs.path || toolArgs.TargetFile || toolArgs.AbsolutePath || toolArgs.file);
  if (lower.includes('view_file') || lower.includes('read_file')) {
    const range = toolArgs.StartLine && toolArgs.EndLine ? ` (L${toolArgs.StartLine}-${toolArgs.EndLine})` : '';
    return { kind: 'tool', usage: inlineUsage, icon: '📄', title: 'Membaca File', detail: `${targetFile || String(toolName)}${range}` };
  }
  if (lower.includes('replace_file') || lower.includes('edit_file') || lower.includes('write_to_file') || lower.includes('write_file')) {
    return { kind: 'tool', usage: inlineUsage, icon: '✏️', title: 'Mengubah File', detail: targetFile || String(toolName) };
  }
  if (lower.includes('run_command')) {
    const cmd = String(toolArgs.CommandLine || toolArgs.command || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    return { kind: 'cmd', usage: inlineUsage, icon: '💻', title: 'Perintah Terminal', detail: cmd ? `$ ${cmd}` : '$ command' };
  }
  if (lower.includes('grep') || lower.includes('find') || lower.includes('list_dir')) {
    const q = toolArgs.Query || toolArgs.Pattern || shortPath(toolArgs.SearchPath || toolArgs.DirectoryPath) || '';
    return { kind: 'tool', usage: inlineUsage, icon: '🔎', title: 'Menelusuri Repo', detail: String(q).slice(0, 120) || String(toolName) };
  }
  if (lower.includes('mcp')) {
    return { kind: 'tool', usage: inlineUsage, icon: '🗄️', title: 'Query MCP DB', detail: String(toolArgs.tool_name || toolName) };
  }
  return { kind: 'tool', usage: inlineUsage, icon: '🛠️', title: `Tool ${toolName}`, detail: targetFile || 'Sedang diproses' };
}

/** Ubah baris event NDJSON `--output-format stream-json` milik `agy` menjadi daftar event progres chat/terminal. */
export function parseAgyStreamEvents(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed || !trimmed.startsWith('{')) return [];

  let ev;
  try {
    ev = JSON.parse(trimmed);
  } catch {
    return [];
  }

  const eventName = ev.event || ev.type || '';
  const inlineUsage = ev.usage || ev.message?.usage || ev.token_usage || null;
  const out = [];

  if (eventName === 'init' || (eventName === 'system' && ev.subtype === 'init')) {
    const convId = ev.conversation_id || ev.session_id || null;
    out.push({
      kind: 'init',
      conversationId: convId,
      model: ev.model || null,
      icon: '🔗',
      title: 'Sesi AI Terhubung',
      detail: `ID sesi ${(convId || '').slice(0, 8)} aktif${ev.model ? ` · Model ${ev.model}` : ''}.`,
    });
    return out;
  }

  if (eventName === 'result') {
    if (ev.result && typeof ev.result === 'object') {
      const r = ev.result;
      const usage = r.usage || ev.usage || null;
      if (r.status === 'ERROR' || ev.is_error === true) {
        out.push({
          kind: 'result_error',
          conversationId: r.conversation_id || ev.session_id || null,
          error: r.error || r.finished_reason || ev.error || 'Eksekusi gagal',
          usage,
          icon: '⚠',
          title: 'AI Berhenti / Error',
          detail: String(r.error || r.finished_reason || ev.error || 'Terjadi kendala saat menjalankan AI.'),
        });
      } else {
        out.push({
          kind: 'result_ok',
          conversationId: r.conversation_id || ev.session_id || null,
          response: r.response || '',
          usage,
          icon: '✅',
          title: 'AI Selesai Memproses Task',
          detail: `Selesai dalam ${r.num_turns ?? ev.num_turns ?? '-'} giliran (${Math.round(r.duration_seconds ?? (Number(ev.duration_ms || 0) / 1000)) || 0} dtk).`,
        });
      }
      return out;
    }
    // Format Claude Code CLI (`{"type":"result","subtype":"success"|"error_*","is_error":bool,"result":"<string>","usage":{...}}`)
    const isErr = Boolean(ev.is_error || (typeof ev.subtype === 'string' && ev.subtype.startsWith('error')));
    const convId = ev.session_id || ev.conversation_id || null;
    const usage = ev.usage || null;
    const durSec = ev.duration_ms ? Math.round(Number(ev.duration_ms) / 1000) : Math.round(Number(ev.duration_seconds || 0));
    if (isErr) {
      const errTxt = String(ev.error || (typeof ev.result === 'string' ? ev.result : '') || ev.subtype || 'Eksekusi Claude CLI gagal');
      out.push({
        kind: 'result_error',
        conversationId: convId,
        error: errTxt,
        usage,
        icon: '⚠',
        title: 'AI Berhenti / Error',
        detail: errTxt.slice(0, 320),
      });
    } else {
      out.push({
        kind: 'result_ok',
        conversationId: convId,
        response: typeof ev.result === 'string' ? ev.result : '',
        usage,
        icon: '✅',
        title: 'AI Selesai Memproses Task',
        detail: `Selesai dalam ${ev.num_turns ?? '-'} giliran (${durSec} dtk).`,
      });
    }
    return out;
  }

  const topToolName =
    ev.tool_name ||
    ev.toolName ||
    ev.tool_use?.name ||
    ev.tool_call?.name ||
    ev.call?.name ||
    (eventName === 'tool_use' || eventName === 'tool_call' ? ev.name : '');
  const topToolArgs = ev.input || ev.arguments || ev.args || ev.tool_use?.input || ev.tool_call?.arguments || {};
  if (topToolName) {
    out.push(summarizeToolCall(topToolName, topToolArgs, inlineUsage));
    return out;
  }

  if (Array.isArray(ev.message?.content)) {
    for (const block of ev.message.content) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'tool_use' && block.name) {
        out.push(summarizeToolCall(block.name, block.input || block.arguments || {}, inlineUsage));
      } else if (block.type === 'thinking' && block.thinking) {
        const clean = String(block.thinking).replace(/\s+/g, ' ').trim().slice(0, 320);
        if (clean.length > 2) out.push({ kind: 'thinking', usage: inlineUsage, icon: '💭', title: 'AI Berpikir', detail: clean });
      } else if (block.type === 'text' && block.text) {
        const clean = String(block.text).replace(/\s+/g, ' ').trim().slice(0, 420);
        if (clean.length > 2) out.push({ kind: 'message', usage: inlineUsage, icon: '🤖', title: 'AI Menulis', detail: clean });
      }
    }
    if (out.length > 0) return out;
  }

  if (eventName === 'tool_result' || ev.tool_result) {
    const rawOut = typeof ev.tool_result === 'string' ? ev.tool_result : ev.content || ev.output || '';
    const clean = String(rawOut).replace(/\s+/g, ' ').trim().slice(0, 200);
    if (clean.length > 2) {
      out.push({ kind: 'cmd', usage: inlineUsage, icon: '↳', title: 'Output Tool', detail: clean });
      return out;
    }
  }

  const thinkDelta = ev.delta?.thinking || ev.thinking;
  if (typeof thinkDelta === 'string' && thinkDelta.trim().length > 2) {
    out.push({
      kind: 'thinking',
      usage: inlineUsage,
      icon: '💭',
      title: 'AI Menganalisis',
      detail: thinkDelta.replace(/\s+/g, ' ').trim().slice(0, 320),
    });
    return out;
  }

  const textMsg = ev.text || ev.delta?.text || ev.message?.text || (typeof ev.content === 'string' ? ev.content : '');
  if (textMsg && String(textMsg).trim().length > 2) {
    const clean = String(textMsg).replace(/\s+/g, ' ').trim().slice(0, 420);
    out.push({ kind: 'message', usage: inlineUsage, icon: '🤖', title: 'Respon AI', detail: clean });
    return out;
  }

  if (inlineUsage) {
    out.push({ kind: 'usage', usage: inlineUsage, icon: '📊', title: 'Update Token', detail: '' });
  }
  return out;
}

/** Kompatibilitas: kembalikan event utama pertama dari baris stream-json. */
export function parseAgyStreamLine(line) {
  return parseAgyStreamEvents(line)[0] ?? null;
}

const LIGHT_UI_RE =
  /\b(label|judul|caption|teks|text|typo|ejaan|tulisan|placeholder|tooltip|badge|icon|ikon|warna|style|css|margin|padding|spasi|spacing|align|kolom\s+header|header\s+tabel|tombol|button|rename|ganti\s+nama|ubah\s+nama|ubah\s+kata|perbaiki\s+kata|sembunyikan|hide)\b/i;
const HEAVY_TASK_RE =
  /\b(database|db|tabel|table|kolom(?!\s+(?:header|tabel))|migrasi|migration|alter|create\s+table|procedure|stored\s+proc|sp_|trigger|sql|query|join|index|indeks|pdf|excel|word|export|ekspor|cetak|import|impor|rumus|kalkulasi|hitung|posting|unposting|verifikasi|unverif|auth|login|password|bcrypt|rbac|hak\s+akses|upload|api|endpoint|fitur\s+baru|modull?\s+baru|module\s+baru|crud|stok\s+minus|saldo|selisih|mutasi|jurnal|neraca)\b/i;

/** Tentukan profil eksekusi ('fast' untuk task UI/teks ringan, 'full' untuk fitur/bug/DB). */
export function resolveTicketBranchSlug(ticket, app) {
  if (ticket?.devBranch && String(ticket.devBranch).trim()) return String(ticket.devBranch).trim();
  if (ticket?.source === 'rustrak' && ticket?.observability?.issueId) {
    const safeIssue = String(ticket.observability.issueId).toLowerCase().replace(/[^a-z0-9_-]+/g, '').slice(0, 24) || ticket.id.toLowerCase();
    return `fix/rustrak-${safeIssue}-${app.key}`;
  }
  return `${ticket.kind === 'request' ? 'feat' : 'fix'}/${ticket.id.toLowerCase()}-${app.key}`;
}

export function classifyExecutionProfile(ticket, executionSpeed = 'auto') {
  if (executionSpeed === 'fast') return 'fast';
  if (executionSpeed === 'full') return 'full';
  if (ticket?.source === 'rustrak' || ticket?.observability) return 'full';
  if (!ticket || ticket.requiresDbWrite) return 'full';
  if (Array.isArray(ticket.attachments) && ticket.attachments.length > 0) return 'full';
  const text = String(ticket.title || '');
  if (LIGHT_UI_RE.test(text) && !HEAVY_TASK_RE.test(text)) return 'fast';
  return 'full';
}

/** Bangun argumen CLI `claude` (Claude Code headless stream-json). */
export function buildClaudeSpawnConfig({ prompt, app, cwdOverride = '', model = '' }) {
  const baseRepoPath = resolveAppRepoPath(app);
  const cwd = cwdOverride && fs.existsSync(cwdOverride) ? cwdOverride : baseRepoPath && fs.existsSync(baseRepoPath) ? baseRepoPath : process.cwd();
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--dangerously-skip-permissions'];
  if (model && String(model).trim()) args.push('--model', String(model).trim());
  return { cwd, args };
}

/** Bangun argumen & working directory CLI `agy` agar ringan di mode cepat maupun akurat di mode standar. */
export function buildAgySpawnConfig({ prompt, app, cwdOverride = '', profile = 'full', model = '', skillsDir = null }) {
  const baseRepoPath = resolveAppRepoPath(app);
  const cwd =
    cwdOverride && fs.existsSync(cwdOverride)
      ? cwdOverride
      : baseRepoPath && fs.existsSync(baseRepoPath)
        ? baseRepoPath
        : process.cwd();
  const args = [
    '-p',
    prompt,
    '--disable-slash-commands',
    '--mode',
    process.env.AGY_MODE || 'auto',
    '--dangerously-skip-permissions',
    '--output-format',
    'stream-json',
    '--print-timeout',
    process.env.AGY_PRINT_TIMEOUT || '0',
  ];

  // Mode cepat hanya memuat workspace repo target & pakai reasoning effort rendah agar super responsif.
  if (profile === 'fast') {
    args.push('--effort', (process.env.AGY_EFFORT_FAST || 'low').trim());
  } else {
    const effortFull = (process.env.AGY_EFFORT || '').trim();
    if (effortFull) args.push('--effort', effortFull);
    if (skillsDir && fs.existsSync(skillsDir)) {
      args.push('--add-dir', skillsDir);
    }
  }

  if (model && String(model).trim()) {
    args.push('--model', String(model).trim());
  }

  return { cwd, args };
}

export const ROLE_LABELS = {
  pm: 'PM',
  developer: 'Developer',
  tester: 'Tester QA',
  techwriter: 'Technical Writer',
  anomali: 'Anomali',
};

export function resolveStageRole(stage = '') {
  const s = String(stage || '').trim();
  if (s === 'intake_pm' || s === 'mapping_pm') return 'pm';
  if (s === 'dev_work' || s === 'qa_rework') return 'developer';
  if (s === 'qa_test') return 'tester';
  if (s === 'tech_doc' || s === 'pm_approve') return 'techwriter';
  return null;
}

/**
 * Bangun prompt terfokus khusus 1 role untuk mode Estafet Multi-Model (Smart Handoff).
 * Tiap role cukup menyelesaikan tanggung jawabnya lalu memanggil POST /api/advance & berhenti,
 * sehingga worker otomatis menyerahkan tahap berikutnya ke engine/model milik role selanjutnya.
 */
export function buildRoleStagePrompt(role, ticket, baseUrl, rootDir, opts = {}) {
  const app = findApp(ticket.appKey);
  const branchSlug = resolveTicketBranchSlug(ticket, app);
  const targetDir = opts.workDir || resolveAppRepoPath(app);
  const candidates = opts.candidates ?? discoverCandidateModuleFiles(targetDir, ticket.title);
  const branchPrep = opts.branchPrep ?? null;
  const skillsBlock = Array.isArray(opts.skillsBlock) ? opts.skillsBlock : [];
  const advanceUrl = `${baseUrl}/api/advance`;
  const postHint = `Pakai node -e "const h={'Content-Type':'application/json'};const tok=process.env.API_AUTH_TOKEN||process.env.AURORA_INTERNAL_TOKEN||'';if(tok)h.Authorization='Bearer '+tok;fetch('${advanceUrl}',{method:'POST',headers:h,body:JSON.stringify({...})}).then(async r=>{const d=await r.json();console.log(JSON.stringify(d));if(!r.ok)process.exit(1)})"`;
  const rawFocus = Array.isArray(opts.focusChecklist) ? opts.focusChecklist : [];
  const checklistList = Array.isArray(ticket.checklist) ? ticket.checklist : [];
  const pendingChecklist = checklistList.filter((c) => !c.done);
  const focusChecklist = rawFocus.length > 0 ? rawFocus : pendingChecklist;
  const defaultCommitMsgJson = JSON.stringify(buildChecklistCommitMessage(ticket, app.key, focusChecklist));
  const handoffHistory = Array.isArray(opts.handoffHistory) ? opts.handoffHistory : [];

  const handoffBlock = handoffHistory.length > 0
    ? [
        `RINGKASAN ESTAFET DARI ROLE SEBELUMNYA (LANJUTKAN DARI SINI — JANGAN ULANG DARI NOL):`,
        ...handoffHistory.map((h, i) => `- Tahap #${i + 1} ${h.roleLabel || h.role} (${h.engine || '-'}${h.model ? ` · ${h.model}` : ''}): ${h.note || 'Tahap selesai.'}`),
      ]
    : [];

  const candidateBlock = candidates.length > 0
    ? [
        `Kandidat File Target:`,
        ...candidates.map((c) => `- ${c.rel}${c.matchLine ? ` (baris ${c.matchLine.line}: ${c.matchLine.preview})` : ''}`),
      ]
    : [];

  const obs = ticket.observability || null;
  const obsBlock = obs
    ? [
        `LAPORAN BUG OBSERVABILITY (RUSTRAK):`,
        `- Project #${obs.projectId} · Issue #${obs.issueId} · ${obs.reportType}`,
        ...(obs.moduleAction ? [`- Modul: ${obs.moduleAction}`] : []),
        ...(obs.endpoint ? [`- Endpoint: ${obs.endpoint}`] : []),
        ...(obs.userReport ? [`- Keterangan User: "${obs.userReport}"`] : []),
        ...(obs.stacktrace ? [`- Stacktrace:\n${obs.stacktrace}`] : []),
        ...(obs.replaySummary ? [`- Kronologi Layar User (ringkasan <=60 baris):\n${obs.replaySummary}`] : []),
      ]
    : [];

  const qaNotesBlock = Array.isArray(ticket.qaNotes) && ticket.qaNotes.length > 0
    ? [`CATATAN REVISI QA TERBARU: ${ticket.qaNotes[ticket.qaNotes.length - 1]}`]
    : [];

  const commonHeader = [
    `MODE ESTAFET PER-ROLE — Kamu berperan EKSKLUSIF sebagai **${ROLE_LABELS[role] || role}** untuk ${ticket.pdam} (${app.nama}).`,
    `Repo target (cwd): "${targetDir}" | Branch: "${branchSlug}" | Stage saat ini: "${ticket.stage}".`,
    `API Kantor AI: ${advanceUrl} (${postHint})`,
    `Task ${ticket.id} (${ticket.kind.toUpperCase()}): ${ticket.title}`,
    ...(focusChecklist.length > 0 ? [`FOKUS CHECKLIST BELUM SELESAI:\n${focusChecklist.map((c, idx) => `  ${idx + 1}. [ ] ${c.id ? `#${c.id} · ` : ''}${c.text}`).join('\n')}`] : []),
    ...obsBlock,
    ...qaNotesBlock,
    ...handoffBlock,
    ...candidateBlock,
    ...(Array.isArray(opts.attachmentLines) ? opts.attachmentLines : []),
    ``,
  ];

  if (role === 'pm') {
    return [
      ...commonHeader,
      `TUGAS KHUSUS ROLE PM (HANYA TAHAP PM — JANGAN EDIT KODE):`,
      `1. Analisis kelengkapan deskripsi task, kandidat file terkait, dan bila menyentuh DB cek skema Read-Only via MCP ${app.mcpDb}.`,
      `2. Jika deskripsi masih ambigu/kurang jelas: panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","rejectPm":true,"reason":"<pertanyaan singkat Bahasa Indonesia>"} lalu BERHENTI.`,
      `3. Jika sudah jelas: panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"dev_work"}, lalu tulis Execution Brief singkat (target file, aturan bisnis, & kebutuhan SQL bila ada) untuk diteruskan ke role Developer dan BERHENTI.`,
    ].join('\n');
  }

  if (role === 'developer') {
    const branchLine = branchPrep?.prepared
      ? `Branch "${branchSlug}" SUDAH aktif — tidak perlu checkout ulang.`
      : `Pastikan berada pada branch "${branchSlug}".`;
    return [
      ...commonHeader,
      `TUGAS KHUSUS ROLE DEVELOPER (HANYA TAHAP CODING — JANGAN LANJUT KE QA/TECH WRITER):`,
      `1. ${branchLine}`,
      `2. Baca file target & terapkan perbaikan/fitur secara presisi mengikuti Execution Brief PM${ticket.stage === 'qa_rework' ? ' dan perbaiki catatan revisi QA di atas' : ''}. DILARANG mengubah .env/vendor/node_modules, dilarang mutasi DB langsung, & dilarang git push/merge ke development/production.`,
      `3. Jika butuh perubahan DB / module baru, siapkan query SQL MySQL lengkap di ringkasan akhir agar diteruskan ke Technical Writer.`,
      `4. Setelah selesai coding, panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","autoCommit":true,"commitMessage":${defaultCommitMsgJson},"autoQa":true} lalu tulis ringkasan singkat (file diubah, commitHash, hasil qa, & query SQL jika ada) dan BERHENTI — worker akan estafet otomatis ke Tester QA.`,
      ...skillsBlock,
    ].join('\n');
  }

  if (role === 'tester') {
    return [
      ...commonHeader,
      `TUGAS KHUSUS ROLE TESTER QA (HANYA TAHAP VERIFIKASI QA):`,
      `1. Periksa git diff pada branch "${branchSlug}", cek hasil php -l / node --check, validasi keamanan DB Read-Only & kepatuhan standar proyek.`,
      `2. Jika ditemukan error/bug/pelanggaran: panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":true,"reason":"<temuan spesifik>"} lalu BERHENTI (worker otomatis mengembalikan ke Developer).`,
      `3. Jika seluruh pengecekan LULUS: panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":false} lalu tulis ringkasan hasil uji QA dan BERHENTI (worker akan estafet ke Technical Writer).`,
    ].join('\n');
  }

  return [
    ...commonHeader,
    `TUGAS KHUSUS ROLE TECHNICAL WRITER & FINALISASI LAPORAN:`,
    `1. Tinjau git log -1 / git diff --stat pada branch "${branchSlug}" serta ringkasan Developer & QA di atas. Perbarui MODULE.md modul target jika ada.`,
    `2. Panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"done","summary":"Ringkasan: <apa yang diubah> | Branch: ${branchSlug} (commit <commitHash>) | File: <path (ringkasan)> | DB: <tanpa perubahan skema DB ATAU ringkasan DB> | QA: <hasil QA>","dbQuery":"<WAJIB isi SQL MySQL lengkap jika task butuh DB/module baru; kosongkan jika tanpa perubahan DB>"} lalu BERHENTI.`,
  ].join('\n');
}

export function buildExecutionPrompt(ticket, baseUrl, rootDir, opts = {}) {
  const app = findApp(ticket.appKey);
  const profile = opts.profile || classifyExecutionProfile(ticket, opts.executionSpeed || 'auto');
  const branchSlug = resolveTicketBranchSlug(ticket, app);
  const targetDir = opts.workDir || resolveAppRepoPath(app);
  const candidates = opts.candidates ?? discoverCandidateModuleFiles(targetDir, ticket.title);
  const branchPrep = opts.branchPrep ?? null;
  const skillsBlock = Array.isArray(opts.skillsBlock) ? opts.skillsBlock : [];
  const advanceUrl = `${baseUrl}/api/advance`;
  const postHint = `Pakai node -e "const h={'Content-Type':'application/json'};const tok=process.env.API_AUTH_TOKEN||process.env.AURORA_INTERNAL_TOKEN||'';if(tok)h.Authorization='Bearer '+tok;fetch('${advanceUrl}',{method:'POST',headers:h,body:JSON.stringify({...})}).then(async r=>{const d=await r.json();console.log(JSON.stringify(d));if(!r.ok)process.exit(1)})"`;

  const candidateBlock =
    candidates.length > 0
      ? [
          `Kandidat File Target (hasil pre-scan worker — langsung read area baris ini tanpa find/grep luas):`,
          ...candidates.map((c) => `- ${c.rel}${c.matchLine ? ` (cocok baris ${c.matchLine.line}: ${c.matchLine.preview})` : ''}`),
        ]
      : [];

  const workspaceNote = branchPrep?.mode === 'worktree' ? ` (worktree terisolasi di "${targetDir}")` : '';
  const branchStatusLine = branchPrep?.prepared
    ? `Branch kerja "${branchSlug}" SUDAH aktif & disiapkan oleh worker${workspaceNote} — TIDAK perlu menjalankan git checkout lagi.`
    : `Pastikan berbasis branch development lalu checkout branch baru "${branchSlug}".`;

  const allClarifications = Array.isArray(ticket.clarifications) ? ticket.clarifications : [];
  const followUpEntries = allClarifications.filter((c) => c?.kind === 'followup');
  const pmClarifyEntries = allClarifications.filter((c) => c?.kind !== 'followup');
  const hasClarifyHistory = Boolean(
    allClarifications.length > 0 ||
      (ticket.originalTitle && ticket.originalTitle !== ticket.title) ||
      (Array.isArray(ticket.pmNotes) && ticket.pmNotes.length > 0),
  );
  const clarifyBlock = hasClarifyHistory
    ? [
        ...(pmClarifyEntries.length > 0
          ? [
              `LANJUTAN KLARIFIKASI PROMPT SEBELUMNYA (Wajib disambungkan secara utuh):`,
              `- Prompt Awal User: "${ticket.originalTitle || ticket.title}"`,
              ...pmClarifyEntries.flatMap((c, i) => [
                `- Pertanyaan PM #${i + 1}: "${c.question || 'Butuh detail tambahan'}"`,
                `- Lanjutan / Jawaban User #${i + 1}: "${c.answer}"`,
              ]),
            ]
          : followUpEntries.length === 0 && Array.isArray(ticket.pmNotes) && ticket.pmNotes.length > 0
            ? [
                `LANJUTAN KLARIFIKASI PROMPT SEBELUMNYA (Wajib disambungkan secara utuh):`,
                `- Prompt Awal User: "${ticket.originalTitle || ticket.title}"`,
                `- Catatan PM Sebelumnya: "${ticket.pmNotes[ticket.pmNotes.length - 1]}"`,
              ]
            : []),
        ...(followUpEntries.length > 0
          ? [
              `REVISI / PROMPT LANJUTAN USER SETELAH TASK SELESAI (Lanjutkan dari hasil sebelumnya di branch "${branchSlug}"):`,
              `- Prompt Awal User: "${ticket.originalTitle || ticket.title}"`,
              ...(ticket.reportSummary ? [`- Laporan Selesai Sebelumnya: "${ticket.reportSummary}"`] : []),
              ...(ticket.dbQuery
                ? [
                    `- Catatan DB Sebelumnya: Task sudah memiliki SQL sebelumnya; jika revisi ini menambah/mengubah tabel/kolom/menu, sertakan query SQL terbarunya di field "dbQuery". Jika hanya ubah UI/logika tanpa perubahan struktur DB, tulis "DB: tanpa perubahan skema DB".`,
                  ]
                : []),
              ...followUpEntries.map((c, i) => `- Prompt Lanjutan / Revisi User #${i + 1}${c.at ? ` (${c.at} WIB)` : ''}: "${c.answer}"`),
              `- WAJIB: JANGAN ulang dari nol; periksa kode yang sudah di-commit pada branch "${branchSlug}" lalu kerjakan & sempurnakan sesuai prompt lanjutan terbaru di atas.`,
            ]
          : []),
        `- Instruksi Gabungan Sempurna (Acuan Eksekusi): "${ticket.title}"`,
        `- WAJIB: Gunakan seluruh riwayat di atas agar dipahami utuh sebelum memproses tahap berikutnya.`,
      ]
    : [];

  const rawFocus = Array.isArray(opts.focusChecklist) ? opts.focusChecklist : [];
  const checklistList = Array.isArray(ticket.checklist) ? ticket.checklist : [];
  const pendingChecklist = checklistList.filter((c) => !c.done);
  const doneChecklistCount = checklistList.length - pendingChecklist.length;
  const focusChecklist = rawFocus.length > 0 ? rawFocus : pendingChecklist;
  const defaultCommitMsg = buildChecklistCommitMessage(ticket, app.key, focusChecklist);
  const defaultCommitMsgJson = JSON.stringify(defaultCommitMsg);
  const metaDetails = [
    Array.isArray(ticket.categories) && ticket.categories.length ? `- Kategori: ${ticket.categories.join(', ')}` : '',
    ticket.deadline ? `- Deadline: ${ticket.deadline}` : '',
    focusChecklist.length > 0
      ? `- FOKUS CHECKLIST BELUM SELESAI (is_done = 0 — KERJAKAN POIN INI SAJA, ABAIKAN ${doneChecklistCount} ITEM YANG SUDAH SELESAI):\n${focusChecklist.map((c, idx) => `  ${idx + 1}. [ ] ${c.id ? `#${c.id} · ` : ''}${c.text}`).join('\n')}\n  (Catatan laporan Technical Writer: sebutkan ID/judul checklist yang dikerjakan agar PIC bisa mencentang di Amora.)`
      : '',
  ].filter(Boolean);
  const attachmentLines = Array.isArray(opts.attachmentLines) ? opts.attachmentLines : [];
  const obs = ticket.observability || null;
  const observabilityBlock = obs
    ? [
        `LAPORAN BUG OBSERVABILITY (DIBACA AGEN ANOMALI -> DILAPORKAN KE PM):`,
        `- Sumber: Rustrak Project #${obs.projectId} · Issue #${obs.issueId}${obs.correlatedProjectIds && obs.correlatedProjectIds.length > 1 ? ` (Korelasi Project: ${obs.correlatedProjectIds.join(', ')})` : ''}`,
        `- Jenis Kendala: ${obs.reportType} · Tingkat: ${(obs.severity || 'tinggi').toUpperCase()}${obs.eventCount ? ` · Kejadian: ${obs.eventCount}x` : ''}`,
        ...(obs.moduleAction ? [`- Modul / Action: ${obs.moduleAction}`] : []),
        ...(obs.endpoint ? [`- Endpoint / URL: ${obs.endpoint}`] : []),
        ...(obs.operator ? [`- Operator Pelapor: ${obs.operator}`] : []),
        ...(obs.userReport ? [`- Keterangan User (Widget Lapor Kendala): "${obs.userReport}"`] : []),
        ...(obs.requestId ? [`- Korelasi Request ID: ${obs.requestId}`] : []),
        ...(obs.replayUrl ? [`- Link Replay rrweb (untuk verifikasi visual manusia/laporan): ${obs.replayUrl}`] : []),
        ...(obs.rustrakUrl ? [`- Link Issue Rustrak: ${obs.rustrakUrl}`] : []),
        ...(obs.stacktrace ? [`- Stacktrace & Payload Tersensor:\n${obs.stacktrace}`] : []),
        ...(obs.replaySummary ? [`- Kronologi Layar User (ringkasan lokal <=60 baris, TANPA raw JSON rrweb):\n${obs.replaySummary}`] : []),
        `- GUARDRAIL WAJIB BUGFIX OBSERVABILITY:`,
        `  1. DILARANG mengubah .env, composer.json, vendor/, node_modules/, atau file migrasi DB tanpa izin; fokus hanya pada file relevan.`,
        `  2. Pertahankan pola SentryBootstrap::captureException() + HTTP 500 JSON untuk pure error (JANGAN kirim error validasi bisnis / FK-1451 ke Rustrak).`,
        `  3. DILARANG membaca file raw .json.gz replay — gunakan ringkasan teks kronologi di atas saja.`,
        `  4. WAJIB lulus php -l / node --check di branch terisolasi "${branchSlug}" dan BERHENTI untuk review DiffModal PM (JANGAN merge/push langsung ke development/production).`,
      ]
    : [];
  const amoraMetaBlock = [
    ...(metaDetails.length ? [`DETAIL FORM TASK:`, ...metaDetails] : []),
    ...observabilityBlock,
    ...attachmentLines,
  ];

  if (profile === 'fast') {
    return [
      `Kamu adalah tim eksekutor CEPAT Antigravity (PM -> Dev -> QA -> Tech Writer) untuk ${ticket.pdam} (${app.nama}).`,
      `Repo target (cwd): "${targetDir}". Stage saat ini: "${ticket.stage}". ${postHint}`,
      `Task ${ticket.id} (${ticket.kind.toUpperCase()}): ${ticket.title}`,
      ...amoraMetaBlock,
      ...clarifyBlock,
      ...candidateBlock,
      ``,
      `ATURAN EKSEKUSI MODE CEPAT (TASK RINGAN UI/TEKS):`,
      `0. Lanjutkan dari stage="${ticket.stage}" dengan minimal tool call.`,
      `1. PM (bila "intake_pm"/"mapping_pm"):`,
      `   - Gunakan kandidat file di atas untuk memastikan konteks cukup (JANGAN baca full knowledge/*.md; akses MCP ${app.mcpDb} secara Read-Only HANYA bila task menyentuh tabel/skema database).`,
      `   - Jika ambigu: panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","rejectPm":true,"reason":"<pertanyaan singkat>"} lalu berhenti.`,
      `   - Jika jelas: panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"dev_work"}.`,
      `2. Developer (di ${targetDir}):`,
      `   - ${branchStatusLine}`,
      `   - Baca & edit bagian yang diperlukan secara presisi (JANGAN merge dev/prod & DILARANG mengeksekusi mutasi DB langsung).`,
      `   - Jika task memerlukan atau berhubungan dengan perubahan database (tabel baru, tambah/ubah kolom, index, view, trigger, stored procedure, atau insert/update data master/menu): cek skema referensi Read-Only di ${app.mcpDb} bila perlu dan siapkan QUERY SQL MySQL lengkap siap copy-paste untuk operator.`,
      `   - KHUSUS MODULE BARU: Jika task membuat module/halaman baru, selain query tabel baru (` + '`CREATE TABLE`' + ` / ` + '`ALTER TABLE`' + `), WAJIB cek ` + '`system_menu`' + ` (kolom ` + '`parent_menu`' + `, ` + '`jenis`' + `, ` + '`link_menu`' + `, ` + '`urutan`' + `) & ` + '`system_role`' + ` (` + '`id`' + `) via ` + '`SELECT`' + ` MCP Read-Only (atau ` + '`information_schema.COLUMNS`' + `) lalu sertakan juga query ` + '`INSERT INTO system_menu`' + ` dan ` + '`INSERT INTO system_menu_otorisasi`' + ` di field "dbQuery".`,
      `   - Setelah edit selesai, panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","autoCommit":true,"commitMessage":${defaultCommitMsgJson},"autoQa":true}. Worker akan meng-commit ke "${branchSlug}" dan menjalankan php -l + node --check otomatis lalu mengembalikan {commitHash, qa}.`,
      `3. Tester QA:`,
      `   - Periksa respons {qa} dari langkah 2. Jika qa.ok=false: panggil {"ticketId":"${ticket.id}","failQa":true}, perbaiki, lalu kirim ulang step 2.`,
      `   - Jika qa.ok=true: panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":false}.`,
      `4. Technical Writer & PM Approve (1 panggilan):`,
      `   - Panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"done","summary":"Ringkasan: <apa yang diubah> | Branch: ${branchSlug} (commit <commitHash>) | File: <path (ringkasan)> | DB: <tanpa perubahan skema DB ATAU ringkasan singkat perubahan DB & menu> | QA: <pakai qa.qaSummary>","dbQuery":"<WAJIB isi query SQL MySQL lengkap siap copy-paste seperti CREATE TABLE / ALTER TABLE / INSERT INTO system_menu / INSERT INTO system_menu_otorisasi jika task butuh DB atau membuat module baru; kosongkan jika tanpa perubahan DB>"}.`,
      `   - Catatan Wajib DB: Dilarang hanya menulis deskripsi "(perlu migrasi/pembuatan tabel)" tanpa menyertakan SQL executable lengkap (termasuk system_menu & system_menu_otorisasi untuk module baru) pada field "dbQuery".`,
      ...skillsBlock,
    ].join('\n');
  }

  return [
    `Kamu adalah tim eksekutor Antigravity (PM -> Developer -> Tester QA -> Technical Writer -> PM Approve) untuk ${ticket.pdam} (${app.nama}).`,
    `Knowledge: "${path.join(rootDir, app.knowledgeFile)}" (pakai grep bila perlu) | Repo target (cwd): "${targetDir}".`,
    `Detail Task ${ticket.id} (${ticket.kind.toUpperCase()} · stage="${ticket.stage}"): ${ticket.title}`,
    `API Kantor AI: ${advanceUrl} (${postHint})`,
    ...amoraMetaBlock,
    ...clarifyBlock,
    ...candidateBlock,
    ``,
    `ATURAN EKSEKUSI WAJIB (STANDAR LENGKAP):`,
    `0. Lanjutkan dari stage="${ticket.stage}" tanpa mengulang tahap yang sudah lewat.`,
    `1. PM (bila masih "intake_pm"/"mapping_pm"):`,
    `   - Cek modul terkait di kandidat file / app\\Modules\\Defaults\\ & DB read-only via HTTP MCP ${app.mcpDb} bila relevan.`,
    `   - Jika deskripsi belum jelas/ambigu: JANGAN menebak! Panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","rejectPm":true,"reason":"<pertanyaan singkat Bahasa Indonesia>"} lalu BERHENTI.`,
    `   - Jika jelas: panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"dev_work"}.`,
    `2. Developer (di ${targetDir}):`,
    `   - ${branchStatusLine}`,
    `   - Gunakan HTTP MCP ${app.mcpDb} hanya secara Read-Only (pakai SELECT / information_schema.COLUMNS / tool describe_*; hindari SHOW CREATE TABLE jika ditolak read-only). DILARANG eksekusi mutasi DB langsung. Jika task memerlukan/berhubungan dengan database (tabel baru, ALTER/CREATE/INSERT/UPDATE/SP/trigger), WAJIB susun QUERY SQL MySQL lengkap siap copy-paste (kolom & tipe data sesuai model & skema referensi DB) untuk dikirim di field "dbQuery" pada langkah 4.`,
    `   - KHUSUS MODULE BARU: Jika task membuat module baru (controller/menu baru), selain query tabel baru, WAJIB periksa system_menu (parent_menu, jenis, link_menu, urutan) & system_role (id) via SELECT MCP Read-Only lalu sertakan juga query INSERT INTO system_menu dan INSERT INTO system_menu_otorisasi di field "dbQuery".`,
    `   - Terapkan perubahan PHP 8.4/Phalcon 5/Volt/JS sesuai standar proyek & aturan Read-Only DB, lalu kirim ke QA via POST ${advanceUrl} {"ticketId":"${ticket.id}","autoCommit":true,"commitMessage":${defaultCommitMsgJson},"autoQa":true} (JANGAN merge dev/prod).`,
    `3. Tester QA:`,
    `   - Periksa hasil {qa} (php -l, node --check, DB Write Guard) + git diff (kepatuhan standar proyek) & MCP Read-Only bila perlu.`,
    `   - Jika ada error/bug atau qa.ok=false: POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":true}, perbaiki, kirim ulang. Bila lolos: POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":false}.`,
    `4. Technical Writer & PM Approve (1 panggilan):`,
    `   - Perbarui MODULE.md modul target (jika ada) lalu panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"done","summary":"Ringkasan: <ringkasan> | Branch: ${branchSlug} (commit <commitHash>) | File: <path (perubahan)> | DB: <tanpa perubahan skema DB ATAU ringkasan perubahan DB & menu> | QA: <hasil qa.qaSummary, diff, kepatuhan standar proyek, & cek MCP>","dbQuery":"<WAJIB isi query SQL MySQL lengkap siap copy-paste jika task memerlukan/berhubungan dengan database atau membuat module baru (termasuk system_menu & system_menu_otorisasi); kosongkan jika tanpa perubahan DB>"}.`,
    `   - Catatan Wajib DB: Bila task butuh pembuatan/perubahan tabel, kolom, index, SP, data master, atau membuat module baru, JANGAN hanya menulis nama tabel/menu atau "(perlu migrasi)" tanpa menyertakan SQL lengkap pada field "dbQuery" (worker menolak selesai bila SQL kosong atau belum ada INSERT system_menu & system_menu_otorisasi untuk module baru).`,
    ...skillsBlock,
  ].join('\n');
}

/** Baca cabang & perubahan file langsung di repo / worktree target secara ringan. */
async function readTargetRepoSnapshot(repoPath, ticketId = null) {
  const workDir = ticketId ? resolveTicketWorkDir(repoPath, ticketId) : repoPath;
  if (!workDir || !fs.existsSync(workDir)) return null;
  try {
    const [{ stdout: branchOut }, { stdout: statusOut }, { stdout: logOut }] = await Promise.all([
      execFileAsync('git', ['-C', workDir, 'branch', '--show-current'], { timeout: 2500 }),
      execFileAsync('git', ['-C', workDir, 'status', '-s'], { timeout: 2500 }),
      execFileAsync('git', ['-C', workDir, 'log', '-1', '--oneline'], { timeout: 2500 }),
    ]);
    const files = statusOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 8);
    return {
      branch: branchOut.trim() || '-',
      dirtyFiles: files,
      lastCommit: logOut.trim() || '',
      workspaceMode: workDir !== repoPath ? 'worktree' : 'branch',
      workDir,
    };
  } catch {
    return null;
  }
}

/** Pengelola eksekusi otomatis tiket melalui CLI `agy` dengan live step feed, timeout, process-tree kill, & log persisten. */
export function createTicketExecutor(rootDir, aiStore = null, opts = {}) {
  const logsDir = opts.logsDir || path.join(rootDir, 'server', 'logs');
  const activeRunFile = path.join(logsDir, 'active-run.json');
  const spawnFn = opts.spawnFn || spawn;
  const runApiAgentFn = opts.runApiAgentFn || runApiCodingAgent;
  const killFn = opts.killFn || killPidTree;
  const isAliveFn = opts.isPidAliveFn || isPidAlive;
  const findAppFn = opts.findAppFn || findApp;
  const prepareWorkspaceFn =
    opts.prepareWorkspaceFn ||
    (opts.prepareBranchFn
      ? async (repoPath, _ticketId, branchSlug) => ({
          ...(await opts.prepareBranchFn(repoPath, branchSlug)),
          mode: 'branch',
          workDir: repoPath,
        })
      : prepareTicketWorkspace);
  const discoverCandidatesFn = opts.discoverCandidatesFn || discoverCandidateModuleFiles;
  const skillsStore = opts.skillsStore || createSkillsStore(rootDir);
  const idleTimeoutMs = opts.idleTimeoutMs ?? readNonNegInt(process.env.EXECUTOR_IDLE_TIMEOUT_MS, 180_000);
  const hardTimeoutMs = opts.hardTimeoutMs ?? readNonNegInt(process.env.EXECUTOR_HARD_TIMEOUT_MS, 900_000);
  const internalToken = String(opts.internalToken || '').trim();
  const deduper = createOutputDeduper(opts.dedupWindowMs ?? readNonNegInt(process.env.CLI_OUTPUT_DEDUP_WINDOW_MS, 1500));

  let child = null;
  let activeAbortController = null;
  let activeExecMeta = null;
  let usageCommittedForRun = false;
  let activeLogOps = null;
  let activePromptFile = null;
  let idleTimer = null;
  let hardTimer = null;
  let orphanSweepTimer = null;
  let runFinished = true;
  let feedSeq = 1;
  let status = {
    status: 'idle', // 'idle' | 'running' | 'done' | 'error'
    runningTicketId: null,
    lastTicketId: null,
    startedAt: null,
    finishedAt: null,
    pid: null,
    logFile: null,
    currentAction: null,
    lastMessage: null,
    conversationId: null,
    liveUsage: null,
    feed: [],
    repo: null,
  };

  const clearRunTimers = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (hardTimer) {
      clearTimeout(hardTimer);
      hardTimer = null;
    }
  };

  const writeActiveRunMarker = (marker) => {
    try {
      fs.mkdirSync(logsDir, { recursive: true });
      fs.writeFileSync(activeRunFile, JSON.stringify(marker, null, 2), 'utf8');
    } catch {
      /* abaikan gagal tulis penanda non-fatal */
    }
  };

  const clearActiveRunMarker = () => {
    try {
      if (fs.existsSync(activeRunFile)) fs.unlinkSync(activeRunFile);
    } catch {
      /* abaikan */
    }
  };

  const cleanupPromptFile = (promptPath = activePromptFile) => {
    if (!promptPath) return;
    try {
      if (fs.existsSync(promptPath)) fs.unlinkSync(promptPath);
    } catch {
      /* abaikan */
    }
    if (promptPath === activePromptFile) activePromptFile = null;
  };

  const appendRunLog = (line) => {
    if (!activeLogOps || !line) return;
    activeLogOps.safeWrite(`[${hmNow()}] ${redactSecrets(line)}\n`);
  };

  const closeActiveLog = () => {
    if (!activeLogOps) return;
    const ops = activeLogOps;
    activeLogOps = null;
    ops.safeEnd();
  };

  const safeTicketFileId = (ticketId) => String(ticketId || 'TASK').replace(/[^A-Za-z0-9_.-]/g, '') || 'TASK';

  const getExecutionLogs = (ticketId, tailLines = 250) => {
    const safeId = safeTicketFileId(ticketId);
    const logsRoot = path.resolve(logsDir);
    const logPath = path.resolve(logsDir, `${safeId}.log`);
    const relLog = `server/logs/${safeId}.log`;
    if (!logPath.startsWith(`${logsRoot}${path.sep}`)) {
      return { ok: false, ticketId: safeId, exists: false, logFile: relLog, content: '', totalLines: 0, error: 'Path log tidak valid.' };
    }
    if (!fs.existsSync(logPath)) {
      return { ok: true, ticketId: safeId, exists: false, logFile: relLog, content: '', totalLines: 0 };
    }
    try {
      const raw = fs.readFileSync(logPath, 'utf8');
      const allLines = raw.split(/\r?\n/);
      while (allLines.length > 0 && allLines[allLines.length - 1] === '') allLines.pop();
      const limit = Math.max(20, Math.min(2000, Number(tailLines) || 250));
      const slice = allLines.length > limit ? allLines.slice(-limit) : allLines;
      let startedAt = null;
      let conversationId = null;
      let durationSec = null;
      let lastMessage = null;
      let parsedStatus = 'done';
      const parsedFeed = [];
      for (let i = 0; i < allLines.length; i++) {
        const ln = allLines[i];
        const hdr = ln.match(/^=+\s*eksekusi\s+\S+\s+mulai\s+([^\s|]+)/i);
        if (hdr) {
          const ts = Date.parse(hdr[1]);
          if (!Number.isNaN(ts)) startedAt = ts;
          continue;
        }
        const m = ln.match(/^\[(\d{2}:\d{2}(?::\d{2})?)\]\s+([^\s]+)\s+([^:]+):\s*(.*)$/);
        if (!m) continue;
        const [, timeStr, icon, title, detail] = m;
        const safeDetail = redactSecrets(detail || '');
        if (/Sesi AI/i.test(title)) {
          const idM = safeDetail.match(/ID sesi\s+([A-Za-z0-9_-]+)/i);
          if (idM) conversationId = idM[1];
        }
        const doneM = title.match(/^SELESAI\s*\((\d+)\s*dtk\)/i);
        if (doneM) {
          durationSec = Number(doneM[1]);
          parsedStatus = 'done';
          lastMessage = safeDetail;
        } else if (/^GAGAL/i.test(title)) {
          parsedStatus = 'error';
          lastMessage = safeDetail;
        }
        const kind = /^SELESAI|^✅/.test(title) || icon === '✅'
          ? 'success'
          : /^GAGAL|^⚠/.test(title) || icon === '⚠' || icon === '⏱️'
            ? 'warn'
            : icon === '💻' || icon === '🧪'
              ? 'tool'
              : 'info';
        parsedFeed.unshift({
          id: `saved-${safeId}-${i}`,
          time: timeStr.slice(0, 5),
          icon,
          title: title.trim(),
          detail: safeDetail,
          kind,
        });
      }
      const trimmedFeed = parsedFeed.slice(0, 60);
      return {
        ok: true,
        ticketId: safeId,
        exists: true,
        logFile: relLog,
        content: redactSecrets(slice.join('\n')),
        totalLines: allLines.length,
        summary: trimmedFeed.length > 0
          ? {
              ticketId: safeId,
              status: parsedStatus,
              startedAt,
              finishedAt: startedAt && durationSec ? startedAt + durationSec * 1000 : null,
              durationSec,
              conversationId,
              lastMessage,
              feed: trimmedFeed,
            }
          : null,
      };
    } catch (err) {
      return {
        ok: false,
        ticketId: safeId,
        exists: false,
        logFile: relLog,
        content: '',
        totalLines: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  };

  const pushFeed = (icon, title, detail, kind = 'info') => {
    const safeDetail = detail ? redactSecrets(detail) : '';
    const item = { id: `feed-${feedSeq++}`, time: hmNow(), icon, title, detail: safeDetail, kind };
    appendRunLog(`${icon} ${title}${safeDetail ? `: ${safeDetail}` : ''}`);
    // Hindari duplikasi persis berurutan
    const top = status.feed[0];
    if (top && top.title === item.title && top.detail === item.detail) return;
    status = {
      ...status,
      currentAction: `${icon} ${title}${detail ? ` — ${detail}` : ''}`,
      feed: [item, ...status.feed].slice(0, 60),
    };
  };

  const recoverOrphans = () => {
    // 1) Jika proses in-memory mati diam-diam saat masih berstatus running (> 2 dtk setelah spawn)
    if (
      status.status === 'running' &&
      !runFinished &&
      status.pid &&
      status.startedAt &&
      Date.now() - status.startedAt > 2000 &&
      !isAliveFn(status.pid) &&
      (!child || child.exitCode !== null || child.killed)
    ) {
      runFinished = true;
      clearRunTimers();
      const orphanId = status.runningTicketId;
      if (!usageCommittedForRun && activeExecMeta && status.liveUsage) {
        usageCommittedForRun = true;
        aiStore?.recordUsage({
          ticketId: activeExecMeta.ticketId,
          title: activeExecMeta.title,
          model: activeExecMeta.model || 'Default CLI',
          usage: status.liveUsage,
        });
      }
      pushFeed('⚠', `Pemulihan Proses Terputus (${orphanId || 'Task'})`, 'Proses CLI berhenti di luar siklus normal.', 'warn');
      closeActiveLog();
      cleanupPromptFile();
      clearActiveRunMarker();
      child = null;
      activeExecMeta = null;
      status = {
        ...status,
        status: 'error',
        runningTicketId: null,
        pid: null,
        finishedAt: Date.now(),
        liveUsage: null,
        lastMessage: `Eksekusi ${orphanId || ''} terhenti tak terduga dan telah dipulihkan otomatis.`,
      };
      return true;
    }

    // 2) Saat restart worker: bersihkan active-run.json bila proses lama sudah mati
    if (!child && fs.existsSync(activeRunFile)) {
      try {
        const marker = JSON.parse(fs.readFileSync(activeRunFile, 'utf8'));
        if (marker?.pid && isAliveFn(marker.pid)) {
          return false;
        }
        if (marker?.ticketId) {
          const logPath = path.join(logsDir, `${safeTicketFileId(marker.ticketId)}.log`);
          fs.mkdirSync(path.dirname(logPath), { recursive: true });
          fs.appendFileSync(
            logPath,
            `[${hmNow()}] [Aurora Executor] ORPHAN RECOVERY: sesi ${marker.ticketId} (PID ${marker.pid || '-'}) terputus sebelum selesai.\n`,
            'utf8',
          );
        }
      } catch {
        /* abaikan marker corrupt */
      }
      clearActiveRunMarker();
      return true;
    }
    return false;
  };

  const startOrphanSweep = (intervalMs = 30_000) => {
    recoverOrphans();
    if (orphanSweepTimer) clearInterval(orphanSweepTimer);
    orphanSweepTimer = setInterval(() => {
      try {
        recoverOrphans();
      } catch {
        /* abaikan error sweep */
      }
    }, Math.max(5_000, intervalMs));
    orphanSweepTimer.unref?.();
    return orphanSweepTimer;
  };

  const getStatus = () => ({ ...status });

  const refreshRepo = async (appKey = 'inventori', ticketId = null) => {
    const app = findAppFn(appKey);
    const resolvedRepo = resolveAppRepoPath(app);
    const snap = await readTargetRepoSnapshot(resolvedRepo, ticketId || status.runningTicketId || status.lastTicketId);
    if (snap) status = { ...status, repo: snap };
    return getStatus();
  };

  const notifyDeskPreparation = (ticket, actorLabel = 'Actor') => {
    if (!ticket) return;
    pushFeed('🚶', `${actorLabel} Menuju Meja (${ticket.id})`, 'Menghampiri meja & diam sejenak sebelum mulai mengerjakan tugas.', 'info');
  };

  const notifyQaResult = (ticket, qa, commitHash = null) => {
    if (!ticket || !qa) return;
    const prefix = commitHash ? `Commit ${commitHash} · ` : '';
    pushFeed(
      qa.ok ? '🧪' : '⚠',
      qa.ok ? `Auto-QA Lulus (${ticket.id})` : `Auto-QA Temukan Error (${ticket.id})`,
      `${prefix}${qa.qaSummary}`,
      qa.ok ? 'success' : 'warn',
    );
  };

  const notifyStageProgress = (ticket, actionKind = 'advance') => {
    if (!ticket) return;
    if (actionKind === 'clarify') {
      const latestAns = ticket.clarifications?.[ticket.clarifications.length - 1]?.answer;
      pushFeed(
        '🔁',
        `Klarifikasi Lanjutan ${ticket.id}`,
        latestAns ? `Lanjutan user ("${latestAns}") digabung ke prompt: "${ticket.title}"` : `User melengkapi prompt: "${ticket.title}"`,
        'info',
      );
      return;
    }
    const stageMap = {
      intake_pm: ['👔', `PM Analisis ${ticket.id}`, 'Memeriksa kelengkapan & pemahaman deskripsi task.'],
      pm_clarify: ['⚠', `PM Mengembalikan ${ticket.id}`, ticket.pmNotes?.[ticket.pmNotes.length - 1] || 'Butuh klarifikasi dari user.'],
      mapping_pm: ['🗺️', `PM Mapping ${ticket.id}`, `Memetakan ke ${findApp(ticket.appKey).nama} & menyiapkan penugasan Developer.`],
      dev_work: ['💻', `Developer Mengerjakan ${ticket.id}`, `Membuka branch ${ticket.devBranch || 'baru'} & mengimplementasikan kode.`],
      qa_test: ['🧪', `Tester QA Menguji ${ticket.id}`, `Memeriksa git diff, php -l, & validasi DB read-only.`],
      qa_rework: ['↩️', `Revisi QA #${ticket.reworkCount} (${ticket.id})`, `Tester mengembalikan temuan ke Developer untuk diperbaiki.`],
      tech_doc: ['📝', `Technical Writer (${ticket.id})`, 'Menyusun dokumentasi & laporan penyelesaian untuk PM.'],
      pm_approve: ['📋', `PM Review Laporan ${ticket.id}`, 'Menyetujui hasil Technical Writer sebelum selesai.'],
      done: ['✅', `Task ${ticket.id} Selesai`, `Branch ${ticket.devBranch || '-'} selesai dikerjakan & terdokumentasi.`],
    };
    const [icon, title, detail] = stageMap[ticket.stage] || ['📌', `Update ${ticket.id}`, `Tahap: ${ticket.stage}`];
    pushFeed(icon, title, detail, ticket.stage === 'done' ? 'success' : ticket.stage === 'pm_clarify' || ticket.stage === 'qa_rework' ? 'warn' : 'info');
    if (status.status === 'running' && status.runningTicketId === ticket.id) {
      status = { ...status, lastMessage: `${icon} ${title}: ${detail}` };
    }
  };

  const clearTicketArtifacts = (ticketId) => {
    const safeId = safeTicketFileId(ticketId);
    const logsRoot = path.resolve(logsDir);
    let deletedCount = 0;
    for (const fileName of [`${safeId}.log`, `${safeId}.prompt.txt`]) {
      const target = path.resolve(logsRoot, fileName);
      if (!target.startsWith(`${logsRoot}${path.sep}`) || !fs.existsSync(target)) continue;
      try {
        fs.rmSync(target, { force: true });
        deletedCount++;
      } catch {
        /* abaikan */
      }
    }
    return { deletedCount };
  };

  const clearAllLogs = () => {
    const logsRoot = path.resolve(logsDir);
    if (!fs.existsSync(logsRoot)) return { deletedCount: 0 };
    let deletedCount = 0;
    for (const entry of fs.readdirSync(logsRoot, { withFileTypes: true })) {
      const target = path.resolve(logsRoot, entry.name);
      if (!target.startsWith(`${logsRoot}${path.sep}`)) continue;
      try {
        fs.rmSync(target, { recursive: entry.isDirectory(), force: true });
        deletedCount++;
      } catch {
        /* abaikan */
      }
    }
    return { deletedCount };
  };

  const resetExecution = (optsReset = {}) => {
    runFinished = true;
    clearRunTimers();
    const pid = child?.pid || status.pid;
    if (pid) {
      killFn(pid);
    } else if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        /* abaikan */
      }
    }
    child = null;
    activeExecMeta = null;
    usageCommittedForRun = false;
    closeActiveLog();
    cleanupPromptFile();
    clearActiveRunMarker();
    if (status.lastTicketId) deduper.clear(status.lastTicketId);
    if (optsReset?.clearLogs) clearAllLogs();
    status = {
      status: 'idle',
      runningTicketId: null,
      lastTicketId: null,
      startedAt: null,
      finishedAt: null,
      pid: null,
      logFile: null,
      currentAction: null,
      lastMessage: null,
      conversationId: null,
      liveUsage: null,
      feed: [],
      repo: null,
    };
    return getStatus();
  };

  const stopExecution = () => {
    runFinished = true;
    clearRunTimers();
    if (!usageCommittedForRun && activeExecMeta && status.liveUsage) {
      aiStore?.recordUsage({
        ticketId: activeExecMeta.ticketId,
        title: activeExecMeta.title,
        model: activeExecMeta.model || 'Default CLI',
        usage: status.liveUsage,
      });
      usageCommittedForRun = true;
    }
    const pid = child?.pid || status.pid;
    if (pid) {
      killFn(pid);
    } else if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        /* abaikan */
      }
    }
    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {
        /* abaikan */
      }
      activeAbortController = null;
    }
    child = null;
    const prevId = status.runningTicketId;
    if (prevId) {
      pushFeed('🛑', `Eksekusi ${prevId} Dihentikan`, 'Proses & sub-proses dihentikan manual oleh user.', 'warn');
      deduper.clear(prevId);
    }
    activeExecMeta = null;
    closeActiveLog();
    cleanupPromptFile();
    clearActiveRunMarker();
    status = {
      ...status,
      status: 'idle',
      runningTicketId: null,
      pid: null,
      finishedAt: Date.now(),
      liveUsage: null,
      currentAction: prevId ? `Eksekusi ${prevId} dihentikan` : null,
      lastMessage: prevId ? `Eksekusi ${prevId} dihentikan manual.` : status.lastMessage,
    };
    return getStatus();
  };

  const startExecution = async (ticket, baseUrl, store, execOpts = {}) => {
    if (!ticket) {
      return { ok: false, error: 'Tiket tidak ditemukan.', execution: getStatus() };
    }
    if (ticket.stage === 'done') {
      return { ok: false, error: `Task ${ticket.id} sudah selesai.`, execution: getStatus() };
    }
    if (status.status === 'running' && status.runningTicketId) {
      return {
        ok: false,
        error: `Sedang mengeksekusi ${status.runningTicketId}. Tunggu selesai atau hentikan dulu.`,
        execution: getStatus(),
      };
    }

    const app = findAppFn(ticket.appKey);
    const resolvedRepoPath = resolveAppRepoPath(app);
    if (!resolvedRepoPath || !fs.existsSync(resolvedRepoPath)) {
      return {
        ok: false,
        error: `Folder codebase ${app.nama} belum tersedia di "${resolvedRepoPath}". Siapkan/clone repositori terlebih dahulu sebelum eksekusi AI.`,
        execution: getStatus(),
      };
    }
    const focusChecklist = Array.isArray(execOpts.focusChecklist)
      ? execOpts.focusChecklist
          .map((c) => ({
            ...(c?.id ? { id: String(c.id).trim() } : {}),
            text: String(c?.text || '').trim(),
            done: Boolean(c?.done),
          }))
          .filter((c) => c.text && !c.done)
      : [];
    const pendingChecklist = Array.isArray(ticket.checklist) ? ticket.checklist.filter((c) => !c.done) : [];
    const effectiveFocus = focusChecklist.length ? focusChecklist : pendingChecklist;
    const candidateSearchText = effectiveFocus.length
      ? `${ticket.title} ${effectiveFocus.map((c) => c.text).join(' ')}`
      : ticket.title;
    const runCommitMessage = buildChecklistCommitMessage(ticket, app.key, effectiveFocus);
    const hasFocusedChecklist = effectiveFocus.length > 0;

    const agyBin = resolveAgyBin();
    const aiCfg = aiStore?.get() || {};
    const execProfile = classifyExecutionProfile(
      { ...ticket, title: candidateSearchText },
      aiCfg.executionSpeed || 'auto',
    );
    const branchSlug = resolveTicketBranchSlug(ticket, app);
    const workMode = getWorktreeMode();
    const branchPrep = await prepareWorkspaceFn(resolvedRepoPath, ticket.id, branchSlug, workMode);
    const workDir = branchPrep?.workDir && fs.existsSync(branchPrep.workDir) ? branchPrep.workDir : resolvedRepoPath;
    const candidates = await Promise.resolve(discoverCandidatesFn(workDir, candidateSearchText));
    const attCtx = await prepareTaskAttachmentsContext(ticket.attachments, rootDir, ticket.id, {
      db: opts.db,
      appKey: app.key,
    }).catch(() => ({
      items: [],
      promptLines: [],
    }));
    const skillsBlock = skillsStore.buildSkillsPromptBlock(app.key, { profile: execProfile });
    const promptBaseOpts = {
      profile: execProfile,
      workDir,
      candidates,
      branchPrep,
      skillsBlock,
      focusChecklist,
      attachmentLines: attCtx.promptLines,
    };
    const rolePipelineActive = Boolean(aiStore?.hasDistinctRoleOverrides?.(app.floor));
    const firstRole = rolePipelineActive ? (resolveStageRole(ticket.stage) || 'pm') : null;
    const handoffHistory = [];
    let stageHops = 0;
    const MAX_STAGE_HOPS = 8;

    const prompt = rolePipelineActive
      ? buildRoleStagePrompt(firstRole, ticket, baseUrl, rootDir, { ...promptBaseOpts, handoffHistory })
      : buildExecutionPrompt(ticket, baseUrl, rootDir, promptBaseOpts);
    const requestedModel = (aiStore?.resolveModelForProfile?.(execProfile) || aiCfg.model || process.env.AGY_MODEL || '').trim();
    const initialSel = aiStore?.selectExecutionCandidate?.({
      requestedModel,
      profile: execProfile,
      failedAttempts: [],
      floor: app.floor,
      role: firstRole,
    });
    if (initialSel && !initialSel.ok) {
      if (initialSel.needsOAuthSwitchAccount) {
        return {
          ok: false,
          error: `Kuota/grup aktif terkendala (${initialSel.reason}). Akun cadangan "${initialSel.needsOAuthSwitchAccount.label}" tersedia — silakan klik Swap & Login di Setting AI.`,
          needsOAuthSwitchAccount: initialSel.needsOAuthSwitchAccount,
          execution: getStatus(),
        };
      }
      return {
        ok: false,
        error: `Engine AI belum siap untuk tahap ini (${initialSel.reason || 'belum login / provider belum dikonfigurasi'}). Login Antigravity atau pilih provider aktif di Setting → Providers.`,
        execution: getStatus(),
      };
    }

    const firstTarget = initialSel?.ok
      ? initialSel.target
      : {
          kind: 'antigravity_oauth',
          accountId: aiCfg.activeAccountId || 'oauth',
          accountLabel: aiCfg.account?.email || 'Akun Antigravity',
          model: requestedModel,
          group: aiStore?.getModelQuotaGroup?.(requestedModel) || 'gemini',
          customBin: '',
          swappedReason: null,
        };

    const selectedModel = firstTarget.model || requestedModel;
    const profileLabel = rolePipelineActive
      ? `Estafet Per-Role · ${ROLE_LABELS[firstRole] || firstRole}`
      : execProfile === 'fast'
        ? 'Mode Cepat · Fast-Track'
        : 'Standar Lengkap';
    const startedAt = Date.now();
    const safeId = safeTicketFileId(ticket.id);
    const logPath = path.join(logsDir, `${safeId}.log`);
    const relLogFile = `server/logs/${safeId}.log`;
    const promptPath = path.join(logsDir, `${safeId}.prompt.txt`);
    const clipPrompt = (fullText) => {
      try {
        fs.writeFileSync(promptPath, fullText, 'utf8');
        activePromptFile = promptPath;
      } catch {
        activePromptFile = null;
      }
      return fullText.length > 24000 ? `${fullText.slice(0, 23800)}\n[Prompt penuh tersimpan di "${promptPath}"]` : fullText;
    };
    const cliPrompt = clipPrompt(prompt);

    const prepNotes = [];
    if (branchPrep?.prepared) {
      prepNotes.push(branchPrep.mode === 'worktree' ? `worktree ${branchSlug} siap` : `branch ${branchSlug} siap`);
    }
    if (candidates.length > 0) prepNotes.push(`${candidates.length} kandidat file terpetakan`);

    deduper.clear(ticket.id);
    closeActiveLog();
    activeLogOps = createSafeLogStreamOps(logPath);
    activeLogOps.safeWrite(
      `\n===== eksekusi ${ticket.id} mulai ${new Date(startedAt).toISOString()} | profil=${profileLabel} | model=${selectedModel || 'Default CLI'} | cwd=${workDir} =====\n`,
    );

    status = {
      status: 'running',
      runningTicketId: ticket.id,
      lastTicketId: ticket.id,
      startedAt,
      finishedAt: null,
      pid: null,
      logFile: relLogFile,
      currentAction: `🚀 Menyiapkan AI (${firstTarget.accountLabel || 'Antigravity'} · ${profileLabel}) untuk ${ticket.id}`,
      lastMessage: `${firstTarget.accountLabel || 'AI'} (${profileLabel}${selectedModel ? ` · ${selectedModel}` : ''}) mulai memproses ${ticket.id}...`,
      conversationId: null,
      liveUsage: null,
      feed: [
        {
          id: `feed-${feedSeq++}`,
          time: hmNow(),
          icon: rolePipelineActive ? '🤝' : execProfile === 'fast' ? '⚡' : '🚀',
          title: `Eksekusi ${ticket.id} Dimulai (${profileLabel})`,
          detail: `Mengirim task "${ticket.title}" ke ${firstTarget.accountLabel || 'AI'}${selectedModel ? ` (${selectedModel})` : ''}${prepNotes.length ? ` · Pre-prep: ${prepNotes.join(', ')}` : ''}.`,
          kind: 'info',
        },
      ],
      repo: status.repo,
    };
    if (firstTarget.swappedReason) {
      pushFeed('🔄', `Auto-Swap Pra-Eksekusi (${ticket.id})`, firstTarget.swappedReason, 'info');
    }
    appendRunLog(`🚀 Mulai ${ticket.id} (${profileLabel}): "${ticket.title}"`);
    refreshRepo(ticket.appKey, ticket.id).catch(() => undefined);

    const finalizeAndCleanup = () => {
      deduper.clear(ticket.id);
      closeActiveLog();
      cleanupPromptFile(promptPath);
      clearActiveRunMarker();
    };

    const handleStageSuccess = ({ target, attemptModel, outputText = '', stepRole = null }) => {
      aiStore?.markExecutionSuccess?.(target?.accountId);
      const curTicket = store?.get().tickets.find((t) => t.id === ticket.id);

      // Smart Handoff Estafet Per-Role: otomatis lanjut ke role & engine/model berikutnya!
      if (rolePipelineActive && stepRole && curTicket && curTicket.stage !== 'done' && curTicket.stage !== 'pm_clarify') {
        const nextRole = resolveStageRole(curTicket.stage);
        const reworkExceeded = curTicket.stage === 'qa_rework' && Number(curTicket.reworkCount || 0) > 2;
        if (nextRole && nextRole !== stepRole && !reworkExceeded && stageHops + 1 < MAX_STAGE_HOPS) {
          handoffHistory.push({
            role: stepRole,
            roleLabel: ROLE_LABELS[stepRole] || stepRole,
            engine: target?.accountLabel || target?.kind || 'AI',
            model: attemptModel || 'Default',
            note: String(outputText || '').trim().slice(0, 1000) || `Tahap ${ROLE_LABELS[stepRole] || stepRole} selesai → ${curTicket.stage}.`,
          });
          stageHops++;
          const nextSel = aiStore?.selectExecutionCandidate?.({
            requestedModel,
            profile: execProfile,
            failedAttempts: [],
            floor: app.floor,
            role: nextRole,
          });
          if (!nextSel?.ok || !nextSel?.target) {
            const errMsg = `Estafet ke ${ROLE_LABELS[nextRole] || nextRole} gagal: provider/model belum siap (${nextSel?.reason || 'tidak tersedia'}).`;
            appendRunLog(`⚠ ${errMsg}`);
            pushFeed('⚠', `Estafet ${ROLE_LABELS[nextRole] || nextRole} Terhenti`, errMsg, 'warn');
            status = {
              ...status,
              status: 'error',
              runningTicketId: null,
              pid: null,
              liveUsage: null,
              finishedAt: Date.now(),
              currentAction: `⚠ ${errMsg}`,
              lastMessage: errMsg,
            };
            finalizeAndCleanup();
            return;
          }
          const nextPromptFull = buildRoleStagePrompt(nextRole, curTicket, baseUrl, rootDir, {
            ...promptBaseOpts,
            handoffHistory,
          });
          const nextCliPrompt = clipPrompt(nextPromptFull);
          const handoffDetail = `${nextSel.target.accountLabel || nextSel.target.kind}${nextSel.target.model ? ` · ${nextSel.target.model}` : ''}`;
          pushFeed('🤝', `Estafet Role: ${ROLE_LABELS[stepRole] || stepRole} ➔ ${ROLE_LABELS[nextRole] || nextRole} (${ticket.id})`, handoffDetail, 'info');
          appendRunLog(`🤝 ESTAFET ${ROLE_LABELS[stepRole] || stepRole} -> ${ROLE_LABELS[nextRole] || nextRole}: ${handoffDetail}`);
          launchAttempt(nextSel.target, 0, nextRole, nextCliPrompt, []);
          return;
        }
      }

      const durSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const rawChecklist = Array.isArray(curTicket?.checklist) ? curTicket.checklist : [];
      const nextChecklist =
        curTicket?.stage === 'done' && rawChecklist.length > 0
          ? markExecutedChecklistDone(rawChecklist, effectiveFocus)
          : rawChecklist;
      const remainingPending = nextChecklist.filter((c) => !c.done);
      const hasMoreChecklist = Boolean(curTicket?.stage === 'done' && nextChecklist.length > 0 && remainingPending.length > 0);
      const doneChecklistTotal = nextChecklist.length - remainingPending.length;

      if (curTicket?.stage === 'done' && nextChecklist.length > 0) {
        store?.syncTicketChecklist?.(
          curTicket.id,
          nextChecklist,
          curTicket.description,
          curTicket.attachments,
          curTicket.amoraComments,
        );
        if (hasMoreChecklist) {
          store?.moveTicketStage?.(curTicket.id, 'intake_pm');
        }
      }

      const msg =
        curTicket?.stage === 'pm_clarify'
          ? `${ticket.id} dikembalikan PM untuk klarifikasi: ${curTicket.pmNotes?.[curTicket.pmNotes.length - 1] || ''}`
          : hasMoreChecklist
            ? `${ticket.id}: checklist selesai (${doneChecklistTotal}/${nextChecklist.length}) dalam ${durSec} dtk — sisa ${remainingPending.length} checklist, tombol Eksekusi direset ke awal.`
            : curTicket?.stage === 'done'
              ? `${ticket.id} selesai dieksekusi dalam ${durSec} dtk (${rolePipelineActive ? `Estafet ${stageHops + 1} Role` : profileLabel}).`
              : `Eksekusi ${ticket.id} selesai pada tahap ${curTicket?.stage || '-'} (${durSec} dtk).`;
      appendRunLog(`✅ SELESAI (${durSec} dtk): ${msg}`);
      status = {
        ...status,
        status: 'done',
        runningTicketId: null,
        pid: null,
        liveUsage: null,
        finishedAt: Date.now(),
        currentAction: `✅ ${msg}`,
        lastMessage: msg,
      };
      if (curTicket?.stage === 'pm_clarify') {
        notifyTelegramPmClarify({
          env: process.env,
          db: opts.db,
          ticket: curTicket,
          onMessageSent: opts.onTelegramClarifyMessage,
        }).catch(() => undefined);
      }
      if (curTicket?.externalId && curTicket.source !== 'rustrak' && curTicket.stage === 'done') {
        syncTicketProgressToAmora(process.env, curTicket, {
          db: opts.db,
          rootDir,
          appKey: curTicket.appKey,
          completedChecklist: effectiveFocus,
          remainingPendingCount: remainingPending.length,
          doneCount: doneChecklistTotal,
          totalCount: nextChecklist.length,
        })
          .then((wb) => {
            if (wb?.ok) {
              pushFeed(
                '🔗',
                `Amora Write-Back (${curTicket.id})`,
                `Status → ${hasMoreChecklist ? 'In Progress' : 'Done'}${wb.checklist?.toggled ? `, ${wb.checklist.toggled} checklist ditandai` : ''}${wb.comment?.ok ? ', komentar laporan terkirim' : ''}.`,
                'success',
              );
            }
          })
          .catch(() => undefined);
      }
      if (curTicket?.stage === 'done') {
        const finalTicket = store?.get().tickets.find((t) => t.id === curTicket.id) ?? curTicket;
        const featureBranch = finalTicket.devBranch || branchSlug;
        const autoPush = !['0', 'false', 'off', 'no'].includes(
          String(process.env.GIT_AUTO_PUSH ?? 'true').trim().toLowerCase(),
        );
        void (async () => {
          const safetyCommit = await commitTicketBranch(
            workDir,
            featureBranch,
            runCommitMessage,
          ).catch(() => null);
          if (safetyCommit?.committed) {
            appendRunLog(`📌 Commit otomatis "${runCommitMessage}" pada ${featureBranch} (${safetyCommit.commitHash || '-'}).`);
          }
          let pushedOk = false;
          if (autoPush && resolvedRepoPath && featureBranch) {
            const pushRes = await pushBranchToOrigin(resolvedRepoPath, featureBranch, {
              db: opts.db,
              floor: app.floor,
              appKey: finalTicket.appKey,
            }).catch(() => null);
            if (pushRes?.pushed) {
              pushedOk = true;
              pushFeed(
                '🚀',
                `Branch Di-push (${finalTicket.id})`,
                `Branch ${featureBranch} dikirim ke origin/${featureBranch}. Siap Anda merge manual ke development → production.`,
                'success',
              );
              appendRunLog(`🚀 Auto-push branch ${featureBranch} ke origin selesai.`);
            } else if (pushRes?.error) {
              pushFeed('⚠', `Branch Siap Push (${finalTicket.id})`, pushRes.error, 'warn');
              appendRunLog(`⚠ Auto-push ${featureBranch} dilewati: ${pushRes.error}`);
            }
          }
          if (!hasMoreChecklist) {
            const mailCfg = resolveEmailConfig(process.env, { db: opts.db });
            if (opts.sendTaskCompletedFn || mailCfg.configured) {
              const mailOut = await (opts.sendTaskCompletedFn ?? sendTaskCompletedEmails)({
                env: process.env,
                db: opts.db,
                ticket: finalTicket,
                trigger: 'ai_execution',
                durationSec: durSec,
                featureBranch,
                branchPushed: pushedOk,
                transportFactory: opts.emailTransportFactory,
              }).catch((err) => ({ ok: false, error: err instanceof Error ? err.message : String(err) }));
              if (mailOut?.ok) {
                const sentTo = (mailOut.deliveries || []).flatMap((d) => d.to || []).join(', ');
                pushFeed('✉', `Email Task Selesai (${finalTicket.id})`, `Notifikasi dikirim ke ${sentTo}.`, 'success');
                appendRunLog(`✉ Email notifikasi task selesai dikirim ke ${sentTo}.`);
              } else if (mailOut && !mailOut.skipped) {
                pushFeed('⚠', `Email Task (${finalTicket.id})`, mailOut.error || 'Gagal mengirim email task selesai.', 'warn');
                appendRunLog(`⚠ Email task selesai gagal: ${mailOut.error || 'tidak diketahui'}`);
              }
            }
            notifyTelegramTaskDone({
              env: process.env,
              db: opts.db,
              ticket: finalTicket,
              durationSec: durSec,
              featureBranch,
              branchPushed: pushedOk,
            }).catch(() => undefined);
          }
        })();
      }
      finalizeAndCleanup();
    };

    const maxSwapAttempts = 2;
    const launchAttempt = (target, attemptIdx, stepRole = firstRole, stepPrompt = cliPrompt, stepFailedAttempts = []) => {
      const targetKind = target?.kind || 'antigravity_oauth';
      const isApiAgent = targetKind === 'openai_compat' || targetKind === 'anthropic_api';
      const isClaudeCli = targetKind === 'claude_cli';
      const attemptBin = isClaudeCli ? ((target?.customBin || '').trim() || 'claude') : ((target?.customBin || '').trim() || agyBin);
      const attemptModel = target?.model ?? selectedModel;
      const roleTag = stepRole ? `[${ROLE_LABELS[stepRole] || stepRole}] ` : '';
      const { cwd, args } = isClaudeCli
        ? buildClaudeSpawnConfig({ prompt: stepPrompt, app, cwdOverride: workDir, model: attemptModel })
        : buildAgySpawnConfig({
            prompt: stepPrompt,
            app,
            cwdOverride: workDir,
            profile: execProfile,
            model: attemptModel,
            skillsDir: execProfile === 'full' && skillsStore.getSummary().activeCount > 0 ? skillsStore.skillsDir : null,
          });

      runFinished = false;
      const childEnv = buildCleanCliEnv(
        internalToken ? { ...process.env, AURORA_INTERNAL_TOKEN: internalToken } : process.env,
      );
      if (isClaudeCli) {
        if (target?.apiKey) {
          childEnv.ANTHROPIC_API_KEY = target.apiKey;
          if (target?.baseUrl) childEnv.ANTHROPIC_AUTH_TOKEN = target.apiKey;
        }
        if (target?.baseUrl) childEnv.ANTHROPIC_BASE_URL = target.baseUrl;
      } else if (target?.apiKey) {
        childEnv.GEMINI_API_KEY = target.apiKey;
      }

      if (isApiAgent) {
        const abortCtrl = new AbortController();
        activeAbortController = abortCtrl;
        child = null;
        activeExecMeta = {
          ticketId: ticket.id,
          title: ticket.title,
          model: attemptModel || '',
          accountId: target?.accountId || null,
          commitMessage: runCommitMessage,
          hasFocusedChecklist,
        };
        usageCommittedForRun = false;
        status = { ...status, pid: null };
        pushFeed('🤖', `${roleTag}Engine API (${target?.accountLabel || targetKind})`, `Menjalankan model ${attemptModel || '-'} via ${target?.baseUrl || 'API'}`, 'info');
        const apiTimeout = (kind) => {
          if (runFinished) return;
          runFinished = true;
          clearRunTimers();
          try { abortCtrl.abort(); } catch { /* abaikan */ }
          if (activeAbortController === abortCtrl) activeAbortController = null;
          const limitSec = Math.max(1, Math.round((kind === 'idle' ? idleTimeoutMs : hardTimeoutMs) / 1000));
          const reason = kind === 'idle' ? `tidak ada respon API selama ${limitSec} detik (idle timeout)` : `melebihi batas waktu ${limitSec} detik`;
          appendRunLog(`[Aurora API Agent] RUN TIMEOUT (${reason})`);
          pushFeed('⏱️', `Timeout Eksekusi ${ticket.id}`, reason, 'warn');
          activeExecMeta = null;
          finalizeAndCleanup();
          status = { ...status, status: 'error', runningTicketId: null, pid: null, finishedAt: Date.now(), liveUsage: null, currentAction: `⏱️ Eksekusi ${ticket.id} timeout`, lastMessage: `Eksekusi ${ticket.id} dihentikan karena ${reason}.` };
        };
        const touchApiIdle = () => {
          if (runFinished || idleTimeoutMs <= 0) return;
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(() => apiTimeout('idle'), idleTimeoutMs);
          idleTimer.unref?.();
        };
        touchApiIdle();
        if (hardTimeoutMs > 0) {
          clearTimeout(hardTimer);
          hardTimer = setTimeout(() => apiTimeout('hard'), hardTimeoutMs);
          hardTimer.unref?.();
        }
        runApiAgentFn({
          apiFormat: target?.apiFormat || (targetKind === 'anthropic_api' ? 'anthropic' : 'openai'),
          apiMode: target?.apiMode || '',
          baseUrl: target?.baseUrl || '',
          apiKey: target?.apiKey || '',
          apiKeys: target?.apiKeys || (target?.apiKey ? [target.apiKey] : []),
          headers: target?.headers || {},
          extraBody: target?.extraBody || {},
          timeoutSec: target?.timeoutSec ?? null,
          model: attemptModel,
          prompt: stepPrompt,
          cwd,
          env: childEnv,
          signal: abortCtrl.signal,
          onLog: (line) => { touchApiIdle(); appendRunLog(line); },
          onEvent: (ev) => {
            if (runFinished) return;
            touchApiIdle();
            if (ev.usage) status = { ...status, liveUsage: ev.usage };
            if (ev.title) {
              pushFeed(ev.icon || '🛠️', `${roleTag}${ev.title}`, ev.detail || '', ev.kind || 'tool');
              status = { ...status, lastMessage: `${ev.icon || '🛠️'} ${roleTag}${ev.title}: ${ev.detail || ''}` };
            }
          },
        })
          .then((res) => {
            if (runFinished) return;
            runFinished = true;
            clearRunTimers();
            if (activeAbortController === abortCtrl) activeAbortController = null;
            activeExecMeta = null;
            refreshRepo(ticket.appKey, ticket.id).catch(() => undefined);
            if (res?.usage && !usageCommittedForRun) {
              usageCommittedForRun = true;
              aiStore?.recordUsage({ ticketId: ticket.id, title: ticket.title, model: attemptModel || targetKind, usage: res.usage });
            }
            handleStageSuccess({ target, attemptModel, outputText: res?.output || '', stepRole });
          })
          .catch((err) => {
            if (runFinished) return;
            runFinished = true;
            clearRunTimers();
            if (activeAbortController === abortCtrl) activeAbortController = null;
            activeExecMeta = null;
            const errMsg = err instanceof Error ? err.message : String(err);
            const isRecoverableApiFail = isRateLimitError(errMsg) || /HTTP\s+(401|402|500|502|503|504)|fetch failed|ECONNREFUSED|ETIMEDOUT/i.test(errMsg);
            if (isRecoverableApiFail && attemptIdx < maxSwapAttempts && aiStore?.selectExecutionCandidate) {
              const usedGroup = target?.group || 'gemini';
              stepFailedAttempts.push(`${target?.accountId}:${usedGroup}`, `${target?.accountId}:*`);
              aiStore.markExecutionLimit?.({ accountId: target?.accountId, group: usedGroup, reason: errMsg });
              const nextSel = aiStore.selectExecutionCandidate({ requestedModel, profile: execProfile, failedAttempts: stepFailedAttempts, floor: app.floor, role: stepRole });
              if (nextSel?.ok && nextSel.target) {
                pushFeed('🔄', `${roleTag}Auto-Swap Akun/Model (${ticket.id})`, nextSel.target.swappedReason || nextSel.target.accountLabel, 'info');
                return launchAttempt(nextSel.target, attemptIdx + 1, stepRole, stepPrompt, stepFailedAttempts);
              }
            }
            appendRunLog(`⚠ GAGAL API Agent: ${errMsg}`);
            pushFeed('⚠', `${roleTag}Gagal Eksekusi (${ticket.id})`, errMsg.slice(0, 220), 'warn');
            status = { ...status, status: 'error', runningTicketId: null, pid: null, liveUsage: null, finishedAt: Date.now(), currentAction: `⚠ Gagal mengeksekusi ${ticket.id}`, lastMessage: `Eksekusi ${ticket.id} gagal: ${errMsg.slice(0, 220)}` };
            finalizeAndCleanup();
          });
        return;
      }

      const spawned = spawnFn(attemptBin, args, {
        cwd,
        env: childEnv,
        detached: process.platform !== 'win32',
        windowsHide: true,
      });
      child = spawned;
      activeExecMeta = {
        ticketId: ticket.id,
        title: ticket.title,
        model: attemptModel || '',
        accountId: target?.accountId || null,
        commitMessage: runCommitMessage,
        hasFocusedChecklist,
      };
      usageCommittedForRun = false;
      status = { ...status, pid: spawned.pid ?? null };
      writeActiveRunMarker({
        ticketId: ticket.id,
        pid: spawned.pid ?? null,
        startedAt,
        logFile: relLogFile,
      });

      let stdoutBuf = '';
      let stderrText = '';
      let finalResult = null;
      let stdoutListener = null;
      let stderrListener = null;

      const detachListeners = () => {
        if (stdoutListener) {
          spawned.stdout?.off('data', stdoutListener);
          stdoutListener = null;
        }
        if (stderrListener) {
          spawned.stderr?.off('data', stderrListener);
          stderrListener = null;
        }
      };

      const triggerTimeout = (kind) => {
        if (runFinished) return;
        runFinished = true;
        clearRunTimers();
        detachListeners();
        const limitMs = kind === 'idle' ? idleTimeoutMs : hardTimeoutMs;
        const limitSec = Math.max(1, Math.round(limitMs / 1000));
        const reason =
          kind === 'idle'
            ? `tidak ada output CLI selama ${limitSec} detik (idle timeout)`
            : `melebihi batas waktu maksimal ${limitSec} detik (hard timeout)`;
        appendRunLog(`[Aurora Executor] RUN TIMEOUT (${reason})`);
        pushFeed('⏱️', `Timeout Eksekusi ${ticket.id}`, reason, 'warn');
        const pidToKill = spawned.pid;
        if (pidToKill) killFn(pidToKill);
        else {
          try {
            spawned.kill('SIGTERM');
          } catch {
            /* abaikan */
          }
        }
        if (!usageCommittedForRun && activeExecMeta && status.liveUsage) {
          usageCommittedForRun = true;
          aiStore?.recordUsage({
            ticketId: activeExecMeta.ticketId,
            title: activeExecMeta.title,
            model: activeExecMeta.model || 'Default CLI',
            usage: status.liveUsage,
          });
        }
        if (child === spawned) {
          child = null;
          activeExecMeta = null;
        }
        deduper.clear(ticket.id);
        closeActiveLog();
        cleanupPromptFile(promptPath);
        clearActiveRunMarker();
        status = {
          ...status,
          status: 'error',
          runningTicketId: null,
          pid: null,
          finishedAt: Date.now(),
          liveUsage: null,
          currentAction: `⏱️ Eksekusi ${ticket.id} timeout`,
          lastMessage: `Eksekusi ${ticket.id} dihentikan karena ${reason}.`,
        };
      };

      const touchIdleTimer = () => {
        if (runFinished || idleTimeoutMs <= 0) return;
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => triggerTimeout('idle'), idleTimeoutMs);
        idleTimer.unref?.();
      };

      touchIdleTimer();
      if (hardTimeoutMs > 0) {
        clearTimeout(hardTimer);
        hardTimer = setTimeout(() => triggerTimeout('hard'), hardTimeoutMs);
        hardTimer.unref?.();
      }

      stdoutListener = (chunk) => {
        if (runFinished) return;
        touchIdleTimer();
        stdoutBuf += chunk.toString('utf8');
        const parts = stdoutBuf.split(/\r?\n/);
        stdoutBuf = parts.pop() ?? '';
        for (const line of parts) {
          if (deduper.shouldSkip(ticket.id, 'stdout', line)) continue;
          const events = parseAgyStreamEvents(line);
          for (const parsed of events) {
            if (parsed.conversationId) {
              status = { ...status, conversationId: parsed.conversationId };
            }
            if (parsed.model && activeExecMeta && !activeExecMeta.model) {
              activeExecMeta.model = parsed.model;
            }
            if (parsed.usage) {
              status = { ...status, liveUsage: parsed.usage };
            }
            if (parsed.kind === 'result_ok' || parsed.kind === 'result_error') {
              finalResult = parsed;
            }
            if (parsed.kind !== 'usage') {
              const feedKind =
                parsed.kind === 'result_error'
                  ? 'warn'
                  : parsed.kind === 'result_ok'
                    ? 'success'
                    : parsed.kind;
              pushFeed(parsed.icon, parsed.title, parsed.detail, feedKind);
              status = { ...status, lastMessage: `${parsed.icon} ${parsed.title}: ${parsed.detail}` };
            }
          }
        }
      };

      stderrListener = (chunk) => {
        if (runFinished) return;
        touchIdleTimer();
        const text = chunk.toString('utf8');
        stderrText += text;
        for (const rawLine of text.split(/\r?\n/)) {
          const firstErr = rawLine.trim();
          if (!firstErr || firstErr.length <= 3 || firstErr.startsWith('{') || firstErr.startsWith('[agy]')) continue;
          if (deduper.shouldSkip(ticket.id, 'stderr', firstErr)) continue;
          pushFeed('ℹ️', 'Log Proses CLI', firstErr.slice(0, 180), 'info');
        }
      };

      spawned.stdout?.on('data', stdoutListener);
      spawned.stderr?.on('data', stderrListener);

      spawned.on('error', (err) => {
        if (runFinished) return;
        runFinished = true;
        clearRunTimers();
        detachListeners();
        if (child === spawned) {
          child = null;
          activeExecMeta = null;
        }
        pushFeed('⚠', 'Gagal Memulai Antigravity', err.message, 'warn');
        closeActiveLog();
        cleanupPromptFile(promptPath);
        clearActiveRunMarker();
        deduper.clear(ticket.id);
        status = {
          ...status,
          status: 'error',
          runningTicketId: null,
          pid: null,
          finishedAt: Date.now(),
          lastMessage: `Gagal menjalankan agy (${err.message}).`,
        };
      });

      spawned.on('close', (code) => {
        if (runFinished) return;
        runFinished = true;
        clearRunTimers();
        detachListeners();
        if (stdoutBuf.trim() && !deduper.shouldSkip(ticket.id, 'stdout', stdoutBuf)) {
          const events = parseAgyStreamEvents(stdoutBuf);
          for (const tail of events) {
            if (tail.kind === 'result_ok' || tail.kind === 'result_error') finalResult = tail;
            if (tail.kind !== 'usage') pushFeed(tail.icon, tail.title, tail.detail, tail.kind === 'result_error' ? 'warn' : tail.kind);
          }
        }
        const resolvedModel = activeExecMeta?.model || attemptModel || 'Default CLI';
        if (child === spawned) {
          child = null;
          activeExecMeta = null;
        }
        refreshRepo(ticket.appKey, ticket.id).catch(() => undefined);
        const usageToRecord = finalResult?.usage || status.liveUsage;
        if (usageToRecord && !usageCommittedForRun) {
          usageCommittedForRun = true;
          aiStore?.recordUsage({
            ticketId: ticket.id,
            title: ticket.title,
            model: resolvedModel,
            usage: usageToRecord,
          });
        }
        aiStore?.getQuota?.(true).catch(() => undefined);

        const isFail = code !== 0 || finalResult?.kind === 'result_error';
        const baseErr = finalResult?.error || stderrText.trim() || `Proses agy keluar dengan kode ${code}.`;
        if (isFail && isRateLimitError(baseErr) && attemptIdx < maxSwapAttempts && aiStore?.selectExecutionCandidate) {
          const usedGroup = target?.group || aiStore?.getModelQuotaGroup?.(resolvedModel) || 'gemini';
          stepFailedAttempts.push(`${target?.accountId || 'oauth'}:${usedGroup}`);
          aiStore.markExecutionLimit?.({ accountId: target?.accountId, group: usedGroup, reason: baseErr });
          const nextSel = aiStore.selectExecutionCandidate({
            requestedModel,
            profile: execProfile,
            failedAttempts: stepFailedAttempts,
            floor: app.floor,
            role: stepRole,
          });
          if (nextSel?.ok && nextSel.target) {
            const swapMsg = nextSel.target.swappedReason || `Beralih ke ${nextSel.target.accountLabel} · ${nextSel.target.model}`;
            pushFeed('🔄', `${roleTag}Auto-Swap Akun/Model (${ticket.id})`, swapMsg, 'info');
            appendRunLog(`🔄 AUTO-SWAP (percobaan #${attemptIdx + 2}): ${swapMsg}`);
            return launchAttempt(nextSel.target, attemptIdx + 1, stepRole, stepPrompt, stepFailedAttempts);
          }
          if (nextSel?.needsOAuthSwitchAccount) {
            pushFeed(
              '🔄',
              `Perlu Swap OAuth Cadangan (${ticket.id})`,
              `Seluruh grup kuota akun aktif mencapai limit. Akun cadangan "${nextSel.needsOAuthSwitchAccount.label}" tersedia di Setting AI.`,
              'warn',
            );
          }
        }

        if (!isFail) {
          handleStageSuccess({
            target,
            attemptModel: resolvedModel,
            outputText: finalResult?.response || '',
            stepRole,
          });
          return;
        }
        const errHint = classifyCliErrorHint(baseErr);
        const cleanErr = `${baseErr.slice(0, 220)}${errHint}`;
        appendRunLog(`⚠ GAGAL (kode ${code}): ${cleanErr}`);
        status = {
          ...status,
          status: 'error',
          runningTicketId: null,
          pid: null,
          liveUsage: null,
          finishedAt: Date.now(),
          currentAction: `⚠ Gagal mengeksekusi ${ticket.id}`,
          lastMessage: `Eksekusi ${ticket.id} gagal: ${cleanErr}`,
        };
        finalizeAndCleanup();
      });
    };

    try {
      launchAttempt(firstTarget, 0, firstRole, cliPrompt, []);
    } catch (err) {
      runFinished = true;
      clearRunTimers();
      child = null;
      activeExecMeta = null;
      closeActiveLog();
      cleanupPromptFile(promptPath);
      clearActiveRunMarker();
      deduper.clear(ticket.id);
      status = {
        ...status,
        status: 'error',
        runningTicketId: null,
        pid: null,
        finishedAt: Date.now(),
        currentAction: '⚠ Executor gagal berjalan',
        lastMessage: `Gagal memulai executor Antigravity: ${err instanceof Error ? err.message : String(err)}`,
      };
      return { ok: false, error: status.lastMessage, execution: getStatus() };
    }

    return { ok: true, execution: getStatus() };
  };

  return {
    getStatus,
    getActiveCommitContext: (ticketId) =>
      activeExecMeta && (!ticketId || activeExecMeta.ticketId === ticketId)
        ? {
            ticketId: activeExecMeta.ticketId,
            commitMessage: activeExecMeta.commitMessage,
            hasFocusedChecklist: Boolean(activeExecMeta.hasFocusedChecklist),
          }
        : null,
    getExecutionLogs,
    clearTicketArtifacts,
    clearAllLogs,
    refreshRepo,
    notifyStageProgress,
    notifyDeskPreparation,
    notifyQaResult,
    startExecution,
    stopExecution,
    resetExecution,
    recoverOrphans,
    startOrphanSweep,
  };
}
