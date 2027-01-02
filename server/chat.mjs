import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DAFTAR_GAYA } from '../src/gaya/daftar.ts';
import { evaluateInitialSetup } from '../src/setupChecklist.ts';
import { APP_CATALOG, OWNER_LABEL, STAGE_INFO, findApp, roleKeyForApp, summarizeLatestAnomalies, ticketKanbanColumn } from '../src/workflow.ts';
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

function compactText(raw, maxLen = 220) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

const BASE_AGENT_ROLES = ['pm', 'anomali', 'developer', 'tester', 'techwriter'];
const OFFICE_ROOM_LABELS = ['Ruang PM', 'Ruang Meeting', 'Ruang Kerja', 'Santai & Dapur'];
const getFloorAgentNames = (appKey) =>
  BASE_AGENT_ROLES.map((r) => OWNER_LABEL[roleKeyForApp(r, appKey)] || r).join(', ');

/**
 * Pengetahuan terverifikasi mengenai arsitektur, fitur, menu, dan aturan Kantor AI.
 */
export const KANTOR_AI_KNOWLEDGE_DOC = [
  'IDENTITAS: Kantor AI 3D (PT Aurora Tekno Global · IT Consultant & Financial Technology) — Maintenance Aplikasi PDAM Tirta Sukapura.',
  'ARSITEKTUR 2 LANTAI & 10 AGEN:',
  ...APP_CATALOG.map(
    (app) =>
      `- Lantai ${app.floor} (${app.nama}): Agen [${getFloorAgentNames(app.key)}], MCP DB Read-Only \`${app.mcpDb}\`, Knowledge \`${app.knowledgeFile}\` — ${app.ringkasanKnowledge} Modul: ${app.modulUtama.slice(0, 3).join('; ')}.`,
  ),
  `- Zona 3D per lantai: ${OFFICE_ROOM_LABELS.join(', ')}. Klik papan tulis 3D "KANBAN BOARD" membuka Kanban Board.`,
  `- ${DAFTAR_GAYA.length} Gaya 3D (pemilih di pojok kanan bawah sebelah kiri widget Agen AI): ${DAFTAR_GAYA.map((g) => g.id).join(', ')}.`,
  'FITUR & ALUR UTAMA:',
  '1. Pemilih Lantai (kiri atas): `Lt. 1 · Inventori`, `Lt. 2 · Akuntansi`, `Semua`, indikator status Key Lantai & jam WIB (Asia/Jakarta).',
  '2. Panel Kiri: `Temuan Anomali` (audit DB harian otomatis 09:00 WIB atau manual `Cek Anomali`; tombol `Sorot 3D` memfokuskan kamera ke meja actor Anomali) & `Mission Board` (ringkasan & filter Masuk/Progress/Selesai).',
  '3. Kanban Board: 4 kolom (`To Do`, `In Progress`, `Review / QA`, `Done`), badge menghitung task `To Do`, tombol `+ Buat Task` (deskripsi, checklist, lampiran PDF/Word/Excel/teks/gambar), komentar Write-Back Amora, & sinkronisasi Amora REST API tiap 5 detik.',
  '4. Maintenance PDAM (panel kanan): Menampilkan task terpilih, checklist selektif (`is_done = 0`), `Eksekusi AI` (alur 10 langkah: `intake_pm` -> `pm_clarify` [klarifikasi bila kurang jelas] -> `mapping_pm` -> `dev_work` [branch baru `feat/amr-...` + read-only DB MCP] -> `qa_test`/`qa_rework` -> `tech_doc` -> `pm_approve` -> `done`), `Terminal / Chat AI Live`, dan modal `Diff Kode` (`Push Branch` per lantai ke origin & `Hapus Worktree`; merge ke `development`/`production` dilakukan manual oleh operator).',
  '5. Notifikasi & Email SMTP: Pusat `Notifikasi` di kanan atas (task baru Amora, suara ping, notifikasi browser, `Tandai dibaca`, `Clear`, & kotak `Setup Awal Wajib` + tombol `Lengkapi` bila lantai aktif belum lengkap), floating toast kanan atas, serta email otomatis `nodemailer` tiap 09:00 WIB (Temuan Anomali) & saat Task Selesai menuju dashboard.',
  '6. Pengaturan Awal Wajib Per Lantai: 4 poin (`Token JWT Amora`, `Kredensial Git Push`, `Koneksi MCP DB`, `Notifikasi Email SMTP & Penerima`) dievaluasi per lantai aktif (`Lt. 1`, `Lt. 2`, `Semua`); otomatis tidak tampil pada lantai yang sudah lengkap.',
  '7. Menu Setting Kantor AI (4 Tab): `AI & Token` (OAuth Antigravity, Pool Multi-Akun Auto-Swap saat 429/kuota habis, Model AI & Fast-Track, Limit Token Harian & Pengeluaran per Task), `Koneksi` (Tes Koneksi, JWT Amora per lantai, GIT_USERNAME/GIT_TOKEN per lantai, Penerima Email Global/Lt.1/Lt.2, Server SMTP `nodemailer`), `Skills` (custom skill `.md`), dan `Knowledge` (`knowledge/README.md`, `inventori.md`, `akuntansi.md`).',
  '8. Keamanan & Kunci: Login `AuthGate` + tombol `Kunci` di kanan bawah, `Key Lantai 1` & `Key Lantai 2` terpisah (membuka eksekusi AI, + Buat Task, upload lampiran, Cek Anomali, & Push Git lantai tsb), database SQLite WAL & enkripsi AES-256-GCM.',
  '9. Mode CEO 3D (First-Person & Third-Person Walkthrough): Klik tombol `Mode CEO` (atau perintah chat) untuk masuk sebagai karakter CEO ke dalam kantor 3D, berjalan dengan WASD / Panah / Virtual D-Pad, melihat sekitar dengan drag/pointer-lock, menaiki tangga sisi timur menuju Lantai 2, berganti sudut pandang First-Person <-> Third-Person [V], serta berinteraksi [E] atau klik langsung dengan aktor-aktor maupun Papan Tulis Kanban.',
].join('\n');

function detectMentionedFloor(text) {
  const lower = String(text || '').toLowerCase();
  if (/\b(semua lantai|seluruh lantai|kedua lantai|all floor|lt\.?\s*1\s*(&|dan)\s*2)\b/i.test(lower)) return 'all';
  const hasF2 = /\b(lantai\s*(?:2|dua)|lt\.?\s*(?:2|dua)|akuntansi|aksara)\b/i.test(lower);
  const hasF1 = /\b(lantai\s*(?:1|satu)|lt\.?\s*(?:1|satu)|inventori|simentor)\b/i.test(lower);
  if (hasF1 && hasF2) return 'all';
  if (hasF2) return 2;
  if (hasF1) return 1;
  // 6. Daftar perintah Chat Bot untuk mengendalikan seluruh menu & fitur Kantor AI
  if (/\b(perintah|command|bisa apa|buka apa|menu apa|bantuan|help|kendali)\b/i.test(lower)) {
    return [
      '**Daftar Perintah Menu & Fitur Kantor AI di Chat Bot:**',
      '- **Tema & Gaya 3D:** *"Ganti tema hologram"*, *"Pakai gaya pecel lele"*, *"Ubah ke balok kayu"*, *"Buka daftar gaya"*',
      '- **Navigasi Lantai & Kamera:** *"Pindah ke lantai 2"*, *"Semua lantai"*, *"Sorot anomali lantai 1"*, *"Lihat seluruh kantor"*',
      '- **Kanban & Task:** *"Buka Kanban"*, *"Buat task baru"*, *"Buka komentar AMR-119"*, *"Buka diff kode AMR-119"*',
      '- **Maintenance & Eksekusi:** *"Buka Maintenance PDAM"*, *"Eksekusi AMR-119"*, *"Hentikan eksekusi"*, *"Cek anomali sekarang"*',
      '- **Setting & Koneksi:** *"Buka Setting AI"*, *"Buka Setting Koneksi"*, *"Buka Setting Skills"*, *"Buka Setting Knowledge"*, *"Tes koneksi"*, *"Buka pengaturan awal wajib"*',
      '- **Panel, Notifikasi & Agen:** *"Buka Mission Board selesai"*, *"Buka Notifikasi"*, *"Tandai notifikasi dibaca"*, *"Matikan suara ping"*, *"Buka profil Developer"*, *"Tutup semua panel"*',
    ].join('\n');
  }

  return null;
}

const GAYA_ALIASES = {
  asli: ['asli', 'default', 'bawaan', 'standar', 'semula'],
  clay: ['clay', 'plastisin', 'tanah liat'],
  felt: ['felt', 'flanel', 'kain wol', 'wol'],
  voxel: ['voxel', 'piksel', 'pixel', 'minecraft', 'kotak-kotak'],
  vinyl: ['vinyl', 'chibi', 'mainan vinyl', 'permen'],
  diorama: ['diorama', 'miniatur', 'tilt-shift'],
  kayu: ['kayu', 'balok kayu', 'wood'],
  stickman: ['stickman', 'stick man', 'gambar garis'],
  pulau: ['pulau', 'pulau melayang'],
  toko: ['toko', 'toko di trotoar', 'trotoar'],
  menara: ['menara', 'menara neon', 'neon'],
  taman: ['taman', 'paviliun', 'paviliun taman'],
  gedung30: ['gedung30', 'gedung 30', '30 lantai'],
  hologram: ['hologram', 'hologram malam', 'blueprint', 'futuristik'],
  angkringan: ['angkringan', 'angkringan malam'],
  pecellele: ['pecellele', 'pecel lele', 'warung tenda'],
  bakso: ['bakso', 'gerobak bakso'],
};

