import { useEffect, useRef, useState } from 'react';
import AutoNotice from './AutoNotice';
import type { AiLiveTokenUsage } from './AiSettingCard';
import DiffModal from './DiffModal';
import { AppIcon, IconLabel } from './Icons';
import SqlQueryCard from './SqlQueryCard';
import type { SkillsSummary } from './SkillsTab';
import { formatLogStepBadge, printTechnicalReport } from './reportPrint';
import {
  APP_CATALOG,
  OWNER_LABEL,
  STAGE_INFO,
  attachmentDisplayName,
  buildMergedClarifiedTitle,
  findApp,
  formatIndoDateInput,
  parseReportSections,
  summarizeLatestAnomalies,
  type TaskChecklistItem,
  type WorkflowSimState,
  type WorkflowStage,
} from './workflow';

export interface ConnectionCheckItem {
  ok: boolean;
  configured?: boolean;
  database?: string;
  message: string;
}

export interface AmoraFloorTestResult {
  ok: boolean;
  configured: boolean;
  floor: number;
  appKey: string;
  activeTasks?: number;
  doneTasks?: number;
  writeBackEnabled?: boolean;
  message: string;
}

export interface RustrakFloorStatus {
  floor: number;
  appKey: string;
  configured: boolean;
  autoSync: boolean;
  baseUrl: string;
  publicUrl: string;
  rrwebBaseUrl: string;
  rrwebPublicUrl: string;
  projectIds: number[];
  tokenConfigured: boolean;
  tokenSource?: string;
}

export interface RustrakIntegrationStatus {
  configured: boolean;
  webhookSecretConfigured: boolean;
  webhookPath: string;
  floors: Record<string, RustrakFloorStatus>;
}

export interface RustrakFloorTestResult {
  floor: number;
  appKey: string;
  configured: boolean;
  ok: boolean;
  rustrakOk?: boolean;
  rrwebOk?: boolean;
  rrwebFiles?: number;
  protocol?: string;
  projectIds?: number[];
  message: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  allOk: boolean;
  testedAt: string;
  mcpInventori: ConnectionCheckItem;
  mcpAkuntansi: ConnectionCheckItem;
  amora: ConnectionCheckItem & { mode?: string; activeTasks?: number; floors?: Record<string, AmoraFloorTestResult> };
  rustrak?: { ok: boolean; configured: boolean; message: string; floors?: Record<string, RustrakFloorTestResult> };
  skills: { ok: boolean; count: number; activeCount: number; message: string };
}

export interface FloorAccessItem {
  floor: number;
  required: boolean;
  unlocked: boolean;
  operator: string | null;
  unlockedAt?: string | null;
}

export interface FloorAccessState {
  anyRequired: boolean;
  sessionHours: number;
  floors: Record<string, FloorAccessItem>;
}

export interface AmoraJwtMeta {
  valid: boolean;
  expired: boolean;
  username?: string | null;
  userId?: string | null;
  name?: string | null;
  role?: string | null;
  expiresAt?: string | null;
  expiresInDays?: number | null;
  reason?: string;
}

export interface AmoraFloorStatus {
  floor: number;
  appKey: string;
  label: string;
  configured: boolean;
  hasAuth: boolean;
  tokenSource?: string;
  tokenMeta?: AmoraJwtMeta | null;
  userId?: string | null;
  userName?: string | null;
  writeBackEnabled?: boolean;
}

export interface GitFloorCredentialsStatus {
  floor: number;
  appKey: string;
  label: string;
  configured: boolean;
  username: string | null;
  tokenMask: string | null;
  source: 'db_secret' | 'env_floor' | 'env_global' | 'none';
  updatedAt: string | null;
}

export interface EmailDeliveryItem {
  scope: 'global' | 'floor1' | 'floor2';
  scopeLabel: string;
  to: string[];
  totalCount: number;
  ok: boolean;
  messageId?: string | null;
  error?: string;
}

export interface EmailIntegrationStatus {
  enabled: boolean;
  smtpConfigured: boolean;
  anyRecipientConfigured: boolean;
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
  hasPass: boolean;
  passMask: string | null;
  toGlobalList: string[];
  toFloor1List: string[];
  toFloor2List: string[];
  toGlobalText: string;
  toFloor1Text: string;
  toFloor2Text: string;
  smtpSource: 'db_secret' | 'env' | 'none';
  recipientsSource: 'db_secret' | 'env' | 'none';
  updatedAt: string | null;
  lastVerifyStatus?: {
    at: string;
    ok: boolean;
    host: string;
    port: number;
    secure: boolean;
    user: string | null;
    error: string | null;
  } | null;
  lastTestStatus?: {
    at: string;
    ok: boolean;
    scope: string;
    to: string[];
    messageId: string | null;
    error: string | null;
  } | null;
  lastAnomalyDelivery: {
    at: string;
    dateLabel: string;
    timeLabel: string;
    ok: boolean;
    partialOk: boolean;
    deliveries: EmailDeliveryItem[];
  } | null;
  lastTaskDelivery?: {
    at: string;
    ticketId: string;
    title: string;
    floor: number;
    trigger: string;
    dateLabel: string;
    timeLabel: string;
    ok: boolean;
    partialOk: boolean;
    deliveries: EmailDeliveryItem[];
  } | null;
}

export interface TelegramFloorStatus {
  floor: number;
  configured: boolean;
  hasOwnToken: boolean;
  tokenMask: string | null;
  tokenSource: string;
  usingGlobalFallback: boolean;
  botUsername: string | null;
  chatText: string;
  chatCount: number;
}

export interface TelegramIntegrationStatus {
  enabled: boolean;
  interactiveEnabled: boolean;
  configured: boolean;
  events: {
    newAmoraTask: boolean;
    rustrakBug: boolean;
    pmClarify: boolean;
    taskDone: boolean;
    anomalyAudit: boolean;
  };
  global: {
    hasToken: boolean;
    tokenMask: string | null;
    tokenSource: string;
    botUsername: string | null;
    chatText: string;
    chatCount: number;
  };
  floors: Record<string, TelegramFloorStatus>;
  poller?: {
    activeBots: number;
    running: boolean;
    lastError: string | null;
  } | null;
  updatedAt?: string | null;
  lastStatus?: {
    at: string;
    ok: boolean;
    scope: string;
    message: string;
  } | null;
}

export interface IntegrationStatus {
  amora: {
    configured: boolean;
    mode?: 'mcp' | 'rest' | 'none';
    restConfigured?: boolean;
    mcpConfigured?: boolean;
    mcpFallbackAvailable?: boolean;
    mcpUrl?: string;
    database?: string;
    tool?: string;
    view?: string;
    baseUrl: string;
    hasAuth?: boolean;
    tokenSource?: string;
    tokenMeta?: AmoraJwtMeta | null;
    writeBackEnabled?: boolean;
    webhookEnabled?: boolean;
    floors?: Record<string, AmoraFloorStatus>;
  };
  mcp: {
    http: { name: string; database: string; configured: boolean };
    akuntansi?: { name: string; database: string; configured: boolean };
    anyConfigured: boolean;
  };
  git?: {
    anyConfigured: boolean;
    floors: Record<string, GitFloorCredentialsStatus>;
  };
  email?: EmailIntegrationStatus;
  telegram?: TelegramIntegrationStatus;
  rustrak?: RustrakIntegrationStatus;
  skills?: SkillsSummary;
}

