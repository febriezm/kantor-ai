import { useEffect, useRef, useState } from 'react';
import AutoNotice from './AutoNotice';
import { useConfirm } from './ConfirmDialog';
import type { ConnectionTestResult, FloorAccessState, IntegrationStatus, KnowledgeDoc } from './SimPanel';
import SkillsTab, { type CustomSkillItem, type SkillFormPayload } from './SkillsTab';
import { APP_CATALOG, formatIndoDateInput, formatJakartaTime } from './workflow';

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
  onClose?: () => void;
  ai: AiSettingsState | null;
  models: AiModelOption[];
  liveTicketId?: string | null;
  liveTicketTitle?: string | null;
  liveUsage?: AiLiveTokenUsage | null;
  busy?: boolean;
  notice?: string | null;
  onClearNotice?: () => void;
  workerOnline?: boolean;
  activeFloor?: 1 | 2 | 'all';
  floorAccess?: FloorAccessState | null;
  onUnlockFloor?: (floor: number, key: string, operator?: string) => Promise<{ ok: boolean; error?: string }>;
  onLockFloor?: (floor: number | 'all') => Promise<void> | void;
  integrations?: IntegrationStatus | null;
  knowledgeDocs?: KnowledgeDoc[];
  connectionTest?: ConnectionTestResult | null;
  connectionTestBusy?: boolean;
  onTestConnections?: () => void;
  onSaveAmoraToken?: (floor: 1 | 2, token: string) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
  onSaveGitCredentials?: (
    floor: 1 | 2,
    payload: { username: string; token: string; clear?: boolean },
  ) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
  skills?: CustomSkillItem[];
  skillsBusy?: boolean;
  skillsNotice?: string | null;
  syncNotice?: string | null;
  onClearSkillsNotice?: () => void;
  onClearSyncNotice?: () => void;
  onRefreshSkills?: () => void;
  onSaveSkill?: (payload: SkillFormPayload, isEdit: boolean) => Promise<boolean> | boolean;
  onToggleSkill?: (id: string, enabled: boolean) => void;
  onDeleteSkill?: (id: string) => void;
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
  return formatJakartaTime(iso);
}

