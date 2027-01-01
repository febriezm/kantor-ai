import { useEffect, useRef, useState } from 'react';
import AutoNotice from './AutoNotice';
import { useConfirm } from './ConfirmDialog';
import { AppIcon, IconLabel, stripLeadingStatusEmoji, type AppIconName } from './Icons';
import { evaluateInitialSetup } from './setupChecklist';
import ProvidersTab from './ProvidersTab';
import type { ConnectionTestResult, FloorAccessState, IntegrationStatus, KnowledgeDoc, TelegramIntegrationStatus } from './SimPanel';
import SkillsTab, { type CustomSkillItem, type SkillFormPayload } from './SkillsTab';
import TelegramSettingCard from './TelegramSettingCard';
import { APP_CATALOG, formatIndoDateInput, formatJakartaDateTime, formatJakartaTime } from './workflow';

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

export type AiAccountKind = 'antigravity_oauth' | 'claude_cli' | 'openai_compat' | 'anthropic_api' | 'custom_cli';

export interface AiProviderPreset {
  key: string;
  label: string;
  kind: AiAccountKind;
  baseUrl: string;
  customBin?: string;
  defaultModel: string;
  hint: string;
}

export interface AiPoolKeyMeta {
  id: string;
  label: string;
  mask: string;
  addedAt: string;
}

export interface AiProviderHealth {
  status: 'up' | 'down' | 'unknown';
  httpStatus: number;
  latencyMs: number;
  checkedAt: string | null;
  error: string | null;
  modelCount: number;
}