export interface KnowledgeDoc {
  appKey: string;
  file: string;
  title: string;
  content: string;
  updatedAt: string;
}

export interface ExecutionFeedItem {
  id: string;
  time: string;
  icon: string;
  title: string;
  detail: string;
  kind: string;
}

export interface ExecutionRepoSnapshot {
  branch: string;
  dirtyFiles: string[];
  lastCommit: string;
  workspaceMode?: 'worktree' | 'branch';
  workDir?: string;
}

export interface ExecutionStatus {
  status: 'idle' | 'running' | 'done' | 'error';
  runningTicketId: string | null;
  lastTicketId: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  pid?: number | null;
  logFile?: string | null;
  currentAction?: string | null;
  lastMessage: string | null;
  conversationId: string | null;
  liveUsage?: AiLiveTokenUsage | null;
  feed?: ExecutionFeedItem[];
  repo?: ExecutionRepoSnapshot | null;
}

interface Props {
  open: boolean;
  hideToggle?: boolean;
  onToggleOpen: () => void;
  state: WorkflowSimState;
  onSyncState?: (nextState: WorkflowSimState) => void;
  workerOnline?: boolean;
  aiLocked?: boolean;
  floorAccess?: FloorAccessState | null;
  onUnlockFloor?: (floor: number, key: string, operator?: string) => Promise<{ ok: boolean; error?: string }>;
  onLockFloor?: (floor: number | 'all') => Promise<void> | void;
  execution?: ExecutionStatus | null;
  pendingExecTicketId?: string | null;
  onOpenCreateTask?: () => void;
  onOpenKanban?: () => void;
  onDeleteTicket?: (ticketId: string) => void;
  onExecuteTicket: (ticketId: string, focusChecklist?: TaskChecklistItem[]) => void;
  onStopExecution: () => void;
  onClarifyTicket: (ticketId: string, clarification: string) => void;
  onConfirmDb: (ticketId?: string) => void;
  onTriggerAnomali: (appKey?: string) => void;
  onResolveRustrakIssue?: (ticketId: string) => void;
  onReset: () => void;
  activeFloor?: 1 | 2 | 'all';
}

const PIPELINE: { stage: WorkflowStage; role: string; title: string; desc: string; isLoop?: boolean }[] = [
  { stage: 'intake_pm', role: 'PM', title: 'Analisis Task', desc: 'Memeriksa kejelasan deskripsi & tujuan pekerjaan' },
  { stage: 'pm_clarify', role: 'Klarifikasi', title: 'Dikembalikan ke User', desc: 'Task butuh detail tambahan sebelum dikerjakan', isLoop: true },
  { stage: 'mapping_pm', role: 'PM', title: 'Pemetaan & Penugasan', desc: 'Menentukan modul terkait & menugaskan Developer' },
  { stage: 'dev_work', role: 'Developer', title: 'Pengerjaan Kode', desc: 'Membuat branch baru & ubah kode (DB Read-Only)' },
  { stage: 'qa_test', role: 'Tester', title: 'Pengujian (QA)', desc: 'Uji sintaks PHP, diff kode & query database' },
  { stage: 'qa_rework', role: 'Revisi QA', title: 'Perbaikan Temuan QA', desc: 'Dikembalikan ke Developer untuk diperbaiki', isLoop: true },
  { stage: 'tech_doc', role: 'Tech Writer', title: 'Penyusunan Laporan', desc: 'Merangkum file berubah, hasil uji & catatan rilis' },
];

