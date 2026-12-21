import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const DEFAULT_AGY_MODELS = [
  { id: 'gemini-4-neon-medium', name: 'Gemini 4 Neon (Medium)' },
  { id: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' },
  { id: 'gemini-4-neon-low', name: 'Gemini 4 Neon (Low)' },
  { id: 'gemini-4-carbon-medium', name: 'Gemini 4 Carbon (Medium)' },
  { id: 'gemini-4-hydrogen-medium', name: 'Gemini 4 Hydrogen (Medium)' },
  { id: 'claude-sonnet-5-5-medium', name: 'Claude Sonnet 5.5 (Medium)' },
  { id: 'claude-opus-5-5-medium', name: 'Claude Opus 5.5 (Medium)' },
];

function resolveAgyBin() {
  if (process.env.AGY_BIN?.trim()) return process.env.AGY_BIN.trim();
  const winCandidate = path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe');
  if (winCandidate && fs.existsSync(winCandidate)) return winCandidate;
  return 'agy';
}

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const emptyDaily = (date = todayLocal()) => ({
  date,
  inputTokens: 0,
  outputTokens: 0,
  thinkingTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 0,
  runs: 0,
});

/** Urai output tab-separated `agy models`. */
export function parseAgyModels(raw) {
  const out = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.includes('\t')) continue;
    const [id, ...rest] = trimmed.split('\t');
    const cleanId = (id || '').trim();
    const label = rest.join(' ').trim();
    if (!cleanId || cleanId.includes(' ') || !label) continue;
    out.push({ id: cleanId, name: label });
  }
  return out;
}

/** Urai output tab-separated `agy usage`. */
export function parseAgyUsage(raw) {
  const out = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.includes('\t')) continue;
    const cols = trimmed.split('\t').map((c) => c.trim());
    if (cols.length < 3) continue;
    const pctMatch = cols[2].match(/(\d+(?:\.\d+)?)\s*%/);
    if (!pctMatch) continue;
    out.push({
      group: cols[0],
      window: cols[1],
      remainingPct: Number(pctMatch[1]),
      resetAt: cols[3] || null,
    });
  }
  return out;
}

