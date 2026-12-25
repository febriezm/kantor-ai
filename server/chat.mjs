import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DAFTAR_GAYA } from '../src/gaya/daftar.ts';
import { STAGE_INFO, findApp, ticketKanbanColumn } from '../src/workflow.ts';
import { prepareChatAttachmentsContext } from './attachments.mjs';
import { buildCleanCliEnv, killPidTree } from './process-tools.mjs';

function resolveAgyBin() {
  if (process.env.AGY_BIN?.trim()) return process.env.AGY_BIN.trim();
  const winCandidate = path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe');
  if (winCandidate && fs.existsSync(winCandidate)) return winCandidate;
  return 'agy';
}

export function normalizeTemperature(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0.7;
  return Math.max(0, Math.min(1.4, Math.round(num * 10) / 10));
}

export function classifyTemperatureMode(temp) {
  const t = normalizeTemperature(temp);
  if (t <= 0.35) return 'terukur';
  if (t >= 0.95) return 'kreatif';
  return 'seimbang';
}

/**
 * Deteksi perintah aksi UI Kantor AI eksplisit (tidak aktif bila pengguna sedang bertanya/meminta contoh/penjelasan).
 */
export function parseChatActions(message, state = null) {
  const raw = String(message || '').trim();
  const lower = raw.toLowerCase();
  const actions = [];

  if (!lower) return actions;
  const isQuestionOrDraft = /\b(cara|bagaimana|gimana|apa|contoh|jelaskan|mengapa|kenapa|tulis|buatkan\s+(email|contoh|tabel|artikel|daftar))\b/i.test(lower);

  if (/\b(semua lantai|all floor|tampilkan semua)\b/i.test(lower) && !isQuestionOrDraft) {
    actions.push({ type: 'switch_floor', floor: 'all', label: 'Semua Lantai' });
  } else if (
    /\b(lantai\s*2|lt\.?\s*2|akuntansi)\b/i.test(lower) &&
    /\b(pindah|buka|lihat|fokus|tampilkan|ganti|ke)\b/i.test(lower) &&
    !isQuestionOrDraft
  ) {
    actions.push({ type: 'switch_floor', floor: 2, label: 'Lt. 2 · Akuntansi' });
  } else if (
    /\b(lantai\s*1|lt\.?\s*1|inventori)\b/i.test(lower) &&
    /\b(pindah|buka|lihat|fokus|tampilkan|ganti|ke)\b/i.test(lower) &&
    !isQuestionOrDraft
  ) {
    actions.push({ type: 'switch_floor', floor: 1, label: 'Lt. 1 · Inventori' });
  }

  const ticketMatch = raw.match(/\b(AMR-\d+)\b/i);
  if (ticketMatch && state?.tickets) {
    const wanted = ticketMatch[1].toUpperCase();
    const found = state.tickets.find((t) => String(t.id).toUpperCase() === wanted);
    if (found && /\b(pilih|buka|lihat|fokus|select|eksekusi)\b/i.test(lower) && !isQuestionOrDraft) {
      actions.push({ type: 'select_ticket', ticketId: found.id, label: `Pilih ${found.id}` });
    }
  }

  if (/\b(buat\s+task|tambah\s+task|task\s+baru)\b/i.test(lower) && !isQuestionOrDraft) {
    actions.push({ type: 'open_create_task', label: '+ Buat Task Baru' });
  } else if (/\b(buka|tampilkan|lihat)\s+(papan\s+)?kanban(\s+board)?\b/i.test(lower) && !isQuestionOrDraft) {
    actions.push({ type: 'open_kanban', label: 'Buka Kanban Board' });
  }

  if (
    (/\b(buka|tampilkan|lihat)\s+(menu\s+)?setting\b/i.test(lower) || /\b(buka|ke)\s+tab\s+(koneksi|skills|knowledge|ai)\b/i.test(lower)) &&
    !isQuestionOrDraft
  ) {
    let tab = 'ai';
    if (/\b(koneksi|smtp|email|jwt|git|amora)\b/i.test(lower)) tab = 'koneksi';
    else if (/\bskills?\b/i.test(lower)) tab = 'skills';
    else if (/\bknowledge\b/i.test(lower)) tab = 'knowledge';
    actions.push({ type: 'open_setting', tab, label: `Buka Setting (${tab})` });
  }

  if (/\b(buka|tampilkan|lihat)\s+(panel\s+)?maintenance(\s+pdam)?\b/i.test(lower) && !isQuestionOrDraft) {
    actions.push({ type: 'open_maintenance', label: 'Buka Maintenance PDAM' });
  }

  if (/\b(sorot|fokus|zoom)\b.*\banomali\b/i.test(lower) && !isQuestionOrDraft) {
    const fl = /\b(lantai\s*2|lt\.?\s*2|akuntansi)\b/i.test(lower)
      ? 2
      : /\b(lantai\s*1|lt\.?\s*1|inventori)\b/i.test(lower)
        ? 1
        : undefined;
    actions.push({ type: 'focus_anomaly', ...(fl ? { floor: fl } : {}), label: 'Sorot Meja Anomali' });
  } else if (/\b(jalankan|cek)\s+(audit\s+)?anomali(\s+sekarang)?\b/i.test(lower) && !isQuestionOrDraft) {
    const appKey = /\b(lantai\s*2|lt\.?\s*2|akuntansi)\b/i.test(lower) ? 'akuntansi' : 'inventori';
    actions.push({ type: 'trigger_anomaly', appKey, label: `Cek Anomali (${appKey})` });
  }

  if (/\b(ganti|ubah|pakai|set)\s+gaya\b/i.test(lower) && !isQuestionOrDraft) {
    const matched = DAFTAR_GAYA.find(
      (g) => lower.includes(g.id.toLowerCase()) || lower.includes(g.nama.toLowerCase()),
    );
    if (matched) {
      actions.push({ type: 'switch_gaya', gayaId: matched.id, label: `Gaya: ${matched.nama}` });
    }
  }

  return actions;
}

