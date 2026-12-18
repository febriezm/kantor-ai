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

export type TicketSource = 'whatsapp_amora' | 'amora';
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

export interface AppCatalogItem {
  key: string;
  nama: string;
  knowledgeFile: string;
  repoPath: string;
  gitRepo: string;
  mcpDb: string;
  modulUtama: string[];
  tabelKunci: string[];
  ringkasanKnowledge: string;
}

export interface MaintenanceTicket {
  id: string;
  source: TicketSource;
  pdam: string;
  appKey: string;
  kind: TicketKind;
  title: string;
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
  devBranch: string | null;
  mergeStatus: MergeStatus;
  reportSummary: string | null;
  createdAt: string;
}

export interface WorkflowLog {
  id: string;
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
  summary: string;
  count: number;
  reportedAt: string;
  details: AnomalyDetail[];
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
    nama: 'Aplikasi Inventori',
    knowledgeFile: 'knowledge/inventori.md',
    repoPath: 'c:/laragon/www/dev-inventori-sukapura',
    gitRepo: 'https://git.aurorasystem.co.id/tirta-sukapura/inventori.git',
    mcpDb: 'db_inventori_sukapura',
    modulUtama: ['Master (Barang, Satker, Paket)', 'Pengadaan (DPB, PO, LPB)', 'Pengeluaran (BPB, BKP Cabang)', 'Opname, Retur & Kartu Barang'],
    tabelKunci: ['master_barang', 'simentor_stok', 'simentor_opname_detail', 'simentor_bpb_realisasi', 'simentor_lpb_detail'],
    ringkasanKnowledge: 'PHP 8.4 + Phalcon 5 (Volt). Router app/routes/main.php & anotasi @routeGroup; Model pakai setSource + LoggableModelTrait.',
  },
];

export interface AnomalyRoomTarget {
  pdam: string;
  appKey: string;
  roomKey: 'pm' | 'kerja' | 'meeting' | 'santai';
  roomLabel: string;
  x: number;
  z: number;
  zoom: number;
}

/** Pemetaan ruangan saat klik Card Temuan Anomali (sementara baru aktif 1 PDAM & 1 aplikasi). */
export const ANOMALY_ROOM_ROUTES: readonly AnomalyRoomTarget[] = [
  {
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    roomKey: 'kerja',
    roomLabel: 'Ruang Kerja (Aplikasi Inventori · PDAM Tirta Sukapura)',
    x: -2.0,
    z: 0.3,
    zoom: 1.5,
  },
];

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
};

export const findApp = (appKey: string) => APP_CATALOG.find((a) => a.key === appKey) ?? APP_CATALOG[0]!;

export function createInitialSimState(): WorkflowSimState {
  return {
    enabled: false,
    started: false,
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
    source: TicketSource;
    pdam: string;
    appKey: string;
    kind: TicketKind;
    title: string;
    reporter?: string;
    time?: string;
    requiresDbWrite?: boolean;
  },
): WorkflowSimState {
  const id = `AMR-${state.seq}`;
  const time = input.time ?? '08:30';
  const app = findApp(input.appKey);
  const title = input.title.trim() || `Maintenance ${app.nama}`;
  const needsDb = Boolean(input.requiresDbWrite);
  const ticket: MaintenanceTicket = {
    id,
    source: input.source,
    pdam: input.pdam,
    appKey: app.key,
    kind: input.kind,
    title,
    reporter: input.reporter?.trim() || (input.source === 'whatsapp_amora' ? `PIC ${input.pdam} (WA → Amora)` : `Internal Amora (${input.pdam})`),
    stage: 'intake_pm',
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
    devBranch: null,
    mergeStatus: 'none',
    reportSummary: null,
    createdAt: time,
  };
  return {
    ...state,
    enabled: true,
    started: false,
    seq: state.seq + 1,
    activeTicketId: id,
    tickets: [ticket, ...state.tickets],
    logs: [
      {
        id: `log-${Date.now()}-${state.seq}`,
        time,
        stepNo: '1',
        from: 'pm',
        to: 'pm',
        message: `${id} masuk ke daftar tiket Amora (${input.pdam} · ${app.nama}) untuk dianalisis PM: "${title}".`,
        kind: 'info' as const,
      },
      ...state.logs,
    ].slice(0, 30),
    handoff: { from: 'pm', to: 'pm', color: COLOR_MAP.pm!, label: `${id}: Analisis PM`, ts: Date.now() },
  };
}

