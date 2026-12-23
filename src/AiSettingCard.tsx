import { useEffect, useRef, useState } from 'react';
import AutoNotice from './AutoNotice';
import { useConfirm } from './ConfirmDialog';

export interface AiModelOption {
  id: string;
  name: string;
}

export interface AiQuotaRow {
  group: string;
  window: string;
  remainingPct: number;
  resetAt: string | null;
}

export interface AiDailyUsage {
  date: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  runs: number;
}

export interface AiTaskUsage {
  entryKey?: string;
  date?: string;
  ticketId: string;
  title: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  runs: number;
  updatedAt: string;
}

export interface AiDateHistoryEntry {
  daily: AiDailyUsage;
  tasks: AiTaskUsage[];
}

export interface AiAccountStatus {
  signedIn: boolean;
  email: string | null;
  provider: string | null;
  raw?: string;
  checkedAt?: string | null;
}

export interface AiLoginSession {
  active: boolean;
  status: 'idle' | 'waiting' | 'success' | 'error';
  mode: 'browser' | 'no-browser' | null;
  authUrl: string | null;
  message: string | null;
  updatedAt: string | null;
}

export interface AiPoolAccount {
  id: string;
  label: string;
  kind: 'antigravity_oauth' | 'custom_cli';
  email: string | null;
  preferredModel?: string;
  customBin?: string;
  priority: number;
  enabled: boolean;
  status: 'ready' | 'cooldown' | 'exhausted' | 'needs_login';
  cooldownUntil: string | null;
  groupCooldowns?: Record<string, string>;
  lastError: string | null;
  lastUsedAt: string | null;
  hasSecret?: boolean;
  secretMask?: string;
}

export interface AiAutoSwapConfig {
  enabled: boolean;
  minQuotaPct: number;
  cooldownMinutes: number;
  allowCrossGroupModelSwap: boolean;
}

export interface AiSettingsState {
  model: string;
  fastModel?: string;
  executionSpeed?: 'auto' | 'fast' | 'full';
  tokenBudget: number;
  headlessServer?: boolean;
  today?: string;
  availableDates?: string[];
  daily: AiDailyUsage;
  remainingTokens: number;
  tasks: AiTaskUsage[];
  historyByDate?: Record<string, AiDateHistoryEntry>;
  account?: AiAccountStatus;
  accounts?: AiPoolAccount[];
  activeAccountId?: string | null;
  autoSwap?: AiAutoSwapConfig;
  loginSession?: AiLoginSession;
  quota: AiQuotaRow[];
  quotaUpdatedAt: string | null;
}

export interface AiLiveTokenUsage {
  input_tokens?: number;
  output_tokens?: number;
  thinking_tokens?: number;
  cache_read_tokens?: number;
  total_tokens?: number;
}

interface Props {
  open: boolean;
  ai: AiSettingsState | null;
  models: AiModelOption[];
  liveTicketId?: string | null;
  liveTicketTitle?: string | null;
  liveUsage?: AiLiveTokenUsage | null;
  busy?: boolean;
  notice?: string | null;
  onClearNotice?: () => void;
  onRefreshQuota: () => void;
  onLoginAccount: (opts: { mode: 'browser' | 'no-browser'; switchAccount?: boolean }) => void;
  onSubmitLoginCode: (code: string) => void;
  onCancelLogin: () => void;
  onLogoutAccount: () => void;
  onSaveAccount?: (payload: {
    label: string;
    kind: 'antigravity_oauth' | 'custom_cli';
    email?: string;
    customBin?: string;
    apiKey?: string;
    preferredModel?: string;
    priority?: number;
  }) => void;
  onActivateAccount?: (id: string, mode?: 'browser' | 'no-browser') => void;
  onDeleteAccount?: (id: string) => void;
  onUpdateAutoSwap?: (patch: Partial<AiAutoSwapConfig>) => void;
  onSaveSettings: (patch: {
    model?: string;
    fastModel?: string;
    executionSpeed?: 'auto' | 'fast' | 'full';
    tokenBudget?: number;
    resetUsage?: boolean;
    resetDate?: string;
  }) => void;
}

const fmt = (n: number | undefined) => Number(n || 0).toLocaleString('id-ID');