export default function SimPanel({
  open,
  hideToggle,
  onToggleOpen,
  state,
  onSyncState,
  workerOnline,
  aiLocked = false,
  floorAccess = null,
  onUnlockFloor,
  onLockFloor,
  execution,
  pendingExecTicketId = null,
  onOpenCreateTask,
  onOpenKanban,
  onDeleteTicket,
  onExecuteTicket,
  onStopExecution,
  onClarifyTicket,
  onConfirmDb,
  onTriggerAnomali,
  onResolveRustrakIssue,
  onReset,
  activeFloor = 1,
}: Props) {
  const [clarifyFollowUp, setClarifyFollowUp] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [rawLogOpen, setRawLogOpen] = useState(false);
  const [rawLogLoading, setRawLogLoading] = useState(false);
  const [rawLogText, setRawLogText] = useState('');
  const [savedExecMap, setSavedExecMap] = useState<
    Record<
      string,
      {
        status: 'done' | 'error';
        startedAt?: number | null;
        finishedAt?: number | null;
        durationSec?: number | null;
        conversationId?: string | null;
        lastMessage?: string | null;
        feed: ExecutionFeedItem[];
      }
    >
  >({});
  const [diffTicketId, setDiffTicketId] = useState<string | null>(null);
  const [focusChecklistMap, setFocusChecklistMap] = useState<Record<string, string[]>>({});
  const [doneChecklistOpen, setDoneChecklistOpen] = useState(false);
  const [floorKeyInput, setFloorKeyInput] = useState('');
  const [floorOperatorInput, setFloorOperatorInput] = useState('');
  const [floorUnlockBusy, setFloorUnlockBusy] = useState(false);
  const [floorUnlockErr, setFloorUnlockErr] = useState<string | null>(null);
  const [unlockPickFloor, setUnlockPickFloor] = useState<1 | 2>(1);

  const floorTitle = activeFloor === 2 ? 'Lt. 2 · Akuntansi' : activeFloor === 1 ? 'Lt. 1 · Inventori' : 'Semua Lantai';
  const scopedTickets = activeFloor === 'all' ? state.tickets : state.tickets.filter((t) => findApp(t.appKey).floor === activeFloor);
  const scopedAnomalies = activeFloor === 'all' ? state.anomalies : state.anomalies.filter((a) => findApp(a.appKey).floor === activeFloor);
  const scopedLogs = activeFloor === 'all'
    ? state.logs
    : state.logs.filter((l) => (activeFloor === 2 ? l.from.endsWith('_ak') || l.to.endsWith('_ak') : !l.from.endsWith('_ak') && !l.to.endsWith('_ak')));
  const active = state.activeTicketId ? (scopedTickets.find((t) => t.id === state.activeTicketId) ?? null) : null;
  const activeTaskLogs = active
    ? scopedLogs.filter((l) => (l.ticketId ? l.ticketId === active.id : l.message.includes(active.id)))
    : scopedLogs;
  const chronologicalTaskLogs = [...activeTaskLogs].reverse();

  const floorStatus = (fl: number): FloorAccessItem | null => floorAccess?.floors?.[String(fl)] ?? null;
  const targetFloorNum: number = active
    ? findApp(active.appKey).floor
    : activeFloor === 'all'
      ? unlockPickFloor
      : activeFloor;
  const targetFloorAuth = floorStatus(targetFloorNum);
  const floorKeyLocked = Boolean(workerOnline && targetFloorAuth?.required && !targetFloorAuth.unlocked);
  const anyFloorKeyLocked = Boolean(
    workerOnline && floorAccess?.floors && Object.values(floorAccess.floors).some((f) => f.required && !f.unlocked),
  );
  const actionBlocked = aiLocked || floorKeyLocked;

  const submitFloorUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUnlockFloor || !floorKeyInput.trim() || floorUnlockBusy) return;
    setFloorUnlockErr(null);
    setFloorUnlockBusy(true);
    try {
      const res = await onUnlockFloor(targetFloorNum, floorKeyInput, floorOperatorInput.trim() || undefined);
      if (res.ok) {
        setFloorKeyInput('');
      } else {
        setFloorUnlockErr(res.error || `Key Lantai ${targetFloorNum} tidak valid.`);
      }
    } finally {
      setFloorUnlockBusy(false);
    }
  };
  const termBodyRef = useRef<HTMLDivElement | null>(null);
  const activeApp = findApp(active?.appKey ?? (activeFloor === 2 ? 'akuntansi' : 'inventori'));
  const activeIdx = active
    ? active.stage === 'pm_approve' || active.stage === 'done'
      ? PIPELINE.length
      : PIPELINE.findIndex((x) => x.stage === active.stage)
    : -1;
  const openCount = scopedTickets.filter((t) => t.stage !== 'done').length;
  const anomCount = summarizeLatestAnomalies(state.anomalies, activeFloor).totalCount;

  useEffect(() => {
    setClarifyFollowUp('');
    setStepsExpanded(false);
    setRawLogOpen(false);
    setRawLogText('');
    setDiffTicketId(null);
  }, [active?.id, active?.stage, active?.pmClarifyCount]);

  useEffect(() => {
    if (!execution || execution.status === 'running') return;
    const tid = execution.lastTicketId;
    if (!tid) return;
    setFocusChecklistMap((prev) => {
      if (!(tid in prev)) return prev;
      const next = { ...prev };
      delete next[tid];
      return next;
    });
  }, [execution?.status, execution?.lastTicketId, execution?.finishedAt]);

  const loadRawLog = async (ticketId: string) => {
    if (!ticketId || !workerOnline) return;
    setRawLogLoading(true);
    try {
      const res = await fetch(`/api/execution/logs?ticketId=${encodeURIComponent(ticketId)}&tail=250`);
      const data = res.ok ? await res.json() : null;
      setRawLogText(data?.exists && data?.content ? String(data.content) : 'Belum ada file log persisten untuk task ini.');
    } catch {
      setRawLogText('Gagal memuat log eksekusi dari backend worker.');
    } finally {
      setRawLogLoading(false);
    }
  };

  const isPreparingThis = Boolean(active && pendingExecTicketId === active.id);
  const isRunningThis = Boolean(active && execution?.status === 'running' && execution.runningTicketId === active.id);
  const isBusyOther = Boolean(
    active &&
      ((execution?.status === 'running' && execution.runningTicketId && execution.runningTicketId !== active.id) ||
        (pendingExecTicketId && pendingExecTicketId !== active.id)),
  );
  const hasMatchedCompletedExec = Boolean(
    active &&
      execution &&
      execution.lastTicketId === active.id &&
      (active.stage !== 'intake_pm' || execution.status === 'error') &&
      Boolean(execution.lastMessage || (execution.feed && execution.feed.length > 0)),
  );
  const savedExec = active ? (savedExecMap[active.id] ?? null) : null;
  const hasPersistedTaskExec = Boolean(
    active && (active.stage !== 'intake_pm' || Boolean(active.reportSummary) || activeTaskLogs.length > 0 || savedExec),
  );
  const showExecPanel = Boolean(active && (isPreparingThis || isRunningThis || hasMatchedCompletedExec || hasPersistedTaskExec));
  const execBelongsToActive = Boolean(active && execution && (execution.runningTicketId === active.id || (hasMatchedCompletedExec && execution.lastTicketId === active.id)));

  useEffect(() => {
    if (!active || !workerOnline || isRunningThis || execBelongsToActive) return;
    if (active.stage === 'intake_pm' && !active.reportSummary && activeTaskLogs.length === 0) return;
    if (savedExecMap[active.id]) return;
    let cancelled = false;
    fetch(`/api/execution/logs?ticketId=${encodeURIComponent(active.id)}&tail=250`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.summary) return;
        setSavedExecMap((prev) => ({ ...prev, [active.id]: data.summary }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [active, workerOnline, isRunningThis, execBelongsToActive, activeTaskLogs.length, savedExecMap]);

  const fallbackTaskFeed: ExecutionFeedItem[] =
    !execBelongsToActive && !(savedExec?.feed?.length) && chronologicalTaskLogs.length > 0
      ? chronologicalTaskLogs.map((l) => ({
          id: l.id,
          time: l.time,
          icon: l.kind === 'success' ? 'ok' : l.kind === 'rework' ? 'rework' : 'gear',
          title: `${OWNER_LABEL[l.from] ?? l.from} (${l.stepNo})`,
          detail: l.message,
          kind: l.kind === 'success' ? 'success' : l.kind === 'rework' ? 'warn' : 'info',
        }))
      : [];

  const chronologicalFeed = execBelongsToActive && execution?.feed
    ? [...execution.feed].reverse()
    : savedExec?.feed?.length
      ? [...savedExec.feed].reverse()
      : fallbackTaskFeed;

  useEffect(() => {
    if (!termBodyRef.current || !showExecPanel) return;
    termBodyRef.current.scrollTop = termBodyRef.current.scrollHeight;
  }, [chronologicalFeed.length, execution?.currentAction, showExecPanel]);

  useEffect(() => {
    if (!isRunningThis) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isRunningThis]);

  const elapsedSec =
    execBelongsToActive && execution?.startedAt
      ? Math.max(0, Math.floor(((isRunningThis ? nowTick : (execution.finishedAt ?? nowTick)) - execution.startedAt) / 1000))
      : savedExec?.durationSec
        ? savedExec.durationSec
        : savedExec?.startedAt && savedExec?.finishedAt
          ? Math.max(0, Math.floor((savedExec.finishedAt - savedExec.startedAt) / 1000))
          : 0;
  const elapsedLabel = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;
  const displayExecStatus = execBelongsToActive ? (execution?.status ?? 'idle') : (savedExec?.status ?? (active?.stage === 'pm_clarify' ? 'error' : 'done'));
  const displayConversationId = execBelongsToActive ? execution?.conversationId : (savedExec?.conversationId ?? null);

  const hasWork = openCount > 0 || anomCount > 0;
  const visibleSteps = active
    ? PIPELINE.filter(
        (st) =>
          (st.stage !== 'pm_clarify' || active.pmClarifyCount > 0 || active.stage === 'pm_clarify') &&
          (st.stage !== 'qa_rework' || active.reworkCount > 0 || active.stage === 'qa_rework'),
      )
    : [];

  const card = open ? (
    <section className="ko-sim ko-sim-panel" aria-label="Panel Maintenance PDAM">
          <div className="ko-sim-head">
            <div>
              <b>Maintenance PDAM · {floorTitle}</b>
              <small className="ko-ico-label compact">
                <span className={`ko-sim-led${workerOnline ? ' on' : ''}`} />
                <span>{workerOnline ? 'Worker & MCP Aktif' : 'Mode Offline'} · Actor bergerak otomatis</span>
              </small>
            </div>
            <div className="ko-sim-head-acts">
              <button
                type="button"
                disabled={anyFloorKeyLocked}
                onClick={onReset}
                title={anyFloorKeyLocked ? 'Buka Key semua lantai terlebih dahulu sebelum Reset' : 'Bersihkan seluruh task'}
              >
                Reset
              </button>
              <button type="button" className="ko-sim-close-btn" onClick={onToggleOpen} title="Tutup panel">
                <span className="ko-btn-ico" aria-hidden="true">
                  <AppIcon name="close" size={14} />
                </span>
                <span>Tutup</span>
              </button>
            </div>
          </div>

          {workerOnline && targetFloorAuth?.required && (
            targetFloorAuth.unlocked ? (
              <div className="ko-floor-auth ok">
                <IconLabel icon="unlock" size={14}>
                  <>Akses <b>Lt. {targetFloorNum}</b> terbuka{targetFloorAuth.operator ? ` · ${targetFloorAuth.operator}` : ''}</>
                </IconLabel>
                {onLockFloor && (
                  <button type="button" onClick={() => onLockFloor(targetFloorNum)} title={`Kunci kembali akses Lantai ${targetFloorNum}`}>
                    <IconLabel icon="lock" size={13}>{`Kunci Lt. ${targetFloorNum}`}</IconLabel>
                  </button>
                )}
              </div>
            ) : (
              <form className="ko-floor-auth locked" onSubmit={submitFloorUnlock}>
                <div className="ko-floor-auth-head">
                  <b>
                    <IconLabel icon="key" size={14}>{`Kunci Akses Lantai ${targetFloorNum} Diperlukan`}</IconLabel>
                  </b>
                  {activeFloor === 'all' && !active && (
                    <div className="ko-floor-auth-pick">
                      <button type="button" className={unlockPickFloor === 1 ? 'active' : ''} onClick={() => setUnlockPickFloor(1)}>
                        Lt. 1
                      </button>
                      <button type="button" className={unlockPickFloor === 2 ? 'active' : ''} onClick={() => setUnlockPickFloor(2)}>
                        Lt. 2
                      </button>
                    </div>
                  )}
                </div>
                <small>
                  Eksekusi AI, + Buat Task, Cek Anomali, dan aksi Git di Lantai {targetFloorNum} hanya bisa dijalankan oleh pemegang Key Lantai {targetFloorNum}.
                </small>
                <div className="ko-floor-auth-inputs">
                  <input
                    type="text"
                    value={floorOperatorInput}
                    onChange={(e) => setFloorOperatorInput(e.target.value)}
                    placeholder="Nama operator (opsional)"
                    autoComplete="username"
                  />
                  <input
                    type="password"
                    value={floorKeyInput}
                    onChange={(e) => setFloorKeyInput(e.target.value)}
                    placeholder={`Key Lantai ${targetFloorNum}...`}
                    autoComplete="current-password"
                  />
                  <button type="submit" disabled={floorUnlockBusy || !floorKeyInput.trim()}>
                    {floorUnlockBusy ? (
                      <AppIcon name="loader" size={14} />
                    ) : (
                      <IconLabel icon="unlock" size={14}>{`Buka Lt. ${targetFloorNum}`}</IconLabel>
                    )}
                  </button>
                </div>
                <AutoNotice variant="error" message={floorUnlockErr} onDone={() => setFloorUnlockErr(null)} />
              </form>
            )
          )}

          {aiLocked && (
            <div className="ko-sim-gov warn" style={{ margin: '0 0 8px' }}>
              <div>
                <b>
                  <IconLabel icon="lock" size={14}>Akun Antigravity Belum Login / Sedang Ganti Akun</IconLabel>
                </b>
                <small>Maintenance PDAM &amp; Cek Anomali tidak dapat dilakukan sampai akun Antigravity berhasil login di menu Setting.</small>
              </div>
            </div>
          )}

            <div className="ko-sim-body">
              {active ? (
                <>
                  <div className="ko-sim-card">
                    <div className="ko-sim-card-top">
                      <b>{active.id} · {active.pdam}</b>
                      <span className={`ko-sim-badge ${active.stage === 'qa_rework' ? 'warn' : active.stage === 'done' ? 'ok' : ''}`}>
                        Lt. {activeApp.floor} · {active.kind.toUpperCase()}
                        {active.reworkCount > 0 ? ` · ${active.reworkCount}x QA` : ''}
                      </span>
                    </div>
                    <p>{active.title}</p>
                    <div className="ko-sim-meta-row">
                      <span>{activeApp.nama}</span>
                      {active.source === 'rustrak' ? (
                        <span className="ko-rustrak-pill">Rustrak · Anomali → PM</span>
                      ) : (
                        <span>{active.externalId ? 'Amora' : active.source === 'whatsapp_amora' ? 'WA → Amora' : 'Manual · Kantor AI'}</span>
                      )}
                      {active.categories?.map((c) => (
                        <code key={c}>{c}</code>
                      ))}
                      {active.deadline && <span>Target: {formatIndoDateInput(active.deadline)}</span>}
                      {active.checklist && active.checklist.length > 0 && (
                        <span>Checklist: {active.checklist.filter((x) => x.done).length}/{active.checklist.length}</span>
                      )}
                      {active.attachments && active.attachments.length > 0 && (
                        <IconLabel icon="paperclip" size={12} gap={4}>{`${active.attachments.length} Lampiran`}</IconLabel>
                      )}
                      {active.devBranch && (
                        <code className="ko-ico-label compact">
                          <AppIcon name="git-branch" size={12} />
                          <span>{active.devBranch}</span>
                        </code>
                      )}
                    </div>
                    {active.observability && (() => {
                      const obs = active.observability;
                      const reportLabel =
                        obs.reportType === 'user_report'
                          ? 'Laporan User'
                          : obs.reportType === 'php_error'
                            ? 'PHP 500'
                            : obs.reportType === 'ux_symptom'
                              ? 'UX Symptom'
                              : 'JS Error';
                      return (
                        <div className="ko-rustrak-box">
                          <div className="ko-rustrak-head">
                            <b>
                              <IconLabel icon="alert" size={13} gap={5}>
                                {`${obs.triagedBy || 'Anomali'} → PM · ${reportLabel}`}
                              </IconLabel>
                            </b>
                            <span className="ko-rustrak-id">
                              {`Project #${obs.projectId} · #${obs.issueId}`}
                              {obs.eventCount && obs.eventCount > 1 ? ` · ${obs.eventCount}x` : ''}
                            </span>
                          </div>
                          <div className="ko-rustrak-meta">
                            {obs.moduleAction && <span>Modul: <code>{obs.moduleAction}</code></span>}
                            {obs.operator && <span>Operator: <b>{obs.operator}</b></span>}
                            {obs.requestId && <span>ID: <code>{obs.requestId}</code></span>}
                          </div>
                          {obs.userReport && (
                            <blockquote className="ko-rustrak-quote">
                              &ldquo;{obs.userReport}&rdquo;
                            </blockquote>
                          )}
                          <div className="ko-rustrak-actions">
                            {obs.replayUrl ? (
                              <a href={obs.replayUrl} target="_blank" rel="noreferrer" className="ko-rustrak-btn primary">
                                <IconLabel icon="play" size={12} gap={4}>Tonton Replay (rrweb)</IconLabel>
                              </a>
                            ) : (
                              <span className="ko-rustrak-muted">Replay belum tersedia</span>
                            )}
                            {obs.rustrakUrl && (
                              <a href={obs.rustrakUrl} target="_blank" rel="noreferrer" className="ko-rustrak-btn">
                                <IconLabel icon="globe" size={12} gap={4}>Buka Rustrak</IconLabel>
                              </a>
                            )}
                            {onResolveRustrakIssue && (
                              obs.resolvedInRustrak ? (
                                <span className="ko-rustrak-resolved">
                                  <IconLabel icon="check-circle" size={12} gap={4}>Resolved di Rustrak</IconLabel>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="ko-rustrak-btn"
                                  disabled={actionBlocked}
                                  onClick={() => onResolveRustrakIssue(active.id)}
                                  title="Tandai issue ini resolved di server Rustrak"
                                >
                                  <IconLabel icon="check" size={12} gap={4}>Resolve Rustrak</IconLabel>
                                </button>
                              )
                            )}
                          </div>
                          {obs.replaySummary && (
                            <details className="ko-rustrak-details">
                              <summary>Ringkasan Kronologi Replay (≤60 baris · dibaca AI)</summary>
                              <pre className="ko-rustrak-pre">{obs.replaySummary}</pre>
                            </details>
                          )}
                          {obs.stacktrace && (
                            <details className="ko-rustrak-details">
                              <summary>Stacktrace &amp; Payload Tersensor</summary>
                              <pre className="ko-rustrak-pre">{obs.stacktrace}</pre>
                            </details>
                          )}
                        </div>
                      );
                    })()}
                    {active.attachments && active.attachments.length > 0 && (
                      <div className="ko-sim-att-list">
                        {active.attachments.map((att, idx) => {
                          const label = attachmentDisplayName(att);
                          const url = typeof att === 'string' ? undefined : att.url;
                          const localPath = typeof att === 'string' ? undefined : att.localPath;
                          const size = typeof att === 'string' ? undefined : att.size;
                          const canOpen = Boolean(workerOnline && (localPath || url));
                          const downloadHref = `/api/attachments/download?ticketId=${encodeURIComponent(active.id)}&index=${idx}`;
                          return canOpen ? (
                            <a
                              key={`${label}-${idx}`}
                              href={downloadHref}
                              target="_blank"
                              rel="noreferrer"
                              className="ko-sim-att-pill"
                              title={url || localPath}
                            >
                              <IconLabel icon={url ? 'paperclip' : 'file'} size={12} gap={4}>
                                {`${label}${typeof size === 'number' ? ` (${Math.max(1, Math.round(size / 1024))} KB)` : ''}`}
                              </IconLabel>
                            </a>
                          ) : (
                            <span key={`${label}-${idx}`} className="ko-sim-att-pill">
                              <IconLabel icon="file" size={12} gap={4}>
                                {`${label}${typeof size === 'number' ? ` (${Math.max(1, Math.round(size / 1024))} KB)` : ''}`}
                              </IconLabel>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {(() => {
                      const hasDiff = Boolean(workerOnline && (active.devBranch || (execBelongsToActive && execution?.repo)));
                      return (
                        <div className="ko-sim-ctrls ko-sim-card-acts">
                          {isRunningThis ? (
                            <button type="button" className="warn" onClick={onStopExecution}>
                              <IconLabel icon="square" size={13}>Hentikan</IconLabel>
                            </button>
                          ) : active.stage !== 'done' ? (
                            <button
                              type="button"
                              className="ko-sim-primary"
                              disabled={actionBlocked || active.stage === 'pm_clarify' || isBusyOther || isPreparingThis}
                              onClick={() => {
                                const selectedKeys = new Set(focusChecklistMap[active.id] || []);
                                const selectedItems = (active.checklist || [])
                                  .map((item, idx) => ({ item, key: item.id || String(idx) }))
                                  .filter(({ item, key }) => !item.done && selectedKeys.has(key))
                                  .map(({ item }) => item);
                                onExecuteTicket(active.id, selectedItems.length ? selectedItems : undefined);
                              }}
                            >
                              {aiLocked ? (
                                <IconLabel icon="lock" size={13}>Login Dulu</IconLabel>
                              ) : floorKeyLocked ? (
                                <IconLabel icon="key" size={13}>{`Kunci Lt. ${targetFloorNum}`}</IconLabel>
                              ) : isPreparingThis ? (
                                <IconLabel icon="loader" size={13}>Persiapan…</IconLabel>
                              ) : isBusyOther ? (
                                <IconLabel icon="loader" size={13}>{`Antri (${pendingExecTicketId || execution?.runningTicketId})`}</IconLabel>
                              ) : (
                                <IconLabel icon="play" size={13}>{hasDiff ? 'Eksekusi' : 'Eksekusi AI'}</IconLabel>
                              )}
                            </button>
                          ) : (
                            <span className="ko-sim-done-pill">
                              <IconLabel icon="check" size={13}>{hasDiff ? 'Selesai' : 'Selesai Dieksekusi'}</IconLabel>
                            </span>
                          )}
                          {hasDiff && (
                            <button type="button" className="ko-sim-diff-btn" onClick={() => setDiffTicketId(active.id)}>
                              <IconLabel icon="search" size={13}>Diff Kode</IconLabel>
                            </button>
                          )}
                          {(!active.externalId || active.source === 'rustrak') ? (
                            onDeleteTicket && (
                              <button
                                type="button"
                                className="ko-sim-del-btn"
                                disabled={actionBlocked || isRunningThis}
                                onClick={() => onDeleteTicket(active.id)}
                                title={floorKeyLocked ? `Butuh Key Lantai ${targetFloorNum}` : active.source === 'rustrak' ? 'Hapus / abaikan laporan Rustrak ini' : 'Hapus task manual (+ Buat Task)'}
                              >
                                <IconLabel icon="trash" size={13}>{hasDiff ? 'Hapus' : 'Hapus Task'}</IconLabel>
                              </button>
                            )
                          ) : (
                            <span className="ko-sim-amora-lock" title="Task sinkronisasi Amora hanya dapat dihapus langsung di aplikasi Amora">
                              <IconLabel icon="lock" size={12}>{hasDiff ? 'Via Amora' : 'Hapus via Amora'}</IconLabel>
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {active.checklist && active.checklist.length > 0 && (() => {
                    const keyed = active.checklist.map((item, idx) => ({ item, key: item.id || String(idx) }));
                    const pending = keyed.filter(({ item }) => !item.done);
                    const completed = keyed.filter(({ item }) => item.done);
                    const selectedSet = new Set(focusChecklistMap[active.id] || []);
                    const toggleFocus = (key: string) => {
                      setFocusChecklistMap((prev) => {
                        const cur = prev[active.id] || [];
                        const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
                        return { ...prev, [active.id]: next };
                      });
                    };
                    return (
                      <div className="ko-amora-flow-check">
                        <div className="ko-amora-flow-check-head">
                          <b>Checklist Task ({completed.length}/{keyed.length} selesai)</b>
                          <span>{pending.length} belum selesai (is_done = 0)</span>
                        </div>
                        {pending.length > 0 ? (
                          <>
                            <small>Pilih poin yang ingin difokuskan AI pada eksekusi kali ini (kosongkan = kerjakan semua poin belum selesai):</small>
                            <ul className="ko-amora-flow-check-list">
                              {pending.map(({ item, key }) => {
                                const checked = selectedSet.has(key);
                                return (
                                  <li key={key} className={checked ? 'selected' : ''}>
                                    <label>
                                      <input type="checkbox" checked={checked} onChange={() => toggleFocus(key)} />
                                      <span>
                                        {item.id && <code>#{item.id}</code>} {item.text}
                                      </span>
                                    </label>
                                  </li>
                                );
                              })}
                            </ul>
                          </>
                        ) : (
                          <small>Seluruh item checklist sudah berstatus selesai di Amora.</small>
                        )}
                        {completed.length > 0 && (
                          <div className="ko-amora-done-wrap">
                            <button type="button" onClick={() => setDoneChecklistOpen((v) => !v)}>
                              {doneChecklistOpen ? 'Sembunyikan' : 'Lihat'} {completed.length} item sudah selesai (is_done = 1)
                            </button>
                            {doneChecklistOpen && (
                              <ul className="ko-amora-done-list">
                                {completed.map(({ item, key }) => (
                                  <li key={key}>
                                    <IconLabel icon="check" size={12} gap={5}>
                                      {`${item.id ? `#${item.id} ` : ''}${item.text}`}
                                    </IconLabel>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {active.requiresDbWrite && (
                    <div className={`ko-sim-gov ${active.dbAdjustedByUser ? 'ok' : 'warn'}`}>
                      <div>
                        <b>
                          <IconLabel icon={active.dbAdjustedByUser ? 'check-circle' : 'alert'} size={14}>
                            {active.dbAdjustedByUser ? 'DB Sudah Disesuaikan' : 'Perlu Penyesuaian DB Manual'}
                          </IconLabel>
                        </b>
                        <small>{active.dbAdjustmentNote ?? `Dev hanya Read DB (${activeApp.mcpDb}).`}</small>
                      </div>
                      {!active.dbAdjustedByUser && (
                        <button type="button" className="ko-sim-primary" onClick={() => onConfirmDb(active.id)}>
                          <IconLabel icon="check" size={13}>Tandai Selesai</IconLabel>
                        </button>
                      )}
                    </div>
                  )}

                  {active.stage === 'done' && (
                    <div className="ko-step-summary">
                      <IconLabel icon="check-circle" size={14}>
                        {`${visibleSteps.length}/${visibleSteps.length} Langkah Selesai · PM → Dev → QA → Tech Writer`}
                      </IconLabel>
                      <button type="button" onClick={() => setStepsExpanded((v) => !v)}>
                        {stepsExpanded ? 'Sembunyikan' : 'Lihat Rincian'}
                      </button>
                    </div>
                  )}

                  {(active.stage !== 'done' || stepsExpanded) && (
                    <ol className="ko-sim-steps">
                      {(() => {
                        let stepNo = 0;
                        return visibleSteps.map((st) => {
                          const stIdx = PIPELINE.findIndex((p) => p.stage === st.stage);
                          const isCur = active.stage === st.stage && (st.stage !== 'intake_pm' || isPreparingThis || isRunningThis);
                          const isDone = active.stage === 'done' || active.stage === 'pm_approve' || activeIdx > stIdx;
                          const numLabel = st.isLoop ? 'loop' : String(++stepNo);
                          return (
                            <li key={st.stage} className={isCur ? 'cur' : isDone ? 'done' : ''}>
                              <span className="ko-step-ico">
                                {isCur ? (
                                  <AppIcon name="play" size={11} />
                                ) : isDone ? (
                                  <AppIcon name="check" size={12} />
                                ) : st.isLoop ? (
                                  <AppIcon name="refresh" size={11} />
                                ) : (
                                  numLabel
                                )}
                              </span>
                              <div className="ko-step-body">
                                <div className="ko-step-top">
                                  <span className="ko-step-num">{st.isLoop ? 'Revisi' : `Langkah ${numLabel}`}</span>
                                  <span className="ko-step-role">{st.role}</span>
                                  <b>{st.title}</b>
                                </div>
                                <small>{st.desc}</small>
                              </div>
                            </li>
                          );
                        });
                      })()}
                    </ol>
                  )}

                  {active.stage === 'pm_clarify' && (
                    <div className="ko-sim-gov warn ko-sim-clarify">
                      <div>
                        <b>
                          <IconLabel icon="alert" size={14}>Dikembalikan AI PM untuk Diperjelas</IconLabel>
                        </b>
                        <small>{active.pmNotes[active.pmNotes.length - 1] ?? 'Deskripsi task belum cukup jelas untuk dikerjakan.'}</small>
                        <small>
                          Prompt sebelumnya: <b>“{active.originalTitle || active.title}”</b>
                        </small>
                        {active.clarifications && active.clarifications.length > 0 && (
                          <small>
                            Klarifikasi sebelumnya:{' '}
                            {active.clarifications.map((c, idx) => `${idx + 1}) ${c.answer}`).join(' · ')}
                          </small>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={clarifyFollowUp}
                        onChange={(e) => setClarifyFollowUp(e.target.value)}
                        placeholder="Tulis lanjutan prompt / jawaban pertanyaan PM (otomatis digabung dengan prompt sebelumnya)..."
                      />
                      {clarifyFollowUp.trim() && (
                        <small>
                          Prompt gabungan ke AI:{' '}
                          <i>
                            “
                            {buildMergedClarifiedTitle(active.originalTitle || active.title, [
                              ...(active.clarifications?.map((c) => c.answer) ?? []),
                              clarifyFollowUp.trim(),
                            ])}
                            ”
                          </i>
                        </small>
                      )}
                      <button
                        type="button"
                        className="ko-sim-primary"
                        disabled={actionBlocked || !clarifyFollowUp.trim() || isBusyOther || isPreparingThis}
                        onClick={() => onClarifyTicket(active.id, clarifyFollowUp.trim())}
                      >
                        {aiLocked ? (
                          <IconLabel icon="lock" size={13}>Login Akun Dulu</IconLabel>
                        ) : floorKeyLocked ? (
                          <IconLabel icon="key" size={13}>{`Kunci Lt. ${targetFloorNum}`}</IconLabel>
                        ) : isPreparingThis ? (
                          <IconLabel icon="loader" size={13}>Menuju Meja &amp; Diam…</IconLabel>
                        ) : (
                          <IconLabel icon="check" size={13}>Lanjutkan &amp; Eksekusi Ulang</IconLabel>
                        )}
                      </button>
                    </div>
                  )}

                  {showExecPanel && (
                    <div className={`ko-sim-exec-panel ${isPreparingThis && !isRunningThis ? 'running' : displayExecStatus}`}>
                      <div className="ko-sim-exec-head">
                        <div className="ko-sim-exec-title">
                          {isPreparingThis || isRunningThis ? (
                            <AppIcon name="loader" size={14} />
                          ) : (
                            <AppIcon name={displayExecStatus === 'error' ? 'alert' : 'check-circle'} size={15} />
                          )}
                          <b>
                            {isPreparingThis && !isRunningThis
                              ? 'Menyiapkan Eksekusi AI...'
                              : isRunningThis
                                ? 'Terminal / Chat AI Live'
                                : displayExecStatus === 'error'
                                  ? 'Eksekusi AI Terkendala'
                                  : 'Eksekusi AI Selesai'}
                          </b>
                        </div>
                        <div className="ko-sim-exec-badges">
                          {isRunningThis && execution?.pid && <span className="ko-sim-badge">PID {execution.pid}</span>}
                          {elapsedSec > 0 && <span className="ko-sim-badge">{elapsedLabel}</span>}
                          {displayConversationId && (
                            <span className="ko-sim-badge">#{displayConversationId.slice(0, 6)}</span>
                          )}
                        </div>
                      </div>

                      <div className="ko-sim-term-body" ref={termBodyRef} role="log" aria-live="polite">
                        {isPreparingThis && !isRunningThis ? (
                          <div className="ko-term-line info">
                            <div className="ko-term-meta">
                              <span className="ko-term-who">
                                <IconLabel icon="user" size={12} gap={4}>{`Persiapan Actor (${active.id})`}</IconLabel>
                              </span>
                              <time>Sekarang</time>
                            </div>
                            <div className="ko-term-text">
                              Actor sedang berjalan menuju meja &amp; bersiap sejenak sebelum sesi AI dimulai.
                            </div>
                          </div>
                        ) : chronologicalFeed.length > 0 ? (
                          chronologicalFeed.map((item) => {
                            const roleKind = item.kind || 'info';
                            return (
                              <div key={item.id} className={`ko-term-line ${roleKind}`}>
                                <div className="ko-term-meta">
                                  <span className="ko-term-who">
                                    <IconLabel
                                      icon={
                                        roleKind === 'success'
                                          ? 'check-circle'
                                          : roleKind === 'warn' || roleKind === 'error'
                                            ? 'alert'
                                            : roleKind === 'cmd' || roleKind === 'tool'
                                              ? 'settings'
                                              : 'info'
                                      }
                                      size={12}
                                      gap={5}
                                    >
                                      {item.title}
                                    </IconLabel>
                                  </span>
                                  <time>{item.time}</time>
                                </div>
                                {item.detail && (
                                  <div className={roleKind === 'cmd' || roleKind === 'tool' ? 'ko-term-code' : 'ko-term-text'}>
                                    {item.detail}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          execBelongsToActive &&
                          (execution?.currentAction || execution?.lastMessage) && (
                            <div className="ko-term-line info">
                              <div className="ko-term-text">{execution.currentAction || execution.lastMessage}</div>
                            </div>
                          )
                        )}
                        {(isPreparingThis || isRunningThis) && (
                          <div className="ko-term-cursor">
                            <span>&gt;</span>{' '}
                            {isPreparingThis && !isRunningThis
                              ? 'Menunggu actor tiba & siap di meja...'
                              : execution?.currentAction || 'AI sedang mengeksekusi task...'}
                            <i aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      {((execBelongsToActive && execution?.repo) || active.devBranch) && (
                        <div className="ko-sim-repo-box">
                          <div className="ko-sim-repo-row">
                            <span>Repo: <code>{activeApp.nama}</code></span>
                            <span>
                              {execBelongsToActive && execution?.repo?.workspaceMode === 'worktree' ? 'Worktree' : 'Branch'}:{' '}
                              <code>{(execBelongsToActive && execution?.repo?.branch) || active.devBranch}</code>
                            </span>
                          </div>
                          {execBelongsToActive && execution?.repo && execution.repo.dirtyFiles.length > 0 ? (
                            <div className="ko-sim-repo-files">
                              {execution.repo.dirtyFiles.map((f, i) => (
                                <code key={i}>{f}</code>
                              ))}
                            </div>
                          ) : (
                            execBelongsToActive && execution?.repo?.lastCommit && <small>Commit: {execution.repo.lastCommit}</small>
                          )}
                        </div>
                      )}

                      {workerOnline && (execBelongsToActive || savedExec || active.stage !== 'intake_pm') && (
                        <div className="ko-sim-raw-wrap">
                          <div className="ko-sim-raw-bar">
                            <button
                              type="button"
                              className="ko-sim-raw-toggle"
                              onClick={() => {
                                const next = !rawLogOpen;
                                setRawLogOpen(next);
                                if (next) loadRawLog(active.id);
                              }}
                            >
                              {rawLogOpen ? 'Sembunyikan Log Persisten' : 'Lihat Log Persisten Lengkap'}
                            </button>
                            {rawLogOpen && (
                              <button type="button" className="ko-sim-raw-toggle" disabled={rawLogLoading} onClick={() => loadRawLog(active.id)}>
                                <IconLabel icon={rawLogLoading ? 'loader' : 'refresh'} size={13}>Muat Ulang</IconLabel>
                              </button>
                            )}
                          </div>
                          {rawLogOpen && (
                            <pre className="ko-sim-raw-log">{rawLogLoading && !rawLogText ? 'Memuat log...' : rawLogText}</pre>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {active.reportSummary && (() => {
                    const rep = parseReportSections(active.reportSummary, active);
                    const mergeLabel =
                      active.mergeStatus === 'merged_prod'
                        ? 'Merged ke production'
                        : active.mergeStatus === 'merged_dev'
                          ? 'Merged ke development'
                          : 'Selesai';
                    return (
                      <div className="ko-sim-report">
                        <div className="ko-sim-card-top ko-rep-top">
                          <b>
                            <IconLabel icon="file" size={14}>{`Laporan Selesai · ${active.id}`}</IconLabel>
                          </b>
                          <span className="ko-sim-badge ok">
                            {active.reworkCount === 0 ? 'Lolos QA' : `${active.reworkCount}x Revisi QA`}
                          </span>
                        </div>

                        <p className="ko-rep-sum">{rep.ringkasan}</p>

                        <div className="ko-rep-git">
                          {active.devBranch && <span>Branch: <code>{active.devBranch}</code></span>}
                          {rep.commitHash && <span>Commit: <code>{rep.commitHash}</code></span>}
                          <span>Status: <b>{mergeLabel}</b></span>
                        </div>

                        {rep.files.length > 0 && (
                          <div className="ko-rep-block">
                            <b>File yang Diubah ({rep.files.length})</b>
                            <ul>
                              {rep.files.map((f) => {
                                const shortName = f.path.split('/').pop() || f.path;
                                return (
                                  <li key={f.path}>
                                    <code title={f.path}>{shortName}</code>
                                    {f.note && <span>{f.note}</span>}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        {(rep.qaChecks.length > 0 || rep.dbNote) && (
                          <div className="ko-rep-block">
                            <b>Verifikasi QA &amp; Database</b>
                            <ul className="ko-rep-qa">
                              {rep.dbNote && (
                                <li>
                                  <IconLabel icon="check" size={12} gap={5}>{rep.dbNote}</IconLabel>
                                </li>
                              )}
                              {rep.qaChecks.map((q, idx) => (
                                <li key={idx}>
                                  <IconLabel icon="check" size={12} gap={5}>{q}</IconLabel>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {rep.dbQuery && (
                          <SqlQueryCard
                            sql={rep.dbQuery}
                            dbName={activeApp.mcpDb}
                            adjusted={active.dbAdjustedByUser}
                            floorLocked={floorKeyLocked}
                            onConfirmAdjusted={() => onConfirmDb(active.id)}
                            compact
                          />
                        )}

                        <button
                          type="button"
                          className="ko-rep-print-btn"
                          onClick={() =>
                            printTechnicalReport({
                              ticket: active,
                              app: activeApp,
                              rep,
                              logs: activeTaskLogs,
                              execution,
                            })
                          }
                        >
                          <IconLabel icon="file" size={14}>Cetak Laporan Lengkap</IconLabel>
                        </button>
                      </div>
                    );
                  })()}

                  {active.stage === 'done' && !isRunningThis && !isPreparingThis && (() => {
                    const followUps = (active.clarifications || []).filter((c) => c.kind === 'followup');
                    return (
                      <div className="ko-sim-gov ko-sim-followup">
                        <div>
                          <b>
                            <IconLabel icon="rotate-ccw" size={14}>
                              {followUps.length > 0
                                ? `Revisi / Prompt Lanjutan (${followUps.length}x)`
                                : 'Revisi / Tambah Prompt Lanjutan'}
                            </IconLabel>
                          </b>
                          <small>
                            Belum sesuai atau masih ada tambahan? Tulis prompt baru — AI akan melanjutkan pengerjaan pada
                            branch <code>{active.devBranch || `task ${active.id}`}</code> tanpa menghapus progres sebelumnya.
                          </small>
                          {followUps.length > 0 && (
                            <small className="ko-followup-prev">
                              Revisi sebelumnya: {followUps.map((c, idx) => `${idx + 1}) ${c.answer}`).join(' · ')}
                            </small>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          value={clarifyFollowUp}
                          onChange={(e) => setClarifyFollowUp(e.target.value)}
                          placeholder="Contoh: Tambahkan kolom kode_bon pada tabel & form, lalu jadikan filter Belum Dibuat BKP aktif secara default..."
                          disabled={actionBlocked || isBusyOther}
                        />
                        <button
                          type="button"
                          className="ko-sim-primary"
                          disabled={actionBlocked || !clarifyFollowUp.trim() || isBusyOther || isPreparingThis}
                          onClick={() => onClarifyTicket(active.id, clarifyFollowUp.trim())}
                        >
                          {aiLocked ? (
                            <IconLabel icon="lock" size={13}>Login Akun Dulu</IconLabel>
                          ) : floorKeyLocked ? (
                            <IconLabel icon="key" size={13}>{`Kunci Lt. ${targetFloorNum}`}</IconLabel>
                          ) : isBusyOther ? (
                            <IconLabel icon="loader" size={13}>{`Antri (${pendingExecTicketId || execution?.runningTicketId})`}</IconLabel>
                          ) : (
                            <IconLabel icon="rotate-ccw" size={13}>Kirim &amp; Eksekusi Revisi</IconLabel>
                          )}
                        </button>
                      </div>
                    );
                  })()}
                  <div className="ko-sim-logs">
                    <div className="ko-sim-logs-head">
                      <b>Log Aktivitas · {active.id}</b>
                      <span>{chronologicalTaskLogs.length} catatan</span>
                    </div>
                    <ul>
                      {chronologicalTaskLogs.length > 0 ? (
                        chronologicalTaskLogs.map((l) => {
                          const fromLbl = OWNER_LABEL[l.from] ?? l.from;
                          const toLbl = OWNER_LABEL[l.to] ?? l.to;
                          const actorFlow = fromLbl === toLbl ? fromLbl : `${fromLbl} → ${toLbl}`;
                          return (
                            <li key={l.id} className={l.kind}>
                              <div className="ko-log-meta">
                                <span className="ko-log-step">{formatLogStepBadge(l.stepNo)}</span>
                                <span className="ko-log-actor">{actorFlow}</span>
                                <time>{l.time} WIB</time>
                              </div>
                              <p>{l.message}</p>
                            </li>
                          );
                        })
                      ) : (
                        <li className="info">
                          <p>Belum ada catatan aktivitas untuk {active.id}.</p>
                        </li>
                      )}
                    </ul>
                  </div>
                </>
              ) : (
                <div className="ko-sim-card">
                  <div className="ko-sim-card-top">
                    <b>Panduan Cepat ({floorTitle})</b>
                    <span className="ko-sim-badge ok">Siap</span>
                  </div>
                  <ol className="ko-guide-steps">
                    <li><b>Setup Koneksi:</b> Buka <b>Setting → AI &amp; Token</b> untuk login Antigravity, lalu isi JWT Amora &amp; Git Push di <b>Setting → Koneksi</b>.</li>
                    <li><b>Pilih / Buat Task:</b> Buka <b>Kanban</b> atau klik kartu di <b>Mission Board</b> kiri bawah.</li>
                    <li><b>Eksekusi AI:</b> Klik <b>Eksekusi AI</b> agar agen bekerja otomatis sampai laporan selesai.</li>
                    <li><b>Diff &amp; Push Branch:</b> Klik <b>Diff Kode</b> lalu <b>Push Branch</b> untuk merge manual ke <code>development</code> → <code>production</code>.</li>
                  </ol>
                  <div className="ko-sim-ctrls">
                    {onOpenKanban && (
                      <button type="button" className="ko-sim-primary" onClick={onOpenKanban}>
                        <IconLabel icon="kanban" size={14}>Kanban</IconLabel>
                      </button>
                    )}
                    <button type="button" className={onOpenKanban ? '' : 'ko-sim-primary'} disabled={aiLocked} onClick={() => onOpenCreateTask?.()}>
                      <IconLabel icon="plus" size={14}>Buat Task</IconLabel>
                    </button>
                    <button type="button" className="anm" disabled={actionBlocked} onClick={() => onTriggerAnomali(activeFloor === 2 ? 'akuntansi' : 'inventori')}>
                      {floorKeyLocked ? (
                        <IconLabel icon="key" size={14}>{`Kunci Lt. ${targetFloorNum}`}</IconLabel>
                      ) : (
                        <IconLabel icon="search" size={14}>Cek Anomali</IconLabel>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
        </section>
  ) : null;

  const diffTicket = diffTicketId ? (state.tickets.find((t) => t.id === diffTicketId) ?? null) : null;
  const diffFloor = diffTicket ? findApp(diffTicket.appKey).floor : targetFloorNum;
  const diffFloorAuth = floorStatus(diffFloor);
  const diffFloorLocked = Boolean(workerOnline && diffFloorAuth?.required && !diffFloorAuth.unlocked);

  if (hideToggle) {
    return (
      <>
        {card}
        <DiffModal
          ticketId={diffTicketId}
          onClose={() => setDiffTicketId(null)}
          onStateSync={onSyncState}
          floorLocked={diffFloorLocked}
          floorNumber={diffFloor}
        />
      </>
    );
  }

  return (
    <div className="ko-sim-wrap">
      <button type="button" className="ko-sim-toggle" aria-expanded={open} onClick={onToggleOpen}>
        <span className={`ko-sim-led${hasWork ? ' on' : ''}`} />
        Maintenance PDAM
        {active && active.stage !== 'done' && <small>{active.id} · {STAGE_INFO[active.stage].title}</small>}
      </button>
      {card}
      <DiffModal
        ticketId={diffTicketId}
        onClose={() => setDiffTicketId(null)}
        onStateSync={onSyncState}
        floorLocked={diffFloorLocked}
        floorNumber={diffFloor}
      />
    </div>
  );
}
