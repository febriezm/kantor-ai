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

export interface IntegrationStatus {
  amora: { configured: boolean; baseUrl: string; hasAuth?: boolean; webhookEnabled?: boolean };
  mcp: { http: { name: string; database: string; configured: boolean }; anyConfigured: boolean };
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
  syncNotice?: string | null;
  onSyncAmora?: () => void;
  onSelectTicket: (id: string) => void;
  onCreateTicket: (input: { source: TicketSource; pdam: string; appKey: string; kind: TicketKind; title: string; requiresDbWrite?: boolean }) => void;
  onExecuteTicket: (ticketId: string) => void;
  onStopExecution: () => void;
  onClarifyTicket: (ticketId: string, title: string) => void;
  onConfirmDb: () => void;
  onMergeBranch: (branch: 'development' | 'production') => void;
  onTriggerAnomali: () => void;
  onReset: () => void;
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
  syncNotice,
  onSyncAmora,
  onSelectTicket,
  onCreateTicket,
  onExecuteTicket,
  onStopExecution,
  onClarifyTicket,
  onConfirmDb,
  onMergeBranch,
  onTriggerAnomali,
  onReset,
}: Props) {
  const [source, setSource] = useState<TicketSource>('whatsapp_amora');
  const [pdam, setPdam] = useState<string>(PDAM_CLIENTS[0]);
  const [appKey, setAppKey] = useState<string>('inventori');
  const [kind, setKind] = useState<TicketKind>('bug');
  const [title, setTitle] = useState('');
  const [requiresDbWrite, setRequiresDbWrite] = useState(false);
  const [clarifyTitle, setClarifyTitle] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [tab, setTab] = useState<'flow' | 'intake' | 'knowledge'>('flow');

  const active = state.tickets.find((t) => t.id === state.activeTicketId) ?? state.tickets[0] ?? null;
  const activeApp = findApp(active?.appKey ?? appKey);
  const activeIdx = active ? PIPELINE.findIndex((x) => x.stage === active.stage) : -1;
  const openCount = state.tickets.filter((t) => t.stage !== 'done').length;
  const doneCount = state.tickets.length - openCount;
  const anomCount = state.anomalies.reduce((n, a) => n + a.count, 0);

  useEffect(() => {
    if (active) setClarifyTitle(active.title);
  }, [active?.id, active?.stage, active?.title]);

  const isRunningThis = Boolean(active && execution?.status === 'running' && execution.runningTicketId === active.id);
  const isBusyOther = Boolean(active && execution?.status === 'running' && execution.runningTicketId && execution.runningTicketId !== active.id);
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
    onCreateTicket({ source, pdam, appKey, kind, title, requiresDbWrite });
    setTitle('');
    setRequiresDbWrite(false);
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
              <b>Maintenance PDAM</b>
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
                    {APP_CATALOG.filter((a) => a.key === FOCUS_SCOPE.appKey).map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.nama}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Judul / Deskripsi Task
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Penambahan fitur master stok..."
                />
              </label>
              <label className="ko-sim-check">
                <input type="checkbox" checked={requiresDbWrite} onChange={(e) => setRequiresDbWrite(e.target.checked)} />
                <span>Butuh ubah struktur/data DB (dikerjakan manual oleh kita)</span>
              </label>
              <button type="submit" className="ko-sim-primary">
                ✓ Kirim Task ke PM
              </button>
            </form>
          )}

          {tab === 'flow' && (
            <div className="ko-sim-body">
              <div className="ko-sim-summary">
                <div>
                  <b>{openCount}</b>
                  <span>Task Aktif</span>
                </div>
                <div>
                  <b>{doneCount}</b>
                  <span>Selesai</span>
                </div>
                <div className={anomCount > 0 ? 'warn' : ''}>
                  <b>{anomCount}</b>
                  <span>Anomali 09:00</span>
                </div>
              </div>

              {state.tickets.length > 0 && (
                <div className="ko-sim-tickets">
                  {state.tickets.slice(0, 6).map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      className={tk.id === active?.id ? 'active' : ''}
                      onClick={() => onSelectTicket(tk.id)}
                    >
                      <div className="ko-sim-t-top">
                        <b>{tk.id}</b>
                        <small>{tk.stage === 'done' ? 'Selesai' : STAGE_INFO[tk.stage].title.split('.')[0]}</small>
                      </div>
                      <span className="ko-sim-t-title">{tk.title}</span>
                    </button>
                  ))}
                </div>
              )}

              {active ? (
                <>
                  <div className="ko-sim-card">
                    <div className="ko-sim-card-top">
                      <b>{active.id} · {active.pdam}</b>
                      <span className={`ko-sim-badge ${active.stage === 'qa_rework' ? 'warn' : active.stage === 'done' ? 'ok' : ''}`}>
                        {active.kind.toUpperCase()}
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
                        disabled={!clarifyTitle.trim() || isBusyOther}
                        onClick={() => onClarifyTicket(active.id, clarifyTitle)}
                      >
                        ✓ Perbaiki &amp; Eksekusi Ulang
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
                        disabled={active.stage === 'done' || active.stage === 'pm_clarify' || isBusyOther}
                        onClick={() => onExecuteTicket(active.id)}
                      >
                        {active.stage === 'done'
                          ? '✓ Selesai Dieksekusi'
                          : isBusyOther
                            ? `⏳ Antri (${execution?.runningTicketId} berjalan)`
                            : '▶ Eksekusi'}
                      </button>
                    )}
                    <button type="button" className="anm" onClick={onTriggerAnomali}>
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
                </>
              ) : (
                <div className="ko-sim-card">
                  <div className="ko-sim-card-top">
                    <b>Belum Ada Task Aktif</b>
                    <span className="ko-sim-badge ok">Semua Actor Santai</span>
                  </div>
                  <p>Tambahkan task baru agar actor langsung masuk meja kerja sesuai tahapnya, atau cek audit SP Anomali 09:00.</p>
                  <div className="ko-sim-ctrls">
                    <button type="button" className="ko-sim-primary" onClick={() => setTab('intake')}>
                      + Buat Task Baru
                    </button>
                    <button type="button" className="anm" onClick={onTriggerAnomali}>
                      🔍 Cek Anomali 09:00
                    </button>
                  </div>
                </div>
              )}

              <div className="ko-sim-logs">
                <div className="ko-sim-logs-head">
                  <b>Log Aktivitas</b>
                  <span>{state.logs.length} catatan</span>
                </div>
                <ul>
                  {state.logs.length > 0 ? (
                    state.logs.slice(0, 8).map((l) => (
                      <li key={l.id} className={l.kind}>
                        <small>[{l.time} · Tahap {l.stepNo}]</small> {l.message}
                      </li>
                    ))
                  ) : (
                    <li className="info">
                      <small>[Siaga]</small> Belum ada aktivitas. Actor akan bergerak otomatis saat ada task atau temuan anomali.
                    </li>
                  )}
                </ul>
              </div>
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
                  <span>MCP HTTP: <b>{integrations?.mcp.http.configured ? `Aktif (${integrations.mcp.http.database})` : 'Belum disetel (.env)'}</b></span>
                  <span>Amora API: <b>{integrations?.amora.configured ? 'Terhubung' : 'Belum diisi (pakai + Buat Task)'}</b></span>
                </div>
                {onSyncAmora && (
                  <button type="button" className="ko-sim-primary" onClick={onSyncAmora}>
                    ↻ Sync Task Amora
                  </button>
                )}
                {syncNotice && <small className="ko-sim-notice">{syncNotice}</small>}
              </div>

              <div className="ko-sim-card">
                <div className="ko-sim-card-top">
                  <b>{activeApp.nama}</b>
                  <span className="ko-sim-badge ok">Git + Read-Only DB</span>
                </div>
                <p>{activeApp.ringkasanKnowledge}</p>
                <div className="ko-sim-meta-row">
                  <code>{activeApp.knowledgeFile}</code>
                  <code>{activeApp.mcpDb}</code>
                </div>
                <div className="ko-sim-kb-grid">
                  <div>
                    <b>Modul Utama</b>
                    <ul>
                      {activeApp.modulUtama.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <b>Tabel Kunci (Read-Only)</b>
                    <ul>
                      {activeApp.tabelKunci.map((tb) => (
                        <li key={tb}><code>{tb}</code></li>
                      ))}
                    </ul>
                  </div>
                </div>
                {(() => {
                  const liveDoc = knowledgeDocs.find((d) => d.appKey === activeApp.key);
                  return liveDoc ? (
                    <details className="ko-sim-details">
                      <summary>Lihat dokumen lengkap {liveDoc.file}</summary>
                      <pre className="ko-sim-md">{liveDoc.content}</pre>
                    </details>
                  ) : null;
                })()}
              </div>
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
