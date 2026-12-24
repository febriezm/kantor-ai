import fs from 'node:fs';
import path from 'node:path';

/** Muat variabel dari file `.env` (bisa override kunci tertentu bila file `.env` diubah saat worker aktif). */
export function loadEnv(rootDir, opts = {}) {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return false;
  const overridePrefixes = Array.isArray(opts.overridePrefixes) ? opts.overridePrefixes : [];
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    const shouldOverride = overridePrefixes.some((p) => key.startsWith(p));
    if (shouldOverride || !(key in process.env)) process.env[key] = val;
  }
  return true;
}

/** Muat ulang konfigurasi MCP, Amora, Git & Email SMTP dari `.env` tanpa perlu restart worker. */
export function reloadMcpEnv(rootDir) {
  return loadEnv(rootDir, { overridePrefixes: ['MCP_', 'AMORA_', 'AUDIT_', 'GIT_', 'SMTP_', 'EMAIL_', 'APP_PUBLIC_'] });
}
