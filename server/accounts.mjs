import { decryptSecret, encryptSecret, isEncryptedSecret } from './security.mjs';

export const DEFAULT_AUTO_SWAP = {
  enabled: true,
  minQuotaPct: 5,
  cooldownMinutes: 15,
  allowCrossGroupModelSwap: true,
};

export const WORKFLOW_ROLES = ['pm', 'developer', 'tester', 'techwriter', 'anomali'];

export const PIPELINE_EXEC_ROLES = ['pm', 'developer', 'tester', 'techwriter'];

export function createEmptyRoleOverrides() {
  return {
    pm: { accountId: '', model: '' },
    developer: { accountId: '', model: '' },
    tester: { accountId: '', model: '' },
    techwriter: { accountId: '', model: '' },
    anomali: { accountId: '', model: '' },
  };
}

export function normalizeFloorRoleOverrides(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = createEmptyRoleOverrides();
  for (const role of WORKFLOW_ROLES) {
    const r = src[role] && typeof src[role] === 'object' ? src[role] : {};
    out[role] = {
      accountId: typeof r.accountId === 'string' ? r.accountId.trim() : '',
      model: typeof r.model === 'string' ? r.model.trim() : '',
    };
  }
  return out;
}

export const VALID_ACCOUNT_KINDS = new Set([
  'antigravity_oauth',
  'claude_cli',
  'openai_compat',
  'anthropic_api',
  'custom_cli',
]);

export function isNonOAuthAccountKind(kind) {
  return kind === 'claude_cli' || kind === 'openai_compat' || kind === 'anthropic_api' || kind === 'custom_cli';
}

export const AI_PROVIDER_PRESETS = [
  {
    key: 'ciprouter',
    label: 'CipRouter (Hermes VPS)',
    kind: 'openai_compat',
    baseUrl: 'https://ciprouter.com/v1',
    defaultModel: 'deepseek-v4.1-flash-1017-uncen',
    hint: 'Router Hermes VPS (OpenAI-Compatible · DeepSeek / multi-model)',
  },
  {
    key: 'claude_cli',
    label: 'Claude Code CLI (claude)',
    kind: 'claude_cli',
    baseUrl: '',
    customBin: 'claude',
    defaultModel: 'claude-sonnet-4-5',
    hint: 'CLI resmi Claude Code — mendukung ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL, atau login Claude',
  },
  {
    key: 'anthropic_api',
    label: 'Anthropic Claude API (HTTP Tool-Calling)',
    kind: 'anthropic_api',
    baseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-sonnet-4-5',
    hint: 'Panggilan langsung Messages API + coding tools native (tanpa install CLI)',
  },
  {
    key: 'deepseek',
    label: 'DeepSeek Official API',
    kind: 'openai_compat',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    hint: 'API resmi DeepSeek (deepseek-chat / deepseek-reasoner)',
  },
  {
    key: 'openrouter',
    label: 'OpenRouter (Claude / GPT / DeepSeek)',
    kind: 'openai_compat',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'anthropic/claude-sonnet-4.5',
    hint: '1 API Key untuk ratusan model Claude, DeepSeek, & OpenAI',
  },
  {
    key: 'ollama',
    label: 'Ollama / Lokal OpenAI-Compatible',
    kind: 'openai_compat',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5-coder:14b',
    hint: 'Server LLM lokal (API key boleh dikosongkan)',
  },
];

/** Tentukan grup kuota Antigravity berdasarkan ID model (`gemini` vs `claude`). */
export function getModelQuotaGroup(modelId) {
  const raw = String(modelId || '').toLowerCase();
  if (/(claude|gpt|sonnet|opus|o1|o3|o4)/.test(raw)) return 'claude';
  return 'gemini';
}

export function slugifyAccountId(raw) {
  const clean = String(raw || 'akun')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean.slice(0, 48) || `acct-${Date.now().toString(36)}`;
}

export function maskSecretValue(secret) {
  const raw = String(secret || '').trim();
  if (!raw) return '';
  if (raw.length <= 6) return '••••••';
  return `${raw.slice(0, 4)}••••${raw.slice(-4)}`;
}

/**
 * Urai output `agy usage --json` (presisi tinggi) dengan fallback parser teks tab-separated.
 */
