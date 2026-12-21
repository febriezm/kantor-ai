import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { findApp } from '../src/workflow.ts';
import { discoverCandidateModuleFiles, prepareTicketBranch } from './repo-tools.mjs';
import { buildTeamExecutionPromptSection, readTeamStandardsSummary } from './team-standards.mjs';

const execFileAsync = promisify(execFile);

function resolveAgyBin() {
  if (process.env.AGY_BIN?.trim()) return process.env.AGY_BIN.trim();
  const winCandidate = path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe');
  if (winCandidate && fs.existsSync(winCandidate)) return winCandidate;
  return 'agy';
}

const hmNow = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
};

function shortPath(p) {
  if (!p || typeof p !== 'string') return '';
  const parts = p.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join('/') : parts.join('/');
}

/** Ubah baris event NDJSON `--output-format stream-json` milik `agy` menjadi catatan progres yang mudah dibaca. */
export function parseAgyStreamLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed || !trimmed.startsWith('{')) return null;

  let ev;
  try {
    ev = JSON.parse(trimmed);
  } catch {
    return null;
  }

  const eventName = ev.event || ev.type || '';

  if (eventName === 'init') {
    return {
      kind: 'init',
      conversationId: ev.conversation_id || null,
      icon: '🔗',
      title: 'Sesi AI Antigravity Terhubung',
      detail: `ID sesi ${(ev.conversation_id || '').slice(0, 8)} aktif memproses task.`,
    };
  }

  if (eventName === 'result' && ev.result) {
    const r = ev.result;
    if (r.status === 'ERROR') {
      return {
        kind: 'result_error',
        conversationId: r.conversation_id || null,
        error: r.error || r.finished_reason || 'Eksekusi gagal',
        usage: r.usage || null,
        icon: '⚠',
        title: 'AI Berhenti / Error',
        detail: String(r.error || r.finished_reason || 'Terjadi kendala saat menjalankan AI.'),
      };
    }
    return {
      kind: 'result_ok',
      conversationId: r.conversation_id || null,
      response: r.response || '',
      usage: r.usage || null,
      icon: '✅',
      title: 'AI Selesai Memproses Task',
      detail: `Selesai dalam ${r.num_turns ?? '-'} giliran (${Math.round(r.duration_seconds ?? 0)} dtk).`,
    };
  }

  // Tangkap pemanggilan tool (berbagai variasi payload stream-json)
  const toolName =
    ev.tool_name ||
    ev.toolName ||
    ev.tool_use?.name ||
    ev.tool_call?.name ||
    ev.call?.name ||
    (eventName === 'tool_use' || eventName === 'tool_call' ? ev.name : '');
  const toolArgs = ev.input || ev.arguments || ev.args || ev.tool_use?.input || ev.tool_call?.arguments || {};
  const inlineUsage = ev.usage || ev.message?.usage || null;

  if (toolName) {
    const lower = String(toolName).toLowerCase();
    const targetFile = shortPath(toolArgs.Path || toolArgs.path || toolArgs.TargetFile || toolArgs.AbsolutePath || toolArgs.file);
    if (lower.includes('view_file') || lower.includes('read_file')) {
      return { kind: 'tool', usage: inlineUsage, icon: '📄', title: 'Membaca Kode / Dokumen', detail: targetFile || String(toolName) };
    }
    if (lower.includes('replace_file') || lower.includes('edit_file') || lower.includes('write_to_file') || lower.includes('write_file')) {
      return { kind: 'tool', usage: inlineUsage, icon: '✏️', title: 'Mengubah File Kode', detail: targetFile || String(toolName) };
    }
    if (lower.includes('run_command')) {
      const cmd = String(toolArgs.CommandLine || toolArgs.command || '').slice(0, 80);
      return { kind: 'tool', usage: inlineUsage, icon: '⚙️', title: 'Menjalankan Perintah', detail: cmd || 'Terminal command' };
    }
    if (lower.includes('grep') || lower.includes('find') || lower.includes('list_dir')) {
      const q = toolArgs.Query || toolArgs.Pattern || shortPath(toolArgs.SearchPath || toolArgs.DirectoryPath) || '';
      return { kind: 'tool', usage: inlineUsage, icon: '🔎', title: 'Menelusuri Repo', detail: String(q).slice(0, 80) || String(toolName) };
    }
    if (lower.includes('mcp')) {
      return { kind: 'tool', usage: inlineUsage, icon: '🗄️', title: 'Memeriksa Database MCP', detail: String(toolArgs.tool_name || toolName) };
    }
    return { kind: 'tool', usage: inlineUsage, icon: '🛠️', title: `Menjalankan ${toolName}`, detail: targetFile || 'Sedang diproses' };
  }

  // Tangkap teks pesan / progres AI jika ada
  const textMsg =
    ev.text ||
    ev.delta?.text ||
    ev.message?.text ||
    (Array.isArray(ev.message?.content) ? ev.message.content.map((c) => c?.text || '').join(' ').trim() : '') ||
    (typeof ev.content === 'string' ? ev.content : '');
  if (textMsg && String(textMsg).trim().length > 2) {
    const clean = String(textMsg).replace(/\s+/g, ' ').trim().slice(0, 140);
    if (eventName === 'thinking' || ev.thinking) {
      return { kind: 'thinking', usage: inlineUsage, icon: '💭', title: 'AI Menganalisis', detail: clean };
    }
    return { kind: 'message', usage: inlineUsage, icon: '🤖', title: 'Catatan AI', detail: clean };
  }

  if (inlineUsage) {
    return { kind: 'usage', usage: inlineUsage, icon: '📊', title: 'Update Token', detail: '' };
  }

  return null;
}

