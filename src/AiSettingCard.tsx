import { useEffect, useRef, useState } from 'react';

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

export interface AiSettingsState {
  model: string;
  fastModel?: string;
  executionSpeed?: 'auto' | 'fast' | 'full';
  tokenBudget: number;
  daily: AiDailyUsage;
  remainingTokens: number;
  tasks: AiTaskUsage[];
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
  liveUsage?: AiLiveTokenUsage | null;
  busy?: boolean;
  notice?: string | null;
  onRefreshQuota: () => void;
  onSaveSettings: (patch: {
    model?: string;
    fastModel?: string;
    executionSpeed?: 'auto' | 'fast' | 'full';
    tokenBudget?: number;
    resetUsage?: boolean;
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

export default function AiSettingCard({ open, ai, models, liveTicketId, liveUsage, busy, notice, onRefreshQuota, onSaveSettings }: Props) {
  const [budgetDraft, setBudgetDraft] = useState(String(ai?.tokenBudget ?? 1_000_000));
  const [nowTick, setNowTick] = useState(() => Date.now());
  const budgetEditing = useRef(false);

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

  const usedToday = (daily?.totalTokens ?? 0) + liveTot;
  const remaining = Math.max(0, budget - usedToday);
  const remainPct = budget > 0 ? Math.max(0, Math.min(100, Math.round((remaining / budget) * 100))) : 0;
  const tasks = ai?.tasks ?? [];
  const quota = ai?.quota ?? [];

  return (
    <section className="ko-sim ko-ai-card" aria-label="Pengaturan AI dan Token">
      <div className="ko-sim-head">
        <div>
          <b>Setting AI</b>
          <small>
            <span className="ko-ai-live-dot" aria-hidden="true" />
            Realtime · {fmtSyncedAgo(ai?.quotaUpdatedAt ?? null, nowTick)}
          </small>
        </div>
        <div className="ko-sim-head-acts">
          <button type="button" disabled={busy} onClick={onRefreshQuota} title="Sinkronkan kuota akun sekarang">
            {busy ? '⏳' : '↻ Sync'}
          </button>
        </div>
      </div>

      {notice && <small className="ko-sim-notice">{notice}</small>}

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
          <span className="ko-sim-badge">{daily?.date ?? '-'} · {daily?.runs ?? 0}x run</span>
        </div>
        <div className="ko-ai-daily-total">
          <b>{fmt(usedToday)}</b>
          <span>total token hari ini{liveTot > 0 ? ` (+${fmt(liveTot)} berjalan)` : ''}</span>
        </div>
        <div className="ko-ai-breakdown">
          <div>
            <b>{fmt((daily?.inputTokens ?? 0) + liveIn)}</b>
            <span>Input</span>
          </div>
          <div>
            <b>{fmt((daily?.outputTokens ?? 0) + liveOut)}</b>
            <span>Output</span>
          </div>
          <div>
            <b>{fmt((daily?.thinkingTokens ?? 0) + liveThink)}</b>
            <span>Thinking</span>
          </div>
          <div>
            <b>{fmt((daily?.cacheReadTokens ?? 0) + liveCache)}</b>
            <span>Cache</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSaveSettings({ resetUsage: true })}
          disabled={busy || (usedToday === 0 && tasks.length === 0)}
        >
          Reset Hitungan Token
        </button>
      </div>

      <div className="ko-sim-card">
        <div className="ko-sim-card-top">
          <b>Pengeluaran Token per Task</b>
          <span className="ko-sim-badge">{tasks.length} task</span>
        </div>
        {tasks.length > 0 || (liveTicketId && liveTot > 0) ? (
          <ul className="ko-ai-task-list">
            {liveTicketId && liveTot > 0 && !tasks.some((t) => t.ticketId === liveTicketId) && (
              <li>
                <div className="ko-ai-task-top">
                  <b>{liveTicketId} (Live)</b>
                  <span className="ko-sim-badge">{fmt(liveTot)} token</span>
                </div>
                <small>Sedang berjalan · In {fmt(liveIn)} / Out {fmt(liveOut)} / Think {fmt(liveThink)}</small>
              </li>
            )}
            {tasks.map((tk) => {
              const extra = tk.ticketId === liveTicketId ? liveTot : 0;
              return (
                <li key={tk.ticketId}>
                  <div className="ko-ai-task-top">
                    <b>{tk.ticketId}{extra > 0 ? ' (Live)' : ''}</b>
                    <span className="ko-sim-badge ok">{fmt(tk.totalTokens + extra)} token</span>
                  </div>
                  <p>{tk.title}</p>
                  <small>
                    Model: {tk.model} · {tk.runs}x · In {fmt(tk.inputTokens + (extra ? liveIn : 0))} / Out{' '}
                    {fmt(tk.outputTokens + (extra ? liveOut : 0))} / Think {fmt(tk.thinkingTokens + (extra ? liveThink : 0))}
                  </small>
                </li>
              );
            })}
          </ul>
        ) : (
          <small>Belum ada pemakaian token per task hari ini. Klik ▶ Eksekusi pada task untuk mencatat token.</small>
        )}
      </div>
    </section>
  );
}
