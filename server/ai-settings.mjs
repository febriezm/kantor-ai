import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AUTO_SWAP,
  decryptAccountSecret,
  encryptAccountSecret,
  findGroupResetAt,
  getModelQuotaGroup,
  isNonOAuthAccountKind,
  maskSecretValue,
  normalizeAccountRecord,
  normalizeAutoSwapConfig,
  parseAgyUsageOutput,
  recoverExpiredCooldowns,
  selectBestExecutionCandidate,
  slugifyAccountId,
} from './accounts.mjs';
import { fetchProviderModels, normalizeProviderBaseUrl } from './openai-agent.mjs';
import { resolveMasterKey } from './security.mjs';
import { getClockPartsInZone } from '../src/workflow.ts';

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

const toLocalDate = (dInput = new Date()) => {
  const d = dInput instanceof Date ? dInput : new Date(dInput);
  if (Number.isNaN(d.getTime())) return todayLocal();
  return getClockPartsInZone(d, 'Asia/Jakarta').dayKey;
};

const todayLocal = () => getClockPartsInZone(new Date(), 'Asia/Jakarta').dayKey;

const emptyDaily = (date = todayLocal()) => ({
  date,
  inputTokens: 0,
  outputTokens: 0,
  thinkingTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 0,
  runs: 0,
});

function taskEntryKey(ticketId, title) {
  const id = String(ticketId || 'TASK').trim() || 'TASK';
  const normTitle = String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 140);
  return `${id}::${normTitle || id.toLowerCase()}`;
}

function summarizeDailyFromTasks(date, taskMap = {}) {
  const base = emptyDaily(date);
  for (const t of Object.values(taskMap)) {
    base.inputTokens += Number(t?.inputTokens || 0);
    base.outputTokens += Number(t?.outputTokens || 0);
    base.thinkingTokens += Number(t?.thinkingTokens || 0);
    base.cacheReadTokens += Number(t?.cacheReadTokens || 0);
    base.totalTokens += Number(t?.totalTokens || 0);
    base.runs += Number(t?.runs || 0);
  }
  return base;
}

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

/** Urai output `agy usage --json` maupun teks tab-separated `agy usage`. */
export function parseAgyUsage(raw) {
  return parseAgyUsageOutput(raw);
}

/** Urai output `agy login --status`. */
export function parseAgyLoginStatus(raw, exitCode = 0) {
  const text = String(raw || '').trim();
  const match = text.match(/Signed\s+in\s+as\s+([^\s(]+)(?:\s*\(([^)]+)\))?/i);
  if (match) {
    return {
      signedIn: true,
      email: match[1].trim(),
      provider: match[2] ? match[2].trim() : null,
      raw: text,
    };
  }
  if (exitCode === 0 && text && !/not\s+signed\s+in|signed\s+out|login\s+required/i.test(text)) {
    return { signedIn: true, email: null, provider: null, raw: text };
  }
  return { signedIn: false, email: null, provider: null, raw: text };
}

