import { useEffect, useRef, useState } from 'react';
import type { AiLiveTokenUsage } from './AiSettingCard';
import AutoNotice from './AutoNotice';
import DiffModal from './DiffModal';
import SkillsTab, { type CustomSkillItem, type SkillFormPayload, type SkillsSummary } from './SkillsTab';
import { formatLogStepBadge, printTechnicalReport } from './reportPrint';
import {
  APP_CATALOG,
  OWNER_LABEL,
  PDAM_CLIENTS,
  STAGE_INFO,
  attachmentDisplayName,
  buildMergedClarifiedTitle,
  findApp,
  parseReportSections,
  type TaskChecklistItem,
  type TicketAttachment,
  type TicketKind,
  type TicketSource,
  type WorkflowSimState,
  type WorkflowStage,
} from './workflow';

export interface ConnectionCheckItem {
  ok: boolean;
  configured?: boolean;
  database?: string;
  message: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  allOk: boolean;
  testedAt: string;
  mcpInventori: ConnectionCheckItem;
  mcpAkuntansi: ConnectionCheckItem;
  amora: ConnectionCheckItem & { mode?: string; activeTasks?: number };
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

export interface IntegrationStatus {
  amora: {
    configured: boolean;
    mode?: 'mcp' | 'rest' | 'none';
    mcpConfigured?: boolean;
    mcpUrl?: string;
    database?: string;
    tool?: string;
    view?: string;
    baseUrl: string;
    hasAuth?: boolean;
    webhookEnabled?: boolean;
  };
  mcp: {
    http: { name: string; database: string; configured: boolean };
    akuntansi?: { name: string; database: string; configured: boolean };
    anyConfigured: boolean;
  };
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
  integrations?: IntegrationStatus | null;
  execution?: ExecutionStatus | null;
  knowledgeDocs?: KnowledgeDoc[];
  skills?: CustomSkillItem[];
  skillsBusy?: boolean;
  skillsNotice?: string | null;
  syncNotice?: string | null;
  onClearSkillsNotice?: () => void;
  onClearSyncNotice?: () => void;
  pendingExecTicketId?: string | null;
  connectionTest?: ConnectionTestResult | null;
  connectionTestBusy?: boolean;
  onTestConnections?: () => void;
  onRefreshSkills?: () => void;
  onSaveSkill?: (payload: SkillFormPayload, isEdit: boolean) => Promise<boolean> | boolean;
  onToggleSkill?: (id: string, enabled: boolean) => void;
  onDeleteSkill?: (id: string) => void;
  onCreateTicket: (input: {
    source: TicketSource;
    pdam: string;
    appKey: string;
    kind: TicketKind;
    title: string;
    description?: string;
    startDate?: string;
    deadline?: string;
    categories?: string[];
    checklist?: TaskChecklistItem[];
    attachments?: (TicketAttachment | string)[];
  }) => void;
  onUploadAttachments?: (
    files: { name: string; dataBase64: string; mimeType?: string; size?: number }[],
    targetAppKey?: string,
  ) => Promise<TicketAttachment[]>;
  onDeleteTicket?: (ticketId: string) => void;
  onExecuteTicket: (ticketId: string, focusChecklist?: TaskChecklistItem[]) => void;
  onStopExecution: () => void;
  onClarifyTicket: (ticketId: string, clarification: string) => void;
  onConfirmDb: () => void;
  onTriggerAnomali: (appKey?: string) => void;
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

const AMORA_CATEGORIES = ['BE', 'FE', 'DB', 'SRVR', 'ADM'] as const;

const todayIsoDate = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const openNativeDatePicker = (el: HTMLInputElement) => {
  try {
    (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
  } catch {
    /* fallback browser tanpa showPicker */
  }
};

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
  integrations,
  execution,
  knowledgeDocs = [],
  skills = [],
  skillsBusy = false,
  skillsNotice = null,
  syncNotice,
  onClearSkillsNotice,
  onClearSyncNotice,
  pendingExecTicketId = null,
  connectionTest = null,
  connectionTestBusy = false,
  onTestConnections,
  onRefreshSkills,
  onSaveSkill,
  onToggleSkill,
  onDeleteSkill,
  onCreateTicket,
  onUploadAttachments,
  onDeleteTicket,
  onExecuteTicket,
  onStopExecution,
  onClarifyTicket,
  onConfirmDb,
  onTriggerAnomali,
  onReset,
  activeFloor = 1,
}: Props) {
  const [source] = useState<TicketSource>('amora');
  const [pdam, setPdam] = useState<string>(PDAM_CLIENTS[0]);
  const [appKey, setAppKey] = useState<string>(activeFloor === 2 ? 'akuntansi' : 'inventori');
  const [kind, setKind] = useState<TicketKind>('request');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [intakeSubTab, setIntakeSubTab] = useState<'details' | 'checklist'>('details');
  const [startDate, setStartDate] = useState<string>(todayIsoDate);
  const [deadline, setDeadline] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [checklist, setChecklist] = useState<TaskChecklistItem[]>([]);
  const [checklistDraft, setChecklistDraft] = useState('');
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [attUploading, setAttUploading] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);
  const [clarifyFollowUp, setClarifyFollowUp] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [tab, setTab] = useState<'flow' | 'intake' | 'skills' | 'knowledge'>('flow');
  const [stepsExpanded, setStepsExpanded] = useState(false);
  const [rawLogOpen, setRawLogOpen] = useState(false);
  const [rawLogLoading, setRawLogLoading] = useState(false);
  const [rawLogText, setRawLogText] = useState('');
  const [diffTicketId, setDiffTicketId] = useState<string | null>(null);
  const [focusChecklistMap, setFocusChecklistMap] = useState<Record<string, string[]>>({});
  const [doneChecklistOpen, setDoneChecklistOpen] = useState(false);
  const [floorKeyInput, setFloorKeyInput] = useState('');
  const [floorOperatorInput, setFloorOperatorInput] = useState('');
  const [floorUnlockBusy, setFloorUnlockBusy] = useState(false);
  const [floorUnlockErr, setFloorUnlockErr] = useState<string | null>(null);
  const [unlockPickFloor, setUnlockPickFloor] = useState<1 | 2>(1);

