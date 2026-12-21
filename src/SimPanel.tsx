import { useEffect, useState } from 'react';
import type { AiLiveTokenUsage } from './AiSettingCard';
import {
  APP_CATALOG,
  FOCUS_SCOPE,
  PDAM_CLIENTS,
  STAGE_INFO,
  findApp,
  parseReportSections,
  type TicketKind,
  type TicketSource,
  type WorkflowSimState,
  type WorkflowStage,
} from './workflow';

export interface TeamStandardItem {
  id: string;
  name?: string;
  description?: string;
  file: string;
}

export interface TeamStandardsSummary {
  available: boolean;
  rootRel: string;
  rules: TeamStandardItem[];
  skills: TeamStandardItem[];
  roles: { id: string; file: string }[];
  standards: { id: string; file: string }[];
  digestText: string;
}

export interface IntegrationStatus {
  amora: { configured: boolean; baseUrl: string; hasAuth?: boolean; webhookEnabled?: boolean };
  mcp: {
    http: { name: string; database: string; configured: boolean };
    akuntansi?: { name: string; database: string; configured: boolean };
    anyConfigured: boolean;
  };
  teamStandards?: { available: boolean; rulesCount: number; skillsCount: number };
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
}

export interface ExecutionStatus {
  status: 'idle' | 'running' | 'done' | 'error';
  runningTicketId: string | null;
  lastTicketId: string | null;
  startedAt: number | null;
  finishedAt: number | null;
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
  workerOnline?: boolean;
  integrations?: IntegrationStatus | null;
  execution?: ExecutionStatus | null;
  knowledgeDocs?: KnowledgeDoc[];
  teamStandards?: TeamStandardsSummary | null;
  syncNotice?: string | null;
  pendingExecTicketId?: string | null;
  onSyncAmora?: () => void;
  onCreateTicket: (input: { source: TicketSource; pdam: string; appKey: string; kind: TicketKind; title: string }) => void;
  onExecuteTicket: (ticketId: string) => void;
  onStopExecution: () => void;
  onClarifyTicket: (ticketId: string, title: string) => void;
  onConfirmDb: () => void;
  onMergeBranch: (branch: 'development' | 'production') => void;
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
  { stage: 'pm_approve', role: 'PM', title: 'Persetujuan Akhir', desc: 'Laporan disetujui & siap di-merge Git oleh kita' },
];