/**
 * Ringkasan status Kantor AI (aman tanpa kredensial) sebagai konteks opsional bagi Agen AI.
 */
export function buildChatContextSummary({ state = null, aiSettings = null, activeFloor = 1 } = {}) {
  const floorNum = activeFloor === 2 ? 2 : activeFloor === 'all' ? 'all' : 1;
  const tickets = Array.isArray(state?.tickets) ? state.tickets : [];
  const scopedTickets =
    floorNum === 'all' ? tickets : tickets.filter((tk) => findApp(tk.appKey).floor === floorNum);

  const todo = scopedTickets.filter((tk) => ticketKanbanColumn(tk) === 'todo');
  const inProgress = scopedTickets.filter((tk) => ticketKanbanColumn(tk) === 'in_progress');
  const reviewQa = scopedTickets.filter((tk) => ticketKanbanColumn(tk) === 'review_qa');
  const done = scopedTickets.filter((tk) => ticketKanbanColumn(tk) === 'done');

  const anomalies = Array.isArray(state?.anomalies) ? state.anomalies : [];
  const scopedAnoms =
    floorNum === 'all' ? anomalies : anomalies.filter((a) => findApp(a.appKey).floor === floorNum);
  const anomalyTotal = scopedAnoms.reduce((sum, a) => sum + (Number(a.count) || 0), 0);

  return {
    activeFloor: floorNum,
    floorLabel: floorNum === 2 ? 'Lantai 2 · Akuntansi' : floorNum === 'all' ? 'Semua Lantai' : 'Lantai 1 · Inventori',
    counts: {
      total: scopedTickets.length,
      todo: todo.length,
      inProgress: inProgress.length,
      reviewQa: reviewQa.length,
      done: done.length,
    },
    todoSamples: todo.slice(0, 5).map((t) => `${t.id}: ${t.title} (${findApp(t.appKey).nama})`),
    activeTicket: state?.activeTicketId
      ? (() => {
          const cur = tickets.find((t) => t.id === state.activeTicketId);
          return cur ? `${cur.id} [${STAGE_INFO[cur.stage]?.title || cur.stage}] — ${cur.title}` : null;
        })()
      : null,
    anomalies: scopedAnoms.map((a) => ({
      appKey: a.appKey,
      appName: findApp(a.appKey).nama,
      count: a.count,
      reportedAt: a.reportedAt,
      reportedDate: a.reportedDate,
    })),
    anomalyTotal,
    aiSignedIn: Boolean(aiSettings?.account?.signedIn),
    aiModel: aiSettings?.model || '',
  };
}

/**
 * Bangun prompt dinamis general-purpose untuk Antigravity AI CLI.
 */
