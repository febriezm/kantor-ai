import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { findApp } from '../src/workflow.ts';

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

function buildExecutionPrompt(ticket, baseUrl, rootDir) {
  const app = findApp(ticket.appKey);
  const branchSlug = `${ticket.kind === 'request' ? 'feat' : 'fix'}/${ticket.id.toLowerCase()}-${app.key}`;
  return [
    `Kamu adalah tim eksekutor Antigravity (PM -> Developer -> Tester QA -> Technical Writer -> PM Approve) untuk ${ticket.pdam} (${app.nama}).`,
    `Baca knowledge aplikasi di "${path.join(rootDir, app.knowledgeFile)}" dan target codebase ada di "${app.repoPath}".`,
    ``,
    `Detail Task Aktif:`,
    `- ID: ${ticket.id}`,
    `- Jenis: ${ticket.kind.toUpperCase()}`,
    `- Judul/Deskripsi: ${ticket.title}`,
    `- API Status Kantor AI: ${baseUrl}`,
    ``,
    `ATURAN EKSEKUSI WAJIB:`,
    `0. Cek tahap saat ini (stage="${ticket.stage}"): lanjutkan dari tahap tersebut tanpa mengulang tahap yang sudah lewat. Panggil POST ${baseUrl}/api/advance setiap kali pindah tahap agar progress bar & actor 3D ter-update live.`,
    `1. PM (hanya bila stage masih "intake_pm" / "mapping_pm"):`,
    `   - Cek modul terkait di ${app.repoPath}\\app\\Modules\\Defaults\\ & DB read-only via HTTP MCP ${app.mcpDb}.`,
    `   - JIKA deskripsi task kurang jelas, ambigu, atau modul/tujuannya tidak dapat dipastikan: JANGAN menebak! Segera panggil:`,
    `     POST ${baseUrl}/api/advance dengan JSON {"ticketId":"${ticket.id}","rejectPm":true,"reason":"<tuliskan pertanyaan klarifikasi singkat dalam Bahasa Indonesia>"}`,
    `     lalu BERHENTI.`,
    `   - Jika task JELAS: panggil POST ${baseUrl}/api/advance {"ticketId":"${ticket.id}"} untuk maju ke mapping_pm, lalu panggil lagi untuk masuk ke dev_work.`,
    `2. Developer (di ${app.repoPath}):`,
    `   - Pastikan berbasis branch development lalu checkout branch baru "${branchSlug}".`,
    `   - Gunakan HTTP MCP ${app.mcpDb} hanya secara Read-Only. Analisis mandiri apakah task membutuhkan perubahan struktur/data DB; jika perlu perubahan DB (ALTER/CREATE/INSERT/UPDATE/SP), siapkan QUERY SQL lengkap siap eksekusi dan sertakan di bagian "DB:" laporan agar dijalankan manual oleh operator.`,
    `   - Terapkan perubahan kode PHP 8.4/Phalcon 5/Volt/JS sesuai konvensi repo dan commit pada branch "${branchSlug}" (JANGAN merge ke development/production).`,
    `   - Setelah siap uji, panggil POST ${baseUrl}/api/advance {"ticketId":"${ticket.id}"} untuk masuk ke qa_test.`,
    `3. Tester QA:`,
    `   - Periksa git diff, jalankan php -l pada semua file PHP berubah, dan verifikasi query terhadap DB via MCP.`,
    `   - Jika ada error/bug: panggil POST ${baseUrl}/api/advance {"ticketId":"${ticket.id}","failQa":true}, perbaiki hingga lolos, lalu kirim ulang ke qa_test.`,
    `   - Jika lolos tanpa bug: panggil POST ${baseUrl}/api/advance {"ticketId":"${ticket.id}","failQa":false} menuju tech_doc.`,
    `4. Technical Writer & PM Approve:`,
    `   - Panggil POST ${baseUrl}/api/advance {"ticketId":"${ticket.id}","summary":"Ringkasan: <apa yang diubah dalam bahasa sederhana> | Branch: ${branchSlug} (commit <hash>) | File: <path1 (fungsi perubahan)>; <path2 (fungsi perubahan)> | DB: <tanpa perubahan skema DB ATAU tuliskan query SQL lengkap jika ada perubahan DB> | QA: <hasil php -l, diff, dan cek MCP>"} (ke pm_approve), lalu panggil sekali lagi {"ticketId":"${ticket.id}"} untuk menandai task done.`,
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

  const startExecution = (ticket, baseUrl, store) => {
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
    const prompt = buildExecutionPrompt(ticket, baseUrl, rootDir);
    const selectedModel = (aiStore?.get().model || process.env.AGY_MODEL || '').trim();
    const args = [
      '-p',
      prompt,
      '--add-dir',
      app.repoPath,
      '--mode',
      process.env.AGY_MODE || 'auto',
      '--dangerously-skip-permissions',
      '--output-format',
      'stream-json',
      '--print-timeout',
      process.env.AGY_PRINT_TIMEOUT || '0',
    ];
    if (selectedModel) {
      args.push('--model', selectedModel);
    }

    status = {
      status: 'running',
      runningTicketId: ticket.id,
      lastTicketId: ticket.id,
      startedAt: Date.now(),
      finishedAt: null,
      currentAction: `🚀 Menyiapkan AI Antigravity untuk ${ticket.id}`,
      lastMessage: `AI Antigravity mulai memproses ${ticket.id} ("${ticket.title}")...`,
      conversationId: null,
      liveUsage: null,
      feed: [
        {
          id: `feed-${feedSeq++}`,
          time: hmNow(),
          icon: '🚀',
          title: `Eksekusi ${ticket.id} Dimulai`,
          detail: `Mengirim task "${ticket.title}" ke tim Antigravity (PM → Dev → QA → Tech Writer).`,
          kind: 'info',
        },
      ],
      repo: status.repo,
    };
    refreshRepo(ticket.appKey).catch(() => undefined);

    try {
      const spawned = spawn(agyBin, args, { cwd: rootDir, env: process.env, windowsHide: true });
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
        if (code === 0 && finalResult?.kind !== 'result_error') {
          const msg =
            curTicket?.stage === 'pm_clarify'
              ? `${ticket.id} dikembalikan PM untuk klarifikasi: ${curTicket.pmNotes?.[curTicket.pmNotes.length - 1] || ''}`
              : curTicket?.stage === 'done'
                ? `${ticket.id} selesai dieksekusi AI Antigravity.`
                : `Eksekusi ${ticket.id} selesai pada tahap ${curTicket?.stage || '-'}.`;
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

  return { getStatus, refreshRepo, notifyStageProgress, startExecution, stopExecution };
}