export function markNextPmReject(state: WorkflowSimState, reject = true): WorkflowSimState {
  if (!state.activeTicketId) return state;
  return {
    ...state,
    tickets: state.tickets.map((t) => (t.id === state.activeTicketId ? { ...t, forcePmReject: reject } : t)),
  };
}

export function confirmDbAdjusted(state: WorkflowSimState, note?: string, time = '09:30'): WorkflowSimState {
  const cur = state.tickets.find((t) => t.id === state.activeTicketId);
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
        time,
        stepNo: '5b',
        from: 'pm',
        to: 'developer',
        message: msg,
        kind: 'success' as const,
      },
      ...state.logs,
    ].slice(0, 30),
  };
}

export function mergeTicketBranch(state: WorkflowSimState, branch: 'development' | 'production', time = '16:00'): WorkflowSimState {
  const cur = state.tickets.find((t) => t.id === state.activeTicketId);
  if (!cur || !cur.devBranch) return state;
  const mergeStatus: MergeStatus = branch === 'production' ? 'merged_prod' : 'merged_dev';
  return {
    ...state,
    tickets: state.tickets.map((t) => (t.id === cur.id ? { ...t, mergeStatus } : t)),
    logs: [
      {
        id: `log-merge-${state.logs.length + 1}`,
        time,
        stepNo: 'Git',
        from: 'developer',
        to: 'pm',
        message: `Kita melakukan merge branch ${cur.devBranch} ke branch ${branch} untuk ${cur.id}.`,
        kind: 'success' as const,
      },
      ...state.logs,
    ].slice(0, 30),
  };
}

export function markNextQaFail(state: WorkflowSimState, fail = true): WorkflowSimState {
  if (!state.activeTicketId) return state;
  return {
    ...state,
    tickets: state.tickets.map((t) => (t.id === state.activeTicketId ? { ...t, forceQaFail: fail } : t)),
  };
}

export function advanceSimulation(state: WorkflowSimState, opts?: { failQa?: boolean; rejectPm?: boolean; time?: string }): WorkflowSimState {
  const idx = state.tickets.findIndex((t) => t.id === state.activeTicketId);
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
      const note = `Klarifikasi PM #${pmClarifyCount}: detail kasus & langkah reproduksi di ${app.nama} belum jelas, dikembalikan ke Amora untuk dilengkapi.`;
      pmNotes.push(note);
      stepNo = '1b';
      from = 'pm';
      to = 'pm';
      kind = 'rework';
      logMsg = `PM belum memahami ${cur.id} dan mengembalikan task ke Amora (${note})`;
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
    stepNo = '3–5';
    from = 'pm';
    to = 'developer';
    devBranch = devBranch || `${cur.kind === 'request' ? 'feat' : 'fix'}/${cur.id.toLowerCase()}-${cur.appKey}`;
    mergeStatus = 'branch_created';
    logMsg = `PM menugaskan Developer pada ${cur.id}. Developer membuat branch baru ${devBranch} & memuat knowledge Git + MCP ${app.mcpDb} (Read-Only DB).`;
  } else if (cur.stage === 'dev_work') {
    if (cur.requiresDbWrite && !cur.dbAdjustedByUser) {
      stepNo = '5b';
      from = 'developer';
      to = 'pm';
      kind = 'rework';
      logMsg = `Developer hanya bisa Read DB (${app.mcpDb}) pada ${cur.id} — menunggu penyesuaian database oleh kita sebelum lanjut ke Tester QA.`;
    } else {
      nextStage = 'qa_test';
      stepNo = '6';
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
      const note = `Temuan QA #${reworkCount}: validasi edge-case pada ${app.modulUtama[0] ?? app.nama} masih perlu diperbaiki.`;
      qaNotes.push(note);
      stepNo = '7';
      from = 'tester';
      to = 'developer';
      kind = 'rework';
      logMsg = `Tester mengembalikan ${cur.id} ke Developer (${note})`;
    } else {
      nextStage = 'tech_doc';
      stepNo = '8';
      from = 'tester';
      to = 'techwriter';
      logMsg = `Tester menyatakan ${cur.id} lolos tanpa catatan & memerintahkan Technical Writer menyusun laporan.`;
    }
  } else if (cur.stage === 'qa_rework') {
    if (cur.requiresDbWrite && !cur.dbAdjustedByUser) {
      stepNo = '5b';
      from = 'developer';
      to = 'pm';
      kind = 'rework';
      logMsg = `Revisi ${cur.id} menyentuh database (${app.mcpDb}, Read-Only Dev) — tunggu penyesuaian DB oleh kita.`;
    } else {
      nextStage = 'qa_test';
      stepNo = '6';
      from = 'developer';
      to = 'tester';
      logMsg = `Developer menyelesaikan perbaikan revisi #${cur.reworkCount} di branch ${devBranch ?? 'baru'} (${cur.id}) dan mengirim ulang ke Tester.`;
    }
  } else if (cur.stage === 'tech_doc') {
    nextStage = 'pm_approve';
    reportSummary = `Laporan Selesai ${cur.id}: Perbaikan ${cur.kind.toUpperCase()} "${cur.title}" (${cur.pdam} - ${app.nama}, branch ${devBranch ?? '-'}) lolos QA (${reworkCount}x revisi) & terdokumentasi di ${app.knowledgeFile}.`;
    stepNo = '8';
    from = 'techwriter';
    to = 'pm';
    kind = 'success';
    logMsg = `Technical Writer melaporkan ${cur.id} selesai & sesuai beserta dokumen laporan ke PM.`;
  } else if (cur.stage === 'pm_approve') {
    nextStage = 'done';
    mergeStatus = 'ready_for_merge';
    stepNo = '9';
    from = 'pm';
    to = 'pm';
    kind = 'success';
    logMsg = `PM menyetujui ${cur.id}. Branch ${devBranch ?? 'baru'} siap di-merge manual oleh kita ke development / production.`;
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
    devBranch,
    mergeStatus,
    reportSummary,
  };
  const tickets = state.tickets.map((t, i) => (i === idx ? updated : t));
  return {
    ...state,
    enabled: true,
    started: true,
    tickets,
    logs: [
      {
        id: `log-${state.logs.length + 1}-${nextStage}`,
        time,
        stepNo,
        from,
        to,
        message: logMsg,
        kind,
      },
      ...state.logs,
    ].slice(0, 30),
    handoff: { from, to, color: COLOR_MAP[from] ?? '#3a86ff', label: `${cur.id} · Step ${stepNo}`, ts: Date.now() },
  };
}