export interface AiPoolAccount {
  id: string;
  label: string;
  kind: AiAccountKind;
  email: string | null;
  preferredModel?: string;
  customBin?: string;
  baseUrl?: string;
  presetKey?: string;
  apiMode?: '' | 'chat_completions' | 'responses' | 'anthropic_messages';
  headers?: Record<string, string>;
  extraBody?: Record<string, unknown>;
  timeoutSec?: number | null;
  cachedModels?: string[];
  modelMeta?: Record<string, { contextLength?: number }>;
  keyPool?: AiPoolKeyMeta[];
  inFallbackChain?: boolean;
  fallbackOrder?: number;
  lastHealth?: AiProviderHealth | null;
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

export type AiRoleKey = 'pm' | 'developer' | 'tester' | 'techwriter' | 'anomali';

export interface AiFloorOverride {
  accountId: string;
  model: string;
}

export interface AiFloorReadiness {
  ready: boolean;
  kind: string;
  accountId: string | null;
  label: string;
  model: string;
  multiRoleActive?: boolean;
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
  floorOverrides?: Record<'1' | '2', AiFloorOverride>;
  roleOverrides?: Record<'1' | '2', Record<AiRoleKey, AiFloorOverride>>;
  floorReadiness?: Record<'1' | '2', AiFloorReadiness>;
  providerPresets?: AiProviderPreset[];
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
  requestedTab?: { tab: 'ai' | 'providers' | 'koneksi' | 'skills' | 'knowledge'; seq: number } | null;
  ai: AiSettingsState | null;
  onSyncAiSettings?: (nextAi: AiSettingsState) => void;
  onNotify?: (msg: string) => void;
  models: AiModelOption[];
  liveTicketId?: string | null;
  liveTicketTitle?: string | null;
  liveUsage?: AiLiveTokenUsage | null;
  busy?: boolean;
  notice?: string | null;
  onClearNotice?: () => void;
  workerOnline?: boolean;
  activeFloor?: 1 | 2 | 'all';
  onFloorChange?: (floor: 1 | 2 | 'all') => void;
  floorAccess?: FloorAccessState | null;
  onUnlockFloor?: (floor: number, key: string, operator?: string) => Promise<{ ok: boolean; error?: string }>;
  onLockFloor?: (floor: number | 'all') => Promise<void> | void;
  integrations?: IntegrationStatus | null;
  knowledgeDocs?: KnowledgeDoc[];
  connectionTest?: ConnectionTestResult | null;
  connectionTestBusy?: boolean;
  onTestConnections?: () => void;
  onSyncRustrak?: (floor?: 1 | 2) => Promise<void> | void;
  onSaveRustrakConfig?: (
    floor: 1 | 2,
    payload: { baseUrl?: string; publicUrl?: string; rrwebPublicUrl?: string; projectIds?: string; apiToken?: string; autoSync?: boolean },
  ) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
  onSaveAmoraToken?: (floor: 1 | 2, token: string) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
  onSaveGitCredentials?: (
    floor: 1 | 2,
    payload: { username: string; token: string; clear?: boolean },
  ) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
  onSaveEmailConfig?: (payload: {
    enabled?: boolean;
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    pass?: string;
    from?: string;
    toGlobal?: string;
    toFloor1?: string;
    toFloor2?: string;
    clearPass?: boolean;
  }) => Promise<{ ok: boolean; verified?: boolean; verifyError?: string; message?: string }>;
  onSendAnomalyEmailNow?: () => Promise<{ ok: boolean; message?: string }>;
  onTelegramUpdated?: (next: TelegramIntegrationStatus) => void;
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
    kind: AiAccountKind;
    email?: string;
    customBin?: string;
    baseUrl?: string;
    presetKey?: string;
    apiKey?: string;
    preferredModel?: string;
    cachedModels?: string[];
    priority?: number;
  }) => void;
  onTestAccount?: (payload: {
    id?: string;
    kind?: AiAccountKind;
    baseUrl?: string;
    customBin?: string;
    apiKey?: string;
  }) => Promise<{ ok: boolean; models?: string[]; message?: string; error?: string }>;
  onSaveFloorOverride?: (
    floor: 1 | 2,
    payload: { accountId: string; model: string },
  ) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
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
  requestedTab = null,
  ai,
  onSyncAiSettings,
  onNotify,
  models,
  liveTicketId,
  liveTicketTitle,
  liveUsage,
  busy,
  workerOnline = false,
  activeFloor = 1,
  onFloorChange,
  floorAccess = null,
  onUnlockFloor,
  onLockFloor,
  integrations = null,
  knowledgeDocs = [],
  connectionTest = null,
  connectionTestBusy = false,
  onTestConnections,
  onSyncRustrak,
  onSaveRustrakConfig,
  onSaveAmoraToken,
  onSaveGitCredentials,
  onSaveEmailConfig,
  onSendAnomalyEmailNow,
  onTelegramUpdated,
  skills = [],
  skillsBusy = false,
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
  onTestAccount,
  onSaveFloorOverride,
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
  const [accKind, setAccKind] = useState<AiAccountKind>('openai_compat');
  const [accEmail, setAccEmail] = useState('');
  const [accCustomBin, setAccCustomBin] = useState('');
  const [accBaseUrl, setAccBaseUrl] = useState('');
  const [accPresetKey, setAccPresetKey] = useState('');
  const [accApiKey, setAccApiKey] = useState('');
  const [accPrefModel, setAccPrefModel] = useState('');
  const [accFetchedModels, setAccFetchedModels] = useState<string[]>([]);
  const [accTestBusy, setAccTestBusy] = useState(false);
  const [accTestMsg, setAccTestMsg] = useState<string | null>(null);
  const [floorAccDraft, setFloorAccDraft] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [floorModelDraft, setFloorModelDraft] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [floorOverrideBusy, setFloorOverrideBusy] = useState<1 | 2 | null>(null);

  useEffect(() => {
    if (!ai?.floorOverrides) return;
    setFloorAccDraft({
      1: ai.floorOverrides['1']?.accountId || '',
      2: ai.floorOverrides['2']?.accountId || '',
    });
    setFloorModelDraft({
      1: ai.floorOverrides['1']?.model || '',
      2: ai.floorOverrides['2']?.model || '',
    });
  }, [ai?.floorOverrides?.['1']?.accountId, ai?.floorOverrides?.['1']?.model, ai?.floorOverrides?.['2']?.accountId, ai?.floorOverrides?.['2']?.model]);
  const [amoraTokenDrafts, setAmoraTokenDrafts] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [amoraTokenBusyFloor, setAmoraTokenBusyFloor] = useState<1 | 2 | null>(null);
  const [rustrakProjectsDraft, setRustrakProjectsDraft] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [rustrakTokenDraft, setRustrakTokenDraft] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [rustrakBusyFloor, setRustrakBusyFloor] = useState<1 | 2 | null>(null);
  const [gitUserDrafts, setGitUserDrafts] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [gitTokenDrafts, setGitTokenDrafts] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [gitBusyFloor, setGitBusyFloor] = useState<1 | 2 | null>(null);
  const [emailEnabledDraft, setEmailEnabledDraft] = useState(true);
  const [smtpHostDraft, setSmtpHostDraft] = useState('');
  const [smtpPortDraft, setSmtpPortDraft] = useState('587');
  const [smtpSecureDraft, setSmtpSecureDraft] = useState(false);
  const [smtpUserDraft, setSmtpUserDraft] = useState('');
  const [smtpPassDraft, setSmtpPassDraft] = useState('');
  const [smtpFromDraft, setSmtpFromDraft] = useState('');
  const [emailGlobalDraft, setEmailGlobalDraft] = useState('');
  const [emailFloor1Draft, setEmailFloor1Draft] = useState('');
  const [emailFloor2Draft, setEmailFloor2Draft] = useState('');
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [emailBusy, setEmailBusy] = useState<'save' | 'send' | 'f1' | 'f2' | null>(null);
  const [emailLocalNotice, setEmailLocalNotice] = useState<string | null>(null);
  const emailSyncStampRef = useRef<string>('');
  const [fkInputs, setFkInputs] = useState<Record<1 | 2, string>>({ 1: '', 2: '' });
  const [fkBusy, setFkBusy] = useState<1 | 2 | null>(null);
  const [fkErr, setFkErr] = useState<Record<1 | 2, string | null>>({ 1: null, 2: null });
  const [tab, setTab] = useState<'ai' | 'providers' | 'koneksi' | 'skills' | 'knowledge'>('ai');

  useEffect(() => {
    if (requestedTab?.tab) setTab(requestedTab.tab);
  }, [requestedTab]);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const budgetEditing = useRef(false);
  const lastOpenedAuthUrlRef = useRef<string | null>(null);

  const todayDate = ai?.today || ai?.daily?.date || '';
  const availableDates = ai?.availableDates && ai.availableDates.length > 0 ? ai.availableDates : todayDate ? [todayDate] : [];
  const viewDate = selectedDate && availableDates.includes(selectedDate) ? selectedDate : todayDate;

  useEffect(() => {
    const em = integrations?.email;
    if (!em) return;
    const stamp = `${em.updatedAt || ''}|${em.host}|${em.port}|${em.user}|${em.from}|${em.toGlobalText}|${em.toFloor1Text}|${em.toFloor2Text}|${em.enabled}`;
    if (emailSyncStampRef.current === stamp) return;
    emailSyncStampRef.current = stamp;
    setEmailEnabledDraft(em.enabled !== false);
    setSmtpHostDraft(em.host || '');
    setSmtpPortDraft(String(em.port || 587));
    setSmtpSecureDraft(Boolean(em.secure));
    setSmtpUserDraft(em.user || '');
    setSmtpFromDraft(em.from && em.from !== 'kantor-ai@localhost' ? em.from : '');
    setEmailGlobalDraft(em.toGlobalText || '');
    setEmailFloor1Draft(em.toFloor1Text || '');
    setEmailFloor2Draft(em.toFloor2Text || '');
  }, [integrations?.email]);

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
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
  const anyFloorEngineReady = Boolean(ai?.floorReadiness?.['1']?.ready || ai?.floorReadiness?.['2']?.ready);
  const showUsageAnalytics = isAccountReady || anyFloorEngineReady || (daily?.totalTokens ?? 0) > 0 || tasks.length > 0;
  const isRemoteAccess =
    Boolean(ai?.headlessServer) ||
    (typeof window !== 'undefined' && !['localhost', '127.0.0.1', '::1'].includes(window.location.hostname));

  const floorApps = activeFloor === 'all' ? APP_CATALOG : APP_CATALOG.filter((a) => a.floor === activeFloor);

  return (
    <div
      className="ko-kanban-overlay ko-setting-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Setting Kantor AI"
      onClick={() => onClose?.()}
    >
      <div className="ko-kanban-modal ko-setting-modal" onClick={(e) => e.stopPropagation()}>
        <header className="ko-kanban-head ko-setting-head">
          <div className="ko-kanban-title-wrap">
            <div className="ko-kanban-title-row">
              <h3>
                <IconLabel icon="settings" size={18}>Setting Kantor AI</IconLabel>
              </h3>
              <span className={`ko-sim-badge ${isAccountReady || anyFloorEngineReady ? 'ok' : 'warn'}`}>
                <span
                  className="ko-ai-live-dot"
                  aria-hidden="true"
                  style={!(isAccountReady || anyFloorEngineReady) ? { background: '#f87171', boxShadow: 'none', animation: 'none' } : undefined}
                />
                {isAccountReady
                  ? `Realtime · ${fmtSyncedAgo(ai?.quotaUpdatedAt ?? null, nowTick)}`
                  : anyFloorEngineReady
                    ? 'Provider Aktif (Non-OAuth)'
                    : 'Belum Login'}
              </span>
            </div>
            <small>Kelola akun AI, token kuota, koneksi Amora/Git/MCP, email notifikasi, skills &amp; knowledge</small>
          </div>

          <div className="ko-kanban-head-acts">
            {onFloorChange && (
              <div className="ko-kanban-floors" role="group" aria-label="Filter lantai">
                <button type="button" aria-pressed={activeFloor === 1} onClick={() => onFloorChange(1)}>
                  Lt. 1 · Inventori
                </button>
                <button type="button" aria-pressed={activeFloor === 2} onClick={() => onFloorChange(2)}>
                  Lt. 2 · Akuntansi
                </button>
                <button type="button" aria-pressed={activeFloor === 'all'} onClick={() => onFloorChange('all')}>
                  Semua
                </button>
              </div>
            )}
            {tab === 'ai' && (
              <button
                type="button"
                className="ko-setting-sync-btn"
                disabled={busy || !isAccountReady}
                onClick={onRefreshQuota}
                title="Sinkronkan akun, model & kuota sekarang"
              >
                <IconLabel icon={busy ? 'loader' : 'refresh'} size={14}>
                  {busy ? 'Sync…' : 'Sync'}
                </IconLabel>
              </button>
            )}
            {onClose && (
              <button type="button" className="ko-kanban-close-btn" onClick={onClose} title="Tutup Setting">
                <span className="ko-btn-ico" aria-hidden="true">
                  <AppIcon name="close" size={14} />
                </span>
                <span>Tutup</span>
              </button>
            )}
          </div>
        </header>

        <div className="ko-setting-tabs-bar">
          <div className="ko-sim-tabs cols-5 ko-setting-tabs" role="tablist" aria-label="Tab Setting">
            <button type="button" role="tab" aria-selected={tab === 'ai'} onClick={() => setTab('ai')}>
              <IconLabel icon="bot" size={15}>AI &amp; Token</IconLabel>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'providers'} onClick={() => setTab('providers')}>
              <IconLabel icon="server" size={15}>{`Providers (${accounts.filter((a) => a.kind !== 'antigravity_oauth').length})`}</IconLabel>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'koneksi'} onClick={() => setTab('koneksi')}>
              <IconLabel icon="plug" size={15}>Koneksi</IconLabel>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'skills'} onClick={() => setTab('skills')}>
              <IconLabel icon="puzzle" size={15}>{`Skills (${skills.filter((s) => s.enabled).length})`}</IconLabel>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'knowledge'} onClick={() => setTab('knowledge')}>
              <IconLabel icon="book" size={15}>Knowledge</IconLabel>
            </button>
          </div>
        </div>

        <div className="ko-setting-content">
      {tab === 'providers' && (
        <ProvidersTab
          ai={ai}
          models={models}
          activeFloor={activeFloor}
          workerOnline={workerOnline}
          floorAccess={floorAccess}
          onSyncAiSettings={onSyncAiSettings}
          onSaveFloorOverride={onSaveFloorOverride}
          onNotify={onNotify}
        />
      )}

      {tab === 'ai' && (
      <div className="ko-sim-body ko-ai-body ko-setting-ai-cols">
      <div className="ko-setting-col">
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
              <b>
                <IconLabel icon="user" size={14}>{account.email || 'Akun Aktif'}</IconLabel>
              </b>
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
                  <IconLabel icon="refresh" size={14}>Ganti Akun OAuth (Link &amp; Kode)</IconLabel>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="ko-sim-primary"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'browser', switchAccount: true })}
                  >
                    <IconLabel icon="refresh" size={14}>Ganti Akun (Browser)</IconLabel>
                  </button>
                  <button
                    type="button"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'no-browser', switchAccount: true })}
                    title="Cocok untuk server / VPS tanpa browser lokal"
                  >
                    <IconLabel icon="lock" size={14}>Kode / VPS</IconLabel>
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
                  <IconLabel icon="lock" size={14}>Login OAuth (Link &amp; Kode)</IconLabel>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="ko-sim-primary"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'browser', switchAccount: false })}
                  >
                    <IconLabel icon="key" size={14}>Login Browser</IconLabel>
                  </button>
                  <button
                    type="button"
                    disabled={busy || loginSession?.active}
                    onClick={() => onLoginAccount({ mode: 'no-browser', switchAccount: false })}
                  >
                    <IconLabel icon="lock" size={14}>Login Kode (VPS)</IconLabel>
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {loginSession?.active && (
          <div className="ko-ai-login-flow">
            <div className="ko-ai-login-head">
              <b>
                <IconLabel icon="loader" size={14}>
                  {loginSession.mode === 'no-browser' ? 'Menunggu Kode Otorisasi' : 'Menunggu Login di Browser'}
                </IconLabel>
              </b>
              <button type="button" onClick={onCancelLogin} disabled={busy}>
                Batal
              </button>
            </div>
            {loginSession.message && <small>{loginSession.message}</small>}
            {loginSession.authUrl && (
              <>
                <a className="ko-ai-auth-link" href={loginSession.authUrl} target="_blank" rel="noreferrer">
                  <IconLabel icon="arrow-right" size={13}>Buka Halaman Login Google</IconLabel>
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
                  <button type="submit" className="ko-sim-primary" disabled={busy || !authCodeDraft.trim()}>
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

      {isAccountReady && (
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
      )}

      {showUsageAnalytics && (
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
          className="warn ko-ai-reset-btn"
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
          <IconLabel icon="trash" size={14}>
            {`Reset Hitungan ${isViewingToday ? 'Hari Ini' : formatIndoDateInput(viewDate)}`}
          </IconLabel>
        </button>
      </div>
      )}
      </div>

      <div className="ko-setting-col">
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
                  {poolFormOpen ? (
                    <IconLabel icon="close" size={13}>Batal</IconLabel>
                  ) : (
                    <IconLabel icon="plus" size={13}>Tambah Cadangan</IconLabel>
                  )}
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
                  customBin: accKind === 'custom_cli' || accKind === 'claude_cli' ? (accCustomBin.trim() || (accKind === 'claude_cli' ? 'claude' : undefined)) : undefined,
                  baseUrl: accKind === 'openai_compat' || accKind === 'anthropic_api' || accKind === 'claude_cli' ? (accBaseUrl.trim() || undefined) : undefined,
                  presetKey: accPresetKey || undefined,
                  apiKey: accKind !== 'antigravity_oauth' && accApiKey.trim() ? accApiKey.trim() : undefined,
                  preferredModel: accPrefModel.trim() || undefined,
                  cachedModels: accFetchedModels.length ? accFetchedModels : undefined,
                });
                setAccLabel('');
                setAccEmail('');
                setAccCustomBin('');
                setAccBaseUrl('');
                setAccPresetKey('');
                setAccApiKey('');
                setAccPrefModel('');
                setAccFetchedModels([]);
                setAccTestMsg(null);
                setPoolFormOpen(false);
              }}
            >
              {(ai?.providerPresets?.length ?? 0) > 0 && (
                <div className="ko-ai-presets">
                  {ai!.providerPresets!.map((pr) => (
                    <button
                      key={pr.key}
                      type="button"
                      className={accPresetKey === pr.key ? 'is-on' : undefined}
                      title={pr.hint}
                      onClick={() => {
                        setAccPresetKey(pr.key);
                        setAccLabel(pr.label);
                        setAccKind(pr.kind);
                        setAccBaseUrl(pr.baseUrl || '');
                        setAccCustomBin(pr.customBin || '');
                        setAccPrefModel(pr.defaultModel || '');
                        setAccTestMsg(null);
                      }}
                    >
                      {pr.label.split(' (')[0]}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                placeholder="Label profil (mis. CipRouter Hermes / Claude Sonnet)"
                value={accLabel}
                onChange={(e) => setAccLabel(e.target.value)}
                required
              />
              <select value={accKind} onChange={(e) => setAccKind(e.target.value as AiAccountKind)}>
                <option value="openai_compat">OpenAI-Compatible / Hermes API (CipRouter · DeepSeek · OpenRouter)</option>
                <option value="claude_cli">Claude Code CLI (claude — API Key / Proxy / OAuth)</option>
                <option value="anthropic_api">Anthropic Claude API (HTTP Tool-Calling Langsung)</option>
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
              ) : accKind === 'openai_compat' || accKind === 'anthropic_api' ? (
                <>
                  <input
                    type="url"
                    placeholder={accKind === 'anthropic_api' ? 'Base URL (default https://api.anthropic.com)' : 'Base URL (mis. https://ciprouter.com/v1)'}
                    value={accBaseUrl}
                    onChange={(e) => setAccBaseUrl(e.target.value)}
                    required={accKind === 'openai_compat'}
                  />
                  <input
                    type="password"
                    placeholder="API Key (dienkripsi AES-256-GCM; kosongkan untuk Ollama lokal)"
                    value={accApiKey}
                    onChange={(e) => setAccApiKey(e.target.value)}
                    autoComplete="new-password"
                  />
                </>
              ) : accKind === 'claude_cli' ? (
                <>
                  <input
                    type="text"
                    placeholder="Command CLI (default: claude)"
                    value={accCustomBin}
                    onChange={(e) => setAccCustomBin(e.target.value)}
                  />
                  <input
                    type="url"
                    placeholder="ANTHROPIC_BASE_URL opsional (kosongkan untuk Anthropic resmi)"
                    value={accBaseUrl}
                    onChange={(e) => setAccBaseUrl(e.target.value)}
                  />
                  <input
                    type="password"
                    placeholder="ANTHROPIC_API_KEY / Token opsional (dienkripsi AES-256-GCM)"
                    value={accApiKey}
                    onChange={(e) => setAccApiKey(e.target.value)}
                    autoComplete="new-password"
                  />
                </>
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
                list="ko-acc-models-list"
                placeholder="Model utama (mis. deepseek-v4.1-flash-1017-uncen / claude-sonnet-4-5)"
                value={accPrefModel}
                onChange={(e) => setAccPrefModel(e.target.value)}
              />
              <datalist id="ko-acc-models-list">
                {accFetchedModels.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              {accTestMsg && <small className="ko-know-muted">{accTestMsg}</small>}
              <div className="ko-ai-pool-btns">
                {onTestAccount && accKind !== 'antigravity_oauth' && accKind !== 'custom_cli' && (
                  <button
                    type="button"
                    disabled={busy || accTestBusy}
                    onClick={async () => {
                      setAccTestBusy(true);
                      setAccTestMsg('Menguji koneksi & mengambil daftar model...');
                      try {
                        const r = await onTestAccount({ kind: accKind, baseUrl: accBaseUrl.trim(), customBin: accCustomBin.trim(), apiKey: accApiKey.trim() });
                        if (r.ok) {
                          setAccFetchedModels(r.models || []);
                          if (!accPrefModel.trim() && r.models?.[0]) setAccPrefModel(r.models[0]);
                          setAccTestMsg(`✅ ${r.message || 'Terhubung'}`);
                        } else {
                          setAccTestMsg(`⚠ ${r.error || 'Tes koneksi gagal'}`);
                        }
                      } finally {
                        setAccTestBusy(false);
                      }
                    }}
                  >
                    <IconLabel icon={accTestBusy ? 'loader' : 'plug'} size={13}>Tes &amp; Ambil Model</IconLabel>
                  </button>
                )}
                <button type="submit" className="ko-sim-primary" disabled={busy || !accLabel.trim()}>
                  <IconLabel icon="check" size={14}>Simpan Profil</IconLabel>
                </button>
              </div>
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
                          {item.kind === 'openai_compat'
                            ? `OpenAI-Compat · ${item.baseUrl || '-'}`
                            : item.kind === 'anthropic_api'
                              ? `Anthropic API · ${item.baseUrl || 'api.anthropic.com'}`
                              : item.kind === 'claude_cli'
                                ? `Claude CLI · ${item.customBin || 'claude'}${item.baseUrl ? ` (${item.baseUrl})` : ''}`
                                : item.kind === 'custom_cli'
                                  ? `CLI · ${item.customBin}`
                                  : `OAuth · ${item.email || '-'}`}
                          {item.preferredModel ? ` · ${item.preferredModel}` : ''}
                          {item.secretMask ? ` · Key ${item.secretMask}` : ''}
                        </small>
                      </div>
                      <span className={`ko-sim-badge ${item.status === 'ready' ? (isActive ? 'ok' : '') : 'warn'}`}>
                        {isActive ? 'Aktif' : item.status === 'cooldown' ? `Cooldown ${coolTxt}` : item.status === 'needs_login' ? 'Perlu Login' : 'Siap'}
                      </span>
                    </div>
                    {gCools.length > 0 && <small className="ko-ai-pool-warn">Limit grup: {gCools.join(' · ')}</small>}
                    {item.lastError && (
                      <small className="ko-ai-pool-warn">
                        <IconLabel icon="alert" size={12}>{item.lastError}</IconLabel>
                      </small>
                    )}
                    <div className="ko-ai-pool-btns">
                      {onActivateAccount && (
                        <button
                          type="button"
                          className={
                            !(item.kind === 'antigravity_oauth' && item.email && account?.email?.toLowerCase() !== item.email.toLowerCase()) &&
                            isActive
                              ? 'is-on'
                              : undefined
                          }
                          disabled={busy || loginSession?.active}
                          onClick={() => onActivateAccount(item.id, item.kind === 'antigravity_oauth' ? 'no-browser' : undefined)}
                        >
                          {item.kind === 'antigravity_oauth' && item.email && account?.email?.toLowerCase() !== item.email.toLowerCase() ? (
                            <IconLabel icon="repeat" size={13}>Swap &amp; Login</IconLabel>
                          ) : isActive ? (
                            <IconLabel icon="check" size={13}>Dipakai</IconLabel>
                          ) : (
                            <IconLabel icon="play" size={13}>Pakai</IconLabel>
                          )}
                        </button>
                      )}
                      {onTestAccount && item.kind !== 'antigravity_oauth' && item.kind !== 'custom_cli' && (
                        <button
                          type="button"
                          disabled={busy || accTestBusy}
                          onClick={() => onTestAccount({ id: item.id })}
                          title="Tes koneksi & refresh daftar model"
                        >
                          <IconLabel icon="plug" size={12}>Tes</IconLabel>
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
                          aria-label="Hapus profil"
                        >
                          <AppIcon name="close" size={13} />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {onSaveFloorOverride && (
            <div className="ko-ai-floor-box">
              <div className="ko-ai-floor-head">
                <b>Engine AI per Lantai (Lt. 1 Inventori vs Lt. 2 Akuntansi)</b>
                <small>Lantai 1 &amp; Lantai 2 bisa memakai engine berbeda (Antigravity / Claude / OpenAI-Compatible CipRouter)</small>
              </div>
              <div className="ko-ai-floor-grid">
                {([1, 2] as const).map((fl) => {
                  const flKey = String(fl) as '1' | '2';
                  const flAuth = floorAccess?.floors?.[flKey];
                  const flLocked = Boolean(workerOnline && flAuth?.required && !flAuth.unlocked);
                  const readInfo = ai?.floorReadiness?.[flKey];
                  const chosenAcc = accounts.find((a) => a.id === floorAccDraft[fl]);
                  const modelSuggestions = chosenAcc?.cachedModels?.length
                    ? chosenAcc.cachedModels
                    : chosenAcc?.preferredModel
                      ? [chosenAcc.preferredModel]
                      : models.map((m) => m.id);
                  return (
                    <div key={fl} className="ko-ai-floor-row">
                      <div className="ko-ai-floor-top">
                        <b>{fl === 1 ? 'Lantai 1 · Inventori' : 'Lantai 2 · Akuntansi'}</b>
                        <span className={`ko-sim-badge ${readInfo?.ready ? 'ok' : 'warn'}`}>
                          {readInfo?.ready ? `Siap · ${readInfo.label}` : 'Perlu Login / Pilih Engine'}
                        </span>
                      </div>
                      <div className="ko-ai-floor-ctrl">
                        <select
                          value={floorAccDraft[fl]}
                          disabled={!workerOnline || flLocked || floorOverrideBusy === fl}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setFloorAccDraft((prev) => ({ ...prev, [fl]: nextId }));
                            const hit = accounts.find((a) => a.id === nextId);
                            if (hit?.preferredModel) {
                              setFloorModelDraft((prev) => ({ ...prev, [fl]: hit.preferredModel || '' }));
                            }
                          }}
                        >
                          <option value="">Default Global (Antigravity / Pool Aktif)</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {`${a.label} (${a.kind === 'openai_compat' ? 'OpenAI-Compat' : a.kind === 'claude_cli' ? 'Claude CLI' : a.kind === 'anthropic_api' ? 'Anthropic API' : a.kind === 'custom_cli' ? 'CLI' : 'Antigravity'})`}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          list={`ko-floor-models-${fl}`}
                          value={floorModelDraft[fl]}
                          disabled={!workerOnline || flLocked || floorOverrideBusy === fl}
                          placeholder={flLocked ? `Buka Key Lt.${fl} dulu` : 'Model opsional (default profil)'}
                          onChange={(e) => setFloorModelDraft((prev) => ({ ...prev, [fl]: e.target.value }))}
                        />
                        <datalist id={`ko-floor-models-${fl}`}>
                          {modelSuggestions.slice(0, 60).map((m) => (
                            <option key={m} value={m} />
                          ))}
                        </datalist>
                        <button
                          type="button"
                          className="ko-sim-primary"
                          disabled={!workerOnline || flLocked || floorOverrideBusy === fl}
                          onClick={async () => {
                            setFloorOverrideBusy(fl);
                            try {
                              await onSaveFloorOverride(fl, { accountId: floorAccDraft[fl], model: floorModelDraft[fl].trim() });
                            } finally {
                              setFloorOverrideBusy(null);
                            }
                          }}
                        >
                          {floorOverrideBusy === fl ? <AppIcon name="loader" size={13} /> : `Terapkan Lt.${fl}`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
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
            <li>Login akun Google Antigravity pada kartu <b>Akun Antigravity</b> di samping.</li>
            <li>Buka tab <b>Koneksi</b> untuk mengisi JWT Amora, Git Push (<code>GIT_USERNAME</code> &amp; <code>GIT_TOKEN</code>), dan cek MCP DB per lantai.</li>
            <li>Buka <b>Kanban</b> untuk melihat task masuk atau klik <b>Eksekusi AI</b> di <b>Maintenance PDAM</b>.</li>
          </ol>
        </div>
      ) : (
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
          <button type="submit" className="ko-sim-primary" disabled={busy}>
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
      )}
      </div>

      {showUsageAnalytics && (
      <div className="ko-sim-card ko-setting-full">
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
            Belum ada pemakaian token per task {isViewingToday ? 'hari ini' : `pada ${formatIndoDateInput(viewDate)}`}. Klik Eksekusi pada task untuk mencatat token.
          </small>
        )}
      </div>
      )}
      </div>
      )}

      {tab === 'skills' && (
        <SkillsTab
          skills={skills}
          workerOnline={workerOnline}
          busy={skillsBusy}
          onRefresh={() => onRefreshSkills?.()}
          onSaveSkill={(payload, isEdit) => (onSaveSkill ? onSaveSkill(payload, isEdit) : false)}
          onToggleSkill={(id, enabled) => onToggleSkill?.(id, enabled)}
          onDeleteSkill={(id) => onDeleteSkill?.(id)}
        />
      )}

      {tab === 'koneksi' && (() => {
        const setupSummary = workerOnline && integrations ? evaluateInitialSetup(integrations, activeFloor) : null;
        const singleMissingFl =
          setupSummary && setupSummary.incompleteFloors.length === 1 ? setupSummary.incompleteFloors[0]! : null;
        return (
        <div className="ko-sim-body ko-sim-kb-body">
          {setupSummary && !setupSummary.allReady && (
            <div className="ko-sim-card ko-koneksi-checklist is-warn">
              <div className="ko-sim-card-top">
                <b>
                  <IconLabel icon="alert" size={15}>
                    {singleMissingFl
                      ? `Pengaturan Awal Wajib · ${singleMissingFl.label} (${singleMissingFl.doneCount}/${singleMissingFl.totalCount} Siap)`
                      : `Pengaturan Awal Wajib (${setupSummary.doneCount}/${setupSummary.totalCount} Siap)`}
                  </IconLabel>
                </b>
                <span className="ko-sim-badge warn">
                  {setupSummary.missingItems.length} Perlu Diisi
                </span>
              </div>
              <small>
                {singleMissingFl
                  ? `Lengkapi seluruh poin bertanda peringatan untuk ${singleMissingFl.label} di kartu Koneksi (kiri) dan Notifikasi Email (kanan).`
                  : 'Lengkapi seluruh poin bertanda peringatan per lantai di kartu Koneksi (kiri) dan Notifikasi Email (kanan).'}
              </small>
              <div className="ko-koneksi-floors-list">
                {setupSummary.incompleteFloors.map((fl) => (
                  <div key={fl.floor} className="ko-koneksi-floor-group">
                    {setupSummary.incompleteFloors.length > 1 && (
                      <div className="ko-koneksi-floor-head">
                        <b>{fl.label}</b>
                        <span>{fl.doneCount}/{fl.totalCount} Siap</span>
                      </div>
                    )}
                    <div className="ko-koneksi-chk-chips">
                      {fl.items.map((it) => (
                        <span key={`${fl.floor}-${it.id}`} className={`ko-koneksi-chk-chip ${it.ok ? 'ok' : 'warn'}`} title={it.statusText}>
                          <IconLabel icon={it.ok ? 'check-circle' : 'alert'} size={12} gap={4}>
                            {`${it.title}: ${it.statusText}`}
                          </IconLabel>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="ko-sim-card ko-know-conn-card">
            <div className="ko-sim-card-top ko-know-conn-head">
              <div>
                <b>Koneksi Worker, Amora, Git &amp; MCP</b>
                <small className="ko-know-sub">Atur Token JWT Amora, Kredensial Git Push &amp; uji MCP per lantai</small>
              </div>
              <span className={`ko-sim-badge ${workerOnline ? 'ok' : ''}`}>{workerOnline ? 'Online' : 'Offline'}</span>
            </div>

            <div className="ko-know-summary-grid">
              {(() => {
                const statusBadgeFromRaw = (raw: string): { icon: AppIconName; label: string } => {
                  const clean = stripLeadingStatusEmoji(raw);
                  if (raw.includes('❌')) return { icon: 'x-circle', label: clean };
                  if (raw.includes('⚠')) return { icon: 'alert', label: clean };
                  if (raw.includes('✅') || raw.includes('✓')) return { icon: 'check-circle', label: clean };
                  return { icon: 'info', label: clean };
                };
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
                      return `✅ Auto-Sync (${integrations.amora.database || integrations.amora.tool || 'MCP'})`;
                    }
                    if (fInfo?.configured) {
                      return `✅ Aktif · Write-Back ${fInfo.writeBackEnabled ? 'ON' : 'OFF'}`;
                    }
                    return '⚪ JWT belum diisi';
                  }
                  if (connectionTest) {
                    if (!connectionTest.amora.configured) return '⚠️ JWT belum diisi';
                    return `${connectionTest.amora.ok ? '✅' : '⚠️'} ${connectionTest.amora.message}`;
                  }
                  if (integrations?.amora.configured) {
                    return integrations.amora.mode === 'rest'
                      ? `✅ Aktif · Write-Back ${integrations.amora.writeBackEnabled ? 'ON' : 'OFF'}`
                      : `✅ Auto-Sync (${integrations.amora.database || integrations.amora.tool || 'MCP'})`;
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
                  : `✅ ${skills.filter((s) => s.enabled).length} aktif · ${skills.length} total`;
                const emSum = integrations?.email;
                const emRecipTotal =
                  (emSum?.toGlobalList.length || 0) + (emSum?.toFloor1List.length || 0) + (emSum?.toFloor2List.length || 0);
                const emVerifyOk = Boolean(emSum?.lastVerifyStatus?.ok || emSum?.lastTestStatus?.ok);
                const emVerifyErr =
                  emSum?.lastTestStatus?.ok === false
                    ? emSum.lastTestStatus.error
                    : emSum?.lastVerifyStatus?.ok === false
                      ? emSum.lastVerifyStatus.error
                      : null;
                const emailSummaryText = !emSum || !emSum.enabled
                  ? '⚪ Nonaktif'
                  : !emSum.configured
                    ? `⚠️ ${!emSum.smtpConfigured ? 'SMTP belum lengkap' : 'Penerima belum diisi'}`
                    : emVerifyErr
                      ? `❌ Gagal SMTP: ${emVerifyErr}`
                      : emVerifyOk
                        ? `✅ Terverifikasi · ${emSum.host} (${emRecipTotal} penerima)`
                        : `✅ Siap · ${emSum.host} (${emRecipTotal} penerima)`;
                const amoraParsed = statusBadgeFromRaw(amoraText);
                const gitParsed = statusBadgeFromRaw(gitSummaryText);
                const mcpParsed = statusBadgeFromRaw(mcpSummaryText);
                const skillsParsed = statusBadgeFromRaw(skillsText);
                const emailParsed = statusBadgeFromRaw(emailSummaryText);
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
                      <b title={amoraParsed.label}>
                        <IconLabel icon={amoraParsed.icon} size={13} gap={5}>{amoraParsed.label}</IconLabel>
                      </b>
                    </div>
                    <div className="ko-know-summary-item">
                      <small>Git Push (Branch)</small>
                      <b title={gitParsed.label}>
                        <IconLabel icon={gitParsed.icon} size={13} gap={5}>{gitParsed.label}</IconLabel>
                      </b>
                    </div>
                    <div className="ko-know-summary-item">
                      <small>MCP Database</small>
                      <b title={mcpParsed.label}>
                        <IconLabel icon={mcpParsed.icon} size={13} gap={5}>{mcpParsed.label}</IconLabel>
                      </b>
                    </div>
                    <div className="ko-know-summary-item">
                      <small>Custom Skills</small>
                      <b title={skillsParsed.label}>
                        <IconLabel icon={skillsParsed.icon} size={13} gap={5}>{skillsParsed.label}</IconLabel>
                      </b>
                    </div>
                    <div className="ko-know-summary-item is-wide">
                      <small>Notifikasi Email (09:00 &amp; Task Done)</small>
                      <b title={emailParsed.label}>
                        <IconLabel icon={emailParsed.icon} size={13} gap={5}>{emailParsed.label}</IconLabel>
                      </b>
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
                  ? mcpTest.message
                  : mcpCfg?.configured
                    ? `Siap · ${mcpCfg.database}`
                    : 'Belum disetel (.env)';
                const mcpStatusIcon: AppIconName = mcpTest
                  ? (mcpTest.ok ? 'check-circle' : 'alert')
                  : mcpCfg?.configured
                    ? 'check-circle'
                    : 'info';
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
                            <IconLabel icon={floorKeyLocked ? 'lock' : 'unlock'} size={11} gap={4}>
                              {floorKeyLocked ? 'Key Terkunci' : 'Key Terbuka'}
                            </IconLabel>
                          </span>
                        )}
                        {keyRequired && !floorKeyLocked && onLockFloor && (
                          <button
                            type="button"
                            className="ko-floor-mini-lock-btn"
                            onClick={() => void onLockFloor(fl)}
                            title={`Kunci kembali Key Lantai ${fl}`}
                          >
                            <IconLabel icon="lock" size={12} gap={4}>Kunci</IconLabel>
                          </button>
                        )}
                        <span className={`ko-sim-badge ${floorReady ? 'ok' : fMeta?.expired ? 'warn' : ''}`}>
                          {jwtTest?.ok ? (
                            <IconLabel icon="check-circle" size={11} gap={4}>Terhubung</IconLabel>
                          ) : fMeta?.valid && !fMeta.expired ? (
                            'JWT Aktif'
                          ) : (
                            'Belum Lengkap'
                          )}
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
                          {fkBusy === fl ? (
                            <AppIcon name="loader" size={13} />
                          ) : (
                            <IconLabel icon="unlock" size={13}>{`Buka Lt.${fl}`}</IconLabel>
                          )}
                        </button>
                        {fkErr[fl] && (
                          <small className="ko-floor-auth-err">
                            <IconLabel icon="alert" size={12}>{fkErr[fl]}</IconLabel>
                          </small>
                        )}
                      </form>
                    )}

                    <div className="ko-know-kv-list">
                      <div className="ko-know-kv-row">
                        <span className="ko-know-kv-k">MCP DB</span>
                        <span className="ko-know-kv-v" title={mcpStatusText}>
                          <IconLabel icon={mcpStatusIcon} size={13} gap={5}>{mcpStatusText}</IconLabel>
                        </span>
                      </div>
                      <div className="ko-know-kv-row">
                        <span className="ko-know-kv-k">JWT Amora</span>
                        <span className="ko-know-kv-v">
                          {!fMeta ? (
                            <span className="ko-know-muted">Belum diisi · task Amora Lt.{fl} nonaktif</span>
                          ) : fMeta.expired ? (
                            <span className="ko-know-warn">
                              <IconLabel icon="alert" size={13} gap={5}>Kedaluwarsa · tempel JWT baru</IconLabel>
                            </span>
                          ) : fMeta.valid ? (
                            <>
                              <IconLabel icon="check-circle" size={13} gap={5}>
                                {`Aktif${fMeta.username ? ` · #${fMeta.username}` : ''}${
                                  fMeta.expiresInDays !== null && fMeta.expiresInDays !== undefined
                                    ? ` · ~${Math.round(fMeta.expiresInDays)} hari`
                                    : ''
                                }`}
                              </IconLabel>
                              {sourceLabel && <em className="ko-know-src-pill">{sourceLabel}</em>}
                            </>
                          ) : (
                            <span className="ko-know-warn">
                              <IconLabel icon="alert" size={13} gap={5}>Format JWT tidak valid</IconLabel>
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="ko-know-kv-row">
                        <span className="ko-know-kv-k">Git Push</span>
                        <span className="ko-know-kv-v">
                          {gitInfo?.configured ? (
                            <>
                              <IconLabel icon="check-circle" size={13} gap={5}>
                                {`Siap · ${gitInfo.username || 'token'}${gitInfo.tokenMask ? ` (${gitInfo.tokenMask})` : ''}`}
                              </IconLabel>
                              {gitSourceLabel && <em className="ko-know-src-pill">{gitSourceLabel}</em>}
                            </>
                          ) : (
                            <span className="ko-know-muted">Belum diisi · isi GIT_USERNAME &amp; GIT_TOKEN</span>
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
                          {busyNow ? <AppIcon name="loader" size={14} /> : `Simpan Lt.${fl}`}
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
                            {gitBusyNow ? <AppIcon name="loader" size={14} /> : 'Simpan Git'}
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

                    {(() => {
                      const rst = integrations?.rustrak?.floors?.[String(fl)];
                      const rstTest = connectionTest?.rustrak?.floors?.[String(fl)];
                      const projDraft = rustrakProjectsDraft[fl];
                      const tokDraft = rustrakTokenDraft[fl];
                      const rstBusy = rustrakBusyFloor === fl;
                      return (
                        <div className="ko-rustrak-cfg-wrap">
                          <div className="ko-know-kv-row">
                            <span className="ko-know-kv-k">Rustrak + Replay</span>
                            <span className="ko-know-kv-v">
                              {rst?.configured ? (
                                <>
                                  <IconLabel icon="check-circle" size={13} gap={5}>
                                    {`Aktif · Project ${rst.projectIds.join(', ')}${rst.autoSync ? ' · Poll 2m' : ''}`}
                                  </IconLabel>
                                  {rstTest?.message && <em className="ko-know-src-pill">{rstTest.ok ? 'OK' : 'Cek'}</em>}
                                </>
                              ) : (
                                <span className="ko-know-muted">Belum aktif · isi Project ID &amp; API Token Rustrak</span>
                              )}
                            </span>
                          </div>
                          {onSaveRustrakConfig && (
                            <form
                              className="ko-rustrak-cfg-form"
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (rustrakBusyFloor !== null || floorKeyLocked) return;
                                const pStr = (projDraft || (rst?.projectIds?.join(',') ?? '')).trim();
                                const tStr = tokDraft.trim();
                                if (!pStr && !tStr) return;
                                setRustrakBusyFloor(fl);
                                try {
                                  const out = await onSaveRustrakConfig(fl, {
                                    ...(pStr ? { projectIds: pStr } : {}),
                                    ...(tStr ? { apiToken: tStr } : {}),
                                    autoSync: true,
                                  });
                                  if (out.ok) setRustrakTokenDraft((prev) => ({ ...prev, [fl]: '' }));
                                } finally {
                                  setRustrakBusyFloor(null);
                                }
                              }}
                            >
                              <input
                                type="text"
                                value={projDraft}
                                onChange={(e) => setRustrakProjectsDraft((prev) => ({ ...prev, [fl]: e.target.value }))}
                                placeholder={rst?.projectIds?.length ? `Project IDs (${rst.projectIds.join(',')})` : `Project IDs (mis. 1,2)`}
                                disabled={!workerOnline || rstBusy || floorKeyLocked}
                                autoComplete="off"
                              />
                              <input
                                type="password"
                                value={tokDraft}
                                onChange={(e) => setRustrakTokenDraft((prev) => ({ ...prev, [fl]: e.target.value }))}
                                placeholder={rst?.tokenConfigured ? 'Token Rustrak baru (opsional)' : `API Token Rustrak Lt.${fl}`}
                                disabled={!workerOnline || rstBusy || floorKeyLocked}
                                autoComplete="new-password"
                              />
                              <button
                                type="submit"
                                className="ko-sim-primary"
                                disabled={!workerOnline || rustrakBusyFloor !== null || floorKeyLocked || (!projDraft.trim() && !tokDraft.trim())}
                              >
                                {rstBusy ? <AppIcon name="loader" size={14} /> : 'Simpan'}
                              </button>
                              {onSyncRustrak && rst?.configured && (
                                <button
                                  type="button"
                                  disabled={!workerOnline || rustrakBusyFloor !== null || floorKeyLocked}
                                  onClick={() => onSyncRustrak(fl)}
                                  title="Minta agen Anomali cek isu Rustrak & lapor ke PM sekarang"
                                >
                                  Tarik Isu
                                </button>
                              )}
                            </form>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>

            {onTestConnections && (
              <button type="button" className="ko-sim-primary ko-know-test-btn" disabled={!workerOnline || connectionTestBusy} onClick={onTestConnections}>
                <IconLabel icon={connectionTestBusy ? 'loader' : 'plug'} size={14}>
                  {connectionTestBusy ? 'Menguji Koneksi...' : 'Test Koneksi MCP, Amora, Rustrak & Skills'}
                </IconLabel>
              </button>
            )}
          </div>

          {onSaveEmailConfig && (() => {
            const em = integrations?.email;
            const k1 = floorAccess?.floors?.['1'];
            const k2 = floorAccess?.floors?.['2'];
            const f1Locked = Boolean(workerOnline && k1?.required && !k1?.unlocked);
            const f2Locked = Boolean(workerOnline && k2?.required && !k2?.unlocked);
            const anyFloorLocked = f1Locked || f2Locked;
            const lastDeliv = em?.lastAnomalyDelivery;
            const lastTaskDeliv = em?.lastTaskDelivery;
            const lastVer = em?.lastVerifyStatus;
            const lastTest = em?.lastTestStatus;
            const verifiedOk = Boolean(lastVer?.ok || lastTest?.ok);
            const verifyErr =
              lastTest?.ok === false ? lastTest.error : lastVer?.ok === false ? lastVer.error : null;

            const parsePreview = (raw: string) => {
              const tokens = raw
                .split(/[,;\s\n]+/)
                .map((x) => x.trim())
                .filter(Boolean);
              const invalid = tokens.filter((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
              const valid = tokens.filter((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
              return { validCount: valid.length, invalid };
            };
            const pGlobal = parsePreview(emailGlobalDraft);
            const pF1 = parsePreview(emailFloor1Draft);
            const pF2 = parsePreview(emailFloor2Draft);

            const isDirty = Boolean(
              em &&
                (emailEnabledDraft !== (em.enabled !== false) ||
                  smtpHostDraft.trim() !== (em.host || '') ||
                  String(Number(smtpPortDraft) || 587) !== String(em.port || 587) ||
                  smtpSecureDraft !== Boolean(em.secure) ||
                  smtpUserDraft.trim() !== (em.user || '') ||
                  smtpPassDraft.trim() !== '' ||
                  smtpFromDraft.trim() !== (em.from && em.from !== 'kantor-ai@localhost' ? em.from : '') ||
                  emailGlobalDraft.trim() !== (em.toGlobalText || '') ||
                  (!f1Locked && emailFloor1Draft.trim() !== (em.toFloor1Text || '')) ||
                  (!f2Locked && emailFloor2Draft.trim() !== (em.toFloor2Text || ''))),
            );

            const badgeClass = !em?.enabled
              ? ''
              : !em?.configured
                ? 'warn'
                : verifyErr
                  ? 'warn'
                  : verifiedOk
                    ? 'ok'
                    : 'warn';
            const badgeText = !em?.enabled
              ? 'Nonaktif'
              : !em?.configured
                ? 'Belum Lengkap'
                : verifyErr
                  ? 'SMTP Gagal'
                  : verifiedOk
                    ? 'Terverifikasi'
                    : 'Siap';
            const badgeIcon: AppIconName | null = !em?.enabled || !em?.configured
              ? null
              : verifyErr
                ? 'x-circle'
                : 'check-circle';

            return (
              <div className="ko-sim-card ko-email-card">
                <div className="ko-sim-card-top ko-know-conn-head">
                  <div>
                    <b>
                      <IconLabel icon="mail" size={15}>Notifikasi Email (Anomali &amp; Task Selesai)</IconLabel>
                    </b>
                    <small className="ko-know-sub">
                      Anomali otomatis tiap 09:00 WIB · Task saat berstatus Done
                    </small>
                  </div>
                  <span className={`ko-sim-badge ${badgeClass}`}>
                    {badgeIcon ? <IconLabel icon={badgeIcon} size={11} gap={4}>{badgeText}</IconLabel> : badgeText}
                  </span>
                </div>

                {anyFloorLocked && (
                  <small className="ko-email-lock-hint">
                    <IconLabel icon="lock" size={13}>
                      <>Key lantai masih terkunci — buka Key di panel <b>Koneksi</b> sebelah kiri untuk mengubah SMTP atau penerima.</>
                    </IconLabel>
                  </small>
                )}

                <div className="ko-email-head-row">
                  <label className="ko-email-toggle">
                    <input
                      type="checkbox"
                      checked={emailEnabledDraft}
                      disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                      onChange={(e) => setEmailEnabledDraft(e.target.checked)}
                    />
                    <span>Aktifkan kirim otomatis pukul 09:00 WIB</span>
                  </label>
                  {isDirty && <span className="ko-email-dirty-pill">Belum disimpan</span>}
                </div>

                <div className="ko-email-section">
                  <div className="ko-email-section-title">
                    <span>1. Server SMTP (nodemailer)</span>
                    <div className="ko-email-presets">
                      <button
                        type="button"
                        className={smtpHostDraft === 'smtp.gmail.com' && smtpPortDraft === '587' ? 'is-active' : ''}
                        disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                        onClick={() => {
                          setSmtpHostDraft('smtp.gmail.com');
                          setSmtpPortDraft('587');
                          setSmtpSecureDraft(false);
                        }}
                        title="Isi cepat host Gmail & Port 587 STARTTLS"
                      >
                        Gmail (587)
                      </button>
                      <button
                        type="button"
                        className={smtpPortDraft === '465' && smtpSecureDraft ? 'is-active' : ''}
                        disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                        onClick={() => {
                          setSmtpPortDraft('465');
                          setSmtpSecureDraft(true);
                        }}
                        title="Ubah Port 465 SSL/TLS Langsung"
                      >
                        SSL (465)
                      </button>
                    </div>
                  </div>

                  <div className="ko-email-grid-2">
                    <label className="ko-email-field">
                      <span>SMTP Host</span>
                      <input
                        type="text"
                        value={smtpHostDraft}
                        onChange={(e) => setSmtpHostDraft(e.target.value)}
                        placeholder="smtp.gmail.com"
                        disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                      />
                    </label>
                    <label className="ko-email-field">
                      <span>Port</span>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={smtpPortDraft}
                        onChange={(e) => setSmtpPortDraft(e.target.value)}
                        placeholder="587"
                        disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                      />
                    </label>
                  </div>

                  <div className="ko-email-grid-2">
                    <label className="ko-email-field">
                      <span>Username SMTP</span>
                      <input
                        type="text"
                        value={smtpUserDraft}
                        onChange={(e) => setSmtpUserDraft(e.target.value)}
                        placeholder="email@gmail.com"
                        disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                      />
                    </label>
                    <div className="ko-email-field">
                      <span>Password / App Password</span>
                      <div className="ko-email-pass-wrap">
                        <input
                          type={showSmtpPass ? 'text' : 'password'}
                          value={smtpPassDraft}
                          onChange={(e) => setSmtpPassDraft(e.target.value)}
                          placeholder={em?.hasPass ? `Tersimpan (${em.passMask})` : 'App Password / Pass'}
                          disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          className="ko-email-eye-btn"
                          onClick={() => setShowSmtpPass((v) => !v)}
                          aria-label={showSmtpPass ? 'Sembunyikan password' : 'Tampilkan password'}
                          title={showSmtpPass ? 'Sembunyikan password' : 'Tampilkan password'}
                        >
                          <AppIcon name={showSmtpPass ? 'eye-off' : 'eye'} size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="ko-email-grid-2">
                    <label className="ko-email-field">
                      <span>Email Pengirim (From)</span>
                      <input
                        type="text"
                        value={smtpFromDraft}
                        onChange={(e) => setSmtpFromDraft(e.target.value)}
                        placeholder={smtpUserDraft || 'Kantor AI <noreply@domain>'}
                        disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                      />
                    </label>
                    <label className="ko-email-toggle" style={{ alignSelf: 'end', paddingBottom: 6 }}>
                      <input
                        type="checkbox"
                        checked={smtpSecureDraft}
                        disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                        onChange={(e) => setSmtpSecureDraft(e.target.checked)}
                      />
                      <span>SSL/TLS Langsung (465)</span>
                    </label>
                  </div>
                </div>

                <div className="ko-email-section">
                  <div className="ko-email-section-title">
                    <span>2. Penerima Email (pisahkan koma jika &gt; 1)</span>
                    {em?.recipientsSource && em.recipientsSource !== 'none' && (
                      <em className="ko-know-src-pill">{em.recipientsSource === 'db_secret' ? 'Setting UI' : '.env'}</em>
                    )}
                  </div>

                  <label className="ko-email-field">
                    <span className="ko-email-lbl-row">
                      <IconLabel icon="globe" size={13}>Global · Seluruh Lantai (Lt. 1 Inventori &amp; Lt. 2 Akuntansi)</IconLabel>
                      {pGlobal.validCount > 0 && <em className="ko-email-count-ok">{pGlobal.validCount} penerima</em>}
                    </span>
                    <input
                      type="text"
                      value={emailGlobalDraft}
                      onChange={(e) => setEmailGlobalDraft(e.target.value)}
                      placeholder={anyFloorLocked ? 'Buka Key Lantai untuk ubah penerima Global' : 'mis. spv@pdam.id, lead@aurora.id'}
                      disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                    />
                    {pGlobal.invalid.length > 0 && (
                      <small className="ko-email-field-err">
                        <IconLabel icon="alert" size={12}>{`Format email tidak valid: ${pGlobal.invalid.join(', ')}`}</IconLabel>
                      </small>
                    )}
                  </label>

                  {(activeFloor === 1 || activeFloor === 'all') && (
                    <div className="ko-email-field">
                      <span className="ko-email-lbl-row">
                        <IconLabel icon="building" size={13}>Khusus Lantai 1 · Inventori Saja</IconLabel>
                        {pF1.validCount > 0 && <em className="ko-email-count-ok">{pF1.validCount} penerima</em>}
                      </span>
                      <div className="ko-email-row-save">
                        <input
                          type="text"
                          value={emailFloor1Draft}
                          onChange={(e) => setEmailFloor1Draft(e.target.value)}
                          placeholder={f1Locked ? 'Buka Key Lt.1 untuk ubah email Lt.1' : 'mis. pic-inventori@pdam.id'}
                          disabled={!workerOnline || f1Locked || emailBusy !== null}
                        />
                        <button
                          type="button"
                          className="ko-sim-primary"
                          disabled={!workerOnline || f1Locked || emailBusy !== null}
                          onClick={async () => {
                            setEmailBusy('f1');
                            try {
                              const out = await onSaveEmailConfig({ toFloor1: emailFloor1Draft });
                              if (out?.message) setEmailLocalNotice(out.message);
                            } finally {
                              setEmailBusy(null);
                            }
                          }}
                        >
                          {emailBusy === 'f1' ? <AppIcon name="loader" size={14} /> : 'Simpan Lt.1'}
                        </button>
                      </div>
                      {pF1.invalid.length > 0 && (
                        <small className="ko-email-field-err">
                          <IconLabel icon="alert" size={12}>{`Format email tidak valid: ${pF1.invalid.join(', ')}`}</IconLabel>
                        </small>
                      )}
                    </div>
                  )}

                  {(activeFloor === 2 || activeFloor === 'all') && (
                    <div className="ko-email-field">
                      <span className="ko-email-lbl-row">
                        <IconLabel icon="bar-chart" size={13}>Khusus Lantai 2 · Akuntansi Saja</IconLabel>
                        {pF2.validCount > 0 && <em className="ko-email-count-ok">{pF2.validCount} penerima</em>}
                      </span>
                      <div className="ko-email-row-save">
                        <input
                          type="text"
                          value={emailFloor2Draft}
                          onChange={(e) => setEmailFloor2Draft(e.target.value)}
                          placeholder={f2Locked ? 'Buka Key Lt.2 untuk ubah email Lt.2' : 'mis. pic-akuntansi@pdam.id'}
                          disabled={!workerOnline || f2Locked || emailBusy !== null}
                        />
                        <button
                          type="button"
                          className="ko-sim-primary"
                          disabled={!workerOnline || f2Locked || emailBusy !== null}
                          onClick={async () => {
                            setEmailBusy('f2');
                            try {
                              const out = await onSaveEmailConfig({ toFloor2: emailFloor2Draft });
                              if (out?.message) setEmailLocalNotice(out.message);
                            } finally {
                              setEmailBusy(null);
                            }
                          }}
                        >
                          {emailBusy === 'f2' ? <AppIcon name="loader" size={14} /> : 'Simpan Lt.2'}
                        </button>
                      </div>
                      {pF2.invalid.length > 0 && (
                        <small className="ko-email-field-err">
                          <IconLabel icon="alert" size={12}>{`Format email tidak valid: ${pF2.invalid.join(', ')}`}</IconLabel>
                        </small>
                      )}
                    </div>
                  )}
                </div>

                <div className={`ko-email-acts${onSendAnomalyEmailNow ? '' : ' is-single'}`}>
                  <button
                    type="button"
                    className="ko-sim-primary"
                    disabled={!workerOnline || anyFloorLocked || emailBusy !== null}
                    onClick={async () => {
                      setEmailBusy('save');
                      try {
                        const out = await onSaveEmailConfig({
                          enabled: emailEnabledDraft,
                          host: smtpHostDraft,
                          port: Number(smtpPortDraft) || 587,
                          secure: smtpSecureDraft,
                          user: smtpUserDraft,
                          ...(smtpPassDraft.trim() ? { pass: smtpPassDraft.trim() } : {}),
                          from: smtpFromDraft,
                          toGlobal: emailGlobalDraft,
                          ...(!f1Locked ? { toFloor1: emailFloor1Draft } : {}),
                          ...(!f2Locked ? { toFloor2: emailFloor2Draft } : {}),
                        });
                        if (out.ok) setSmtpPassDraft('');
                        if (out?.message) setEmailLocalNotice(out.message);
                      } finally {
                        setEmailBusy(null);
                      }
                    }}
                  >
                    <AppIcon name={emailBusy === 'save' ? 'loader' : 'save'} size={14} />
                    <span>{emailBusy === 'save' ? 'Mengecek SMTP…' : 'Simpan & Cek'}</span>
                  </button>
                  {onSendAnomalyEmailNow && (
                    <button
                      type="button"
                      className="ko-email-send-btn"
                      disabled={!workerOnline || anyFloorLocked || emailBusy !== null || !em?.configured}
                      title="Jalankan audit MCP DB & kirim laporan anomali langsung ke email penerima"
                      onClick={async () => {
                        setEmailBusy('send');
                        try {
                          const out = await onSendAnomalyEmailNow();
                          if (out?.message) setEmailLocalNotice(out.message);
                        } finally {
                          setEmailBusy(null);
                        }
                      }}
                    >
                      <AppIcon name={emailBusy === 'send' ? 'loader' : 'send'} size={14} />
                      <span>{emailBusy === 'send' ? 'Memproses…' : 'Kirim Laporan'}</span>
                    </button>
                  )}
                </div>
                <AutoNotice as="small" className="ko-sim-notice" message={emailLocalNotice} onDone={() => setEmailLocalNotice(null)} />

                {lastDeliv && (
                  <div className="ko-email-history">
                    <div className="ko-ico-label">
                      <b>Pengiriman Laporan Anomali Terakhir:</b>
                      <span>{formatJakartaDateTime(lastDeliv.at)}</span>
                      <IconLabel
                        icon={lastDeliv.ok ? 'check-circle' : lastDeliv.partialOk ? 'alert' : 'x-circle'}
                        size={13}
                        gap={4}
                      >
                        {lastDeliv.ok ? 'Berhasil' : lastDeliv.partialOk ? 'Sebagian' : 'Gagal'}
                      </IconLabel>
                    </div>
                    {lastDeliv.deliveries?.length > 0 && (
                      <div className="ko-email-history-pills">
                        {lastDeliv.deliveries.map((d) => (
                          <span key={d.scope} className={`ko-sim-badge ${d.ok ? 'ok' : 'warn'}`} title={d.error || d.to.join(', ')}>
                            {d.scope === 'global' ? 'Global' : d.scope === 'floor1' ? 'Lt.1' : 'Lt.2'} · {d.ok ? `${d.totalCount} kasus` : 'Gagal'}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {lastTaskDeliv && (
                  <div className="ko-email-history">
                    <div className="ko-ico-label">
                      <b>Notif Task Selesai Terakhir ({lastTaskDeliv.ticketId}):</b>
                      <span>{formatJakartaDateTime(lastTaskDeliv.at)}</span>
                      <IconLabel
                        icon={lastTaskDeliv.ok ? 'check-circle' : lastTaskDeliv.partialOk ? 'alert' : 'x-circle'}
                        size={13}
                        gap={4}
                      >
                        {lastTaskDeliv.ok ? 'Berhasil' : lastTaskDeliv.partialOk ? 'Sebagian' : 'Gagal'}
                      </IconLabel>
                    </div>
                    {lastTaskDeliv.deliveries?.length > 0 && (
                      <div className="ko-email-history-pills">
                        {lastTaskDeliv.deliveries.map((d) => (
                          <span key={`td-${d.scope}`} className={`ko-sim-badge ${d.ok ? 'ok' : 'warn'}`} title={d.error || d.to.join(', ')}>
                            {d.scope === 'global' ? 'Global' : d.scope === 'floor1' ? 'Lt.1' : 'Lt.2'} · {d.ok ? 'Terkirim' : 'Gagal'}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <TelegramSettingCard
            telegram={integrations?.telegram}
            workerOnline={workerOnline}
            activeFloor={activeFloor}
            floorAccess={floorAccess}
            onTelegramUpdated={onTelegramUpdated}
            onNotify={onNotify}
          />
        </div>
        );
      })()}

      {tab === 'knowledge' && (
        <div className={`ko-sim-body ko-sim-kb-body ko-setting-kb-grid${floorApps.length === 1 ? ' is-single-floor' : ''}`}>
          <div className="ko-sim-card ko-setting-full">
            <div className="ko-sim-card-top">
              <b>Alur Kerja Kantor AI</b>
              <span className="ko-sim-badge ok">4 Langkah</span>
            </div>
            <ol className="ko-guide-steps">
              <li><b>Setup Koneksi:</b> Login Antigravity di <b>AI &amp; Token</b>, lalu isi JWT Amora &amp; Git Push di tab <b>Koneksi</b>.</li>
              <li><b>Kelola Task:</b> Buka <b>Kanban</b> untuk memantau task Amora, berdiskusi di komentar, atau klik <b>+ Buat Task</b>.</li>
              <li><b>Eksekusi AI:</b> Pilih task lalu klik <b>Eksekusi AI</b> di <b>Maintenance PDAM</b> sampai selesai &amp; QA lulus.</li>
              <li><b>Review &amp; Push:</b> Klik <b>Diff Kode</b> lalu <b>Push Branch</b> ke origin, kemudian merge manual ke <code>development</code> → <code>production</code>.</li>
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
        </div>
      </div>
    </div>
  );
}