function matchGayaFromText(lower) {
  for (const g of DAFTAR_GAYA) {
    if (lower.includes(g.id.toLowerCase()) || lower.includes(g.nama.toLowerCase())) {
      return g;
    }
    const aliases = GAYA_ALIASES[g.id] || [];
    if (aliases.some((alias) => new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower))) {
      return g;
    }
  }
  return null;
}

const AGENT_ROLE_ALIASES = [
  { key: 'pm', patterns: [/\bpm\s*akuntansi\b/i, /\bproject\s*manager\b/i, /\bpm\b/i] },
  { key: 'anomali', patterns: [/\banomali\s*akuntansi\b/i, /\banomali\b/i] },
  { key: 'developer', patterns: [/\bdev(eloper)?\s*akuntansi\b/i, /\bdev(eloper)?\b/i] },
  { key: 'tester', patterns: [/\btester\s*akuntansi\b/i, /\bqa\b/i, /\btester\b/i] },
  { key: 'techwriter', patterns: [/\btech(?:nical)?\s*writer(?:\s*akuntansi)?\b/i] },
];

function matchAgentKeyFromText(lower) {
  const asksFloor2 = /\b(lantai\s*(?:2|dua)|lt\.?\s*(?:2|dua)|akuntansi)\b/i.test(lower);
  const asksFloor1 = /\b(lantai\s*(?:1|satu)|lt\.?\s*(?:1|satu)|inventori)\b/i.test(lower);
  if (/\bpm\s*akuntansi\b/i.test(lower)) return { key: 'pm_ak', label: 'PM Akuntansi' };
  if (/\banomali\s*akuntansi\b/i.test(lower)) return { key: 'anomali_ak', label: 'Anomali Akuntansi' };
  if (/\bdev(?:eloper)?\s*akuntansi\b/i.test(lower)) return { key: 'developer_ak', label: 'Dev Akuntansi' };
  if (/\btester\s*akuntansi\b/i.test(lower)) return { key: 'tester_ak', label: 'Tester Akuntansi' };
  if (/\btech(?:nical)?\s*writer\s*akuntansi\b/i.test(lower)) return { key: 'techwriter_ak', label: 'Tech Writer Akuntansi' };
  for (const r of AGENT_ROLE_ALIASES) {
    if (r.patterns.some((re) => re.test(lower))) {
      const resolved = asksFloor2 && !asksFloor1 ? `${r.key}_ak` : r.key;
      return { key: resolved, label: OWNER_LABEL[resolved] || r.key };
    }
  }
  return null;
}

/**
 * Deteksi perintah aksi UI Kantor AI eksplisit untuk seluruh menu, modal, panel, tab, tema, & fitur.
 */