  const floorApps = activeFloor === 'all' ? APP_CATALOG : APP_CATALOG.filter((a) => a.floor === activeFloor);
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
  const targetFloorNum: number =
    tab === 'intake'
      ? appKey
        ? findApp(appKey).floor
        : activeFloor === 2
          ? 2
          : 1
      : active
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
  const activeApp = findApp(active?.appKey ?? appKey);
  const activeIdx = active
    ? active.stage === 'pm_approve' || active.stage === 'done'
      ? PIPELINE.length
      : PIPELINE.findIndex((x) => x.stage === active.stage)
    : -1;
  const openCount = scopedTickets.filter((t) => t.stage !== 'done').length;
  const anomCount = scopedAnomalies.reduce((n, a) => n + a.count, 0);

  useEffect(() => {
    if (activeFloor === 2) setAppKey('akuntansi');
    else if (activeFloor === 1) setAppKey('inventori');
  }, [activeFloor]);

  useEffect(() => {
    setClarifyFollowUp('');
    setStepsExpanded(false);
    setRawLogOpen(false);
    setRawLogText('');
    setDiffTicketId(null);
  }, [active?.id, active?.stage, active?.pmClarifyCount]);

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
  const showExecPanel = Boolean(active && (isPreparingThis || isRunningThis || hasMatchedCompletedExec));
  const execBelongsToActive = Boolean(active && execution && (execution.runningTicketId === active.id || (hasMatchedCompletedExec && execution.lastTicketId === active.id)));
  const chronologicalFeed = execBelongsToActive && execution?.feed ? [...execution.feed].reverse() : [];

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
      : 0;
  const elapsedLabel = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;

  useEffect(() => {
    setAppKey(activeFloor === 2 ? 'akuntansi' : 'inventori');
  }, [activeFloor]);

  const resetIntakeForm = () => {
    setTitle('');
    setDescription('');
    setIntakeSubTab('details');
    setKind('request');
    setStartDate(todayIsoDate());
    setDeadline('');
    setCategories([]);
    setChecklist([]);
    setChecklistDraft('');
    setAttachments([]);
    setAttError(null);
    setPdam(PDAM_CLIENTS[0]);
    setAppKey(activeFloor === 2 ? 'akuntansi' : 'inventori');
  };