export default function AiSettingCard({
  open,
  onClose,
  ai,
  models,
  liveTicketId,
  liveTicketTitle,
  liveUsage,
  busy,
  notice,
  onClearNotice,
  workerOnline = false,
  activeFloor = 1,
  floorAccess = null,
  onUnlockFloor,
  onLockFloor,
  integrations = null,
  knowledgeDocs = [],
  connectionTest = null,
  connectionTestBusy = false,
  onTestConnections,
  onSaveAmoraToken,
  onSaveGitCredentials,
  skills = [],
  skillsBusy = false,
  skillsNotice = null,
  syncNotice = null,
  onClearSkillsNotice,
  onClearSyncNotice,
  onRefreshSkills,
  onSaveSkill,
  onToggleSkill,
  onDeleteSkill,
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
  const [amoraTokenDrafts, setAmoraTokenDrafts] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [amoraTokenBusyFloor, setAmoraTokenBusyFloor] = useState<1 | 2 | null>(null);
  const [gitUserDrafts, setGitUserDrafts] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [gitTokenDrafts, setGitTokenDrafts] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [gitBusyFloor, setGitBusyFloor] = useState<1 | 2 | null>(null);
  const [fkInputs, setFkInputs] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [fkBusy, setFkBusy] = useState<1 | 2 | null>(null);
  const [fkErr, setFkErr] = useState<Record<1 | 2, string | null>>({ 1: null, 2: null });
  const [tab, setTab] = useState<'ai' | 'koneksi' | 'skills' | 'knowledge'>('ai');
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

  const floorApps = activeFloor === 'all' ? APP_CATALOG : APP_CATALOG.filter((a) => a.floor === activeFloor);

  return (
    <section className={`ko-sim ko-sim-panel ko-ai-card${tab === 'knowledge' || tab === 'koneksi' ? ' is-knowledge' : ''}`} aria-label="Setting">
      <div className="ko-sim-head">
        <div>
          <b>Setting</b>
          <small>
            <span className="ko-ai-live-dot" aria-hidden="true" style={!isAccountReady ? { background: '#f87171', boxShadow: 'none', animation: 'none' } : undefined} />
            {isAccountReady ? `Realtime · ${fmtSyncedAgo(ai?.quotaUpdatedAt ?? null, nowTick)}` : 'Belum Login / Terkunci'}
          </small>
        </div>
        <div className="ko-sim-head-acts">
          {tab === 'ai' && (
            <button type="button" disabled={busy || !isAccountReady} onClick={onRefreshQuota} title="Sinkronkan akun, model & kuota sekarang">
              {busy ? '⏳' : '↻ Sync'}
            </button>
          )}
          {onClose && (
            <button type="button" className="ko-sim-close-btn" onClick={onClose} title="Tutup Setting">
              <span className="ko-btn-ico" aria-hidden="true">✕</span>
              <span>Tutup</span>
            </button>
          )}
        </div>
      </div>

      <div className="ko-sim-tabs cols-4" role="tablist" aria-label="Tab Setting">
        <button type="button" role="tab" aria-selected={tab === 'ai'} onClick={() => setTab('ai')}>
          AI &amp; Token
        </button>
        <button type="button" role="tab" aria-selected={tab === 'koneksi'} onClick={() => setTab('koneksi')}>
          Koneksi
        </button>
        <button type="button" role="tab" aria-selected={tab === 'skills'} onClick={() => setTab('skills')}>
          Skills ({skills.filter((s) => s.enabled).length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'knowledge'} onClick={() => setTab('knowledge')}>
          Knowledge
        </button>
      </div>

      {tab === 'ai' && (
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
            <b>Langkah Mulai Pengguna Baru</b>
            <span className="ko-sim-badge warn">Perlu Login AI</span>
          </div>
          <ol className="ko-guide-steps">
            <li>Login akun Google Antigravity pada kartu <b>Akun Antigravity</b> di atas.</li>
            <li>Buka tab <b>Koneksi</b> untuk mengisi JWT Amora, Git Push (<code>GIT_USERNAME</code> &amp; <code>GIT_TOKEN</code>), dan cek MCP DB per lantai.</li>
            <li>Buka <b>🗂️ Kanban</b> untuk melihat task masuk atau klik <b>▶ Eksekusi AI</b> di <b>Maintenance PDAM</b>.</li>
          </ol>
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
                  {d === todayDate ? `${formatIndoDateInput(d)} (Hari Ini)` : formatIndoDateInput(d)}
                </option>
              ))}
            </select>
          ) : (
            <span className="ko-sim-badge">{viewDaily?.date ? formatIndoDateInput(viewDaily.date) : '-'} · {viewDaily?.runs ?? 0}x run</span>
          )}
        </div>
        <div className="ko-ai-daily-total">
          <b>{fmt(viewUsedTotal)}</b>
          <span>
            token {isViewingToday ? 'hari ini' : `pada ${formatIndoDateInput(viewDate)}`} ({tasks.length} task · {viewDaily?.runs ?? 0}x run)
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
            const dateText = isViewingToday ? 'Hari Ini' : formatIndoDateInput(viewDate);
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
          Reset Hitungan {isViewingToday ? 'Hari Ini' : formatIndoDateInput(viewDate)}
        </button>
      </div>

      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Pengeluaran Token per Task</b>
          <span className="ko-sim-badge">{totalTaskCount} task · {viewDate ? formatIndoDateInput(viewDate) : '-'}</span>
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
            Belum ada pemakaian token per task {isViewingToday ? 'hari ini' : `pada ${formatIndoDateInput(viewDate)}`}. Klik ▶ Eksekusi pada task untuk mencatat token.
          </small>
        )}
      </div>
        </>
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

      {tab === 'koneksi' && (
        <div className="ko-sim-body ko-sim-kb-body">
          <div className="ko-sim-card ko-know-conn-card">
            <div className="ko-sim-card-top ko-know-conn-head">
              <div>
                <b>Koneksi Worker, Amora, Git &amp; MCP</b>
                <small className="ko-know-sub">Atur Token JWT Amora, Kredensial Git Push &amp; uji MCP per lantai</small>
              </div>
              <span className={`ko-sim-badge ${workerOnline ? 'ok' : ''}`}>{workerOnline ? '● Online' : '● Offline'}</span>
            </div>

            <div className="ko-know-summary-grid">
              {(() => {
                const amoraText = (() => {
                  if (activeFloor === 1 || activeFloor === 2) {
                    const fTest = connectionTest?.amora.floors?.[String(activeFloor)];
                    const fInfo = integrations?.amora.floors?.[String(activeFloor)];
                    if (fTest) {
                      if (!fTest.configured) return '⚠️ JWT belum diisi';
                      if (fTest.ok) return `✅ Aktif (${fTest.activeTasks ?? 0} task aktif)`;
                      return `⚠️ ${fTest.message.replace(/^Lt\.\d+:\s*/i, '')}`;
                    }
                    if (integrations?.amora.mode === 'mcp' && integrations.amora.configured) {
                      return `Auto-Sync (${integrations.amora.database || integrations.amora.tool || 'MCP'})`;
                    }
                    if (fInfo?.configured) {
                      return `Aktif · Write-Back ${fInfo.writeBackEnabled ? 'ON' : 'OFF'}`;
                    }
                    return '⚪ JWT belum diisi';
                  }
                  if (connectionTest) {
                    if (!connectionTest.amora.configured) return '⚠️ JWT belum diisi';
                    return `${connectionTest.amora.ok ? '✅' : '⚠️'} ${connectionTest.amora.message}`;
                  }
                  if (integrations?.amora.configured) {
                    return integrations.amora.mode === 'rest'
                      ? `Aktif · Write-Back ${integrations.amora.writeBackEnabled ? 'ON' : 'OFF'}`
                      : `Auto-Sync (${integrations.amora.database || integrations.amora.tool || 'MCP'})`;
                  }
                  return '⚪ JWT belum diisi';
                })();
                const gitSummaryText = (() => {
                  const floorsToShow = activeFloor === 1 || activeFloor === 2 ? [activeFloor] : [1, 2];
                  const readyCount = floorsToShow.filter((fl) => integrations?.git?.floors?.[String(fl)]?.configured).length;
                  if (floorsToShow.length === 1) {
                    const fl = floorsToShow[0]!;
                    const g = integrations?.git?.floors?.[String(fl)];
                    return g?.configured ? `✅ ${g.username || 'Token'} (${g.tokenMask || '••••'})` : `⚪ Lt.${fl} belum diisi`;
                  }
                  return readyCount === 2 ? '✅ Lt.1 & Lt.2 siap' : readyCount === 1 ? '⚠️ 1 dari 2 lantai siap' : '⚪ Belum diisi';
                })();
                const mcpSummaryText = (() => {
                  if (activeFloor === 1) {
                    return connectionTest?.mcpInventori
                      ? `${connectionTest.mcpInventori.ok ? '✅' : '⚠️'} ${connectionTest.mcpInventori.message}`
                      : integrations?.mcp.http.configured
                        ? `✅ ${integrations.mcp.http.database}`
                        : '⚪ Belum disetel';
                  }
                  if (activeFloor === 2) {
                    return connectionTest?.mcpAkuntansi
                      ? `${connectionTest.mcpAkuntansi.ok ? '✅' : '⚠️'} ${connectionTest.mcpAkuntansi.message}`
                      : integrations?.mcp.akuntansi?.configured
                        ? `✅ ${integrations.mcp.akuntansi.database}`
                        : '⚪ Belum disetel';
                  }
                  const okCount = [integrations?.mcp.http.configured, integrations?.mcp.akuntansi?.configured].filter(Boolean).length;
                  return okCount === 2 ? '✅ Lt.1 & Lt.2 siap' : okCount === 1 ? '⚠️ 1 dari 2 siap' : '⚪ Belum disetel';
                })();
                const skillsText = connectionTest
                  ? `${connectionTest.skills.ok ? '✅' : '⚠️'} ${connectionTest.skills.message}`
                  : `${skills.filter((s) => s.enabled).length} aktif · ${skills.length} total`;
                return (
                  <>
                    <div className="ko-know-summary-item">
                      <small>
                        Amora (
                        {integrations?.amora.mode === 'rest'
                          ? `REST API${integrations.amora.mcpFallbackAvailable ? ' + MCP' : ''}`
                          : integrations?.amora.mode === 'mcp'
                            ? 'MCP Auto-Sync'
                            : 'REST / MCP'}
                        )
                      </small>
                      <b title={amoraText}>{amoraText}</b>
                    </div>
                    <div className="ko-know-summary-item">
                      <small>Git Push (Branch)</small>
                      <b title={gitSummaryText}>{gitSummaryText}</b>
                    </div>
                    <div className="ko-know-summary-item">
                      <small>MCP Database</small>
                      <b title={mcpSummaryText}>{mcpSummaryText}</b>
                    </div>
                    <div className="ko-know-summary-item">
                      <small>Custom Skills</small>
                      <b title={skillsText}>{skillsText}</b>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="ko-know-floors">
              {(([1, 2] as const).filter((fl) => activeFloor === 'all' || activeFloor === fl)).map((fl) => {
                const fInfo = integrations?.amora.floors?.[String(fl)];
                const fMeta = fInfo?.tokenMeta ?? null;
                const fSource = fInfo?.tokenSource || 'none';
                const fLabel = fl === 1 ? 'Lt. 1 · Inventori' : 'Lt. 2 · Akuntansi';
                const sourceLabel =
                  fSource === 'db_secret'
                    ? 'Setting UI'
                    : fSource === 'env'
                      ? `.env`
                      : fSource === 'auth_json'
                        ? `Auth File`
                        : null;
                const keyItem = floorAccess?.floors?.[String(fl)];
                const keyRequired = Boolean(keyItem?.required);
                const floorKeyLocked = Boolean(workerOnline && keyRequired && !keyItem?.unlocked);
                const mcpTest = fl === 1 ? connectionTest?.mcpInventori : connectionTest?.mcpAkuntansi;
                const mcpCfg = fl === 1 ? integrations?.mcp.http : integrations?.mcp.akuntansi;
                const mcpStatusText = mcpTest
                  ? `${mcpTest.ok ? '✅' : '⚠️'} ${mcpTest.message}`
                  : mcpCfg?.configured
                    ? `Siap · ${mcpCfg.database}`
                    : 'Belum disetel (.env)';
                const jwtTest = (connectionTest?.amora as { floors?: Record<string, { ok?: boolean; configured?: boolean; message?: string }> } | undefined)?.floors?.[String(fl)];
                const busyNow = amoraTokenBusyFloor === fl;
                const draftVal = amoraTokenDrafts[fl] || '';
                const gitInfo = integrations?.git?.floors?.[String(fl)];
                const gitSourceLabel =
                  gitInfo?.source === 'db_secret'
                    ? 'Setting UI'
                    : gitInfo?.source === 'env_floor'
                      ? `.env Lt.${fl}`
                      : gitInfo?.source === 'env_global'
                        ? '.env Global'
                        : null;
                const gitBusyNow = gitBusyFloor === fl;
                const gitUserDraft = gitUserDrafts[fl] || '';
                const gitTokenDraft = gitTokenDrafts[fl] || '';
                const floorReady = Boolean(fMeta?.valid && !fMeta.expired && (mcpTest ? mcpTest.ok : mcpCfg?.configured));
                return (
                  <div key={`amora-jwt-${fl}`} className={`ko-know-floor-box${floorKeyLocked ? ' is-locked' : ''}`}>
                    <div className="ko-know-floor-head">
                      <b>{fLabel}</b>
                      <div className="ko-know-floor-pills">
                        {keyRequired && (
                          <span className={`ko-sim-badge ${floorKeyLocked ? 'warn' : 'ok'}`}>
                            {floorKeyLocked ? '🔒 Key Terkunci' : '🔓 Key Terbuka'}
                          </span>
                        )}
                        {keyRequired && !floorKeyLocked && onLockFloor && (
                          <button
                            type="button"
                            className="ko-floor-mini-lock-btn"
                            onClick={() => void onLockFloor(fl)}
                            title={`Kunci kembali Key Lantai ${fl}`}
                          >
                            🔒 Kunci
                          </button>
                        )}
                        <span className={`ko-sim-badge ${floorReady ? 'ok' : fMeta?.expired ? 'warn' : ''}`}>
                          {jwtTest?.ok ? '✅ Terhubung' : fMeta?.valid && !fMeta.expired ? 'JWT Aktif' : 'Belum Lengkap'}
                        </span>
                      </div>
                    </div>

                    {floorKeyLocked && onUnlockFloor && (
                      <form
                        className="ko-floor-mini-unlock"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const k = (fkInputs[fl] || '').trim();
                          if (!k || fkBusy !== null) return;
                          setFkErr((prev) => ({ ...prev, [fl]: null }));
                          setFkBusy(fl);
                          try {
                            const res = await onUnlockFloor(fl, k);
                            if (res.ok) setFkInputs((prev) => ({ ...prev, [fl]: '' }));
                            else setFkErr((prev) => ({ ...prev, [fl]: res.error || `Key Lantai ${fl} salah.` }));
                          } finally {
                            setFkBusy(null);
                          }
                        }}
                      >
                        <input
                          type="password"
                          value={fkInputs[fl] || ''}
                          onChange={(e) => setFkInputs((prev) => ({ ...prev, [fl]: e.target.value }))}
                          placeholder={`Masukkan Key Lantai ${fl} untuk ubah koneksi...`}
                          disabled={fkBusy === fl}
                          autoComplete="current-password"
                        />
                        <button type="submit" disabled={fkBusy !== null || !(fkInputs[fl] || '').trim()}>
                          {fkBusy === fl ? '⏳' : `🔓 Buka Lt.${fl}`}
                        </button>
                        {fkErr[fl] && <small className="ko-floor-auth-err">⚠ {fkErr[fl]}</small>}
                      </form>
                    )}

                    <div className="ko-know-kv-list">
                      <div className="ko-know-kv-row">
                        <span className="ko-know-kv-k">MCP DB</span>
                        <span className="ko-know-kv-v" title={mcpStatusText}>{mcpStatusText}</span>
                      </div>
                      <div className="ko-know-kv-row">
                        <span className="ko-know-kv-k">JWT Amora</span>
                        <span className="ko-know-kv-v">
                          {!fMeta ? (
                            <span className="ko-know-muted">⚪ Belum diisi · task Amora Lt.{fl} nonaktif</span>
                          ) : fMeta.expired ? (
                            <span className="ko-know-warn">⚠️ Kedaluwarsa · tempel JWT baru</span>
                          ) : fMeta.valid ? (
                            <>
                              <span>
                                ✅ Aktif{fMeta.username ? ` · #${fMeta.username}` : ''}
                                {fMeta.expiresInDays !== null && fMeta.expiresInDays !== undefined ? ` · ~${Math.round(fMeta.expiresInDays)} hari` : ''}
                              </span>
                              {sourceLabel && <em className="ko-know-src-pill">{sourceLabel}</em>}
                            </>
                          ) : (
                            <span className="ko-know-warn">⚠️ Format JWT tidak valid</span>
                          )}
                        </span>
                      </div>
                      <div className="ko-know-kv-row">
                        <span className="ko-know-kv-k">Git Push</span>
                        <span className="ko-know-kv-v">
                          {gitInfo?.configured ? (
                            <>
                              <span>
                                ✅ Siap · {gitInfo.username || 'token'}
                                {gitInfo.tokenMask ? ` (${gitInfo.tokenMask})` : ''}
                              </span>
                              {gitSourceLabel && <em className="ko-know-src-pill">{gitSourceLabel}</em>}
                            </>
                          ) : (
                            <span className="ko-know-muted">⚪ Belum diisi · isi GIT_USERNAME &amp; GIT_TOKEN</span>
                          )}
                        </span>
                      </div>
                    </div>

                    {onSaveAmoraToken && (
                      <form
                        className="ko-amora-jwt-form"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const clean = draftVal.trim();
                          if (!clean || amoraTokenBusyFloor !== null || floorKeyLocked) return;
                          setAmoraTokenBusyFloor(fl);
                          try {
                            const out = await onSaveAmoraToken(fl, clean);
                            if (out.ok) setAmoraTokenDrafts((prev) => ({ ...prev, [fl]: '' }));
                          } finally {
                            setAmoraTokenBusyFloor(null);
                          }
                        }}
                      >
                        <input
                          type="password"
                          value={draftVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAmoraTokenDrafts((prev) => ({ ...prev, [fl]: val }));
                          }}
                          placeholder={floorKeyLocked ? `Buka Key Lt.${fl} untuk ubah JWT` : `Tempel JWT Amora Lt.${fl}...`}
                          disabled={!workerOnline || busyNow || floorKeyLocked}
                          autoComplete="off"
                        />
                        <button
                          type="submit"
                          className="ko-sim-primary"
                          disabled={!workerOnline || amoraTokenBusyFloor !== null || floorKeyLocked || !draftVal.trim()}
                        >
                          {busyNow ? '⏳' : `Simpan Lt.${fl}`}
                        </button>
                        {fSource === 'db_secret' && (
                          <button
                            type="button"
                            className="warn"
                            disabled={!workerOnline || amoraTokenBusyFloor !== null || floorKeyLocked}
                            onClick={async () => {
                              if (amoraTokenBusyFloor !== null || floorKeyLocked) return;
                              setAmoraTokenBusyFloor(fl);
                              try {
                                await onSaveAmoraToken(fl, '');
                              } finally {
                                setAmoraTokenBusyFloor(null);
                              }
                            }}
                          >
                            Hapus
                          </button>
                        )}
                      </form>
                    )}

                    {onSaveGitCredentials && (
                      <div className="ko-git-cred-wrap">
                        <form
                          className="ko-git-cred-form"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const u = gitUserDraft.trim();
                            const t = gitTokenDraft.trim();
                            if ((!u && !t) || gitBusyFloor !== null || floorKeyLocked) return;
                            setGitBusyFloor(fl);
                            try {
                              const out = await onSaveGitCredentials(fl, { username: u, token: t });
                              if (out.ok) {
                                setGitUserDrafts((prev) => ({ ...prev, [fl]: '' }));
                                setGitTokenDrafts((prev) => ({ ...prev, [fl]: '' }));
                              }
                            } finally {
                              setGitBusyFloor(null);
                            }
                          }}
                        >
                          <input
                            type="text"
                            value={gitUserDraft}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGitUserDrafts((prev) => ({ ...prev, [fl]: val }));
                            }}
                            placeholder={
                              floorKeyLocked
                                ? `Key Lt.${fl} terkunci`
                                : gitInfo?.username
                                  ? `GIT_USERNAME (${gitInfo.username})`
                                  : `GIT_USERNAME Lt.${fl}`
                            }
                            disabled={!workerOnline || gitBusyNow || floorKeyLocked}
                            autoComplete="off"
                          />
                          <input
                            type="password"
                            value={gitTokenDraft}
                            onChange={(e) => {
                              const val = e.target.value;
                              setGitTokenDrafts((prev) => ({ ...prev, [fl]: val }));
                            }}
                            placeholder={
                              floorKeyLocked
                                ? `Buka Key Lt.${fl}`
                                : gitInfo?.configured
                                  ? `GIT_TOKEN baru (opsional)`
                                  : `GIT_TOKEN Lt.${fl}`
                            }
                            disabled={!workerOnline || gitBusyNow || floorKeyLocked}
                            autoComplete="new-password"
                          />
                          <button
                            type="submit"
                            className="ko-sim-primary"
                            disabled={
                              !workerOnline ||
                              gitBusyFloor !== null ||
                              floorKeyLocked ||
                              (!gitUserDraft.trim() && !gitTokenDraft.trim())
                            }
                          >
                            {gitBusyNow ? '⏳' : `Simpan Git`}
                          </button>
                          {gitInfo?.source === 'db_secret' && (
                            <button
                              type="button"
                              className="warn"
                              disabled={!workerOnline || gitBusyFloor !== null || floorKeyLocked}
                              onClick={async () => {
                                if (gitBusyFloor !== null || floorKeyLocked) return;
                                setGitBusyFloor(fl);
                                try {
                                  const out = await onSaveGitCredentials(fl, { username: '', token: '', clear: true });
                                  if (out.ok) {
                                    setGitUserDrafts((prev) => ({ ...prev, [fl]: '' }));
                                    setGitTokenDrafts((prev) => ({ ...prev, [fl]: '' }));
                                  }
                                } finally {
                                  setGitBusyFloor(null);
                                }
                              }}
                            >
                              Hapus
                            </button>
                          )}
                        </form>
                        <small className="ko-know-git-hint">
                          Scope token GitLab/Git: centang <code>write_repository</code> (role minimal Developer).
                        </small>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {onTestConnections && (
              <button type="button" className="ko-sim-primary ko-know-test-btn" disabled={!workerOnline || connectionTestBusy} onClick={onTestConnections}>
                {connectionTestBusy ? '⏳ Menguji Koneksi...' : '🔌 Test Koneksi MCP, Amora & Skills'}
              </button>
            )}
            <AutoNotice as="small" className="ko-sim-notice" message={syncNotice} onDone={onClearSyncNotice} />
          </div>
        </div>
      )}

      {tab === 'knowledge' && (
        <div className="ko-sim-body ko-sim-kb-body">
          <div className="ko-sim-card">
            <div className="ko-sim-card-top">
              <b>Alur Kerja Kantor AI</b>
              <span className="ko-sim-badge ok">4 Langkah</span>
            </div>
            <ol className="ko-guide-steps">
              <li><b>Setup Koneksi:</b> Login Antigravity di <b>AI &amp; Token</b>, lalu isi JWT Amora &amp; Git Push di tab <b>Koneksi</b>.</li>
              <li><b>Kelola Task:</b> Buka <b>🗂️ Kanban</b> untuk memantau task Amora, berdiskusi di komentar, atau klik <b>+ Buat Task</b>.</li>
              <li><b>Eksekusi AI:</b> Pilih task lalu klik <b>▶ Eksekusi AI</b> di <b>Maintenance PDAM</b> sampai selesai &amp; QA lulus.</li>
              <li><b>Review &amp; Push:</b> Klik <b>🔍 Diff Kode</b> lalu <b>🚀 Push Branch</b> ke origin, kemudian merge manual ke <code>development</code> → <code>production</code>.</li>
            </ol>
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
  );
}
