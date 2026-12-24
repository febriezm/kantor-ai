import { useEffect, useMemo, useRef, useState } from 'react';
import CreateTaskModal, { type CreateTaskPayload } from './CreateTaskModal';
import DiffModal from './DiffModal';
import type { AmoraFloorStatus, ExecutionStatus, FloorAccessState } from './SimPanel';
import {
  KANBAN_COLUMNS,
  OWNER_LABEL,
  STAGE_INFO,
  findApp,
  formatIndoDateInput,
  formatJakartaCommentDateTime,
  roleKeyForApp,
  ticketKanbanColumn,
  type KanbanColumnId,
  type MaintenanceTicket,
  type TicketAttachment,
  type TicketKind,
  type WorkflowSimState,
  type WorkflowStage,
} from './workflow';

interface Props {
  open: boolean;
  onClose: () => void;
  tickets: MaintenanceTicket[];
  activeTicketId: string | null;
  activeFloor: 1 | 2 | 'all';
  onFloorChange: (floor: 1 | 2 | 'all') => void;
  execution?: ExecutionStatus | null;
  workerOnline?: boolean;
  aiLocked?: boolean;
  floorAccess?: FloorAccessState | null;
  onUnlockFloor?: (floor: number, key: string, operator?: string) => Promise<{ ok: boolean; error?: string }>;
  onLockFloor?: (floor: number | 'all') => Promise<void> | void;
  pendingExecTicketId?: string | null;
  createModalReq?: number | null;
  onSelectTicket: (ticketId: string) => void;
  onOpenTicketFlow: (ticketId: string) => void;
  onSyncState?: (nextState: WorkflowSimState) => void;
  onCreateTicket: (input: CreateTaskPayload) => void;
  onUploadAttachments?: (
    files: { name: string; dataBase64: string; mimeType?: string; size?: number }[],
    targetAppKey?: string,
  ) => Promise<TicketAttachment[]>;
  onMoveStage: (ticketId: string, targetStage: WorkflowStage) => void;
  onExecuteTicket: (ticketId: string) => void;
  onStopExecution: () => void;
  onDeleteTicket?: (ticketId: string) => void;
  amoraWriteBack?: boolean;
  amoraFloors?: Record<string, AmoraFloorStatus>;
  onPostAmoraComment?: (
    ticketId: string,
    comment: string,
    files?: { name: string; dataBase64: string; mimeType?: string; size?: number }[],
  ) => Promise<{ ok: boolean; error?: string }>;
}

interface PendingCommentFile {
  name: string;
  dataBase64: string;
  mimeType?: string;
  size?: number;
}

function commentAuthorInitials(name: string): string {
  const clean = String(name || '').replace(/\(.*?\)/g, '').trim();
  const numMatch = clean.match(/^User\s*#?(\d+)/i);
  if (numMatch) return numMatch[1].slice(0, 2);
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase() || 'AI';
}

function formatAttBytes(size?: number): string {
  if (!size || !Number.isFinite(size)) return '';
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

function readFileAsBase64(file: File): Promise<PendingCommentFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const idx = raw.indexOf(',');
      resolve({
        name: file.name,
        dataBase64: idx >= 0 ? raw.slice(idx + 1) : raw,
        mimeType: file.type || undefined,
        size: file.size,
      });
    };
    reader.onerror = () => reject(reader.error || new Error(`Gagal membaca ${file.name}`));
    reader.readAsDataURL(file);
  });
}

type KindFilter = 'all' | TicketKind;
type SortMode = 'default' | 'priority';

const KIND_PRIORITY: Record<TicketKind, number> = {
  error: 0,
  bug: 1,
  request: 2,
};

const KIND_LABEL: Record<TicketKind, string> = {
  request: 'REQUEST',
  bug: 'BUG',
  error: 'URGENT',
};