export function createAiSettingsStore(rootDir, customFile) {
  const filePath = customFile || path.join(rootDir, 'server', 'ai-settings.json');

  const load = () => {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return {
            model: typeof parsed.model === 'string' ? parsed.model : '',
            fastModel: typeof parsed.fastModel === 'string' ? parsed.fastModel : 'auto',
            executionSpeed: parsed.executionSpeed === 'fast' || parsed.executionSpeed === 'full' ? parsed.executionSpeed : 'auto',
            tokenBudget: Number.isFinite(Number(parsed.tokenBudget)) && Number(parsed.tokenBudget) > 0 ? Number(parsed.tokenBudget) : 1_000_000,
            daily: parsed.daily && parsed.daily.date === todayLocal() ? { ...emptyDaily(), ...parsed.daily } : emptyDaily(),
            byTask: parsed.byTask && typeof parsed.byTask === 'object' ? parsed.byTask : {},
          };
        }
      }
    } catch {
      /* abaikan file rusak */
    }
    return {
      model: '',
      fastModel: 'auto',
      executionSpeed: 'auto',
      tokenBudget: 1_000_000,
      daily: emptyDaily(),
      byTask: {},
    };
  };

  let data = load();
  let cachedModels = DEFAULT_AGY_MODELS;
  let modelsFetchedAt = 0;
  let cachedQuota = [];
  let quotaFetchedAt = 0;
  let quotaUpdatedAt = null;
  let quotaPromise = null;

  const ensureToday = () => {
    const today = todayLocal();
    if (data.daily.date !== today) {
      data = { ...data, daily: emptyDaily(today) };
    }
  };

  const save = (next) => {
    data = next;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    } catch {
      /* abaikan gagal tulis non-fatal */
    }
    return get();
  };

  const get = () => {
    ensureToday();
    const tasks = Object.values(data.byTask).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return {
      model: data.model,
      fastModel: data.fastModel || 'auto',
      executionSpeed: data.executionSpeed || 'auto',
      tokenBudget: data.tokenBudget,
      daily: { ...data.daily },
      remainingTokens: Math.max(0, data.tokenBudget - (data.daily.totalTokens || 0)),
      tasks,
      quota: cachedQuota,
      quotaUpdatedAt,
    };
  };

  const updateSettings = (patch = {}) => {
    ensureToday();
    const nextModel = typeof patch.model === 'string' ? patch.model.trim() : data.model;
    const nextFastModel = typeof patch.fastModel === 'string' ? patch.fastModel.trim() || 'auto' : data.fastModel || 'auto';
    const nextSpeed =
      patch.executionSpeed === 'auto' || patch.executionSpeed === 'fast' || patch.executionSpeed === 'full'
        ? patch.executionSpeed
        : data.executionSpeed || 'auto';
    const budgetNum = Number(patch.tokenBudget);
    const nextBudget = Number.isFinite(budgetNum) && budgetNum > 0 ? Math.round(budgetNum) : data.tokenBudget;
    const nextDaily = patch.resetUsage ? emptyDaily() : data.daily;
    const nextByTask = patch.resetUsage ? {} : data.byTask;
    return save({
      ...data,
      model: nextModel,
      fastModel: nextFastModel,
      executionSpeed: nextSpeed,
      tokenBudget: nextBudget,
      daily: nextDaily,
      byTask: nextByTask,
    });
  };

  const resolveModelForProfile = (profile = 'full') => {
    if (profile !== 'fast') return (data.model || process.env.AGY_MODEL || '').trim();
    const pref = (data.fastModel || 'auto').trim();
    if (pref && pref !== 'auto') return pref;
    const ids = new Set(cachedModels.map((m) => m.id));
    for (const candidate of ['gemini-4-hydrogen-low', 'gemini-helium-low', 'gemini-4-carbon-low', 'gemini-4-neon-low', 'claude-sonnet-5-5-low']) {
      if (ids.has(candidate)) return candidate;
    }
    const lowAny = cachedModels.find((m) => /-low$/i.test(m.id));
    if (lowAny) return lowAny.id;
    return (data.model || process.env.AGY_MODEL || 'gemini-4-neon-low').trim();
  };

  const recordUsage = ({ ticketId, title, model, usage }) => {
    ensureToday();
    if (!usage || typeof usage !== 'object') return get();
    const inputTokens = Math.max(0, Number(usage.input_tokens ?? usage.inputTokens ?? 0) || 0);
    const outputTokens = Math.max(0, Number(usage.output_tokens ?? usage.outputTokens ?? 0) || 0);
    const thinkingTokens = Math.max(0, Number(usage.thinking_tokens ?? usage.thinkingTokens ?? 0) || 0);
    const cacheReadTokens = Math.max(0, Number(usage.cache_read_tokens ?? usage.cacheReadTokens ?? 0) || 0);
    const computedTotal = inputTokens + outputTokens + thinkingTokens;
    const totalTokens = Math.max(0, Number(usage.total_tokens ?? usage.totalTokens ?? computedTotal) || computedTotal);

    const nextDaily = {
      ...data.daily,
      inputTokens: data.daily.inputTokens + inputTokens,
      outputTokens: data.daily.outputTokens + outputTokens,
      thinkingTokens: data.daily.thinkingTokens + thinkingTokens,
      cacheReadTokens: data.daily.cacheReadTokens + cacheReadTokens,
      totalTokens: data.daily.totalTokens + totalTokens,
      runs: (data.daily.runs || 0) + 1,
    };

    const nextByTask = { ...data.byTask };
    if (ticketId) {
      const prev = nextByTask[ticketId] || {
        ticketId,
        title: title || ticketId,
        model: model || data.model || 'Default CLI',
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        totalTokens: 0,
        runs: 0,
        updatedAt: new Date().toISOString(),
      };
      nextByTask[ticketId] = {
        ...prev,
        title: title || prev.title,
        model: model || prev.model,
        inputTokens: prev.inputTokens + inputTokens,
        outputTokens: prev.outputTokens + outputTokens,
        thinkingTokens: prev.thinkingTokens + thinkingTokens,
        cacheReadTokens: prev.cacheReadTokens + cacheReadTokens,
        totalTokens: prev.totalTokens + totalTokens,
        runs: prev.runs + 1,
        updatedAt: new Date().toISOString(),
      };
    }

    return save({ ...data, daily: nextDaily, byTask: nextByTask });
  };

  const getModels = async (force = false) => {
    if (!force && modelsFetchedAt && Date.now() - modelsFetchedAt < 300_000) return cachedModels;
    try {
      const { stdout, stderr } = await execFileAsync(resolveAgyBin(), ['models'], { timeout: 10000, windowsHide: true });
      const parsed = parseAgyModels(`${stdout}\n${stderr}`);
      if (parsed.length > 0) {
        cachedModels = parsed;
        modelsFetchedAt = Date.now();
      }
    } catch {
      /* gunakan fallback daftar model */
    }
    return cachedModels;
  };

  const getQuota = async (force = false) => {
    if (!force && quotaFetchedAt && Date.now() - quotaFetchedAt < 8_000) return cachedQuota;
    if (quotaPromise) return quotaPromise;
    quotaPromise = (async () => {
      try {
        const { stdout, stderr } = await execFileAsync(resolveAgyBin(), ['usage'], { timeout: 10000, windowsHide: true });
        const parsed = parseAgyUsage(`${stdout}\n${stderr}`);
        if (parsed.length > 0) {
          cachedQuota = parsed;
          quotaFetchedAt = Date.now();
          quotaUpdatedAt = new Date().toISOString();
        }
      } catch {
        /* pertahankan cache terakhir jika CLI offline */
      } finally {
        quotaPromise = null;
      }
      return cachedQuota;
    })();
    return quotaPromise;
  };

  return { get, updateSettings, recordUsage, getModels, getQuota, resolveModelForProfile };
}
