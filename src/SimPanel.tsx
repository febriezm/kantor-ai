import { useEffect, useRef, useState } from 'react';
import type { AiLiveTokenUsage } from './AiSettingCard';
import AutoNotice from './AutoNotice';
import DiffModal from './DiffModal';
import SkillsTab, { type CustomSkillItem, type SkillFormPayload, type SkillsSummary } from './SkillsTab';
import { formatLogStepBadge, printTechnicalReport } from './reportPrint';
import {
  APP_CATALOG,
  FOCUS_SCOPE,
  OWNER_LABEL,
  PDAM_CLIENTS,
  STAGE_INFO,
  buildMergedClarifiedTitle,
  findApp,
  parseReportSections,
  type TicketKind,
  type TicketSource,
  type WorkflowSimState,
  type WorkflowStage,
} from './workflow';

export interface IntegrationStatus {
  amora: { configured: boolean; baseUrl: string; hasAuth?: boolean; webhookEnabled?: boolean };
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
  onSyncAmora?: () => void;
  onRefreshSkills?: () => void;
  onSaveSkill?: (payload: SkillFormPayload, isEdit: boolean) => Promise<boolean> | boolean;
  onToggleSkill?: (id: string, enabled: boolean) => void;
  onDeleteSkill?: (id: string) => void;
  onCreateTicket: (input: { source: TicketSource; pdam: string; appKey: string; kind: TicketKind; title: string }) => void;
  onExecuteTicket: (ticketId: string) => void;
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

export default function SimPanel({
  open,
  hideToggle,
  onToggleOpen,
  state,
  onSyncState,
  workerOnline,
  aiLocked = false,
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
  onSyncAmora,
  onRefreshSkills,
  onSaveSkill,
  onToggleSkill,
  onDeleteSkill,
  onCreateTicket,
  onExecuteTicket,
  onStopExecution,
  onClarifyTicket,
  onConfirmDb,
  onTriggerAnomali,
  onReset,
  activeFloor = 1,
}: Props) {
  const [source, setSource] = useState<TicketSource>('whatsapp_amora');
  const [pdam, setPdam] = useState<string>(PDAM_CLIENTS[0]);
  const [appKey, setAppKey] = useState<string>(activeFloor === 2 ? 'akuntansi' : 'inventori');
  const [kind, setKind] = useState<TicketKind>('bug');
  const [title, setTitle] = useState('');
  const [clarifyFollowUp, setClarifyFollowUp] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [tab, setTab] = useState<'flow' | 'intake' | 'skills' | 'knowledge'>('flow');
  const [rawLogOpen, setRawLogOpen] = useState(false);
  const [rawLogLoading, setRawLogLoading] = useState(false);
  const [rawLogText, setRawLogText] = useState('');
  const [diffTicketId, setDiffTicketId] = useState<string | null>(null);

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

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateTicket({ source, pdam, appKey, kind, title });
    setTitle('');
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
    <section className={`ko-sim${tab === 'knowledge' ? ' is-knowledge' : ''}`} aria-label="Panel Maintenance PDAM">
          <div className="ko-sim-head">
            <div>
              <b>Maintenance PDAM · {floorTitle}</b>
              <small>
                {workerOnline ? '🟢 Backend Worker & MCP Aktif' : '⚪ Mode Offline'} · Actor bergerak otomatis
              </small>
            </div>
            <div className="ko-sim-head-acts">
              <button type="button" onClick={onReset} title="Bersihkan seluruh task">
                Reset
              </button>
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

          {aiLocked && (
            <div className="ko-sim-gov warn" style={{ margin: '0 0 8px' }}>
              <div>
                <b>🔒 Akun Antigravity Belum Login / Sedang Ganti Akun</b>
                <small>Maintenance PDAM &amp; Cek Anomali tidak dapat dilakukan sampai akun Antigravity berhasil login di Setting AI.</small>
              </div>
            </div>
          )}

          {tab === 'intake' && (
            <form className="ko-sim-form" onSubmit={submit}>
              <div className="ko-sim-scope-pill">
                <span>
                  Lingkup: <b>{FOCUS_SCOPE.pdam}</b> · {findApp(appKey).nama}
                </span>
                <small>{findApp(appKey).mcpDb} (Read-Only)</small>
              </div>
              <div className="ko-sim-row2">
                <label>
                  Sumber Masuk
                  <select value={source} onChange={(e) => setSource(e.target.value as TicketSource)}>
                    <option value="whatsapp_amora">WhatsApp → Amora</option>
                    <option value="amora">Internal Amora</option>
                  </select>
                </label>
                <label>
                  Jenis Task
                  <select value={kind} onChange={(e) => setKind(e.target.value as TicketKind)}>
                    <option value="bug">Bug</option>
                    <option value="error">Error</option>
                    <option value="request">Request Fitur</option>
                  </select>
                </label>
              </div>
              <div className="ko-sim-row2">
                <label>
                  Klien PDAM
                  <select value={pdam} onChange={(e) => setPdam(e.target.value)}>
                    {PDAM_CLIENTS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Aplikasi
                  <select value={appKey} onChange={(e) => setAppKey(e.target.value)}>
                    {floorApps.map((a) => (
                      <option key={a.key} value={a.key}>
                        Lt. {a.floor} · {a.nama}{a.ready === false ? ' (Kerangka)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {findApp(appKey).ready === false && (
                <small className="ko-sim-notice">
                  Lantai 2 (Akuntansi) saat ini berstatus kerangka — repo &amp; MCP Akuntansi dapat dihubungkan di .env kapan saja.
                </small>
              )}
              <label>
                Judul / Deskripsi Task
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={appKey === 'akuntansi' ? 'Contoh: Penambahan filter jurnal penutup...' : 'Contoh: Penambahan fitur master stok...'}
                />
              </label>
              <button type="submit" className="ko-sim-primary" disabled={aiLocked}>
                {aiLocked ? '🔒 Login Akun Dulu' : '✓ Kirim Task ke PM'}
              </button>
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
                      <span>{active.source === 'whatsapp_amora' ? 'WA → Amora' : 'Amora'}</span>
                      {active.devBranch && <code>{active.devBranch}</code>}
                    </div>
                    {workerOnline && (active.devBranch || (execBelongsToActive && execution?.repo)) && (
                      <div className="ko-sim-diff-row">
                        <button type="button" className="ko-sim-diff-btn" onClick={() => setDiffTicketId(active.id)}>
                          🔍 Lihat Diff Kode
                        </button>
                      </div>
                    )}
                  </div>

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

                  <div className="ko-sim-ctrls">
                    {isRunningThis ? (
                      <button type="button" className="warn" onClick={onStopExecution}>
                        ■ Hentikan Eksekusi
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ko-sim-primary"
                        disabled={aiLocked || active.stage === 'done' || active.stage === 'pm_clarify' || isBusyOther || isPreparingThis}
                        onClick={() => onExecuteTicket(active.id)}
                      >
                        {aiLocked
                          ? '🔒 Login Akun Dulu'
                          : active.stage === 'done'
                            ? '✓ Selesai Dieksekusi'
                            : isPreparingThis
                              ? '⏳ Menuju Meja & Diam…'
                              : isBusyOther
                                ? `⏳ Antri (${pendingExecTicketId || execution?.runningTicketId} berjalan)`
                                : '▶ Eksekusi'}
                      </button>
                    )}
                    <button type="button" className="anm" disabled={aiLocked} onClick={() => onTriggerAnomali(active.appKey)}>
                      🔍 Cek Anomali 09:00
                    </button>
                  </div>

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
                    <b>Belum Ada Task Dipilih ({floorTitle})</b>
                    <span className="ko-sim-badge ok">Bersih</span>
                  </div>
                  <p>
                    {scopedTickets.length > 0
                      ? `Klik salah satu task ${floorTitle} di card Mission Board untuk menampilkan detail & alur kerjanya.`
                      : `Tambahkan task baru ${floorTitle} lewat tab + Buat Task, atau jalankan audit anomali 09:00.`}
                  </p>
                  <div className="ko-sim-ctrls">
                    <button type="button" className="ko-sim-primary" disabled={aiLocked} onClick={() => setTab('intake')}>
                      + Buat Task Baru
                    </button>
                    <button type="button" className="anm" disabled={aiLocked} onClick={() => onTriggerAnomali(activeFloor === 2 ? 'akuntansi' : 'inventori')}>
                      🔍 Cek Anomali 09:00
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
                    <span>MCP Inventori (Lt. 1): <b>{integrations?.mcp.http.configured ? `Aktif (${integrations.mcp.http.database})` : 'Belum disetel (.env)'}</b></span>
                  )}
                  {activeFloor !== 1 && (
                    <span>MCP Akuntansi (Lt. 2): <b>{integrations?.mcp.akuntansi?.configured ? `Aktif (${integrations.mcp.akuntansi.database})` : 'Menunggu konfigurasi (.env)'}</b></span>
                  )}
                  <span>Amora API: <b>{integrations?.amora.configured ? 'Terhubung' : 'Belum diisi (pakai + Buat Task)'}</b></span>
                  <span>
                    Custom Skills: <b>{skills.filter((s) => s.enabled).length} aktif</b> ({skills.length} tersimpan di <code>skills/</code>)
                  </span>
                </div>
                {onSyncAmora && (
                  <button type="button" className="ko-sim-primary" disabled={aiLocked} onClick={onSyncAmora}>
                    ↻ Sync Task Amora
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

  if (hideToggle) {
    return (
      <>
        {card}
        <DiffModal ticketId={diffTicketId} onClose={() => setDiffTicketId(null)} onStateSync={onSyncState} />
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
      <DiffModal ticketId={diffTicketId} onClose={() => setDiffTicketId(null)} onStateSync={onSyncState} />
    </div>
  );
}