const LIGHT_UI_RE =
  /\b(label|judul|caption|teks|text|typo|ejaan|tulisan|placeholder|tooltip|badge|icon|ikon|warna|style|css|margin|padding|spasi|spacing|align|kolom\s+header|header\s+tabel|tombol|button|rename|ganti\s+nama|ubah\s+nama|ubah\s+kata|perbaiki\s+kata|sembunyikan|hide)\b/i;
const HEAVY_TASK_RE =
  /\b(database|db|tabel|table|kolom(?!\s+(?:header|tabel))|migrasi|migration|alter|create\s+table|procedure|stored\s+proc|sp_|trigger|sql|query|join|index|indeks|pdf|excel|word|export|ekspor|cetak|import|impor|rumus|kalkulasi|hitung|posting|unposting|verifikasi|unverif|auth|login|password|bcrypt|rbac|hak\s+akses|upload|api|endpoint|fitur\s+baru|modul\s+baru|crud|stok\s+minus|saldo|selisih|mutasi|jurnal|neraca)\b/i;

/** Tentukan profil eksekusi ('fast' untuk task UI/teks ringan, 'full' untuk fitur/bug/DB). */
export function classifyExecutionProfile(ticket, executionSpeed = 'auto') {
  if (executionSpeed === 'fast') return 'fast';
  if (executionSpeed === 'full') return 'full';
  if (!ticket || ticket.requiresDbWrite) return 'full';
  const text = String(ticket.title || '');
  if (LIGHT_UI_RE.test(text) && !HEAVY_TASK_RE.test(text)) return 'fast';
  return 'full';
}

/** Bangun argumen & working directory CLI `agy` agar ringan di mode cepat maupun akurat di mode standar. */
export function buildAgySpawnConfig({ prompt, app, profile = 'full', model = '', teamSummary = null }) {
  const cwd = app?.repoPath && fs.existsSync(app.repoPath) ? app.repoPath : process.cwd();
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
    if (teamSummary?.available && teamSummary.rootPath) {
      args.push('--add-dir', teamSummary.rootPath);
    }
  }

  if (model && String(model).trim()) {
    args.push('--model', String(model).trim());
  }

  return { cwd, args };
}