export function buildGeneralPurposePrompt({
  message,
  history = [],
  context,
  attachments = [],
  systemPrompt = '',
  temperature = 0.7,
  regenerate = false,
  variationSeed = null,
}) {
  const temp = normalizeTemperature(temperature);
  const mode = classifyTemperatureMode(temp);
  const cleanSys = String(systemPrompt || '').trim().slice(0, 1500);
  const histLines = (Array.isArray(history) ? history : [])
    .slice(-10)
    .map((m) => {
      const role = m.role === 'user' ? 'User' : 'Asisten';
      const baseText = String(m.text || '').slice(0, 800);
      const attNotes = Array.isArray(m.attachments) && m.attachments.length > 0
        ? m.attachments
            .slice(0, 4)
            .map((a) => {
              const snippet = String(a?.extractedText || '').trim().slice(0, 650);
              return `  [Lampiran "${a?.name || 'file'}"${a?.kind ? ` (${a.kind})` : ''}${snippet ? `: ${snippet}` : ''}]`;
            })
            .join('\n')
        : '';
      return attNotes ? `${role}: ${baseText}\n${attNotes}` : `${role}: ${baseText}`;
    })
    .join('\n');

  const styleDirective =
    mode === 'terukur'
      ? `Mode Terukur (temperature ${temp}): berikan jawaban presisi, ringkas, langsung ke inti, minim basa-basi.`
      : mode === 'kreatif'
        ? `Mode Kreatif-Random (temperature ${temp}): berikan jawaban segar, ekspresif, kaya ide/sudut pandang alternatif, serta hindari frasa template yang kaku.`
        : `Mode Seimbang (temperature ${temp}): berikan jawaban natural, jelas, terstruktur rapi, dan relevan.`;

  const regenDirective = regenerate
    ? `[REGENERASI · variasi #${variationSeed ?? Date.now()}]: Pengguna menekan "Coba Lagi". Susun variasi jawaban yang benar-benar segar dari sisi diksi, sudut pandang, atau format penyajian dibanding respons sebelumnya.`
    : '';

  const attBlock =
    Array.isArray(attachments) && attachments.length > 0
      ? [
          '',
          'FILE YANG DIUNGGAH PENGGUNA (WAJIB DIBACA & DIPAHAMI):',
          ...attachments.flatMap((it, idx) => {
            const meta = [
              it.kind ? String(it.kind).toUpperCase() : '',
              it.size ? `${Math.max(1, Math.round(it.size / 1024))} KB` : '',
            ]
              .filter(Boolean)
              .join(' · ');
            const head = `${idx + 1}. File: "${it.name}"${meta ? ` [${meta}]` : ''}${it.absPath ? ` | Path lokal: "${it.absPath}"` : ''}`;
            return [
              head,
              ...(it.extractedText ? ['```', String(it.extractedText), '```'] : []),
            ];
          }),
          'Instruksi file: Analisis dan jawab berdasarkan isi file di atas secara akurat. Jika konten terpotong atau berupa file gambar/PDF scan yang mencantumkan Path lokal, baca file di Path lokal tersebut terlebih dahulu sebelum menyimpulkan.',
        ].join('\n')
      : '';

  return [
    'Kamu adalah Asisten AI serbaguna (general-purpose) yang bebas, cerdas, dan sangat fleksibel.',
    'Tugas utamamu: ikuti dan penuhi instruksi atau pertanyaan apa pun dari pengguna—baik umum, membaca & menganalisis dokumen/gambar/spreadsheet/kode yang diunggah, brainstorming, penulisan email, coding, terjemahan, roleplay, maupun format output khusus—tanpa membatasi dirimu hanya pada topik aplikasi Kantor AI.',
    'Selalu prioritaskan instruksi kustom sistem dan instruksi spesifik yang disisipkan pengguna di dalam pesannya selama aman.',
    styleDirective,
    regenDirective,
    cleanSys ? `\nINSTRUKSI KHUSUS PENGGUNA (PRIORITAS TINGGI):\n${cleanSys}` : '',
    '',
    'KONTEKS OPSIONAL WORKSPACE SAAT INI (pakai HANYA bila pengguna menanyakan status Kantor AI / PDAM):',
    `- Lantai aktif: ${context?.floorLabel || 'Lantai 1'}`,
    `- Kanban (${context?.floorLabel || 'Kantor AI'}): To Do=${context?.counts?.todo ?? 0}, In Progress=${context?.counts?.inProgress ?? 0}, Review/QA=${context?.counts?.reviewQa ?? 0}, Done=${context?.counts?.done ?? 0}`,
    context?.todoSamples?.length ? `- Sample To Do: ${context.todoSamples.join(' | ')}` : '',
    context?.activeTicket ? `- Task terpilih: ${context.activeTicket}` : '',
    `- Temuan Anomali aktif: ${context?.anomalyTotal ?? 0} kasus`,
    '',
    histLines ? `RIWAYAT PERCAKAPAN SEBELUMNYA:\n${histLines}\n` : '',
    attBlock,
    `PESAN PENGGUNA:\n${message}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Responder fallback dinamis saat Antigravity CLI belum login / tidak tersedia.
 * Menghormati custom systemPrompt, instruksi override di pesan (bahasa Inggris, singkat, tabel, role), serta variasi regenerate.
 */
export function buildFallbackReply(
  message,
  history = [],
  context = {},
  actions = [],
  opts = {},
) {
  const lower = String(message || '').toLowerCase();
  const sysLower = String(opts.systemPrompt || '').toLowerCase();
  const combinedDirectives = `${sysLower} ${lower}`;
  const isEnglish = /\b(english|bahasa inggris|in english|use english)\b/i.test(combinedDirectives);
  const isShort = /\b(singkat|ringkas|pendek|brief|concise|1 kalimat)\b/i.test(combinedDirectives);
  const wantsTable = /\b(tabel|table)\b/i.test(lower);
  const seed = Number(opts.variationSeed || 0) || (opts.regenerate ? Date.now() : 1);
  const variantIdx = Math.abs(seed) % 3;

  if (actions.length > 0 && rawIsCommandOnly(lower)) {
    const names = actions.map((a) => `**${a.label}**`).join(', ');
    if (isEnglish) return `Done! Executed action: ${names}.`;
    const openings = [
      `Siap! Perintah berhasil dijalankan: ${names}.`,
      `Oke, aksi ${names} langsung diaktifkan.`,
      `Sudah dieksekusi: ${names}. Silakan lanjutkan!`,
    ];
    return openings[variantIdx];
  }

  const lastBotMsg = [...(Array.isArray(history) ? history : [])]
    .reverse()
    .find((m) => m?.role === 'assistant' || m?.role === 'bot');
  const prevLower = String(lastBotMsg?.text || '').toLowerCase();
  const isFollowUp =
    /^(lanjut|lanjutkan|jelaskan lagi|detail|maksudnya|contoh|caranya|step|langkah|more|continue)/i.test(lower.trim()) &&
    lower.trim().length < 48;
  const effectiveQuery = isFollowUp && prevLower ? `${lower} ${prevLower}` : lower;

  // Ringkasan Workspace bila ditanya soal Kanban/Anomali
  if (
    /\b(ringkas|ringkasan|status|berapa|daftar|list|rekap|todo|to do|kanban|task|anomali)\b/i.test(effectiveQuery) &&
    !/\b(ide|brainstorm|fitur baru|cara|setup|push|smtp|gmail|kunci|key|email)\b/i.test(effectiveQuery)
  ) {
    const c = context.counts || { total: 0, todo: 0, inProgress: 0, reviewQa: 0, done: 0 };
    if (wantsTable) {
      return [
        isEnglish ? `**Workspace Status (${context.floorLabel}):**` : `**Status ${context.floorLabel}:**`,
        '',
        '| Kategori | Jumlah |',
        '| --- | --- |',
        `| To Do | ${c.todo} |`,
        `| In Progress | ${c.inProgress} |`,
        `| Review / QA | ${c.reviewQa} |`,
        `| Done | ${c.done} |`,
        `| Temuan Anomali | ${context.anomalyTotal ?? 0} |`,
      ].join('\n');
    }
    if (isShort) {
      return isEnglish
        ? `${context.floorLabel}: ${c.todo} To Do, ${c.inProgress} In Progress, ${c.done} Done, ${context.anomalyTotal ?? 0} anomalies.`
        : `${context.floorLabel}: **${c.todo}** To Do, **${c.inProgress}** In Progress, **${c.done}** Done, **${context.anomalyTotal ?? 0}** anomali.`;
    }
    const headers = isEnglish
      ? [`Here is the live snapshot for **${context.floorLabel}**:`, `Current status on **${context.floorLabel}**:`, `Summary for **${context.floorLabel}**:`]
      : [`Berikut status terkini pada **${context.floorLabel}**:`, `Rekap kondisi **${context.floorLabel}** saat ini:`, `Ringkasan antrean di **${context.floorLabel}**:`];
    const lines = [
      headers[variantIdx],
      `- **To Do:** \`${c.todo}\` task`,
      `- **In Progress:** \`${c.inProgress}\` task`,
      `- **Review / QA:** \`${c.reviewQa}\` task`,
      `- **Done:** \`${c.done}\` task`,
      `- **Temuan Anomali:** \`${context.anomalyTotal ?? 0}\` kasus`,
    ];
    if (Array.isArray(context.todoSamples) && context.todoSamples.length > 0) {
      lines.push('', isEnglish ? '**To Do highlights:**' : '**Sample Task To Do:**');
      for (const s of context.todoSamples) lines.push(`- ${s}`);
    }
    return lines.join('\n');
  }

  // Ringkasan file lampiran bila ada file yang diunggah saat AI CLI belum tersambung
  if (Array.isArray(opts.attachments) && opts.attachments.length > 0) {
    const fileLines = opts.attachments.slice(0, 4).map((att) => {
      const preview = String(att.extractedText || '').replace(/\s+/g, ' ').trim().slice(0, 260);
      return `- **${att.name}**${att.kind ? ` (${String(att.kind).toUpperCase()})` : ''}${preview ? `: \`${preview}${String(att.extractedText || '').length > 260 ? '…' : ''}\`` : ''}`;
    });
    const statusNote = context?.aiSignedIn
      ? `Koneksi Antigravity CLI sempat terkendala (${opts.cliReason || 'timeout/busy'}), namun file berikut sudah berhasil dibaca:`
      : 'File sudah berhasil dibaca secara lokal. Hubungkan akun di **Setting → AI & Token** agar AI menganalisis isinya secara menyeluruh:';
    return [statusNote, '', ...fileLines].join('\n');
  }

  // Untuk prompt general-purpose ketika Antigravity OAuth belum aktif / offline
  const customNote = String(opts.systemPrompt || '').trim()
    ? isEnglish
      ? ` *(Active custom instruction noted: "${String(opts.systemPrompt).trim().slice(0, 80)}")*`
      : ` *(Instruksi khusus aktif tercatat: "${String(opts.systemPrompt).trim().slice(0, 80)}")*`
    : '';

  if (isEnglish) {
    return isShort
      ? `AI model CLI is currently not connected — please sign in via **Setting → AI & Token** for full open-ended English responses.${customNote}`
      : [
          `Your request ("_${message.slice(0, 72)}_") requires the **Antigravity AI CLI** engine to generate an open-ended general response.${customNote}`,
          '- Open **Setting → AI & Token** and connect your Google OAuth account so all general brainstorming, coding, email writing, and custom roleplay prompts run live via AI.',
        ].join('\n');
  }

  if (context?.aiSignedIn) {
    return `Koneksi ke model Antigravity CLI sempat terkendala (${opts.cliReason || 'timeout/busy'}).${customNote}\n\nSilakan klik **🔄 Coba Lagi** dalam beberapa detik.`;
  }

  const fallbackBodies = [
    `Saat ini akun **Antigravity CLI** belum terhubung, sehingga mode fallback lokal yang menjawab.${customNote}\n\nAgar saya dapat menjawab bebas semua prompt umum (brainstorming, menulis email, analisis, coding, roleplay, atau format bebas), silakan login OAuth terlebih dahulu di **Setting → AI & Token**.`,
    `Mode AI penuh membutuhkan sesi **Antigravity CLI** yang aktif di **Setting → AI & Token**.${customNote}\n\nSetelah login, kirim ulang atau klik **Coba Lagi** untuk mendapatkan jawaban bebas sesuai instruksi Anda (${opts.temperature ?? 0.7} temperature).`,
    `Koneksi AI CLI belum aktif saat ini.${customNote}\n\nSilakan hubungkan akun di **Setting → AI & Token**, lalu gunakan **Coba Lagi** agar prompt tersebut diproses langsung oleh model AI.`,
  ];
  return isShort ? fallbackBodies[variantIdx].split('\n')[0] : fallbackBodies[variantIdx];
}

function rawIsCommandOnly(lower) {
  return (
    lower.length < 48 &&
    !/\?/.test(lower) &&
    !/\b(apa|kenapa|mengapa|bagaimana|gimana|berapa|jelaskan|ringkas|status|tolong\s+jelaskan|buatkan|tulis)\b/i.test(lower)
  );
}

/**
 * Tentukan profil eksekusi ('fast' | 'full') dan model target chat dari pengaturan Model AI Antigravity.
 */
export function resolveChatModelPlan({ aiSettings = null, aiStore = null } = {}) {
  const speed = String(aiSettings?.executionSpeed || 'auto').toLowerCase();
  const profile = speed === 'full' ? 'full' : 'fast';
  const resolvedProfileModel =
    typeof aiStore?.resolveModelForProfile === 'function'
      ? aiStore.resolveModelForProfile(profile)
      : '';
  const fallbackModel =
    profile === 'full'
      ? aiSettings?.model || ''
      : aiSettings?.fastModel && aiSettings.fastModel !== 'auto'
        ? aiSettings.fastModel
        : '';
  const requestedModel = String(resolvedProfileModel || fallbackModel || '').trim();
  const selection =
    typeof aiStore?.selectExecutionCandidate === 'function'
      ? aiStore.selectExecutionCandidate({ requestedModel, profile })
      : null;
  const candidate = selection?.ok ? selection.target : null;
  return {
    profile,
    requestedModel,
    candidate,
    model: (candidate?.model || requestedModel || '').trim(),
  };
}

/**
 * Jalankan Antigravity CLI dengan mode print & prompt general-purpose.
 */
async function askAntigravityCli(opts) {
  const candidate = opts.candidate || null;
  const agyBin = (candidate?.customBin || '').trim() || resolveAgyBin();
  const prompt = buildGeneralPurposePrompt(opts);
  const profile = opts.profile === 'full' ? 'full' : 'fast';
  const hasAttachments = Array.isArray(opts.attachments) && opts.attachments.length > 0;

  const args = [
    '-p',
    prompt,
    '--disable-slash-commands',
    '--mode',
    process.env.AGY_MODE || 'auto',
    '--output-format',
    'stream-json',
    '--print-timeout',
    hasAttachments ? '55s' : '35s',
  ];
  if (profile === 'fast') {
    args.push('--effort', (process.env.AGY_EFFORT_FAST || 'low').trim());
  } else {
    const effortFull = (process.env.AGY_EFFORT || '').trim();
    if (effortFull) args.push('--effort', effortFull);
  }
  const chosenModel = candidate?.model || opts.requestedModel || opts.context?.aiModel;
  if (chosenModel && String(chosenModel).trim()) {
    args.push('--model', String(chosenModel).trim());
  }

  return new Promise((resolve) => {
    let stdoutBuf = '';
    let streamedDelta = '';
    let finalText = '';
    let stderrText = '';
    let done = false;
    const childEnv = buildCleanCliEnv(process.env);
    if (candidate?.apiKey) childEnv.GEMINI_API_KEY = candidate.apiKey;
    let child;
    try {
      child = spawn(agyBin, args, {
        cwd: process.cwd(),
        env: childEnv,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch {
      return resolve({ ok: false, reason: 'spawn_error' });
    }

    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      if (child?.pid) killPidTree(child.pid).catch(() => undefined);
      resolve({ ok: false, reason: 'timeout' });
    }, hasAttachments ? 58000 : 38000);

    child.stderr?.on('data', (chunk) => {
      if (stderrText.length < 400) stderrText += chunk.toString('utf8');
    });

    child.stdout?.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const ln of lines) {
        const t = ln.trim();
        if (!t.startsWith('{')) continue;
        try {
          const ev = JSON.parse(t);
          const evName = ev.event || ev.type || '';
          if (evName === 'result' && ev.result?.response) {
            finalText = String(ev.result.response).trim();
          } else if (evName === 'step_update' && ev.step_update?.step_type === 'agent_response' && typeof ev.step_update?.text_delta === 'string') {
            streamedDelta += ev.step_update.text_delta;
          } else if (Array.isArray(ev.message?.content)) {
            const parts = ev.message.content
              .filter((b) => b?.type === 'text' && b.text)
              .map((b) => b.text)
              .join('');
            if (parts.trim()) finalText = parts.trim();
          } else if (typeof ev.text === 'string' && ev.text.trim()) {
            finalText += ev.text;
          }
        } catch {
          /* abaikan baris bukan JSON */
        }
      }
    });

    child.on('error', () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ ok: false, reason: 'process_error' });
    });

    child.on('close', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const reply = (finalText || streamedDelta).trim();
      if (code === 0 && reply) resolve({ ok: true, reply });
      else resolve({ ok: false, reason: stderrText.trim().slice(0, 120) || `exit_${code ?? 'unknown'}` });
    });
  });
}

/**
 * Proses pesan Chat Bot Agen AI general-purpose (mendukung custom systemPrompt, temperature, & regenerate).
 */
export async function processAgentChat({
  message = '',
  files = [],
  attachmentsContext = [],
  history = [],
  activeFloor = 1,
  systemPrompt = '',
  temperature = 0.7,
  regenerate = false,
  variationSeed = null,
  rootDir = process.cwd(),
  state = null,
  aiStore = null,
  allowCli = true,
}) {
  const { items: freshAttachments } =
    Array.isArray(files) && files.length > 0
      ? await prepareChatAttachmentsContext(files, rootDir)
      : { items: [] };
  const attachments =
    freshAttachments.length > 0
      ? freshAttachments
      : (Array.isArray(attachmentsContext) ? attachmentsContext : [])
          .slice(0, 6)
          .filter((a) => a && typeof a === 'object' && a.name)
          .map((a) => ({
            id: a.id,
            name: String(a.name),
            mimeType: a.mimeType,
            size: a.size,
            kind: a.kind,
            absPath: a.absPath,
            localPath: a.localPath,
            extractedText: String(a.extractedText || ''),
          }));

  const cleanMsg =
    String(message || '').trim() ||
    (attachments.length > 0 ? 'Tolong baca, pahami, dan jelaskan isi file yang saya lampirkan ini.' : '');
  const normTemp = normalizeTemperature(temperature);
  const actions = attachments.length > 0 ? [] : parseChatActions(cleanMsg, state);
  let aiSettings = aiStore?.get?.() ?? null;
  if (aiStore && !aiSettings?.account?.signedIn && typeof aiStore.getAccountStatus === 'function') {
    const accStatus = await aiStore.getAccountStatus().catch(() => null);
    if (accStatus) aiSettings = { ...(aiSettings || {}), account: accStatus };
  }
  const hasPoolReady = Array.isArray(aiSettings?.accounts) && aiSettings.accounts.some((a) => a && a.enabled !== false);
  const context = buildChatContextSummary({ state, aiSettings, activeFloor });
  if (!context.aiSignedIn && hasPoolReady) {
    context.aiSignedIn = true;
  }
  const plan = resolveChatModelPlan({ aiSettings, aiStore });
  const candidate = plan.candidate;
  const publicAttachments = attachments.map((a) => ({
    id: a.id,
    name: a.name,
    mimeType: a.mimeType,
    size: a.size,
    kind: a.kind,
    absPath: a.absPath,
    localPath: a.localPath,
    extractedText: a.extractedText,
  }));

  if (actions.length > 0 && rawIsCommandOnly(cleanMsg.toLowerCase()) && !regenerate) {
    return {
      ok: true,
      mode: 'action',
      reply: buildFallbackReply(cleanMsg, history, context, actions, {
        systemPrompt,
        temperature: normTemp,
        regenerate,
        variationSeed,
        attachments,
      }),
      actions,
      attachments: publicAttachments,
      temperature: normTemp,
      at: new Date().toISOString(),
    };
  }

  let cliReason = null;
  if (allowCli && context.aiSignedIn) {
    const cli = await askAntigravityCli({
      message: cleanMsg,
      history,
      context,
      attachments,
      candidate,
      profile: plan.profile,
      requestedModel: plan.requestedModel,
      systemPrompt,
      temperature: normTemp,
      regenerate,
      variationSeed,
    });
    if (cli.ok && cli.reply) {
      return {
        ok: true,
        mode: 'ai',
        reply: cli.reply,
        actions,
        attachments: publicAttachments,
        temperature: normTemp,
        at: new Date().toISOString(),
      };
    }
    cliReason = cli.reason || null;
  }

  return {
    ok: true,
    mode: 'assistant',
    reply: buildFallbackReply(cleanMsg, history, context, actions, {
      systemPrompt,
      temperature: normTemp,
      regenerate,
      variationSeed,
      cliReason,
      attachments,
    }),
    actions,
    attachments: publicAttachments,
    temperature: normTemp,
    at: new Date().toISOString(),
  };
}
