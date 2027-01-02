/**
 * Mesin alur kerja Maintenance Aplikasi PDAM (10 langkah):
 * 1. Intake WA/Amora -> PM
 * 2. Mapping PDAM & Aplikasi oleh PM
 * 3. Perintah PM -> Developer
 * 4-5. Knowledge aplikasi (.md) & eksekusi Developer
 * 6-7. Pengecekan Tester + loop perbaikan ke Developer bila ada bug
 * 8. Dokumentasi & laporan Technical Writter -> PM
 * 9. Auto-approve & penyelesaian daftar task oleh PM
 * 10. Audit harian Anomali pukul 09:00 -> laporan ke PM
 */
import type { DeskState } from './office';

export type TicketSource = 'whatsapp_amora' | 'amora' | 'rustrak';
export type TicketKind = 'request' | 'bug' | 'error';
export type WorkflowStage =
  | 'intake_pm'
  | 'pm_clarify'
  | 'mapping_pm'
  | 'dev_work'
  | 'qa_test'
  | 'qa_rework'
  | 'tech_doc'
  | 'pm_approve'
  | 'done';
export type MergeStatus = 'none' | 'branch_created' | 'ready_for_merge' | 'merged_dev' | 'merged_prod';
export type ActorDeskPhase = 'idle' | 'walking_to_desk' | 'settling' | 'ready';

export interface AppCatalogItem {
  key: string;
  floor: 1 | 2;
  nama: string;
  knowledgeFile: string;
  repoPath: string;
  gitRepo: string;
  mcpDb: string;
  ready?: boolean;
  modulUtama: string[];
  tabelKunci: string[];
  ringkasanKnowledge: string;
}

export interface TicketClarification {
  question: string;
  answer: string;
  at: string;
  kind?: 'clarify' | 'followup';
}

export interface TaskChecklistItem {
  id?: string;
  text: string;
  done: boolean;
}

export interface TicketAttachment {
  id?: string;
  name: string;
  url?: string;
  localPath?: string;
  mimeType?: string;
  size?: number;
  source?: string;
}

export interface AmoraCommentItem {
  id?: string;
  author: string;
  senderId?: string;
  text: string;
  createdAt?: string;
  attachments?: TicketAttachment[];
}

export interface RustrakObservabilityMeta {
  provider: 'rustrak';
  projectId: number;
  issueId: string;
  eventId?: string;
  shortId?: string;
  requestId?: string;
  reportType: 'php_error' | 'js_error' | 'ux_symptom' | 'user_report';
  severity?: 'tinggi' | 'sedang';
  moduleAction?: string;
  endpoint?: string;
  operator?: string;
  userReport?: string;
  replayUrl?: string;
  replayAvailable?: boolean;
  replaySummary?: string;
  stacktrace?: string;
  rustrakUrl?: string;
  firstSeen?: string;
  lastSeen?: string;
  eventCount?: number;
  correlatedProjectIds?: number[];
  correlatedIssues?: { projectId: number; issueId: string }[];
  triagedBy?: string;
  triagedAt?: string;
  resolvedInRustrak?: boolean;
}

export function attachmentDisplayName(att: TicketAttachment | string): string {
  return typeof att === 'string' ? att : att.name;
}

export interface MaintenanceTicket {
  id: string;
  externalId?: string;
  source: TicketSource;
  pdam: string;
  appKey: string;
  kind: TicketKind;
  title: string;
  description?: string;
  startDate?: string;
  deadline?: string;
  epic?: string;
  categories?: string[];
  assignees?: string[];
  watchers?: string[];
  checklist?: TaskChecklistItem[];
  attachments?: (TicketAttachment | string)[];
  amoraComments?: AmoraCommentItem[];
  observability?: RustrakObservabilityMeta;
  originalTitle?: string;
  clarifications?: TicketClarification[];
  reporter: string;
  stage: WorkflowStage;
  pmClarifyCount: number;
  forcePmReject: boolean;
  pmNotes: string[];
  reworkCount: number;
  forceQaFail: boolean;
  qaNotes: string[];
  requiresDbWrite: boolean;
  dbAdjustedByUser: boolean;
  dbAdjustmentNote: string | null;
  dbQuery?: string | null;
  devBranch: string | null;
  mergeStatus: MergeStatus;
  worktreeCleaned?: boolean;
  reportSummary: string | null;
  createdAt: string;
}

export function buildMergedClarifiedTitle(baseTitle: string, answers: readonly string[]): string {
  const base = baseTitle.trim();
  const clean = answers.map((a) => a.trim()).filter(Boolean);
  if (clean.length === 0) return base;
  return `${base} — Klarifikasi: ${clean.join('; ')}`;
}

export interface WorkflowLog {
  id: string;
  ticketId?: string;
  time: string;
  stepNo: string;
  from: string;
  to: string;
  message: string;
  kind: 'info' | 'rework' | 'success' | 'anomali';
}

export interface AnomalyDetail {
  judul: string;
  rincian: string;
  tabel: string;
  jumlah: number;
  tingkat: 'tinggi' | 'sedang';
}

export interface AnomalyFinding {
  id: string;
  pdam: string;
  appKey: string;
  source?: 'db_audit' | 'rustrak';
  ticketId?: string;
  replayUrl?: string;
  rustrakUrl?: string;
  summary: string;
  count: number;
  reportedAt: string;
  reportedDate?: string;
  details: AnomalyDetail[];
}

export const JAKARTA_TIMEZONE = 'Asia/Jakarta';
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;
const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'] as const;

export function getClockPartsInZone(
  d = new Date(),
  timeZone = JAKARTA_TIMEZONE,
): {
  dayKey: string;
  hm: string;
  hms: string;
  minutesOfDay: number;
  indoDate: string;
  indoDateLong: string;
  isoDay: number;
  year: number;
  month: number;
  day: number;
} {
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(safe);
    const val = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const year = Number(val('year')) || safe.getFullYear();
    const month = Number(val('month')) || safe.getMonth() + 1;
    const day = Number(val('day')) || safe.getDate();
    const hour = (Number(val('hour')) || 0) % 24;
    const minute = Number(val('minute')) || 0;
    const second = Number(val('second')) || 0;
    const wdShort = val('weekday').toLowerCase().slice(0, 3);
    const wdMap: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
    const wdNum = wdMap[wdShort] ?? safe.getDay();
    return {
      dayKey: `${year}-${pad(month)}-${pad(day)}`,
      hm: `${pad(hour)}:${pad(minute)}`,
      hms: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
      minutesOfDay: hour * 60 + minute,
      indoDate: `${day} ${BULAN_PENDEK[month - 1] ?? ''} ${year}`,
      indoDateLong: `${HARI_ID[wdNum] ?? ''}, ${day} ${BULAN_PANJANG[month - 1] ?? ''} ${year}`,
      isoDay: wdNum === 0 ? 7 : wdNum,
      year,
      month,
      day,
    };
  } catch {
    // Fallback eksplisit ke UTC+7 (Asia/Jakarta) bila Intl timezone tidak tersedia
    const wib = new Date(safe.getTime() + 7 * 3_600_000);
    const year = wib.getUTCFullYear();
    const month = wib.getUTCMonth() + 1;
    const day = wib.getUTCDate();
    const hour = wib.getUTCHours();
    const minute = wib.getUTCMinutes();
    const second = wib.getUTCSeconds();
    const wdNum = wib.getUTCDay();
    return {
      dayKey: `${year}-${pad(month)}-${pad(day)}`,
      hm: `${pad(hour)}:${pad(minute)}`,
      hms: `${pad(hour)}:${pad(minute)}:${pad(second)}`,
      minutesOfDay: hour * 60 + minute,
      indoDate: `${day} ${BULAN_PENDEK[month - 1] ?? ''} ${year}`,
      indoDateLong: `${HARI_ID[wdNum] ?? ''}, ${day} ${BULAN_PANJANG[month - 1] ?? ''} ${year}`,
      isoDay: wdNum === 0 ? 7 : wdNum,
      year,
      month,
      day,
    };
  }
}

export function formatIndoDateShort(d = new Date()): string {
  return getClockPartsInZone(d, JAKARTA_TIMEZONE).indoDate;
}

/** Format jam zona Asia/Jakarta (`HH:mm` atau `HH:mm:ss`). */
export function formatJakartaTime(input?: Date | string | number | null, withSeconds = false): string {
  if (input === null || input === undefined || input === '') return '';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const c = getClockPartsInZone(d, JAKARTA_TIMEZONE);
  return withSeconds ? c.hms : c.hm;
}

/** Format string tanggal (`YYYY-MM-DD` / ISO timestamp) menjadi format Indonesia Jakarta (`24 Des 2026`). */
export function formatIndoDateInput(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (ymd) {
    const m = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      return `${day} ${BULAN_PENDEK[m - 1] ?? ''} ${ymd[1]}`;
    }
  }
  const d = new Date(clean);
  if (!Number.isNaN(d.getTime())) {
    return getClockPartsInZone(d, JAKARTA_TIMEZONE).indoDate;
  }
  return clean;
}

/** Format timestamp ISO / Date menjadi format Indonesia Jakarta lengkap (`24 Des 2026 · 12:54 WIB`). */
export function formatJakartaDateTime(input?: Date | string | number | null, withSeconds = false): string {
  if (input === null || input === undefined || input === '') return '';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  const c = getClockPartsInZone(d, JAKARTA_TIMEZONE);
  return `${c.indoDate} · ${withSeconds ? c.hms : c.hm} WIB`;
}

/** Format timestamp ISO / Date menjadi format chat Amora (`24 Desember 2026, 13:34 WIB`). */
export function formatJakartaCommentDateTime(input?: Date | string | number | null): string {
  if (input === null || input === undefined || input === '') return '';
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  const c = getClockPartsInZone(d, JAKARTA_TIMEZONE);
  return `${c.day} ${BULAN_PANJANG[c.month - 1] ?? ''} ${c.year}, ${c.hm} WIB`;
}

export function formatAnomalyDateTime(an: Pick<AnomalyFinding, 'reportedDate' | 'reportedAt'>): string {
  const dateLabel = an.reportedDate?.trim() || formatIndoDateShort();
  return `${dateLabel} · ${an.reportedAt} WIB`;
}

export interface WorkflowSimState {
  enabled: boolean;
  started: boolean;
  seq: number;
  activeTicketId: string | null;
  tickets: MaintenanceTicket[];
  logs: WorkflowLog[];
  anomalies: AnomalyFinding[];
  handoff: { from: string; to: string; color: string; label: string; ts: number } | null;
}

export const PDAM_CLIENTS = ['PDAM Tirta Sukapura'] as const;

export const FOCUS_SCOPE = {
  pdam: 'PDAM Tirta Sukapura',
  appKey: 'inventori',
} as const;