export function parseChatActions(message, state = null) {
  const raw = String(message || '').trim();
  const lower = raw.toLowerCase();
  const actions = [];

  if (!lower) return actions;
  const isQuestionOrDraft =
    /\?$/.test(lower) ||
    /\b(cara|bagaimana|gimana|apa|apa saja|siapa|kenapa|mengapa|kapan|dimana|di mana|fitur|fungsi|kegunaan|maksud|status|sebutkan|rangkum|contoh|jelaskan|tulis|daftar perintah|bantuan|buatkan\s+(email|contoh|tabel|artikel|daftar|ringkasan))\b/i.test(
      lower,
    );
  if (isQuestionOrDraft) return actions;

  // Tutup seluruh panel/modal sekaligus
  if (/\b(tutup|bersihkan)\s+(semua\s+)?(modal|panel|jendela|layar)\b/i.test(lower)) {
    actions.push({ type: 'close_all_panels', label: 'Tutup Semua Panel' });
    return actions;
  }

  // Kunci dashboard / logout sesi
  if (/^(tolong\s+)?(kunci\s+dashboard|lock\s+dashboard|logout\s+dashboard|keluar\s+akun)\s*$/i.test(lower)) {
    actions.push({ type: 'lock_dashboard', label: 'Kunci Dashboard' });
    return actions;
  }

  // Pindah lantai (Lt.1, Lt.2, Semua)
  if (/\b(semua lantai|seluruh lantai|all floor|tampilkan semua)\b/i.test(lower)) {
    actions.push({ type: 'switch_floor', floor: 'all', label: 'Semua Lantai' });
  } else if (
    /\b(lantai\s*(?:2|dua)|lt\.?\s*(?:2|dua)|akuntansi)\b/i.test(lower) &&
    /\b(pindah|buka|lihat|fokus|tampilkan|ganti|ke|masuk)\b/i.test(lower) &&
    !/\b(agen|actor|profil|kartu|anomali|task|tiket)\b/i.test(lower)
  ) {
    actions.push({ type: 'switch_floor', floor: 2, label: 'Lt. 2 · Akuntansi' });
  } else if (
    /\b(lantai\s*(?:1|satu)|lt\.?\s*(?:1|satu)|inventori)\b/i.test(lower) &&
    /\b(pindah|buka|lihat|fokus|tampilkan|ganti|ke|masuk)\b/i.test(lower) &&
    !/\b(agen|actor|profil|kartu|anomali|task|tiket)\b/i.test(lower)
  ) {
    actions.push({ type: 'switch_floor', floor: 1, label: 'Lt. 1 · Inventori' });
  }

  // Tiket AMR-xxx (pilih / buka diff / buka komentar / eksekusi)
  const ticketMatch = raw.match(/\b(AMR-\d+)\b/i);
  const matchedTicket =
    ticketMatch && state?.tickets
      ? state.tickets.find((t) => String(t.id).toUpperCase() === ticketMatch[1].toUpperCase()) ?? null
      : null;

  if (/\b(buka|lihat|tampilkan)\s+(kode\s+)?diff(\s+kode)?\b/i.test(lower) || /\bdiff\s+kode\b/i.test(lower)) {
    actions.push({
      type: 'open_diff',
      ...(matchedTicket ? { ticketId: matchedTicket.id } : {}),
      label: matchedTicket ? `Diff Kode (${matchedTicket.id})` : 'Buka Diff Kode',
    });
  } else if (/\b(buka|lihat|tampilkan)\s+komentar(\s+amora)?\b/i.test(lower)) {
    actions.push({
      type: 'open_comment',
      ...(matchedTicket ? { ticketId: matchedTicket.id } : {}),
      label: matchedTicket ? `Komentar (${matchedTicket.id})` : 'Buka Komentar Amora',
    });
  } else if (/\b(hentikan|stop|batalkan)\s+(eksekusi(\s+ai)?|ai)\b/i.test(lower)) {
    actions.push({ type: 'stop_execution', label: 'Hentikan Eksekusi AI' });
  } else if (/\b(eksekusi|jalankan|kerjakan|run)\b/i.test(lower) && (matchedTicket || /\b(task|tiket|ai)\b/i.test(lower)) && !/\banomali\b/i.test(lower)) {
    actions.push({
      type: 'execute_ticket',
      ...(matchedTicket ? { ticketId: matchedTicket.id } : {}),
      label: matchedTicket ? `Eksekusi ${matchedTicket.id}` : 'Eksekusi Task Aktif',
    });
  } else if (matchedTicket && /\b(pilih|buka|lihat|fokus|select)\b/i.test(lower)) {
    actions.push({ type: 'select_ticket', ticketId: matchedTicket.id, label: `Pilih ${matchedTicket.id}` });
  }

  // Kanban Board & + Buat Task Baru
  if (/\b(buat\s+task|tambah\s+task|task\s+baru)\b/i.test(lower)) {
    actions.push({ type: 'open_create_task', label: '+ Buat Task Baru' });
  } else if (/\btutup\s+(papan\s+)?kanban(\s+board)?\b/i.test(lower)) {
    actions.push({ type: 'close_kanban', label: 'Tutup Kanban Board' });
  } else if (/\b(buka|tampilkan|lihat)\s+(papan\s+)?kanban(\s+board)?\b/i.test(lower)) {
    actions.push({ type: 'open_kanban', label: 'Buka Kanban Board' });
  }

  // Tes Koneksi & Setting 4 Tab (AI & Token, Koneksi, Skills, Knowledge)
  if (/\b(tes|uji|periksa)\s+koneksi\b/i.test(lower)) {
    actions.push({ type: 'test_connections', label: 'Tes Koneksi Worker/Amora/MCP' });
  } else if (/\btutup\s+(menu\s+|halaman\s+|modal\s+)?(setting|pengaturan)\b/i.test(lower)) {
    actions.push({ type: 'close_setting', label: 'Tutup Setting' });
  } else if (
    /\b(buka|tampilkan|lihat|masuk|ke|atur|setting|kelola)\b/i.test(lower) &&
    (/\b(menu\s+|halaman\s+|modal\s+)?(setting|pengaturan)\b/i.test(lower) ||
      /\b(tab\s+)?(koneksi|skills?|knowledge|ai\s*&?\s*token|kuota\s*token|akun\s*antigravity|smtp|email\s*notif|jwt|git\s*(push|token))\b/i.test(lower))
  ) {
    let tab = 'ai';
    if (/\b(koneksi|smtp|email|jwt|git|amora|mcp)\b/i.test(lower)) tab = 'koneksi';
    else if (/\bskills?\b/i.test(lower)) tab = 'skills';
    else if (/\bknowledge\b/i.test(lower)) tab = 'knowledge';
    actions.push({ type: 'open_setting', tab, label: `Buka Setting (${tab})` });
  }

  // Pengaturan Awal Wajib Modal
  if (/\btutup\s+(pengaturan\s+awal|setup\s+awal|checklist\s+setup)\b/i.test(lower)) {
    actions.push({ type: 'close_setup_modal', label: 'Tutup Pengaturan Awal Wajib' });
  } else if (/\b(buka|tampilkan|lihat)\s+(pengaturan\s+awal|setup\s+awal|checklist\s+setup)(\s+wajib)?\b/i.test(lower)) {
    actions.push({ type: 'open_setup_modal', label: 'Buka Pengaturan Awal Wajib' });
  }

  // Maintenance PDAM Panel
  if (/\btutup\s+(panel\s+)?maintenance(\s+pdam)?\b/i.test(lower)) {
    actions.push({ type: 'close_maintenance', label: 'Tutup Maintenance PDAM' });
  } else if (/\b(buka|tampilkan|lihat)\s+(panel\s+)?maintenance(\s+pdam)?\b/i.test(lower)) {
    actions.push({ type: 'open_maintenance', label: 'Buka Maintenance PDAM' });
  }

  // Anomali Panel, Sorot 3D, Reset Kamera, Audit Anomali
  if (/\b(reset\s+kamera|lihat\s+seluruh\s+kantor|kamera\s+utama|keluar\s+fokus)\b/i.test(lower)) {
    actions.push({ type: 'reset_camera', label: 'Lihat Seluruh Kantor' });
  } else if (/\b(sorot|fokus|zoom)\b.*\banomali\b/i.test(lower)) {
    const fl = detectMentionedFloor(lower);
    actions.push({
      type: 'focus_anomaly',
      ...(fl === 1 || fl === 2 ? { floor: fl } : {}),
      label: 'Sorot Meja Anomali',
    });
  } else if (/\b(jalankan|cek|mulai)\s+(audit\s+)?anomali(\s+sekarang)?\b/i.test(lower)) {
    const fl = detectMentionedFloor(lower);
    const appKey = fl === 2 ? 'akuntansi' : 'inventori';
    actions.push({ type: 'trigger_anomaly', appKey, label: `Cek Anomali (${appKey})` });
  } else if (/\btutup\s+(panel\s+)?(temuan\s+)?anomali\b/i.test(lower)) {
    actions.push({ type: 'close_anomaly_panel', label: 'Tutup Panel Temuan Anomali' });
  } else if (/\b(buka|lihat)\s+(panel\s+)?(temuan\s+)?anomali\b/i.test(lower)) {
    const fl = detectMentionedFloor(lower);
    actions.push({
      type: 'open_anomaly_panel',
      ...(fl === 1 || fl === 2 ? { floor: fl } : {}),
      label: 'Buka Panel Temuan Anomali',
    });
  }

  // Mission Board Panel & Filter
  if (/\btutup\s+(panel\s+)?mission\s*board\b/i.test(lower)) {
    actions.push({ type: 'close_mission_board', label: 'Tutup Mission Board' });
  } else if (/\b(buka|lihat|tampilkan|filter)\s+(panel\s+)?mission\s*board\b/i.test(lower)) {
    let missionFilter;
    if (/\bmasuk\b/i.test(lower)) missionFilter = 'masuk';
    else if (/\bprogress\b/i.test(lower)) missionFilter = 'progress';
    else if (/\bselesai\b/i.test(lower)) missionFilter = 'selesai';
    else if (/\bsemua\b/i.test(lower)) missionFilter = 'all';
    actions.push({
      type: 'open_mission_board',
      ...(missionFilter ? { missionFilter } : {}),
      label: missionFilter ? `Mission Board (${missionFilter})` : 'Buka Mission Board',
    });
  }

  // Pusat Notifikasi & Suara Ping
  if (/\btandai\s+(semua\s+)?notifikasi(\s+sudah)?\s+(di)?baca\b/i.test(lower)) {
    actions.push({ type: 'mark_notif_read', label: 'Tandai Notifikasi Dibaca' });
  } else if (/\b(clear|hapus|bersihkan)\s+(riwayat\s+)?notifikasi\b/i.test(lower)) {
    actions.push({ type: 'clear_notif', label: 'Bersihkan Notifikasi' });
  } else if (/\b(matikan|nonaktifkan|mute)\s+(suara\s+)?(ping|notifikasi)\b/i.test(lower)) {
    actions.push({ type: 'toggle_notif_sound', enabled: false, label: 'Matikan Suara Ping' });
  } else if (/\b(nyalakan|aktifkan|hidupkan)\s+(suara\s+)?(ping|notifikasi)\b/i.test(lower)) {
    actions.push({ type: 'toggle_notif_sound', enabled: true, label: 'Aktifkan Suara Ping' });
  } else if (/\btutup\s+(menu\s+|panel\s+)?notifikasi\b/i.test(lower)) {
    actions.push({ type: 'close_notif', label: 'Tutup Menu Notifikasi' });
  } else if (/\b(buka|tampilkan|lihat)\s+(menu\s+|panel\s+)?notifikasi\b/i.test(lower)) {
    actions.push({ type: 'open_notif', label: 'Buka Menu Notifikasi' });
  }

  // Kartu Detail Agen 3D
  if (/\btutup\s+(kartu|profil|detail)\s+(agen|actor)\b/i.test(lower)) {
    actions.push({ type: 'close_agent', label: 'Tutup Kartu Agen' });
  } else if (/\b(buka|lihat|tampilkan|fokus)\s+((kartu|profil|detail|laporan)\s+)?(agen|actor)?\b/i.test(lower) && !/\b(kanan|kiri|gaya|tema|setting|kanban|notif|anomali|maintenance|mission|diff|komentar|setup)\b/i.test(lower)) {
    const ag = matchAgentKeyFromText(lower);
    if (ag) {
      actions.push({ type: 'open_agent', agentKey: ag.key, label: `Profil Agen: ${ag.label}` });
    }
  }

  // Mode CEO 3D (Walkthrough First-Person & Third-Person)
  if (/\b(keluar|tutup|nonaktifkan|matikan|hentikan)\s+(mode\s+)?ceo\b/i.test(lower)) {
    actions.push({ type: 'exit_ceo_mode', label: 'Keluar Mode CEO 3D' });
  } else if (
    /\b(masuk|buka|aktifkan|mulai|jalan[- ]?jalan)\b.*\b(mode\s+ceo|kantor\s*3d|sebagai\s+ceo)\b/i.test(lower) ||
    /\bmode\s+ceo\b/i.test(lower)
  ) {
    const view = /\bfirst[- ]?person|orang\s+pertama|fps\b/i.test(lower)
      ? 'first'
      : /\bthird[- ]?person|orang\s+ketiga\b/i.test(lower)
        ? 'third'
        : undefined;
    actions.push({
      type: 'enter_ceo_mode',
      ...(view ? { ceoView: view } : {}),
      label: view === 'first' ? 'Mode CEO (First-Person)' : view === 'third' ? 'Mode CEO (Third-Person)' : 'Masuk Mode CEO 3D',
    });
  } else if (/\b(kamera|tampilan|ubah|ganti|pakai|set)\b.*\b(first[- ]?person|orang\s+pertama|fps)\b/i.test(lower) || /^(first[- ]?person|fps)$/i.test(lower)) {
    actions.push({ type: 'set_ceo_view', ceoView: 'first', label: 'Kamera First-Person' });
  } else if (/\b(kamera|tampilan|ubah|ganti|pakai|set)\b.*\b(third[- ]?person|orang\s+ketiga)\b/i.test(lower) || /^third[- ]?person$/i.test(lower)) {
    actions.push({ type: 'set_ceo_view', ceoView: 'third', label: 'Kamera Third-Person' });
  }

  // Pemilih Gaya / Tema 3D (17 Gaya + Menu Gaya)
  const matchedGaya = matchGayaFromText(lower);
  if (
    matchedGaya &&
    /\b(ganti|ubah|pakai|gunakan|set|pilih|aktifkan|tampilkan|beralih|switch|jadikan|tema|gaya|tampilan|suasana)\b/i.test(
      lower,
    )
  ) {
    actions.push({ type: 'switch_gaya', gayaId: matchedGaya.id, label: `Gaya: ${matchedGaya.nama}` });
  } else if (/\btutup\s+(daftar\s+|menu\s+|pilihan\s+)?(tema|gaya)(\s+3d)?\b/i.test(lower)) {
    actions.push({ type: 'close_gaya_menu', label: 'Tutup Daftar Gaya 3D' });
  } else if (/\b(buka|tampilkan|lihat|pilih)\s+(daftar\s+|menu\s+|pilihan\s+)?(tema|gaya)(\s+3d)?\b/i.test(lower)) {
    actions.push({ type: 'open_gaya_menu', label: 'Buka Daftar Gaya 3D' });
  }

  return actions;
}