  const toggleTag = (list: string[], val: string, setter: (next: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const addChecklistItem = () => {
    const clean = checklistDraft.trim();
    if (!clean) return;
    setChecklist((prev) => [...prev, { text: clean, done: false }]);
    setChecklistDraft('');
  };

  const applyDescSnippet = (prefix: string) => {
    setDescription((prev) => (prev ? `${prev}\n${prefix}` : prefix));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !pdam || !appKey) return;
    onCreateTicket({
      source,
      pdam,
      appKey,
      kind,
      title: title.trim(),
      description: description.trim() || undefined,
      startDate: startDate || undefined,
      deadline: deadline || undefined,
      categories: categories.length ? categories : undefined,
      checklist: checklist.length ? checklist : undefined,
      attachments: attachments.length ? attachments : undefined,
    });
    resetIntakeForm();
    setTab('flow');
  };

  const hasWork = openCount > 0 || anomCount > 0;
  const visibleSteps = active
    ? PIPELINE.filter(
        (st) =>
          (st.stage !== 'pm_clarify' || active.pmClarifyCount > 0 || active.stage === 'pm_clarify') &&
          (st.stage !== 'qa_rework' || active.reworkCount > 0 || active.stage === 'qa_rework'),
      )
    : [];

  const card = open ? (
    <section className={`ko-sim ko-sim-panel${tab === 'knowledge' ? ' is-knowledge' : ''}`} aria-label="Panel Maintenance PDAM">
          <div className="ko-sim-head">
            <div>
              <b>Maintenance PDAM · {floorTitle}</b>
              <small>
                {workerOnline ? '🟢 Worker & MCP Aktif' : '⚪ Mode Offline'} · Actor bergerak otomatis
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
              {!hideToggle && (
                <button type="button" className="ko-sim-close-btn" onClick={onToggleOpen} title="Tutup panel">
                  Tutup
                </button>
              )}
            </div>
          </div>

          <div className="ko-sim-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'flow'} onClick={() => setTab('flow')}>
              Alur Kerja
            </button>
            <button type="button" role="tab" aria-selected={tab === 'intake'} onClick={() => setTab('intake')}>
              + Buat Task
            </button>
            <button type="button" role="tab" aria-selected={tab === 'skills'} onClick={() => setTab('skills')}>
              Skills ({skills.filter((s) => s.enabled).length})
            </button>
            <button type="button" role="tab" aria-selected={tab === 'knowledge'} onClick={() => setTab('knowledge')}>
              Knowledge
            </button>
          </div>

          {workerOnline && targetFloorAuth?.required && (
            targetFloorAuth.unlocked ? (
              <div className="ko-floor-auth ok">
                <span>
                  🔓 Akses <b>Lt. {targetFloorNum}</b> terbuka
                  {targetFloorAuth.operator ? ` · ${targetFloorAuth.operator}` : ''}
                </span>
                {onLockFloor && (
                  <button type="button" onClick={() => onLockFloor(targetFloorNum)} title={`Kunci kembali akses Lantai ${targetFloorNum}`}>
                    🔒 Kunci Lt. {targetFloorNum}
                  </button>
                )}
              </div>
            ) : (
              <form className="ko-floor-auth locked" onSubmit={submitFloorUnlock}>
                <div className="ko-floor-auth-head">
                  <b>🔑 Kunci Akses Lantai {targetFloorNum} Diperlukan</b>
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
                    {floorUnlockBusy ? '⏳' : `🔓 Buka Lt. ${targetFloorNum}`}
                  </button>
                </div>
                {floorUnlockErr && <small className="ko-floor-auth-err">⚠ {floorUnlockErr}</small>}
              </form>
            )
          )}

          {aiLocked && (
            <div className="ko-sim-gov warn" style={{ margin: '0 0 8px' }}>
              <div>
                <b>🔒 Akun Antigravity Belum Login / Sedang Ganti Akun</b>
                <small>Maintenance PDAM &amp; Cek Anomali tidak dapat dilakukan sampai akun Antigravity berhasil login di Setting AI.</small>
              </div>
            </div>
          )}

          {tab === 'intake' && (
            <form className="ko-sim-form ko-amora-form" onSubmit={submit}>
              <div className="ko-amora-head">
                <input
                  type="text"
                  className="ko-amora-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Task name"
                  required
                />
              </div>

              <div className="ko-amora-subtabs" role="tablist" aria-label="Bagian Form Task">
                <button
                  type="button"
                  role="tab"
                  aria-selected={intakeSubTab === 'details'}
                  onClick={() => setIntakeSubTab('details')}
                >
                  Details
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={intakeSubTab === 'checklist'}
                  onClick={() => setIntakeSubTab('checklist')}
                >
                  Checklist{checklist.length > 0 ? ` (${checklist.length})` : ''}
                </button>
              </div>

              {intakeSubTab === 'details' ? (
                <>
                  <div className="ko-amora-field">
                    <span className="ko-amora-lbl">Description</span>
                    <div className="ko-amora-editor">
                      <div className="ko-amora-toolbar" aria-label="Format teks">
                        <button type="button" onClick={() => applyDescSnippet('### ')} title="Heading">H</button>
                        <button type="button" onClick={() => applyDescSnippet('**teks**')} title="Bold"><b>B</b></button>
                        <button type="button" onClick={() => applyDescSnippet('_teks_')} title="Italic"><i>I</i></button>
                        <button type="button" onClick={() => applyDescSnippet('- ')} title="Bullet List">• List</button>
                        <button type="button" onClick={() => applyDescSnippet('1. ')} title="Numbered List">1. List</button>
                      </div>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder={
                          appKey === 'akuntansi'
                            ? 'Tuliskan detail task, modul terkait, atau catatan akuntansi...'
                            : 'Tuliskan detail task, modul terkait, atau langkah perbaikan...'
                        }
                      />
                    </div>
                  </div>

                  <div className="ko-sim-row2">
                    <label>
                      Start date
                      <input
                        type="date"
                        className="ko-amora-date"
                        value={startDate}
                        onClick={(e) => openNativeDatePicker(e.currentTarget)}
                        onChange={(e) => setStartDate(e.target.value)}
                      />
                    </label>
                    <label>
                      Deadline
                      <input
                        type="date"
                        className="ko-amora-date"
                        value={deadline}
                        onClick={(e) => openNativeDatePicker(e.currentTarget)}
                        onChange={(e) => setDeadline(e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="ko-amora-field">
                    <span className="ko-amora-lbl">Type</span>
                    <div className="ko-amora-seg" role="group" aria-label="Task Type">
                      <button type="button" className={kind === 'request' ? 'active' : ''} onClick={() => setKind('request')}>
                        Normal
                      </button>
                      <button type="button" className={kind === 'bug' ? 'active bug' : ''} onClick={() => setKind('bug')}>
                        Bug
                      </button>
                      <button type="button" className={kind === 'error' ? 'active urgent' : ''} onClick={() => setKind('error')}>
                        Urgent
                      </button>
                    </div>
                  </div>

                  <div className="ko-amora-field">
                    <span className="ko-amora-lbl">Categories</span>
                    <div className="ko-amora-cats">
                      {AMORA_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`ko-amora-chip${categories.includes(cat) ? ' active' : ''}`}
                          onClick={() => toggleTag(categories, cat, setCategories)}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="ko-sim-row2">
                    <label>
                      PDAM
                      <select
                        value={pdam}
                        onChange={(e) => {
                          const nextPdam = e.target.value;
                          setPdam(nextPdam);
                          if (!nextPdam) setAppKey('');
                          else if (!appKey) setAppKey(activeFloor === 2 ? 'akuntansi' : 'inventori');
                        }}
                      >
                        <option value="">Select...</option>
                        {PDAM_CLIENTS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Apps
                      <select value={pdam ? appKey : ''} disabled={!pdam} onChange={(e) => setAppKey(e.target.value)}>
                        {!pdam ? (
                          <option value="">Select PDAM first</option>
                        ) : (
                          APP_CATALOG.map((a) => (
                            <option key={a.key} value={a.key}>
                              Lt. {a.floor} · {a.nama}
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                  </div>

                  <label className="ko-amora-attach">
                    <span>
                      📎{' '}
                      {attUploading
                        ? 'Mengunggah lampiran...'
                        : attachments.length > 0
                          ? `Tambah lampiran lain (${attachments.length} terunggah)`
                          : 'Choose files to attach (PDF, Word, Excel, Gambar, Teks)'}
                    </span>
                    <input
                      type="file"
                      multiple
                      disabled={attUploading || actionBlocked}
                      onChange={async (e) => {
                        const fileList = Array.from(e.target.files ?? []);
                        e.target.value = '';
                        if (fileList.length === 0) return;
                        setAttError(null);
                        setAttUploading(true);
                        try {
                          const encoded = await Promise.all(
                            fileList.map(async (f) => {
                              const ab = await f.arrayBuffer();
                              const bytes = new Uint8Array(ab);
                              let bin = '';
                              const chunk = 0x8000;
                              for (let i = 0; i < bytes.length; i += chunk) {
                                bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
                              }
                              return {
                                name: f.name,
                                dataBase64: btoa(bin),
                                mimeType: f.type || undefined,
                                size: f.size,
                              };
                            }),
                          );
                          if (onUploadAttachments && workerOnline) {
                            const targetApp = appKey || (activeFloor === 2 ? 'akuntansi' : 'inventori');
                            const uploaded = await onUploadAttachments(encoded, targetApp);
                            setAttachments((prev) => [...prev, ...uploaded]);
                          } else {
                            setAttachments((prev) => [
                              ...prev,
                              ...fileList.map((f) => ({
                                name: f.name,
                                mimeType: f.type || undefined,
                                size: f.size,
                                source: 'manual_upload',
                              })),
                            ]);
                          }
                        } catch (err) {
                          setAttError(err instanceof Error ? err.message : 'Gagal mengunggah lampiran.');
                        } finally {
                          setAttUploading(false);
                        }
                      }}
                    />
                  </label>
                  {attError && <small className="ko-sim-notice">{attError}</small>}
                  {attachments.length > 0 && (
                    <div className="ko-amora-chips">
                      {attachments.map((att, idx) => (
                        <button
                          key={`${att.id || att.name}-${idx}`}
                          type="button"
                          className="ko-amora-chip active"
                          onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                          title="Hapus lampiran ini"
                        >
                          📄 {att.name}
                          {typeof att.size === 'number' ? ` (${Math.max(1, Math.round(att.size / 1024))} KB)` : ''} ×
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="ko-amora-checklist-box">
                  <div className="ko-amora-check-add">
                    <input
                      type="text"
                      value={checklistDraft}
                      onChange={(e) => setChecklistDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addChecklistItem();
                        }
                      }}
                      placeholder="Tambahkan item checklist pengujian/pekerjaan..."
                    />
                    <button type="button" onClick={addChecklistItem}>
                      + Tambah
                    </button>
                  </div>
                  {checklist.length === 0 ? (
                    <small className="ko-sim-notice">Belum ada item checklist. Tambahkan poin verifikasi jika diperlukan.</small>
                  ) : (
                    <ul className="ko-amora-check-list">
                      {checklist.map((item, idx) => (
                        <li key={`${item.text}-${idx}`}>
                          <label className="ko-amora-check-item">
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() =>
                                setChecklist((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, done: !x.done } : x)),
                                )
                              }
                            />
                            <span>{item.text}</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setChecklist((prev) => prev.filter((_, i) => i !== idx))}
                            title="Hapus item"
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="ko-amora-footer">
                <button
                  type="button"
                  className="ko-amora-cancel"
                  onClick={() => {
                    resetIntakeForm();
                    setTab('flow');
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="ko-sim-primary" disabled={actionBlocked || attUploading || !title.trim() || !pdam || !appKey}>
                  {aiLocked
                    ? '🔒 Login Akun Dulu'
                    : floorKeyLocked
                      ? `🔑 Kunci Lt. ${targetFloorNum}`
                      : attUploading
                        ? '⏳ Mengunggah...'
                        : 'Create Task'}
                </button>
              </div>
            </form>
          )}

          {tab === 'flow' && (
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
                      <span>{active.externalId ? 'Amora' : active.source === 'whatsapp_amora' ? 'WA → Amora' : 'Manual · Kantor AI'}</span>
                      {active.categories?.map((c) => (
                        <code key={c}>{c}</code>
                      ))}
                      {active.deadline && <span>Target: {active.deadline}</span>}
                      {active.checklist && active.checklist.length > 0 && (
                        <span>Checklist: {active.checklist.filter((x) => x.done).length}/{active.checklist.length}</span>
                      )}
                      {active.attachments && active.attachments.length > 0 && (
                        <span>📎 {active.attachments.length} Lampiran</span>
                      )}
                      {active.devBranch && <code>⎇ {active.devBranch}</code>}
                    </div>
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
                              {url ? '📎' : '📄'} {label}
                              {typeof size === 'number' ? ` (${Math.max(1, Math.round(size / 1024))} KB)` : ''}
                            </a>
                          ) : (
                            <span key={`${label}-${idx}`} className="ko-sim-att-pill">
                              📄 {label}{typeof size === 'number' ? ` (${Math.max(1, Math.round(size / 1024))} KB)` : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <div className="ko-sim-ctrls ko-sim-card-acts">
                      {isRunningThis ? (
                        <button type="button" className="warn" onClick={onStopExecution}>
                          ■ Hentikan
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
                          {aiLocked
                            ? '🔒 Login Dulu'
                            : floorKeyLocked
                              ? `🔑 Kunci Lt. ${targetFloorNum}`
                              : isPreparingThis
                                ? '⏳ Menuju Meja…'
                                : isBusyOther
                                  ? `⏳ Antri (${pendingExecTicketId || execution?.runningTicketId})`
                                  : (focusChecklistMap[active.id]?.length ?? 0) > 0
                                    ? `▶ Eksekusi ${focusChecklistMap[active.id]!.length} Checklist Terpilih`
                                    : '▶ Eksekusi AI'}
                        </button>
                      ) : (
                        <span className="ko-sim-done-pill">✓ Selesai Dieksekusi</span>
                      )}
                      {workerOnline && (active.devBranch || (execBelongsToActive && execution?.repo)) && (
                        <button type="button" className="ko-sim-diff-btn" onClick={() => setDiffTicketId(active.id)}>
                          🔍 Diff Kode
                        </button>
                      )}
                      <button type="button" className="anm" disabled={actionBlocked} onClick={() => onTriggerAnomali(active.appKey)}>
                        {floorKeyLocked ? `🔑 Lt. ${targetFloorNum}` : '🔍 Cek Anomali'}
                      </button>
                      {!active.externalId ? (
                        onDeleteTicket && (
                          <button
                            type="button"
                            className="ko-sim-del-btn"
                            disabled={actionBlocked || isRunningThis}
                            onClick={() => onDeleteTicket(active.id)}
                            title={floorKeyLocked ? `Butuh Key Lantai ${targetFloorNum}` : 'Hapus task manual (+ Buat Task)'}
                          >
                            🗑 Hapus Task
                          </button>
                        )
                      ) : (
                        <span className="ko-sim-amora-lock" title="Task sinkronisasi Amora hanya dapat dihapus langsung di aplikasi Amora">
                          🔒 Hapus via Amora
                        </span>
                      )}
                    </div>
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
                                    ✓ {item.id ? `#${item.id} ` : ''}{item.text}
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
                        <b>{active.dbAdjustedByUser ? '✓ DB Sudah Disesuaikan' : '⚠ Perlu Penyesuaian DB Manual'}</b>
                        <small>{active.dbAdjustmentNote ?? `Dev hanya Read DB (${activeApp.mcpDb}).`}</small>
                      </div>
                      {!active.dbAdjustedByUser && (
                        <button type="button" className="ko-sim-primary" onClick={onConfirmDb}>
                          ✓ Tandai Selesai
                        </button>
                      )}
                    </div>
                  )}

                  {active.stage === 'done' && (
                    <div className="ko-step-summary">
                      <span>✓ {visibleSteps.length}/{visibleSteps.length} Langkah Selesai · PM → Dev → QA → Tech Writer</span>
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
                          const numLabel = st.isLoop ? '↻' : String(++stepNo);
                          return (
                            <li key={st.stage} className={isCur ? 'cur' : isDone ? 'done' : ''}>
                              <span className="ko-step-ico">{isCur ? '▶' : isDone ? '✓' : numLabel}</span>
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
                        <b>⚠ Dikembalikan AI PM untuk Diperjelas</b>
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
                        disabled={aiLocked || !clarifyFollowUp.trim() || isBusyOther || isPreparingThis}
                        onClick={() => onClarifyTicket(active.id, clarifyFollowUp.trim())}
                      >
                        {aiLocked ? '🔒 Login Akun Dulu' : isPreparingThis ? '⏳ Menuju Meja & Diam…' : '✓ Lanjutkan & Eksekusi Ulang'}
                      </button>
                    </div>
                  )}

                  {showExecPanel && (
                    <div className={`ko-sim-exec-panel ${isPreparingThis && !isRunningThis ? 'running' : (execution?.status ?? 'idle')}`}>
                      <div className="ko-sim-exec-head">
                        <div className="ko-sim-exec-title">
                          {isPreparingThis || isRunningThis ? (
                            <span className="ko-sim-spinner" aria-hidden="true" />
                          ) : (
                            <span>{execution?.status === 'error' ? '⚠' : '✅'}</span>
                          )}
                          <b>
                            {isPreparingThis && !isRunningThis
                              ? 'Menyiapkan Eksekusi AI...'
                              : isRunningThis
                                ? 'Terminal / Chat AI Live'
                                : execution?.status === 'error'
                                  ? 'Eksekusi AI Terkendala'
                                  : 'Eksekusi AI Selesai'}
                          </b>
                        </div>
                        <div className="ko-sim-exec-badges">
                          {isRunningThis && execution?.pid && <span className="ko-sim-badge">PID {execution.pid}</span>}
                          {execBelongsToActive && execution?.startedAt && <span className="ko-sim-badge">{elapsedLabel}</span>}
                          {execBelongsToActive && execution?.conversationId && (
                            <span className="ko-sim-badge">#{execution.conversationId.slice(0, 6)}</span>
                          )}
                        </div>
                      </div>

                      <div className="ko-sim-term-body" ref={termBodyRef} role="log" aria-live="polite">
                        {isPreparingThis && !isRunningThis ? (
                          <div className="ko-term-line info">
                            <div className="ko-term-meta">
                              <span className="ko-term-who">🚶 Persiapan Actor ({active.id})</span>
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
                                    {item.icon} {item.title}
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

                      {execBelongsToActive && execution?.repo && (
                        <div className="ko-sim-repo-box">
                          <div className="ko-sim-repo-row">
                            <span>Repo: <code>{activeApp.nama}</code></span>
                            <span>
                              {execution.repo.workspaceMode === 'worktree' ? 'Worktree' : 'Branch'}:{' '}
                              <code>{execution.repo.branch}</code>
                            </span>
                          </div>
                          {execution.repo.dirtyFiles.length > 0 ? (
                            <div className="ko-sim-repo-files">
                              {execution.repo.dirtyFiles.map((f, i) => (
                                <code key={i}>{f}</code>
                              ))}
                            </div>
                          ) : (
                            execution.repo.lastCommit && <small>Commit: {execution.repo.lastCommit}</small>
                          )}
                        </div>
                      )}

                      {workerOnline && execBelongsToActive && (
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
                              {rawLogOpen ? '▾ Sembunyikan Log Persisten' : '📜 Lihat Log Persisten Lengkap'}
                            </button>
                            {rawLogOpen && (
                              <button type="button" className="ko-sim-raw-toggle" disabled={rawLogLoading} onClick={() => loadRawLog(active.id)}>
                                {rawLogLoading ? '⏳' : '↻ Muat Ulang'}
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
                          <b>📝 Laporan Selesai · {active.id}</b>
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
                              {rep.dbNote && <li>✓ {rep.dbNote}</li>}
                              {rep.qaChecks.map((q, idx) => (
                                <li key={idx}>✓ {q}</li>
                              ))}
                            </ul>
                          </div>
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
                          🖨 Cetak Laporan Lengkap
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
                    <li><b>Task Amora</b> masuk otomatis ke <b>Mission Board</b> (Lt. 1 &amp; Lt. 2), atau buat lewat <code>+ Buat Task</code>.</li>
                    <li><b>Pilih Task</b> pada kartu <b>Mission Board</b> di kiri bawah.</li>
                    <li><b>Klik ▶ Eksekusi AI</b> agar agen bekerja otomatis sampai laporan &amp; diff siap.</li>
                  </ol>
                  <div className="ko-sim-ctrls">
                    <button type="button" className="ko-sim-primary" disabled={aiLocked} onClick={() => setTab('intake')}>
                      + Buat Task Baru
                    </button>
                    <button type="button" className="anm" disabled={actionBlocked} onClick={() => onTriggerAnomali(activeFloor === 2 ? 'akuntansi' : 'inventori')}>
                      {floorKeyLocked ? `🔑 Kunci Lt. ${targetFloorNum}` : '🔍 Cek Anomali 09:00'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'skills' && (
            <SkillsTab
              skills={skills}
              workerOnline={workerOnline}
              busy={skillsBusy}
              notice={skillsNotice}
              onClearNotice={onClearSkillsNotice}
              onRefresh={() => onRefreshSkills?.()}
              onSaveSkill={(payload, isEdit) => (onSaveSkill ? onSaveSkill(payload, isEdit) : false)}
              onToggleSkill={(id, enabled) => onToggleSkill?.(id, enabled)}
              onDeleteSkill={(id) => onDeleteSkill?.(id)}
            />
          )}

          {tab === 'knowledge' && (
            <div className="ko-sim-body ko-sim-kb-body">
              <div className="ko-sim-card">
                <div className="ko-sim-card-top">
                  <b>Koneksi Worker, Amora &amp; MCP</b>
                  <span className={`ko-sim-badge ${workerOnline ? 'ok' : ''}`}>{workerOnline ? 'Online' : 'Offline'}</span>
                </div>
                <div className="ko-sim-int-list">
                  {activeFloor !== 2 && (
                    <span>
                      MCP Inventori (Lt. 1):{' '}
                      <b>
                        {connectionTest
                          ? `${connectionTest.mcpInventori.ok ? '✅' : '⚠️'} ${connectionTest.mcpInventori.message}`
                          : integrations?.mcp.http.configured
                            ? `Siap (${integrations.mcp.http.database})`
                            : 'Belum disetel (.env)'}
                      </b>
                    </span>
                  )}
                  {activeFloor !== 1 && (
                    <span>
                      MCP Akuntansi (Lt. 2):{' '}
                      <b>
                        {connectionTest
                          ? `${connectionTest.mcpAkuntansi.ok ? '✅' : '⚠️'} ${connectionTest.mcpAkuntansi.message}`
                          : integrations?.mcp.akuntansi?.configured
                            ? `Siap (${integrations.mcp.akuntansi.database})`
                            : 'Menunggu konfigurasi (.env)'}
                      </b>
                    </span>
                  )}
                  <span>
                    Amora ({integrations?.amora.mode === 'mcp' ? 'MCP · Auto-Sync 10dtk' : integrations?.amora.mode === 'rest' ? 'REST API' : 'MCP / Webhook'}):{' '}
                    <b>
                      {connectionTest
                        ? `${connectionTest.amora.ok ? '✅' : '⚠️'} ${connectionTest.amora.message}`
                        : integrations?.amora.configured
                          ? integrations?.amora.mode === 'mcp'
                            ? `Auto-Sync Aktif (${integrations.amora.database || integrations.amora.tool || 'MCP'})`
                            : 'Terhubung'
                          : 'Belum diisi (pakai + Buat Task)'}
                    </b>
                  </span>
                  <span>
                    Custom Skills:{' '}
                    <b>
                      {connectionTest
                        ? `${connectionTest.skills.ok ? '✅' : '⚠️'} ${connectionTest.skills.message}`
                        : `${skills.filter((s) => s.enabled).length} aktif (${skills.length} tersimpan di skills/)`}
                    </b>
                  </span>
                </div>
                {onTestConnections && (
                  <button type="button" className="ko-sim-primary" disabled={!workerOnline || connectionTestBusy} onClick={onTestConnections}>
                    {connectionTestBusy ? '⏳ Menguji Koneksi...' : '🔌 Test Koneksi MCP, Amora & Skills'}
                  </button>
                )}
                <AutoNotice as="small" className="ko-sim-notice" message={syncNotice} onDone={onClearSyncNotice} />
              </div>

              {floorApps.map((app) => {
                const liveDoc = knowledgeDocs.find((d) => d.appKey === app.key);
                const mcpOk = app.key === 'akuntansi' ? integrations?.mcp.akuntansi?.configured : integrations?.mcp.http.configured;
                return (
                  <div key={app.key} className="ko-sim-card">
                    <div className="ko-sim-card-top">
                      <b>Lt. {app.floor} · {app.nama}</b>
                      <span className={`ko-sim-badge ${app.ready === false && !mcpOk ? 'warn' : 'ok'}`}>
                        {app.ready === false && !mcpOk ? 'Kerangka Siap' : 'Git + Read-Only DB'}
                      </span>
                    </div>
                    <p>{app.ringkasanKnowledge}</p>
                    <div className="ko-sim-meta-row">
                      <code>{app.knowledgeFile}</code>
                      <code>{app.mcpDb}</code>
                    </div>
                    <div className="ko-sim-kb-grid">
                      <div>
                        <b>Modul Utama</b>
                        <ul>
                          {app.modulUtama.map((m) => (
                            <li key={m}>{m}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <b>Tabel Kunci (Read-Only)</b>
                        <ul>
                          {app.tabelKunci.map((tb) => (
                            <li key={tb}><code>{tb}</code></li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    {liveDoc && (
                      <details className="ko-sim-details">
                        <summary>Lihat dokumen lengkap {liveDoc.file}</summary>
                        <pre className="ko-sim-md">{liveDoc.content}</pre>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}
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