export default function SimPanel({
  open,
  hideToggle,
  onToggleOpen,
  state,
  workerOnline,
  integrations,
  execution,
  knowledgeDocs = [],
  teamStandards = null,
  syncNotice,
  pendingExecTicketId = null,
  onSyncAmora,
  onCreateTicket,
  onExecuteTicket,
  onStopExecution,
  onClarifyTicket,
  onConfirmDb,
  onMergeBranch,
  onTriggerAnomali,
  onReset,
  activeFloor = 1,
}: Props) {
  const [source, setSource] = useState<TicketSource>('whatsapp_amora');
  const [pdam, setPdam] = useState<string>(PDAM_CLIENTS[0]);
  const [appKey, setAppKey] = useState<string>(activeFloor === 2 ? 'akuntansi' : 'inventori');
  const [kind, setKind] = useState<TicketKind>('bug');
  const [title, setTitle] = useState('');
  const [clarifyTitle, setClarifyTitle] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [tab, setTab] = useState<'flow' | 'intake' | 'knowledge'>('flow');

  const floorApps = activeFloor === 'all' ? APP_CATALOG : APP_CATALOG.filter((a) => a.floor === activeFloor);
  const floorTitle = activeFloor === 2 ? 'Lt. 2 · Akuntansi' : activeFloor === 1 ? 'Lt. 1 · Inventori' : 'Semua Lantai';
  const scopedTickets = activeFloor === 'all' ? state.tickets : state.tickets.filter((t) => findApp(t.appKey).floor === activeFloor);
  const scopedAnomalies = activeFloor === 'all' ? state.anomalies : state.anomalies.filter((a) => findApp(a.appKey).floor === activeFloor);
  const scopedLogs = activeFloor === 'all'
    ? state.logs
    : state.logs.filter((l) => (activeFloor === 2 ? l.from.endsWith('_ak') || l.to.endsWith('_ak') : !l.from.endsWith('_ak') && !l.to.endsWith('_ak')));
  const active = state.activeTicketId ? (scopedTickets.find((t) => t.id === state.activeTicketId) ?? null) : null;
  const activeApp = findApp(active?.appKey ?? appKey);
  const activeIdx = active ? PIPELINE.findIndex((x) => x.stage === active.stage) : -1;
  const openCount = scopedTickets.filter((t) => t.stage !== 'done').length;
  const anomCount = scopedAnomalies.reduce((n, a) => n + a.count, 0);

  useEffect(() => {
    if (activeFloor === 2) setAppKey('akuntansi');
    else if (activeFloor === 1) setAppKey('inventori');
  }, [activeFloor]);

  useEffect(() => {
    if (active) setClarifyTitle(active.title);
  }, [active?.id, active?.stage, active?.title]);

  const isPreparingThis = Boolean(active && pendingExecTicketId === active.id);
  const isRunningThis = Boolean(active && execution?.status === 'running' && execution.runningTicketId === active.id);
  const isBusyOther = Boolean(
    active &&
      ((execution?.status === 'running' && execution.runningTicketId && execution.runningTicketId !== active.id) ||
        (pendingExecTicketId && pendingExecTicketId !== active.id)),
  );
  const showExecPanel = Boolean(
    active &&
      execution &&
      (isRunningThis || (execution.lastTicketId === active.id && (execution.lastMessage || (execution.feed && execution.feed.length > 0)))),
  );

  useEffect(() => {
    if (!isRunningThis) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isRunningThis]);

  const elapsedSec = execution?.startedAt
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
    <section className="ko-sim" aria-label="Panel Maintenance PDAM">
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
            <button type="button" role="tab" aria-selected={tab === 'knowledge'} onClick={() => setTab('knowledge')}>
              Knowledge & DB
            </button>
          </div>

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
              <button type="submit" className="ko-sim-primary">
                ✓ Kirim Task ke PM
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

                  {active.devBranch && active.stage === 'done' && (
                    <div className="ko-sim-gov ok">
                      <div>
                        <b>Git: <code>{active.devBranch}</code></b>
                        <small>
                          {active.mergeStatus === 'merged_prod'
                            ? 'Merged ke production'
                            : active.mergeStatus === 'merged_dev'
                              ? 'Merged ke development'
                              : 'Siap di-merge manual oleh kita'}
                        </small>
                      </div>
                      <div className="ko-sim-merge-btns">
                        <button
                          type="button"
                          className={active.mergeStatus === 'merged_dev' || active.mergeStatus === 'merged_prod' ? 'is-on' : ''}
                          disabled={active.mergeStatus === 'merged_dev' || active.mergeStatus === 'merged_prod'}
                          onClick={() => onMergeBranch('development')}
                        >
                          Merge dev
                        </button>
                        <button
                          type="button"
                          className={active.mergeStatus === 'merged_prod' ? 'is-on ko-sim-primary' : 'ko-sim-primary'}
                          disabled={active.mergeStatus === 'merged_prod'}
                          onClick={() => onMergeBranch('production')}
                        >
                          Merge prod
                        </button>
                      </div>
                    </div>
                  )}

                  <ol className="ko-sim-steps">
                    {(() => {
                      let stepNo = 0;
                      return visibleSteps.map((st) => {
                        const stIdx = PIPELINE.findIndex((p) => p.stage === st.stage);
                        const isCur = active.stage === st.stage;
                        const isDone = active.stage === 'done' || activeIdx > stIdx;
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
                      </div>
                      <textarea
                        rows={2}
                        value={clarifyTitle}
                        onChange={(e) => setClarifyTitle(e.target.value)}
                        placeholder="Lengkapi / perbaiki instruksi task..."
                      />
                      <button
                        type="button"
                        className="ko-sim-primary"
                        disabled={!clarifyTitle.trim() || isBusyOther || isPreparingThis}
                        onClick={() => onClarifyTicket(active.id, clarifyTitle)}
                      >
                        {isPreparingThis ? '⏳ Menuju Meja & Diam…' : '✓ Perbaiki & Eksekusi Ulang'}
                      </button>
                    </div>
                  )}

                  {showExecPanel && execution && (
                    <div className={`ko-sim-exec-panel ${execution.status}`}>
                      <div className="ko-sim-exec-head">
                        <div className="ko-sim-exec-title">
                          {execution.status === 'running' ? <span className="ko-sim-spinner" aria-hidden="true" /> : <span>{execution.status === 'error' ? '⚠' : '✅'}</span>}
                          <b>
                            {execution.status === 'running'
                              ? 'AI Sedang Memproses Langkah'
                              : execution.status === 'error'
                                ? 'Eksekusi Terkendala'
                                : 'Eksekusi AI Selesai'}
                          </b>
                        </div>
                        <div className="ko-sim-exec-badges">
                          {execution.startedAt && <span className="ko-sim-badge">{elapsedLabel}</span>}
                          {execution.conversationId && <span className="ko-sim-badge">#{execution.conversationId.slice(0, 6)}</span>}
                        </div>
                      </div>

                      {(execution.currentAction || execution.lastMessage) && (
                        <p className="ko-sim-exec-now">{execution.currentAction || execution.lastMessage}</p>
                      )}

                      {execution.repo && (
                        <div className="ko-sim-repo-box">
                          <div className="ko-sim-repo-row">
                            <span>Repo Target: <code>{activeApp.nama}</code></span>
                            <span>Branch: <code>{execution.repo.branch}</code></span>
                          </div>
                          {execution.repo.dirtyFiles.length > 0 ? (
                            <div className="ko-sim-repo-files">
                              {execution.repo.dirtyFiles.map((f, i) => (
                                <code key={i}>{f}</code>
                              ))}
                            </div>
                          ) : (
                            execution.repo.lastCommit && <small>Commit terakhir: {execution.repo.lastCommit}</small>
                          )}
                        </div>
                      )}

                      {execution.feed && execution.feed.length > 0 && (
                        <ul className="ko-sim-exec-feed">
                          {execution.feed.slice(0, 8).map((item) => (
                            <li key={item.id} className={item.kind}>
                              <span className="ko-sim-feed-ico">{item.icon}</span>
                              <div>
                                <b>{item.title}</b>
                                {item.detail && <small>{item.detail}</small>}
                              </div>
                              <time>{item.time}</time>
                            </li>
                          ))}
                        </ul>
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
                        disabled={active.stage === 'done' || active.stage === 'pm_clarify' || isBusyOther || isPreparingThis}
                        onClick={() => onExecuteTicket(active.id)}
                      >
                        {active.stage === 'done'
                          ? '✓ Selesai Dieksekusi'
                          : isPreparingThis
                            ? '⏳ Menuju Meja & Diam…'
                            : isBusyOther
                              ? `⏳ Antri (${pendingExecTicketId || execution?.runningTicketId} berjalan)`
                              : '▶ Eksekusi'}
                      </button>
                    )}
                    <button type="button" className="anm" onClick={() => onTriggerAnomali(active.appKey)}>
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
                          : 'Menunggu merge manual';
                    return (
                      <div className="ko-sim-report">
                        <div className="ko-sim-card-top">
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
                      </div>
                    );
                  })()}
                  <div className="ko-sim-logs">
                    <div className="ko-sim-logs-head">
                      <b>Log Aktivitas ({floorTitle})</b>
                      <span>{scopedLogs.length} catatan</span>
                    </div>
                    <ul>
                      {scopedLogs.length > 0 ? (
                        scopedLogs.slice(0, 8).map((l) => (
                          <li key={l.id} className={l.kind}>
                            <small>[{l.time} · Tahap {l.stepNo}]</small> {l.message}
                          </li>
                        ))
                      ) : (
                        <li className="info">
                          <small>[Siaga]</small> Belum ada aktivitas untuk {floorTitle}.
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
                    <button type="button" className="ko-sim-primary" onClick={() => setTab('intake')}>
                      + Buat Task Baru
                    </button>
                    <button type="button" className="anm" onClick={() => onTriggerAnomali(activeFloor === 2 ? 'akuntansi' : 'inventori')}>
                      🔍 Cek Anomali 09:00
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'knowledge' && (
            <div className="ko-sim-body">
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
                    Standar Tim (antigravity-team):{' '}
                    <b>
                      {teamStandards?.available || integrations?.teamStandards?.available
                        ? `Aktif di Prompt (${teamStandards?.rules.length ?? integrations?.teamStandards?.rulesCount ?? 0} rules, ${teamStandards?.skills.length ?? integrations?.teamStandards?.skillsCount ?? 0} skills)`
                        : 'Belum terdeteksi'}
                    </b>
                  </span>
                </div>
                {onSyncAmora && (
                  <button type="button" className="ko-sim-primary" onClick={onSyncAmora}>
                    ↻ Sync Task Amora
                  </button>
                )}
                {syncNotice && <small className="ko-sim-notice">{syncNotice}</small>}
              </div>

              {teamStandards?.available && (
                <div className="ko-sim-card">
                  <div className="ko-sim-card-top">
                    <b>Standar Eksekusi Agen · antigravity-team</b>
                    <span className="ko-sim-badge ok">Aktif di Prompt</span>
                  </div>
                  <p>
                    Seluruh prompt eksekusi AI Antigravity (PM, Developer, Tester, Technical Writer) otomatis memuat aturan &amp; skill dari folder <code>antigravity-team</code>.
                  </p>
                  <div className="ko-sim-meta-row">
                    <code>{teamStandards.rules.length} rules</code>
                    <code>{teamStandards.skills.length} skills</code>
                    <code>{teamStandards.roles.length} roles</code>
                    <code>{teamStandards.standards.length} standards</code>
                  </div>
                  <div className="ko-sim-kb-grid">
                    <div>
                      <b>Rules Terintegrasi</b>
                      <ul>
                        {teamStandards.rules.map((r) => (
                          <li key={r.id}><code>{r.id}</code></li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <b>Skills Teknis</b>
                      <ul>
                        {teamStandards.skills.map((s) => (
                          <li key={s.id}><code>{s.id}</code></li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <details className="ko-sim-details">
                    <summary>Lihat ringkasan standar antigravity-team</summary>
                    <pre className="ko-sim-md">{teamStandards.digestText}</pre>
                  </details>
                </div>
              )}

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

  if (hideToggle) return card;

  return (
    <div className="ko-sim-wrap">
      <button type="button" className="ko-sim-toggle" aria-expanded={open} onClick={onToggleOpen}>
        <span className={`ko-sim-led${hasWork ? ' on' : ''}`} />
        Maintenance PDAM
        {active && active.stage !== 'done' && <small>{active.id} · {STAGE_INFO[active.stage].title}</small>}
      </button>
      {card}
    </div>
  );
}