export const APP_CATALOG: readonly AppCatalogItem[] = [
  {
    key: 'inventori',
    floor: 1,
    nama: 'Aplikasi Inventori',
    knowledgeFile: 'knowledge/inventori.md',
    repoPath: 'c:/laragon/www/dev-inventori-sukapura',
    gitRepo: 'https://git.aurorasystem.co.id/tirta-sukapura/inventori.git',
    mcpDb: 'db_inventori_sukapura',
    ready: true,
    modulUtama: [
      'Master (Barang, Jenis, Kategori, Keperluan, Paket, Satker, Supplier, Watermeter)',
      'Pengadaan (DPB, PO/SPK, PO Gantung, LPB, Verifikasi)',
      'Pengeluaran (BKP Cabang/Kimia/Lainnya, BKB SL, SPK RAB, BPB, BPPB, Verifikasi)',
      'Transaksi Lain (Opname, Retur, Barang Rusak, Barang Bekas, Verifikasi)',
      'Laporan (Stok, Kartu Barang, Pengadaan, Pengeluaran, Pemakaian, Belum Dipakai, Rekap Keperluan, Daftar OP)',
      'Penandatanganan, Setting & Auth (User, Role, Otoritas, TTD Digital, Sync Simpel, Publicuser QR)',
    ],
    tabelKunci: [
      'master_barang, master_paket, master_paket_detail, master_satker, master_rekanan, ref_water_meter',
      'simentor_stok, simentor_dpb, simentor_po, simentor_po_gantung, simentor_lpb (+ _detail)',
      'simentor_bkp_cabang, simentor_bkb_sl, simentor_spk_rab, simentor_bpb, simentor_bpb_realisasi (+ _detail)',
      'simentor_opname, simentor_retur, simentor_barang_rusak, simentor_barang_bekas (+ _detail)',
      'simentor_ttd, simentor_ttd_log, simentor_setting_ttd, pelanggan_rkp, calon_pelanggan_temporary, survey_temporary',
      'system_user, system_role, system_menu, system_menu_otorisasi, system_log_akses',
      'vw_barang_get_data, vw_dpb_detail, vw_po_detail, vw_lpb_detail, vw_datatable_ttd_* (47 View)',
      'func_stok_barang, sp_generate_nomor_*, sp_rekap_stok_bulanan_kategori, sp_lap_simentor_kartu_barang, sp_simentor_anomali (53 Routine)',
    ],
    ringkasanKnowledge: 'Lantai 1 · SIMENTOR — PHP 8.4 + Phalcon 5 (Volt). Prefix /panel + @routeGroup; BaseController, BaseModel + LoggableModelTrait; 3 koneksi DB (main, kepegawaian, simpel).',
  },
  {
    key: 'akuntansi',
    floor: 2,
    nama: 'Aplikasi Akuntansi',
    knowledgeFile: 'knowledge/akuntansi.md',
    repoPath: 'c:/laragon/www/dev-tasik-akuntansi',
    gitRepo: 'https://git.aurorasystem.co.id/tirta-sukapura/akuntansi.git',
    mcpDb: 'db_accis_sukapura_tasik',
    ready: true,
    modulUtama: [
      'TransJurnal (DHHD, JBK/JPK, DPH, Jurnal Aktiva/Persediaan/Rekening/Umum, Kontrak)',
      'TransSync & SyncConfig (Billing LPP/DRD, Koreksi Air, Inventori Pengadaan & Pemakaian)',
      'Aktiva Tetap (Daftar Aktiva, Tarif, Penyusutan, Nilai Buku, Revaluasi, Transfer & Penghapusan)',
      'Anggaran & Uang Muka (Ajuan & Verifikasi, Kelola Biaya/Pendapatan/Investasi, SPP, UM PJ)',
      'LapKeuangan & LapPendukung (Neraca & Laba Rugi SAKEP, Arus Kas, Ekuitas, Buku Besar, Neraca Saldo/Lajur)',
      'ReferensiData, Master & Setting (Perkiraan COA, Mapping Akun, Saldo Awal, Closing Bulanan/Tahunan, TTD, User)',
    ],
    tabelKunci: [
      'mjournal, djournal, mjournal_stok_opname, dph, dph_detail, dph_saldo_operasional',
      'kontrak, memo_biaya_pasang, trans_uangmuka_pj, trans_jurnal_dhhd_vw',
      'masteraccount_perkiraan, masteraccount_kelompok, masteraccount_golongan, masteraccount_perkiraan_mapping',
      'aktiva_data, aktiva_mapping_penyusutan_akun, aktiva_penghapusan, vw_history_susut_aktiva_2026',
      'budget, spp, anggaran_kontrol_verifikasi, anggaran_biaya_lr, anggaran_pendapatan_lr, anggaran_investasi_lr',
      'temp_sync_drd_jurnal, temp_sync_drd_na_jurnal, temp_sync_koreksi_air_jurnal, temp_sync_jpk_jurnal, stok_barang_fifo',
      'closedaccount, accountstatus, periodeaktif, master_satker, sync_config_inventori, sync_config_mapping_lpp_posting',
      'format_skema_lr_sakep, format_skema_neraca_sakep, format_lap_aruskas, ttd_lap, system_user, system_role, system_menu',
    ],
    ringkasanKnowledge: 'Lantai 2 · AKSARA — PHP 8.4 + Phalcon 5 (Volt & Phoenix Bootstrap 5). Prefix /panel & /sukapura + @routeGroup; BaseController & BaseModel; MCP DB db_accis_sukapura_tasik.',
  },
];

export interface AnomalyRoomTarget {
  pdam: string;
  appKey: string;
  floor: 1 | 2;
  roomKey: 'pm' | 'kerja' | 'meeting' | 'santai';
  roomLabel: string;
  x: number;
  z: number;
  zoom: number;
}

/** Pemetaan sorot 3D saat klik Card Temuan Anomali: fokus langsung ke meja actor Anomali (Lt. 1 & Lt. 2). */
export const ANOMALY_ROOM_ROUTES: readonly AnomalyRoomTarget[] = [
  {
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    floor: 1,
    roomKey: 'pm',
    roomLabel: 'Lt. 1 · Meja Anomali — Ruang PM (Inventori)',
    x: -2.1,
    z: -6.2,
    zoom: 1.75,
  },
  {
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'akuntansi',
    floor: 2,
    roomKey: 'pm',
    roomLabel: 'Lt. 2 · Meja Anomali Akuntansi — Ruang PM (Akuntansi)',
    x: -2.1,
    z: -6.2,
    zoom: 1.75,
  },
];

export const roleKeyForApp = (baseRole: string, appKey: string) =>
  appKey === 'akuntansi' ? `${baseRole}_ak` : baseRole;

export const baseRoleKey = (roleKey: string) => roleKey.replace(/_ak$/, '');

export const getAnomalyRoomTarget = (pdam: string, appKey: string): AnomalyRoomTarget | null =>
  ANOMALY_ROOM_ROUTES.find((r) => r.pdam === pdam && r.appKey === appKey) ?? null;

export const STAGE_INFO: Record<WorkflowStage, { step: number; owner: string; title: string; deskLabel: string }> = {
  intake_pm: { step: 1, owner: 'pm', title: '1. Analisis Task Amora', deskLabel: 'analisis pemahaman task' },
  pm_clarify: { step: 1, owner: 'pm', title: '1b. Dikembalikan (Belum Paham)', deskLabel: 'tunggu klarifikasi Amora' },
  mapping_pm: { step: 2, owner: 'pm', title: '2–3. Mapping & Assign Dev', deskLabel: 'petakan ke Dev' },
  dev_work: { step: 4, owner: 'developer', title: '4–5. Branch Baru & Eksekusi Dev', deskLabel: 'kerjakan di branch baru' },
  qa_test: { step: 6, owner: 'tester', title: '6. Pengecekan QA Tester', deskLabel: 'uji hasil Dev' },
  qa_rework: { step: 7, owner: 'developer', title: '7. Rework Bug dari Tester', deskLabel: 'perbaiki revisi QA' },
  tech_doc: { step: 8, owner: 'techwriter', title: '8. Laporan Technical Writer', deskLabel: 'tulis laporan' },
  pm_approve: { step: 9, owner: 'pm', title: '9. Auto-Approve PM', deskLabel: 'setujui & tutup task' },
  done: { step: 9, owner: 'pm', title: 'Selesai · Siap Merge', deskLabel: 'selesai & siap merge' },
};

const COLOR_MAP: Record<string, string> = {
  pm: '#e4572e',
  developer: '#3a86ff',
  tester: '#2a9d8f',
  anomali: '#8e6bd8',
  techwriter: '#f2b134',
  pm_ak: '#fb7185',
  developer_ak: '#38bdf8',
  tester_ak: '#4ade80',
  anomali_ak: '#c084fc',
  techwriter_ak: '#fbbf24',
};

export const findApp = (appKey: string) => APP_CATALOG.find((a) => a.key === appKey) ?? APP_CATALOG[0]!;

export function createInitialSimState(): WorkflowSimState {
  return {
    enabled: true,
    started: true,
    seq: 101,
    activeTicketId: null,
    tickets: [],
    logs: [],
    anomalies: [],
    handoff: null,
  };
}

export function createTicket(
  state: WorkflowSimState,
  input: {
    externalId?: string;
    source: TicketSource;
    pdam: string;
    appKey: string;
    kind: TicketKind;
    title: string;
    description?: string;
    startDate?: string;
    deadline?: string;
    epic?: string;
    categories?: string[];
    assignees?: string[];
    watchers?: string[];
    checklist?: TaskChecklistItem[];
    attachments?: (TicketAttachment | string)[];
    amoraComments?: AmoraCommentItem[];
    observability?: RustrakObservabilityMeta;
    reporter?: string;
    time?: string;
    requiresDbWrite?: boolean;
    stage?: WorkflowStage;
  },
): WorkflowSimState {
  const id = `AMR-${state.seq}`;
  const time = input.time ?? '08:30';
  const app = findApp(input.appKey);
  const title = input.title.trim() || `Maintenance ${app.nama}`;
  const needsDb = Boolean(input.requiresDbWrite);
  const ticket: MaintenanceTicket = {
    id,
    ...(input.externalId ? { externalId: input.externalId } : {}),
    source: input.source,
    pdam: input.pdam,
    appKey: app.key,
    kind: input.kind,
    title,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.startDate?.trim() ? { startDate: input.startDate.trim() } : {}),
    ...(input.deadline?.trim() ? { deadline: input.deadline.trim() } : {}),
    ...(input.epic?.trim() ? { epic: input.epic.trim() } : {}),
    ...(input.categories?.length ? { categories: input.categories } : {}),
    ...(input.assignees?.length ? { assignees: input.assignees } : {}),
    ...(input.watchers?.length ? { watchers: input.watchers } : {}),
    ...(input.checklist?.length ? { checklist: input.checklist } : {}),
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    ...(input.amoraComments?.length ? { amoraComments: input.amoraComments } : {}),
    ...(input.observability ? { observability: input.observability } : {}),
    reporter: input.reporter?.trim() || (input.source === 'rustrak' ? `Anomali (Rustrak · ${input.pdam})` : input.source === 'whatsapp_amora' ? `PIC ${input.pdam} (WA → Amora)` : `Internal Amora (${input.pdam})`),
    stage: input.stage && input.stage in STAGE_INFO ? input.stage : 'intake_pm',
    pmClarifyCount: 0,
    forcePmReject: false,
    pmNotes: [],
    reworkCount: 0,
    forceQaFail: false,
    qaNotes: [],
    requiresDbWrite: needsDb,
    dbAdjustedByUser: false,
    dbAdjustmentNote: needsDb
      ? `Developer hanya Read DB (${app.mcpDb}); perubahan struktur/data database disesuaikan manual oleh kita.`
      : null,
    dbQuery: null,
    devBranch: null,
    mergeStatus: 'none',
    reportSummary: null,
    createdAt: time,
  };
  const pmActor = roleKeyForApp('pm', app.key);
  return {
    ...state,
    enabled: true,
    started: true,
    seq: state.seq + 1,
    activeTicketId: null,
    tickets: [ticket, ...state.tickets],
    logs: [
      {
        id: `log-${Date.now()}-${state.seq}`,
        ticketId: id,
        time,
        stepNo: '1',
        from: pmActor,
        to: pmActor,
        message: `${id} masuk ke antrian Mission Board (${input.pdam} · ${app.nama}): "${title}". Pilih task & klik Eksekusi untuk memulai.`,
        kind: 'info' as const,
      },
      ...state.logs,
    ].slice(0, 60),
    handoff: null,
  };
}

export function clarifyTicket(
  state: WorkflowSimState,
  input: { ticketId?: string; title?: string; clarification?: string; time?: string },
): WorkflowSimState {
  const targetId = input.ticketId ?? state.activeTicketId;
  const cur = state.tickets.find((t) => t.id === targetId);
  if (!cur) return state;
  const time = input.time ?? cur.createdAt;
  const baseTitle = cur.originalTitle?.trim() || cur.title;
  const prevClarifications = cur.clarifications ?? [];
  const wasDone = cur.stage === 'done';
  const lastQuestion = wasDone
    ? 'Prompt Lanjutan / Revisi setelah Task Selesai'
    : (cur.pmNotes[cur.pmNotes.length - 1] ?? '');
  const followUp = input.clarification?.trim() ?? '';

  let nextClarifications = prevClarifications;
  let nextTitle = cur.title;

  if (followUp) {
    nextClarifications = [
      ...prevClarifications,
      { question: lastQuestion, answer: followUp, at: time, kind: wasDone ? 'followup' : 'clarify' },
    ];
    nextTitle = buildMergedClarifiedTitle(
      baseTitle,
      nextClarifications.map((c) => c.answer),
    );
  } else if (input.title?.trim()) {
    const edited = input.title.trim();
    nextTitle = edited;
    if (edited !== cur.title) {
      nextClarifications = [
        ...prevClarifications,
        { question: lastQuestion, answer: edited, at: time, kind: wasDone ? 'followup' : 'clarify' },
      ];
    }
  }

  const pmActor = roleKeyForApp('pm', cur.appKey);
  return {
    ...state,
    enabled: true,
    started: true,
    activeTicketId: cur.id,
    tickets: state.tickets.map((t) =>
      t.id === cur.id
        ? {
            ...t,
            originalTitle: baseTitle,
            title: nextTitle,
            clarifications: nextClarifications,
            stage: 'intake_pm',
            forcePmReject: false,
            ...(wasDone
              ? {
                  worktreeCleaned: false,
                  mergeStatus: t.devBranch ? ('branch_created' as const) : ('none' as const),
                  // Jangan menahan revisi lanjutan di tahap dev_work hanya karena pengingat DB Manual dari hasil selesai sebelumnya.
                  requiresDbWrite: t.dbQuery ? false : t.requiresDbWrite,
                }
              : {}),
          }
        : t,
    ),
    logs: [
      {
        id: `log-clarify-${Date.now()}-${state.logs.length + 1}`,
        ticketId: cur.id,
        time,
        stepNo: '1',
        from: pmActor,
        to: pmActor,
        message: wasDone
          ? `Prompt lanjutan / revisi ${cur.id} ("${followUp || nextTitle}") ditambahkan setelah selesai & dikirim ulang ke PM.`
          : followUp
            ? `Klarifikasi lanjutan ${cur.id} ("${followUp}") digabung dengan prompt sebelumnya & dikirim ulang ke PM.`
            : `Task ${cur.id} diperbaiki/diperjelas user ("${nextTitle}") & dikirim ulang ke PM.`,
        kind: 'info' as const,
      },
      ...state.logs,
    ].slice(0, 60),
    handoff: {
      from: pmActor,
      to: pmActor,
      color: COLOR_MAP[pmActor] ?? COLOR_MAP.pm!,
      label: wasDone ? `${cur.id}: Revisi Lanjutan PM` : `${cur.id}: Analisis Ulang PM`,
      ts: Date.now(),
    },
  };
}

