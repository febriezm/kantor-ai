import { useEffect, useState } from 'react';
import AutoNotice from './AutoNotice';
import { AppIcon, IconLabel } from './Icons';
import type { FloorAccessState } from './SimPanel';
import {
  APP_CATALOG,
  JAKARTA_TIMEZONE,
  PDAM_CLIENTS,
  findApp,
  getClockPartsInZone,
  type TaskChecklistItem,
  type TicketAttachment,
  type TicketKind,
  type TicketSource,
} from './workflow';

export interface CreateTaskPayload {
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
}

interface Props {
  open: boolean;
  onClose: () => void;
  activeFloor?: 1 | 2 | 'all';
  defaultFloorHint?: 1 | 2;
  workerOnline?: boolean;
  aiLocked?: boolean;
  floorAccess?: FloorAccessState | null;
  onUnlockFloor?: (floor: number, key: string, operator?: string) => Promise<{ ok: boolean; error?: string }>;
  onCreateTicket: (input: CreateTaskPayload) => void;
  onUploadAttachments?: (
    files: { name: string; dataBase64: string; mimeType?: string; size?: number }[],
    targetAppKey?: string,
  ) => Promise<TicketAttachment[]>;
}

const AMORA_CATEGORIES = ['BE', 'FE', 'DB', 'SRVR', 'ADM'] as const;

const todayIsoDate = () => getClockPartsInZone(new Date(), JAKARTA_TIMEZONE).dayKey;

