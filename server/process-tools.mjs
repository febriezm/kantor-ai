import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Periksa apakah PID OS masih hidup. */
export function isPidAlive(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (err) {
    // EPERM berarti proses ada namun beda izin akses; ESRCH berarti sudah mati.
    return err?.code === 'EPERM';
  }
}

/** Hentikan seluruh pohon proses (process + child processes) lintas Windows & POSIX. */
export function killPidTree(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return;

  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/pid', String(num), '/T', '/F'], { windowsHide: true, timeout: 8000 }, () => undefined);
    } catch {
      try {
        process.kill(num);
      } catch {
        /* abaikan */
      }
    }
    return;
  }

  const signalTree = (sig) => {
    try {
      process.kill(-num, sig);
    } catch {
      /* abaikan bila bukan group leader */
    }
    try {
      process.kill(num, sig);
    } catch {
      /* abaikan */
    }
  };

  signalTree('SIGTERM');
  const timer = setTimeout(() => {
    if (isPidAlive(num)) signalTree('SIGKILL');
  }, 1200);
  timer.unref?.();
}

const CLI_PATH_FALLBACK_DIRS =
  process.platform === 'win32'
    ? [
        path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin'),
        path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs'),
        path.join(process.env.APPDATA || '', 'npm'),
      ].filter(Boolean)
    : [
        path.join(os.homedir(), '.local', 'bin'),
        path.join(os.homedir(), 'bin'),
        '/opt/homebrew/bin',
        '/usr/local/bin',
        '/usr/bin',
        '/bin',
      ];

/** Bangun env deterministik untuk eksekusi CLI headless tanpa konflik sesi atau warna ANSI. */
export function buildCleanCliEnv(baseEnv = process.env) {
  const clean = { ...baseEnv };
  delete clean.CLAUDECODE;
  delete clean.CLAUDE_CODE;
  clean.NO_COLOR = '1';
  clean.FORCE_COLOR = '0';
  clean.CI = '1';
  if (!clean.TERM) clean.TERM = 'dumb';

  const currentParts = String(clean.PATH ?? baseEnv.PATH ?? '')
    .split(path.delimiter)
    .map((x) => x.trim())
    .filter(Boolean);
  const seen = new Set(currentParts.map((x) => (process.platform === 'win32' ? x.toLowerCase() : x)));
  for (const dir of CLI_PATH_FALLBACK_DIRS) {
    if (!dir) continue;
    const key = process.platform === 'win32' ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    currentParts.push(dir);
    seen.add(key);
  }
  clean.PATH = currentParts.join(path.delimiter);
  return clean;
}

/** Pembungkus stream log persisten agar penulisan saat close/timeout tidak melempar ERR_STREAM_WRITE_AFTER_END. */
export function createSafeLogStreamOps(logPath) {
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const logStream = fs.createWriteStream(logPath, { flags: 'a', encoding: 'utf8' });
  let ended = false;
  let errored = false;

  logStream.on('error', () => {
    errored = true;
    ended = true;
  });

  const isClosed = () =>
    ended || errored || Boolean(logStream.destroyed || logStream.writableEnded || logStream.closed);

  const safeWrite = (text) => {
    if (!text || isClosed()) return false;
    try {
      logStream.write(String(text));
      return true;
    } catch {
      ended = true;
      return false;
    }
  };

  const safeEnd = (onDone) => {
    if (isClosed()) {
      ended = true;
      onDone?.();
      return;
    }
    ended = true;
    try {
      logStream.end(() => onDone?.());
    } catch {
      onDone?.();
    }
  };

  return { safeWrite, safeEnd, isClosed };
}

/** Deduplikasi output stream identik yang berulang dalam jendela waktu singkat. */
export function createOutputDeduper(windowMs = 1500) {
  const win = Math.max(0, Number(windowMs) || 0);
  const lastByKey = new Map();

  const shouldSkip = (ticketId, streamKind, text, nowMs = Date.now()) => {
    const clean = String(text || '').trim();
    if (!clean) return true;
    if (win <= 0) return false;
    const key = `${ticketId || '-'}:${streamKind || 'stdout'}`;
    const prev = lastByKey.get(key);
    if (prev && prev.text === clean && nowMs - prev.ts <= win) {
      return true;
    }
    lastByKey.set(key, { text: clean, ts: nowMs });
    return false;
  };

  const clear = (ticketId) => {
    const prefix = `${ticketId || '-'}:`;
    for (const key of [...lastByKey.keys()]) {
      if (key.startsWith(prefix)) lastByKey.delete(key);
    }
  };

  return { shouldSkip, clear };
}