export function parseAgyUsageOutput(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];

  const firstBrace = text.indexOf('{');
  if (firstBrace >= 0) {
    try {
      const parsed = JSON.parse(text.slice(firstBrace));
      const groups = parsed?.command?.data?.groups;
      if (Array.isArray(groups)) {
        const rows = [];
        for (const g of groups) {
          const groupName = String(g?.name || 'Models').trim();
          for (const b of g?.buckets || []) {
            const frac = Number(b?.remaining_fraction);
            if (!Number.isFinite(frac)) continue;
            const pct = Math.max(0, Math.min(100, Math.round(frac * 1000) / 10));
            rows.push({
              group: groupName,
              window: String(b?.name || b?.window || 'Limit').trim(),
              remainingPct: pct,
              resetAt: b?.reset_time ? String(b.reset_time) : null,
            });
          }
        }
        if (rows.length > 0) return rows;
      }
      if (typeof parsed?.response === 'string' && parsed.response.trim()) {
        return parseAgyUsageText(parsed.response);
      }
    } catch {
      /* fallback ke parser teks */
    }
  }
  return parseAgyUsageText(text);
}

export function parseAgyUsageText(raw) {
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

export function normalizeAutoSwapConfig(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const minQ = Number(r.minQuotaPct);
  const cool = Number(r.cooldownMinutes);
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_AUTO_SWAP.enabled,
    minQuotaPct: Number.isFinite(minQ) ? Math.max(0, Math.min(95, Math.round(minQ))) : DEFAULT_AUTO_SWAP.minQuotaPct,
    cooldownMinutes: Number.isFinite(cool) ? Math.max(1, Math.min(1440, Math.round(cool))) : DEFAULT_AUTO_SWAP.cooldownMinutes,
    allowCrossGroupModelSwap:
      typeof r.allowCrossGroupModelSwap === 'boolean' ? r.allowCrossGroupModelSwap : DEFAULT_AUTO_SWAP.allowCrossGroupModelSwap,
  };
}

export const VALID_API_MODES = new Set(['', 'chat_completions', 'responses', 'anthropic_messages']);

function normalizeApiModeValue(raw) {
  const m = String(raw || '').trim().toLowerCase();
  if (m === 'codex_responses') return 'responses';
  return VALID_API_MODES.has(m) ? m : '';
}

function normalizeCustomHeadersMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 20) break;
    const key = String(k || '').trim().replace(/[\r\n:]/g, '');
    const val = String(v ?? '').trim().replace(/[\r\n]/g, '');
    if (!key || !val || /^(host|content-length)$/i.test(key)) continue;
    out[key] = val.slice(0, 500);
    count++;
  }
  return out;
}

function normalizeExtraBodyMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  try {
    const cloned = JSON.parse(JSON.stringify(raw));
    if (cloned && typeof cloned === 'object' && !Array.isArray(cloned)) {
      delete cloned.messages;
      delete cloned.tools;
      return cloned;
    }
  } catch {
    /* abaikan */
  }
  return {};
}

function normalizeModelMetaMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [mId, meta] of Object.entries(raw)) {
    if (count >= 250) break;
    const cleanId = String(mId || '').trim();
    if (!cleanId || !meta || typeof meta !== 'object') continue;
    const ctxLen = Number(meta.contextLength ?? meta.context_length);
    if (Number.isFinite(ctxLen) && ctxLen > 0) {
      out[cleanId] = { contextLength: Math.round(ctxLen) };
      count++;
    }
  }
  return out;
}

function normalizeKeyPoolList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (out.length >= 20) break;
    if (!item || typeof item !== 'object') continue;
    const kid = slugifyAccountId(item.id || `key-${out.length + 1}`);
    if (!kid || seen.has(kid)) continue;
    seen.add(kid);
    out.push({
      id: kid,
      label: String(item.label || `Key #${out.length + 1}`).trim().slice(0, 48),
      mask: typeof item.mask === 'string' ? item.mask.slice(0, 32) : '••••••',
      addedAt: typeof item.addedAt === 'string' && item.addedAt ? item.addedAt : new Date().toISOString(),
    });
  }
  return out;
}

function normalizeHealthSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const st = raw.status === 'up' || raw.status === 'down' ? raw.status : 'unknown';
  return {
    status: st,
    httpStatus: Number.isFinite(Number(raw.httpStatus)) ? Math.round(Number(raw.httpStatus)) : 0,
    latencyMs: Number.isFinite(Number(raw.latencyMs)) ? Math.max(0, Math.round(Number(raw.latencyMs))) : 0,
    checkedAt: typeof raw.checkedAt === 'string' && raw.checkedAt ? raw.checkedAt : null,
    error: typeof raw.error === 'string' && raw.error ? raw.error.slice(0, 220) : null,
    modelCount: Number.isFinite(Number(raw.modelCount)) ? Math.max(0, Math.round(Number(raw.modelCount))) : 0,
  };
}

export function normalizeAccountRecord(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const kind = VALID_ACCOUNT_KINDS.has(r.kind) ? r.kind : 'antigravity_oauth';
  const status =
    r.status === 'cooldown' || r.status === 'exhausted' || r.status === 'needs_login' ? r.status : 'ready';
  const id = slugifyAccountId(r.id || r.email || r.label);
  const groupCooldowns = {};
  if (r.groupCooldowns && typeof r.groupCooldowns === 'object') {
    for (const [gk, gv] of Object.entries(r.groupCooldowns)) {
      if ((gk === 'gemini' || gk === 'claude') && typeof gv === 'string' && gv) {
        groupCooldowns[gk] = gv;
      }
    }
  }
  const timeoutRaw = r.timeoutSec === null || r.timeoutSec === undefined || r.timeoutSec === '' ? null : Number(r.timeoutSec);
  const timeoutSec = Number.isFinite(timeoutRaw) && timeoutRaw >= 5 ? Math.min(600, Math.round(timeoutRaw)) : null;
  return {
    id,
    label: String(r.label || r.email || id).trim().slice(0, 60),
    kind,
    email: r.email ? String(r.email).trim() : null,
    preferredModel: typeof r.preferredModel === 'string' ? r.preferredModel.trim() : '',
    customBin:
      typeof r.customBin === 'string' && r.customBin.trim()
        ? r.customBin.trim()
        : kind === 'claude_cli'
          ? 'claude'
          : '',
    baseUrl: typeof r.baseUrl === 'string' ? r.baseUrl.trim().replace(/\/+$/, '') : '',
    presetKey: typeof r.presetKey === 'string' ? r.presetKey.trim().slice(0, 40) : '',
    apiMode: normalizeApiModeValue(r.apiMode),
    headers: normalizeCustomHeadersMap(r.headers),
    extraBody: normalizeExtraBodyMap(r.extraBody),
    timeoutSec,
    cachedModels: Array.isArray(r.cachedModels)
      ? [...new Set(r.cachedModels.map((m) => String(m || '').trim()).filter(Boolean))].slice(0, 250)
      : [],
    modelMeta: normalizeModelMetaMap(r.modelMeta),
    keyPool: normalizeKeyPoolList(r.keyPool),
    inFallbackChain: Boolean(r.inFallbackChain),
    fallbackOrder: Number.isFinite(Number(r.fallbackOrder)) ? Math.round(Number(r.fallbackOrder)) : 999,
    lastHealth: normalizeHealthSnapshot(r.lastHealth),
    priority: Number.isFinite(Number(r.priority)) ? Math.round(Number(r.priority)) : 100,
    enabled: r.enabled !== false,
    status,
    cooldownUntil: typeof r.cooldownUntil === 'string' && r.cooldownUntil ? r.cooldownUntil : null,
    groupCooldowns,
    lastError: typeof r.lastError === 'string' && r.lastError ? r.lastError.slice(0, 200) : null,
    lastUsedAt: typeof r.lastUsedAt === 'string' && r.lastUsedAt ? r.lastUsedAt : null,
    hasSecret: Boolean(r.hasSecret),
    secretMask: typeof r.secretMask === 'string' ? r.secretMask : '',
  };
}