export function triggerAnomaliReport(
  state: WorkflowSimState,
  opts?: { pdam?: string; appKey?: string; summary?: string; count?: number; details?: AnomalyDetail[] },
): WorkflowSimState {
  const pdam = opts?.pdam ?? FOCUS_SCOPE.pdam;
  const app = findApp(opts?.appKey ?? FOCUS_SCOPE.appKey);
  const rawDetails = (
    Array.isArray(opts?.details) && opts.details.length > 0
      ? opts.details
      : [
          {
            judul: 'Audit sp_simentor_anomali Normal (0 Anomali)',
            rincian: `Belum ada temuan anomali dari sp_simentor_anomali (${pdam} · ${app.nama}).`,
            tabel: 'sp_simentor_anomali',
            jumlah: 0,
            tingkat: 'sedang' as const,
          },
        ]
  ).map((d) => ({ ...d }));
  const count = opts?.count ?? rawDetails.reduce((s, d) => s + d.jumlah, 0);
  const summary =
    opts?.summary?.trim() ||
    `${rawDetails.map((d) => `${d.jumlah} ${d.judul.toLowerCase()}`).join(' & ')} (${pdam} · ${app.nama}).`;
  const finding: AnomalyFinding = {
    id: `ANM-${String(900 + state.anomalies.length)}`,
    pdam,
    appKey: app.key,
    summary,
    count,
    reportedAt: '09:00',
    details: rawDetails,
  };
  return {
    ...state,
    enabled: true,
    started: true,
    anomalies: [finding, ...state.anomalies].slice(0, 12),
    logs: [
      {
        id: `log-anm-${state.anomalies.length + 1}`,
        time: '09:00',
        stepNo: '10',
        from: 'anomali',
        to: 'pm',
        message: `[Audit Harian 09:00] Agen Anomali melaporkan ${count} temuan (${pdam} · ${app.nama}) ke PM.`,
        kind: 'anomali' as const,
      },
      ...state.logs,
    ].slice(0, 30),
    handoff: { from: 'anomali', to: 'pm', color: COLOR_MAP.anomali!, label: `Laporan Anomali 09:00 → PM`, ts: Date.now() },
  };
}

