import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ENC_PREFIX = 'enc:v1:';
const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
export const SESSION_COOKIE_NAME = 'aurora_session';
export const FLOOR_COOKIE_NAME = 'aurora_floor_keys';

/** Security headers standar untuk respons HTTP API maupun statis VPS. */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

/**
 * Resolusi kunci enkripsi 32-byte (AES-256-GCM):
 * 1. Memakai `AURORA_MASTER_KEY` dari `.env` bila tersedia (di-hash SHA-256), atau
 * 2. Membaca / membuat file kunci lokal `server/.aurora-master.key` (mode `0600`).
 */
export function resolveMasterKey(rootDir, opts = {}) {
  const envRaw = String(opts.masterKey ?? process.env.AURORA_MASTER_KEY ?? '').trim();
  if (envRaw) {
    return crypto.createHash('sha256').update(envRaw, 'utf8').digest();
  }
  const keyFile = opts.keyFile || path.join(rootDir, 'server', '.aurora-master.key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        return Buffer.from(hex, 'hex');
      }
    }
    const generated = crypto.randomBytes(32);
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, `${generated.toString('hex')}\n`, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.createHash('sha256').update(`${rootDir}:aurora-ephemeral-fallback`, 'utf8').digest();
  }
}

export function isEncryptedSecret(value) {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

/** Enkripsi teks sensitif memakai AES-256-GCM dengan IV acak 12-byte. */
export function encryptSecret(plaintext, keyBuf) {
  if (plaintext === undefined || plaintext === null) return '';
  const text = String(plaintext);
  if (!text) return '';
  if (!Buffer.isBuffer(keyBuf) || keyBuf.length !== 32) {
    throw new Error('Kunci AES-256-GCM harus berukuran tepat 32 byte.');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/** Dekripsi teks terenkripsi AES-256-GCM; melempar error bila auth tag tidak cocok. */
export function decryptSecret(payload, keyBuf) {
  if (payload === undefined || payload === null) return '';
  const raw = String(payload);
  if (!raw || !isEncryptedSecret(raw)) return raw;
  if (!Buffer.isBuffer(keyBuf) || keyBuf.length !== 32) {
    throw new Error('Kunci AES-256-GCM harus berukuran tepat 32 byte.');
  }
  const parts = raw.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Format ciphertext AES-256-GCM tidak valid.');
  }
  const [ivB64, tagB64, cipherB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(cipherB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/** Sensor nilai sensitif (connection string, API key, bearer token, secret `.env`) sebelum masuk log/feed. */
export function redactSecrets(input, env = process.env) {
  let text = String(input || '');
  if (!text) return '';

  const envSecretKeys = [
    'MCP_POSTGRES_URL',
    'MCP_AKUNTANSI_POSTGRES_URL',
    'AMORA_API_TOKEN',
    'AMORA_WEBHOOK_SECRET',
    'RUSTRAK_API_TOKEN',
    'RUSTRAK_API_TOKEN_1',
    'RUSTRAK_API_TOKEN_2',
    'RUSTRAK_WEBHOOK_SECRET',
    'TELEGRAM_BOT_TOKEN',
    'TELEGRAM_BOT_TOKEN_1',
    'TELEGRAM_BOT_TOKEN_2',
    'SMTP_PASS',
    'GIT_TOKEN',
    'GIT_TOKEN_1',
    'GIT_TOKEN_2',
    'API_AUTH_TOKEN',
    'AUTH_PASSWORD',
    'AURORA_MASTER_KEY',
    'AURORA_INTERNAL_TOKEN',
    'FLOOR_KEY_1',
    'FLOOR_KEY_2',
    'FLOOR_KEY_INVENTORI',
    'FLOOR_KEY_AKUNTANSI',
  ];
  for (const k of Object.keys(env || {})) {
    if (/^FLOOR_KEY_/i.test(k) && !envSecretKeys.includes(k)) envSecretKeys.push(k);
  }
  for (const key of envSecretKeys) {
    const val = String(env?.[key] || '').trim();
    if (val && val.length >= 6) {
      text = text.split(val).join('[REDACTED]');
    }
  }

  return text
    .replace(/\b(postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?):\/\/[^:\s/@]+:[^@\s/@]+@/gi, '$1://[REDACTED]@')
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]{12,}/gi, '$1[REDACTED]')
    .replace(/\b((?:api[_-]?key|token|secret|password|passwd|pwd)\s*[=:]\s*)([^\s,;'"&}]{6,})/gi, '$1[REDACTED]')
    .replace(/\b((?:sk-ant-|sk-or-|sk-|tip_|or-|gsk_|xai-)[A-Za-z0-9._-]{10,}|AIza[0-9A-Za-z_-]{20,})\b/g, '[REDACTED]')
    .replace(/(\bbot)?\d{8,12}:[A-Za-z0-9_-]{28,}\b/g, (_, p) => `${p || ''}[REDACTED]`);
}

/** Cek apakah `Origin` request diizinkan oleh aturan CORS localhost / `ALLOWED_ORIGINS`. */
export function resolveCorsOrigin(req, env = process.env) {
  const rawOrigin = String(req?.headers?.origin || '').trim();
  const configured = String(env?.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (configured.includes('*')) return '*';

  if (!rawOrigin) {
    return configured[0] || 'http://localhost:5173';
  }
  if (configured.length > 0) {
    return configured.includes(rawOrigin) ? rawOrigin : null;
  }
  return LOCALHOST_ORIGIN_RE.test(rawOrigin) ? rawOrigin : null;
}

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Hash kata sandi memakai `scrypt` + salt 16-byte untuk `.env` (`AUTH_PASSWORD=scrypt:...`). */
export function hashPassword(plaintext) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(plaintext || ''), salt, 32);
  return `scrypt:${salt.toString('hex')}:${derived.toString('hex')}`;
}

/** Verifikasi password kandidat terhadap plain text atau hash `scrypt:<salt>:<hash>`. */
export function verifyPassword(candidate, stored) {
  const rawCand = String(candidate || '');
  const rawStored = String(stored || '');
  if (!rawCand || !rawStored) return false;
  if (rawStored.startsWith('scrypt:')) {
    const parts = rawStored.split(':');
    if (parts.length !== 3) return false;
    try {
      const salt = Buffer.from(parts[1], 'hex');
      const expected = Buffer.from(parts[2], 'hex');
      if (salt.length < 8 || expected.length < 16) return false;
      const actual = crypto.scryptSync(rawCand, salt, expected.length);
      return crypto.timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  }
  return timingSafeMatch(rawCand, rawStored);
}

/** Baca konfigurasi autentikasi VPS sederhana dari env. */
export function getAuthConfig(env = process.env) {
  const rawEnabled = String(env?.AUTH_ENABLED || '').trim().toLowerCase();
  const passwordRaw = String(env?.AUTH_PASSWORD || '').trim();
  const apiToken = String(env?.API_AUTH_TOKEN || '').trim();
  const username = String(env?.AUTH_USERNAME || '').trim();
  const enabled =
    rawEnabled === 'false' || rawEnabled === '0'
      ? false
      : rawEnabled === 'true' || rawEnabled === '1'
        ? Boolean(passwordRaw || apiToken)
        : Boolean(passwordRaw || apiToken);
  const sessionHours = Math.max(1, Math.min(720, Number(env?.AUTH_SESSION_HOURS) || 24));
  return {
    enabled,
    username,
    usernameRequired: Boolean(username),
    passwordConfigured: Boolean(passwordRaw),
    apiTokenConfigured: Boolean(apiToken),
    passwordRaw,
    apiToken,
    sessionHours,
    sessionTtlMs: sessionHours * 3600 * 1000,
  };
}

export function isAuthEnabled(env = process.env) {
  return getAuthConfig(env).enabled;
}

/** Verifikasi kredensial login UI (`username` opsional sesuai `AUTH_USERNAME`, sandi cocok `AUTH_PASSWORD` atau `API_AUTH_TOKEN`). */
export function verifyAuthCredentials(usernameInput, secretInput, env = process.env) {
  const cfg = getAuthConfig(env);
  if (!cfg.enabled) {
    return { ok: true, username: cfg.username || 'operator' };
  }
  if (cfg.usernameRequired) {
    if (!timingSafeMatch(String(usernameInput || '').trim(), cfg.username)) {
      return { ok: false, error: 'Username atau kata sandi salah.' };
    }
  }
  const secret = String(secretInput || '');
  const matchedPassword = cfg.passwordConfigured && verifyPassword(secret, cfg.passwordRaw);
  const matchedToken = cfg.apiTokenConfigured && timingSafeMatch(secret, cfg.apiToken);
  if (!matchedPassword && !matchedToken) {
    return { ok: false, error: cfg.usernameRequired ? 'Username atau kata sandi salah.' : 'Kata sandi / token akses tidak valid.' };
  }
  return { ok: true, username: cfg.username || 'operator' };
}

/** Buat token sesi bertanda tangan HMAC-SHA256 untuk cookie `HttpOnly`. */
export function createSessionToken({ username = 'operator', ttlMs = 86_400_000, masterKey }) {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw new Error('Master key 32-byte dibutuhkan untuk menandatangani sesi.');
  }
  const expiresAt = Date.now() + Math.max(60_000, Number(ttlMs) || 86_400_000);
  const payload = { u: String(username || 'operator').slice(0, 64), exp: expiresAt };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', masterKey).update(payloadB64).digest('base64url');
  return { token: `${payloadB64}.${sigB64}`, expiresAt, username: payload.u };
}

/** Verifikasi token sesi HMAC-SHA256 & waktu kedaluwarsa. */
export function verifySessionToken(token, masterKey, now = Date.now()) {
  const raw = String(token || '').trim();
  if (!raw || !Buffer.isBuffer(masterKey) || masterKey.length !== 32) return { valid: false };
  const dot = raw.indexOf('.');
  if (dot <= 0) return { valid: false };
  const payloadB64 = raw.slice(0, dot);
  const sigB64 = raw.slice(dot + 1);
  if (!payloadB64 || !sigB64) return { valid: false };
  const expectedSig = crypto.createHmac('sha256', masterKey).update(payloadB64).digest('base64url');
  if (!timingSafeMatch(sigB64, expectedSig)) return { valid: false };
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return { valid: false };
    }
    return { valid: true, username: String(parsed.u || 'operator'), expiresAt: parsed.exp };
  } catch {
    return { valid: false };
  }
}

export function parseCookies(req) {
  const out = {};
  const raw = String(req?.headers?.cookie || '');
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function shouldUseSecureCookie(req, env = process.env) {
  const mode = String(env?.COOKIE_SECURE || 'auto').trim().toLowerCase();
  if (mode === 'true' || mode === '1') return true;
  if (mode === 'false' || mode === '0') return false;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  return Boolean(req?.socket?.encrypted || proto === 'https');
}

export function buildSessionCookieHeader({ token, maxAgeSec, secure }) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(String(token || ''))}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(Number(maxAgeSec) || 0))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

/** Baca konfigurasi Key per lantai dari `.env` (`FLOOR_KEY_1`/`FLOOR_KEY_INVENTORI`, `FLOOR_KEY_2`/`FLOOR_KEY_AKUNTANSI`, dll.). */
export function getFloorKeyConfig(env = process.env) {
  const floors = {
    '1': String(env?.FLOOR_KEY_1 || env?.FLOOR_KEY_INVENTORI || '').trim(),
    '2': String(env?.FLOOR_KEY_2 || env?.FLOOR_KEY_AKUNTANSI || '').trim(),
  };
  for (const [k, v] of Object.entries(env || {})) {
    const m = /^FLOOR_KEY_(\d+)$/i.exec(k);
    if (m && !floors[m[1]]) {
      floors[m[1]] = String(v || '').trim();
    }
  }
  const sessionHours = Math.max(1, Math.min(720, Number(env?.FLOOR_KEY_SESSION_HOURS) || 12));
  return {
    floors,
    sessionHours,
    sessionTtlMs: sessionHours * 3600 * 1000,
  };
}

export function verifyFloorKey(floor, candidate, env = process.env) {
  const f = String(floor || '').trim();
  const stored = getFloorKeyConfig(env).floors[f] || '';
  if (!stored) return { ok: true, required: false };
  const ok = verifyPassword(String(candidate || ''), stored);
  return { ok, required: true };
}

export function createFloorToken({ grants = {}, ttlMs = 12 * 3600_000, masterKey }) {
  if (!Buffer.isBuffer(masterKey) || masterKey.length !== 32) {
    throw new Error('Master key 32-byte dibutuhkan untuk token lantai.');
  }
  const expiresAt = Date.now() + Math.max(60_000, Number(ttlMs) || 12 * 3600_000);
  const payload = { g: grants, exp: expiresAt };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', masterKey).update(payloadB64).digest('base64url');
  return { token: `${payloadB64}.${sigB64}`, expiresAt, grants };
}

export function verifyFloorToken(token, masterKey, now = Date.now()) {
  const raw = String(token || '').trim();
  if (!raw || !Buffer.isBuffer(masterKey) || masterKey.length !== 32) return { valid: false, grants: {} };
  const dot = raw.indexOf('.');
  if (dot <= 0) return { valid: false, grants: {} };
  const payloadB64 = raw.slice(0, dot);
  const sigB64 = raw.slice(dot + 1);
  const expectedSig = crypto.createHmac('sha256', masterKey).update(payloadB64).digest('base64url');
  if (!timingSafeMatch(sigB64, expectedSig)) return { valid: false, grants: {} };
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return { valid: false, grants: {} };
    }
    const grants = parsed.g && typeof parsed.g === 'object' ? parsed.g : {};
    return { valid: true, grants, expiresAt: parsed.exp };
  } catch {
    return { valid: false, grants: {} };
  }
}