/** Ekstrak URL OAuth dari output `agy login --no-browser`. */
export function extractLoginAuthUrl(raw) {
  const match = String(raw || '').match(/https:\/\/accounts\.google\.com\/[^\s"'<>]+|https:\/\/[^\s"'<>]+/);
  return match ? match[0].trim() : null;
}

export function createAiSettingsStore(rootDir, optsOrFile) {
  const opts = typeof optsOrFile === 'string' ? { settingsFile: optsOrFile } : optsOrFile || {};
  const filePath = opts.settingsFile || path.join(rootDir, 'server', 'ai-settings.json');
  const db = opts.db || null;
  const masterKey = opts.masterKey || db?.masterKey || resolveMasterKey(rootDir);

  const normalizeLoaded = (parsed, today) => {
    const dailyByDate = {};
    const tasksByDate = {};

    if (parsed.dailyByDate && typeof parsed.dailyByDate === 'object') {
      for (const [dKey, val] of Object.entries(parsed.dailyByDate)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dKey) && val && typeof val === 'object') {
          dailyByDate[dKey] = { ...emptyDaily(dKey), ...val, date: dKey };
        }
      }
    }
    if (parsed.tasksByDate && typeof parsed.tasksByDate === 'object') {
      for (const [dKey, bucket] of Object.entries(parsed.tasksByDate)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dKey) || !bucket || typeof bucket !== 'object') continue;
        tasksByDate[dKey] = {};
        for (const [k, item] of Object.entries(bucket)) {
          if (item && typeof item === 'object') {
            tasksByDate[dKey][k] = { ...item, date: item.date || dKey };
          }
        }
      }
    }

    // Migrasi aman dari format lama (`daily` & `byTask`) bila belum ada `tasksByDate`
    if (parsed.daily && /^\d{4}-\d{2}-\d{2}$/.test(parsed.daily.date || '') && !dailyByDate[parsed.daily.date]) {
      dailyByDate[parsed.daily.date] = { ...emptyDaily(parsed.daily.date), ...parsed.daily };
    }
    if (parsed.byTask && typeof parsed.byTask === 'object') {
      for (const item of Object.values(parsed.byTask)) {
        if (!item || typeof item !== 'object') continue;
        const itemDate =
          (item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : null) ||
          (item.updatedAt ? toLocalDate(item.updatedAt) : null) ||
          parsed.daily?.date ||
          today;
        if (!tasksByDate[itemDate]) tasksByDate[itemDate] = {};
        const key = taskEntryKey(item.ticketId, item.title);
        if (!tasksByDate[itemDate][key]) {
          tasksByDate[itemDate][key] = { ...item, date: itemDate };
        }
      }
    }

    for (const dKey of Object.keys(tasksByDate)) {
      if (!dailyByDate[dKey]) {
        dailyByDate[dKey] = summarizeDailyFromTasks(dKey, tasksByDate[dKey]);
      }
    }
    if (!dailyByDate[today]) dailyByDate[today] = emptyDaily(today);
    if (!tasksByDate[today]) tasksByDate[today] = {};

    const accounts = Array.isArray(parsed.accounts) ? parsed.accounts.map(normalizeAccountRecord) : [];
    const encryptedSecrets =
      parsed.encryptedSecrets && typeof parsed.encryptedSecrets === 'object' ? { ...parsed.encryptedSecrets } : {};
    const rawFo = parsed.floorOverrides && typeof parsed.floorOverrides === 'object' ? parsed.floorOverrides : {};
    const normFo = (k) => ({
      accountId: typeof rawFo[k]?.accountId === 'string' ? rawFo[k].accountId.trim() : '',
      model: typeof rawFo[k]?.model === 'string' ? rawFo[k].model.trim() : '',
    });

    return {
      model: typeof parsed.model === 'string' ? parsed.model : '',
      fastModel: typeof parsed.fastModel === 'string' ? parsed.fastModel : 'auto',
      executionSpeed: parsed.executionSpeed === 'fast' || parsed.executionSpeed === 'full' ? parsed.executionSpeed : 'auto',
      tokenBudget: Number.isFinite(Number(parsed.tokenBudget)) && Number(parsed.tokenBudget) > 0 ? Number(parsed.tokenBudget) : 1_000_000,
      autoSwap: normalizeAutoSwapConfig(parsed.autoSwap),
      activeAccountId: typeof parsed.activeAccountId === 'string' ? parsed.activeAccountId : accounts[0]?.id || null,
      accounts,
      floorOverrides: { '1': normFo('1'), '2': normFo('2') },
      encryptedSecrets,
      dailyByDate,
      tasksByDate,
    };
  };

  const load = () => {
    const today = todayLocal();
    const fresh = {
      model: '',
      fastModel: 'auto',
      executionSpeed: 'auto',
      tokenBudget: 1_000_000,
      autoSwap: { ...DEFAULT_AUTO_SWAP },
      activeAccountId: null,
      accounts: [],
      floorOverrides: { '1': { accountId: '', model: '' }, '2': { accountId: '', model: '' } },
      encryptedSecrets: {},
      dailyByDate: { [today]: emptyDaily(today) },
      tasksByDate: { [today]: {} },
    };
    try {
      if (db) {
        const fromDb = db.getJson('ai_settings', null);
        if (fromDb && typeof fromDb === 'object') {
          return normalizeLoaded(fromDb, today);
        }
      }
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          const normalized = normalizeLoaded(parsed, today);
          if (db) {
            db.setJson('ai_settings', normalized);
            db.logSecurityEvent?.('ai-settings', 'migrate_json', path.basename(filePath));
          }
          return normalized;
        }
      }
    } catch {
      /* abaikan file rusak */
    }
    return fresh;
  };

  let data = load();
  let cachedModels = [];
  let modelsFetchedAt = 0;
  let cachedQuota = [];
  let quotaFetchedAt = 0;
  let quotaUpdatedAt = null;
  let quotaPromise = null;
  let cachedAccount = { signedIn: false, email: null, provider: null, raw: '', checkedAt: null };
  let accountFetchedAt = 0;
  let accountPromise = null;
  let loginChild = null;
  let loginSession = {
    active: false,
    status: 'idle', // 'idle' | 'waiting' | 'success' | 'error'
    mode: null,
    authUrl: null,
    message: null,
    updatedAt: null,
  };

  const ensureDateBucket = (date = todayLocal()) => {
    const nextDaily = { ...data.dailyByDate };
    const nextTasks = { ...data.tasksByDate };
    let changed = false;
    if (!nextDaily[date]) {
      nextDaily[date] = emptyDaily(date);
      changed = true;
    }
    if (!nextTasks[date]) {
      nextTasks[date] = {};
      changed = true;
    }
    if (changed) {
      data = { ...data, dailyByDate: nextDaily, tasksByDate: nextTasks };
    }
  };

  const sortTasks = (bucket = {}) =>
    Object.values(bucket).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const save = (next) => {
    data = next;
    try {
      const today = todayLocal();
      const todayTasksBucket = data.tasksByDate[today] || {};
      const legacyByTask = {};
      for (const item of Object.values(todayTasksBucket)) {
        if (item?.ticketId && !legacyByTask[item.ticketId]) {
          legacyByTask[item.ticketId] = item;
        }
      }
      const persisted = {
        model: data.model,
        fastModel: data.fastModel,
        executionSpeed: data.executionSpeed,
        tokenBudget: data.tokenBudget,
        autoSwap: data.autoSwap || DEFAULT_AUTO_SWAP,
        activeAccountId: data.activeAccountId || null,
        accounts: Array.isArray(data.accounts) ? data.accounts : [],
        floorOverrides: data.floorOverrides || { '1': { accountId: '', model: '' }, '2': { accountId: '', model: '' } },
        encryptedSecrets: data.encryptedSecrets || {},
        daily: data.dailyByDate[today] || emptyDaily(today),
        byTask: legacyByTask,
        dailyByDate: data.dailyByDate,
        tasksByDate: data.tasksByDate,
      };
      if (db) {
        db.setJson('ai_settings', persisted);
      } else {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, JSON.stringify(persisted, null, 2));
      }
    } catch {
      /* abaikan gagal tulis non-fatal */
    }
    return get();
  };

  const get = () => {
    const today = todayLocal();
    ensureDateBucket(today);
    const recCheck = recoverExpiredCooldowns(data.accounts || []);
    if (recCheck.changed) {
      data = { ...data, accounts: recCheck.accounts };
    }
    const availableDates = [...new Set([today, ...Object.keys(data.dailyByDate), ...Object.keys(data.tasksByDate)])]
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort((a, b) => b.localeCompare(a));

    const historyByDate = {};
    for (const d of availableDates) {
      const tasks = sortTasks(data.tasksByDate[d]);
      const daily = data.dailyByDate[d] ? { ...data.dailyByDate[d] } : summarizeDailyFromTasks(d, data.tasksByDate[d]);
      historyByDate[d] = { daily, tasks };
    }

    const todayEntry = historyByDate[today] || { daily: emptyDaily(today), tasks: [] };
    const headlessServer = process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
    return {
      model: data.model,
      fastModel: data.fastModel || 'auto',
      executionSpeed: data.executionSpeed || 'auto',
      tokenBudget: data.tokenBudget,
      headlessServer,
      today,
      availableDates,
      daily: { ...todayEntry.daily },
      remainingTokens: Math.max(0, data.tokenBudget - (todayEntry.daily.totalTokens || 0)),
      tasks: todayEntry.tasks,
      historyByDate,
      account: { ...cachedAccount },
      accounts: (data.accounts || []).map((a) => ({ ...a })),
      activeAccountId: data.activeAccountId || null,
      floorOverrides: {
        '1': { accountId: data.floorOverrides?.['1']?.accountId || '', model: data.floorOverrides?.['1']?.model || '' },
        '2': { accountId: data.floorOverrides?.['2']?.accountId || '', model: data.floorOverrides?.['2']?.model || '' },
      },
      floorReadiness: (() => {
        const out = {};
        const accs = data.accounts || [];
        for (const fl of ['1', '2']) {
          const ov = data.floorOverrides?.[fl];
          const chosen = (ov?.accountId ? accs.find((a) => a.id === ov.accountId) : null) || accs.find((a) => a.id === data.activeAccountId);
          if (chosen && isNonOAuthAccountKind(chosen.kind) && chosen.enabled) {
            out[fl] = {
              ready: true,
              kind: chosen.kind,
              accountId: chosen.id,
              label: chosen.label,
              model: ov?.model || chosen.preferredModel || data.model || '',
            };
          } else {
            out[fl] = {
              ready: Boolean(cachedAccount.signedIn && !loginSession.active),
              kind: 'antigravity_oauth',
              accountId: chosen?.id || data.activeAccountId || null,
              label: chosen?.label || cachedAccount.email || 'Antigravity (agy)',
              model: ov?.model || data.model || '',
            };
          }
        }
        return out;
      })(),
      providerPresets: AI_PROVIDER_PRESETS,
      autoSwap: { ...(data.autoSwap || DEFAULT_AUTO_SWAP) },
      loginSession: { ...loginSession },
      quota: cachedQuota,
      quotaUpdatedAt,
    };
  };

  const updateSettings = (patch = {}) => {
    const today = todayLocal();
    ensureDateBucket(today);
    const nextModel = typeof patch.model === 'string' ? patch.model.trim() : data.model;
    const nextFastModel = typeof patch.fastModel === 'string' ? patch.fastModel.trim() || 'auto' : data.fastModel || 'auto';
    const nextSpeed =
      patch.executionSpeed === 'auto' || patch.executionSpeed === 'fast' || patch.executionSpeed === 'full'
        ? patch.executionSpeed
        : data.executionSpeed || 'auto';
    const budgetNum = Number(patch.tokenBudget);
    const nextBudget = Number.isFinite(budgetNum) && budgetNum > 0 ? Math.round(budgetNum) : data.tokenBudget;

    let nextDailyByDate = { ...data.dailyByDate };
    let nextTasksByDate = { ...data.tasksByDate };
    if (patch.resetUsage) {
      const targetDate = typeof patch.resetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(patch.resetDate) ? patch.resetDate : today;
      nextDailyByDate[targetDate] = emptyDaily(targetDate);
      nextTasksByDate[targetDate] = {};
    }

    return save({
      ...data,
      model: nextModel,
      fastModel: nextFastModel,
      executionSpeed: nextSpeed,
      tokenBudget: nextBudget,
      dailyByDate: nextDailyByDate,
      tasksByDate: nextTasksByDate,
    });
  };

  const resolveModelForProfile = (profile = 'full') => {
    if (profile !== 'fast') return (data.model || process.env.AGY_MODEL || '').trim();
    const pref = (data.fastModel || 'auto').trim();
    if (pref && pref !== 'auto') return pref;
    const pool = cachedModels.length > 0 ? cachedModels : DEFAULT_AGY_MODELS;
    const ids = new Set(pool.map((m) => m.id));
    for (const candidate of ['gemini-4-hydrogen-low', 'gemini-helium-low', 'gemini-4-carbon-low', 'gemini-4-neon-low', 'claude-sonnet-5-5-low']) {
      if (ids.has(candidate)) return candidate;
    }
    const lowAny = pool.find((m) => /-low$/i.test(m.id));
    if (lowAny) return lowAny.id;
    return (data.model || process.env.AGY_MODEL || 'gemini-4-neon-low').trim();
  };

  const recordUsage = ({ ticketId, title, model, usage, date }) => {
    const targetDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayLocal();
    ensureDateBucket(targetDate);
    if (!usage || typeof usage !== 'object') return get();

    const inputTokens = Math.max(0, Number(usage.input_tokens ?? usage.inputTokens ?? 0) || 0);
    const outputTokens = Math.max(0, Number(usage.output_tokens ?? usage.outputTokens ?? 0) || 0);
    const thinkingTokens = Math.max(0, Number(usage.thinking_tokens ?? usage.thinkingTokens ?? 0) || 0);
    const cacheReadTokens = Math.max(0, Number(usage.cache_read_tokens ?? usage.cacheReadTokens ?? 0) || 0);
    const computedTotal = inputTokens + outputTokens + thinkingTokens;
    const totalTokens = Math.max(0, Number(usage.total_tokens ?? usage.totalTokens ?? computedTotal) || computedTotal);

    const prevDaily = data.dailyByDate[targetDate] || emptyDaily(targetDate);
    const nextDaily = {
      ...prevDaily,
      date: targetDate,
      inputTokens: prevDaily.inputTokens + inputTokens,
      outputTokens: prevDaily.outputTokens + outputTokens,
      thinkingTokens: prevDaily.thinkingTokens + thinkingTokens,
      cacheReadTokens: prevDaily.cacheReadTokens + cacheReadTokens,
      totalTokens: prevDaily.totalTokens + totalTokens,
      runs: (prevDaily.runs || 0) + 1,
    };

    const prevBucket = { ...(data.tasksByDate[targetDate] || {}) };
    const cleanId = String(ticketId || 'TASK').trim() || 'TASK';
    const cleanTitle = String(title || cleanId).trim() || cleanId;
    const key = taskEntryKey(cleanId, cleanTitle);
    const prevTask = prevBucket[key] || {
      entryKey: key,
      date: targetDate,
      ticketId: cleanId,
      title: cleanTitle,
      model: model || data.model || 'Default CLI',
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      cacheReadTokens: 0,
      totalTokens: 0,
      runs: 0,
      updatedAt: new Date().toISOString(),
    };

    prevBucket[key] = {
      ...prevTask,
      entryKey: key,
      date: targetDate,
      title: cleanTitle,
      model: model || prevTask.model,
      inputTokens: prevTask.inputTokens + inputTokens,
      outputTokens: prevTask.outputTokens + outputTokens,
      thinkingTokens: prevTask.thinkingTokens + thinkingTokens,
      cacheReadTokens: prevTask.cacheReadTokens + cacheReadTokens,
      totalTokens: prevTask.totalTokens + totalTokens,
      runs: prevTask.runs + 1,
      updatedAt: new Date().toISOString(),
    };

    return save({
      ...data,
      dailyByDate: { ...data.dailyByDate, [targetDate]: nextDaily },
      tasksByDate: { ...data.tasksByDate, [targetDate]: prevBucket },
    });
  };

  const getModels = async (force = false) => {
    if (!cachedAccount.signedIn || loginSession.active) return [];
    if (!force && modelsFetchedAt && cachedModels.length > 0 && Date.now() - modelsFetchedAt < 300_000) return cachedModels;
    try {
      const { stdout, stderr } = await execFileAsync(resolveAgyBin(), ['models'], { timeout: 10000, windowsHide: true });
      const parsed = parseAgyModels(`${stdout}\n${stderr}`);
      if (parsed.length > 0) {
        cachedModels = parsed;
        modelsFetchedAt = Date.now();
      } else if (cachedModels.length === 0) {
        cachedModels = DEFAULT_AGY_MODELS;
      }
    } catch {
      if (cachedModels.length === 0) cachedModels = DEFAULT_AGY_MODELS;
    }
    return cachedModels;
  };

  const getQuota = async (force = false) => {
    if (!cachedAccount.signedIn || loginSession.active) return [];
    if (!force && quotaFetchedAt && Date.now() - quotaFetchedAt < 8_000) return cachedQuota;
    if (quotaPromise) return quotaPromise;
    quotaPromise = (async () => {
      try {
        const { stdout, stderr } = await execFileAsync(resolveAgyBin(), ['usage', '--json'], { timeout: 10000, windowsHide: true });
        const parsed = parseAgyUsageOutput(`${stdout}\n${stderr}`);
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

  const syncSignedInOAuthAccount = (acctStatus) => {
    if (!acctStatus?.signedIn || !acctStatus?.email) return;
    const lowerEmail = acctStatus.email.toLowerCase();
    const list = [...(data.accounts || [])];
    const idx = list.findIndex((a) => a.kind === 'antigravity_oauth' && a.email && a.email.toLowerCase() === lowerEmail);
    if (idx >= 0) {
      const existing = list[idx];
      const cleared = existing.status === 'needs_login' ? { ...existing, status: 'ready', lastError: null } : existing;
      list[idx] = cleared;
      if (data.activeAccountId !== existing.id || cleared !== existing) {
        const activeRec = list.find((a) => a.id === data.activeAccountId);
        const shouldSwitchActive = !activeRec || activeRec.kind === 'antigravity_oauth';
        save({
          ...data,
          accounts: list,
          activeAccountId: shouldSwitchActive ? existing.id : data.activeAccountId,
        });
      }
      return;
    }
    const created = normalizeAccountRecord({
      id: slugifyAccountId(lowerEmail.split('@')[0] || lowerEmail),
      label: acctStatus.email.split('@')[0],
      kind: 'antigravity_oauth',
      email: acctStatus.email,
      priority: 100,
      enabled: true,
      status: 'ready',
    });
    const activeRec = list.find((a) => a.id === data.activeAccountId);
    const shouldActivate = !activeRec || activeRec.kind === 'antigravity_oauth';
    save({
      ...data,
      accounts: [...list, created],
      activeAccountId: shouldActivate ? created.id : data.activeAccountId,
    });
  };

  const getAccountStatus = async (force = false) => {
    if (!force && accountFetchedAt && Date.now() - accountFetchedAt < 10_000) return cachedAccount;
    if (accountPromise) return accountPromise;
    accountPromise = (async () => {
      try {
        const { stdout, stderr } = await execFileAsync(resolveAgyBin(), ['login', '--status'], { timeout: 10000, windowsHide: true });
        cachedAccount = { ...parseAgyLoginStatus(`${stdout}\n${stderr}`, 0), checkedAt: new Date().toISOString() };
        accountFetchedAt = Date.now();
        syncSignedInOAuthAccount(cachedAccount);
      } catch (err) {
        const combined = `${err?.stdout || ''}\n${err?.stderr || ''}`.trim();
        const exitCode = typeof err?.code === 'number' ? err.code : 1;
        if (combined || exitCode === 1) {
          cachedAccount = { ...parseAgyLoginStatus(combined, exitCode), checkedAt: new Date().toISOString() };
          accountFetchedAt = Date.now();
          syncSignedInOAuthAccount(cachedAccount);
        }
      } finally {
        accountPromise = null;
      }
      return cachedAccount;
    })();
    return accountPromise;
  };

  const cancelLogin = () => {
    if (loginChild && !loginChild.killed) {
      try {
        loginChild.kill();
      } catch {
        /* abaikan */
      }
    }
    loginChild = null;
    loginSession = {
      active: false,
      status: 'idle',
      mode: null,
      authUrl: null,
      message: 'Proses login dibatalkan.',
      updatedAt: new Date().toISOString(),
    };
    return get();
  };

  const logoutAccount = async () => {
    if (loginChild && !loginChild.killed) {
      try {
        loginChild.kill();
      } catch {
        /* abaikan */
      }
      loginChild = null;
    }
    try {
      await execFileAsync(resolveAgyBin(), ['logout'], { timeout: 10000, windowsHide: true });
    } catch (err) {
      return { ok: false, error: err?.stderr || err?.message || 'Gagal logout akun Antigravity.', ai: get() };
    }
    cachedModels = [];
    modelsFetchedAt = 0;
    cachedQuota = [];
    quotaFetchedAt = 0;
    quotaUpdatedAt = null;
    cachedAccount = { signedIn: false, email: null, provider: null, raw: 'Signed out.', checkedAt: new Date().toISOString() };
    accountFetchedAt = Date.now();
    loginSession = {
      active: false,
      status: 'idle',
      mode: null,
      authUrl: null,
      message: 'Akun berhasil keluar. Silakan login akun baru.',
      updatedAt: new Date().toISOString(),
    };
    await getAccountStatus(true);
    return { ok: true, ai: get() };
  };

  const startLogin = async ({ mode = 'browser', switchAccount = false } = {}) => {
    const headlessServer = process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
    const cleanMode = mode === 'no-browser' || headlessServer ? 'no-browser' : 'browser';
    if (loginChild && !loginChild.killed) {
      try {
        loginChild.kill();
      } catch {
        /* abaikan */
      }
      loginChild = null;
    }

    if (switchAccount || cachedAccount.signedIn) {
      try {
        await execFileAsync(resolveAgyBin(), ['logout'], { timeout: 10000, windowsHide: true });
      } catch {
        /* lanjut ke login walau sudah dalam kondisi signed out */
      }
      cachedModels = [];
      modelsFetchedAt = 0;
      cachedQuota = [];
      quotaFetchedAt = 0;
      quotaUpdatedAt = null;
      cachedAccount = { signedIn: false, email: null, provider: null, raw: 'Signed out.', checkedAt: new Date().toISOString() };
      accountFetchedAt = Date.now();
    }

    const args = cleanMode === 'no-browser' ? ['login', '--no-browser'] : ['login'];
    loginSession = {
      active: true,
      status: 'waiting',
      mode: cleanMode,
      authUrl: null,
      message:
        cleanMode === 'no-browser'
          ? 'Menyiapkan tautan login Google untuk mode kode/VPS...'
          : 'Membuka browser untuk login akun Google Antigravity...',
      updatedAt: new Date().toISOString(),
    };

    try {
      const child = spawn(resolveAgyBin(), args, { cwd: rootDir, env: process.env, windowsHide: cleanMode === 'no-browser' });
      loginChild = child;
      let outputAcc = '';

      const onOutput = (chunk) => {
        outputAcc += chunk.toString('utf8');
        const urlFound = extractLoginAuthUrl(outputAcc);
        if (urlFound && !loginSession.authUrl) {
          loginSession = {
            ...loginSession,
            mode: 'no-browser',
            authUrl: urlFound,
            message: 'Klik tautan Google di bawah, login, lalu tempel kode otorisasinya.',
            updatedAt: new Date().toISOString(),
          };
        }
      };

      child.stdout?.on('data', onOutput);
      child.stderr?.on('data', onOutput);

      child.on('error', (err) => {
        if (loginChild === child) loginChild = null;
        loginSession = {
          active: false,
          status: 'error',
          mode: cleanMode,
          authUrl: null,
          message: `Gagal menjalankan agy login (${err.message}).`,
          updatedAt: new Date().toISOString(),
        };
      });

      child.on('close', async (code) => {
        if (loginChild === child) loginChild = null;
        if (code === 0) {
          await getAccountStatus(true);
          await Promise.all([getQuota(true), getModels(true)]);
          loginSession = {
            active: false,
            status: 'success',
            mode: cleanMode,
            authUrl: null,
            message: cachedAccount.email ? `Berhasil login sebagai ${cachedAccount.email}.` : 'Berhasil login akun Antigravity.',
            updatedAt: new Date().toISOString(),
          };
        } else {
          const cleanOut = outputAcc.trim().split(/\r?\n/).pop() || `Login berhenti (kode ${code}).`;
          loginSession = {
            active: false,
            status: 'error',
            mode: cleanMode,
            authUrl: null,
            message: cleanOut.slice(0, 180),
            updatedAt: new Date().toISOString(),
          };
        }
      });

      if (cleanMode === 'no-browser') {
        await new Promise((resolve) => {
          const started = Date.now();
          const timer = setInterval(() => {
            if (loginSession.authUrl || !loginSession.active || Date.now() - started > 3000) {
              clearInterval(timer);
              resolve();
            }
          }, 120);
        });
      } else {
        await new Promise((r) => setTimeout(r, 350));
      }

      return { ok: loginSession.status !== 'error', ai: get() };
    } catch (err) {
      loginChild = null;
      loginSession = {
        active: false,
        status: 'error',
        mode: cleanMode,
        authUrl: null,
        message: err instanceof Error ? err.message : String(err),
        updatedAt: new Date().toISOString(),
      };
      return { ok: false, error: loginSession.message, ai: get() };
    }
  };

  const submitLoginCode = async (code) => {
    const cleanCode = String(code || '').trim();
    if (!cleanCode) {
      return { ok: false, error: 'Kode otorisasi tidak boleh kosong.', ai: get() };
    }
    if (!loginChild || loginChild.killed || !loginChild.stdin || loginChild.stdin.destroyed) {
      return { ok: false, error: 'Tidak ada sesi login kode yang aktif. Klik "Login via Kode" terlebih dahulu.', ai: get() };
    }
    try {
      loginChild.stdin.write(`${cleanCode}\n`);
      loginSession = {
        ...loginSession,
        message: 'Memverifikasi kode otorisasi ke Antigravity...',
        updatedAt: new Date().toISOString(),
      };
      await new Promise((resolve) => {
        const started = Date.now();
        const timer = setInterval(() => {
          if (!loginSession.active || Date.now() - started > 6000) {
            clearInterval(timer);
            resolve();
          }
        }, 150);
      });
      return { ok: loginSession.status !== 'error', ai: get() };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err), ai: get() };
    }
  };

  const writeAccountSecret = (accountId, plainSecret) => {
    const clean = String(plainSecret || '').trim();
    if (!clean) return { hasSecret: false, secretMask: '' };
    const secretKey = `ai_account_secret_${accountId}`;
    if (db) {
      db.setSecret(secretKey, clean);
    } else {
      data = {
        ...data,
        encryptedSecrets: {
          ...(data.encryptedSecrets || {}),
          [accountId]: encryptAccountSecret(clean, masterKey),
        },
      };
    }
    return { hasSecret: true, secretMask: maskSecretValue(clean) };
  };

  const readAccountSecret = (accountId) => {
    if (!accountId) return '';
    if (db) {
      return db.getSecret(`ai_account_secret_${accountId}`);
    }
    return decryptAccountSecret(data.encryptedSecrets?.[accountId], masterKey);
  };

  const removeAccountSecret = (accountId) => {
    if (!accountId) return;
    if (db) {
      db.deleteKey?.(`ai_account_secret_${accountId}`);
    } else if (data.encryptedSecrets && accountId in data.encryptedSecrets) {
      const nextSec = { ...data.encryptedSecrets };
      delete nextSec[accountId];
      data = { ...data, encryptedSecrets: nextSec };
    }
  };

  const upsertAccount = (payload = {}) => {
    const id = slugifyAccountId(payload.id || payload.email || payload.label);
    const list = [...(data.accounts || [])];
    const idx = list.findIndex((a) => a.id === id);
    const existing = idx >= 0 ? list[idx] : {};

    let secretMeta = {
      hasSecret: Boolean(existing.hasSecret),
      secretMask: existing.secretMask || '',
    };
    if (typeof payload.apiKey === 'string' && payload.apiKey.trim()) {
      secretMeta = writeAccountSecret(id, payload.apiKey);
    } else if (payload.clearSecret) {
      removeAccountSecret(id);
      secretMeta = { hasSecret: false, secretMask: '' };
    }

    const record = normalizeAccountRecord({
      ...existing,
      ...payload,
      id,
      ...secretMeta,
    });
    if (record.kind === 'custom_cli' && !record.customBin) {
      return { ok: false, error: 'Path/perintah CLI custom wajib diisi untuk profil CLI cadangan.', ai: get() };
    }
    if (record.kind === 'openai_compat' && !record.baseUrl) {
      return { ok: false, error: 'Base URL (mis. https://ciprouter.com/v1) wajib diisi untuk profil OpenAI-Compatible.', ai: get() };
    }
    if (record.kind === 'anthropic_api' && !record.baseUrl) {
      record.baseUrl = 'https://api.anthropic.com';
    }
    if (record.kind === 'antigravity_oauth' && !record.email) {
      return { ok: false, error: 'Alamat email Google wajib diisi untuk profil Akun OAuth Antigravity.', ai: get() };
    }

    if (idx >= 0) list[idx] = record;
    else list.push(record);

    const nextActive = data.activeAccountId || record.id;
    const nextAi = save({ ...data, accounts: list, activeAccountId: nextActive });
    db?.logSecurityEvent?.('ai-accounts', idx >= 0 ? 'update_account' : 'add_account', `${record.id} (${record.kind})`);
    return { ok: true, accountRecord: record, ai: nextAi };
  };

  const deleteAccount = (id) => {
    const cleanId = slugifyAccountId(id);
    const list = (data.accounts || []).filter((a) => a.id !== cleanId);
    if (list.length === (data.accounts || []).length) {
      return { ok: false, error: `Profil akun "${id}" tidak ditemukan.`, ai: get() };
    }
    removeAccountSecret(cleanId);
    const nextActive = data.activeAccountId === cleanId ? list[0]?.id || null : data.activeAccountId;
    const nextAi = save({ ...data, accounts: list, activeAccountId: nextActive });
    db?.logSecurityEvent?.('ai-accounts', 'delete_account', cleanId);
    return { ok: true, deletedId: cleanId, ai: nextAi };
  };

  const updateAutoSwap = (patch = {}) => {
    const merged = normalizeAutoSwapConfig({ ...(data.autoSwap || DEFAULT_AUTO_SWAP), ...patch });
    return save({ ...data, autoSwap: merged });
  };

  const setFloorOverride = (floor, patch = {}) => {
    const key = String(floor) === '2' || String(floor).toLowerCase() === 'akuntansi' ? '2' : '1';
    const accountId = typeof patch.accountId === 'string' ? patch.accountId.trim() : '';
    const model = typeof patch.model === 'string' ? patch.model.trim() : '';
    const nextFo = {
      '1': data.floorOverrides?.['1'] || { accountId: '', model: '' },
      '2': data.floorOverrides?.['2'] || { accountId: '', model: '' },
      [key]: { accountId, model },
    };
    const nextAi = save({ ...data, floorOverrides: nextFo });
    db?.logSecurityEvent?.('ai-accounts', 'floor_override', `Lt.${key} -> ${accountId || 'global'} (${model || 'default'})`);
    return { ok: true, floor: Number(key), ai: nextAi };
  };

  const testAccountConnection = async (payload = {}) => {
    const existing = payload.id ? (data.accounts || []).find((a) => a.id === slugifyAccountId(payload.id)) : null;
    const kind = payload.kind || existing?.kind || 'openai_compat';
    if (kind === 'claude_cli') {
      const bin = String(payload.customBin || existing?.customBin || 'claude').trim() || 'claude';
      try {
        const { stdout } = await execFileAsync(bin, ['--version'], { timeout: 8000, windowsHide: true });
        const ver = String(stdout || '').trim() || 'Claude Code CLI aktif';
        const models = ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'];
        if (existing) {
          const updated = (data.accounts || []).map((a) => (a.id === existing.id ? { ...a, cachedModels: models, status: 'ready', lastError: null } : a));
          save({ ...data, accounts: updated });
        }
        return { ok: true, kind, models, message: `CLI aktif: ${ver}`, ai: get() };
      } catch (err) {
        return { ok: false, kind, models: [], error: err instanceof Error ? err.message : `CLI '${bin}' tidak ditemukan`, ai: get() };
      }
    }
    const apiFormat = kind === 'anthropic_api' ? 'anthropic' : 'openai';
    const baseUrl = normalizeProviderBaseUrl(payload.baseUrl || existing?.baseUrl || '', apiFormat);
    const apiKey = String(payload.apiKey || '').trim() || (existing?.hasSecret ? readAccountSecret(existing.id) : '');
    const res = await fetchProviderModels({ apiFormat, baseUrl, apiKey });
    if (res.ok && existing && res.models.length > 0) {
      const updated = (data.accounts || []).map((a) =>
        a.id === existing.id ? { ...a, cachedModels: res.models, status: 'ready', lastError: null } : a,
      );
      save({ ...data, accounts: updated });
    }
    return { ...res, kind, baseUrl, ai: get() };
  };

  const activateAccount = async (id, optsActivate = {}) => {
    const cleanId = slugifyAccountId(id);
    const target = (data.accounts || []).find((a) => a.id === cleanId);
    if (!target) {
      return { ok: false, error: `Profil akun "${id}" tidak ditemukan.`, ai: get() };
    }
    const updatedList = (data.accounts || []).map((a) =>
      a.id === cleanId ? { ...a, status: a.status === 'cooldown' ? 'ready' : a.status, cooldownUntil: null, lastError: null } : a,
    );
    save({ ...data, accounts: updatedList, activeAccountId: cleanId });
    db?.logSecurityEvent?.('ai-accounts', 'activate_account', `${cleanId} (${target.kind})`);

    if (
      target.kind === 'antigravity_oauth' &&
      target.email &&
      (!cachedAccount.signedIn || (cachedAccount.email || '').toLowerCase() !== target.email.toLowerCase())
    ) {
      const loginMode = optsActivate.mode === 'browser' ? 'browser' : 'no-browser';
      const loginRes = await startLogin({ mode: loginMode, switchAccount: true });
      return { ...loginRes, requiresOAuthLogin: true, targetEmail: target.email };
    }
    return { ok: true, ai: get() };
  };

  const markExecutionLimit = ({ accountId, group, reason, resetAt } = {}) => {
    const swapCfg = normalizeAutoSwapConfig(data.autoSwap);
    const grp = group === 'claude' ? 'claude' : 'gemini';
    const quotaReset = resetAt || findGroupResetAt(cachedQuota, grp);
    const parsedReset = quotaReset ? new Date(quotaReset).getTime() : NaN;
    const untilMs =
      Number.isFinite(parsedReset) && parsedReset > Date.now()
        ? parsedReset
        : Date.now() + swapCfg.cooldownMinutes * 60_000;
    const untilIso = new Date(untilMs).toISOString();

    const nextAccounts = (data.accounts || []).map((acc) => {
      const matches = accountId ? acc.id === accountId : acc.kind === 'antigravity_oauth' && acc.id === data.activeAccountId;
      if (!matches) return acc;
      if (acc.kind === 'antigravity_oauth') {
        return {
          ...acc,
          groupCooldowns: { ...(acc.groupCooldowns || {}), [grp]: untilIso },
          lastError: String(reason || `Rate limit grup ${grp}`).slice(0, 180),
        };
      }
      return {
        ...acc,
        status: 'cooldown',
        cooldownUntil: untilIso,
        lastError: String(reason || 'Rate limit CLI').slice(0, 180),
      };
    });
    save({ ...data, accounts: nextAccounts });
    return { untilIso, group: grp };
  };

  const markExecutionSuccess = (accountId) => {
    if (!accountId) return;
    const nowIso = new Date().toISOString();
    const nextAccounts = (data.accounts || []).map((acc) =>
      acc.id === accountId ? { ...acc, status: 'ready', lastUsedAt: nowIso, lastError: null } : acc,
    );
    save({ ...data, accounts: nextAccounts });
  };

  const selectExecutionCandidate = ({ requestedModel = '', profile = 'full', failedAttempts = [], floor = null, cachedAccountOverride = null, cachedQuotaOverride = null } = {}) => {
    const curAi = get();
    const pool = cachedModels.length > 0 ? cachedModels : DEFAULT_AGY_MODELS;
    const effModel = requestedModel || resolveModelForProfile(profile);
    const flKey = floor === 2 || String(floor) === '2' || String(floor).toLowerCase() === 'akuntansi' ? '2' : floor === 1 || String(floor) === '1' || String(floor).toLowerCase() === 'inventori' ? '1' : null;
    const floorOverride = flKey ? data.floorOverrides?.[flKey] || null : null;
    return selectBestExecutionCandidate({
      accounts: curAi.accounts || [],
      activeAccountId: curAi.activeAccountId,
      autoSwap: curAi.autoSwap,
      cachedAccount: cachedAccountOverride || cachedAccount,
      cachedQuota: cachedQuotaOverride || cachedQuota,
      modelPool: pool,
      requestedModel: effModel,
      profile,
      failedAttempts,
      readSecret: readAccountSecret,
      floorOverride,
    });
  };

  return {
    get,
    updateSettings,
    recordUsage,
    getModels,
    getQuota,
    getAccountStatus,
    startLogin,
    submitLoginCode,
    cancelLogin,
    logoutAccount,
    resolveModelForProfile,
    upsertAccount,
    deleteAccount,
    activateAccount,
    setFloorOverride,
    testAccountConnection,
    updateAutoSwap,
    selectExecutionCandidate,
    markExecutionLimit,
    markExecutionSuccess,
    getModelQuotaGroup,
  };
}