const VALID_SETTING_TABS = new Set(['ai', 'koneksi', 'skills', 'knowledge']);
const VALID_GAYA_IDS = new Set(DAFTAR_GAYA.map((g) => g.id));

/**
 * Ekstrak & validasi marker aksi `[KANTOR_ACTION:type|param]` opsional yang dikirim AI CLI.
 */
export function extractAiEmittedActions(rawReply, state = null) {
  const actions = [];
  const cleanReply = String(rawReply || '')
    .replace(/\[KANTOR_ACTION:([a-z0-9_]+)(?:\|([^\]]*))?\]/gi, (_full, rawType, rawParam) => {
      const type = String(rawType || '').trim().toLowerCase();
      const param = String(rawParam || '').trim();
      if (type === 'switch_gaya' && VALID_GAYA_IDS.has(param)) {
        const g = DAFTAR_GAYA.find((x) => x.id === param);
        if (g) actions.push({ type: 'switch_gaya', gayaId: g.id, label: `Gaya: ${g.nama}` });
      } else if (type === 'open_setting') {
        const tab = VALID_SETTING_TABS.has(param) ? param : 'ai';
        actions.push({ type: 'open_setting', tab, label: `Buka Setting (${tab})` });
      } else if (type === 'switch_floor') {
        const fl = param === '2' ? 2 : param === 'all' ? 'all' : 1;
        actions.push({ type: 'switch_floor', floor: fl, label: fl === 'all' ? 'Semua Lantai' : `Lt. ${fl}` });
      } else if (
        ['open_kanban', 'close_kanban', 'open_create_task', 'close_setting', 'test_connections', 'open_maintenance', 'close_maintenance', 'open_anomaly_panel', 'close_anomaly_panel', 'reset_camera', 'open_mission_board', 'close_mission_board', 'open_gaya_menu', 'close_gaya_menu', 'open_notif', 'close_notif', 'mark_notif_read', 'open_setup_modal', 'close_all_panels', 'stop_execution', 'exit_ceo_mode'].includes(type)
      ) {
        actions.push({ type, label: type.replace(/_/g, ' ') });
      } else if (type === 'enter_ceo_mode' || type === 'set_ceo_view') {
        const ceoView = param === 'first' ? 'first' : param === 'third' ? 'third' : undefined;
        actions.push({ type, ...(ceoView ? { ceoView } : {}), label: ceoView ? `Mode CEO (${ceoView})` : 'Mode CEO 3D' });
      } else if (type === 'focus_anomaly') {
        const fl = param === '2' ? 2 : param === '1' ? 1 : undefined;
        actions.push({ type: 'focus_anomaly', ...(fl ? { floor: fl } : {}), label: 'Sorot Meja Anomali' });
      } else if ((type === 'open_diff' || type === 'open_comment' || type === 'select_ticket' || type === 'execute_ticket') && param) {
        const found = state?.tickets?.find((t) => String(t.id).toUpperCase() === param.toUpperCase());
        if (found) actions.push({ type, ticketId: found.id, label: `${type} (${found.id})` });
      } else if (type === 'open_agent' && OWNER_LABEL[param]) {
        actions.push({ type: 'open_agent', agentKey: param, label: `Profil Agen: ${OWNER_LABEL[param]}` });
      }
      return '';
    })
    .trim();
  return { reply: cleanReply, actions };
}

/**
 * Ringkasan status Kantor AI lengkap (aman tanpa kredensial rahasia) sebagai konteks bagi Agen AI.
 */
export function buildChatContextSummary({
  state = null,
  aiSettings = null,
  activeFloor = 1,
  integrations = null,
  floorAccess = null,
  execution = null,
  skills = null,
  knowledgeDocs = null,
} = {}) {
  const floorNum = activeFloor === 2 ? 2 : activeFloor === 'all' ? 'all' : 1;
  const tickets = Array.isArray(state?.tickets) ? state.tickets : [];
  const scopedTickets =
    floorNum === 'all' ? tickets : tickets.filter((tk) => findApp(tk.appKey).floor === floorNum);

  const runningId = execution?.status === 'running' ? execution.runningTicketId : null;
  const todo = scopedTickets.filter((tk) => ticketKanbanColumn(tk, runningId) === 'todo');
  const inProgress = scopedTickets.filter((tk) => ticketKanbanColumn(tk, runningId) === 'in_progress');
  const reviewQa = scopedTickets.filter((tk) => ticketKanbanColumn(tk, runningId) === 'review_qa');
  const done = scopedTickets.filter((tk) => ticketKanbanColumn(tk, runningId) === 'done');

  const anomalies = Array.isArray(state?.anomalies) ? state.anomalies : [];
  const anomScoped = summarizeLatestAnomalies(anomalies, floorNum);
  const anomFloor1 = summarizeLatestAnomalies(anomalies, 1);
  const anomFloor2 = summarizeLatestAnomalies(anomalies, 2);
  const mapLatestAnom = (a, countsMap) => {
    const app = findApp(a.appKey);
    return {
      id: a.id,
      appKey: app.key,
      appName: app.nama,
      floor: app.floor,
      count: Number(a.count) || 0,
      reportedAt: a.reportedAt,
      reportedDate: a.reportedDate,
      auditRuns: countsMap[app.key] || 1,
      details: Array.isArray(a.details)
        ? a.details.slice(0, 10).map((d) => ({
            judul: d.judul,
            jumlah: Number(d.jumlah) || 0,
            tabel: d.tabel,
            tingkat: d.tingkat,
          }))
        : [],
    };
  };
  const anomalyTotal = anomScoped.totalCount;

  const activeTicketObj = state?.activeTicketId
    ? tickets.find((t) => t.id === state.activeTicketId) ?? null
    : null;
  const activeTicketSummary = activeTicketObj
    ? {
        id: activeTicketObj.id,
        title: activeTicketObj.title,
        stage: activeTicketObj.stage,
        stageLabel: STAGE_INFO[activeTicketObj.stage]?.title || activeTicketObj.stage,
        floor: findApp(activeTicketObj.appKey).floor,
        appName: findApp(activeTicketObj.appKey).nama,
        devBranch: activeTicketObj.devBranch || null,
        hasDbQuery: Boolean(activeTicketObj.dbQuery),
        dbQuery: activeTicketObj.dbQuery || null,
        checklistDone: Array.isArray(activeTicketObj.checklist)
          ? activeTicketObj.checklist.filter((c) => c.done).length
          : 0,
        checklistTotal: Array.isArray(activeTicketObj.checklist) ? activeTicketObj.checklist.length : 0,
      }
    : null;

  const setupEval = integrations ? evaluateInitialSetup(integrations, floorNum) : null;
  const setupAllEval = integrations ? evaluateInitialSetup(integrations, 'all') : null;

  const f1Access = floorAccess?.floors?.['1'] || null;
  const f2Access = floorAccess?.floors?.['2'] || null;

  const skillsList = Array.isArray(skills) ? skills : [];
  const activeSkills = skillsList.filter((s) => s && s.enabled !== false);

  const docsList = Array.isArray(knowledgeDocs) ? knowledgeDocs : [];
  const cleanKnowledge = docsList.slice(0, 6).map((d) => ({
    appKey: d.appKey,
    file: d.file,
    title: d.title,
    excerpt: compactText(String(d.content || '').replace(/```[\s\S]*?```/g, ' '), 240),
  }));

  const formatSample = (t) =>
    `${t.id} [${STAGE_INFO[t.stage]?.title || t.stage} · ${findApp(t.appKey).nama}]: ${compactText(t.title, 70)}`;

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
    todoSamples: todo.slice(0, 5).map(formatSample),
    inProgressSamples: inProgress.slice(0, 4).map(formatSample),
    reviewQaSamples: reviewQa.slice(0, 4).map(formatSample),
    doneSamples: done.slice(0, 3).map(formatSample),
    activeTicket: activeTicketSummary
      ? `${activeTicketSummary.id} [${activeTicketSummary.stageLabel} · Lt.${activeTicketSummary.floor}] — ${activeTicketSummary.title}`
      : null,
    activeTicketDetail: activeTicketSummary,
    execution: execution
      ? {
          status: execution.status || 'idle',
          runningTicketId: execution.runningTicketId || null,
          lastTicketId: execution.lastTicketId || null,
          currentAction: execution.currentAction || null,
        }
      : null,
    anomalies: anomScoped.latestByApp.map((a) => mapLatestAnom(a, anomScoped.auditCountByApp)),
    anomalyTotal,
    anomalyAuditCount: anomScoped.scopedAll.length,
    anomaliesByFloor: {
      1: {
        totalCount: anomFloor1.totalCount,
        auditCount: anomFloor1.scopedAll.length,
        latest: anomFloor1.latestByApp.map((a) => mapLatestAnom(a, anomFloor1.auditCountByApp)),
      },
      2: {
        totalCount: anomFloor2.totalCount,
        auditCount: anomFloor2.scopedAll.length,
        latest: anomFloor2.latestByApp.map((a) => mapLatestAnom(a, anomFloor2.auditCountByApp)),
      },
    },
    aiSignedIn: Boolean(aiSettings?.account?.signedIn),
    aiAccountEmail: aiSettings?.account?.email || null,
    aiModel: aiSettings?.model || 'Default CLI (Otomatis)',
    executionSpeed: aiSettings?.executionSpeed || 'auto',
    fastModel: aiSettings?.fastModel || 'auto',
    dailyTokens: Number(aiSettings?.daily?.totalTokens || 0),
    tokenBudget: Number(aiSettings?.tokenBudget || 1_000_000),
    autoSwapEnabled: Boolean(aiSettings?.autoSwap?.enabled),
    connections: integrations
      ? {
          amoraMode: integrations.amora?.mode || 'none',
          amoraLt1Ok: Boolean(
            (integrations.amora?.mode === 'mcp' && integrations.amora?.configured) ||
              (integrations.amora?.floors?.['1']?.configured && !integrations.amora?.floors?.['1']?.tokenMeta?.expired),
          ),
          amoraLt2Ok: Boolean(
            (integrations.amora?.mode === 'mcp' && integrations.amora?.configured) ||
              (integrations.amora?.floors?.['2']?.configured && !integrations.amora?.floors?.['2']?.tokenMeta?.expired),
          ),
          amoraLt1Expired: Boolean(integrations.amora?.floors?.['1']?.tokenMeta?.expired),
          amoraLt2Expired: Boolean(integrations.amora?.floors?.['2']?.tokenMeta?.expired),
          writeBackLt1: Boolean(integrations.amora?.floors?.['1']?.writeBackEnabled),
          writeBackLt2: Boolean(integrations.amora?.floors?.['2']?.writeBackEnabled),
          gitLt1Ok: Boolean(integrations.git?.floors?.['1']?.configured),
          gitLt1User: integrations.git?.floors?.['1']?.username || null,
          gitLt2Ok: Boolean(integrations.git?.floors?.['2']?.configured),
          gitLt2User: integrations.git?.floors?.['2']?.username || null,
          mcpLt1Ok: Boolean(integrations.mcp?.http?.configured),
          mcpLt1Db: integrations.mcp?.http?.database || 'db_inventori_sukapura',
          mcpLt2Ok: Boolean(integrations.mcp?.akuntansi?.configured),
          mcpLt2Db: integrations.mcp?.akuntansi?.database || 'db_accis_sukapura_tasik',
          emailEnabled: Boolean(integrations.email?.enabled),
          emailSmtpOk: Boolean(integrations.email?.smtpConfigured),
          emailHost: integrations.email?.host || null,
          emailAnyRecipient: Boolean(integrations.email?.anyRecipientConfigured),
        }
      : null,
    floorAccess: floorAccess
      ? {
          anyRequired: Boolean(floorAccess.anyRequired),
          lt1Required: Boolean(f1Access?.required),
          lt1Locked: Boolean(f1Access?.required && !f1Access?.unlocked),
          lt1Operator: f1Access?.operator || null,
          lt2Required: Boolean(f2Access?.required),
          lt2Locked: Boolean(f2Access?.required && !f2Access?.unlocked),
          lt2Operator: f2Access?.operator || null,
        }
      : null,
    setupStatus: setupEval
      ? {
          scopedAllReady: setupEval.allReady,
          doneCount: setupEval.doneCount,
          totalCount: setupEval.totalCount,
          missingSummary: setupEval.incompleteFloors
            .map((fl) => `${fl.shortLabel}: ${fl.missingItems.map((m) => m.title).join(', ')}`)
            .join(' | '),
          allLt1Ready: setupAllEval?.floors?.find((f) => f.floor === 1)?.allReady ?? true,
          allLt2Ready: setupAllEval?.floors?.find((f) => f.floor === 2)?.allReady ?? true,
        }
      : null,
    skills: {
      total: skillsList.length || Number(integrations?.skills?.count || 0),
      activeCount: activeSkills.length || Number(integrations?.skills?.activeCount || 0),
      activeItems: activeSkills.slice(0, 6).map((s) => ({
        id: s.id,
        name: s.name,
        description: compactText(s.description, 100),
        roles: s.roles,
      })),
    },
    knowledgeDocs: cleanKnowledge,
  };
}