export function buildFloorCookieHeader({ token, maxAgeSec, secure }) {
  const parts = [
    `${FLOOR_COOKIE_NAME}=${encodeURIComponent(String(token || ''))}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(Number(maxAgeSec) || 0))}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

/** Hitung status akses tiap lantai berdasarkan `.env` (`FLOOR_KEY_*`) + cookie sesi terenkripsi. */
export function getFloorAccessStatus(req, env = process.env, opts = {}) {
  const cfg = getFloorKeyConfig(env);
  const cookies = req ? parseCookies(req) : {};
  const tokenCheck = opts.masterKey
    ? verifyFloorToken(cookies[FLOOR_COOKIE_NAME], opts.masterKey)
    : { valid: false, grants: {} };
  const grants = tokenCheck.valid ? tokenCheck.grants : {};
  const floors = {};
  let anyRequired = false;
  for (const [floorKey, secret] of Object.entries(cfg.floors)) {
    const required = Boolean(secret);
    if (required) anyRequired = true;
    const grant = grants[floorKey];
    const unlocked = !required || Boolean(opts.bypass) || Boolean(grant);
    floors[floorKey] = {
      floor: Number(floorKey),
      required,
      unlocked,
      operator: grant?.operator ? String(grant.operator) : null,
      unlockedAt: grant?.at || null,
    };
  }
  return {
    anyRequired,
    sessionHours: cfg.sessionHours,
    floors,
    rawGrants: grants,
  };
}

/**
 * Validasi otorisasi request HTTP:
 * - Memblokir mutasi dari Origin eksternal tak dikenal (anti-CSRF lintas origin).
 * - Mengizinkan endpoint publik `/api/health`, `/api/auth/*`, `/api/amora/webhook`.
 * - Jika Auth aktif: menerima cookie sesi `aurora_session` valid ATAU `Bearer`/`X-Api-Token` yang cocok.
 */
export function authorizeApiRequest(req, pathname, env = process.env, opts = {}) {
  const method = String(req?.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') return { ok: true, status: 204 };

  const origin = String(req?.headers?.origin || '').trim();
  if (origin && !resolveCorsOrigin(req, env)) {
    return { ok: false, status: 403, error: `Origin "${origin}" tidak diizinkan oleh CORS policy.` };
  }

  if (
    pathname === '/api/health' ||
    pathname === '/api/auth/session' ||
    pathname === '/api/auth/login' ||
    pathname === '/api/auth/logout' ||
    pathname === '/api/amora/webhook' ||
    pathname === '/api/rustrak/webhook'
  ) {
    return { ok: true, status: 200 };
  }

  const authHeader = String(req?.headers?.authorization || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const altToken = String(req?.headers?.['x-api-token'] || '').trim();
  const candidate = bearerToken || altToken;
  const internalToken = String(opts.internalToken || '').trim();
  const cfg = getAuthConfig(env);

  if (candidate) {
    if (internalToken && timingSafeMatch(candidate, internalToken)) {
      return { ok: true, status: 200, via: 'internal_token', username: 'executor' };
    }
    if (cfg.apiTokenConfigured && timingSafeMatch(candidate, cfg.apiToken)) {
      return { ok: true, status: 200, via: 'api_token', username: cfg.username || 'api' };
    }
  }

  if (!cfg.enabled) {
    return { ok: true, status: 200, username: 'operator' };
  }

  if (opts.masterKey) {
    const cookies = parseCookies(req);
    const sessionCheck = verifySessionToken(cookies[SESSION_COOKIE_NAME], opts.masterKey);
    if (sessionCheck.valid) {
      return { ok: true, status: 200, via: 'cookie_session', username: sessionCheck.username, expiresAt: sessionCheck.expiresAt };
    }
  }

  return { ok: false, status: 401, error: 'Autentikasi diperlukan. Silakan login atau sertakan token akses.' };
}

/** Pelindung brute-force login per IP (5x gagal -> kunci sementara). */
export function createLoginThrottle(opts = {}) {
  const maxAttempts = Math.max(2, Number(opts.maxAttempts) || 5);
  const windowMs = Math.max(5_000, Number(opts.windowMs) || 10 * 60_000);
  const lockMs = Math.max(5_000, Number(opts.lockMs) || 5 * 60_000);
  const records = new Map();

  return {
    isLocked: (clientKey = 'local', now = Date.now()) => {
      const rec = records.get(String(clientKey || 'local'));
      if (!rec) return { locked: false, retryAfterSec: 0 };
      if (rec.lockedUntil > now) {
        return { locked: true, retryAfterSec: Math.ceil((rec.lockedUntil - now) / 1000) };
      }
      if (rec.lockedUntil > 0 && rec.lockedUntil <= now) {
        records.delete(String(clientKey || 'local'));
      }
      return { locked: false, retryAfterSec: 0 };
    },
    recordFailure: (clientKey = 'local', now = Date.now()) => {
      const key = String(clientKey || 'local');
      let rec = records.get(key);
      if (!rec || now - rec.firstAttemptAt >= windowMs || (rec.lockedUntil > 0 && rec.lockedUntil <= now)) {
        rec = { firstAttemptAt: now, failures: 0, lockedUntil: 0 };
      }
      rec.failures += 1;
      if (rec.failures >= maxAttempts) {
        rec.lockedUntil = now + lockMs;
      }
      records.set(key, rec);
      return {
        locked: rec.lockedUntil > now,
        remainingAttempts: Math.max(0, maxAttempts - rec.failures),
        retryAfterSec: rec.lockedUntil > now ? Math.ceil((rec.lockedUntil - now) / 1000) : 0,
      };
    },
    reset: (clientKey = 'local') => {
      records.delete(String(clientKey || 'local'));
    },
  };
}

/** Rate limiter ringan per IP untuk endpoint mutasi agar aman dari loop / spam. */
export function createRateLimiter(opts = {}) {
  const maxRequests = Math.max(10, Number(opts.maxRequests) || 120);
  const windowMs = Math.max(1000, Number(opts.windowMs) || 60_000);
  const buckets = new Map();

  return {
    check: (clientKey = 'local', now = Date.now()) => {
      const key = String(clientKey || 'local');
      let entry = buckets.get(key);
      if (!entry || now - entry.windowStart >= windowMs) {
        entry = { windowStart: now, count: 0 };
      }
      entry.count += 1;
      buckets.set(key, entry);
      if (buckets.size > 500) {
        for (const [k, v] of buckets) {
          if (now - v.windowStart >= windowMs) buckets.delete(k);
        }
      }
      const allowed = entry.count <= maxRequests;
      return {
        allowed,
        remaining: Math.max(0, maxRequests - entry.count),
        retryAfterSec: allowed ? 0 : Math.ceil((entry.windowStart + windowMs - now) / 1000),
      };
    },
  };
}