function fmtCountdown(iso: string | null, nowMs: number) {
  if (!iso) return '';
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return '';
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  if (diffSec === 0) return 'Segera reset';
  const days = Math.floor(diffSec / 86400);
  const hrs = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (days > 0) return `${days}h ${hrs}j ${mins}m`;
  if (hrs > 0) return `${hrs}j ${mins}m ${secs}d`;
  return `${mins}m ${secs}d`;
}

function fmtSyncedAgo(iso: string | null, nowMs: number) {
  if (!iso) return 'Menyinkronkan...';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Realtime';
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (sec < 3) return 'Baru saja';
  return `${sec} dtk lalu`;
}

function fmtTimeWib(iso: string | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function AiSettingCard({
  open,
  ai,
  models,
  liveTicketId,
  liveTicketTitle,
  liveUsage,
  busy,
  notice,
  onClearNotice,
  onRefreshQuota,
  onLoginAccount,
  onSubmitLoginCode,
  onCancelLogin,
  onLogoutAccount,
  onSaveAccount,
  onActivateAccount,
  onDeleteAccount,
  onUpdateAutoSwap,
  onSaveSettings,
}: Props) {
  const confirm = useConfirm();
  const [budgetDraft, setBudgetDraft] = useState(String(ai?.tokenBudget ?? 1_000_000));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [authCodeDraft, setAuthCodeDraft] = useState('');
  const [poolFormOpen, setPoolFormOpen] = useState(false);
  const [accLabel, setAccLabel] = useState('');
  const [accKind, setAccKind] = useState<'antigravity_oauth' | 'custom_cli'>('antigravity_oauth');
  const [accEmail, setAccEmail] = useState('');
  const [accCustomBin, setAccCustomBin] = useState('');
  const [accApiKey, setAccApiKey] = useState('');
  const [accPrefModel, setAccPrefModel] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const budgetEditing = useRef(false);
  const lastOpenedAuthUrlRef = useRef<string | null>(null);

  const todayDate = ai?.today || ai?.daily?.date || '';
  const availableDates = ai?.availableDates && ai.availableDates.length > 0 ? ai.availableDates : todayDate ? [todayDate] : [];
  const viewDate = selectedDate && availableDates.includes(selectedDate) ? selectedDate : todayDate;

  useEffect(() => {
    if (ai?.tokenBudget && !budgetEditing.current) {
      setBudgetDraft(String(ai.tokenBudget));
    }
  }, [ai?.tokenBudget]);

  useEffect(() => {
    if (!open) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  const loginSession = ai?.loginSession;

  useEffect(() => {
    const url = open && loginSession?.active ? loginSession.authUrl : null;
    if (!url) {
      lastOpenedAuthUrlRef.current = null;
      return;
    }
    if (lastOpenedAuthUrlRef.current !== url) {
      lastOpenedAuthUrlRef.current = url;
      try {
        window.open(url, '_blank', 'noopener,noreferrer');
      } catch {
        /* fallback klik manual tautan Google di panel */
      }
    }
  }, [open, loginSession?.active, loginSession?.authUrl]);

  if (!open) return null;

  const modelVal = ai?.model ?? '';
  const fastModelVal = ai?.fastModel ?? 'auto';
  const speedVal = ai?.executionSpeed ?? 'auto';
  const budget = ai?.tokenBudget ?? 1_000_000;
  const daily = ai?.daily;
  const liveIn = liveUsage?.input_tokens ?? 0;
  const liveOut = liveUsage?.output_tokens ?? 0;
  const liveThink = liveUsage?.thinking_tokens ?? 0;
  const liveCache = liveUsage?.cache_read_tokens ?? 0;
  const liveTot = liveUsage?.total_tokens ?? (liveIn + liveOut + liveThink);

  const isViewingToday = !viewDate || viewDate === todayDate;
  const dateEntry = viewDate && ai?.historyByDate?.[viewDate];
  const viewDaily = dateEntry ? dateEntry.daily : daily;
  const tasks = dateEntry ? dateEntry.tasks : (ai?.tasks ?? []);

  const addLive = isViewingToday ? liveTot : 0;
  const addLiveIn = isViewingToday ? liveIn : 0;
  const addLiveOut = isViewingToday ? liveOut : 0;
  const addLiveThink = isViewingToday ? liveThink : 0;
  const addLiveCache = isViewingToday ? liveCache : 0;

  const usedToday = (daily?.totalTokens ?? 0) + liveTot;
  const remaining = Math.max(0, budget - usedToday);
  const remainPct = budget > 0 ? Math.max(0, Math.min(100, Math.round((remaining / budget) * 100))) : 0;
  const viewUsedTotal = (viewDaily?.totalTokens ?? 0) + addLive;

  const matchesLiveTask = (tk: AiTaskUsage) => {
    if (!isViewingToday || !liveTicketId || liveTot <= 0) return false;
    if (tk.ticketId !== liveTicketId) return false;
    if (liveTicketTitle && tk.title) return tk.title.trim().toLowerCase() === liveTicketTitle.trim().toLowerCase();
    return true;
  };
  const hasLiveTaskRow = tasks.some(matchesLiveTask);
  const totalTaskCount = tasks.length + (isViewingToday && liveTicketId && liveTot > 0 && !hasLiveTaskRow ? 1 : 0);
  const quota = ai?.quota ?? [];
  const account = ai?.account;
  const accounts = ai?.accounts ?? [];
  const activeAccountId = ai?.activeAccountId ?? null;
  const autoSwap = ai?.autoSwap ?? { enabled: true, minQuotaPct: 5, cooldownMinutes: 15, allowCrossGroupModelSwap: true };
  const isAccountReady = Boolean(account?.signedIn) && !loginSession?.active;
  const isRemoteAccess =
    Boolean(ai?.headlessServer) ||
    (typeof window !== 'undefined' && !['localhost', '127.0.0.1', '::1'].includes(window.location.hostname));

  return (
    <section className="ko-sim ko-sim-panel ko-ai-card" aria-label="Pengaturan AI dan Token">
      <div className="ko-sim-head">
        <div>
          <b>Setting AI</b>
          <small>
            <span className="ko-ai-live-dot" aria-hidden="true" style={!isAccountReady ? { background: '#f87171', boxShadow: 'none', animation: 'none' } : undefined} />
            {isAccountReady ? `Realtime · ${fmtSyncedAgo(ai?.quotaUpdatedAt ?? null, nowTick)}` : 'Belum Login / Terkunci'}
          </small>
        </div>
        <div className="ko-sim-head-acts">
          <button type="button" disabled={busy || !isAccountReady} onClick={onRefreshQuota} title="Sinkronkan akun, model & kuota sekarang">
            {busy ? '⏳' : '↻ Sync'}
          </button>
        </div>
      </div>

      <div className="ko-sim-body ko-ai-body">
      <AutoNotice as="small" className="ko-sim-notice" message={notice} onDone={onClearNotice} />

      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Akun Antigravity</b>
          <span className={`ko-sim-badge ${account?.signedIn ? 'ok' : 'warn'}`}>
            {account?.signedIn ? 'Terhubung' : 'Belum Login'}
          </span>
        </div>

        {account?.signedIn ? (
          <div className="ko-ai-acct-box">
            <div className="ko-ai-acct-info">
              <b>👤 {account.email || 'Akun Aktif'}</b>
              {account.provider && <small>{account.provider}</small>}
            </div>
            <div className="ko-ai-acct-btns">
              {isRemoteAccess ? (
                <button
                  type="button"
                  className="ko-sim-primary"
                  disabled={busy || loginSession?.active}
                  onClick={() => onLoginAccount({ mode: 'no-browser', switchAccount: true })}
                  title="Server berjalan di VPS headless — membuka tautan OAuth Google & input kode"
                >
                  ↻ Ganti Akun OAuth (Link &amp; Kode)
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="ko-sim-primary"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'browser', switchAccount: true })}
                  >
                    ↻ Ganti Akun (Browser)
                  </button>
                  <button
                    type="button"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'no-browser', switchAccount: true })}
                    title="Cocok untuk server / VPS tanpa browser lokal"
                  >
                    🔐 Kode / VPS
                  </button>
                </>
              )}
              <button
                type="button"
                className="warn"
                disabled={busy || loginSession?.active}
                onClick={onLogoutAccount}
              >
                Keluar
              </button>
            </div>
          </div>
        ) : (
          <div className="ko-ai-acct-box">
            <small>
              {isRemoteAccess
                ? 'Server berjalan di VPS/remote: login memakai tautan OAuth Google di browser Anda lalu tempel kode otorisasinya.'
                : 'Belum ada akun Google Antigravity yang aktif. Login untuk menjalankan eksekusi AI & membaca kuota.'}
            </small>
            <div className="ko-ai-acct-btns">
              {isRemoteAccess ? (
                <button
                  type="button"
                  className="ko-sim-primary"
                  disabled={busy || loginSession?.active}
                  onClick={() => onLoginAccount({ mode: 'no-browser', switchAccount: false })}
                >
                  🔐 Login OAuth (Link &amp; Kode)
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="ko-sim-primary"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'browser', switchAccount: false })}
                  >
                    🔑 Login Browser
                  </button>
                  <button
                    type="button"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'no-browser', switchAccount: false })}
                  >
                    🔐 Login Kode (VPS)
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {loginSession?.active && (
          <div className="ko-ai-login-flow">
            <div className="ko-ai-login-head">
              <b>{loginSession.mode === 'no-browser' ? '⏳ Menunggu Kode Otorisasi' : '⏳ Menunggu Login di Browser'}</b>
              <button type="button" onClick={onCancelLogin} disabled={busy}>
                Batal
              </button>
            </div>
            {loginSession.message && <small>{loginSession.message}</small>}
            {loginSession.authUrl && (
              <>
                <a className="ko-ai-auth-link" href={loginSession.authUrl} target="_blank" rel="noreferrer">
                  🔗 Buka Halaman Login Google →
                </a>
                <form
                  className="ko-ai-budget-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!authCodeDraft.trim() || busy) return;
                    onSubmitLoginCode(authCodeDraft.trim());
                    setAuthCodeDraft('');
                  }}
                >
                  <input
                    type="text"
                    value={authCodeDraft}
                    onChange={(e) => setAuthCodeDraft(e.target.value)}
                    placeholder="Tempel kode otorisasi dari Google..."
                    aria-label="Kode otorisasi login Antigravity"
                  />
                  <button type="submit" disabled={busy || !authCodeDraft.trim()}>
                    Kirim
                  </button>
                </form>
              </>
            )}
          </div>
        )}

        <AutoNotice
          as="small"
          className="ko-ai-login-err"
          durationMs={6000}
          message={!loginSession?.active && loginSession?.status === 'error' && loginSession.message ? `⚠ ${loginSession.message}` : null}
        />
      </div>

      {(onSaveAccount || accounts.length > 0) && (
        <div className="ko-sim-card">
          <div className="ko-sim-card-top">
            <b>Pool Multi-Akun &amp; Auto-Swap</b>
            <span className={`ko-sim-badge ${autoSwap.enabled ? 'ok' : ''}`}>
              {autoSwap.enabled ? `Auto · ≤${autoSwap.minQuotaPct}%` : 'Manual'}
            </span>
          </div>

          {onUpdateAutoSwap && (
            <div className="ko-ai-swap-opts">
              <label className="ko-ai-swap-chk">
                <input
                  type="checkbox"
                  checked={autoSwap.enabled}
                  disabled={busy}
                  onChange={(e) => onUpdateAutoSwap({ enabled: e.target.checked })}
                />
                <span>Aktifkan Auto-Swap saat 429 / kuota habis</span>
              </label>
              <label className="ko-ai-swap-chk">
                <input
                  type="checkbox"
                  checked={autoSwap.allowCrossGroupModelSwap}
                  disabled={busy || !autoSwap.enabled}
                  onChange={(e) => onUpdateAutoSwap({ allowCrossGroupModelSwap: e.target.checked })}
                />
                <span>Swap grup kuota (Gemini ↔ Claude/GPT) tanpa putus</span>
              </label>
              <div className="ko-ai-swap-num">
                <label>
                  <span>Batas kuota swap (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    value={autoSwap.minQuotaPct}
                    disabled={busy}
                    onChange={(e) => onUpdateAutoSwap({ minQuotaPct: Number(e.target.value) || 0 })}
                  />
                </label>
                <button type="button" className="ko-ai-pool-add-btn" onClick={() => setPoolFormOpen((o) => !o)} disabled={busy}>
                  {poolFormOpen ? '✕ Batal' : '+ Tambah Cadangan'}
                </button>
              </div>
            </div>
          )}

          {poolFormOpen && onSaveAccount && (
            <form
              className="ko-ai-pool-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!accLabel.trim() || busy) return;
                onSaveAccount({
                  label: accLabel.trim(),
                  kind: accKind,
                  email: accKind === 'antigravity_oauth' ? accEmail.trim() : undefined,
                  customBin: accKind === 'custom_cli' ? accCustomBin.trim() : undefined,
                  apiKey: accKind === 'custom_cli' && accApiKey.trim() ? accApiKey.trim() : undefined,
                  preferredModel: accPrefModel.trim() || undefined,
                });
                setAccLabel('');
                setAccEmail('');
                setAccCustomBin('');
                setAccApiKey('');
                setAccPrefModel('');
                setPoolFormOpen(false);
              }}
            >
              <input
                type="text"
                placeholder="Label profil (mis. Akun Cadangan 2)"
                value={accLabel}
                onChange={(e) => setAccLabel(e.target.value)}
                required
              />
              <select value={accKind} onChange={(e) => setAccKind(e.target.value as 'antigravity_oauth' | 'custom_cli')}>
                <option value="antigravity_oauth">Akun OAuth Antigravity (Google)</option>
                <option value="custom_cli">CLI Cadangan Custom (Wrapper / Biner Lain)</option>
              </select>
              {accKind === 'antigravity_oauth' ? (
                <input
                  type="email"
                  placeholder="Email Google cadangan..."
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  required
                />
              ) : (
                <>
                  <input
                    type="text"
                    placeholder="Path executable / command CLI..."
                    value={accCustomBin}
                    onChange={(e) => setAccCustomBin(e.target.value)}
                    required
                  />
                  <input
                    type="password"
                    placeholder="API Key opsional (dienkripsi AES-256-GCM)"
                    value={accApiKey}
                    onChange={(e) => setAccApiKey(e.target.value)}
                  />
                </>
              )}
              <input
                type="text"
                placeholder="Model preferensi opsional (mis. claude-sonnet-5-5-medium)"
                value={accPrefModel}
                onChange={(e) => setAccPrefModel(e.target.value)}
              />
              <button type="submit" className="ko-sim-primary" disabled={busy || !accLabel.trim()}>
                ✓ Simpan Profil Cadangan
              </button>
            </form>
          )}

          {accounts.length > 0 && (
            <ul className="ko-ai-pool-list">
              {accounts.map((item) => {
                const isActive = item.id === activeAccountId;
                const coolTxt = item.cooldownUntil ? fmtCountdown(item.cooldownUntil, nowTick) : '';
                const gCools = Object.entries(item.groupCooldowns || {})
                  .map(([gk, iso]) => {
                    const left = fmtCountdown(iso, nowTick);
                    return left ? `${gk}: ${left}` : '';
                  })
                  .filter(Boolean);
                return (
                  <li key={item.id} className={isActive ? 'is-active' : ''}>
                    <div className="ko-ai-pool-top">
                      <div>
                        <b>{item.label}</b>
                        <small>
                          {item.kind === 'custom_cli' ? `CLI · ${item.customBin}` : `OAuth · ${item.email || '-'}`}
                          {item.secretMask ? ` · Key ${item.secretMask}` : ''}
                        </small>
                      </div>
                      <span className={`ko-sim-badge ${item.status === 'ready' ? (isActive ? 'ok' : '') : 'warn'}`}>
                        {isActive ? 'Aktif' : item.status === 'cooldown' ? `Cooldown ${coolTxt}` : item.status === 'needs_login' ? 'Perlu Login' : 'Siap'}
                      </span>
                    </div>
                    {gCools.length > 0 && <small className="ko-ai-pool-warn">Limit grup: {gCools.join(' · ')}</small>}
                    {item.lastError && <small className="ko-ai-pool-warn">⚠ {item.lastError}</small>}
                    <div className="ko-ai-pool-btns">
                      {onActivateAccount && (
                        <button
                          type="button"
                          disabled={busy || loginSession?.active}
                          onClick={() => onActivateAccount(item.id, item.kind === 'antigravity_oauth' ? 'no-browser' : undefined)}
                        >
                          {item.kind === 'antigravity_oauth' && item.email && account?.email?.toLowerCase() !== item.email.toLowerCase()
                            ? '🔄 Swap & Login'
                            : isActive
                              ? '✓ Dipakai'
                              : '▶ Pakai'}
                        </button>
                      )}
                      {onDeleteAccount && accounts.length > 1 && (
                        <button
                          type="button"
                          className="warn"
                          disabled={busy}
                          onClick={async () => {
                            const ok = await confirm({
                              title: `Hapus Profil Akun "${item.label || item.id}"?`,
                              message: 'Profil akun ini akan dihapus dari daftar pool multi-akun.',
                              confirmLabel: 'Ya, Hapus Profil',
                            });
                            if (!ok) return;
                            onDeleteAccount(item.id);
                          }}
                          title="Hapus profil"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {!isAccountReady ? (
        <div className="ko-sim-card">
          <div className="ko-sim-card-top">
            <b>Setting AI Kosong</b>
            <span className="ko-sim-badge warn">Terkunci</span>
          </div>
          <small>
            Seluruh informasi Model, Sisa Token &amp; Kuota, serta Pengeluaran Token dikosongkan. Maintenance PDAM dan Cek Anomali tidak dapat dilakukan sampai akun Antigravity login kembali.
          </small>
        </div>
      ) : (
        <>
      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Model AI Antigravity</b>
          <span className="ko-sim-badge ok">{modelVal ? modelVal : 'Default CLI'}</span>
        </div>
        <label className="ko-ai-field">
          <span>Pilih model untuk eksekusi task</span>
          <select
            value={modelVal}
            disabled={busy}
            onChange={(e) => onSaveSettings({ model: e.target.value })}
          >
            <option value="">Default CLI (Otomatis)</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className="ko-ai-field">
          <span>Mode kecepatan eksekusi</span>
          <select
            value={speedVal}
            disabled={busy}
            onChange={(e) => onSaveSettings({ executionSpeed: e.target.value as 'auto' | 'fast' | 'full' })}
          >
            <option value="auto">Otomatis (Cepat untuk task ringan · Standar untuk fitur/DB)</option>
            <option value="fast">Selalu Cepat (Fast-Track · Hemat Token)</option>
            <option value="full">Standar Lengkap (Cek Penuh &amp; MCP DB)</option>
          </select>
        </label>
        <label className="ko-ai-field">
          <span>Model task ringan (Fast-Track)</span>
          <select
            value={fastModelVal}
            disabled={busy}
            onChange={(e) => onSaveSettings({ fastModel: e.target.value })}
          >
            <option value="auto">Otomatis Model Cepat (Low / Flash)</option>
            {models.map((m) => (
              <option key={`fast-${m.id}`} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Sisa Token &amp; Kuota Akun</b>
          <span className={`ko-sim-badge ${remainPct <= 15 ? 'warn' : 'ok'}`}>Live · {remainPct}%</span>
        </div>
        <div className="ko-ai-meter">
          <div className="ko-ai-meter-row">
            <span>Sisa Limit Harian</span>
            <b>
              {fmt(remaining)} / {fmt(budget)}
            </b>
          </div>
          <div className="ko-ai-bar" aria-hidden="true">
            <span style={{ width: `${remainPct}%`, background: remainPct <= 15 ? '#f87171' : '#4ade80' }} />
          </div>
        </div>

        <form
          className="ko-ai-budget-form"
          onSubmit={(e) => {
            e.preventDefault();
            const num = Number(String(budgetDraft).replace(/[^\d]/g, ''));
            if (Number.isFinite(num) && num >= 1) {
              budgetEditing.current = false;
              onSaveSettings({ tokenBudget: num });
            }
          }}
        >
          <input
            type="number"
            min={1}
            step={1}
            value={budgetDraft}
            onFocus={() => {
              budgetEditing.current = true;
            }}
            onBlur={() => {
              budgetEditing.current = false;
            }}
            onChange={(e) => setBudgetDraft(e.target.value)}
            aria-label="Target batas token harian"
          />
          <button type="submit" disabled={busy}>
            Simpan Limit
          </button>
        </form>

        {quota.length > 0 && (
          <div className="ko-ai-quota-list">
            {quota.map((q, i) => (
              <div key={i} className="ko-ai-quota-item">
                <div className="ko-ai-meter-row">
                  <span>
                    {q.group} · <small>{q.window.replace(' Limit Remaining', '')}</small>
                  </span>
                  <b>{q.remainingPct}%</b>
                </div>
                <div className="ko-ai-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.max(0, Math.min(100, q.remainingPct))}%`,
                      background: q.remainingPct <= 20 ? '#f87171' : q.remainingPct <= 50 ? '#fbbf24' : '#38bdf8',
                    }}
                  />
                </div>
                {q.resetAt && <small>Reset dalam {fmtCountdown(q.resetAt, nowTick)}</small>}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Pengeluaran Token Harian</b>
          {availableDates.length > 1 ? (
            <select
              className="ko-ai-date-select"
              value={viewDate}
              aria-label="Pilih tanggal pengeluaran token"
              onChange={(e) => setSelectedDate(e.target.value)}
            >
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  {d === todayDate ? `${d} (Hari Ini)` : d}
                </option>
              ))}
            </select>
          ) : (
            <span className="ko-sim-badge">{viewDaily?.date ?? '-'} · {viewDaily?.runs ?? 0}x run</span>
          )}
        </div>
        <div className="ko-ai-daily-total">
          <b>{fmt(viewUsedTotal)}</b>
          <span>
            token {isViewingToday ? 'hari ini' : `pada ${viewDate}`} ({tasks.length} task · {viewDaily?.runs ?? 0}x run)
            {addLive > 0 ? ` (+${fmt(addLive)} berjalan)` : ''}
          </span>
        </div>
        <div className="ko-ai-breakdown">
          <div>
            <b>{fmt((viewDaily?.inputTokens ?? 0) + addLiveIn)}</b>
            <span>Input</span>
          </div>
          <div>
            <b>{fmt((viewDaily?.outputTokens ?? 0) + addLiveOut)}</b>
            <span>Output</span>
          </div>
          <div>
            <b>{fmt((viewDaily?.thinkingTokens ?? 0) + addLiveThink)}</b>
            <span>Thinking</span>
          </div>
          <div>
            <b>{fmt((viewDaily?.cacheReadTokens ?? 0) + addLiveCache)}</b>
            <span>Cache</span>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            const dateText = isViewingToday ? 'Hari Ini' : viewDate;
            const ok = await confirm({
              title: `Reset Hitungan Token ${dateText}?`,
              message: `Total penggunaan (${fmt(viewUsedTotal)} token) dan daftar pengeluaran per task pada ${dateText} akan dihapus permanen.`,
              confirmLabel: 'Ya, Reset Hitungan',
            });
            if (!ok) return;
            onSaveSettings({ resetUsage: true, resetDate: viewDate || undefined });
          }}
          disabled={busy || (viewUsedTotal === 0 && tasks.length === 0)}
        >
          Reset Hitungan {isViewingToday ? 'Hari Ini' : viewDate}
        </button>
      </div>

      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Pengeluaran Token per Task</b>
          <span className="ko-sim-badge">{totalTaskCount} task · {viewDate || '-'}</span>
        </div>
        {totalTaskCount > 0 ? (
          <ul className="ko-ai-task-list">
            {isViewingToday && liveTicketId && liveTot > 0 && !hasLiveTaskRow && (
              <li>
                <div className="ko-ai-task-top">
                  <b>{liveTicketId} (Live)</b>
                  <span className="ko-sim-badge">{fmt(liveTot)} token</span>
                </div>
                {liveTicketTitle && <p>{liveTicketTitle}</p>}
                <small>
                  Sedang berjalan · In {fmt(liveIn)} / Out {fmt(liveOut)} / Think {fmt(liveThink)} / Cache {fmt(liveCache)}
                </small>
              </li>
            )}
            {tasks.map((tk, idx) => {
              const isLiveRow = matchesLiveTask(tk);
              const extra = isLiveRow ? liveTot : 0;
              const tStamp = fmtTimeWib(tk.updatedAt);
              return (
                <li key={tk.entryKey || `${tk.ticketId}-${idx}`}>
                  <div className="ko-ai-task-top">
                    <b>{tk.ticketId}{extra > 0 ? ' (Live)' : ''}</b>
                    <span className="ko-sim-badge ok">{fmt(tk.totalTokens + extra)} token</span>
                  </div>
                  <p>{tk.title}</p>
                  <small>
                    {tk.model} · {tk.runs}x{tStamp ? ` · ${tStamp} WIB` : ''} · In {fmt(tk.inputTokens + (extra ? liveIn : 0))} / Out{' '}
                    {fmt(tk.outputTokens + (extra ? liveOut : 0))} / Think {fmt(tk.thinkingTokens + (extra ? liveThink : 0))} / Cache{' '}
                    {fmt(tk.cacheReadTokens + (extra ? liveCache : 0))}
                  </small>
                </li>
              );
            })}
          </ul>
        ) : (
          <small>
            Belum ada pemakaian token per task {isViewingToday ? 'hari ini' : `pada ${viewDate}`}. Klik ▶ Eksekusi pada task untuk mencatat token.
          </small>
        )}
      </div>
        </>
      )}
      </div>
    </section>
  );
}