/** Pulihkan status cooldown akun / grup kuota yang waktunya sudah lewat. */
export function recoverExpiredCooldowns(accounts = [], nowMs = Date.now()) {
  let changed = false;
  const next = accounts.map((raw) => {
    const acc = normalizeAccountRecord(raw);
    let accChanged = false;
    const nextGroupCooldowns = { ...(acc.groupCooldowns || {}) };
    for (const [gk, untilIso] of Object.entries(nextGroupCooldowns)) {
      const ts = new Date(untilIso).getTime();
      if (!Number.isFinite(ts) || ts <= nowMs) {
        delete nextGroupCooldowns[gk];
        accChanged = true;
      }
    }
    let nextStatus = acc.status;
    let nextUntil = acc.cooldownUntil;
    let nextErr = acc.lastError;
    if ((acc.status === 'cooldown' || acc.status === 'exhausted') && acc.cooldownUntil) {
      const ts = new Date(acc.cooldownUntil).getTime();
      if (!Number.isFinite(ts) || ts <= nowMs) {
        nextStatus = 'ready';
        nextUntil = null;
        nextErr = null;
        accChanged = true;
      }
    }
    if (!accChanged) return acc;
    changed = true;
    return {
      ...acc,
      status: nextStatus,
      cooldownUntil: nextUntil,
      groupCooldowns: nextGroupCooldowns,
      lastError: nextErr,
    };
  });
  return { changed, accounts: next };
}

export function getGroupMinRemainingPct(quota = [], group = 'gemini') {
  const rows = (Array.isArray(quota) ? quota : []).filter((q) => {
    const gName = String(q?.group || '').toLowerCase();
    return group === 'claude' ? /claude|gpt/.test(gName) : gName.includes('gemini');
  });
  if (rows.length === 0) return null;
  let minVal = 100;
  for (const r of rows) {
    const v = Number(r?.remainingPct);
    if (Number.isFinite(v) && v < minVal) minVal = v;
  }
  return minVal;
}

export function findGroupResetAt(quota = [], group = 'gemini') {
  const rows = (Array.isArray(quota) ? quota : []).filter((q) => {
    const gName = String(q?.group || '').toLowerCase();
    return group === 'claude' ? /claude|gpt/.test(gName) : gName.includes('gemini');
  });
  const sorted = rows
    .filter((r) => r?.resetAt)
    .sort((a, b) => Number(a.remainingPct || 0) - Number(b.remainingPct || 0));
  return sorted[0]?.resetAt || null;
}

export function pickModelInGroup(group = 'gemini', profile = 'full', modelPool = []) {
  const pool = Array.isArray(modelPool) ? modelPool : [];
  const inGroup = pool.filter((m) => getModelQuotaGroup(m.id) === group);
  if (inGroup.length > 0) {
    if (profile === 'fast') {
      const low = inGroup.find((m) => /-low$/i.test(m.id));
      if (low) return low.id;
    }
    const med = inGroup.find((m) => /-medium$/i.test(m.id));
    return (med || inGroup[0]).id;
  }
  return group === 'claude' ? 'claude-sonnet-5-5-medium' : profile === 'fast' ? 'gemini-4-hydrogen-low' : 'gemini-4-neon-medium';
}

export function encryptAccountSecret(plain, masterKey) {
  return encryptSecret(plain, masterKey);
}

export function decryptAccountSecret(stored, masterKey) {
  if (!stored) return '';
  return isEncryptedSecret(stored) ? decryptSecret(stored, masterKey) : String(stored);
}

/**
 * Pilih kandidat terbaik (akun + model) berdasarkan kesehatan pool, ambang kuota,
 * cross-group fallback (`gemini` <-> `claude`), serta profil cadangan CLI.
 */