export default function KanbanModal({
  open,
  onClose,
  tickets,
  activeTicketId,
  activeFloor,
  onFloorChange,
  execution = null,
  workerOnline = false,
  aiLocked = false,
  floorAccess = null,
  onUnlockFloor,
  onLockFloor,
  pendingExecTicketId = null,
  createModalReq = null,
  onSelectTicket,
  onOpenTicketFlow,
  onSyncState,
  onCreateTicket,
  onUploadAttachments,
  onMoveStage,
  onExecuteTicket,
  onStopExecution,
  onDeleteTicket,
  amoraWriteBack = false,
  amoraFloors,
  onPostAmoraComment,
}: Props) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [diffTicketId, setDiffTicketId] = useState<string | null>(null);
  const [commentTicketId, setCommentTicketId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentFiles, setCommentFiles] = useState<PendingCommentFile[]>([]);
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentErr, setCommentErr] = useState<string | null>(null);
  const commentThreadRef = useRef<HTMLDivElement | null>(null);
  const commentFileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragTicketId, setDragTicketId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanColumnId | null>(null);
  const [openColMenu, setOpenColMenu] = useState<KanbanColumnId | null>(null);
  const [openCardMenu, setOpenCardMenu] = useState<string | null>(null);
  const [kbFloorPick, setKbFloorPick] = useState<1 | 2>(1);
  const [kbFloorKey, setKbFloorKey] = useState('');
  const [kbFloorOp, setKbFloorOp] = useState('');
  const [kbUnlockBusy, setKbUnlockBusy] = useState(false);
  const [kbUnlockErr, setKbUnlockErr] = useState<string | null>(null);
  const [colSort, setColSort] = useState<Record<KanbanColumnId, SortMode>>({
    todo: 'default',
    in_progress: 'default',
    review_qa: 'default',
    done: 'default',
  });
  const lastCreateReqRef = useRef<number | null>(createModalReq);

  useEffect(() => {
    if (createModalReq && open && lastCreateReqRef.current !== createModalReq) {
      lastCreateReqRef.current = createModalReq;
      setCreateOpen(true);
    }
  }, [createModalReq, open]);

  useEffect(() => {
    setCommentDraft('');
    setCommentFiles([]);
    setCommentErr(null);
  }, [commentTicketId]);

  const activeCommentCount = commentTicketId
    ? (tickets.find((t) => t.id === commentTicketId)?.amoraComments?.length ?? 0)
    : 0;

  useEffect(() => {
    if (!commentTicketId || !commentThreadRef.current) return;
    commentThreadRef.current.scrollTop = commentThreadRef.current.scrollHeight;
  }, [commentTicketId, activeCommentCount]);

  useEffect(() => {
    if (!open) {
      setCreateOpen(false);
      setDiffTicketId(null);
      setCommentTicketId(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (createOpen || diffTicketId) return;
        if (commentTicketId) {
          setCommentTicketId(null);
          return;
        }
        if (openCardMenu || openColMenu) {
          setOpenCardMenu(null);
          setOpenColMenu(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, createOpen, diffTicketId, commentTicketId, onClose, openCardMenu, openColMenu]);

  const isFloorLocked = (appKey: string): boolean => {
    if (!workerOnline || !floorAccess?.floors) return false;
    const fl = findApp(appKey).floor;
    const item = floorAccess.floors[String(fl)];
    return Boolean(item?.required && !item.unlocked);
  };

  const anyVisibleFloorLocked = useMemo(() => {
    if (!workerOnline || !floorAccess?.floors) return false;
    if (activeFloor === 1 || activeFloor === 2) {
      const f = floorAccess.floors[String(activeFloor)];
      return Boolean(f?.required && !f.unlocked);
    }
    return Object.values(floorAccess.floors).some((f) => f.required && !f.unlocked);
  }, [activeFloor, floorAccess, workerOnline]);

  const runningTicketId = execution?.status === 'running' ? execution.runningTicketId : null;

  const scopedTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((tk) => {
      const app = findApp(tk.appKey);
      if (activeFloor !== 'all' && app.floor !== activeFloor) return false;
      if (kindFilter !== 'all' && tk.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        tk.id.toLowerCase().includes(q) ||
        tk.title.toLowerCase().includes(q) ||
        tk.pdam.toLowerCase().includes(q) ||
        app.nama.toLowerCase().includes(q) ||
        (tk.description || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, activeFloor, kindFilter, query]);

  const grouped = useMemo(() => {
    const map: Record<KanbanColumnId, MaintenanceTicket[]> = {
      todo: [],
      in_progress: [],
      review_qa: [],
      done: [],
    };
    for (const tk of scopedTickets) {
      map[ticketKanbanColumn(tk, runningTicketId)].push(tk);
    }
    (Object.keys(map) as KanbanColumnId[]).forEach((colId) => {
      if (colSort[colId] === 'priority') {
        map[colId] = [...map[colId]].sort((a, b) => KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind]);
      }
    });
    return map;
  }, [scopedTickets, runningTicketId, colSort]);

  if (!open) return null;

  const handleDropColumn = (colId: KanbanColumnId) => {
    setDragOverCol(null);
    const tkId = dragTicketId;
    setDragTicketId(null);
    if (!tkId) return;
    const tk = tickets.find((t) => t.id === tkId);
    if (!tk) return;
    const currentCol = ticketKanbanColumn(tk, runningTicketId);
    if (currentCol === colId) return;
    if (runningTicketId === tk.id) return;
    const targetCol = KANBAN_COLUMNS.find((c) => c.id === colId);
    if (!targetCol) return;
    onMoveStage(tk.id, targetCol.targetStage);
  };

  return (
    <div
      className="ko-kanban-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Kanban Board Task Maintenance PDAM"
      onClick={() => {
        setOpenColMenu(null);
        setOpenCardMenu(null);
        onClose();
      }}
    >
      <div
        className="ko-kanban-modal"
        onClick={(e) => {
          e.stopPropagation();
          if (openColMenu) setOpenColMenu(null);
          if (openCardMenu) setOpenCardMenu(null);
        }}
      >
        <header className="ko-kanban-head">
          <div className="ko-kanban-title-wrap">
            <div className="ko-kanban-title-row">
              <h3>🗂️ Kanban Board</h3>
              <span className="ko-kanban-count">{scopedTickets.length} task</span>
            </div>
            <small>
              Kelola progres task PDAM &amp; seret kartu antar kolom status
            </small>
          </div>

          <div className="ko-kanban-head-acts">
            <div className="ko-kanban-floors" role="group" aria-label="Filter lantai">
              <button
                type="button"
                aria-pressed={activeFloor === 1}
                onClick={() => onFloorChange(1)}
              >
                Lt. 1 · Inventori
              </button>
              <button
                type="button"
                aria-pressed={activeFloor === 2}
                onClick={() => onFloorChange(2)}
              >
                Lt. 2 · Akuntansi
              </button>
              <button
                type="button"
                aria-pressed={activeFloor === 'all'}
                onClick={() => onFloorChange('all')}
              >
                Semua
              </button>
            </div>
            <button
              type="button"
              className="ko-kanban-new-btn"
              onClick={() => setCreateOpen(true)}
            >
              + Buat Task
            </button>
            <button type="button" className="ko-kanban-close-btn" onClick={onClose}>
              <span className="ko-btn-ico" aria-hidden="true">✕</span>
              <span>Tutup</span>
            </button>
          </div>
        </header>

        <div className="ko-kanban-toolbar">
          <input
            type="search"
            className="ko-kanban-search"
            placeholder="Cari kode AMR, judul task, PDAM, atau deskripsi..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="ko-kanban-kinds" role="tablist" aria-label="Filter jenis task">
            {(
              [
                ['all', 'Semua'],
                ['request', 'Request'],
                ['bug', 'Bug'],
                ['error', 'Urgent'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kindFilter === k}
                onClick={() => setKindFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
          {anyVisibleFloorLocked ? (
            <form
              className="ko-kanban-lock-bar"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!onUnlockFloor || !kbFloorKey.trim() || kbUnlockBusy) return;
                const targetFl = activeFloor === 1 || activeFloor === 2 ? activeFloor : kbFloorPick;
                setKbUnlockErr(null);
                setKbUnlockBusy(true);
                try {
                  const res = await onUnlockFloor(targetFl, kbFloorKey, kbFloorOp.trim() || undefined);
                  if (res.ok) setKbFloorKey('');
                  else setKbUnlockErr(res.error || `Key Lantai ${targetFl} salah.`);
                } finally {
                  setKbUnlockBusy(false);
                }
              }}
            >
              <span>🔑 Kunci Lantai diperlukan untuk pindah/eksekusi:</span>
              {activeFloor === 'all' && (
                <select value={kbFloorPick} onChange={(e) => setKbFloorPick(Number(e.target.value) === 2 ? 2 : 1)} aria-label="Pilih lantai untuk dibuka">
                  <option value={1}>Lt. 1</option>
                  <option value={2}>Lt. 2</option>
                </select>
              )}
              <input
                type="text"
                value={kbFloorOp}
                onChange={(e) => setKbFloorOp(e.target.value)}
                placeholder="Operator (opsional)"
                autoComplete="username"
              />
              <input
                type="password"
                value={kbFloorKey}
                onChange={(e) => setKbFloorKey(e.target.value)}
                placeholder={`Key Lt.${activeFloor === 1 || activeFloor === 2 ? activeFloor : kbFloorPick}...`}
                autoComplete="current-password"
              />
              <button type="submit" disabled={!onUnlockFloor || kbUnlockBusy || !kbFloorKey.trim()}>
                {kbUnlockBusy ? '⏳' : `🔓 Buka Lt.${activeFloor === 1 || activeFloor === 2 ? activeFloor : kbFloorPick}`}
              </button>
              {kbUnlockErr && <small className="ko-floor-auth-err">⚠ {kbUnlockErr}</small>}
            </form>
          ) : (
            workerOnline &&
            floorAccess?.anyRequired &&
            onLockFloor && (
              <div className="ko-kanban-unlocked-bar">
                <span>🔓 Akses Lantai Terbuka</span>
                <button
                  type="button"
                  onClick={() => void onLockFloor(activeFloor === 1 || activeFloor === 2 ? activeFloor : 'all')}
                >
                  🔒 Kunci {activeFloor === 'all' ? 'Semua' : `Lt.${activeFloor}`}
                </button>
              </div>
            )
          )}
        </div>

        <div className="ko-kanban-grid">
          {KANBAN_COLUMNS.map((col) => {
            const list = grouped[col.id];
            const isDrop = dragOverCol === col.id && dragTicketId !== null;
            return (
              <section
                key={col.id}
                className={`ko-kanban-col${isDrop ? ' is-drop-target' : ''}`}
                aria-label={`${col.title} (${list.length})`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.id) setDragOverCol(col.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDragOverCol((cur) => (cur === col.id ? null : cur));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropColumn(col.id);
                }}
              >
                <div className="ko-kanban-col-head">
                  <div className="ko-kanban-col-title">
                    <span className="ko-kanban-dot" style={{ background: col.dotColor }} />
                    <b>{col.title}</b>
                    <span className="ko-kanban-col-badge">{list.length}</span>
                  </div>
                  <div className="ko-kanban-col-tools" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      title={`Tambah task baru (${col.title})`}
                      aria-label={`Tambah task ke ${col.title}`}
                      onClick={() => setCreateOpen(true)}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      title="Opsi kolom"
                      aria-label={`Opsi kolom ${col.title}`}
                      aria-expanded={openColMenu === col.id}
                      onClick={() => setOpenColMenu((cur) => (cur === col.id ? null : col.id))}
                    >
                      ⋯
                    </button>
                    {openColMenu === col.id && (
                      <div className="ko-kanban-menu">
                        <button
                          type="button"
                          onClick={() => {
                            setColSort((prev) => ({
                              ...prev,
                              [col.id]: prev[col.id] === 'priority' ? 'default' : 'priority',
                            }));
                            setOpenColMenu(null);
                          }}
                        >
                          {colSort[col.id] === 'priority' ? '✓ Urut: Urgent dulu' : 'Urutkan: Urgent dulu'}
                        </button>
                        {list[0] && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTicket(list[0]!.id);
                              setOpenColMenu(null);
                            }}
                          >
                            Pilih task teratas ({list[0]!.id})
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="ko-kanban-col-body">
                  {list.length === 0 ? (
                    <div className="ko-kanban-empty">
                      <span>Belum ada task di {col.title}</span>
                      <small>{col.desc}</small>
                    </div>
                  ) : (
                    list.map((tk) => {
                      const app = findApp(tk.appKey);
                      const info = STAGE_INFO[tk.stage];
                      const ownerKey = roleKeyForApp(info.owner, app.key);
                      const isRunning = runningTicketId === tk.id;
                      const isPending = pendingExecTicketId === tk.id;
                      const isSelected = activeTicketId === tk.id;
                      const locked = isFloorLocked(tk.appKey);
                      const checkTotal = tk.checklist?.length ?? 0;
                      const checkDone = tk.checklist?.filter((c) => c.done).length ?? 0;
                      const attCount = tk.attachments?.length ?? 0;
                      const pct = tk.stage === 'done' ? 100 : Math.round((info.step / 9) * 100);
                      const canDrag = !locked && !isRunning;

                      return (
                        <article
                          key={tk.id}
                          className={`ko-kanban-card${isSelected ? ' is-active' : ''}${isRunning ? ' is-running' : ''}${dragTicketId === tk.id ? ' is-dragging' : ''}`}
                          draggable={canDrag}
                          onDragStart={(e) => {
                            if (!canDrag) {
                              e.preventDefault();
                              return;
                            }
                            setDragTicketId(tk.id);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', tk.id);
                          }}
                          onDragEnd={() => {
                            setDragTicketId(null);
                            setDragOverCol(null);
                          }}
                          onClick={() => onSelectTicket(tk.id)}
                        >
                          <div className="ko-kanban-card-top">
                            <div className="ko-kanban-card-ids">
                              <b>{tk.id}</b>
                              <span className={`ko-task-kind ${tk.kind}`}>{KIND_LABEL[tk.kind]}</span>
                              <small>{tk.externalId ? 'Amora' : 'Manual'}</small>
                            </div>
                            <div className="ko-kanban-card-badges">
                              {isRunning && <span className="ko-kanban-run-pill">⚡ Berjalan</span>}
                              {!isRunning && isSelected && <span className="ko-task-active-pill">Dipilih</span>}
                              <div className="ko-kanban-card-menu-wrap" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className="ko-kanban-more-btn"
                                  title="Pindah status / aksi"
                                  aria-expanded={openCardMenu === tk.id}
                                  onClick={() => setOpenCardMenu((cur) => (cur === tk.id ? null : tk.id))}
                                >
                                  ⋯
                                </button>
                                {openCardMenu === tk.id && (
                                  <div className="ko-kanban-menu">
                                    {KANBAN_COLUMNS.map((target) => {
                                      const curCol = ticketKanbanColumn(tk, runningTicketId);
                                      if (curCol === target.id) return null;
                                      return (
                                        <button
                                          key={target.id}
                                          type="button"
                                          disabled={locked || isRunning}
                                          onClick={() => {
                                            setOpenCardMenu(null);
                                            onMoveStage(tk.id, target.targetStage);
                                          }}
                                        >
                                          <i style={{ background: target.dotColor }} />
                                          Pindah ke {target.title}
                                        </button>
                                      );
                                    })}
                                    {!tk.externalId && onDeleteTicket && (
                                      <button
                                        type="button"
                                        className="danger"
                                        disabled={locked || isRunning}
                                        onClick={() => {
                                          setOpenCardMenu(null);
                                          onDeleteTicket(tk.id);
                                        }}
                                      >
                                        🗑 Hapus Task
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          <h4 className="ko-kanban-card-title">{tk.title}</h4>
                          {tk.description && <p className="ko-kanban-card-desc">{tk.description}</p>}

                          <div className="ko-kanban-card-tags">
                            <span>
                              Lt.{app.floor} · {app.nama}
                            </span>
                            <span>{tk.pdam}</span>
                            {tk.categories?.slice(0, 3).map((cat) => (
                              <span key={cat} className="cat">
                                {cat}
                              </span>
                            ))}
                            {checkTotal > 0 && (
                              <span>
                                ☑ {checkDone}/{checkTotal}
                              </span>
                            )}
                            {attCount > 0 && <span>📎 {attCount}</span>}
                            {(tk.amoraComments?.length ?? 0) > 0 && <span>💬 {tk.amoraComments!.length}</span>}
                            {tk.deadline && <span>📅 {formatIndoDateInput(tk.deadline)}</span>}
                            {tk.devBranch && <code>⎇ {tk.devBranch}</code>}
                            {tk.reworkCount > 0 && <span className="warn">Revisi {tk.reworkCount}x</span>}
                          </div>

                          <div className="ko-kanban-card-prog">
                            <span style={{ width: `${pct}%`, background: tk.stage === 'done' ? '#10b981' : col.dotColor }} />
                          </div>

                          <div className="ko-kanban-card-foot" onClick={(e) => e.stopPropagation()}>
                            <span className="ko-kanban-owner">
                              <i style={{ background: col.dotColor }} />
                              {tk.stage === 'done' ? 'Selesai' : OWNER_LABEL[ownerKey] ?? ownerKey}
                            </span>
                            <div className="ko-kanban-card-acts">
                              {Boolean(tk.externalId && /^\d+$/.test(String(tk.externalId).trim())) && (
                                <button
                                  type="button"
                                  className="ko-kanban-btn-sub"
                                  title="Lihat & kirim komentar Amora"
                                  onClick={() => setCommentTicketId(tk.id)}
                                >
                                  💬 {(tk.amoraComments?.length ?? 0) > 0 ? tk.amoraComments!.length : 'Komen'}
                                </button>
                              )}
                              <button
                                type="button"
                                className="ko-kanban-btn-sub"
                                onClick={() => onOpenTicketFlow(tk.id)}
                              >
                                Detail / Alur
                              </button>
                              {workerOnline && tk.devBranch && tk.stage === 'done' && (
                                <button
                                  type="button"
                                  className="ko-kanban-btn-diff"
                                  title="Lihat Diff Kode & Push Branch ke Origin"
                                  onClick={() => setDiffTicketId(tk.id)}
                                >
                                  🔍 Diff
                                </button>
                              )}
                              {isRunning ? (
                                <button
                                  type="button"
                                  className="ko-kanban-btn-stop"
                                  onClick={onStopExecution}
                                >
                                  ⏹ Stop
                                </button>
                              ) : (
                                tk.stage !== 'done' && (
                                  <button
                                    type="button"
                                    className="ko-kanban-btn-exec"
                                    disabled={locked || aiLocked || isPending || Boolean(runningTicketId)}
                                    title={
                                      locked
                                        ? `Buka Key Lantai ${app.floor} terlebih dahulu`
                                        : aiLocked
                                          ? 'Login akun AI terlebih dahulu'
                                          : 'Eksekusi AI otomatis'
                                    }
                                    onClick={() => onExecuteTicket(tk.id)}
                                  >
                                    ▶ Eksekusi
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <CreateTaskModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        activeFloor={activeFloor}
        defaultFloorHint={activeFloor === 2 ? 2 : 1}
        workerOnline={workerOnline}
        aiLocked={aiLocked}
        floorAccess={floorAccess}
        onUnlockFloor={onUnlockFloor}
        onCreateTicket={onCreateTicket}
        onUploadAttachments={onUploadAttachments}
      />

      {(() => {
        const dtk = diffTicketId ? tickets.find((t) => t.id === diffTicketId) : null;
        const dfl = dtk ? findApp(dtk.appKey).floor : activeFloor === 2 ? 2 : 1;
        const dItem = floorAccess?.floors?.[String(dfl)];
        const dLocked = Boolean(workerOnline && dItem?.required && !dItem?.unlocked);
        return (
          <DiffModal
            ticketId={diffTicketId}
            onClose={() => setDiffTicketId(null)}
            onStateSync={onSyncState}
            floorLocked={dLocked}
            floorNumber={dfl}
          />
        );
      })()}

      {commentTicketId && (() => {
        const ctk = tickets.find((t) => t.id === commentTicketId);
        if (!ctk) return null;
        const cApp = findApp(ctk.appKey);
        const cLocked = isFloorLocked(ctk.appKey);
        const comments = ctk.amoraComments ?? [];
        const floorInfo = amoraFloors?.[String(cApp.floor)];
        const floorWriteBack = floorInfo?.writeBackEnabled ?? amoraWriteBack;
        const selfIds = new Set(
          [floorInfo?.userId, floorInfo?.tokenMeta?.userId, floorInfo?.tokenMeta?.username]
            .filter(Boolean)
            .map((v) => String(v)),
        );
        const selfDisplayName =
          floorInfo?.userName ||
          floorInfo?.tokenMeta?.name ||
          (floorInfo?.tokenMeta?.username ? `Akun #${floorInfo.tokenMeta.username}` : 'Akun Amora');
        const canWrite = Boolean(floorWriteBack && onPostAmoraComment);
        const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
          const picked = Array.from(e.target.files || []);
          e.target.value = '';
          if (picked.length === 0) return;
          try {
            const loaded = await Promise.all(picked.slice(0, 6).map(readFileAsBase64));
            setCommentFiles((prev) => [...prev, ...loaded].slice(0, 6));
            setCommentErr(null);
          } catch (err) {
            setCommentErr(err instanceof Error ? err.message : 'Gagal membaca file lampiran.');
          }
        };
        const submitComment = async (e: React.FormEvent) => {
          e.preventDefault();
          const text = commentDraft.trim();
          if ((!text && commentFiles.length === 0) || commentBusy || cLocked || !onPostAmoraComment) return;
          setCommentErr(null);
          setCommentBusy(true);
          try {
            const out = await onPostAmoraComment(ctk.id, text, commentFiles.length ? commentFiles : undefined);
            if (out.ok) {
              setCommentDraft('');
              setCommentFiles([]);
            } else {
              setCommentErr(out.error || 'Gagal mengirim komentar ke Amora.');
            }
          } finally {
            setCommentBusy(false);
          }
        };
        return (
          <div
            className="ko-create-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={`Komentar Amora ${ctk.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setCommentTicketId(null);
            }}
          >
            <div className="ko-create-modal ko-cmt-modal" onClick={(e) => e.stopPropagation()}>
              <header className="ko-create-head">
                <div className="ko-cmt-head-title">
                  <h3>
                    💬 Komentar Amora · {ctk.id}
                    {ctk.externalId ? ` (#${ctk.externalId})` : ''}
                  </h3>
                  <small title={ctk.title}>
                    Lt.{cApp.floor} · {cApp.nama} — {ctk.title}
                  </small>
                </div>
                <div className="ko-cmt-head-right">
                  <span className={floorWriteBack ? 'ko-amora-cmt-badge on' : 'ko-amora-cmt-badge'}>
                    {floorWriteBack ? 'Write-Back ON' : 'Read-Only'}
                  </span>
                  <button type="button" className="ko-kanban-close-btn" onClick={() => setCommentTicketId(null)}>
                    <span className="ko-btn-ico" aria-hidden="true">✕</span>
                    <span>Tutup</span>
                  </button>
                </div>
              </header>

              <div className="ko-cmt-subbar">
                <span>
                  Pengirim aktif: <b>{selfDisplayName}</b>
                </span>
                <span>{comments.length} komentar</span>
              </div>

              <div className="ko-cmt-chat-body" ref={commentThreadRef}>
                {comments.length > 0 ? (
                  <ul className="ko-cmt-thread">
                    {comments.map((c, idx) => {
                      const isOwn = Boolean(
                        (c.senderId && selfIds.has(String(c.senderId))) ||
                          c.text.includes('[Kantor AI') ||
                          c.author.includes('Kantor AI'),
                      );
                      const displayAuthor =
                        isOwn && floorInfo?.userName && /^User #\d+$/i.test(c.author) ? floorInfo.userName : c.author || 'Amora';
                      const initials = commentAuthorInitials(displayAuthor);
                      const timeText = c.createdAt ? formatJakartaCommentDateTime(c.createdAt) : '';
                      return (
                        <li key={c.id || `kcmt-${idx}`} className={isOwn ? 'ko-cmt-msg is-own' : 'ko-cmt-msg is-other'}>
                          <div className="ko-cmt-msg-head">
                            {!isOwn && <span className="ko-cmt-avatar is-other">{initials}</span>}
                            <div className="ko-cmt-msg-meta">
                              <strong>{displayAuthor}</strong>
                              {timeText && <time>{timeText}</time>}
                            </div>
                            {isOwn && <span className="ko-cmt-avatar is-own">{initials}</span>}
                          </div>
                          <div className="ko-cmt-bubble-wrap">
                            <div className={isOwn ? 'ko-cmt-bubble is-own' : 'ko-cmt-bubble is-other'}>
                              {c.text && <p>{c.text}</p>}
                              {c.attachments && c.attachments.length > 0 && (
                                <div className="ko-cmt-bubble-atts">
                                  {c.attachments.map((att, aIdx) => {
                                    const sizeText = formatAttBytes(att.size);
                                    const href = att.id
                                      ? `/api/attachments/download?ticketId=${encodeURIComponent(ctk.id)}&attId=${encodeURIComponent(att.id)}`
                                      : undefined;
                                    const content = (
                                      <>
                                        <span className="ko-cmt-att-name">
                                          <span aria-hidden="true">📎</span>
                                          <span>{att.name}</span>
                                        </span>
                                        {sizeText && <span className="ko-cmt-att-size">{sizeText}</span>}
                                      </>
                                    );
                                    return href && workerOnline ? (
                                      <a
                                        key={att.id || `att-${aIdx}`}
                                        href={href}
                                        target="_blank"
                                        rel="noreferrer"
                                        className={isOwn ? 'ko-cmt-att-chip is-own' : 'ko-cmt-att-chip is-other'}
                                        title={att.name}
                                      >
                                        {content}
                                      </a>
                                    ) : (
                                      <span
                                        key={att.id || `att-${aIdx}`}
                                        className={isOwn ? 'ko-cmt-att-chip is-own' : 'ko-cmt-att-chip is-other'}
                                        title={att.name}
                                      >
                                        {content}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="ko-cmt-chat-empty">
                    <span>Belum ada komentar pada card Amora #{ctk.externalId || ctk.id}. Mulai percakapan di bawah.</span>
                  </div>
                )}
              </div>

              <div className="ko-cmt-composer-shell">
                {commentErr && <div className="ko-cmt-composer-err">⚠️ {commentErr}</div>}
                {commentFiles.length > 0 && (
                  <div className="ko-cmt-pending-files">
                    {commentFiles.map((f, idx) => (
                      <span key={`${f.name}-${idx}`} className="ko-cmt-pending-pill">
                        <span>📎 {f.name}</span>
                        {f.size ? <small>{formatAttBytes(f.size)}</small> : null}
                        <button
                          type="button"
                          aria-label={`Hapus ${f.name}`}
                          onClick={() => setCommentFiles((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {canWrite ? (
                  <>
                    <form className="ko-cmt-composer-box" onSubmit={submitComment}>
                      <input
                        ref={commentFileInputRef}
                        type="file"
                        multiple
                        style={{ display: 'none' }}
                        onChange={handlePickFiles}
                      />
                      <textarea
                        rows={1}
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void submitComment(e as unknown as React.FormEvent);
                          }
                        }}
                        placeholder={
                          cLocked
                            ? `Buka Key Lantai ${cApp.floor} untuk mengirim komentar...`
                            : 'Tulis komentar ke Amora...'
                        }
                        disabled={!workerOnline || commentBusy || cLocked}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="ko-cmt-icon-btn"
                        title="Lampirkan file"
                        aria-label="Lampirkan file"
                        disabled={!workerOnline || commentBusy || cLocked}
                        onClick={() => commentFileInputRef.current?.click()}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                        </svg>
                      </button>
                      <button
                        type="submit"
                        className="ko-cmt-send-btn"
                        title="Kirim komentar"
                        aria-label="Kirim komentar"
                        disabled={!workerOnline || commentBusy || cLocked || (!commentDraft.trim() && commentFiles.length === 0)}
                      >
                        {commentBusy ? (
                          '⏳'
                        ) : (
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m22 2-7 20-4-9-9-4Z" />
                            <path d="M22 2 11 13" />
                          </svg>
                        )}
                      </button>
                    </form>
                    <small className="ko-cmt-composer-hint">
                      {cLocked
                        ? `🔒 Akses Lantai ${cApp.floor} terkunci`
                        : 'Enter kirim · Shift+Enter baris baru · 📎 lampirkan file (maks 6)'}
                    </small>
                  </>
                ) : (
                  <div className="ko-cmt-readonly-bar">
                    Write-Back komentar tidak aktif atau Token JWT Lantai {cApp.floor} belum diisi di Setting → Koneksi.
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
