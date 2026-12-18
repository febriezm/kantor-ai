import { useState } from 'react';
import {
  APP_CATALOG,
  FOCUS_SCOPE,
  PDAM_CLIENTS,
  STAGE_INFO,
  findApp,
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

interface Props {
  open: boolean;
  onToggleOpen: () => void;
  state: WorkflowSimState;
  autoPlay: boolean;
  workerOnline?: boolean;
  integrations?: IntegrationStatus | null;
  knowledgeDocs?: KnowledgeDoc[];
  syncNotice?: string | null;
  onSyncAmora?: () => void;
  onToggleAuto: () => void;
  onToggleEnabled: () => void;
  onSelectTicket: (id: string) => void;
  onCreateTicket: (input: { source: TicketSource; pdam: string; appKey: string; kind: TicketKind; title: string; requiresDbWrite?: boolean }) => void;
  onAdvance: (opts?: { failQa?: boolean; rejectPm?: boolean }) => void;
  onConfirmDb: () => void;
  onMergeBranch: (branch: 'development' | 'production') => void;
  onToggleNextBug: () => void;
  onTriggerAnomali: () => void;
  onReset: () => void;
}

const PIPELINE: { stage: WorkflowStage; label: string }[] = [
  { stage: 'intake_pm', label: '1. PM terima & analisis task Amora' },
  { stage: 'pm_clarify', label: '1b. Dikembalikan PM (belum paham)' },
  { stage: 'mapping_pm', label: '2–3. PM paham → mapping & assign Dev' },
  { stage: 'dev_work', label: '4–5. Dev buat branch baru & eksekusi (Read-Only DB)' },
  { stage: 'qa_test', label: '6. Tester uji & cek pekerjaan Dev' },
  { stage: 'qa_rework', label: '7. Loop bug: Tester → Dev perbaiki' },
  { stage: 'tech_doc', label: '8. Technical Writer buat laporan → PM' },
  { stage: 'pm_approve', label: '9. PM setujui → siap kita merge Git' },
];

export default function SimPanel({
  open,
  onToggleOpen,
  state,
  autoPlay,
  workerOnline,
  integrations,
  knowledgeDocs = [],
  syncNotice,
  onSyncAmora,
  onToggleAuto,
  onToggleEnabled,
  onSelectTicket,
  onCreateTicket,
  onAdvance,
  onConfirmDb,
  onMergeBranch,
  onToggleNextBug,
  onTriggerAnomali,
  onReset,
}: Props) {
  const [source, setSource] = useState<TicketSource>('whatsapp_amora');
  const [pdam, setPdam] = useState<string>(PDAM_CLIENTS[0]);
  const [appKey, setAppKey] = useState<string>('inventori');
  const [kind, setKind] = useState<TicketKind>('bug');
  const [title, setTitle] = useState('');
  const [requiresDbWrite, setRequiresDbWrite] = useState(false);
  const [tab, setTab] = useState<'flow' | 'intake' | 'knowledge'>('flow');

  const active = state.tickets.find((t) => t.id === state.activeTicketId) ?? state.tickets[0] ?? null;
  const activeApp = findApp(active?.appKey ?? appKey);
  const activeIdx = active ? PIPELINE.findIndex((x) => x.stage === active.stage) : -1;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateTicket({ source, pdam, appKey, kind, title, requiresDbWrite });
    setTab('flow');
  };

  return (
    <div className="ko-sim-wrap">
      <button type="button" className="ko-sim-toggle" aria-expanded={open} onClick={onToggleOpen}>
        <span className={`ko-sim-led${state.enabled ? ' on' : ''}`} />
        Simulasi Maintenance
        {state.enabled && state.started && active && <small>{active.id} · {STAGE_INFO[active.stage].title}</small>}
      </button>

      {open && (
        <section className="ko-sim" aria-label="Simulator Maintenance PDAM">
          <div className="ko-sim-head">
            <div>
              <b>Simulasi Maintenance PDAM</b>
              <small>
                {workerOnline ? '🟢 Worker Tahap 2 Aktif' : '⚪ Mode Simulasi Lokal'} · Alur 10 langkah
              </small>
            </div>
            <div className="ko-sim-head-acts">
              <button type="button" className={state.enabled ? 'is-on' : ''} onClick={onToggleEnabled}>
                {state.enabled ? 'Sinkron 3D: ON' : 'Sinkron 3D: OFF'}
              </button>
              <button type="button" onClick={onReset} title="Reset simulasi">
                Reset
              </button>
            </div>
          </div>

          <div className="ko-sim-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'flow'} onClick={() => setTab('flow')}>
              Alur 1–10
            </button>
            <button type="button" role="tab" aria-selected={tab === 'intake'} onClick={() => setTab('intake')}>
              + Task WA/Amora
            </button>
            <button type="button" role="tab" aria-selected={tab === 'knowledge'} onClick={() => setTab('knowledge')}>
              Knowledge .md & MCP
            </button>
          </div>

          {tab === 'intake' && (
            <form className="ko-sim-form" onSubmit={submit}>
              <label>
                Sumber Task
                <select value={source} onChange={(e) => setSource(e.target.value as TicketSource)}>
                  <option value="whatsapp_amora">Chat WhatsApp → Task Amora</option>
                  <option value="amora">Task Langsung Aplikasi Amora</option>
                </select>
              </label>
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
                  Aplikasi Tujuan
                  <select value={appKey} onChange={(e) => setAppKey(e.target.value)}>
                    {APP_CATALOG.filter((a) => a.key === FOCUS_SCOPE.appKey).map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.nama}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="ko-sim-row2">
                <label>
                  Jenis Task
                  <select value={kind} onChange={(e) => setKind(e.target.value as TicketKind)}>
                    <option value="bug">Bug</option>
                    <option value="error">Error</option>
                    <option value="request">Request Fitur</option>
                  </select>
                </label>
                <label>
                  MCP DB & Knowledge
                  <input type="text" readOnly value={`${findApp(appKey).knowledgeFile} · ${findApp(appKey).mcpDb}`} />
                </label>
              </div>
              <label>
                Deskripsi Request / Bug / Error
                <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contoh: Error hitung stok opname..." />
              </label>
              <label className="ko-sim-check">
                <input type="checkbox" checked={requiresDbWrite} onChange={(e) => setRequiresDbWrite(e.target.checked)} />
                <span>Butuh penyesuaian Database (Dev hanya Read DB → disesuaikan manual oleh kita)</span>
              </label>
              <button type="submit" className="ko-sim-primary">
                Kirim ke Amora (PM Analisis)
              </button>
            </form>
          )}

          {tab === 'flow' && (
            <div className="ko-sim-body">
              {state.tickets.length > 0 && (
                <div className="ko-sim-tickets">
                  {state.tickets.slice(0, 4).map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      className={tk.id === active?.id ? 'active' : ''}
                      onClick={() => onSelectTicket(tk.id)}
                    >
                      <b>{tk.id}</b>
                      <span>{tk.pdam.replace('PDAM ', '')} · {findApp(tk.appKey).nama}</span>
                      <small>{tk.stage === 'done' ? 'Selesai' : STAGE_INFO[tk.stage].title}</small>
                    </button>
                  ))}
                </div>
              )}

              {active && (
                <>
                  <div className="ko-sim-card">
                    <div className="ko-sim-card-top">
                      <b>{active.id} · {active.pdam}</b>
                      <span className={`ko-sim-badge ${active.stage === 'qa_rework' ? 'warn' : active.stage === 'done' ? 'ok' : ''}`}>
                        {active.kind.toUpperCase()} {active.reworkCount > 0 ? `· ${active.reworkCount}x Revisi QA` : ''}
                      </span>
                    </div>
                    <p>{active.title}</p>
                    <small>
                      {activeApp.nama} · Sumber: {active.source === 'whatsapp_amora' ? 'WA → Amora' : 'Amora'}
                      {active.devBranch && (
                        <>
                          {' '}· Branch: <code>{active.devBranch}</code>
                        </>
                      )}
                    </small>
                  </div>

                  {active.requiresDbWrite && (
                    <div className={`ko-sim-gov ${active.dbAdjustedByUser ? 'ok' : 'warn'}`}>
                      <div>
                        <b>{active.dbAdjustedByUser ? '✓ DB Sudah Kita Sesuaikan' : '⚠ Perlu Penyesuaian DB oleh Kita'}</b>
                        <small>{active.dbAdjustmentNote ?? `Developer hanya Read DB (${activeApp.mcpDb}).`}</small>
                      </div>
                      {!active.dbAdjustedByUser && (
                        <button type="button" className="ko-sim-primary" onClick={onConfirmDb}>
                          ✓ Tandai DB Sudah Disesuaikan
                        </button>
                      )}
                    </div>
                  )}

                  {active.devBranch && active.stage === 'done' && (
                    <div className="ko-sim-gov ok">
                      <div>
                        <b>Branch Baru: <code>{active.devBranch}</code></b>
                        <small>
                          Status Git:{' '}
                          {active.mergeStatus === 'merged_prod'
                            ? 'Sudah kita merge ke production'
                            : active.mergeStatus === 'merged_dev'
                              ? 'Sudah kita merge ke development'
                              : 'Menunggu kita merge ke development / production'}
                        </small>
                      </div>
                      <div className="ko-sim-merge-btns">
                        <button
                          type="button"
                          className={active.mergeStatus === 'merged_dev' || active.mergeStatus === 'merged_prod' ? 'is-on' : ''}
                          disabled={active.mergeStatus === 'merged_dev' || active.mergeStatus === 'merged_prod'}
                          onClick={() => onMergeBranch('development')}
                        >
                          Merge → dev
                        </button>
                        <button
                          type="button"
                          className={active.mergeStatus === 'merged_prod' ? 'is-on ko-sim-primary' : 'ko-sim-primary'}
                          disabled={active.mergeStatus === 'merged_prod'}
                          onClick={() => onMergeBranch('production')}
                        >
                          Merge → prod
                        </button>
                      </div>
                    </div>
                  )}

                  <ol className="ko-sim-steps">
                    {PIPELINE.map((st, idx) => {
                      const isCur = active.stage === st.stage;
                      const skipClarify = st.stage === 'pm_clarify' && active.pmClarifyCount === 0 && !isCur;
                      const skipRework = st.stage === 'qa_rework' && active.reworkCount === 0 && !isCur;
                      const isDone = active.stage === 'done' || (activeIdx > idx && !skipClarify && !skipRework);
                      const skippedLoop = skipClarify || skipRework;
                      return (
                        <li key={st.stage} className={`${isCur ? 'cur' : isDone ? 'done' : ''} ${skippedLoop ? 'muted' : ''}`}>
                          <span>{isCur ? '▶' : isDone ? '✓' : '○'}</span>
                          <div>{st.label}</div>
                        </li>
                      );
                    })}
                    <li className="anm">
                      <span>🔍</span>
                      <div>10. Anomali audit harian 09:00 → laporan ke PM ({state.anomalies[0]?.count ?? 0} temuan)</div>
                    </li>
                  </ol>

                  <div className="ko-sim-ctrls">
                    <button
                      type="button"
                      className="ko-sim-primary"
                      disabled={active.stage === 'done' || ((active.stage === 'dev_work' || active.stage === 'qa_rework') && active.requiresDbWrite && !active.dbAdjustedByUser)}
                      onClick={() => onAdvance()}
                    >
                      {active.stage === 'done'
                        ? 'Task Sudah Selesai'
                        : active.stage === 'intake_pm'
                          ? '✓ PM Paham → Mapping'
                          : active.stage === 'pm_clarify'
                            ? '↻ Kirim Ulang Klarifikasi'
                            : 'Lanjut Langkah →'}
                    </button>
                    <button type="button" className={autoPlay ? 'is-on' : ''} disabled={active.stage === 'done'} onClick={onToggleAuto}>
                      {autoPlay ? '⏸ Jeda' : '▶ Jalankan Otomatis'}
                    </button>
                    {active.stage === 'intake_pm' ? (
                      <button type="button" className="warn" onClick={() => onAdvance({ rejectPm: true })}>
                        ↩ Belum Paham / Kembalikan
                      </button>
                    ) : active.stage === 'qa_test' ? (
                      <button type="button" className="warn" onClick={() => onAdvance({ failQa: true })}>
                        ↩ Bug! Kembalikan ke Dev
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={active.forceQaFail ? 'warn' : ''}
                        disabled={active.stage === 'done' || active.stage === 'tech_doc' || active.stage === 'pm_approve' || active.stage === 'pm_clarify'}
                        onClick={onToggleNextBug}
                      >
                        {active.forceQaFail ? '✓ Mode Bug QA Aktif' : 'Simulasikan Bug di QA'}
                      </button>
                    )}
                    <button type="button" className="anm" onClick={onTriggerAnomali}>
                      🔍 Lapor Anomali 09:00
                    </button>
                  </div>

                  {active.reportSummary && (
                    <div className="ko-sim-report">
                      <b>Output Laporan Technical Writer → PM</b>
                      <p>{active.reportSummary}</p>
                    </div>
                  )}
                </>
              )}

              {!active && (
                <div className="ko-sim-card">
                  <div className="ko-sim-card-top">
                    <b>Belum Ada Task Aktif</b>
                    <span className="ko-sim-badge">Siap Eksekusi</span>
                  </div>
                  <p>Tambahkan task nyata lewat tab &ldquo;+ Task WA/Amora&rdquo; atau jalankan audit harian SP Anomali pukul 09:00.</p>
                  <div className="ko-sim-ctrls">
                    <button type="button" className="anm" onClick={onTriggerAnomali}>
                      🔍 Lapor Anomali 09:00 (SP)
                    </button>
                  </div>
                </div>
              )}

              <div className="ko-sim-logs">
                <b>Log Aktivitas Agen</b>
                <ul>
                  {state.logs.length > 0 ? (
                    state.logs.slice(0, 6).map((l) => (
                      <li key={l.id} className={l.kind}>
                        <small>[{l.time} · Step {l.stepNo}]</small> {l.message}
                      </li>
                    ))
                  ) : (
                    <li className="info">
                      <small>[Siaga]</small> Belum ada aktivitas. Tambahkan task atau jalankan audit SP Anomali.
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
                  <b>Integrasi Tahap 2 (Backend, Amora & MCP)</b>
                  <span className={`ko-sim-badge ${workerOnline ? 'ok' : ''}`}>{workerOnline ? 'Worker Online' : 'Worker Offline'}</span>
                </div>
                <div className="ko-sim-int-list">
                  <span>Amora API: <b>{integrations?.amora.configured ? 'Terhubung' : 'Belum diisi (.env)'}</b></span>
                  <span>
                    MCP Server (HTTP):{' '}
                    <b>{integrations?.mcp.http.configured ? `Aktif (${integrations.mcp.http.database})` : 'Belum diisi (.env)'}</b>
                  </span>
                </div>
                {onSyncAmora && (
                  <button type="button" className="ko-sim-primary" onClick={onSyncAmora}>
                    ↻ Sync Task Amora Sekarang
                  </button>
                )}
                {syncNotice && <small>{syncNotice}</small>}
              </div>
              <div className="ko-sim-card">
                <div className="ko-sim-card-top">
                  <b>Knowledge Wajib Semua Role</b>
                  <span className="ko-sim-badge ok">Git + MCP HTTP</span>
                </div>
                <small>PM, Developer (Read-Only DB), Tester, Technical Writer, dan Anomali wajib memahami seluruh repo Git aplikasi & MCP database:</small>
                <ul className="ko-sim-all-git">
                  {APP_CATALOG.map((ap) => (
                    <li key={ap.key}>
                      <b>{ap.nama}</b> · <code>{ap.gitRepo}</code> · MCP <code>{ap.mcpDb}</code>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="ko-sim-card">
                <div className="ko-sim-card-top">
                  <b>{activeApp.nama}</b>
                  <span className="ko-sim-badge">{activeApp.mcpDb}</span>
                </div>
                <p>{activeApp.ringkasanKnowledge}</p>
                <small>
                  File: <code>{activeApp.knowledgeFile}</code> · Git: <code>{activeApp.gitRepo}</code>
                </small>
              </div>
              {(() => {
                const liveDoc = knowledgeDocs.find((d) => d.appKey === activeApp.key);
                return liveDoc ? (
                  <pre className="ko-sim-md">{liveDoc.content}</pre>
                ) : null;
              })()}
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
                  <b>Tabel MCP DB (Read-Only)</b>
                  <ul>
                    {activeApp.tabelKunci.map((tb) => (
                      <li key={tb}><code>{tb}</code></li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="ko-sim-card">
                <div className="ko-sim-card-top">
                  <b>Temuan Anomali 09:00 Terbaru</b>
                  <span className="ko-sim-badge warn">{state.anomalies[0]?.count ?? 0} kasus</span>
                </div>
                <p>{state.anomalies[0]?.summary ?? 'Belum ada temuan.'}</p>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
