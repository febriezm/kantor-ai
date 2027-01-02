import { useEffect, useMemo, useRef, useState } from 'react';
import AutoNotice from './AutoNotice';
import CreateTaskModal, { type CreateTaskPayload } from './CreateTaskModal';
import DiffModal from './DiffModal';
import { AppIcon, IconLabel } from './Icons';
import SqlQueryCard from './SqlQueryCard';
import type { AmoraFloorStatus, ExecutionStatus, FloorAccessState } from './SimPanel';
import {
  KANBAN_COLUMNS,
  OWNER_LABEL,
  STAGE_INFO,
  findApp,
  formatIndoDateInput,
  formatJakartaCommentDateTime,
  parseReportSections,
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
  diffModalReq?: { ticketId: string; seq: number } | null;
  commentModalReq?: { ticketId: string; seq: number } | null;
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
  onFollowUpTicket?: (ticketId: string, prompt: string) => Promise<void> | void;
  onDeleteTicket?: (ticketId: string) => void;
  onConfirmDb?: (ticketId: string) => void;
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
  diffModalReq = null,
  commentModalReq = null,
  onSelectTicket,
  onOpenTicketFlow,
  onSyncState,
  onCreateTicket,
  onUploadAttachments,
  onMoveStage,
  onExecuteTicket,
  onStopExecution,
  onFollowUpTicket,
  onDeleteTicket,
  onConfirmDb,
  amoraWriteBack = false,
  amoraFloors,
  onPostAmoraComment,
}: Props) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [diffTicketId, setDiffTicketId] = useState<string | null>(null);
  const [sqlTicketId, setSqlTicketId] = useState<string | null>(null);
  const [followUpTicketId, setFollowUpTicketId] = useState<string | null>(null);
  const [followUpDraft, setFollowUpDraft] = useState('');
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [commentTicketId, setCommentTicketId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentFiles, setCommentFiles] = useState<PendingCommentFile[]>([]);
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentErr, setCommentErr] = useState<string | null>(null);
  const commentThreadRef = useRef<HTMLDivElement | null>(null);
  const commentFileInputRef = useRef<HTMLInputElement | null>(null);
  const commentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = commentTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 120;
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [commentDraft, commentTicketId, open]);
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
  const lastDiffReqRef = useRef<number | null>(diffModalReq?.seq ?? null);
  const lastCommentReqRef = useRef<number | null>(commentModalReq?.seq ?? null);

  useEffect(() => {
    if (createModalReq && open && lastCreateReqRef.current !== createModalReq) {
      lastCreateReqRef.current = createModalReq;
      setCreateOpen(true);
    }
  }, [createModalReq, open]);

  useEffect(() => {
    if (diffModalReq && open && lastDiffReqRef.current !== diffModalReq.seq) {
      lastDiffReqRef.current = diffModalReq.seq;
      setDiffTicketId(diffModalReq.ticketId);
    }
  }, [diffModalReq, open]);

  useEffect(() => {
    if (commentModalReq && open && lastCommentReqRef.current !== commentModalReq.seq) {
      lastCommentReqRef.current = commentModalReq.seq;
      setCommentTicketId(commentModalReq.ticketId);
    }
  }, [commentModalReq, open]);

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
      setSqlTicketId(null);
      setFollowUpTicketId(null);
      setFollowUpDraft('');
      setCommentTicketId(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (createOpen || diffTicketId) return;
        if (followUpTicketId) {
          setFollowUpTicketId(null);
          return;
        }
        if (sqlTicketId) {
          setSqlTicketId(null);
          return;
        }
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
  }, [open, createOpen, diffTicketId, sqlTicketId, followUpTicketId, commentTicketId, onClose, openCardMenu, openColMenu]);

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
              <h3>
                <IconLabel icon="kanban" size={18}>Kanban Board</IconLabel>
              </h3>
              <span className="ko-kanban-count" title="Jumlah task berstatus To Do">
                {grouped.todo.length} task To Do
              </span>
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
              <span className="ko-btn-ico" aria-hidden="true">
                <AppIcon name="plus" size={14} />
              </span>
              <span>Buat Task</span>
            </button>
            <button type="button" className="ko-kanban-close-btn" onClick={onClose}>
              <span className="ko-btn-ico" aria-hidden="true">
                <AppIcon name="close" size={14} />
              </span>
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
              <span>
                <IconLabel icon="key" size={14}>Kunci Lantai diperlukan untuk pindah/eksekusi:</IconLabel>
              </span>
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
                {kbUnlockBusy ? (
                  <AppIcon name="loader" size={14} />
                ) : (
                  <IconLabel icon="unlock" size={14}>
                    {`Buka Lt.${activeFloor === 1 || activeFloor === 2 ? activeFloor : kbFloorPick}`}
                  </IconLabel>
                )}
              </button>
              <AutoNotice variant="error" message={kbUnlockErr} onDone={() => setKbUnlockErr(null)} />
            </form>
          ) : (
            workerOnline &&
            floorAccess?.anyRequired &&
            onLockFloor && (
              <div className="ko-kanban-unlocked-bar">
                <span>
                  <IconLabel icon="unlock" size={14}>Akses Lantai Terbuka</IconLabel>
                </span>
                <button
                  type="button"
                  onClick={() => void onLockFloor(activeFloor === 1 || activeFloor === 2 ? activeFloor : 'all')}
                >
                  <IconLabel icon="lock" size={13}>
                    {`Kunci ${activeFloor === 'all' ? 'Semua' : `Lt.${activeFloor}`}`}
                  </IconLabel>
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
                      <AppIcon name="plus" size={14} />
                    </button>
                    <button
                      type="button"
                      title="Opsi kolom"
                      aria-label={`Opsi kolom ${col.title}`}
                      aria-expanded={openColMenu === col.id}
                      onClick={() => setOpenColMenu((cur) => (cur === col.id ? null : col.id))}
                    >
                      <AppIcon name="menu" size={14} />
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
                          {colSort[col.id] === 'priority' ? (
                            <IconLabel icon="check" size={12}>Urut: Urgent dulu</IconLabel>
                          ) : (
                            'Urutkan: Urgent dulu'
                          )}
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
                      const cardSql = tk.dbQuery || (tk.reportSummary ? parseReportSections(tk.reportSummary, tk).dbQuery : null);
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
                              <small className={tk.source === 'rustrak' ? 'ko-rustrak-k-badge' : undefined}>
                                {tk.source === 'rustrak' ? 'Rustrak' : tk.externalId ? 'Amora' : 'Manual'}
                              </small>
                            </div>
                            <div className="ko-kanban-card-badges">
                              {isRunning && (
                                <span className="ko-kanban-run-pill">
                                  <IconLabel icon="zap" size={11} gap={3}>Berjalan</IconLabel>
                                </span>
                              )}
                              {!isRunning && isSelected && <span className="ko-task-active-pill">Dipilih</span>}
                              <div className="ko-kanban-card-menu-wrap" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className="ko-kanban-more-btn"
                                  title="Pindah status / aksi"
                                  aria-expanded={openCardMenu === tk.id}
                                  onClick={() => setOpenCardMenu((cur) => (cur === tk.id ? null : tk.id))}
                                >
                                  <AppIcon name="menu" size={14} />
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
                                    {(!tk.externalId || tk.source === 'rustrak') && onDeleteTicket && (
                                      <button
                                        type="button"
                                        className="danger"
                                        disabled={locked || isRunning}
                                        onClick={() => {
                                          setOpenCardMenu(null);
                                          onDeleteTicket(tk.id);
                                        }}
                                      >
                                        <IconLabel icon="trash" size={13}>Hapus Task</IconLabel>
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
                            {tk.source === 'rustrak' && (
                              <span className="ko-kanban-reporter-pill">
                                {`Pelapor: ${tk.observability?.triagedBy || 'Anomali'}`}
                              </span>
                            )}
                            <span>{tk.pdam}</span>
                            {tk.categories?.slice(0, 3).map((cat) => (
                              <span key={cat} className="cat">
                                {cat}
                              </span>
                            ))}
                            {checkTotal > 0 && (
                              <span className="ko-ico-label compact">
                                <AppIcon name="check-circle" size={11} />
                                <span>{checkDone}/{checkTotal}</span>
                              </span>
                            )}
                            {attCount > 0 && (
                              <span className="ko-ico-label compact">
                                <AppIcon name="paperclip" size={11} />
                                <span>{attCount}</span>
                              </span>
                            )}
                            {(tk.amoraComments?.length ?? 0) > 0 && (
                              <span className="ko-ico-label compact">
                                <AppIcon name="message" size={11} />
                                <span>{tk.amoraComments!.length}</span>
                              </span>
                            )}
                            {tk.deadline && (
                              <span className="ko-ico-label compact">
                                <AppIcon name="calendar" size={11} />
                                <span>{formatIndoDateInput(tk.deadline)}</span>
                              </span>
                            )}
                            {tk.devBranch && (
                              <code className="ko-ico-label compact">
                                <AppIcon name="git-branch" size={11} />
                                <span>{tk.devBranch}</span>
                              </code>
                            )}
                            {cardSql && (
                              <span className={`ko-ico-label compact ${tk.dbAdjustedByUser ? 'ok' : 'warn'}`}>
                                <AppIcon name="database" size={11} />
                                <span>{tk.dbAdjustedByUser ? 'SQL Selesai' : 'SQL Manual'}</span>
                              </span>
                            )}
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
                                  className="ko-kanban-btn-sub ko-ico-label compact"
                                  title="Lihat & kirim komentar Amora"
                                  onClick={() => setCommentTicketId(tk.id)}
                                >
                                  <AppIcon name="message" size={12} />
                                  <span>{(tk.amoraComments?.length ?? 0) > 0 ? tk.amoraComments!.length : 'Komen'}</span>
                                </button>
                              )}
                              {tk.observability?.replayUrl && (
                                <a
                                  href={tk.observability.replayUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="ko-kanban-btn-replay ko-ico-label compact"
                                  title="Tonton rekaman layar rrweb-hub"
                                >
                                  <AppIcon name="play" size={11} />
                                  <span>Replay</span>
                                </a>
                              )}
                              <button
                                type="button"
                                className="ko-kanban-btn-sub"
                                onClick={() => onOpenTicketFlow(tk.id)}
                              >
                                Detail / Alur
                              </button>
                              {cardSql && (
                                <button
                                  type="button"
                                  className="ko-kanban-btn-sql ko-ico-label compact"
                                  title="Lihat & Salin Query SQL Database"
                                  onClick={() => setSqlTicketId(tk.id)}
                                >
                                  <AppIcon name="database" size={12} />
                                  <span>SQL</span>
                                </button>
                              )}
                              {workerOnline && tk.devBranch && tk.stage === 'done' && (
                                <button
                                  type="button"
                                  className="ko-kanban-btn-diff ko-ico-label compact"
                                  title="Lihat Diff Kode & Push Branch ke Origin"
                                  onClick={() => setDiffTicketId(tk.id)}
                                >
                                  <AppIcon name="search" size={12} />
                                  <span>Diff</span>
                                </button>
                              )}
                              {tk.stage === 'done' && onFollowUpTicket && (
                                <button
                                  type="button"
                                  className="ko-kanban-btn-revisi ko-ico-label compact"
                                  disabled={locked || aiLocked || isPending || Boolean(runningTicketId)}
                                  title={
                                    locked
                                      ? `Buka Key Lantai ${app.floor} terlebih dahulu`
                                      : aiLocked
                                        ? 'Login akun AI terlebih dahulu'
                                        : 'Tambah prompt lanjutan / revisi hasil task'
                                  }
                                  onClick={() => {
                                    setFollowUpDraft('');
                                    setFollowUpTicketId(tk.id);
                                  }}
                                >
                                  <AppIcon name="rotate-ccw" size={12} />
                                  <span>Revisi</span>
                                </button>
                              )}
                              {isRunning ? (
                                <button
                                  type="button"
                                  className="ko-kanban-btn-stop ko-ico-label compact"
                                  onClick={onStopExecution}
                                >
                                  <AppIcon name="square" size={11} />
                                  <span>Stop</span>
                                </button>
                              ) : (
                                tk.stage !== 'done' && (
                                  <button
                                    type="button"
                                    className="ko-kanban-btn-exec ko-ico-label compact"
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
                                    <AppIcon name="play" size={11} />
                                    <span>Eksekusi</span>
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
                    <IconLabel icon="message" size={16} gap={8}>
                      {`Komentar Amora · ${ctk.id}${ctk.externalId ? ` (#${ctk.externalId})` : ''}`}
                    </IconLabel>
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
                    <span className="ko-btn-ico" aria-hidden="true">
                      <AppIcon name="close" size={14} />
                    </span>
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
                                          <AppIcon name="paperclip" size={12} />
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
                <AutoNotice variant="error" message={commentErr} onDone={() => setCommentErr(null)} />
                {commentFiles.length > 0 && (
                  <div className="ko-cmt-pending-files">
                    {commentFiles.map((f, idx) => (
                      <span key={`${f.name}-${idx}`} className="ko-cmt-pending-pill">
                        <AppIcon name="paperclip" size={12} />
                        <span>{f.name}</span>
                        {f.size ? <small>{formatAttBytes(f.size)}</small> : null}
                        <button
                          type="button"
                          aria-label={`Hapus ${f.name}`}
                          onClick={() => setCommentFiles((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <AppIcon name="close" size={11} />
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
                        ref={commentTextareaRef}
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
                        <AppIcon name="paperclip" size={16} />
                      </button>
                      <button
                        type="submit"
                        className="ko-cmt-send-btn"
                        title="Kirim komentar"
                        aria-label="Kirim komentar"
                        disabled={!workerOnline || commentBusy || cLocked || (!commentDraft.trim() && commentFiles.length === 0)}
                      >
                        <AppIcon name={commentBusy ? 'loader' : 'send'} size={15} strokeWidth={2.1} />
                      </button>
                    </form>
                    <small className="ko-cmt-composer-hint">
                      {cLocked ? (
                        <IconLabel icon="lock" size={11} gap={4}>{`Akses Lantai ${cApp.floor} terkunci`}</IconLabel>
                      ) : (
                        'Enter kirim · Shift+Enter baris baru · Lampirkan file (maks 6)'
                      )}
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

      {sqlTicketId && (() => {
        const stk = tickets.find((t) => t.id === sqlTicketId);
        if (!stk) return null;
        const sApp = findApp(stk.appKey);
        const sLocked = isFloorLocked(stk.appKey);
        const sSql = stk.dbQuery || (stk.reportSummary ? parseReportSections(stk.reportSummary, stk).dbQuery : null);
        if (!sSql) return null;
        return (
          <div
            className="ko-create-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={`Query SQL ${stk.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setSqlTicketId(null);
            }}
          >
            <div className="ko-create-modal ko-sql-modal" onClick={(e) => e.stopPropagation()}>
              <header className="ko-create-head">
                <div className="ko-cmt-head-title">
                  <h3>
                    <IconLabel icon="database" size={16} gap={8}>
                      {`Query SQL Database · ${stk.id}`}
                    </IconLabel>
                  </h3>
                  <small title={stk.title}>
                    Lt.{sApp.floor} · {sApp.nama} ({sApp.mcpDb}) — {stk.title}
                  </small>
                </div>
                <button type="button" className="ko-kanban-close-btn" onClick={() => setSqlTicketId(null)}>
                  <span className="ko-btn-ico" aria-hidden="true">
                    <AppIcon name="close" size={14} />
                  </span>
                  <span>Tutup</span>
                </button>
              </header>
              <div className="ko-sql-modal-body">
                <p className="ko-sql-modal-note">
                  Developer bersifat <b>Read-Only</b> pada database. Salin query di bawah ini dan jalankan manual pada database{' '}
                  <code>{sApp.mcpDb}</code>, lalu klik <b>Tandai Selesai</b> bila sudah dieksekusi.
                </p>
                <SqlQueryCard
                  sql={sSql}
                  dbName={sApp.mcpDb}
                  adjusted={stk.dbAdjustedByUser}
                  floorLocked={sLocked}
                  onConfirmAdjusted={onConfirmDb ? () => onConfirmDb(stk.id) : undefined}
                />
              </div>
            </div>
          </div>
        );
      })()}
      {followUpTicketId && (() => {
        const ftk = tickets.find((t) => t.id === followUpTicketId);
        if (!ftk) return null;
        const fApp = findApp(ftk.appKey);
        const fLocked = isFloorLocked(ftk.appKey);
        const followUps = (ftk.clarifications || []).filter((c) => c.kind === 'followup');
        const repRingkasan = ftk.reportSummary ? parseReportSections(ftk.reportSummary, ftk).ringkasan : null;
        const submitFollowUp = async (e: React.FormEvent) => {
          e.preventDefault();
          const txt = followUpDraft.trim();
          if (!txt || followUpBusy || fLocked || aiLocked || Boolean(runningTicketId) || !onFollowUpTicket) return;
          setFollowUpBusy(true);
          setFollowUpTicketId(null);
          setFollowUpDraft('');
          try {
            await onFollowUpTicket(ftk.id, txt);
          } finally {
            setFollowUpBusy(false);
          }
        };
        return (
          <div
            className="ko-create-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={`Revisi / Prompt Lanjutan ${ftk.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setFollowUpTicketId(null);
            }}
          >
            <form className="ko-create-modal ko-followup-modal" onSubmit={submitFollowUp} onClick={(e) => e.stopPropagation()}>
              <header className="ko-create-head">
                <div className="ko-cmt-head-title">
                  <h3>
                    <IconLabel icon="rotate-ccw" size={16} gap={8}>
                      {`Revisi / Prompt Lanjutan · ${ftk.id}`}
                    </IconLabel>
                  </h3>
                  <small title={ftk.title}>
                    Lt.{fApp.floor} · {fApp.nama} {ftk.devBranch ? `· Branch ${ftk.devBranch}` : ''} — {ftk.title}
                  </small>
                </div>
                <button type="button" className="ko-kanban-close-btn" onClick={() => setFollowUpTicketId(null)}>
                  <span className="ko-btn-ico" aria-hidden="true">
                    <AppIcon name="close" size={14} />
                  </span>
                  <span>Tutup</span>
                </button>
              </header>
              <div className="ko-sql-modal-body">
                <p className="ko-sql-modal-note">
                  Tambahkan instruksi perbaikan atau fitur lanjutan bila hasil task masih belum sesuai. AI akan
                  melanjutkan langsung dari branch <code>{ftk.devBranch || `task ${ftk.id}`}</code> tanpa mengulang dari awal.
                </p>
                {repRingkasan && (
                  <div className="ko-followup-prev-box">
                    <b>Hasil Selesai Sebelumnya</b>
                    <p>{repRingkasan}</p>
                  </div>
                )}
                {followUps.length > 0 && (
                  <div className="ko-followup-prev-box">
                    <b>Riwayat Revisi ({followUps.length}x)</b>
                    <ul>
                      {followUps.map((c, idx) => (
                        <li key={idx}>
                          <span>{c.answer}</span>
                          {c.at && <time>{c.at} WIB</time>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <label className="ko-followup-field">
                  <span>Prompt Lanjutan / Revisi Baru</span>
                  <textarea
                    rows={4}
                    value={followUpDraft}
                    onChange={(e) => setFollowUpDraft(e.target.value)}
                    placeholder="Tulis perubahan/tambahan yang diinginkan, mis: Tambah validasi stok, ubah tampilan tabel, atau lengkapi filter..."
                    disabled={fLocked || aiLocked || followUpBusy}
                    autoFocus
                  />
                </label>
                <div className="ko-followup-foot">
                  <button type="button" className="ko-diff-btn" onClick={() => setFollowUpTicketId(null)}>
                    <AppIcon name="close" size={13} />
                    <span>Batal</span>
                  </button>
                  <button
                    type="submit"
                    className="ko-sim-primary"
                    disabled={fLocked || aiLocked || followUpBusy || !followUpDraft.trim() || Boolean(runningTicketId)}
                  >
                    <IconLabel icon={followUpBusy ? 'loader' : 'play'} size={13}>
                      {fLocked
                        ? `Kunci Lt. ${fApp.floor}`
                        : aiLocked
                          ? 'Login Akun Dulu'
                          : 'Kirim & Eksekusi Revisi'}
                    </IconLabel>
                  </button>
                </div>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
}