export function applyWorkflowToDesks(baseDesks: readonly DeskState[], state: WorkflowSimState, preserveSchedule = false): DeskState[] {
  const standbyDesk = (d: DeskState): DeskState => ({
    ...d,
    doing: { activity: 'kerja', label: 'siap bertugas' },
    bubble: null,
    waiting: [],
    urgent: [],
  });
  if (!state.enabled) {
    if (preserveSchedule) return [...baseDesks];
    return baseDesks.map((d) => ({
      ...d,
      doing: { activity: 'siaga', label: 'santai' },
      bubble: null,
      waiting: [],
      urgent: [],
    }));
  }
  if (!state.started) return baseDesks.map(standbyDesk);
  const active = state.tickets.find((t) => t.id === state.activeTicketId) ?? state.tickets[0] ?? null;
  const latestAnomali = state.anomalies[0] ?? null;
  const openTickets = state.tickets.filter((t) => t.stage !== 'done');
  const isAnomaliHandoff = state.handoff?.from === 'anomali' && state.handoff?.to === 'pm';

  return baseDesks.map((d) => {
    const key = d.desk.key;
    if (isAnomaliHandoff) {
      if (key === 'anomali' && latestAnomali) {
        return {
          ...d,
          doing: { activity: 'kerja', label: `lapor ${latestAnomali.count} anomali ke PM` },
          bubble: `Melaporkan ${latestAnomali.count} temuan anomali ${latestAnomali.pdam} (audit 09:00) ke PM.`,
          waiting: [`Sampaikan ${latestAnomali.count} temuan ${latestAnomali.pdam} (${findApp(latestAnomali.appKey).nama}) ke PM`],
          urgent: latestAnomali.count >= 10 ? [`${latestAnomali.count} anomali butuh atensi PM`] : [],
        };
      }
      if (key === 'pm' && latestAnomali) {
        return {
          ...d,
          doing: { activity: 'laporan', label: `terima audit ${latestAnomali.pdam}` },
          bubble: `Menerima laporan ${latestAnomali.count} anomali ${latestAnomali.pdam} dari agen Anomali.`,
          waiting: [`Tindak lanjuti ${latestAnomali.count} anomali ${latestAnomali.pdam}`],
          urgent: [],
        };
      }
      return standbyDesk(d);
    }
    if (!active) return standbyDesk(d);
    const app = findApp(active.appKey);
    const info = STAGE_INFO[active.stage];
    const isOwner = active.stage !== 'done' && info.owner === key;

    if (key === 'pm') {
      if (!isOwner && active.stage !== 'done') return standbyDesk(d);
      const waiting =
        active.stage === 'done'
          ? []
          : openTickets.slice(0, 3).map((t) => `${t.id} — ${t.title} (${t.pdam})`);
      const pmBubble =
        active.stage === 'done'
          ? `Task ${active.id} (${active.pdam} · ${app.nama}) selesai; branch ${active.devBranch ?? 'baru'} siap di-merge oleh kita.`
          : active.stage === 'pm_clarify'
            ? `Task ${active.id} belum cukup jelas — dikembalikan ke Amora untuk klarifikasi sebelum dikerjakan.`
            : active.stage === 'intake_pm'
              ? `Menganalisis pemahaman task ${active.id} (${active.pdam} · ${app.nama}): "${active.title}".`
              : active.stage === 'mapping_pm'
                ? `Sudah paham isi ${active.id} — memetakan & menugaskan ke Developer (${app.gitRepo}).`
                : `Menyetujui laporan ${active.id} dari Technical Writer & menutup task di Amora.`;
      return {
        ...d,
        doing: { activity: active.stage === 'pm_approve' ? 'laporan' : 'kerja', label: `${info.deskLabel} (${active.id})` },
        bubble: pmBubble,
        waiting,
        urgent: active.stage === 'pm_clarify' ? [`Butuh klarifikasi Amora pada ${active.id}`] : [],
      };
    }

    if (key === 'developer') {
      if (!isOwner) return standbyDesk(d);
      const isRework = active.stage === 'qa_rework';
      const waitDb = active.requiresDbWrite && !active.dbAdjustedByUser;
      return {
        ...d,
        doing: {
          activity: 'kerja',
          label: waitDb ? `tunggu DB manual (${active.id})` : isRework ? `revisi #${active.reworkCount} (${active.id})` : `branch ${active.devBranch ?? active.id}`,
        },
        bubble: waitDb
          ? `Hanya Read DB (${app.mcpDb}) pada ${active.id} — menunggu kita menyesuaikan perubahan database secara manual.`
          : isRework
            ? `Memperbaiki revisi #${active.reworkCount} di branch ${active.devBranch ?? 'baru'}: ${active.qaNotes[active.qaNotes.length - 1] ?? active.title}.`
            : `Buka branch ${active.devBranch ?? 'baru'}, baca Git (${app.knowledgeFile}) + Read MCP ${app.mcpDb} untuk "${active.title}".`,
        waiting: [
          waitDb
            ? `Tunggu kita menyesuaikan DB ${app.mcpDb} untuk ${active.id}`
            : `Selesaikan perbaikan ${active.id} pada branch ${active.devBranch ?? 'baru'}`,
        ],
        urgent: waitDb
          ? [`Developer Read-Only DB: ${active.id} butuh penyesuaian DB oleh kita`]
          : isRework
            ? [`Revisi bug QA #${active.reworkCount} pada ${active.id}`]
            : [],
      };
    }

    if (key === 'tester') {
      if (!isOwner) return standbyDesk(d);
      return {
        ...d,
        doing: { activity: 'kerja', label: `uji QA (${active.id})` },
        bubble: `Menguji branch ${active.devBranch ?? 'baru'} (${active.pdam} · ${app.nama}) berbekal Git knowledge & MCP ${app.mcpDb}.`,
        waiting: [`Verifikasi kelayakan & skenario uji ${active.id}`],
        urgent: [],
      };
    }

    if (key === 'techwriter') {
      if (!isOwner) return standbyDesk(d);
      return {
        ...d,
        doing: { activity: 'laporan', label: `tulis laporan (${active.id})` },
        bubble: active.reportSummary ?? `Menyusun dokumentasi Git & laporan penyelesaian ${active.id} (${active.pdam} · ${app.nama}) untuk PM.`,
        waiting: [`Serahkan laporan selesai ${active.id} ke PM`],
        urgent: [],
      };
    }

    return standbyDesk(d);
  });
}

