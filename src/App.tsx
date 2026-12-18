import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { GAYA, KAMERA_SUTRADARA, KAMERA_ZOOM, KANTOR, TAMPIL_PEMILIH_GAYA } from './config';
import { DAFTAR_GAYA, KUNCI_SIMPAN, cariGaya, gayaAwal, type GayaId } from './gaya/daftar';
import { IDLE_LABEL, idleAt, isNight, isoDay, lapseAt, missionBoard, officeDesks, params as readParams, type DeskState, type IdleSpot } from './office';
import SimPanel, { type IntegrationStatus, type KnowledgeDoc } from './SimPanel';
import {
  APP_CATALOG,
  STAGE_INFO,
  advanceSimulation,
  applyWorkflowToDesks,
  confirmDbAdjusted,
  createInitialSimState,
  createTicket,
  findApp,
  getAnomalyRoomTarget,
  markNextQaFail,
  mergeTicketBranch,
  simulationBoard,
  type AnomalyRoomTarget,
} from './workflow';

const OfficeScene = lazy(() => import('./OfficeScene'));

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function App() {
  const p = useMemo(() => readParams(new URLSearchParams(location.search)), []);
  const [now, setNow] = useState(() => new Date());
  const [t, setT] = useState(0);
  const [open, setOpen] = useState<DeskState | null>(null);
  const drive = useRef<((t: number) => void) | null>(null);
  const anchors = useRef(new Map<string, HTMLElement>());
  const boardAnchor = useRef<HTMLElement | null>(null);
  const [gaya, setGaya] = useState<GayaId>(() => {
    let simpanan: string | null = null;
    try {
      simpanan = localStorage.getItem(KUNCI_SIMPAN);
    } catch {
      /* penyimpanan diblokir: pakai config */
    }
    return gayaAwal(new URLSearchParams(location.search).get('gaya'), simpanan, GAYA);
  });
  const [pilihBuka, setPilihBuka] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [anomaliOpen, setAnomaliOpen] = useState(true);
  const [autoPlay, setAutoPlay] = useState(false);
  const [sim, setSim] = useState(createInitialSimState);
  const [workerOnline, setWorkerOnline] = useState(false);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [auditBusy, setAuditBusy] = useState(false);
  const [roomFocus, setRoomFocus] = useState<AnomalyRoomTarget | null>(null);

  const callWorker = async (path: string, body?: unknown) => {
    const res = await fetch(path, body === undefined ? undefined : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  const handleAuditAnomali = () => {
    if (auditBusy) return;
    setAuditBusy(true);
    setSyncNotice('Menjalankan sp_simentor_anomali via HTTP MCP...');
    callWorker('/api/anomalies/audit', {})
      .then((d) => {
        setWorkerOnline(true);
        if (d?.state) setSim(d.state);
        if (d?.mode === 'mcp_live') {
          const total = d?.mcp?.totalCount ?? 0;
          setSyncNotice(`Audit SP Live (${d.mcp?.liveSources?.join(', ')}) selesai: ${total} temuan.`);
        } else {
          setSyncNotice(`Audit HTTP MCP gagal: ${d?.mcp?.reason ?? 'Koneksi MCP gagal'}`);
        }
      })
      .catch(() => {
        setWorkerOnline(false);
        setSyncNotice('Backend API / MCP belum merespons. Pastikan server aktif ("npm run dev" atau "npm start").');
      })
      .finally(() => setAuditBusy(false));
  };

  useEffect(() => {
    if (p.lapse || p.rec) return;
    let alive = true;
    const syncOnce = async () => {
      try {
        const data = await callWorker('/api/state');
        if (!alive) return;
        setWorkerOnline(true);
        if (data?.state) setSim(data.state);
        if (data?.integrations) setIntegrations(data.integrations);
      } catch {
        if (alive) setWorkerOnline(false);
      }
    };
    syncOnce();
    fetch('/api/knowledge')
      .then((r) => (r.ok ? r.json() : null))
      .then((k) => {
        if (alive && k?.docs) setKnowledgeDocs(k.docs);
      })
      .catch(() => undefined);
    const id = window.setInterval(syncOnce, 2000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [p.lapse, p.rec]);

  useEffect(() => {
    if (!autoPlay || !sim.enabled) return;
    const id = window.setInterval(() => {
      const cur = sim.tickets.find((x) => x.id === sim.activeTicketId);
      if (!cur || cur.stage === 'done') {
        setAutoPlay(false);
        return;
      }
      if (workerOnline) {
        callWorker('/api/advance', {})
          .then((d) => d?.state && setSim(d.state))
          .catch(() => setWorkerOnline(false));
      } else {
        setSim((prev) => advanceSimulation(prev, { time: hm(new Date()) }));
      }
    }, 4300);
    return () => window.clearInterval(id);
  }, [autoPlay, sim.enabled, sim.activeTicketId, sim.tickets, workerOnline]);
  const gantiGaya = (id: GayaId) => {
    setGaya(id);
    setPilihBuka(false);
    try {
      localStorage.setItem(KUNCI_SIMPAN, id);
    } catch {
      /* abaikan */
    }
    const q = new URLSearchParams(location.search);
    q.set('gaya', id);
    history.replaceState(null, '', `${location.pathname}?${q}`);
  };
  const g = cariGaya(gaya);

  // Scene time (agents walking, bubbles) and, with ?timelapse=1, the office clock. ?rekam=1: window.__koFrame(t).
  useEffect(() => {
    if (p.rec) {
      const w = window as unknown as { __koFrame?: (t: number) => boolean };
      w.__koFrame = (x: number) => {
        flushSync(() => setT(x));
        drive.current?.(x);
        return !!drive.current;
      };
      return () => void delete w.__koFrame;
    }
    const start = performance.now();
    const id = window.setInterval(() => {
      setT((performance.now() - start) / 1000);
      setNow(new Date());
    }, 100);
    return () => window.clearInterval(id);
  }, [p.rec]);

  const lapse = p.lapse ? lapseAt(t) : null;
  const time = lapse?.time ?? p.time ?? hm(now);
  const quiet = (!sim.enabled || !sim.started) && !p.lapse && !p.rec;
  const desks = applyWorkflowToDesks(officeDesks(isoDay(now), time, p.alwaysWork), sim, p.lapse || p.rec);
  const simBoard = !p.lapse && !p.rec ? simulationBoard(sim) : null;
  const board = simBoard ?? missionBoard(desks);
  const night = isNight(time);
  const withBubble = desks.filter((d) => d.bubble);
  const spotKey = withBubble.length ? withBubble[Math.floor(t / 2.5) % withBubble.length]!.desk.key : null;
  const working = desks.filter((d) => ['kerja', 'laporan', 'belajar', 'meeting'].includes(d.doing.activity)).length;
  const idle = desks.filter((d) => d.doing.activity === 'siaga').length;
  const latar = g.latar && (night ? g.latar.malam : g.latar.siang);

  return (
    <div className="ko" data-night={night || !!g.malam || undefined} data-gaya={gaya} style={latar ? { background: latar } : undefined}>
      <div className="ko-stage">
        <Suspense fallback={<div className="ko-loading">Menyiapkan kantor…</div>}>
          <OfficeScene
            desks={desks}
            night={night}
            boardCount={Math.min(board.items.length, 8)}
            anchors={anchors}
            boardAnchor={boardAnchor}
            cinematic
            director={KAMERA_SUTRADARA}
            idleZoom={KAMERA_ZOOM}
            manual={p.rec}
            drive={drive}
            gaya={gaya}
            handoff={sim.enabled && sim.started ? sim.handoff : null}
            cameraFocus={roomFocus ? { x: roomFocus.x, z: roomFocus.z, zoom: roomFocus.zoom } : null}
          />
        </Suspense>
        {g.tiltShift && <div className="ko-tilt" aria-hidden="true" />}
        <div className="ko-layer">
          {desks.map((d) => (
            <Tag
              key={d.desk.key}
              d={d}
              quiet={quiet || (!p.lapse && !p.rec && sim.enabled && sim.started && d.doing.label === 'siap bertugas')}
              spot={spotKey === d.desk.key}
              idle={d.doing.activity === 'siaga' ? idleAt(d.desk.key, t).spot : null}
              refFn={(el) => (el ? anchors.current.set(d.desk.key, el) : anchors.current.delete(d.desk.key))}
              onOpen={() => setOpen(d)}
            />
          ))}
          <span className="ko-board-pin" ref={(el) => void (boardAnchor.current = el)}>
            Mission Board
          </span>
        </div>
      </div>

      <header className="ko-hud">
        <div className="ko-brand">
          <span className="ko-brand-mark">
            <img className="ko-brand-logo" src="/logo-aurora.png" alt="Logo Aurora" />
            <span className="ko-live" />
          </span>
          <div>
            <b>{KANTOR.nama}</b>
            <small>
              {KANTOR.subjudul} · {working} bekerja · {idle} santai · {board.items.length} misi
            </small>
          </div>
        </div>
        <div className="ko-clock">
          <b>{time.replace(':', '.')}</b>
          <small>
            {HARI[now.getDay()]}, {now.getDate()} {BULAN[now.getMonth()]} {now.getFullYear()}
          </small>
        </div>
      </header>

      {lapse && (!p.rec || lapse.inAct < 3) && (
        <p key={lapse.act} className="ko-act" style={p.rec ? { animation: 'none', opacity: Math.max(0, Math.min(1, lapse.inAct * 3, (3 - lapse.inAct) * 2)) } : undefined}>
          {lapse.title}
        </p>
      )}

      {!p.lapse && !p.rec && roomFocus && (
        <div className="ko-focus-pill">
          <span>
            📍 Fokus Ruangan: <b>{roomFocus.roomLabel}</b>
          </span>
          <button type="button" onClick={() => setRoomFocus(null)}>
            ↺ Lihat Seluruh Kantor
          </button>
        </div>
      )}

      {!p.lapse && !p.rec && (
        <aside className="ko-anomali" aria-label="Temuan Anomali PDAM">
          <div className="ko-anomali-head">
            <div className="ko-anomali-title">
              <span className="ko-anomali-dot" />
              <h2>Temuan Anomali</h2>
              <span className="ko-anomali-total">{sim.anomalies.reduce((n, a) => n + a.count, 0)} kasus</span>
            </div>
            <button
              type="button"
              className="ko-anomali-toggle"
              aria-expanded={anomaliOpen}
              onClick={() => setAnomaliOpen((v) => !v)}
            >
              {anomaliOpen ? 'Tutup' : 'Lihat'}
            </button>
          </div>
          {anomaliOpen && (
            <div className="ko-anomali-body">
              {sim.anomalies.length > 0 ? (
                sim.anomalies.map((an) => {
                  const route = getAnomalyRoomTarget(an.pdam, an.appKey);
                  const isFocused = !!(route && roomFocus && roomFocus.pdam === route.pdam && roomFocus.appKey === route.appKey);
                  return (
                    <div
                      key={an.id}
                      className={`ko-anomali-batch${route ? ' clickable' : ''}${isFocused ? ' active' : ''}`}
                      role={route ? 'button' : undefined}
                      tabIndex={route ? 0 : undefined}
                      onClick={route ? () => setRoomFocus((prev) => (prev?.pdam === route.pdam && prev?.appKey === route.appKey ? null : route)) : undefined}
                      onKeyDown={
                        route
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setRoomFocus((prev) => (prev?.pdam === route.pdam && prev?.appKey === route.appKey ? null : route));
                              }
                            }
                          : undefined
                      }
                    >
                      <div className="ko-anomali-batch-head">
                        <b>
                          {an.id} · {an.pdam}
                        </b>
                        <span>
                          {findApp(an.appKey).nama} · {an.reportedAt} → PM ({an.count})
                        </span>
                        {route ? (
                          <small className="ko-anomali-route">
                            {isFocused ? `✓ Sedang fokus di ${route.roomLabel} (klik untuk kembali)` : `📍 Klik menuju ${route.roomLabel}`}
                          </small>
                        ) : (
                          <small className="ko-anomali-route muted">
                            Rute ruangan baru aktif untuk PDAM Tirta Sukapura · Aplikasi Inventori
                          </small>
                        )}
                      </div>
                      <ul>
                        {an.details.map((d, i) => (
                          <li key={i} data-lvl={d.tingkat}>
                            <div className="ko-anomali-row">
                              <strong>{d.judul}</strong>
                              <span className="ko-anomali-cnt">{d.jumlah} kasus</span>
                            </div>
                            <p>{d.rincian}</p>
                            <small>Tabel: {d.tabel}</small>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })
              ) : (
                <div className="ko-anomali-empty">
                  <p>
                    Belum ada laporan audit. Jadwal harian berjalan pukul 09:00 via <code>sp_simentor_anomali</code> &amp;{' '}
                    <code>sp_simentor_anomali_detail</code>.
                  </p>
                  {syncNotice && <p className="ko-anomali-note">{syncNotice}</p>}
                  <button type="button" className="ko-anomali-audit" disabled={auditBusy} onClick={handleAuditAnomali}>
                    {auditBusy ? '⏳ Menjalankan sp_simentor_anomali...' : '🔍 Audit SP Anomali 09:00'}
                  </button>
                </div>
              )}
            </div>
          )}
        </aside>
      )}

      <aside className="ko-mini">
        <div className="ko-mini-head">
          <h2>Mission Board</h2>
          {simBoard && <span className="ko-mini-badge">{simBoard.tickets.length} tiket</span>}
        </div>
        {simBoard ? (
          simBoard.tickets.length > 0 ? (
            <div className="ko-mini-tasks">
              {simBoard.tickets.map((tk) => (
                <button
                  key={tk.id}
                  type="button"
                  className={`ko-task-card${tk.isActive ? ' active' : ''}`}
                  onClick={() => setSim((s) => ({ ...s, activeTicketId: tk.id }))}
                >
                  <div className="ko-task-top">
                    <span className="ko-task-ids">
                      <b>{tk.id}</b>
                      <em className={`ko-task-kind ${tk.kind}`}>{tk.kind.toUpperCase()}</em>
                      <small>{tk.sourceLabel}</small>
                    </span>
                    <span className="ko-task-owner" style={{ '--owner': tk.ownerColor } as React.CSSProperties}>
                      <i />
                      {tk.ownerName}
                    </span>
                  </div>
                  <p className="ko-task-title">{tk.title}</p>
                  <div className="ko-task-meta">
                    <span>
                      {tk.pdam} · {tk.appName}
                      {tk.devBranch ? ` · ⎇ ${tk.devBranch}` : ''}
                      {tk.requiresDbWrite && !tk.dbAdjustedByUser ? ' · DB Manual Kita' : ''}
                    </span>
                    <span className="ko-task-stage">
                      {tk.reworkCount > 0 ? `Revisi ${tk.reworkCount}x · ` : ''}
                      {tk.statusText}
                    </span>
                  </div>
                  <div className="ko-task-prog" aria-hidden="true">
                    <span style={{ width: `${Math.round((tk.step / 9) * 100)}%`, background: tk.ownerColor }} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <ul>
              <li>Belum ada tiket task. Tambahkan lewat Simulasi Maintenance.</li>
            </ul>
          )
        ) : board.items.length > 0 ? (
          <ul>
            {board.items.slice(0, 3).map((it, i) => (
              <li key={i}>
                <b style={{ color: it.color }}>{it.name}</b> {it.text}
              </li>
            ))}
          </ul>
        ) : (
          <ul>
            <li>Semua agen sedang santai. Buka Simulasi Maintenance untuk menjalankan task.</li>
          </ul>
        )}
        {board.metrics.length > 0 && (
          <dl>
            {board.metrics.slice(0, 4).map((m, i) => (
              <div key={i}>
                <dd>{m.nilai}</dd>
                <dt>{m.label}</dt>
              </div>
            ))}
          </dl>
        )}
      </aside>

      {!p.rec && (
        <SimPanel
          open={simOpen}
          onToggleOpen={() => setSimOpen((o) => !o)}
          state={sim}
          autoPlay={autoPlay}
          workerOnline={workerOnline}
          integrations={integrations}
          knowledgeDocs={knowledgeDocs}
          syncNotice={syncNotice}
          onSyncAmora={() => {
            if (!workerOnline) {
              setSyncNotice('Jalankan "npm run worker" atau "npm start" untuk koneksi Amora & MCP DB.');
              return;
            }
            callWorker('/api/amora/sync', {})
              .then((d) => {
                if (d?.state) setSim(d.state);
                setSyncNotice(d?.ok ? `Sync Amora selesai (${d.imported ?? 0} task baru).` : d?.reason ?? 'Sync Amora selesai.');
              })
              .catch((e) => setSyncNotice(`Sync Amora gagal: ${e instanceof Error ? e.message : 'Error'}`));
          }}
          onToggleAuto={() => {
            if (workerOnline && (!sim.enabled || !sim.started)) {
              callWorker('/api/advance', {})
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim((s) => {
                const cur = s.tickets.find((x) => x.id === s.activeTicketId);
                if (s.enabled && s.started) return s;
                const next = { ...s, enabled: true, started: true };
                return cur && !s.started ? advanceSimulation(next, { time: hm(now) }) : next;
              });
            }
            setAutoPlay((a) => !a);
          }}
          onToggleEnabled={() => {
            setAutoPlay(false);
            if (workerOnline) {
              callWorker('/api/toggle-enabled', { enabled: !sim.enabled })
                .then((d) => d?.state && setSim(d.state))
                .catch(() => setWorkerOnline(false));
            } else {
              setSim((s) => ({ ...s, enabled: !s.enabled, started: s.enabled ? false : s.started }));
            }
          }}
          onSelectTicket={(id) => {
            if (workerOnline) {
              callWorker('/api/tickets/select', { id })
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim((s) => ({ ...s, enabled: true, activeTicketId: id }));
            }
          }}
          onCreateTicket={(inp) => {
            setAutoPlay(false);
            if (workerOnline) {
              callWorker('/api/tickets', inp)
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim((s) => createTicket(s, { ...inp, time: hm(now) }));
            }
          }}
          onAdvance={(opts) => {
            const payload = opts ?? {};
            if (workerOnline) {
              callWorker('/api/advance', payload)
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim((s) => advanceSimulation({ ...s, enabled: true }, { ...payload, time: hm(now) }));
            }
          }}
          onConfirmDb={() => {
            if (workerOnline) {
              callWorker('/api/tickets/db-adjusted', {})
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim((s) => confirmDbAdjusted(s, undefined, hm(now)));
            }
          }}
          onMergeBranch={(branch) => {
            if (workerOnline) {
              callWorker('/api/tickets/merge', { branch })
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim((s) => mergeTicketBranch(s, branch, hm(now)));
            }
          }}
          onToggleNextBug={() => {
            if (workerOnline) {
              callWorker('/api/toggle-bug', {})
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim((s) => {
                const cur = s.tickets.find((x) => x.id === s.activeTicketId);
                return markNextQaFail({ ...s, enabled: true }, !(cur?.forceQaFail));
              });
            }
          }}
          onTriggerAnomali={handleAuditAnomali}
          onReset={() => {
            setAutoPlay(false);
            if (workerOnline) {
              callWorker('/api/reset', {})
                .then((d) => d?.state && setSim(d.state))
                .catch(() => undefined);
            } else {
              setSim({ ...createInitialSimState(), enabled: sim.enabled, started: false });
            }
          }}
        />
      )}

      {TAMPIL_PEMILIH_GAYA && !p.rec && (
        <nav className="ko-gaya" aria-label="Gaya 3D">
          {pilihBuka && (
            <ul>
              {DAFTAR_GAYA.map((x) => (
                <li key={x.id}>
                  <button type="button" aria-pressed={x.id === gaya} title={x.ket} onClick={() => gantiGaya(x.id as GayaId)}>
                    {x.nama}
                    {x.jenis === 'paduan' && <small>dunia</small>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="ko-gaya-btn" aria-expanded={pilihBuka} onClick={() => setPilihBuka((b) => !b)}>
            Gaya: {g.nama}
          </button>
        </nav>
      )}

      {open && (() => {
        const liveOpen = desks.find((d) => d.desk.key === open.desk.key) ?? open;
        const activeTicket = !p.lapse && !p.rec && sim.enabled && sim.started
          ? (sim.tickets.find((t) => t.id === sim.activeTicketId) ?? sim.tickets[0] ?? null)
          : null;
        const showTaskDetail =
          activeTicket &&
          (STAGE_INFO[activeTicket.stage].owner === liveOpen.desk.key || (liveOpen.desk.key === 'pm' && activeTicket.stage === 'done'));
        return (
          <div className="ko-sheet" role="dialog" aria-label={liveOpen.agen.nama} onClick={() => setOpen(null)}>
            <div className="ko-sheet-in" onClick={(e) => e.stopPropagation()}>
              <h3>
                {liveOpen.agen.nama} <small>{liveOpen.agen.tugas}</small>
              </h3>
              <p className="ko-sheet-status">
                Status saat ini: <b>{liveOpen.doing.label}</b>
              </p>
              {liveOpen.bubble && <p className="ko-sheet-sum">{liveOpen.bubble}</p>}
              {showTaskDetail && (
                <div className="ko-sheet-task">
                  <small>
                    Task {activeTicket.id} · {activeTicket.kind.toUpperCase()} · {activeTicket.pdam} ({findApp(activeTicket.appKey).nama})
                  </small>
                  <b>{activeTicket.title}</b>
                  <span>
                    Tahap: {STAGE_INFO[activeTicket.stage].title}
                    {activeTicket.devBranch ? ` · Branch: ${activeTicket.devBranch}` : ''}
                  </span>
                </div>
              )}
              {!p.lapse && !p.rec && (
                <div className="ko-sheet-kb">
                  <small>Knowledge Wajib Semua Role (Git + MCP DB):</small>
                  <span>
                    {APP_CATALOG.map((a) => `${a.nama} (${a.mcpDb})`).join(' · ')}
                  </span>
                </div>
              )}
              {liveOpen.urgent.length > 0 && <p className="ko-sheet-urgent">⚠ {liveOpen.urgent.join(' · ')}</p>}
              {liveOpen.waiting.length > 0 && (
                <div className="ko-sheet-wait">
                  <small>Menunggu tindak lanjut:</small>
                  <ul>
                    {liveOpen.waiting.map((w, i) => (
                      <li key={i}>⏳ {w}</li>
                    ))}
                  </ul>
                </div>
              )}
              <button type="button" onClick={() => setOpen(null)}>
                Tutup
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function Tag({
  d,
  quiet,
  spot,
  idle,
  refFn,
  onOpen,
}: {
  d: DeskState;
  quiet: boolean;
  spot: boolean;
  idle: IdleSpot | null;
  refFn: (el: HTMLElement | null) => void;
  onOpen: () => void;
}) {
  const label = idle ? IDLE_LABEL[idle] : d.doing.label;
  const a = d.doing.activity;
  const think =
    a === 'kerja'
      ? '</>'
      : a === 'laporan'
        ? '•••'
        : a === 'belajar'
          ? '📖'
          : a === 'meeting'
            ? '👥'
            : idle === 'kopi'
              ? '☕'
              : idle === 'papan'
                ? '📌'
                : idle === 'sofa'
                  ? '💬'
                  : idle === 'ibadah'
                    ? '🕌'
                    : null;
  return (
    <div className="ko-tag" ref={refFn} data-act={a} style={{ ['--agent' as string]: d.desk.color }}>
      <div className="ko-tag-in">
        {!quiet && d.bubble && spot && a !== 'pulang' && <p className="ko-bubble">{d.bubble}</p>}
        {!quiet && think && !(d.bubble && spot) && <span className="ko-think">{think}</span>}
        <div className="ko-tag-row">
          <button type="button" className="ko-name" onClick={onOpen}>
            <span className="ko-dot" />
            {d.agen.nama}
            {!quiet && <span className="ko-name-act">{label}</span>}
          </button>
          {!quiet && d.waiting.length > 0 && (
            <button type="button" className="ko-bang" onClick={onOpen} aria-label={`${d.waiting.length} butir menunggu keputusan`}>
              !
            </button>
          )}
          {!quiet && d.urgent.length > 0 && <span className="ko-urgent">⚠</span>}
        </div>
      </div>
    </div>
  );
}
