import { useRef, useState } from 'react';
import AutoNotice from './AutoNotice';
import { APP_CATALOG } from './workflow';

export interface CustomSkillItem {
  id: string;
  name: string;
  description: string;
  content: string;
  appKeys: string[];
  roles: string[];
  enabled: boolean;
  priority: number;
  fastTrackIncluded: boolean;
  file: string;
  createdAt: string;
  updatedAt: string;
}

export interface SkillsSummary {
  total: number;
  activeCount: number;
  fastCount: number;
}

export interface SkillFormPayload {
  id?: string;
  name: string;
  description: string;
  content: string;
  appKeys: string[];
  roles: string[];
  enabled: boolean;
  priority: number;
  fastTrackIncluded: boolean;
}

interface Props {
  skills: CustomSkillItem[];
  workerOnline?: boolean;
  busy?: boolean;
  notice?: string | null;
  onClearNotice?: () => void;
  onRefresh: () => void;
  onSaveSkill: (payload: SkillFormPayload, isEdit: boolean) => Promise<boolean> | boolean;
  onToggleSkill: (id: string, enabled: boolean) => void;
  onDeleteSkill: (id: string) => void;
}

const slugify = (raw: string) =>
  raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '');

export default function SkillsTab({
  skills,
  workerOnline = false,
  busy = false,
  notice = null,
  onClearNotice,
  onRefresh,
  onSaveSkill,
  onToggleSkill,
  onDeleteSkill,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [idDraft, setIdDraft] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [appTarget, setAppTarget] = useState('all');
  const [roleTarget, setRoleTarget] = useState('all');
  const [priorityDraft, setPriorityDraft] = useState('100');
  const [enabledDraft, setEnabledDraft] = useState(true);
  const [fastDraft, setFastDraft] = useState(false);
  const [contentDraft, setContentDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeCount = skills.filter((s) => s.enabled).length;

  const openCreate = () => {
    setEditingId(null);
    setIdDraft('');
    setIdTouched(false);
    setNameDraft('');
    setDescDraft('');
    setAppTarget('all');
    setRoleTarget('all');
    setPriorityDraft('100');
    setEnabledDraft(true);
    setFastDraft(false);
    setContentDraft('');
    setFormOpen(true);
  };

  const openEdit = (sk: CustomSkillItem) => {
    setEditingId(sk.id);
    setIdDraft(sk.id);
    setIdTouched(true);
    setNameDraft(sk.name);
    setDescDraft(sk.description);
    setAppTarget(sk.appKeys[0] || 'all');
    setRoleTarget(sk.roles[0] || 'all');
    setPriorityDraft(String(sk.priority ?? 100));
    setEnabledDraft(sk.enabled);
    setFastDraft(sk.fastTrackIncluded);
    setContentDraft(sk.content);
    setFormOpen(true);
  };

  const handleImportMd = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const baseName = file.name.replace(/\.(md|txt)$/i, '');
      const cleanId = slugify(baseName);
      if (!formOpen) openCreate();
      if (!editingId && cleanId) {
        setIdDraft(cleanId);
        setIdTouched(true);
      }
      if (!nameDraft.trim()) setNameDraft(baseName);
      setContentDraft(text);
      setFormOpen(true);
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSaveSkill(
      {
        id: editingId || idDraft.trim() || slugify(nameDraft),
        name: nameDraft.trim() || idDraft.trim(),
        description: descDraft.trim(),
        content: contentDraft,
        appKeys: [appTarget || 'all'],
        roles: [roleTarget || 'all'],
        enabled: enabledDraft,
        priority: Number(priorityDraft) || 100,
        fastTrackIncluded: fastDraft,
      },
      Boolean(editingId),
    );
    if (ok) {
      setFormOpen(false);
      setEditingId(null);
    }
  };

  return (
    <div className="ko-sim-body">
      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Skills Manager (skills/)</b>
          <span className={`ko-sim-badge ${activeCount > 0 ? 'ok' : ''}`}>
            {activeCount} aktif · {skills.length} total
          </span>
        </div>
        <small>
          Tambahkan instruksi Markdown (<code>skills/&lt;id&gt;/skills.md</code>). Skill aktif otomatis diprioritaskan ke dalam prompt eksekusi agen AI.
        </small>
        <div className="ko-skill-bar">
          <button type="button" className="ko-sim-primary" disabled={!workerOnline || busy} onClick={openCreate}>
            + Tambah Skill
          </button>
          <button type="button" disabled={!workerOnline || busy} onClick={() => fileInputRef.current?.click()}>
            📥 Import .md
          </button>
          <button type="button" disabled={!workerOnline || busy} onClick={onRefresh} title="Muat ulang daftar skill">
            ↻
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt,text/markdown,text/plain"
            style={{ display: 'none' }}
            onChange={handleImportMd}
          />
        </div>
        {!workerOnline && <small className="ko-sim-notice">Jalankan backend worker (`npm start`) untuk mengelola skill.</small>}
        <AutoNotice as="small" className="ko-sim-notice" message={notice} onDone={onClearNotice} />
      </div>

      {formOpen && (
        <form className="ko-sim-card ko-skill-form" onSubmit={handleSubmit}>
          <div className="ko-sim-card-top">
            <b>{editingId ? `Edit Skill · ${editingId}` : 'Tambah Skill Baru'}</b>
            <button type="button" className="ko-skill-link-btn" onClick={() => setFormOpen(false)}>
              ✕ Batal
            </button>
          </div>
          <div className="ko-sim-row2">
            <label>
              Nama Skill
              <input
                type="text"
                required
                value={nameDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setNameDraft(val);
                  if (!editingId && !idTouched) setIdDraft(slugify(val));
                }}
                placeholder="Mis. Standar Phalcon 5"
              />
            </label>
            <label>
              ID / Folder Skill
              <input
                type="text"
                required
                disabled={Boolean(editingId)}
                value={idDraft}
                onChange={(e) => {
                  setIdTouched(true);
                  setIdDraft(slugify(e.target.value));
                }}
                placeholder="standar-phalcon-5"
              />
            </label>
          </div>
          <label>
            Deskripsi Singkat
            <input
              type="text"
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              placeholder="Ringkasan kapan & untuk apa skill ini dipakai agen..."
            />
          </label>
          <div className="ko-sim-row3">
            <label>
              Target Aplikasi
              <select value={appTarget} onChange={(e) => setAppTarget(e.target.value)}>
                <option value="all">Semua Aplikasi</option>
                {APP_CATALOG.map((a) => (
                  <option key={a.key} value={a.key}>
                    Lt. {a.floor} · {a.nama}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Target Role
              <select value={roleTarget} onChange={(e) => setRoleTarget(e.target.value)}>
                <option value="all">Semua Role</option>
                <option value="pm">PM</option>
                <option value="developer">Developer</option>
                <option value="tester">Tester QA</option>
                <option value="techwriter">Technical Writer</option>
                <option value="anomali">Anomali</option>
              </select>
            </label>
            <label>
              Prioritas
              <input
                type="number"
                min={0}
                max={999}
                value={priorityDraft}
                onChange={(e) => setPriorityDraft(e.target.value)}
              />
            </label>
          </div>
          <div className="ko-skill-checks">
            <label>
              <input type="checkbox" checked={enabledDraft} onChange={(e) => setEnabledDraft(e.target.checked)} />
              <span>Aktifkan skill</span>
            </label>
            <label>
              <input type="checkbox" checked={fastDraft} onChange={(e) => setFastDraft(e.target.checked)} />
              <span>Sertakan di Mode Cepat (Fast-Track)</span>
            </label>
          </div>
          <label>
            Isi Instruksi Skill (<code>skills.md</code>)
            <textarea
              rows={7}
              required
              value={contentDraft}
              onChange={(e) => setContentDraft(e.target.value)}
              placeholder="# Judul Skill&#10;&#10;Tuliskan aturan, checklist, atau standar implementasi di sini..."
            />
          </label>
          <div className="ko-skill-bar">
            <button type="submit" className="ko-sim-primary" disabled={busy || !contentDraft.trim()}>
              {busy ? '⏳ Menyimpan...' : editingId ? '✓ Simpan Perubahan' : '✓ Simpan Skill Baru'}
            </button>
            <button type="button" onClick={() => setFormOpen(false)}>
              Batal
            </button>
          </div>
        </form>
      )}

      {skills.length > 0 ? (
        <div className="ko-skill-list">
          {skills.map((sk) => {
            const appLabel = sk.appKeys.includes('all')
              ? 'Semua App'
              : sk.appKeys.map((k) => APP_CATALOG.find((a) => a.key === k)?.nama ?? k).join(', ');
            const roleLabel = sk.roles.includes('all') ? 'Semua Role' : sk.roles.join(', ');
            return (
              <div key={sk.id} className={`ko-sim-card ko-skill-item${sk.enabled ? '' : ' is-off'}`}>
                <div className="ko-sim-card-top">
                  <b>{sk.name}</b>
                  <span className={`ko-sim-badge ${sk.enabled ? 'ok' : ''}`}>{sk.enabled ? 'Aktif' : 'Nonaktif'}</span>
                </div>
                {sk.description && <p>{sk.description}</p>}
                <div className="ko-sim-meta-row">
                  <code>{sk.file}</code>
                  <span>{appLabel}</span>
                  <span>{roleLabel}</span>
                  <span>Prio {sk.priority}</span>
                  {sk.fastTrackIncluded && <span>⚡ Fast-Track</span>}
                </div>
                <details className="ko-sim-details">
                  <summary>Lihat isi skills.md ({sk.content.length} karakter)</summary>
                  <pre className="ko-sim-md">{sk.content}</pre>
                </details>
                <div className="ko-skill-acts">
                  <button
                    type="button"
                    disabled={!workerOnline || busy}
                    onClick={() => onToggleSkill(sk.id, !sk.enabled)}
                  >
                    {sk.enabled ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button type="button" disabled={!workerOnline || busy} onClick={() => openEdit(sk)}>
                    Edit
                  </button>
                  {confirmDeleteId === sk.id ? (
                    <>
                      <button
                        type="button"
                        className="warn"
                        disabled={!workerOnline || busy}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteSkill(sk.id);
                        }}
                      >
                        Yakin Hapus
                      </button>
                      <button type="button" onClick={() => setConfirmDeleteId(null)}>
                        Batal
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="warn"
                      disabled={!workerOnline || busy}
                      onClick={() => setConfirmDeleteId(sk.id)}
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="ko-sim-card">
          <b>Belum Ada Custom Skill</b>
          <small>Klik <b>+ Tambah Skill</b> atau <b>Import .md</b> di atas untuk menambahkan aturan/skill khusus tim Anda.</small>
        </div>
      )}
    </div>
  );
}