export function markNextPmReject(state: WorkflowSimState, reject = true): WorkflowSimState {
  if (!state.activeTicketId) return state;
  return {
    ...state,
    tickets: state.tickets.map((t) => (t.id === state.activeTicketId ? { ...t, forcePmReject: reject } : t)),
  };
}

export function confirmDbAdjusted(
  state: WorkflowSimState,
  note?: string,
  time = '09:30',
  ticketId?: string,
): WorkflowSimState {
  const targetId = ticketId || state.activeTicketId;
  const cur = state.tickets.find((t) => t.id === targetId);
  if (!cur) return state;
  const app = findApp(cur.appKey);
  const msg = note?.trim() || `Penyesuaian database (${app.mcpDb}) telah selesai kita lakukan manual untuk ${cur.id}.`;
  return {
    ...state,
    enabled: true,
    started: true,
    tickets: state.tickets.map((t) =>
      t.id === cur.id ? { ...t, dbAdjustedByUser: true, dbAdjustmentNote: msg } : t,
    ),
    logs: [
      {
        id: `log-db-${state.logs.length + 1}`,
        ticketId: cur.id,
        time,
        stepNo: '3b',
        from: roleKeyForApp('pm', cur.appKey),
        to: roleKeyForApp('developer', cur.appKey),
        message: msg,
        kind: 'success' as const,
      },
      ...state.logs,
    ].slice(0, 60),
  };
}

export function mergeTicketBranch(
  state: WorkflowSimState,
  branch: 'development' | 'production',
  time = '16:00',
  ticketId?: string,
  fallbackBranch?: string,
): WorkflowSimState {
  const targetId = ticketId || state.activeTicketId;
  const cur = state.tickets.find((t) => t.id === targetId);
  const resolvedBranch = cur?.devBranch || fallbackBranch;
  if (!cur || !resolvedBranch) return state;
  const mergeStatus: MergeStatus = branch === 'production' ? 'merged_prod' : 'merged_dev';
  return {
    ...state,
    tickets: state.tickets.map((t) => (t.id === cur.id ? { ...t, devBranch: resolvedBranch, mergeStatus } : t)),
    logs: [
      {
        id: `log-merge-${state.logs.length + 1}`,
        ticketId: cur.id,
        time,
        stepNo: 'Git',
        from: roleKeyForApp('developer', cur.appKey),
        to: roleKeyForApp('pm', cur.appKey),
        message: `Kita melakukan merge branch ${resolvedBranch} ke branch ${branch} untuk ${cur.id}.`,
        kind: 'success' as const,
      },
      ...state.logs,
    ].slice(0, 60),
  };
}

export function markTicketWorktreeCleaned(
  state: WorkflowSimState,
  ticketId?: string,
  time = '16:00',
  cleaned = true,
): WorkflowSimState {
  const targetId = ticketId || state.activeTicketId;
  const cur = state.tickets.find((t) => t.id === targetId);
  if (!cur) return state;
  const nextTickets = state.tickets.map((t) => (t.id === cur.id ? { ...t, worktreeCleaned: cleaned } : t));
  if (!cleaned || cur.worktreeCleaned === true) {
    return { ...state, tickets: nextTickets };
  }
  return {
    ...state,
    tickets: nextTickets,
    logs: [
      {
        id: `log-wt-clean-${state.logs.length + 1}`,
        ticketId: cur.id,
        time,
        stepNo: 'Git',
        from: roleKeyForApp('developer', cur.appKey),
        to: roleKeyForApp('pm', cur.appKey),
        message: `Worktree sementara ${cur.id} telah dihapus (branch fitur dan commit Git tetap tersimpan).`,
        kind: 'info' as const,
      },
      ...state.logs,
    ].slice(0, 60),
  };
}

export function removeDeletedAmoraTickets(
  state: WorkflowSimState,
  ticketIds: readonly string[],
  time = '08:30',
  reason?: string,
): WorkflowSimState {
  const removeSet = new Set(ticketIds.map((id) => id.trim()).filter(Boolean));
  if (removeSet.size === 0) return state;
  const removedTickets = state.tickets.filter((t) => removeSet.has(t.id));
  if (removedTickets.length === 0) return state;

  const tickets = state.tickets.filter((t) => !removeSet.has(t.id));
  const logs = state.logs.filter((l) => !l.ticketId || !removeSet.has(l.ticketId));
  const activeTicketId =
    state.activeTicketId && removeSet.has(state.activeTicketId) ? null : state.activeTicketId;
  const reasonText = reason?.trim() || 'karena sudah dihapus di Amora';

  return {
    ...state,
    activeTicketId,
    tickets,
    logs: [
      {
        id: `log-sync-del-${Date.now()}-${removedTickets.length}`,
        time,
        stepNo: 'Amora',
        from: 'Amora',
        to: 'Mission Board',
        message: `${removedTickets.length} task dihapus dari Mission Board (${reasonText}: ${removedTickets.map((t) => `#${t.externalId || t.id}`).join(', ')}).`,
        kind: 'info' as const,
      },
      ...logs,
    ].slice(0, 60),
  };
}

export function deleteManualTicket(
  state: WorkflowSimState,
  ticketId: string,
  time = '08:30',
): { state: WorkflowSimState; deleted: boolean; reason?: string } {
  const cur = state.tickets.find((t) => t.id === ticketId);
  if (!cur) return { state, deleted: false, reason: 'Task tidak ditemukan.' };
  if (cur.externalId && String(cur.externalId).trim() && cur.source !== 'rustrak') {
    return {
      state,
      deleted: false,
      reason: 'Task hasil sinkronisasi Amora tidak dapat dihapus di sini — hapus langsung dari aplikasi Amora.',
    };
  }
  const tickets = state.tickets.filter((t) => t.id !== cur.id);
  const logs = state.logs.filter((l) => l.ticketId !== cur.id);
  const activeTicketId = state.activeTicketId === cur.id ? null : state.activeTicketId;
  return {
    deleted: true,
    state: {
      ...state,
      activeTicketId,
      tickets,
      logs: [
        {
          id: `log-manual-del-${Date.now()}`,
          time,
          stepNo: 'Task',
          from: 'User',
          to: 'Mission Board',
          message: `Task manual ${cur.id} ("${cur.title}") dihapus dari Mission Board.`,
          kind: 'info' as const,
        },
        ...logs,
      ].slice(0, 60),
    },
  };
}

export interface AmoraTicketSyncPatch {
  title?: string;
  pdam?: string;
  appKey?: string;
  kind?: TicketKind;
  startDate?: string;
  deadline?: string;
  epic?: string;
  categories?: string[];
  assignees?: string[];
  watchers?: string[];
  reporter?: string;
  requiresDbWrite?: boolean;
}