export function buildExecutionPrompt(ticket, baseUrl, rootDir, opts = {}) {
  const app = findApp(ticket.appKey);
  const profile = opts.profile || classifyExecutionProfile(ticket, opts.executionSpeed || 'auto');
  const branchSlug = `${ticket.kind === 'request' ? 'feat' : 'fix'}/${ticket.id.toLowerCase()}-${app.key}`;
  const teamSection = buildTeamExecutionPromptSection(rootDir, { profile });
  const candidates = opts.candidates ?? discoverCandidateModuleFiles(app.repoPath, ticket.title);
  const branchPrep = opts.branchPrep ?? null;
  const advanceUrl = `${baseUrl}/api/advance`;
  const postHint = `Pakai node -e "fetch('${advanceUrl}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...})}).then(async r=>{const d=await r.json();console.log(JSON.stringify(d));if(!r.ok)process.exit(1)})"`;

  const candidateBlock =
    candidates.length > 0
      ? [
          `Kandidat File Target (hasil pre-scan worker — langsung read area baris ini tanpa find/grep luas):`,
          ...candidates.map((c) => `- ${c.rel}${c.matchLine ? ` (cocok baris ${c.matchLine.line}: ${c.matchLine.preview})` : ''}`),
        ]
      : [];

  const branchStatusLine = branchPrep?.prepared
    ? `Branch kerja "${branchSlug}" SUDAH aktif & disiapkan oleh worker — TIDAK perlu menjalankan git checkout lagi.`
    : `Pastikan berbasis branch development lalu checkout branch baru "${branchSlug}".`;

  if (profile === 'fast') {
    return [
      `Kamu adalah tim eksekutor CEPAT Antigravity (PM -> Dev -> QA -> Tech Writer) untuk ${ticket.pdam} (${app.nama}).`,
      `Repo target (cwd): "${app.repoPath}". Stage saat ini: "${ticket.stage}". ${postHint}`,
      `Task ${ticket.id} (${ticket.kind.toUpperCase()}): ${ticket.title}`,
      ...candidateBlock,
      ``,
      `ATURAN EKSEKUSI MODE CEPAT (TASK RINGAN UI/TEKS):`,
      `0. Lanjutkan dari stage="${ticket.stage}" dengan minimal tool call.`,
      `1. PM (bila "intake_pm"/"mapping_pm"):`,
      `   - Gunakan kandidat file di atas untuk memastikan konteks cukup (JANGAN baca full knowledge/*.md & TIDAK perlu query MCP DB).`,
      `   - Jika ambigu: panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","rejectPm":true,"reason":"<pertanyaan singkat>"} lalu berhenti.`,
      `   - Jika jelas: panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"dev_work"}.`,
      `2. Developer (di ${app.repoPath}):`,
      `   - ${branchStatusLine}`,
      `   - Baca & edit bagian yang diperlukan secara presisi (JANGAN merge dev/prod).`,
      `   - Setelah edit selesai, panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","autoCommit":true,"commitMessage":"fix(${app.key}): ${ticket.title.slice(0, 60).replace(/"/g, "'")} (${ticket.id})","autoQa":true}. Worker akan meng-commit ke "${branchSlug}" dan menjalankan php -l + node --check otomatis lalu mengembalikan {commitHash, qa}.`,
      `3. Tester QA:`,
      `   - Periksa respons {qa} dari langkah 2. Jika qa.ok=false: panggil {"ticketId":"${ticket.id}","failQa":true}, perbaiki, lalu kirim ulang step 2.`,
      `   - Jika qa.ok=true: panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":false}.`,
      `4. Technical Writer & PM Approve (1 panggilan):`,
      `   - Panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"done","summary":"Ringkasan: <apa yang diubah> | Branch: ${branchSlug} (commit <commitHash>) | File: <path (ringkasan)> | DB: tanpa perubahan skema DB | QA: <pakai qa.qaSummary>"}.`,
      ...teamSection,
    ].join('\n');
  }

  return [
    `Kamu adalah tim eksekutor Antigravity (PM -> Developer -> Tester QA -> Technical Writer -> PM Approve) untuk ${ticket.pdam} (${app.nama}).`,
    `Knowledge: "${path.join(rootDir, app.knowledgeFile)}" (pakai grep bila perlu) | Repo target (cwd): "${app.repoPath}".`,
    `Detail Task ${ticket.id} (${ticket.kind.toUpperCase()} · stage="${ticket.stage}"): ${ticket.title}`,
    `API Kantor AI: ${advanceUrl} (${postHint})`,
    ...candidateBlock,
    ``,
    `ATURAN EKSEKUSI WAJIB (STANDAR LENGKAP):`,
    `0. Lanjutkan dari stage="${ticket.stage}" tanpa mengulang tahap yang sudah lewat.`,
    `1. PM (bila masih "intake_pm"/"mapping_pm"):`,
    `   - Cek modul terkait di kandidat file / app\\Modules\\Defaults\\ & DB read-only via HTTP MCP ${app.mcpDb} bila relevan.`,
    `   - Jika deskripsi belum jelas/ambigu: JANGAN menebak! Panggil POST ${advanceUrl} {"ticketId":"${ticket.id}","rejectPm":true,"reason":"<pertanyaan singkat Bahasa Indonesia>"} lalu BERHENTI.`,
    `   - Jika jelas: panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"dev_work"}.`,
    `2. Developer (di ${app.repoPath}):`,
    `   - ${branchStatusLine}`,
    `   - Gunakan HTTP MCP ${app.mcpDb} hanya secara Read-Only. Jika perlu perubahan DB (ALTER/CREATE/INSERT/UPDATE/SP), siapkan QUERY SQL lengkap di bagian "DB:" laporan untuk operator.`,
    `   - Terapkan perubahan PHP 8.4/Phalcon 5/Volt/JS sesuai standar antigravity-team, lalu kirim ke QA via POST ${advanceUrl} {"ticketId":"${ticket.id}","autoCommit":true,"commitMessage":"${ticket.kind === 'request' ? 'feat' : 'fix'}(${app.key}): ${ticket.title.slice(0, 60).replace(/"/g, "'")} (${ticket.id})","autoQa":true} (JANGAN merge dev/prod).`,
    `3. Tester QA:`,
    `   - Periksa hasil {qa} (php -l, node --check, DB Write Guard) + git diff (kepatuhan standar antigravity-team) & MCP Read-Only bila perlu.`,
    `   - Jika ada error/bug atau qa.ok=false: POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":true}, perbaiki, kirim ulang. Bila lolos: POST ${advanceUrl} {"ticketId":"${ticket.id}","failQa":false}.`,
    `4. Technical Writer & PM Approve (1 panggilan):`,
    `   - Perbarui MODULE.md modul target (jika ada) lalu panggil SEKALI POST ${advanceUrl} {"ticketId":"${ticket.id}","toStage":"done","summary":"Ringkasan: <ringkasan> | Branch: ${branchSlug} (commit <commitHash>) | File: <path (perubahan)> | DB: <tanpa perubahan DB ATAU query SQL lengkap> | QA: <hasil qa.qaSummary, diff, kepatuhan standar antigravity-team, & cek MCP>"}.`,
    ...teamSection,
  ].join('\n');
}

