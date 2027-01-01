import { decryptSecret, encryptSecret, isEncryptedSecret } from './security.mjs';

export const DEFAULT_AUTO_SWAP = {
  enabled: true,
  minQuotaPct: 5,
  cooldownMinutes: 15,
  allowCrossGroupModelSwap: true,
};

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
    cachedModels: Array.isArray(r.cachedModels)
      ? r.cachedModels.map((m) => String(m || '').trim()).filter(Boolean).slice(0, 100)
      : [],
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
    return {
      kind: acc.kind,
      accountId: acc.id,
      accountLabel: acc.label,
      email: acc.email,
      model,
      group: getModelQuotaGroup(model),
      customBin: acc.customBin || (acc.kind === 'claude_cli' ? 'claude' : ''),
      baseUrl: acc.baseUrl || (acc.kind === 'anthropic_api' ? 'https://api.anthropic.com' : ''),
      apiFormat: acc.kind === 'anthropic_api' ? 'anthropic' : 'openai',
      apiKey: acc.hasSecret ? readSecret(acc.id) : '',
      swappedReason,
    };
  };

  // 0. Prioritas Per-Lantai Override (jika lantai memilih profil non-OAuth spt Claude CLI / CipRouter / DeepSeek / Anthropic API)
  if (overrideAccountId) {
    const ovAcc = healthyAccounts.find((a) => a.id === overrideAccountId);
    if (ovAcc && isNonOAuthAccountKind(ovAcc.kind) && isNonOAuthReady(ovAcc)) {
      return { ok: true, target: toNonOAuthTarget(ovAcc, null) };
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

  // 3. Auto-Swap Lapis 2: Profil cadangan independen (Claude CLI / OpenAI-Compat / Anthropic API / Custom CLI)
  if (swapCfg.enabled) {
    const backups = healthyAccounts
      .filter((a) => a.id !== activeOAuth?.id && isNonOAuthReady(a))
      .sort((a, b) => b.priority - a.priority);

    for (const bk of backups) {
      return {
        ok: true,
        target: toNonOAuthTarget(bk, `Auto-Swap ke profil cadangan "${bk.label}" (${primaryCheck.reason})`),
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