export function syncTicketChecklist(
  state: WorkflowSimState,
  ticketId: string,
  checklist: TaskChecklistItem[],
  description?: string,
  attachments?: (TicketAttachment | string)[],
  amoraComments?: AmoraCommentItem[],
  amoraStage?: WorkflowStage,
  runningTicketId?: string | null,
  time = '08:30',
  remoteUpdates?: AmoraTicketSyncPatch,
): { state: WorkflowSimState; changed: boolean; stageSynced?: boolean } {
  const cur = state.tickets.find((t) => t.id === ticketId);
  if (!cur) return { state, changed: false };
  const isRunningThis = Boolean(runningTicketId && cur.id === runningTicketId);
  const canApplyRemote = Boolean(remoteUpdates) && !isRunningThis;

  // Pertahankan lampiran lokal hasil upload manual Kantor AI bila ada
  const manualLocalAtts = (cur.attachments || []).filter(
    (a): a is TicketAttachment => typeof a === 'object' && a !== null && a.source === 'manual_upload' && Boolean(a.localPath),
  );
  const incomingAtts = attachments !== undefined ? attachments : undefined;
  const mergedAtts =
    incomingAtts !== undefined
      ? [
          ...incomingAtts,
          ...manualLocalAtts.filter((m) => !incomingAtts.some((x) => typeof x === 'object' && x?.localPath === m.localPath)),
        ]
      : undefined;

  const prevSer = JSON.stringify(cur.checklist || []);
  const nextSer = JSON.stringify(checklist || []);
  const prevAttSer = JSON.stringify(cur.attachments || []);
  const nextAttSer = JSON.stringify(mergedAtts || []);
  const prevCmtSer = JSON.stringify(cur.amoraComments || []);
  const nextCmtSer = JSON.stringify(amoraComments || []);
  const nextDesc = description !== undefined ? description.trim() || undefined : undefined;
  const descChanged = canApplyRemote
    ? nextDesc !== (cur.description || undefined)
    : Boolean(nextDesc && nextDesc !== cur.description);
  const attChanged = Boolean(mergedAtts !== undefined && prevAttSer !== nextAttSer);
  const cmtChanged = Boolean(amoraComments && prevCmtSer !== nextCmtSer);
  const checklistChanged = !isRunningThis && prevSer !== nextSer;

  const editedFields: string[] = [];
  if (checklistChanged) editedFields.push('checklist');
  if (descChanged) editedFields.push('deskripsi');
  if (attChanged) editedFields.push('lampiran');

  let nextTitle = cur.title;
  let nextOriginalTitle = cur.originalTitle;
  let nextPdam = cur.pdam;
  let nextAppKey = cur.appKey;
  let nextKind = cur.kind;
  let nextStartDate = cur.startDate;
  let nextDeadline = cur.deadline;
  let nextEpic = cur.epic;
  let nextCategories = cur.categories;
  let nextAssignees = cur.assignees;
  let nextWatchers = cur.watchers;
  let nextReporter = cur.reporter;
  let nextRequiresDbWrite = cur.requiresDbWrite;
  let metaChanged = false;

  if (canApplyRemote && remoteUpdates) {
    const remoteTitle = remoteUpdates.title?.trim();
    if (remoteTitle) {
      const hasClarifs = Boolean(cur.clarifications && cur.clarifications.length > 0);
      if (hasClarifs) {
        const curBase = (cur.originalTitle || cur.title).trim();
        if (remoteTitle !== curBase) {
          nextOriginalTitle = remoteTitle;
          nextTitle = buildMergedClarifiedTitle(
            remoteTitle,
            cur.clarifications!.map((c) => c.answer),
          );
          metaChanged = true;
          editedFields.push('judul');
        }
      } else if (remoteTitle !== cur.title) {
        nextTitle = remoteTitle;
        if (cur.originalTitle) nextOriginalTitle = remoteTitle;
        metaChanged = true;
        editedFields.push('judul');
      }
    }

    const rPdam = remoteUpdates.pdam?.trim();
    if (rPdam && rPdam !== cur.pdam) {
      nextPdam = rPdam;
      metaChanged = true;
      editedFields.push('PDAM');
    }

    if (remoteUpdates.appKey) {
      const resolvedApp = findApp(remoteUpdates.appKey).key;
      if (resolvedApp !== cur.appKey) {
        nextAppKey = resolvedApp;
        metaChanged = true;
        editedFields.push('aplikasi');
      }
    }

    if (remoteUpdates.kind && remoteUpdates.kind !== cur.kind) {
      nextKind = remoteUpdates.kind;
      metaChanged = true;
      editedFields.push('jenis');
    }

    const normOptStr = (v?: string) => (v && v.trim() ? v.trim() : undefined);
    const rStart = normOptStr(remoteUpdates.startDate);
    if (rStart !== (cur.startDate || undefined)) {
      nextStartDate = rStart;
      metaChanged = true;
    }
    const rDeadline = normOptStr(remoteUpdates.deadline);
    if (rDeadline !== (cur.deadline || undefined)) {
      nextDeadline = rDeadline;
      metaChanged = true;
      editedFields.push('deadline');
    }
    const rEpic = normOptStr(remoteUpdates.epic);
    if (rEpic !== (cur.epic || undefined)) {
      nextEpic = rEpic;
      metaChanged = true;
    }

    const normArr = (arr?: string[]) => (Array.isArray(arr) && arr.length ? arr : undefined);
    const rCats = normArr(remoteUpdates.categories);
    if (JSON.stringify(rCats || []) !== JSON.stringify(cur.categories || [])) {
      nextCategories = rCats;
      metaChanged = true;
      editedFields.push('kategori');
    }
    const rAss = normArr(remoteUpdates.assignees);
    if (JSON.stringify(rAss || []) !== JSON.stringify(cur.assignees || [])) {
      nextAssignees = rAss;
      metaChanged = true;
    }
    const rWat = normArr(remoteUpdates.watchers);
    if (JSON.stringify(rWat || []) !== JSON.stringify(cur.watchers || [])) {
      nextWatchers = rWat;
      metaChanged = true;
    }

    const rRep = remoteUpdates.reporter?.trim();
    if (rRep && rRep !== cur.reporter) {
      nextReporter = rRep;
      metaChanged = true;
    }

    if (remoteUpdates.requiresDbWrite && !cur.requiresDbWrite) {
      nextRequiresDbWrite = true;
      metaChanged = true;
    }
  }

  let nextStage = cur.stage;
  let stageSynced = false;
  let stageLog: WorkflowLog | null = null;
  if (amoraStage && amoraStage in STAGE_INFO && !isRunningThis) {
    const curCol = ticketKanbanColumn(cur, runningTicketId);
    const remoteCol = ticketKanbanColumn({ id: cur.id, stage: amoraStage });
    if (curCol !== remoteCol) {
      nextStage = amoraStage;
      stageSynced = true;
      const fromLabel = KANBAN_COLUMNS.find((c) => c.id === curCol)?.title || STAGE_INFO[cur.stage].title;
      const toLabel = KANBAN_COLUMNS.find((c) => c.id === remoteCol)?.title || STAGE_INFO[amoraStage].title;
      stageLog = {
        id: `log-amora-stage-${Date.now()}-${cur.id}`,
        ticketId: cur.id,
        time,
        stepNo: 'Amora',
        from: 'Amora',
        to: 'Kanban Board',
        message: `Status ${cur.id} disinkronkan dari Amora: ${fromLabel} → ${toLabel}.`,
        kind: remoteCol === 'done' ? ('success' as const) : ('info' as const),
      };
    }
  }

  if (!checklistChanged && !descChanged && !attChanged && !cmtChanged && !stageSynced && !metaChanged) {
    return { state, changed: false };
  }

  const uniqueEdited = [...new Set(editedFields)];
  const editLog: WorkflowLog | null =
    canApplyRemote && uniqueEdited.length > 0 && !stageSynced
      ? {
          id: `log-amora-edit-${Date.now()}-${cur.id}`,
          ticketId: cur.id,
          time,
          stepNo: 'Amora',
          from: 'Amora',
          to: 'Kanban Board',
          message: `Task ${cur.id} diperbarui sesuai perubahan di Amora (${uniqueEdited.join(', ')}).`,
          kind: 'info' as const,
        }
      : null;

  const nextTickets = state.tickets.map((t) => {
    if (t.id !== cur.id) return t;
    const baseUpdated: MaintenanceTicket = {
      ...t,
      title: nextTitle,
      pdam: nextPdam,
      appKey: nextAppKey,
      kind: nextKind,
      reporter: nextReporter,
      requiresDbWrite: nextRequiresDbWrite,
      stage: nextStage,
      checklist: isRunningThis ? t.checklist : checklist.length ? checklist : undefined,
      description: canApplyRemote ? nextDesc : nextDesc || t.description,
      startDate: nextStartDate,
      deadline: nextDeadline,
      epic: nextEpic,
      categories: nextCategories,
      assignees: nextAssignees,
      watchers: nextWatchers,
      ...(mergedAtts !== undefined ? { attachments: mergedAtts.length ? mergedAtts : undefined } : {}),
      ...(amoraComments !== undefined ? { amoraComments: amoraComments.length ? amoraComments : undefined } : {}),
    };
    if (nextOriginalTitle) baseUpdated.originalTitle = nextOriginalTitle;
    return baseUpdated;
  });

  const extraLogs = [stageLog, editLog].filter((x): x is WorkflowLog => Boolean(x));
  return {
    state: {
      ...state,
      tickets: nextTickets,
      ...(extraLogs.length > 0 ? { logs: [...extraLogs, ...state.logs].slice(0, 60) } : {}),
    },
    changed: true,
    stageSynced,
  };
}

export function markNextQaFail(state: WorkflowSimState, fail = true): WorkflowSimState {
  if (!state.activeTicketId) return state;
  return {
    ...state,
    tickets: state.tickets.map((t) => (t.id === state.activeTicketId ? { ...t, forceQaFail: fail } : t)),
  };
}

const SQL_STATEMENT_RE =
  /\b(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+)?(?:TABLE|VIEW|INDEX|UNIQUE\s+INDEX|FULLTEXT\s+INDEX|FUNCTION|PROCEDURE|TRIGGER|EVENT)|ALTER\s+TABLE|DROP\s+(?:TABLE|VIEW|INDEX|PROCEDURE|FUNCTION|TRIGGER)|RENAME\s+TABLE|INSERT\s+(?:IGNORE\s+)?INTO|UPDATE\s+[`\w.]+\s+SET|DELETE\s+FROM|TRUNCATE\s+(?:TABLE\s+)?[`\w.]+|REPLACE\s+INTO)\b/i;

const NO_DB_CHANGE_RE =
  /^(?:tanpa|tidak\s+ada|nihil|none|no)\s+(?:perubahan\s+)?(?:skema\s+|struktur\s+)?(?:db|database)\b|^-\s*$/i;

const DB_SUMMARY_NEED_RE =
  /\b(tabel\s+baru|buat\s+tabel|pembuatan\s+tabel|migrasi|migration|perlu\s+(?:migrasi|pembuatan|penambahan|ubah|perubahan|alter|create|update|insert|eksekusi)\b.*\b(?:tabel|kolom|db|database|sp|stored\s+proc|trigger|view|index|indeks)|alter\s+table|create\s+table|tambah\s+kolom|kolom\s+baru|stored\s+procedure|\bsp_[a-z0-9_]+\b|trigger|view\s+baru|seed\s+data)\b/i;

const EXPLICIT_TASK_SCHEMA_RE =
  /\b(tabel\s+baru|buat\s+tabel|buatkan\s+tabel|dibuat(?:kan)?\s+tabel\s+baru|diibuat\s+tabel\s+baru|create\s+table|alter\s+table|tambah\s+kolom|kolom\s+baru|migrasi\s+(?:tabel|db|database|kolom)|perlu\s+migrasi|pembuatan\s+tabel|ubah\s+struktur\s+(?:tabel|db)|stored\s+procedure|buat\s+trigger)\b/i;

const NEW_MODULE_RE =
  /\b(modul\s+baru|module\s+baru|penambahan\s+modull?e?\b|buat(?:kan)?\s+modull?e?\b|tambah(?:kan)?\s+modull?e?\b|menu\s+baru)\b/i;

const NO_MENU_CHANGE_RE =
  /\b(tanpa\s+(?:menu|otorisasi|system_menu|ubah\s+menu)|api\s+only|tanpa\s+daftar\s+menu)\b/i;

/** Pastikan SQL mengandung registrasi `system_menu` sekaligus `system_menu_otorisasi` untuk modul baru. */
export function hasSystemMenuAndAuthSql(sql?: string | null): boolean {
  const clean = normalizeSqlQuery(sql);
  if (!clean) return false;
  return /\bsystem_menu\b/i.test(clean) && /\bsystem_menu_otorisasi\b/i.test(clean);
}