const OWNER_LABEL: Record<string, string> = {
  pm: 'PM',
  developer: 'Developer',
  tester: 'Tester',
  techwriter: 'Technical Writer',
};

/** Ringkasan Mission Board & metrik task langsung dari state Simulasi Maintenance PDAM. */
export function simulationBoard(state: WorkflowSimState) {
  const tickets = state.tickets.map((tk) => {
    const info = STAGE_INFO[tk.stage];
    const done = tk.stage === 'done';
    const running = state.enabled && state.started;
    const statusText = done
      ? tk.mergeStatus === 'merged_prod'
        ? 'Merged: production'
        : tk.mergeStatus === 'merged_dev'
          ? 'Merged: development'
          : 'Selesai · Siap Merge'
      : running
        ? info.title
        : 'Antrean Analisis PM';
    const appName = findApp(tk.appKey).nama;
    return {
      id: tk.id,
      kind: tk.kind,
      title: tk.title,
      pdam: tk.pdam,
      appName,
      ownerKey: info.owner,
      ownerName: done ? 'Selesai' : (OWNER_LABEL[info.owner] ?? info.owner),
      ownerColor: done ? '#4ade80' : tk.stage === 'pm_clarify' ? '#f87171' : (COLOR_MAP[info.owner] ?? '#93c5fd'),
      statusText,
      step: done ? 9 : running ? info.step : 0,
      reworkCount: tk.reworkCount,
      pmClarifyCount: tk.pmClarifyCount,
      devBranch: tk.devBranch,
      mergeStatus: tk.mergeStatus,
      requiresDbWrite: tk.requiresDbWrite,
      dbAdjustedByUser: tk.dbAdjustedByUser,
      sourceLabel: tk.source === 'whatsapp_amora' ? 'WA → Amora' : 'Amora',
      isActive: tk.id === state.activeTicketId,
    };
  });

  const items = tickets.slice(0, 3).map((t) => ({
    key: t.ownerKey,
    name: t.id,
    color: t.ownerColor,
    text: `${t.title} — ${t.pdam} · ${t.appName} (${t.statusText})`,
  }));

  const activeCount = state.tickets.filter((x) => x.stage !== 'done').length;
  const totalRework = state.tickets.reduce((n, x) => n + x.reworkCount, 0);
  const doneCount = state.tickets.filter((x) => x.stage === 'done').length;

  return {
    items,
    tickets,
    metrics: [
      { label: 'Total task', nilai: `${state.tickets.length}`, name: 'PM' },
      { label: 'Task aktif', nilai: `${activeCount}`, name: 'PM' },
      { label: 'Revisi QA', nilai: `${totalRework}x`, name: 'Tester' },
      { label: 'Task selesai', nilai: `${doneCount}`, name: 'PM' },
    ],
  };
}