/** Baca cabang & perubahan file langsung di repo aplikasi target (`c:\laragon\www\dev-inventori-sukapura`) secara ringan. */
async function readTargetRepoSnapshot(repoPath) {
  if (!repoPath || !fs.existsSync(repoPath)) return null;
  try {
    const [{ stdout: branchOut }, { stdout: statusOut }, { stdout: logOut }] = await Promise.all([
      execFileAsync('git', ['-C', repoPath, 'branch', '--show-current'], { timeout: 2500 }),
      execFileAsync('git', ['-C', repoPath, 'status', '-s'], { timeout: 2500 }),
      execFileAsync('git', ['-C', repoPath, 'log', '-1', '--oneline'], { timeout: 2500 }),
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
    };
  } catch {
    return null;
  }
}

/** Pengelola eksekusi otomatis tiket melalui CLI `agy` dengan live step feed & info perubahan repo. */
export function createTicketExecutor(rootDir, aiStore = null) {
  let child = null;
  let feedSeq = 1;
  let status = {
    status: 'idle', // 'idle' | 'running' | 'done' | 'error'
    runningTicketId: null,
    lastTicketId: null,
    startedAt: null,
    finishedAt: null,
    currentAction: null,
    lastMessage: null,
    conversationId: null,
    liveUsage: null,
    feed: [],
    repo: null,
  };

  const pushFeed = (icon, title, detail, kind = 'info') => {
    const item = { id: `feed-${feedSeq++}`, time: hmNow(), icon, title, detail, kind };
    // Hindari duplikasi persis berurutan
    const top = status.feed[0];
    if (top && top.title === item.title && top.detail === item.detail) return;
    status = {
      ...status,
      currentAction: `${icon} ${title}${detail ? ` — ${detail}` : ''}`,
      feed: [item, ...status.feed].slice(0, 25),
    };
  };

  const getStatus = () => ({ ...status });

  const refreshRepo = async (appKey = 'inventori') => {
    const app = findApp(appKey);
    const snap = await readTargetRepoSnapshot(app.repoPath);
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
      pushFeed('🔁', `Klarifikasi ${ticket.id}`, `User memperjelas task: "${ticket.title}"`, 'info');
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
      done: ['✅', `Task ${ticket.id} Selesai`, `Branch ${ticket.devBranch || '-'} siap di-review & merge manual.`],
    };
    const [icon, title, detail] = stageMap[ticket.stage] || ['📌', `Update ${ticket.id}`, `Tahap: ${ticket.stage}`];
    pushFeed(icon, title, detail, ticket.stage === 'done' ? 'success' : ticket.stage === 'pm_clarify' || ticket.stage === 'qa_rework' ? 'warn' : 'info');
    if (status.status === 'running' && status.runningTicketId === ticket.id) {
      status = { ...status, lastMessage: `${icon} ${title}: ${detail}` };
    }
  };

  const stopExecution = () => {
    if (child && !child.killed) {
      try {
        child.kill();
      } catch {
        /* abaikan */
      }
    }
    child = null;
    const prevId = status.runningTicketId;
    if (prevId) pushFeed('🛑', `Eksekusi ${prevId} Dihentikan`, 'Proses dihentikan manual oleh user.', 'warn');
    status = {
      ...status,
      status: 'idle',
      runningTicketId: null,
      finishedAt: Date.now(),
      currentAction: prevId ? `Eksekusi ${prevId} dihentikan` : null,
      lastMessage: prevId ? `Eksekusi ${prevId} dihentikan manual.` : status.lastMessage,
    };
    return getStatus();
  };

  const startExecution = async (ticket, baseUrl, store) => {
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

    const app = findApp(ticket.appKey);
    if (!app.repoPath || !fs.existsSync(app.repoPath)) {
      return {
        ok: false,
        error: `Folder codebase ${app.nama} belum tersedia di "${app.repoPath}". Siapkan/clone repositori terlebih dahulu sebelum eksekusi AI.`,
        execution: getStatus(),
      };
    }
    const agyBin = resolveAgyBin();
    const teamSummary = readTeamStandardsSummary(rootDir);
    const aiCfg = aiStore?.get() || {};
    const execProfile = classifyExecutionProfile(ticket, aiCfg.executionSpeed || 'auto');
    const branchSlug = ticket.devBranch || `${ticket.kind === 'request' ? 'feat' : 'fix'}/${ticket.id.toLowerCase()}-${app.key}`;
    const [branchPrep, candidates] = await Promise.all([
      prepareTicketBranch(app.repoPath, branchSlug),
      Promise.resolve(discoverCandidateModuleFiles(app.repoPath, ticket.title)),
    ]);
    const prompt = buildExecutionPrompt(ticket, baseUrl, rootDir, { profile: execProfile, candidates, branchPrep });
    const selectedModel = (aiStore?.resolveModelForProfile?.(execProfile) || aiCfg.model || process.env.AGY_MODEL || '').trim();
    const profileLabel = execProfile === 'fast' ? 'Mode Cepat · Fast-Track' : 'Standar Lengkap';
    const startedAt = Date.now();
    const { cwd, args } = buildAgySpawnConfig({
      prompt,
      app,
      profile: execProfile,
      model: selectedModel,
      teamSummary,
    });

    const prepNotes = [];
    if (branchPrep?.prepared) prepNotes.push(`branch ${branchSlug} siap`);
    if (candidates.length > 0) prepNotes.push(`${candidates.length} kandidat file terpetakan`);

    status = {
      status: 'running',
      runningTicketId: ticket.id,
      lastTicketId: ticket.id,
      startedAt,
      finishedAt: null,
      currentAction: `🚀 Menyiapkan AI Antigravity (${profileLabel}) untuk ${ticket.id}`,
      lastMessage: `AI Antigravity (${profileLabel}${selectedModel ? ` · ${selectedModel}` : ''}) mulai memproses ${ticket.id}...`,
      conversationId: null,
      liveUsage: null,
      feed: [
        {
          id: `feed-${feedSeq++}`,
          time: hmNow(),
          icon: execProfile === 'fast' ? '⚡' : '🚀',
          title: `Eksekusi ${ticket.id} Dimulai (${profileLabel})`,
          detail: `Mengirim task "${ticket.title}"${selectedModel ? ` (${selectedModel})` : ''}${prepNotes.length ? ` · Pre-prep: ${prepNotes.join(', ')}` : ''}.`,
          kind: 'info',
        },
      ],
      repo: status.repo,
    };
    refreshRepo(ticket.appKey).catch(() => undefined);

    try {
      const spawned = spawn(agyBin, args, { cwd, env: process.env, windowsHide: true });
      child = spawned;
      let stdoutBuf = '';
      let stderrText = '';
      let finalResult = null;

      spawned.stdout?.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        const parts = stdoutBuf.split(/\r?\n/);
        stdoutBuf = parts.pop() ?? '';
        for (const line of parts) {
          const parsed = parseAgyStreamLine(line);
          if (!parsed) continue;
          if (parsed.conversationId) {
            status = { ...status, conversationId: parsed.conversationId };
          }
          if (parsed.usage) {
            status = { ...status, liveUsage: parsed.usage };
          }
          if (parsed.kind === 'result_ok' || parsed.kind === 'result_error') {
            finalResult = parsed;
          }
          if (parsed.kind !== 'usage') {
            pushFeed(parsed.icon, parsed.title, parsed.detail, parsed.kind === 'result_error' ? 'warn' : parsed.kind === 'result_ok' ? 'success' : 'info');
            status = { ...status, lastMessage: `${parsed.icon} ${parsed.title}: ${parsed.detail}` };
          }
        }
      });

      spawned.stderr?.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        stderrText += text;
        const firstErr = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('{'));
        if (firstErr && firstErr.length > 3 && !firstErr.startsWith('[agy]')) {
          pushFeed('ℹ️', 'Log Proses CLI', firstErr.slice(0, 120), 'info');
        }
      });

      spawned.on('error', (err) => {
        if (child === spawned) child = null;
        pushFeed('⚠', 'Gagal Memulai Antigravity', err.message, 'warn');
        status = {
          ...status,
          status: 'error',
          runningTicketId: null,
          finishedAt: Date.now(),
          lastMessage: `Gagal menjalankan agy (${err.message}).`,
        };
      });

      spawned.on('close', (code) => {
        if (stdoutBuf.trim()) {
          const tail = parseAgyStreamLine(stdoutBuf);
          if (tail) {
            if (tail.kind === 'result_ok' || tail.kind === 'result_error') finalResult = tail;
            pushFeed(tail.icon, tail.title, tail.detail);
          }
        }
        if (child === spawned) child = null;
        refreshRepo(ticket.appKey).catch(() => undefined);
        const usageToRecord = finalResult?.usage || status.liveUsage;
        if (usageToRecord) {
          aiStore?.recordUsage({
            ticketId: ticket.id,
            title: ticket.title,
            model: selectedModel || 'Default CLI',
            usage: usageToRecord,
          });
        }
        status = { ...status, liveUsage: null };
        aiStore?.getQuota?.(true).catch(() => undefined);

        const curTicket = store?.get().tickets.find((t) => t.id === ticket.id);
        const durSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        if (code === 0 && finalResult?.kind !== 'result_error') {
          const msg =
            curTicket?.stage === 'pm_clarify'
              ? `${ticket.id} dikembalikan PM untuk klarifikasi: ${curTicket.pmNotes?.[curTicket.pmNotes.length - 1] || ''}`
              : curTicket?.stage === 'done'
                ? `${ticket.id} selesai dieksekusi dalam ${durSec} dtk (${profileLabel}).`
                : `Eksekusi ${ticket.id} selesai pada tahap ${curTicket?.stage || '-'} (${durSec} dtk).`;
          status = {
            ...status,
            status: 'done',
            runningTicketId: null,
            finishedAt: Date.now(),
            currentAction: `✅ ${msg}`,
            lastMessage: msg,
          };
        } else {
          const errMsg = finalResult?.error || stderrText.trim() || `Proses agy keluar dengan kode ${code}.`;
          status = {
            ...status,
            status: 'error',
            runningTicketId: null,
            finishedAt: Date.now(),
            currentAction: `⚠ Gagal mengeksekusi ${ticket.id}`,
            lastMessage: `Eksekusi ${ticket.id} gagal: ${errMsg.slice(0, 220)}`,
          };
        }
      });
    } catch (err) {
      child = null;
      status = {
        ...status,
        status: 'error',
        runningTicketId: null,
        finishedAt: Date.now(),
        currentAction: '⚠ Executor gagal berjalan',
        lastMessage: `Gagal memulai executor Antigravity: ${err instanceof Error ? err.message : String(err)}`,
      };
      return { ok: false, error: status.lastMessage, execution: getStatus() };
    }

    return { ok: true, execution: getStatus() };
  };

  return { getStatus, refreshRepo, notifyStageProgress, notifyDeskPreparation, notifyQaResult, startExecution, stopExecution };
}