/** Rapikan teks SQL siap eksekusi manual (hilangkan wrapper markdown bila ada). */
export function normalizeSqlQuery(raw?: string | null): string | null {
  let clean = String(raw || '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return null;
  const fenced = clean.match(/^```(?:sql|mysql)?\s*\n([\s\S]*?)\n```$/i);
  if (fenced) clean = fenced[1]!.trim();
  if (!clean || NO_DB_CHANGE_RE.test(clean)) return null;
  return clean;
}

/** Pastikan string benar-benar memuat statement SQL DDL/DML yang bisa dieksekusi operator. */
export function looksLikeSqlStatements(text?: string | null): boolean {
  const clean = normalizeSqlQuery(text);
  if (!clean) return false;
  return SQL_STATEMENT_RE.test(clean);
}

/** Ekstrak blok/statement SQL dari teks laporan agent bila tidak dikirim terpisah. */
export function extractSqlFromText(raw?: string | null): string | null {
  const clean = String(raw || '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return null;

  const fencedMatches = [...clean.matchAll(/```(?:sql|mysql)?\s*\n([\s\S]*?)\n```/gi)]
    .map((m) => normalizeSqlQuery(m[1]))
    .filter((s): s is string => Boolean(s && looksLikeSqlStatements(s)));
  if (fencedMatches.length > 0) {
    return fencedMatches.join('\n\n');
  }

  const labelMatch = clean.match(/(?:^|\n|\s\|\s)(?:DB_QUERY|SQL_QUERY|QUERY\s*SQL|SQL|DB)\s*:\s*([\s\S]*)$/i);
  if (labelMatch) {
    let tail = labelMatch[1]!.trim();
    const nextSep = tail.search(/\s+\|\s+(?:Ringkasan|Branch|File|QA)\s*:/i);
    if (nextSep > 0) tail = tail.slice(0, nextSep).trim();
    if (looksLikeSqlStatements(tail)) {
      return normalizeSqlQuery(tail);
    }
  }

  if (looksLikeSqlStatements(clean) && /^(?:CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|TRUNCATE|REPLACE|RENAME|DELIMITER|--|\/\*)/im.test(clean)) {
    return normalizeSqlQuery(clean);
  }
  return null;
}

/** Ekstrak teks bagian `DB:` dari ringkasan laporan terstruktur. */
export function extractDbSectionNote(summary?: string | null): string | null {
  const clean = String(summary || '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return null;
  if (clean.includes(' | ')) {
    for (const part of clean.split(' | ').map((s) => s.trim())) {
      if (/^DB:\s*/i.test(part)) {
        return part.replace(/^DB:\s*/i, '').trim() || null;
      }
    }
  }
  const m = clean.match(/(?:^|\n)DB:\s*([^\n]+)/i);
  return m ? m[1]!.trim() : null;
}

/** Deteksi apakah task memerlukan/berhubungan dengan perubahan database atau modul baru sehingga agent wajib melampirkan SQL query. */
export function detectDbMigrationNeed(input: {
  title?: string | null;
  description?: string | null;
  checklist?: readonly { text?: string }[] | null;
  summary?: string | null;
  requiresDbWrite?: boolean;
  existingDbQuery?: string | null;
  latestFollowUp?: string | null;
  diffHints?: {
    addedModels?: readonly string[];
    addedControllers?: readonly string[];
    sqlFilesText?: string | null;
  } | null;
}): { required: boolean; requiresMenuSql: boolean; reason: string | null } {
  const dbNote = extractDbSectionNote(input.summary);
  const noDbClaim = Boolean(dbNote && NO_DB_CHANGE_RE.test(dbNote));
  const checklistText = Array.isArray(input.checklist) ? input.checklist.map((c) => String(c?.text || '')).join(' ') : '';
  const ticketText = [input.title, input.description, checklistText].filter(Boolean).join('\n');
  const summaryStr = String(input.summary || '');
  const addedModels = Array.isArray(input.diffHints?.addedModels) ? input.diffHints!.addedModels : [];
  const addedControllers = Array.isArray(input.diffHints?.addedControllers) ? input.diffHints!.addedControllers : [];
  const noMenuClaim = NO_MENU_CHANGE_RE.test(`${summaryStr}\n${dbNote || ''}`);

  // Jika ini revisi lanjutan setelah task sebelumnya sudah punya SQL lengkap (dan revisi tidak menambah model/controller/tabel baru),
  // izinkan laporan "DB: tanpa perubahan skema DB" tanpa mewajibkan penulisan ulang query lama.
  const followUpTxt = String(input.latestFollowUp || '').trim();
  if (
    followUpTxt &&
    looksLikeSqlStatements(input.existingDbQuery) &&
    noDbClaim &&
    addedModels.length === 0 &&
    addedControllers.length === 0 &&
    !EXPLICIT_TASK_SCHEMA_RE.test(followUpTxt) &&
    !NEW_MODULE_RE.test(followUpTxt)
  ) {
    return { required: false, requiresMenuSql: false, reason: null };
  }

  const requiresMenuSql = Boolean(
    !noMenuClaim &&
      (addedControllers.length > 0 || NEW_MODULE_RE.test(ticketText) || NEW_MODULE_RE.test(summaryStr)),
  );

  if (dbNote && !noDbClaim && (DB_SUMMARY_NEED_RE.test(dbNote) || looksLikeSqlStatements(dbNote))) {
    return {
      required: true,
      requiresMenuSql,
      reason: `Laporan menyebut perubahan database ("${dbNote.slice(0, 120)}").`,
    };
  }

  if (addedModels.length > 0 && (EXPLICIT_TASK_SCHEMA_RE.test(ticketText) || (dbNote && !noDbClaim))) {
    return {
      required: true,
      requiresMenuSql,
      reason: `Model baru (${addedModels.slice(0, 3).join(', ')}) terdeteksi bersama kebutuhan perubahan skema DB.`,
    };
  }

  if (EXPLICIT_TASK_SCHEMA_RE.test(ticketText) && (!dbNote || !noDbClaim)) {
    return {
      required: true,
      requiresMenuSql,
      reason: 'Deskripsi / klarifikasi task meminta pembuatan atau perubahan skema database.',
    };
  }

  if (requiresMenuSql) {
    return {
      required: true,
      requiresMenuSql: true,
      reason:
        addedControllers.length > 0
          ? `Module baru (${addedControllers.slice(0, 2).join(', ')}) membutuhkan registrasi system_menu & system_menu_otorisasi.`
          : 'Task membuat module baru yang wajib menyertakan SQL system_menu & system_menu_otorisasi.',
    };
  }

  if (input.requiresDbWrite && (!dbNote || !noDbClaim)) {
    return { required: true, requiresMenuSql: false, reason: 'Task ditandai memerlukan penyesuaian database.' };
  }

  return { required: false, requiresMenuSql: false, reason: null };
}

export function advanceSimulation(
  state: WorkflowSimState,
  opts?: {
    ticketId?: string;
    failQa?: boolean;
    rejectPm?: boolean;
    reason?: string;
    summary?: string;
    dbQuery?: string | null;
    time?: string;
    toStage?: WorkflowStage;
  },
): WorkflowSimState {
  if (opts?.toStage) {
    const targetId = opts.ticketId ?? state.activeTicketId;
    let curState = state;
    for (let i = 0; i < 6; i++) {
      const tkBefore = curState.tickets.find((t) => t.id === targetId);
      if (!tkBefore || tkBefore.stage === opts.toStage || tkBefore.stage === 'done') break;
      const nextState = advanceSimulation(curState, { ...opts, toStage: undefined });
      const tkAfter = nextState.tickets.find((t) => t.id === targetId);
      curState = nextState;
      if (!tkAfter || tkAfter.stage === tkBefore.stage || tkAfter.stage === opts.toStage || tkAfter.stage === 'pm_clarify' || tkAfter.stage === 'qa_rework' || tkAfter.stage === 'done') {
        break;
      }
    }
    return curState;
  }
  const targetId = opts?.ticketId ?? state.activeTicketId;
  const idx = state.tickets.findIndex((t) => t.id === targetId);
  if (idx < 0) return state;
  const cur = state.tickets[idx]!;
  if (cur.stage === 'done') return state;

  const app = findApp(cur.appKey);
  const time = opts?.time ?? cur.createdAt;
  let nextStage: WorkflowStage = cur.stage;
  let pmClarifyCount = cur.pmClarifyCount;
  let forcePmReject = cur.forcePmReject;
  const pmNotes = [...cur.pmNotes];
  let reworkCount = cur.reworkCount;
  let forceQaFail = cur.forceQaFail;
  const qaNotes = [...cur.qaNotes];
  let devBranch = cur.devBranch;
  let mergeStatus = cur.mergeStatus;
  let reportSummary = cur.reportSummary;
  let dbQuery = cur.dbQuery ?? null;
  let requiresDbWrite = cur.requiresDbWrite;
  let dbAdjustedByUser = cur.dbAdjustedByUser;
  let dbAdjustmentNote = cur.dbAdjustmentNote;
  const incomingSql = normalizeSqlQuery(opts?.dbQuery) || extractSqlFromText(opts?.summary);
  let logMsg = '';
  let stepNo = '';
  let from = STAGE_INFO[cur.stage].owner;
  let to = from;
  let kind: WorkflowLog['kind'] = 'info';

  if (cur.stage === 'intake_pm') {
    const shouldReject = opts?.rejectPm ?? cur.forcePmReject;
    if (shouldReject) {
      nextStage = 'pm_clarify';
      pmClarifyCount += 1;
      forcePmReject = false;
      const note =
        opts?.reason?.trim() ||
        `Klarifikasi PM #${pmClarifyCount}: detail kasus & langkah reproduksi di ${app.nama} belum cukup jelas, dikembalikan untuk dilengkapi.`;
      pmNotes.push(note);
      stepNo = '1b';
      from = 'pm';
      to = 'pm';
      kind = 'rework';
      logMsg = `PM belum memahami ${cur.id} dan mengembalikan task ke user (${note})`;
    } else {
      nextStage = 'mapping_pm';
      stepNo = '2';
      from = 'pm';
      to = 'pm';
      logMsg = `PM paham isi ${cur.id} & memetakan → ${cur.pdam} / ${app.nama} (${app.knowledgeFile}, MCP ${app.mcpDb}).`;
    }
  } else if (cur.stage === 'pm_clarify') {
    nextStage = 'intake_pm';
    stepNo = '1';
    from = 'pm';
    to = 'pm';
    logMsg = `Klarifikasi ${cur.id} dari Amora diterima ulang; PM siap menganalisis kembali pemahaman task.`;
  } else if (cur.stage === 'mapping_pm') {
    nextStage = 'dev_work';
    stepNo = '3';
    from = 'pm';
    to = 'developer';
    devBranch = devBranch || `${cur.kind === 'request' ? 'feat' : 'fix'}/${cur.id.toLowerCase()}-${cur.appKey}`;
    mergeStatus = 'branch_created';
    logMsg = `PM menugaskan Developer pada ${cur.id}. Developer membuat branch baru ${devBranch} & memuat knowledge Git + MCP ${app.mcpDb} (Read-Only DB).`;
  } else if (cur.stage === 'dev_work') {
    if (cur.requiresDbWrite && !cur.dbAdjustedByUser) {
      stepNo = '3b';
      from = 'developer';
      to = 'pm';
      kind = 'rework';
      logMsg = `Developer hanya bisa Read DB (${app.mcpDb}) pada ${cur.id} — menunggu penyesuaian database oleh kita sebelum lanjut ke Tester QA.`;
    } else {
      nextStage = 'qa_test';
      stepNo = '4';
      from = 'developer';
      to = 'tester';
      logMsg = `Developer selesai perbaikan di branch ${devBranch ?? 'baru'} (${cur.id}) dan menyerahkan ke Tester QA.`;
    }
  } else if (cur.stage === 'qa_test') {
    const shouldFail = opts?.failQa ?? cur.forceQaFail;
    if (shouldFail) {
      nextStage = 'qa_rework';
      reworkCount += 1;
      forceQaFail = false;
      const note = opts?.reason?.trim()
        ? `Temuan QA #${reworkCount}: ${opts.reason.trim()}`
        : `Temuan QA #${reworkCount}: validasi edge-case pada ${app.modulUtama[0] ?? app.nama} masih perlu diperbaiki.`;
      qaNotes.push(note);
      stepNo = '4b';
      from = 'tester';
      to = 'developer';
      kind = 'rework';
      logMsg = `Tester mengembalikan ${cur.id} ke Developer (${note})`;
    } else {
      nextStage = 'tech_doc';
      stepNo = '5';
      from = 'tester';
      to = 'techwriter';
      logMsg = `Tester menyatakan ${cur.id} lolos tanpa catatan & memerintahkan Technical Writer menyusun laporan.`;
    }
  } else if (cur.stage === 'qa_rework') {
    if (cur.requiresDbWrite && !cur.dbAdjustedByUser) {
      stepNo = '3b';
      from = 'developer';
      to = 'pm';
      kind = 'rework';
      logMsg = `Revisi ${cur.id} menyentuh database (${app.mcpDb}, Read-Only Dev) — tunggu penyesuaian DB oleh kita.`;
    } else {
      nextStage = 'qa_test';
      stepNo = '4';
      from = 'developer';
      to = 'tester';
      logMsg = `Developer menyelesaikan perbaikan revisi #${cur.reworkCount} di branch ${devBranch ?? 'baru'} (${cur.id}) dan mengirim ulang ke Tester.`;
    }
  } else if (cur.stage === 'tech_doc') {
    nextStage = 'pm_approve';
    if (incomingSql) {
      if (cur.dbQuery && incomingSql !== cur.dbQuery) dbAdjustedByUser = false;
      dbQuery = incomingSql;
    }
    reportSummary =
      opts?.summary?.trim() ||
      `Laporan Selesai ${cur.id}: Perbaikan ${cur.kind.toUpperCase()} "${cur.title}" (${cur.pdam} - ${app.nama}, branch ${devBranch ?? '-'}) lolos QA (${reworkCount}x revisi) & terdokumentasi di ${app.knowledgeFile}.`;
    stepNo = '5';
    from = 'techwriter';
    to = 'pm';
    kind = 'success';
    logMsg = `Technical Writer menyelesaikan dokumentasi & laporan ${cur.id} ke PM.`;
  } else if (cur.stage === 'pm_approve') {
    nextStage = 'done';
    mergeStatus = 'ready_for_merge';
    if (incomingSql) {
      if (cur.dbQuery && incomingSql !== cur.dbQuery) dbAdjustedByUser = false;
      dbQuery = incomingSql;
    }
    if (dbQuery) {
      requiresDbWrite = true;
      if (!dbAdjustedByUser) {
        dbAdjustmentNote = `Tersedia query SQL eksekusi manual (${app.mcpDb}). Salin & jalankan di database lalu klik "Tandai Selesai".`;
      }
    }
    stepNo = 'Selesai';
    from = 'pm';
    to = 'pm';
    kind = 'success';
    logMsg = `Task ${cur.id} (${app.nama} · branch ${devBranch ?? 'baru'}) selesai diproses sesuai laporan Technical Writer.`;
  }

  const updated: MaintenanceTicket = {
    ...cur,
    stage: nextStage,
    pmClarifyCount,
    forcePmReject,
    pmNotes,
    reworkCount,
    forceQaFail,
    qaNotes,
    requiresDbWrite,
    dbAdjustedByUser,
    dbAdjustmentNote,
    dbQuery,
    devBranch,
    mergeStatus,
    reportSummary,
  };
  const tickets = state.tickets.map((t, i) => (i === idx ? updated : t));
  const mappedFrom = roleKeyForApp(from, cur.appKey);
  const mappedTo = roleKeyForApp(to, cur.appKey);
  return {
    ...state,
    enabled: true,
    started: true,
    tickets,
    logs: [
      {
        id: `log-${Date.now()}-${state.logs.length + 1}-${nextStage}`,
        ticketId: cur.id,
        time,
        stepNo,
        from: mappedFrom,
        to: mappedTo,
        message: logMsg,
        kind,
      },
      ...state.logs,
    ].slice(0, 60),
    handoff: { from: mappedFrom, to: mappedTo, color: COLOR_MAP[mappedFrom] ?? '#3a86ff', label: `${cur.id} · Step ${stepNo}`, ts: Date.now() },
  };
}

export function triggerAnomaliReport(
  state: WorkflowSimState,
  opts?: { pdam?: string; appKey?: string; summary?: string; count?: number; reportedAt?: string; reportedDate?: string; details?: AnomalyDetail[] },
): WorkflowSimState {
  const pdam = opts?.pdam ?? FOCUS_SCOPE.pdam;
  const app = findApp(opts?.appKey ?? FOCUS_SCOPE.appKey);
  const rawDetails = (
    Array.isArray(opts?.details) && opts.details.length > 0
      ? opts.details
      : [
          {
            judul: 'Database Aman — Tidak Ada Anomali',
            rincian: `Seluruh 15 pengecekan transaksi & stok (${pdam} · ${app.nama}) dalam kondisi normal.`,
            tabel: 'Audit 09:00 · sp_simentor_anomali',
            jumlah: 0,
            tingkat: 'sedang' as const,
          },
        ]
  ).map((d) => ({ ...d }));
  const count = opts?.count ?? rawDetails.reduce((s, d) => s + d.jumlah, 0);
  const now = new Date();
  const wibClock = getClockPartsInZone(now, JAKARTA_TIMEZONE);
  const reportedAt = opts?.reportedAt?.trim() || wibClock.hm;
  const reportedDate = opts?.reportedDate?.trim() || wibClock.indoDate;
  const summary =
    opts?.summary?.trim() ||
    `${rawDetails.map((d) => `${d.jumlah} ${d.judul.toLowerCase()}`).join(' & ')} (${pdam} · ${app.nama}).`;
  const maxAnomNum = state.anomalies.reduce((max, a) => {
    const m = /^ANM-(\d+)$/i.exec(a.id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 899);
  const finding: AnomalyFinding = {
    id: `ANM-${maxAnomNum + 1}`,
    pdam,
    appKey: app.key,
    summary,
    count,
    reportedAt,
    reportedDate,
    details: rawDetails,
  };
  const anmActor = roleKeyForApp('anomali', app.key);
  const pmActor = roleKeyForApp('pm', app.key);
  return {
    ...state,
    enabled: true,
    started: true,
    // Setiap cek ulang anomali selalu menambahkan data anomali baru dengan ID, tanggal, & waktu audit tersendiri.
    anomalies: [finding, ...state.anomalies].slice(0, 12),
    logs: [
      {
        id: `log-anm-${Date.now()}-${maxAnomNum + 1}`,
        time: reportedAt,
        stepNo: '10',
        from: anmActor,
        to: pmActor,
        message: `[Audit ${reportedDate} ${reportedAt}] ${finding.id}: Agen Anomali melaporkan ${count} temuan (${pdam} · ${app.nama}) ke PM.`,
        kind: 'anomali' as const,
      },
      ...state.logs,
    ].slice(0, 30),
    handoff: { from: anmActor, to: pmActor, color: COLOR_MAP[anmActor] ?? COLOR_MAP.anomali!, label: `${finding.id} · Laporan Anomali → PM`, ts: Date.now() },
  };
}

/**
 * Alur Observability Rustrak -> Agen Anomali -> Laporan ke PM:
 * - Agen Anomali membaca isu Rustrak + ringkasan replay (<=60 baris teks).
 * - Jika sudah ada tiket terbuka dengan externalId atau requestId yang sama di aplikasi tersebut,
 *   konteks Frontend (/1) & Backend (/2) digabung menjadi 1 tiket utuh tanpa duplikat.
 * - Jika baru: buat tiket di stage `intake_pm` (menunggu klik Eksekusi PM), catat temuan Anomali,
 *   dan picu animasi handoff 3D Anomali -> PM.
 */
export function reportRustrakBugToPm(
  state: WorkflowSimState,
  input: {
    externalId: string;
    pdam?: string;
    appKey: string;
    kind?: TicketKind;
    title: string;
    description?: string;
    reporter?: string;
    categories?: string[];
    observability: RustrakObservabilityMeta;
    time?: string;
  },
): { state: WorkflowSimState; ticket: MaintenanceTicket; finding?: AnomalyFinding; action: 'created' | 'merged' } {
  const app = findApp(input.appKey);
  const pdam = input.pdam?.trim() || FOCUS_SCOPE.pdam;
  const nowClock = getClockPartsInZone(new Date(), JAKARTA_TIMEZONE);
  const time = input.time?.trim() || nowClock.hm;
  const reportedDate = nowClock.indoDate;
  const anmActor = roleKeyForApp('anomali', app.key);
  const pmActor = roleKeyForApp('pm', app.key);
  const anmLabel = OWNER_LABEL[anmActor] ?? 'Anomali';
  const obs = input.observability;
  const reqId = obs.requestId?.trim() || '';

  const existing = state.tickets.find((t) => {
    if (t.source !== 'rustrak' || findApp(t.appKey).key !== app.key) return false;
    if (t.externalId && t.externalId === input.externalId) return true;
    if (reqId && t.stage !== 'done' && t.observability?.requestId === reqId) return true;
    return false;
  });

  if (existing) {
    const prevObs = existing.observability;
    const mergedProjects = Array.from(
      new Set([...(prevObs?.correlatedProjectIds ?? (prevObs ? [prevObs.projectId] : [])), obs.projectId]),
    );
    const prevIssues = Array.isArray(prevObs?.correlatedIssues) && prevObs.correlatedIssues.length > 0
      ? prevObs.correlatedIssues
      : prevObs?.projectId && prevObs?.issueId
        ? [{ projectId: prevObs.projectId, issueId: prevObs.issueId }]
        : [];
    const issuePairsMap = new Map<string, { projectId: number; issueId: string }>();
    for (const item of [...prevIssues, { projectId: obs.projectId, issueId: obs.issueId }]) {
      if (item.projectId && item.issueId) issuePairsMap.set(`${item.projectId}:${item.issueId}`, item);
    }
    const mergedIssues = Array.from(issuePairsMap.values());
    const combinedStack = [prevObs?.stacktrace, obs.stacktrace]
      .filter((s, idx, arr) => Boolean(s) && arr.indexOf(s) === idx)
      .join('\n--- Korelasi Event ---\n')
      .slice(0, 2400);
    const mergedObs: RustrakObservabilityMeta = {
      ...(prevObs || obs),
      ...obs,
      projectId: prevObs?.reportType === 'php_error' ? prevObs.projectId : obs.projectId,
      issueId: prevObs?.issueId || obs.issueId,
      reportType:
        prevObs?.reportType === 'user_report' || obs.reportType === 'user_report'
          ? 'user_report'
          : prevObs?.reportType === 'php_error' || obs.reportType === 'php_error'
            ? 'php_error'
            : obs.reportType,
      moduleAction: obs.moduleAction || prevObs?.moduleAction,
      endpoint: obs.endpoint || prevObs?.endpoint,
      operator: obs.operator || prevObs?.operator,
      userReport: obs.userReport || prevObs?.userReport,
      replayUrl: obs.replayUrl || prevObs?.replayUrl,
      replayAvailable: Boolean(obs.replayAvailable || prevObs?.replayAvailable),
      replaySummary: obs.replaySummary || prevObs?.replaySummary,
      stacktrace: combinedStack || undefined,
      rustrakUrl: obs.rustrakUrl || prevObs?.rustrakUrl,
      eventCount: Math.max(Number(prevObs?.eventCount || 1), Number(obs.eventCount || 1)),
      correlatedProjectIds: mergedProjects,
      correlatedIssues: mergedIssues,
      triagedBy: anmLabel,
      triagedAt: new Date().toISOString(),
    };
    const mergedCategories = Array.from(new Set([...(existing.categories ?? []), ...(input.categories ?? [])]));
    const updatedTicket: MaintenanceTicket = {
      ...existing,
      kind: mergedObs.reportType === 'ux_symptom' ? existing.kind : 'error',
      description: input.description && input.description.length > (existing.description?.length || 0) ? input.description : existing.description,
      categories: mergedCategories.length ? mergedCategories : existing.categories,
      observability: mergedObs,
    };
    const nextState: WorkflowSimState = {
      ...state,
      enabled: true,
      started: true,
      tickets: state.tickets.map((t) => (t.id === existing.id ? updatedTicket : t)),
      logs: [
        {
          id: `log-rst-merge-${Date.now()}-${state.seq}`,
          ticketId: existing.id,
          time,
          stepNo: '10',
          from: anmActor,
          to: pmActor,
          message: `${anmLabel} mengorelasikan data Rustrak Project #${obs.projectId} (Issue #${obs.issueId}) ke tiket ${existing.id}${reqId ? ` via request_id ${reqId}` : ''} dan memperbarui laporan ke PM.`,
          kind: 'anomali' as const,
        },
        ...state.logs,
      ].slice(0, 60),
    };
    return { state: nextState, ticket: updatedTicket, action: 'merged' };
  }

  const id = `AMR-${state.seq}`;
  const title = input.title.trim() || `Bug Rustrak #${obs.issueId} (${app.nama})`;
  const ticket: MaintenanceTicket = {
    id,
    externalId: input.externalId,
    source: 'rustrak',
    pdam,
    appKey: app.key,
    kind: input.kind ?? (obs.reportType === 'ux_symptom' ? 'bug' : 'error'),
    title,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.categories?.length ? { categories: input.categories } : { categories: ['Rustrak'] }),
    observability: {
      ...obs,
      correlatedIssues:
        Array.isArray(obs.correlatedIssues) && obs.correlatedIssues.length > 0
          ? obs.correlatedIssues
          : [{ projectId: obs.projectId, issueId: obs.issueId }],
      triagedBy: anmLabel,
    },
    reporter: input.reporter?.trim() || `${anmLabel} (Rustrak)`,
    stage: 'intake_pm',
    pmClarifyCount: 0,
    forcePmReject: false,
    pmNotes: [],
    reworkCount: 0,
    forceQaFail: false,
    qaNotes: [],
    requiresDbWrite: false,
    dbAdjustedByUser: false,
    dbAdjustmentNote: null,
    dbQuery: null,
    devBranch: null,
    mergeStatus: 'none',
    reportSummary: null,
    createdAt: time,
  };

  const maxAnomNum = state.anomalies.reduce((max, a) => {
    const m = /^ANM-(\d+)$/i.exec(a.id);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 899);
  const reportLabel =
    obs.reportType === 'user_report'
      ? 'Laporan User (Widget)'
      : obs.reportType === 'php_error'
        ? 'Error Backend PHP 500'
        : obs.reportType === 'ux_symptom'
          ? 'Gejala UX / Soft Error'
          : 'Error Frontend JS';
  const finding: AnomalyFinding = {
    id: `ANM-${maxAnomNum + 1}`,
    pdam,
    appKey: app.key,
    source: 'rustrak',
    ticketId: id,
    ...(obs.replayUrl ? { replayUrl: obs.replayUrl } : {}),
    ...(obs.rustrakUrl ? { rustrakUrl: obs.rustrakUrl } : {}),
    summary: `${reportLabel}: ${title} → dilaporkan ${anmLabel} ke PM (${id}).`,
    count: 1,
    reportedAt: time,
    reportedDate,
    details: [
      {
        judul: `${reportLabel}${obs.moduleAction ? ` · ${obs.moduleAction}` : ''}`,
        rincian: [obs.userReport ? `Keterangan: "${obs.userReport}"` : title, obs.operator ? `Operator: ${obs.operator}` : '', obs.replayAvailable ? 'Replay rrweb tersedia (diringkas lokal)' : '']
          .filter(Boolean)
          .join(' · '),
        tabel: `Rustrak #${obs.projectId}/${obs.issueId}${reqId ? ` · ${reqId}` : ''}`,
        jumlah: obs.eventCount || 1,
        tingkat: obs.severity === 'sedang' ? 'sedang' : 'tinggi',
      },
    ],
  };

  const nextState: WorkflowSimState = {
    ...state,
    enabled: true,
    started: true,
    seq: state.seq + 1,
    tickets: [ticket, ...state.tickets],
    anomalies: [finding, ...state.anomalies].slice(0, 16),
    logs: [
      {
        id: `log-rst-report-${Date.now()}-${state.seq}`,
        ticketId: id,
        time,
        stepNo: '10',
        from: anmActor,
        to: pmActor,
        message: `${anmLabel} membaca isu Rustrak #${obs.projectId}/${obs.issueId}${obs.replayAvailable ? ' (+ ringkasan replay)' : ''} dan melaporkannya ke PM sebagai ${id}: "${title}". Menunggu klik Eksekusi PM.`,
        kind: 'anomali' as const,
      },
      ...state.logs,
    ].slice(0, 60),
    handoff: {
      from: anmActor,
      to: pmActor,
      color: COLOR_MAP[anmActor] ?? COLOR_MAP.anomali!,
      label: `${id} · Anomali → PM (Rustrak)`,
      ts: Date.now(),
    },
  };
  return { state: nextState, ticket, finding, action: 'created' };
}

export function clearAnomalies(state: WorkflowSimState, appKey?: string): WorkflowSimState {
  const key = appKey ? findApp(appKey).key : null;
  if (!key) {
    return {
      ...state,
      anomalies: [],
      logs: state.logs.filter((l) => l.kind !== 'anomali'),
      handoff: state.handoff && baseRoleKey(state.handoff.from) === 'anomali' ? null : state.handoff,
    };
  }
  const targetActor = roleKeyForApp('anomali', key);
  return {
    ...state,
    anomalies: state.anomalies.filter((a) => findApp(a.appKey).key !== key),
    logs: state.logs.filter((l) => !(l.kind === 'anomali' && l.from === targetActor)),
    handoff: state.handoff && state.handoff.from === targetActor ? null : state.handoff,
  };
}

/**
 * Ringkas temuan anomali aktif per aplikasi (mengambil hanya audit terbaru per appKey
 * agar audit berulang dengan temuan yang sama tidak dihitung ganda).
 */
export function summarizeLatestAnomalies(
  anomalies: readonly AnomalyFinding[],
  floorFilter: 1 | 2 | 'all' = 'all',
): {
  scopedAll: AnomalyFinding[];
  latestByApp: AnomalyFinding[];
  totalCount: number;
  auditCountByApp: Record<string, number>;
} {
  const scopedAll =
    floorFilter === 'all'
      ? [...anomalies]
      : anomalies.filter((a) => findApp(a.appKey).floor === floorFilter);
  const latestMap = new Map<string, AnomalyFinding>();
  const auditCountByApp: Record<string, number> = {};
  for (const a of scopedAll) {
    const key = findApp(a.appKey).key;
    const mapKey = a.source === 'rustrak' ? `${key}:rustrak` : key;
    auditCountByApp[key] = (auditCountByApp[key] ?? 0) + 1;
    if (!latestMap.has(mapKey)) {
      latestMap.set(mapKey, a);
    }
  }
  const latestByApp = Array.from(latestMap.values());
  const totalCount = latestByApp.reduce((sum, a) => sum + (Number(a.count) || 0), 0);
  return { scopedAll, latestByApp, totalCount, auditCountByApp };
}

export function applyWorkflowToDesks(
  baseDesks: readonly DeskState[],
  state: WorkflowSimState,
  preserveSchedule = false,
  nowMs = Date.now(),
  deskOpts?: { phases?: Record<string, ActorDeskPhase>; preparingActors?: readonly string[]; executingTicketId?: string | null },
): DeskState[] {
  if (preserveSchedule) return [...baseDesks];

  const phases = deskOpts?.phases;
  const preparingSet = new Set(deskOpts?.preparingActors ?? []);
  const applyDeskPhase = (d: DeskState): DeskState => {
    const isPrep = preparingSet.has(d.desk.key);
    const phase = phases?.[d.desk.key];
    let next = d;
    if (next.doing.activity === 'siaga' && isPrep) {
      next = {
        ...next,
        doing: { activity: 'kerja', label: 'menuju meja kerja…' },
        bubble: 'Sedang menghampiri meja kerja terlebih dahulu sebelum eksekusi dimulai.',
        waiting: ['Menuju meja kerja sebelum mulai mengerjakan tugas'],
        urgent: [],
      };
    }
    if (next.doing.activity === 'kerja' || next.doing.activity === 'laporan') {
      if (phase === 'walking_to_desk') {
        return {
          ...next,
          doing: { ...next.doing, label: 'menuju meja kerja…' },
          bubble: 'Sedang menghampiri meja kerja terlebih dahulu sebelum mulai bekerja.',
        };
      }
      if (phase === 'settling') {
        return {
          ...next,
          doing: { ...next.doing, label: 'diam & bersiap di meja…' },
          bubble: 'Sudah di meja, diam sejenak bersiap sebelum mulai bekerja.',
        };
      }
    }
    return next;
  };

  const chillDesk = (d: DeskState): DeskState =>
    applyDeskPhase({
      ...d,
      doing: { activity: 'siaga', label: 'santai' },
      bubble: null,
      waiting: [],
      urgent: [],
    });

  const active = state.activeTicketId ? (state.tickets.find((t) => t.id === state.activeTicketId) ?? null) : null;
  const executingTicketId = deskOpts?.executingTicketId ?? null;

  // Tiap actor di Lt. 1 & Lt. 2 hanya bekerja setelah task dipilih dan tombol Eksekusi dijalankan (intake_pm antrian tetap santai).
  return baseDesks.map((d) => {
    const actorApp = d.desk.appKey;
    const key = baseRoleKey(d.desk.key);
    const appTickets = state.tickets.filter((t) => findApp(t.appKey).key === actorApp);
    const openTickets = appTickets.filter((t) => t.stage !== 'done');
    const activeForApp = active && findApp(active.appKey).key === actorApp ? active : null;
    const appAnoms = state.anomalies.filter((a) => findApp(a.appKey).key === actorApp);
    const latestAnomali = appAnoms[0] ?? null;
    const hasLatestUnresolved = Boolean(latestAnomali && latestAnomali.count > 0);
    const isRecentAnomaliHandoff =
      state.handoff?.from === roleKeyForApp('anomali', actorApp) &&
      state.handoff?.to === roleKeyForApp('pm', actorApp) &&
      Math.abs(nowMs - state.handoff.ts) < 6000;

    const isTicketWorkStarted = (t: MaintenanceTicket) =>
      t.stage !== 'intake_pm' || t.id === executingTicketId || preparingSet.has(roleKeyForApp(STAGE_INFO[t.stage].owner, actorApp));

    const ticketForRole = (roleKey: string): MaintenanceTicket | null => {
      if (activeForApp && activeForApp.stage !== 'done' && STAGE_INFO[activeForApp.stage].owner === roleKey && isTicketWorkStarted(activeForApp)) {
        return activeForApp;
      }
      return openTickets.find((t) => STAGE_INFO[t.stage].owner === roleKey && isTicketWorkStarted(t)) ?? null;
    };

    if (key === 'anomali') {
      if (isRecentAnomaliHandoff && latestAnomali) {
        const isRustrak = latestAnomali.source === 'rustrak';
        return applyDeskPhase({
          ...d,
          doing: { activity: 'kerja', label: isRustrak ? `lapor bug Rustrak ke PM` : `lapor ${latestAnomali.count} anomali ke PM` },
          bubble: isRustrak
            ? `Membaca isu Rustrak & melaporkan ${latestAnomali.ticketId || latestAnomali.id} ke PM untuk ditindaklanjuti.`
            : `Melaporkan ${latestAnomali.count} temuan anomali ${latestAnomali.pdam} (${latestAnomali.id}) ke PM.`,
          waiting: [isRustrak ? `Lapor bug Rustrak ${latestAnomali.ticketId || latestAnomali.id} ke PM` : `Sampaikan ${latestAnomali.count} temuan ${latestAnomali.pdam} (${findApp(latestAnomali.appKey).nama}) ke PM`],
          urgent: latestAnomali.count > 0 ? [isRustrak ? `Bug Rustrak ${latestAnomali.ticketId || ''} menunggu review PM` : `${latestAnomali.count} temuan anomali belum selesai`] : [],
        });
      }
      if (hasLatestUnresolved && latestAnomali) {
        const totalUnresolved = latestAnomali.count;
        const primary = latestAnomali;
        const unresolvedItems = primary.details.filter((x) => x.jumlah > 0);
        const preview = unresolvedItems.map((x) => `${x.judul} (${x.jumlah})`).slice(0, 2).join(', ');
        return applyDeskPhase({
          ...d,
          doing: { activity: 'kerja', label: `kawal ${totalUnresolved} anomali` },
          bubble: `Menunggu penyelesaian ${totalUnresolved} temuan anomali ${primary.pdam}: ${preview || primary.summary}.`,
          waiting: unresolvedItems.length ? unresolvedItems.map((x) => `${x.judul} (${x.jumlah} data)`) : [primary.summary],
          urgent: [`${totalUnresolved} temuan anomali belum selesai`],
        });
      }
      return chillDesk(d);
    }

    if (key === 'pm') {
      if (isRecentAnomaliHandoff && latestAnomali) {
        const isRustrak = latestAnomali.source === 'rustrak';
        return applyDeskPhase({
          ...d,
          doing: { activity: 'laporan', label: isRustrak ? `terima bug Rustrak (${latestAnomali.ticketId || ''})` : `terima audit ${latestAnomali.pdam}` },
          bubble: isRustrak
            ? `Menerima laporan bug Rustrak ${latestAnomali.ticketId || latestAnomali.id} dari agen Anomali — siap klik Eksekusi.`
            : `Menerima laporan ${latestAnomali.count} anomali ${latestAnomali.pdam} dari agen Anomali.`,
          waiting: latestAnomali.count > 0 ? [isRustrak ? `Review & eksekusi ${latestAnomali.ticketId || latestAnomali.id}` : `Tindak lanjuti ${latestAnomali.count} anomali ${latestAnomali.pdam}`] : [],
          urgent: [],
        });
      }
      const tk = ticketForRole('pm');
      if (!tk) return chillDesk(d);
      const app = findApp(tk.appKey);
      const info = STAGE_INFO[tk.stage];
      const pmWaiting = openTickets
        .filter((t) => STAGE_INFO[t.stage].owner === 'pm')
        .slice(0, 3)
        .map((t) => `${t.id} — ${t.title} (${t.pdam})`);
      const pmBubble =
        tk.stage === 'pm_clarify'
          ? `Task ${tk.id} belum cukup jelas — dikembalikan ke Amora untuk klarifikasi sebelum dikerjakan.`
          : tk.stage === 'intake_pm'
            ? `Menganalisis pemahaman task ${tk.id} (${tk.pdam} · ${app.nama}): "${tk.title}".`
            : tk.stage === 'mapping_pm'
              ? `Sudah paham isi ${tk.id} — memetakan & menugaskan ke Developer (${app.gitRepo}).`
              : `Menyetujui laporan ${tk.id} dari Technical Writer & menutup task di Amora.`;
      return applyDeskPhase({
        ...d,
        doing: { activity: tk.stage === 'pm_approve' ? 'laporan' : 'kerja', label: `${info.deskLabel} (${tk.id})` },
        bubble: pmBubble,
        waiting: pmWaiting,
        urgent: tk.stage === 'pm_clarify' ? [`Butuh klarifikasi Amora pada ${tk.id}`] : [],
      });
    }

    if (key === 'developer') {
      const tk = ticketForRole('developer');
      if (!tk) return chillDesk(d);
      const app = findApp(tk.appKey);
      const isRework = tk.stage === 'qa_rework';
      const waitDb = tk.requiresDbWrite && !tk.dbAdjustedByUser;
      return applyDeskPhase({
        ...d,
        doing: {
          activity: 'kerja',
          label: waitDb ? `tunggu DB manual (${tk.id})` : isRework ? `revisi #${tk.reworkCount} (${tk.id})` : `branch ${tk.devBranch ?? tk.id}`,
        },
        bubble: waitDb
          ? `Hanya Read DB (${app.mcpDb}) pada ${tk.id} — menunggu kita menyesuaikan perubahan database secara manual.`
          : isRework
            ? `Memperbaiki revisi #${tk.reworkCount} di branch ${tk.devBranch ?? 'baru'}: ${tk.qaNotes[tk.qaNotes.length - 1] ?? tk.title}.`
            : `Buka branch ${tk.devBranch ?? 'baru'}, baca Git (${app.knowledgeFile}) + Read MCP ${app.mcpDb} untuk "${tk.title}".`,
        waiting: [
          waitDb
            ? `Tunggu kita menyesuaikan DB ${app.mcpDb} untuk ${tk.id}`
            : `Selesaikan perbaikan ${tk.id} pada branch ${tk.devBranch ?? 'baru'}`,
        ],
        urgent: waitDb
          ? [`Developer Read-Only DB: ${tk.id} butuh penyesuaian DB oleh kita`]
          : isRework
            ? [`Revisi bug QA #${tk.reworkCount} pada ${tk.id}`]
            : [],
      });
    }

    if (key === 'tester') {
      const tk = ticketForRole('tester');
      if (!tk) return chillDesk(d);
      const app = findApp(tk.appKey);
      return applyDeskPhase({
        ...d,
        doing: { activity: 'kerja', label: `uji QA (${tk.id})` },
        bubble: `Menguji branch ${tk.devBranch ?? 'baru'} (${tk.pdam} · ${app.nama}) berbekal Git knowledge & MCP ${app.mcpDb}.`,
        waiting: [`Verifikasi kelayakan & skenario uji ${tk.id}`],
        urgent: [],
      });
    }

    if (key === 'techwriter') {
      const tk = ticketForRole('techwriter');
      if (!tk) return chillDesk(d);
      const app = findApp(tk.appKey);
      return applyDeskPhase({
        ...d,
        doing: { activity: 'laporan', label: `tulis laporan (${tk.id})` },
        bubble: tk.reportSummary ?? `Menyusun dokumentasi Git & laporan penyelesaian ${tk.id} (${tk.pdam} · ${app.nama}) untuk PM.`,
        waiting: [`Serahkan laporan selesai ${tk.id} ke PM`],
        urgent: [],
      });
    }

    return chillDesk(d);
  });
}

export const OWNER_LABEL: Record<string, string> = {
  pm: 'PM',
  developer: 'Developer',
  tester: 'Tester',
  techwriter: 'Technical Writer',
  anomali: 'Anomali',
  pm_ak: 'PM Akuntansi',
  developer_ak: 'Dev Akuntansi',
  tester_ak: 'Tester Akuntansi',
  techwriter_ak: 'Tech Writer Akuntansi',
  anomali_ak: 'Anomali Akuntansi',
};

/** Ringkasan Mission Board & metrik task langsung dari state Maintenance PDAM (dapat difilter per lantai). */
export function simulationBoard(state: WorkflowSimState, floorFilter: 1 | 2 | 'all' = 'all') {
  const scoped = floorFilter === 'all' ? state.tickets : state.tickets.filter((tk) => findApp(tk.appKey).floor === floorFilter);
  const tickets = scoped.map((tk) => {
    const info = STAGE_INFO[tk.stage];
    const done = tk.stage === 'done';
    const statusText = done
      ? tk.mergeStatus === 'merged_prod'
        ? 'Merged: production'
        : tk.mergeStatus === 'merged_dev'
          ? 'Merged: development'
          : 'Selesai · Siap Merge'
      : info.title;
    const app = findApp(tk.appKey);
    const ownerActorKey = roleKeyForApp(info.owner, app.key);
    return {
      id: tk.id,
      externalId: tk.externalId,
      isManual: !tk.externalId,
      stage: tk.stage,
      kind: tk.kind,
      title: tk.title,
      pdam: tk.pdam,
      appKey: app.key,
      appName: app.nama,
      floor: app.floor,
      ownerKey: ownerActorKey,
      ownerName: done ? 'Selesai' : (OWNER_LABEL[ownerActorKey] ?? ownerActorKey),
      ownerColor: done ? '#4ade80' : tk.stage === 'pm_clarify' ? '#f87171' : (COLOR_MAP[ownerActorKey] ?? '#93c5fd'),
      statusText,
      step: done ? 9 : info.step,
      reworkCount: tk.reworkCount,
      pmClarifyCount: tk.pmClarifyCount,
      devBranch: tk.devBranch,
      mergeStatus: tk.mergeStatus,
      requiresDbWrite: tk.requiresDbWrite,
      dbAdjustedByUser: tk.dbAdjustedByUser,
      sourceLabel: tk.externalId ? 'Amora' : tk.source === 'whatsapp_amora' ? 'WA → Amora' : 'Manual · Kantor AI',
      isActive: tk.id === state.activeTicketId,
    };
  });

  const items = tickets.slice(0, 3).map((t) => ({
    key: t.ownerKey,
    name: t.id,
    color: t.ownerColor,
    text: `${t.title} — ${t.pdam} · ${t.appName} (${t.statusText})`,
  }));

  const activeCount = scoped.filter((x) => x.stage !== 'done').length;
  const totalRework = scoped.reduce((n, x) => n + x.reworkCount, 0);
  const doneCount = scoped.filter((x) => x.stage === 'done').length;

  return {
    items,
    tickets,
    metrics: [
      { label: 'Total task', nilai: `${scoped.length}`, name: 'PM' },
      { label: 'Task aktif', nilai: `${activeCount}`, name: 'PM' },
      { label: 'Revisi QA', nilai: `${totalRework}x`, name: 'Tester' },
      { label: 'Task selesai', nilai: `${doneCount}`, name: 'PM' },
    ],
  };
}

export interface ParsedReportFile {
  path: string;
  note: string;
}

export interface ParsedReportSections {
  ringkasan: string;
  commitHash: string | null;
  files: ParsedReportFile[];
  qaChecks: string[];
  dbNote: string | null;
  dbQuery: string | null;
}

/** Ubah teks laporan Technical Writer (baik format paragraf maupun terstruktur) menjadi bagian-bagian rapi. */
export function parseReportSections(
  raw: string,
  ticket?: (Pick<MaintenanceTicket, 'id' | 'title'> & { dbQuery?: string | null }) | null,
): ParsedReportSections {
  const clean = String(raw || '').replace(/\r\n?/g, '\n').trim();
  const explicitSql = normalizeSqlQuery(ticket?.dbQuery);
  const inlineSql = extractSqlFromText(clean);
  const dbQuery = explicitSql || inlineSql || null;
  const bodyWithoutFencedSql = clean.replace(/```(?:sql|mysql)?\s*\n[\s\S]*?\n```/gi, '').trim();
  const commitMatch = bodyWithoutFencedSql.match(/\bcommit\s+([0-9a-f]{6,12})\b/i);
  const commitHash = commitMatch ? commitMatch[1]! : null;

  // Ekstrak daftar file berubah seperti `app/.../Controller.php (keterangan)`
  const files: ParsedReportFile[] = [];
  const fileRegex = /(?:app|knowledge|src|server)\/[A-Za-z0-9_./-]+\.(?:php|volt|js|ts|tsx|md|json|css|sql)(?:\s*\([^)]*\))?/g;
  for (const m of bodyWithoutFencedSql.matchAll(fileRegex)) {
    const token = m[0];
    const parenIdx = token.indexOf('(');
    const filePath = (parenIdx > -1 ? token.slice(0, parenIdx) : token).trim();
    const note = parenIdx > -1 ? token.slice(parenIdx + 1, -1).trim() : '';
    if (!files.some((f) => f.path === filePath)) {
      files.push({ path: filePath, note });
    }
  }

  let ringkasan = '';
  const qaChecks: string[] = [];
  let dbNote: string | null = null;

  if (bodyWithoutFencedSql.includes(' | ')) {
    for (const part of bodyWithoutFencedSql.split(' | ').map((s) => s.trim())) {
      if (/^Ringkasan:/i.test(part)) ringkasan = part.replace(/^Ringkasan:\s*/i, '');
      else if (/^QA:/i.test(part)) {
        part
          .replace(/^QA:\s*/i, '')
          .split(/,\s*/)
          .filter(Boolean)
          .forEach((x) => qaChecks.push(x.replace(/\.$/, '')));
      } else if (/^DB:/i.test(part)) {
        const rawDb = part.replace(/^DB:\s*/i, '').trim();
        dbNote = looksLikeSqlStatements(rawDb)
          ? 'Tersedia query SQL eksekusi manual di bawah.'
          : rawDb.replace(/\.$/, '');
      }
    }
  }

  if (!ringkasan) {
    const stripped = bodyWithoutFencedSql.replace(/^Laporan Selesai\s+[A-Z0-9-]+:\s*/i, '');
    const cutIdx = stripped.search(/\b(Branch:|File berubah|Hasil QA:)/i);
    ringkasan = (cutIdx > 0 ? stripped.slice(0, cutIdx) : stripped).replace(/[.\s]+$/, '') || ticket?.title || bodyWithoutFencedSql;
  }

  if (qaChecks.length === 0) {
    const qaMatch = bodyWithoutFencedSql.match(/Hasil QA:\s*(.+)$/i);
    if (qaMatch) {
      qaMatch[1]!
        .split(/,\s*/)
        .map((x) => x.replace(/\.$/, '').trim())
        .filter(Boolean)
        .forEach((x) => qaChecks.push(x));
    }
  }

  if (!dbNote) {
    const dbMatch = bodyWithoutFencedSql.match(/((?:tanpa|perlu|ada)\s+perubahan\s+skema\s+DB[^.]*)/i);
    if (dbMatch) {
      const text = dbMatch[1]!.trim();
      dbNote = text.charAt(0).toUpperCase() + text.slice(1);
    } else if (dbQuery) {
      dbNote = 'Tersedia query SQL eksekusi manual di bawah.';
    }
  }

  return { ringkasan, commitHash, files, qaChecks, dbNote, dbQuery };
}

export type KanbanColumnId = 'todo' | 'in_progress' | 'review_qa' | 'done';

export interface KanbanColumnMeta {
  id: KanbanColumnId;
  title: string;
  dotColor: string;
  targetStage: WorkflowStage;
  desc: string;
}

export const KANBAN_COLUMNS: readonly KanbanColumnMeta[] = [
  {
    id: 'todo',
    title: 'To Do',
    dotColor: '#64748b',
    targetStage: 'intake_pm',
    desc: 'Menunggu analisis PM / klarifikasi',
  },
  {
    id: 'in_progress',
    title: 'In Progress',
    dotColor: '#2563eb',
    targetStage: 'dev_work',
    desc: 'Sedang diproses Developer / AI',
  },
  {
    id: 'review_qa',
    title: 'Review / QA',
    dotColor: '#eab308',
    targetStage: 'qa_test',
    desc: 'Pengecekan QA & laporan Technical Writer',
  },
  {
    id: 'done',
    title: 'Done',
    dotColor: '#10b981',
    targetStage: 'done',
    desc: 'Selesai dikerjakan & siap merge',
  },
];

const KANBAN_STAGE_TO_TITLE: Record<WorkflowStage, string> = {
  intake_pm: 'To Do',
  pm_clarify: 'To Do',
  mapping_pm: 'In Progress',
  dev_work: 'In Progress',
  qa_rework: 'In Progress',
  qa_test: 'Review / QA',
  tech_doc: 'Review / QA',
  pm_approve: 'Review / QA',
  done: 'Done',
};

/** Petakan stage workflow tiket ke 4 kolom Kanban (seperti aplikasi Amora). */
export function ticketKanbanColumn(
  ticket: Pick<MaintenanceTicket, 'id' | 'stage'>,
  runningTicketId?: string | null,
): KanbanColumnId {
  if (ticket.stage === 'done') return 'done';
  if (ticket.stage === 'qa_test' || ticket.stage === 'tech_doc' || ticket.stage === 'pm_approve') return 'review_qa';
  if (
    ticket.stage === 'mapping_pm' ||
    ticket.stage === 'dev_work' ||
    ticket.stage === 'qa_rework' ||
    (ticket.stage === 'intake_pm' && runningTicketId === ticket.id)
  ) {
    return 'in_progress';
  }
  return 'todo';
}

/** Pindahkan tahap workflow tiket secara lokal dari Kanban Board (tidak menulis ke DB Amora). */
export function moveTicketStage(
  state: WorkflowSimState,
  ticketId: string,
  targetStage: WorkflowStage,
  time = '08:30',
): { moved: boolean; state: WorkflowSimState; reason?: string } {
  const cur = state.tickets.find((t) => t.id === ticketId);
  if (!cur) return { moved: false, state, reason: 'Task tidak ditemukan.' };
  if (!(targetStage in STAGE_INFO)) {
    return { moved: false, state, reason: `Stage "${targetStage}" tidak dikenal.` };
  }
  if (cur.stage === targetStage) return { moved: false, state };

  const ownerRole = roleKeyForApp(STAGE_INFO[targetStage].owner, cur.appKey);
  const colTitle = KANBAN_STAGE_TO_TITLE[targetStage] || STAGE_INFO[targetStage].title;
  const updated: MaintenanceTicket = {
    ...cur,
    stage: targetStage,
    reportSummary:
      targetStage === 'done' && !cur.reportSummary
        ? `Ditandai selesai melalui Kanban Board (${colTitle}).`
        : cur.reportSummary,
  };

  const nextTickets = state.tickets.map((t) => (t.id === cur.id ? updated : t));
  const nextLog: WorkflowLog = {
    id: `log-kanban-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ticketId: cur.id,
    time,
    stepNo: 'Kanban',
    from: 'Kanban Board',
    to: OWNER_LABEL[ownerRole] ?? ownerRole,
    message: `${cur.id} dipindahkan ke kolom ${colTitle} (${STAGE_INFO[targetStage].title}).`,
    kind: targetStage === 'done' ? 'success' : 'info',
  };

  return {
    moved: true,
    state: {
      ...state,
      enabled: true,
      activeTicketId: cur.id,
      tickets: nextTickets,
      logs: [nextLog, ...state.logs].slice(0, 60),
    },
  };
}