export function selectBestExecutionCandidate({
  accounts = [],
  activeAccountId = null,
  autoSwap = DEFAULT_AUTO_SWAP,
  cachedAccount = { signedIn: false, email: null },
  cachedQuota = [],
  modelPool = [],
  requestedModel = '',
  profile = 'full',
  failedAttempts = [],
  readSecret = () => '',
  readKeyList = null,
  floorOverride = null,
  nowMs = Date.now(),
}) {
  const swapCfg = normalizeAutoSwapConfig(autoSwap);
  const failedSet = new Set(Array.isArray(failedAttempts) ? failedAttempts : []);
  const { accounts: healthyAccounts } = recoverExpiredCooldowns(accounts, nowMs);
  const overrideModel = typeof floorOverride?.model === 'string' ? floorOverride.model.trim() : '';
  const overrideAccountId = typeof floorOverride?.accountId === 'string' ? floorOverride.accountId.trim() : '';
  const effectiveRequestedModel = overrideModel || requestedModel;
  const reqGroup = getModelQuotaGroup(effectiveRequestedModel);
  const altGroup = reqGroup === 'gemini' ? 'claude' : 'gemini';

  const isNonOAuthReady = (acc) => {
    if (!acc || !acc.enabled || !isNonOAuthAccountKind(acc.kind)) return false;
    if (acc.status === 'cooldown' && acc.cooldownUntil && new Date(acc.cooldownUntil).getTime() > nowMs) return false;
    if (acc.kind === 'custom_cli' && !acc.customBin) return false;
    if (acc.kind === 'openai_compat' && !acc.baseUrl) return false;
    const grp = acc.preferredModel ? getModelQuotaGroup(acc.preferredModel) : reqGroup;
    if (failedSet.has(`${acc.id}:${grp}`) || failedSet.has(`${acc.id}:*`)) return false;
    return true;
  };

  const toNonOAuthTarget = (acc, swappedReason = null) => {
    const model = overrideModel || acc.preferredModel || effectiveRequestedModel || (acc.kind === 'claude_cli' || acc.kind === 'anthropic_api' ? 'claude-sonnet-4-5' : '');
    const rawKeys = typeof readKeyList === 'function'
      ? readKeyList(acc.id)
      : acc.hasSecret
        ? [readSecret(acc.id)]
        : [];
    const apiKeys = [...new Set((Array.isArray(rawKeys) ? rawKeys : []).map((k) => String(k || '').trim()).filter(Boolean))];
    const apiMode = acc.apiMode || '';
    const isAnthropic = apiMode === 'anthropic_messages' || (!apiMode && acc.kind === 'anthropic_api');
    return {
      kind: acc.kind,
      accountId: acc.id,
      accountLabel: acc.label,
      email: acc.email,
      model,
      group: getModelQuotaGroup(model),
      customBin: acc.customBin || (acc.kind === 'claude_cli' ? 'claude' : ''),
      baseUrl: acc.baseUrl || (isAnthropic ? 'https://api.anthropic.com' : ''),
      apiFormat: isAnthropic ? 'anthropic' : 'openai',
      apiMode,
      headers: acc.headers || {},
      extraBody: acc.extraBody || {},
      timeoutSec: acc.timeoutSec ?? null,
      apiKey: apiKeys[0] || '',
      apiKeys,
      swappedReason,
    };
  };

  const sortBackupProviders = (list) =>
    [...list].sort((a, b) => {
      if (Boolean(a.inFallbackChain) !== Boolean(b.inFallbackChain)) return a.inFallbackChain ? -1 : 1;
      if (a.inFallbackChain && b.inFallbackChain && a.fallbackOrder !== b.fallbackOrder) {
        return a.fallbackOrder - b.fallbackOrder;
      }
      return b.priority - a.priority;
    });

  // 0. Prioritas Per-Lantai Override (jika lantai memilih profil non-OAuth spt Claude CLI / CipRouter / DeepSeek / Anthropic API)
  if (overrideAccountId) {
    const ovAcc = healthyAccounts.find((a) => a.id === overrideAccountId);
    if (ovAcc && isNonOAuthAccountKind(ovAcc.kind)) {
      if (isNonOAuthReady(ovAcc)) {
        return { ok: true, target: toNonOAuthTarget(ovAcc, null) };
      }
      // Jika provider override lantai gagal / cooldown -> hormati Fallback Chain terlebih dahulu sebelum menyentuh OAuth lantai lain
      if (swapCfg.enabled) {
        const chainBackups = sortBackupProviders(
          healthyAccounts.filter((a) => a.id !== ovAcc.id && a.inFallbackChain && isNonOAuthReady(a)),
        );
        if (chainBackups.length > 0) {
          const bk = chainBackups[0];
          return {
            ok: true,
            target: toNonOAuthTarget(bk, `Fallback Chain #${bk.fallbackOrder} "${bk.label}" (override "${ovAcc.label}" terkendala)`),
          };
        }
      }
    }
  } else if (activeAccountId) {
    const actNonOAuth = healthyAccounts.find((a) => a.id === activeAccountId && isNonOAuthAccountKind(a.kind));
    if (actNonOAuth && isNonOAuthReady(actNonOAuth)) {
      return { ok: true, target: toNonOAuthTarget(actNonOAuth, null) };
    }
  }

  const activeOAuth =
    healthyAccounts.find((a) => a.id === activeAccountId && a.kind === 'antigravity_oauth') ||
    healthyAccounts.find(
      (a) =>
        a.kind === 'antigravity_oauth' &&
        cachedAccount?.email &&
        a.email &&
        a.email.toLowerCase() === cachedAccount.email.toLowerCase(),
    ) ||
    healthyAccounts.find((a) => a.kind === 'antigravity_oauth');

  const isOAuthGroupHealthy = (acc, grp) => {
    if (!cachedAccount?.signedIn) return { ok: false, reason: 'not_signed_in' };
    if (acc && (!acc.enabled || acc.status === 'needs_login')) return { ok: false, reason: 'account_disabled_or_needs_login' };
    if (acc?.status === 'cooldown' && acc.cooldownUntil && new Date(acc.cooldownUntil).getTime() > nowMs) {
      return { ok: false, reason: 'account_cooldown' };
    }
    const gCool = acc?.groupCooldowns?.[grp];
    if (gCool && new Date(gCool).getTime() > nowMs) {
      return { ok: false, reason: `group_${grp}_cooldown` };
    }
    const rem = getGroupMinRemainingPct(cachedQuota, grp);
    if (swapCfg.enabled && rem !== null && rem <= swapCfg.minQuotaPct) {
      return { ok: false, reason: `quota_${grp}_low_${rem}%` };
    }
    const attemptKey = `${acc?.id || 'oauth'}:${grp}`;
    if (failedSet.has(attemptKey)) {
      return { ok: false, reason: 'already_failed_in_run' };
    }
    return { ok: true, remainingPct: rem };
  };

  // 1. Kandidat utama (grup model sesuai pilihan user)
  const primaryId = activeOAuth?.id || 'oauth';
  const primaryCheck = isOAuthGroupHealthy(activeOAuth, reqGroup);
  if (primaryCheck.ok) {
    return {
      ok: true,
      target: {
        kind: 'antigravity_oauth',
        accountId: primaryId,
        accountLabel: activeOAuth?.label || cachedAccount?.email || 'Akun Antigravity',
        email: cachedAccount?.email || activeOAuth?.email || null,
        model: effectiveRequestedModel,
        group: reqGroup,
        customBin: '',
        baseUrl: '',
        swappedReason: null,
      },
    };
  }

  // 2. Auto-Swap Lapis 1: Cross-Group Model Swap (Gemini <-> Claude/GPT pada akun aktif)
  if (swapCfg.enabled && swapCfg.allowCrossGroupModelSwap && cachedAccount?.signedIn) {
    const altCheck = isOAuthGroupHealthy(activeOAuth, altGroup);
    if (altCheck.ok) {
      const altModel = pickModelInGroup(altGroup, profile, modelPool);
      return {
        ok: true,
        target: {
          kind: 'antigravity_oauth',
          accountId: primaryId,
          accountLabel: activeOAuth?.label || cachedAccount?.email || 'Akun Antigravity',
          email: cachedAccount?.email || activeOAuth?.email || null,
          model: altModel,
          group: altGroup,
          customBin: '',
          swappedReason: `Auto-Swap grup kuota ${reqGroup.toUpperCase()} (${primaryCheck.reason}) → ${altModel}`,
        },
      };
    }
  }

  // 3. Auto-Swap Lapis 2: Fallback Chain (urutan fallbackOrder ASC) lalu profil cadangan non-OAuth lain (priority DESC)
  if (swapCfg.enabled) {
    const backups = sortBackupProviders(
      healthyAccounts.filter((a) => a.id !== activeOAuth?.id && isNonOAuthReady(a)),
    );

    for (const bk of backups) {
      const tag = bk.inFallbackChain ? `Fallback Chain #${bk.fallbackOrder}` : 'profil cadangan';
      return {
        ok: true,
        target: toNonOAuthTarget(bk, `Auto-Swap ke ${tag} "${bk.label}" (${primaryCheck.reason})`),
      };
    }
  }

  // 4. Tidak ada jalur otomatis tersisa -> cek apakah ada Akun OAuth cadangan untuk Guided Swap
  const backupOAuth = healthyAccounts
    .filter(
      (a) =>
        a.enabled &&
        a.kind === 'antigravity_oauth' &&
        a.id !== activeOAuth?.id &&
        (!cachedAccount?.email || !a.email || a.email.toLowerCase() !== cachedAccount.email.toLowerCase()) &&
        a.status === 'ready',
    )
    .sort((a, b) => b.priority - a.priority)[0];

  return {
    ok: false,
    reason: primaryCheck.reason,
    needsOAuthSwitchAccount: backupOAuth || null,
  };
}