/**
 * Bangun prompt dinamis general-purpose yang dibekali pengetahuan utuh & kondisi live Kantor AI.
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

  const conn = context?.connections;
  const fa = context?.floorAccess;
  const st = context?.setupStatus;
  const exec = context?.execution;

  const liveLines = [
    `- Lantai aktif di UI: ${context?.floorLabel || 'Lantai 1 · Inventori'}`,
    `- Kanban (${context?.floorLabel || 'Kantor AI'}): To Do=${context?.counts?.todo ?? 0}, In Progress=${context?.counts?.inProgress ?? 0}, Review/QA=${context?.counts?.reviewQa ?? 0}, Done=${context?.counts?.done ?? 0} (Total=${context?.counts?.total ?? 0})`,
    context?.todoSamples?.length ? `- Sample To Do: ${context.todoSamples.join(' | ')}` : '',
    context?.inProgressSamples?.length ? `- Sample In Progress: ${context.inProgressSamples.join(' | ')}` : '',
    context?.reviewQaSamples?.length ? `- Sample Review/QA: ${context.reviewQaSamples.join(' | ')}` : '',
    context?.activeTicket ? `- Task terpilih di Maintenance PDAM: ${context.activeTicket}` : '- Task terpilih di Maintenance PDAM: belum ada',
    exec ? `- Worker Eksekusi AI: ${exec.status}${exec.runningTicketId ? ` (menjalankan ${exec.runningTicketId}${exec.currentAction ? `: ${exec.currentAction}` : ''})` : ''}` : '',
    `- Temuan Anomali aktif (${context?.floorLabel || 'Kantor AI'} — dihitung 1x dari audit terbaru per aplikasi, BUKAN menjumlahkan audit berulang): ${context?.anomalyTotal ?? 0} kasus${
      Array.isArray(context?.anomalies) && context.anomalies.length
        ? ` (${context.anomalies
            .map(
              (a) =>
                `Lt.${a.floor || 1} ${a.appName}: ${a.count} kasus [${a.id || 'audit'} ${a.reportedDate || ''} ${a.reportedAt || ''} WIB${a.auditRuns > 1 ? `, ${a.auditRuns}x cek audit` : ''}]`,
            )
            .join('; ')})`
        : ''
    }`,
    ...(context?.anomaliesByFloor
      ? [
          `- Ringkasan Anomali per Lantai (audit terbaru): Lt.1 Inventori=${context.anomaliesByFloor[1]?.totalCount ?? 0} kasus (${context.anomaliesByFloor[1]?.auditCount ?? 0}x riwayat audit) · Lt.2 Akuntansi=${context.anomaliesByFloor[2]?.totalCount ?? 0} kasus (${context.anomaliesByFloor[2]?.auditCount ?? 0}x riwayat audit)`,
          ...[1, 2].flatMap((fl) =>
            (context.anomaliesByFloor[fl]?.latest || []).flatMap((a) =>
              a.details?.length
                ? [
                    `  * Detail audit terbaru Lt.${fl} ${a.appName} (${a.id}, ${a.reportedDate || ''} ${a.reportedAt || ''} WIB): ${a.details
                      .filter((d) => d.jumlah > 0)
                      .slice(0, 6)
                      .map((d) => `${d.judul} (${d.jumlah})`)
                      .join(', ') || '0 temuan positif'}`,
                  ]
                : [],
            ),
          ),
        ]
      : []),
    `- Akun Antigravity AI: ${context?.aiSignedIn ? `Terhubung (${context.aiAccountEmail || 'OAuth aktif'})` : 'Belum Login'} · Model: ${context?.aiModel || 'Default CLI'} · Speed: ${context?.executionSpeed || 'auto'} · Auto-Swap: ${context?.autoSwapEnabled ? 'ON' : 'OFF'} · Token hari ini: ${Number(context?.dailyTokens || 0).toLocaleString('id-ID')}/${Number(context?.tokenBudget || 1000000).toLocaleString('id-ID')}`,
    conn
      ? `- Status Koneksi: Amora(mode=${conn.amoraMode}, Lt.1=${conn.amoraLt1Ok ? 'Aktif' : conn.amoraLt1Expired ? 'Kedaluwarsa' : 'Belum diisi'}, Lt.2=${conn.amoraLt2Ok ? 'Aktif' : conn.amoraLt2Expired ? 'Kedaluwarsa' : 'Belum diisi'}), Git Push(Lt.1=${conn.gitLt1Ok ? 'Siap' : 'Belum'}, Lt.2=${conn.gitLt2Ok ? 'Siap' : 'Belum'}), MCP DB(Lt.1=${conn.mcpLt1Ok ? conn.mcpLt1Db : 'Belum'}, Lt.2=${conn.mcpLt2Ok ? conn.mcpLt2Db : 'Belum'}), Email SMTP(${conn.emailEnabled && conn.emailSmtpOk && conn.emailAnyRecipient ? `Aktif · ${conn.emailHost || 'SMTP'}` : !conn.emailEnabled ? 'Nonaktif' : !conn.emailSmtpOk ? 'SMTP belum lengkap' : 'Penerima belum diisi'})`
      : '',
    fa
      ? `- Key Akses Lantai: Lt.1=${fa.lt1Required ? (fa.lt1Locked ? 'TERKUNCI' : `Terbuka${fa.lt1Operator ? ` (${fa.lt1Operator})` : ''}`) : 'Tidak dikunci'}, Lt.2=${fa.lt2Required ? (fa.lt2Locked ? 'TERKUNCI' : `Terbuka${fa.lt2Operator ? ` (${fa.lt2Operator})` : ''}`) : 'Tidak dikunci'}`
      : '',
    st
      ? `- Pengaturan Awal Wajib (${context?.floorLabel || 'Lantai aktif'}): ${st.scopedAllReady ? 'Lengkap (tidak ada peringatan)' : `Belum lengkap (${st.doneCount}/${st.totalCount} siap · kurang: ${st.missingSummary})`}`
      : '',
    context?.skills
      ? `- Custom Skills: ${context.skills.activeCount} aktif dari ${context.skills.total} total${context.skills.activeItems?.length ? ` (${context.skills.activeItems.map((s) => s.name).join(', ')})` : ''}`
      : '',
    Array.isArray(context?.knowledgeDocs) && context.knowledgeDocs.length > 0
      ? `- Knowledge Base:\n${context.knowledgeDocs.map((k) => `  * ${k.file} (${k.title}): ${k.excerpt}`).join('\n')}`
      : '',
  ].filter(Boolean);

  return [
    'Kamu adalah Asisten Agen AI resmi yang tertanam di aplikasi **Kantor AI 3D** sekaligus asisten general-purpose yang bebas, cerdas, dan sangat fleksibel.',
    'Tugas utamamu:',
    '1. Jika pengguna memberi prompt umum/bebas (brainstorming, menulis email, analisis, coding, tanya jawab umum, roleplay, terjemahan, atau menganalisis file unggahan), penuhi langsung secara kreatif dan akurat.',
    '2. Jika pengguna bertanya tentang aplikasi **Kantor AI** (fitur, menu, tab Setting, alur kerja Maintenance PDAM, Kanban, Amora, Git Push, Key Lantai, Pengaturan Awal Wajib, Notifikasi, Email SMTP, Anomali MCP, Skills, Knowledge Inventori/Akuntansi, Gaya 3D, atau kendala/status saat ini), WAJIB menjawab secara akurat berdasarkan PENGETAHUAN KANTOR AI & KONDISI LIVE di bawah ini. Jangan pernah mengarang menu atau status yang tidak ada.',
    '3. Jika pengguna memerintahkan membuka/menutup/mengubah menu, tab, tema Gaya 3D, lantai, panel, atau aksi UI secara tidak langsung/konversasional, sertakan marker di akhir respons (maks 2 marker) menggunakan format tepat `[KANTOR_ACTION:type]` atau `[KANTOR_ACTION:type|param]` — contoh: `[KANTOR_ACTION:switch_gaya|hologram]`, `[KANTOR_ACTION:open_setting|koneksi]`, `[KANTOR_ACTION:open_kanban]`, `[KANTOR_ACTION:open_create_task]`, `[KANTOR_ACTION:open_maintenance]`, `[KANTOR_ACTION:open_notif]`, `[KANTOR_ACTION:open_gaya_menu]`, `[KANTOR_ACTION:open_agent|developer]`, `[KANTOR_ACTION:switch_floor|2]`, `[KANTOR_ACTION:focus_anomaly|1]`, `[KANTOR_ACTION:test_connections]`, `[KANTOR_ACTION:close_all_panels]`. JANGAN emit marker bila pengguna sekadar bertanya/minta penjelasan.',
    '4. Selalu prioritaskan instruksi kustom sistem dan instruksi spesifik dari pesan pengguna selama aman.',
    styleDirective,
    regenDirective,
    cleanSys ? `\nINSTRUKSI KHUSUS PENGGUNA (PRIORITAS TINGGI):\n${cleanSys}` : '',
    '',
    'PENGETAHUAN LENGKAP APLIKASI KANTOR AI:',
    KANTOR_AI_KNOWLEDGE_DOC,
    '',
    'KONDISI LIVE WORKSPACE KANTOR AI SAAT INI (AMAN, TANPA KREDENSIAL RAHASIA):',
    ...liveLines,
    '',
    histLines ? `RIWAYAT PERCAKAPAN SEBELUMNYA:\n${histLines}\n` : '',
    attBlock,
    `PESAN PENGGUNA:\n${message}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function formatConnectionsSummaryMarkdown(context, isEnglish) {
  const c = context?.connections;
  if (!c) {
    return isEnglish
      ? 'Connection details are only available when running through the backend worker (`/api/chat`).'
      : 'Detail status koneksi hanya tersedia saat terhubung ke backend worker.';
  }
  const am1 = c.amoraLt1Ok ? (isEnglish ? 'Active' : 'Aktif') : c.amoraLt1Expired ? (isEnglish ? 'Expired' : 'Kedaluwarsa') : isEnglish ? 'Not set' : 'Belum diisi';
  const am2 = c.amoraLt2Ok ? (isEnglish ? 'Active' : 'Aktif') : c.amoraLt2Expired ? (isEnglish ? 'Expired' : 'Kedaluwarsa') : isEnglish ? 'Not set' : 'Belum diisi';
  const git1 = c.gitLt1Ok ? `${isEnglish ? 'Ready' : 'Siap'}${c.gitLt1User ? ` (${c.gitLt1User})` : ''}` : isEnglish ? 'Not set' : 'Belum diisi';
  const git2 = c.gitLt2Ok ? `${isEnglish ? 'Ready' : 'Siap'}${c.gitLt2User ? ` (${c.gitLt2User})` : ''}` : isEnglish ? 'Not set' : 'Belum diisi';
  const mcp1 = c.mcpLt1Ok ? `Siap (${c.mcpLt1Db})` : isEnglish ? 'Not set' : 'Belum disetel';
  const mcp2 = c.mcpLt2Ok ? `Siap (${c.mcpLt2Db})` : isEnglish ? 'Not set' : 'Belum disetel';
  const mail = !c.emailEnabled
    ? isEnglish ? 'Disabled' : 'Nonaktif'
    : !c.emailSmtpOk
      ? isEnglish ? 'SMTP incomplete' : 'SMTP belum lengkap'
      : !c.emailAnyRecipient
        ? isEnglish ? 'No recipient' : 'Penerima belum diisi'
        : `Aktif (${c.emailHost || 'SMTP'})`;
  const fa = context?.floorAccess;
  const keyText = fa
    ? `Lt.1 ${fa.lt1Locked ? 'Terkunci' : 'Terbuka'}, Lt.2 ${fa.lt2Locked ? 'Terkunci' : 'Terbuka'}`
    : 'Default';

  return [
    isEnglish ? '**Live Integration & Connection Status:**' : '**Status Koneksi & Integrasi Kantor AI Saat Ini:**',
    `- **Token JWT Amora (${c.amoraMode.toUpperCase()}):** Lt.1 \`${am1}\` · Lt.2 \`${am2}\``,
    `- **Kredensial Git Push:** Lt.1 \`${git1}\` · Lt.2 \`${git2}\``,
    `- **Koneksi MCP Database (Read-Only):** Lt.1 \`${mcp1}\` · Lt.2 \`${mcp2}\``,
    `- **Notifikasi Email SMTP (09:00 WIB & Task Selesai):** \`${mail}\``,
    `- **Key Akses Lantai:** ${keyText}`,
    context?.setupStatus
      ? `- **Pengaturan Awal Wajib (${context.floorLabel}):** ${context.setupStatus.scopedAllReady ? 'Lengkap' : `Belum lengkap (${context.setupStatus.missingSummary})`}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildKantorAiFallbackKnowledgeAnswer(lower, context, { isEnglish, isShort, wantsTable, variantIdx }) {
  const c = context.counts || { total: 0, todo: 0, inProgress: 0, reviewQa: 0, done: 0 };

  // 1. Masalah terkunci / tidak bisa eksekusi / tombol disabled
  if (/\b(kenapa|mengapa|tidak bisa|gagal|terkunci|lock|disabled|mati|tombol)\b/i.test(lower) && /\b(eksekusi|buat task|upload|push|anomali|reset|jwt|kunci|key)\b/i.test(lower)) {
    const reasons = [];
    if (!context.aiSignedIn) {
      reasons.push('- **Akun Antigravity AI belum login**: Buka **Setting → AI & Token** lalu hubungkan Google OAuth.');
    }
    if (context.floorAccess?.lt1Locked) {
      reasons.push('- **Key Lantai 1 masih terkunci**: Buka panel **Maintenance PDAM** atau **Kanban** di Lantai 1 lalu masukkan Key Lantai 1.');
    }
    if (context.floorAccess?.lt2Locked) {
      reasons.push('- **Key Lantai 2 masih terkunci**: Buka panel **Maintenance PDAM** atau **Kanban** di Lantai 2 lalu masukkan Key Lantai 2.');
    }
    if (context.execution?.status === 'running' && context.execution?.runningTicketId) {
      reasons.push(`- **Eksekutor sedang berjalan**: Task \`${context.execution.runningTicketId}\` masih diproses; task lain menunggu antrean sampai selesai.`);
    }
    if (context.setupStatus && !context.setupStatus.scopedAllReady) {
      reasons.push(`- **Setup Awal Wajib (${context.floorLabel}) belum lengkap**: ${context.setupStatus.missingSummary}.`);
    }
    if (reasons.length === 0) {
      reasons.push('- Seluruh syarat eksekusi pada lantai aktif saat ini **terbuka & siap**. Pastikan task yang dipilih belum berstatus `Done` atau `pm_clarify` (butuh klarifikasi dulu).');
    }
    return [
      `**Pemeriksaan Kendala Akses/Eksekusi (${context.floorLabel}):**`,
      ...reasons,
    ].join('\n');
  }

  // 2. Pertanyaan status koneksi, JWT, Git, SMTP, Email, Pengaturan Awal Wajib
  if (/\b(koneksi|jwt|amora|git|smtp|email|pengaturan awal|setup wajib|lengkapi)\b/i.test(lower)) {
    const connBlock = formatConnectionsSummaryMarkdown(context, isEnglish);
    if (/\b(cara|isi|setting|atur|fungsi|maksud|bagaimana|gimana|apa)\b/i.test(lower)) {
      return [
        connBlock,
        '',
        '**Panduan Singkat Setting → Koneksi:**',
        '- **Token JWT Amora** (per lantai): Mengambil daftar task PDAM & mengirim komentar **Write-Back** ke Amora tiap 5 detik.',
        '- **Kredensial Git Push** (`GIT_USERNAME` & `GIT_TOKEN` per lantai): Dipakai tombol `Push Branch` (`feat/amr-...`) di modal **Diff Kode**; merge ke `development`/`production` tetap manual.',
        '- **Penerima Email & Server SMTP (`nodemailer`)**: Mengirim laporan **Temuan Anomali** harian pukul `09:00 WIB` dan notifikasi **Task Selesai** (tautan dashboard `https://kantor.aurora-ai-rnd.web.id`).',
        '- **Pengaturan Awal Wajib**: Mengevaluasi kelengkapan 4 komponen per lantai dan otomatis hilang pada lantai yang sudah lengkap.',
      ].join('\n');
    }
    return isShort ? connBlock.split('\n').slice(0, 3).join(' ') : connBlock;
  }

  // 3. Pertanyaan Skills atau Knowledge Base
  if (/\b(skills?|knowledge|sim?entor|aksara|phalcon|codebase|arsitektur)\b/i.test(lower)) {
    const skillInfo = context.skills?.activeCount
      ? `Skills aktif (${context.skills.activeCount}/${context.skills.total}): ${context.skills.activeItems.map((s) => `**${s.name}**`).join(', ')}.`
      : 'Belum ada custom skill aktif di tab **Setting → Skills**.';
    const knInfo = Array.isArray(context.knowledgeDocs) && context.knowledgeDocs.length > 0
      ? context.knowledgeDocs.map((k) => `- \`${k.file}\` — **${k.title}**: ${k.excerpt}`).join('\n')
      : '- Lantai 1: `knowledge/inventori.md` (`SIMENTOR`, PHP 8.4 + Phalcon 5)\n- Lantai 2: `knowledge/akuntansi.md` (`AKSARA`, PHP 8.4 + Phalcon 5 + Phoenix Bootstrap 5)';
    return [
      `**Knowledge Base & Custom Skills Kantor AI:**`,
      `- ${skillInfo}`,
      knInfo,
    ].join('\n');
  }

  // 4. Pertanyaan Agen, Lantai, Ruangan, Gaya 3D
  if (/\b(agen|actor|karyawan|lantai|ruang|ruangan|gaya|tema|3d|hologram)\b/i.test(lower)) {
    const l1 = getFloorAgentNames('inventori');
    const l2 = getFloorAgentNames('akuntansi');
    return [
      '**Struktur Kantor AI 3D (PT Aurora Tekno Global):**',
      `- **Lantai 1 · Inventori (SIMENTOR):** 5 agen (${l1}) · DB \`db_inventori_sukapura\`.`,
      `- **Lantai 2 · Akuntansi (AKSARA):** 5 agen (${l2}) · DB \`db_accis_sukapura_tasik\`.`,
      `- **Zona 3D:** ${OFFICE_ROOM_LABELS.join(', ')} + papan tulis 3D **KANBAN BOARD** yang dapat diklik.`,
      `- **Gaya 3D (${DAFTAR_GAYA.length} pilihan):** ${DAFTAR_GAYA.map((g) => g.nama).join(', ')}.`,
    ].join('\n');
  }

  // 5. Pertanyaan Alur Kerja / Maintenance PDAM / Kanban / Diff Kode / Gaya Kerja
  if (/\b(alur|workflow|maintenance|cara kerja|kanban|diff|worktree|fitur|panduan|kantor ai)\b/i.test(lower)) {
    if (wantsTable) {
      return [
        '**Ringkasan Fitur Utama Kantor AI:**',
        '',
        '| Modul / Menu | Fungsi Utama |',
        '| --- | --- |',
        '| **Kanban Board** | 4 kolom (`To Do`, `In Progress`, `Review / QA`, `Done`), `+ Buat Task` + lampiran, Komentar Amora Write-Back |',
        '| **Maintenance PDAM** | Alur 10 langkah (`PM → Dev → QA → Tech Writer`), Key Akses per lantai, Terminal AI Live, `Diff Kode` & `Push Branch` |',
        '| **Temuan Anomali** | Audit DB MCP Read-Only tiap `09:00 WIB` atau manual `Cek Anomali`, + tombol `Sorot 3D` ke meja Anomali |',
        '| **Notifikasi & Email** | Alert task baru real-time (5 dtk), suara ping, browser notif, email anomali `09:00 WIB` & task selesai via SMTP |',
        '| **Setting Kantor AI** | 4 tab: `AI & Token` (OAuth/Pool/Kuota), `Koneksi` (Amora/Git/MCP/Email), `Skills`, & `Knowledge` |',
      ].join('\n');
    }
    const headers = [
      '**Alur Kerja & Fitur Utama Kantor AI 3D:**',
      '**Gambaran Lengkap Aplikasi Kantor AI:**',
      '**Panduan Fitur & Pipeline Kantor AI:**',
    ];
    return [
      headers[variantIdx],
      '- **Kanban Board**: Sinkron task Amora tiap `5 detik` (`To Do`, `In Progress`, `Review / QA`, `Done`) + buat task manual & unggah lampiran (`PDF`, `DOCX`, `XLSX`, teks, gambar) + komentar Write-Back.',
      '- **Maintenance PDAM**: Pilih task → buka Key lantai → jalankan **`Eksekusi AI`** (alur `PM` analisis → `Developer` di branch baru `feat/amr-...` + read-only DB MCP → `Tester` QA → `Technical Writer` laporan).',
      '- **Diff Kode**: Review perubahan per file, **`Push Branch`** per lantai ke origin, atau **`Hapus Worktree`** setelah selesai.',
      '- **Temuan Anomali & Email**: Audit DB otomatis tiap **09:00 WIB**, sorot kamera 3D ke meja Anomali, dan kirim ringkasan via SMTP.',
      `- **Status ${context.floorLabel} saat ini**: \`${c.todo}\` To Do · \`${c.inProgress}\` In Progress · \`${c.reviewQa}\` Review/QA · \`${c.done}\` Done · \`${context.anomalyTotal ?? 0}\` Anomali.`,
    ].join('\n');
  }

  // 6. Daftar perintah Chat Bot untuk mengendalikan seluruh menu & fitur Kantor AI
  if (/\b(perintah|command|bisa apa|buka apa|menu apa|bantuan|help|kendali)\b/i.test(lower)) {
    return [
      '**Daftar Perintah Menu & Fitur Kantor AI di Chat Bot:**',
      '- **Tema & Gaya 3D:** *"Ganti tema hologram"*, *"Pakai gaya pecel lele"*, *"Ubah ke balok kayu"*, *"Buka daftar gaya"*',
      '- **Navigasi Lantai & Kamera:** *"Pindah ke lantai 2"*, *"Semua lantai"*, *"Sorot anomali lantai 1"*, *"Lihat seluruh kantor"*',
      '- **Kanban & Task:** *"Buka Kanban"*, *"Buat task baru"*, *"Buka komentar AMR-119"*, *"Buka diff kode AMR-119"*',
      '- **Maintenance & Eksekusi:** *"Buka Maintenance PDAM"*, *"Eksekusi AMR-119"*, *"Hentikan eksekusi"*, *"Cek anomali sekarang"*',
      '- **Setting & Koneksi:** *"Buka Setting AI"*, *"Buka Setting Koneksi"*, *"Buka Setting Skills"*, *"Buka Setting Knowledge"*, *"Tes koneksi"*, *"Buka pengaturan awal wajib"*',
      '- **Panel, Notifikasi & Agen:** *"Buka Mission Board selesai"*, *"Buka Notifikasi"*, *"Tandai notifikasi dibaca"*, *"Matikan suara ping"*, *"Buka profil Developer"*, *"Tutup semua panel"*',
    ].join('\n');
  }

  return null;
}

/**
 * Responder fallback dinamis saat Antigravity CLI belum login / tidak tersedia.
 * Membekali fallback dengan pengetahuan nyata Kantor AI serta menghormati custom systemPrompt, format tabel, & bahasa.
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

  // Fokus pertanyaan khusus Temuan Anomali (menghitung 1x dari audit terbaru per aplikasi, tidak menggandakan riwayat audit)
  if (
    /\banomali\b/i.test(effectiveQuery) &&
    !/\b(todo|to do|kanban|task|buatkan|cara|apa fungsi|fitur|alur|workflow|push|smtp|gmail|kunci|key)\b/i.test(
      effectiveQuery,
    )
  ) {
    const targetFl = detectMentionedFloor(effectiveQuery) ?? context.activeFloor ?? 1;
    let floorTotal = context.anomalyTotal ?? 0;
    let targetLabel = context.floorLabel || 'Lantai 1 · Inventori';
    let entries = Array.isArray(context.anomalies) ? context.anomalies : [];

    if (targetFl === 1 && context.anomaliesByFloor?.[1]) {
      floorTotal = context.anomaliesByFloor[1].totalCount;
      targetLabel = 'Lantai 1 · Inventori';
      entries = context.anomaliesByFloor[1].latest || [];
    } else if (targetFl === 2 && context.anomaliesByFloor?.[2]) {
      floorTotal = context.anomaliesByFloor[2].totalCount;
      targetLabel = 'Lantai 2 · Akuntansi';
      entries = context.anomaliesByFloor[2].latest || [];
    } else if (targetFl === 'all' && context.anomaliesByFloor) {
      floorTotal = (context.anomaliesByFloor[1]?.totalCount ?? 0) + (context.anomaliesByFloor[2]?.totalCount ?? 0);
      targetLabel = 'Semua Lantai';
      entries = [...(context.anomaliesByFloor[1]?.latest || []), ...(context.anomaliesByFloor[2]?.latest || [])];
    }

    if (entries.length === 0) {
      return isEnglish
        ? `No anomaly audit results have been recorded yet for **${targetLabel}**. Run **Cek Anomali** to query the read-only MCP database.`
        : `Belum ada data hasil audit anomali pada **${targetLabel}**. Jalankan **Cek Anomali** untuk memeriksa database via MCP Read-Only.`;
    }

    if (isShort) {
      const noteRuns = entries.some((e) => (e.auditRuns || 1) > 1)
        ? isEnglish
          ? ' (latest audit per app, deduplicated)'
          : ' (audit terbaru per aplikasi, tidak digandakan)'
        : '';
      return isEnglish
        ? `${targetLabel}: **${floorTotal}** active anomaly cases${noteRuns}.`
        : `Temuan Anomali **${targetLabel}**: **${floorTotal} kasus**${noteRuns}.`;
    }

    const lines = [
      isEnglish
        ? `**Active Anomaly Findings (${targetLabel}):** \`${floorTotal}\` cases *(counted once from the latest audit per app)*`
        : `**Temuan Anomali Aktif (${targetLabel}):** \`${floorTotal}\` kasus *(dihitung 1× dari audit terbaru, tidak menjumlahkan riwayat cek ulang)*`,
    ];

    for (const a of entries) {
      const runSuffix =
        a.auditRuns > 1
          ? isEnglish
            ? ` · ${a.auditRuns} audit runs recorded`
            : ` · riwayat ${a.auditRuns}× audit`
          : '';
      lines.push(
        `- **${a.appName} (${a.id || 'Audit'} · ${a.reportedDate || ''} ${a.reportedAt || ''} WIB${runSuffix}):** \`${a.count}\` kasus`,
      );
      const positives = (a.details || []).filter((d) => d.jumlah > 0);
      if (positives.length > 0) {
        for (const d of positives.slice(0, 6)) {
          lines.push(`  - ${d.judul}: \`${d.jumlah} data\``);
        }
      } else {
        lines.push(isEnglish ? '  - Database clean (0 anomalies).' : '  - Database aman (0 temuan).');
      }
    }
    return lines.join('\n');
  }

  // Ringkasan Workspace bila ditanya soal status Kanban/Anomali/koneksi
  if (
    /\b(ringkas|ringkasan|status|berapa|daftar|list|rekap|todo|to do|kanban|task|anomali)\b/i.test(effectiveQuery) &&
    !/\b(ide|brainstorm|fitur baru|cara kerja|alur|cara|setup|push|smtp|gmail|kunci|key)\b/i.test(effectiveQuery)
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
    if (context.activeTicket) {
      lines.push(`- **Task aktif:** ${context.activeTicket}`);
    }
    if (Array.isArray(context.todoSamples) && context.todoSamples.length > 0) {
      lines.push('', isEnglish ? '**To Do highlights:**' : '**Sample Task To Do:**');
      for (const s of context.todoSamples) lines.push(`- ${s}`);
    }
    if (Array.isArray(context.inProgressSamples) && context.inProgressSamples.length > 0) {
      lines.push('', isEnglish ? '**In Progress highlights:**' : '**Sedang Dikerjakan:**');
      for (const s of context.inProgressSamples) lines.push(`- ${s}`);
    }
    return lines.join('\n');
  }

  // Pengetahuan Kantor AI & troubleshooting tanpa bergantung CLI online
  const kantorReply = buildKantorAiFallbackKnowledgeAnswer(effectiveQuery, context, {
    isEnglish,
    isShort,
    wantsTable,
    variantIdx,
  });
  if (kantorReply) return kantorReply;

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
    return `Koneksi ke model Antigravity CLI sempat terkendala (${opts.cliReason || 'timeout/busy'}).${customNote}\n\nSilakan klik **Coba Lagi** dalam beberapa detik.`;
  }

  const fallbackBodies = [
    `Saat ini akun **Antigravity CLI** belum terhubung, sehingga mode fallback lokal yang menjawab.${customNote}\n\nUntuk pertanyaan seputar fitur/status Kantor AI sudah bisa langsung dijawab; untuk prompt bebas (brainstorming, email, coding, roleplay), login OAuth dulu di **Setting → AI & Token**.`,
    `Mode AI bebas membutuhkan sesi **Antigravity CLI** aktif di **Setting → AI & Token**.${customNote}\n\nSetelah login, klik **Coba Lagi** agar prompt umum Anda diproses langsung oleh model AI.`,
    `Koneksi AI CLI belum aktif saat ini.${customNote}\n\nAnda tetap bisa bertanya tentang status & fitur Kantor AI, atau hubungkan akun di **Setting → AI & Token** untuk percakapan bebas.`,
  ];
  return isShort ? fallbackBodies[variantIdx].split('\n')[0] : fallbackBodies[variantIdx];
}

function rawIsCommandOnly(lower) {
  return (
    lower.length < 110 &&
    !/\?/.test(lower) &&
    !/\b(apa|siapa|kenapa|mengapa|bagaimana|gimana|berapa|jelaskan|fitur|fungsi|ringkas|status|temuan|tolong\s+jelaskan|buatkan|tulis)\b/i.test(lower)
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
 * Proses pesan Chat Bot Agen AI general-purpose (dilengkapi pengetahuan & konteks live Kantor AI).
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
  integrations = null,
  floorAccess = null,
  execution = null,
  skills = null,
  knowledgeDocs = null,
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
  const context = buildChatContextSummary({
    state,
    aiSettings,
    activeFloor,
    integrations,
    floorAccess,
    execution,
    skills,
    knowledgeDocs,
  });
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
      const parsedAi = extractAiEmittedActions(cli.reply, state);
      const mergedActions = [...actions];
      for (const a of parsedAi.actions) {
        if (!mergedActions.some((ex) => ex.type === a.type && ex.tab === a.tab && ex.floor === a.floor && ex.gayaId === a.gayaId && ex.ticketId === a.ticketId)) {
          mergedActions.push(a);
        }
      }
      return {
        ok: true,
        mode: 'ai',
        reply: parsedAi.reply || cli.reply,
        actions: mergedActions,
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