const openNativeDatePicker = (el: HTMLInputElement) => {
  try {
    (el as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
  } catch {
    /* fallback browser tanpa showPicker */
  }
};

export default function CreateTaskModal({
  open,
  onClose,
  activeFloor = 1,
  defaultFloorHint,
  workerOnline = false,
  aiLocked = false,
  floorAccess = null,
  onUnlockFloor,
  onCreateTicket,
  onUploadAttachments,
}: Props) {
  const resolveDefaultApp = () => {
    const fl = defaultFloorHint ?? (activeFloor === 2 ? 2 : 1);
    return fl === 2 ? 'akuntansi' : 'inventori';
  };

  const [pdam, setPdam] = useState<string>(PDAM_CLIENTS[0]);
  const [appKey, setAppKey] = useState<string>(resolveDefaultApp);
  const [kind, setKind] = useState<TicketKind>('request');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subTab, setSubTab] = useState<'details' | 'checklist'>('details');
  const [startDate, setStartDate] = useState<string>(todayIsoDate);
  const [deadline, setDeadline] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [checklist, setChecklist] = useState<TaskChecklistItem[]>([]);
  const [checklistDraft, setChecklistDraft] = useState('');
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [attUploading, setAttUploading] = useState(false);
  const [attError, setAttError] = useState<string | null>(null);
  const [floorKeyInput, setFloorKeyInput] = useState('');
  const [floorOperatorInput, setFloorOperatorInput] = useState('');
  const [floorUnlockBusy, setFloorUnlockBusy] = useState(false);
  const [floorUnlockErr, setFloorUnlockErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAppKey(defaultFloorHint === 2 || (!defaultFloorHint && activeFloor === 2) ? 'akuntansi' : 'inventori');
  }, [open, activeFloor, defaultFloorHint]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const targetFloorNum = appKey ? findApp(appKey).floor : activeFloor === 2 ? 2 : 1;
  const floorAuth = floorAccess?.floors?.[String(targetFloorNum)] ?? null;
  const floorKeyLocked = Boolean(workerOnline && floorAuth?.required && !floorAuth.unlocked);
  const actionBlocked = aiLocked || floorKeyLocked;

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setSubTab('details');
    setKind('request');
    setStartDate(todayIsoDate());
    setDeadline('');
    setCategories([]);
    setChecklist([]);
    setChecklistDraft('');
    setAttachments([]);
    setAttError(null);
    setPdam(PDAM_CLIENTS[0]);
    setAppKey(resolveDefaultApp());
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

  const handleUnlockFloor = async () => {
    if (!onUnlockFloor || !floorKeyInput.trim() || floorUnlockBusy) return;
    setFloorUnlockErr(null);
    setFloorUnlockBusy(true);
    try {
      const res = await onUnlockFloor(targetFloorNum, floorKeyInput, floorOperatorInput.trim() || undefined);
      if (res.ok) setFloorKeyInput('');
      else setFloorUnlockErr(res.error || `Key Lantai ${targetFloorNum} tidak valid.`);
    } finally {
      setFloorUnlockBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !pdam || !appKey || actionBlocked || attUploading) return;
    onCreateTicket({
      source: 'amora',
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
    resetForm();
    onClose();
  };

  return (
    <div
      className="ko-create-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Buat Task Baru"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="ko-create-modal" onClick={(e) => e.stopPropagation()}>
        <header className="ko-create-head">
          <div className="ko-cmt-head-title">
            <h3>
              <IconLabel icon="plus" size={16} gap={8}>Buat Task Baru</IconLabel>
            </h3>
            <small>Tambahkan task ke Kanban Board &amp; alur eksekusi AI</small>
          </div>
          <button type="button" className="ko-kanban-close-btn" onClick={onClose}>
            <span className="ko-btn-ico" aria-hidden="true">
              <AppIcon name="close" size={14} />
            </span>
            <span>Tutup</span>
          </button>
        </header>

        <form className="ko-sim-form ko-amora-form ko-create-form" onSubmit={submit}>
          {floorKeyLocked && (
            <div className="ko-floor-auth locked" style={{ marginBottom: 4 }}>
              <div className="ko-floor-auth-head">
                <b>
                  <IconLabel icon="key" size={14}>Kunci Akses Lantai {targetFloorNum} Diperlukan</IconLabel>
                </b>
              </div>
              <small>
                Masukkan Key Lantai {targetFloorNum} untuk membuat task &amp; mengunggah lampiran di lantai ini.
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
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleUnlockFloor();
                    }
                  }}
                  placeholder={`Key Lantai ${targetFloorNum}...`}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  disabled={floorUnlockBusy || !floorKeyInput.trim()}
                  onClick={() => void handleUnlockFloor()}
                >
                  {floorUnlockBusy ? (
                    <AppIcon name="loader" size={14} />
                  ) : (
                    <IconLabel icon="unlock" size={14}>{`Buka Lt. ${targetFloorNum}`}</IconLabel>
                  )}
                </button>
              </div>
              <AutoNotice variant="error" message={floorUnlockErr} onDone={() => setFloorUnlockErr(null)} />
            </div>
          )}

          {aiLocked && (
            <div className="ko-sim-gov warn" style={{ margin: 0 }}>
              <div>
                <b>
                  <IconLabel icon="lock" size={14}>Akun Antigravity Belum Login</IconLabel>
                </b>
                <small>Login akun Antigravity di menu Setting sebelum membuat atau mengeksekusi task.</small>
              </div>
            </div>
          )}

          <div className="ko-amora-head">
            <input
              type="text"
              className="ko-amora-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task name"
              autoFocus
              required
            />
          </div>

          <div className="ko-amora-subtabs" role="tablist" aria-label="Bagian Form Task">
            <button type="button" role="tab" aria-selected={subTab === 'details'} onClick={() => setSubTab('details')}>
              Details
            </button>
            <button type="button" role="tab" aria-selected={subTab === 'checklist'} onClick={() => setSubTab('checklist')}>
              Checklist{checklist.length > 0 ? ` (${checklist.length})` : ''}
            </button>
          </div>

          {subTab === 'details' ? (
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
                <IconLabel icon="paperclip" size={14}>
                  {attUploading
                    ? 'Mengunggah lampiran...'
                    : attachments.length > 0
                      ? `Tambah lampiran lain (${attachments.length} terunggah)`
                      : 'Choose files to attach (PDF, Word, Excel, Gambar, Teks)'}
                </IconLabel>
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
              <AutoNotice variant="error" message={attError} onDone={() => setAttError(null)} />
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
                      <AppIcon name="file" size={12} />
                      <span>
                        {att.name}
                        {typeof att.size === 'number' ? ` (${Math.max(1, Math.round(att.size / 1024))} KB)` : ''}
                      </span>
                      <AppIcon name="close" size={11} />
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
                  <IconLabel icon="plus" size={13}>Tambah</IconLabel>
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
                        aria-label="Hapus item"
                      >
                        <AppIcon name="close" size={12} />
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
                resetForm();
                onClose();
              }}
            >
              Cancel
            </button>
            <button type="submit" className="ko-sim-primary" disabled={actionBlocked || attUploading || !title.trim() || !pdam || !appKey}>
              {aiLocked ? (
                <IconLabel icon="lock" size={14}>Login Akun Dulu</IconLabel>
              ) : floorKeyLocked ? (
                <IconLabel icon="key" size={14}>{`Kunci Lt. ${targetFloorNum}`}</IconLabel>
              ) : attUploading ? (
                <IconLabel icon="loader" size={14}>Mengunggah...</IconLabel>
              ) : (
                'Create Task'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
