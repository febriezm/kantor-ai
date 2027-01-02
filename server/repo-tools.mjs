import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const STOP_WORDS = new Set([
  'ubah',
  'ganti',
  'perbaiki',
  'tambah',
  'tambahkan',
  'hapus',
  'hilangkan',
  'sesuaikan',
  'label',
  'judul',
  'teks',
  'text',
  'tulisan',
  'caption',
  'tombol',
  'button',
  'pada',
  'dalam',
  'untuk',
  'yang',
  'dari',
  'ke',
  'dan',
  'atau',
  'di',
  'dengan',
  'menjadi',
  'jadi',
  'data',
  'module',
  'modul',
  'menu',
  'halaman',
  'fitur',
  'aplikasi',
  'sistem',
  'pdam',
  'sukapura',
  'tirta',
]);

/** Temukan executable PHP CLI (PATH atau instalasi Laragon Windows). */
export function resolvePhpBin() {
  if (process.env.PHP_BIN?.trim()) return process.env.PHP_BIN.trim();
  if (process.platform === 'win32') {
    const laragonPhpDir = 'C:\\laragon\\bin\\php';
    try {
      if (fs.existsSync(laragonPhpDir)) {
        const dirs = fs.readdirSync(laragonPhpDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse();
        for (const d of dirs) {
          const exe = path.join(laragonPhpDir, d, 'php.exe');
          if (fs.existsSync(exe)) return exe;
        }
      }
    } catch {
      /* fallback ke php PATH */
    }
  }
  return 'php';
}

function walkAppFiles(baseDir, relPrefix, out) {
  if (!fs.existsSync(baseDir)) return;
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name.startsWith('.') || ent.name === 'vendor' || ent.name === 'node_modules') continue;
    const full = path.join(baseDir, ent.name);
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      walkAppFiles(full, rel, out);
    } else if (/\.(php|volt|js)$/i.test(ent.name)) {
      out.push({ rel, full });
    }
  }
}

/**
 * Mencari kandidat file modul/view (`app/Modules` & `app/views`) yang paling relevan
 * dengan judul task dalam hitungan milidetik sebelum LLM dimulai.
 */
export function discoverCandidateModuleFiles(repoPath, title, maxResults = 6) {
  if (!repoPath || !fs.existsSync(repoPath)) return [];
  const rawTokens = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const keywords = [...new Set(rawTokens.filter((w) => !STOP_WORDS.has(w)))];
  const phraseTokens = rawTokens.filter((w) => w.length >= 4);
  if (keywords.length === 0 && phraseTokens.length === 0) return [];

  const allFiles = [];
  walkAppFiles(path.join(repoPath, 'app', 'Modules'), 'app/Modules', allFiles);
  walkAppFiles(path.join(repoPath, 'app', 'views'), 'app/views', allFiles);
  if (allFiles.length === 0) return [];

  const scored = [];
  for (const f of allFiles) {
    const lowRel = f.rel.toLowerCase();
    let score = 0;
    for (const kw of keywords) {
      if (lowRel.includes(`/${kw}/`) || lowRel.includes(`/${kw}.`)) score += 8;
      else if (lowRel.includes(kw)) score += 4;
    }
    if (score === 0) continue;

    // Prioritaskan view & controller utama sebelum model/helper
    if (/index\.(volt|js)$/i.test(f.rel)) score += 3;
    else if (/controller\.php$/i.test(f.rel)) score += 2;
    else if (/module\.md$/i.test(f.rel)) score += 1;

    let matchLine = null;
    try {
      const content = fs.readFileSync(f.full, 'utf8');
      const lines = content.split(/\r?\n/);
      // Cari baris yang mengandung paling banyak kata kunci non-stopword
      let bestHits = 0;
      for (let i = 0; i < lines.length; i++) {
        const lowLine = lines[i].toLowerCase();
        let hits = 0;
        for (const kw of keywords) {
          if (lowLine.includes(kw)) hits++;
        }
        if (hits > bestHits && hits >= Math.min(2, keywords.length)) {
          bestHits = hits;
          matchLine = { line: i + 1, preview: lines[i].trim().slice(0, 90) };
        }
      }
      if (matchLine) score += bestHits * 3;
    } catch {
      /* abaikan baca gagal */
    }

    scored.push({ rel: f.rel, score, matchLine });
  }

  scored.sort((a, b) => b.score - a.score || a.rel.localeCompare(b.rel));
  return scored.slice(0, maxResults);
}

async function gitCmd(repoPath, args) {
  return execFileAsync('git', ['-C', repoPath, ...args], { timeout: 10000, windowsHide: true });
}

const WORKTREE_ROOT_DIR = '.aurora-worktrees';

/** Baca override path repositori per aplikasi dari `.env` (`REPO_PATH_INVENTORI`, `REPO_PATH_AKUNTANSI`). */
export function resolveAppRepoPath(app, env = process.env) {
  const key = String(app?.key || '').trim().toUpperCase();
  const envVal = key ? String(env[`REPO_PATH_${key}`] || '').trim() : '';
  if (envVal) return path.resolve(envVal);
  return app?.repoPath || '';
}

/** Baca mode isolasi git dari env (`worktree` default, atau `branch`). */
export function getWorktreeMode(env = process.env) {
  const raw = String(env.GIT_WORKTREE_MODE || 'worktree').trim().toLowerCase();
  return raw === 'branch' ? 'branch' : 'worktree';
}

export function safeWorktreeId(ticketId) {
  const cleaned = String(ticketId || 'task').replace(/[^A-Za-z0-9_.-]/g, '_');
  return cleaned.slice(0, 48) || 'task';
}

export function getWorktreeDir(repoPath, ticketId) {
  if (!repoPath || !ticketId) return '';
  return path.join(repoPath, WORKTREE_ROOT_DIR, safeWorktreeId(ticketId));
}

/** Kembalikan path worktree aktif untuk tiket jika ada; fallback ke repo utama. */
export function resolveTicketWorkDir(repoPath, ticketId) {
  if (!repoPath) return '';
  if (!ticketId) return repoPath;
  const wtDir = getWorktreeDir(repoPath, ticketId);
  if (wtDir && fs.existsSync(path.join(wtDir, '.git'))) {
    return wtDir;
  }
  return repoPath;
}

/** Tambahkan `.aurora-worktrees/` ke `.git/info/exclude` agar repo utama tetap bersih di `git status`. */
export function ensureGitExclude(repoPath, entry = `${WORKTREE_ROOT_DIR}/`) {
  if (!repoPath) return false;
  const gitDir = path.join(repoPath, '.git');
  try {
    if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) return false;
    const infoDir = path.join(gitDir, 'info');
    fs.mkdirSync(infoDir, { recursive: true });
    const excludeFile = path.join(infoDir, 'exclude');
    const current = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
    const lines = current.split(/\r?\n/).map((l) => l.trim());
    if (lines.includes(entry.trim())) return true;
    const prefix = current && !current.endsWith('\n') ? '\n' : '';
    fs.writeFileSync(excludeFile, `${current}${prefix}${entry.trim()}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

async function resolveBaseBranch(repoPath, fallback = 'HEAD') {
  for (const candidate of ['development', 'main', 'master']) {
    try {
      await gitCmd(repoPath, ['show-ref', '--verify', '--quiet', `refs/heads/${candidate}`]);
      return candidate;
    } catch {
      /* lanjut cek kandidat berikutnya */
    }
  }
  try {
    const { stdout } = await gitCmd(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const cur = stdout.trim();
    if (cur && cur !== 'HEAD') return cur;
  } catch {
    /* fallback */
  }
  return fallback;
}

async function gitBranchExists(repoPath, branchName) {
  if (!branchName) return false;
  try {
    await gitCmd(repoPath, ['show-ref', '--verify', '--quiet', `refs/heads/${branchName}`]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Menyiapkan branch kerja baru berbasis `development` secara aman sebelum AI mengedit kode.
 * Tidak memaksa perpindahan branch apabila working tree sedang memiliki perubahan kotor milik branch lain.
 */
export async function prepareTicketBranch(repoPath, branchSlug) {
  if (!repoPath || !branchSlug || !fs.existsSync(repoPath)) {
    return { prepared: false, reason: 'missing_repo' };
  }
  try {
    const { stdout: curOut } = await gitCmd(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const currentBranch = curOut.trim();
    if (currentBranch === branchSlug) {
      return { prepared: true, branch: branchSlug, alreadyOnBranch: true };
    }

    const { stdout: statusOut } = await gitCmd(repoPath, ['status', '--porcelain']);
    if (statusOut.trim().length > 0) {
      return { prepared: false, reason: 'dirty_tree', currentBranch };
    }

    const branchExists = await gitBranchExists(repoPath, branchSlug);
    if (branchExists) {
      await gitCmd(repoPath, ['checkout', branchSlug]);
      return { prepared: true, branch: branchSlug, reused: true };
    }

    const baseBranch = await resolveBaseBranch(repoPath, currentBranch);
    await gitCmd(repoPath, ['checkout', '-b', branchSlug, baseBranch]);
    return { prepared: true, branch: branchSlug, base: baseBranch };
  } catch (err) {
    return { prepared: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Siapkan ruang kerja terisolasi (`git worktree` di `.aurora-worktrees/<ticketId>`),
 * atau mode branch klasik apabila `GIT_WORKTREE_MODE=branch`.
 */
export async function prepareTicketWorkspace(repoPath, ticketId, branchSlug, mode = getWorktreeMode()) {
  if (!repoPath || !branchSlug || !fs.existsSync(repoPath)) {
    return { prepared: false, reason: 'missing_repo', workDir: repoPath || '', mode };
  }
  if (mode === 'branch' || !ticketId) {
    const res = await prepareTicketBranch(repoPath, branchSlug);
    return { ...res, mode: 'branch', workDir: repoPath };
  }

  ensureGitExclude(repoPath, `${WORKTREE_ROOT_DIR}/`);
  const wtDir = getWorktreeDir(repoPath, ticketId);

  try {
    const baseBranch = await resolveBaseBranch(repoPath);
    if (fs.existsSync(path.join(wtDir, '.git'))) {
      const { stdout: wtHead } = await gitCmd(wtDir, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => ({ stdout: '' }));
      if (wtHead.trim() === branchSlug) {
        return { prepared: true, mode: 'worktree', workDir: wtDir, branch: branchSlug, base: baseBranch, reused: true };
      }
      const { stdout: wtDirty } = await gitCmd(wtDir, ['status', '--porcelain']).catch(() => ({ stdout: '' }));
      if (!wtDirty.trim()) {
        const exists = await gitBranchExists(repoPath, branchSlug);
        await gitCmd(wtDir, exists ? ['checkout', branchSlug] : ['checkout', '-b', branchSlug, baseBranch]);
        return { prepared: true, mode: 'worktree', workDir: wtDir, branch: branchSlug, base: baseBranch, reused: true };
      }
      return { prepared: true, mode: 'worktree', workDir: wtDir, branch: wtHead.trim() || branchSlug, base: baseBranch, reused: true };
    }

    const { stdout: mainCurOut } = await gitCmd(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => ({ stdout: '' }));
    const mainCurrent = mainCurOut.trim();
    if (mainCurrent === branchSlug) {
      const { stdout: mainDirty } = await gitCmd(repoPath, ['status', '--porcelain']).catch(() => ({ stdout: '' }));
      if (mainDirty.trim() || baseBranch === branchSlug) {
        return {
          prepared: true,
          mode: 'branch',
          workDir: repoPath,
          branch: branchSlug,
          alreadyOnBranch: true,
          fallbackReason: 'branch_checked_out_in_main',
        };
      }
      await gitCmd(repoPath, ['checkout', baseBranch]);
    }

    fs.mkdirSync(path.dirname(wtDir), { recursive: true });
    const exists = await gitBranchExists(repoPath, branchSlug);
    await gitCmd(
      repoPath,
      exists ? ['worktree', 'add', wtDir, branchSlug] : ['worktree', 'add', '-b', branchSlug, wtDir, baseBranch],
    );
    return { prepared: true, mode: 'worktree', workDir: wtDir, branch: branchSlug, base: baseBranch };
  } catch (err) {
    const fallback = await prepareTicketBranch(repoPath, branchSlug);
    return {
      ...fallback,
      mode: 'branch',
      workDir: repoPath,
      fallbackReason: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Bersihkan folder worktree `.aurora-worktrees` secara aman tanpa menghapus branch hasil commit. */
export async function cleanupTicketWorktrees(repoPath, ticketId = null, opts = {}) {
  if (!repoPath || !fs.existsSync(repoPath)) return { ok: true, cleaned: 0 };
  const wtRoot = path.join(repoPath, WORKTREE_ROOT_DIR);
  if (!fs.existsSync(wtRoot)) return { ok: true, cleaned: 0 };

  if (ticketId && opts.requireClean && !opts.force) {
    const wtDir = getWorktreeDir(repoPath, ticketId);
    if (wtDir && fs.existsSync(path.join(wtDir, '.git'))) {
      const { stdout: stOut } = await gitCmd(wtDir, ['status', '--porcelain']).catch(() => ({ stdout: '' }));
      if (stOut.trim().length > 0) {
        return {
          ok: false,
          dirty: true,
          cleaned: 0,
          error: 'Worktree masih memiliki perubahan belum di-commit. Commit dahulu atau pilih Hapus Paksa.',
        };
      }
    }
  }

  const targets = ticketId
    ? [getWorktreeDir(repoPath, ticketId)].filter((d) => d && fs.existsSync(d))
    : fs
        .readdirSync(wtRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => path.join(wtRoot, d.name));

  let cleaned = 0;
  for (const dir of targets) {
    try {
      await gitCmd(repoPath, ['worktree', 'remove', '--force', dir]);
      cleaned++;
    } catch {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        cleaned++;
      } catch {
        /* abaikan bila folder terkunci OS */
      }
    }
  }
  await gitCmd(repoPath, ['worktree', 'prune']).catch(() => undefined);
  try {
    if (fs.existsSync(wtRoot) && fs.readdirSync(wtRoot).length === 0) {
      fs.rmdirSync(wtRoot);
    }
  } catch {
    /* abaikan */
  }
  return { ok: true, cleaned };
}

const PROTECTED_BASE_BRANCHES = new Set(['HEAD', 'development', 'production', 'main', 'master']);

export function isProtectedBranch(branchName) {
  return PROTECTED_BASE_BRANCHES.has(String(branchName || '').trim());
}

/** Cek status remote `origin` serta status push untuk branch fitur task (apakah sudah ada di origin & jumlah commit ahead). */
export async function getBranchPushStatus(repoPath, branchName = '', baseBranch = 'development') {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { hasOrigin: false, remoteBranchExists: false, branchAheadCount: 0, needsPush: false };
  }
  try {
    await gitCmd(repoPath, ['remote', 'get-url', 'origin']);
  } catch {
    return { hasOrigin: false, remoteBranchExists: false, branchAheadCount: 0, needsPush: false };
  }
  const cleanBranch = String(branchName || '').trim();
  if (!cleanBranch || cleanBranch === '-' || isProtectedBranch(cleanBranch)) {
    return { hasOrigin: true, remoteBranchExists: false, branchAheadCount: 0, needsPush: false };
  }
  const localExists = await gitBranchExists(repoPath, cleanBranch);
  if (!localExists) {
    return { hasOrigin: true, remoteBranchExists: false, branchAheadCount: 0, needsPush: false };
  }
  let remoteBranchExists = false;
  try {
    await gitCmd(repoPath, ['show-ref', '--verify', '--quiet', `refs/remotes/origin/${cleanBranch}`]);
    remoteBranchExists = true;
  } catch {
    remoteBranchExists = false;
  }
  let branchAheadCount = 0;
  try {
    const compareRef = remoteBranchExists ? `origin/${cleanBranch}..${cleanBranch}` : `${baseBranch}..${cleanBranch}`;
    const { stdout } = await gitCmd(repoPath, ['rev-list', '--count', compareRef]);
    branchAheadCount = Number(stdout.trim()) || 0;
  } catch {
    branchAheadCount = remoteBranchExists ? 0 : 1;
  }
  return {
    hasOrigin: true,
    remoteBranchExists,
    branchAheadCount,
    needsPush: !remoteBranchExists || branchAheadCount > 0,
  };
}

export function maskGitToken(rawToken) {
  const clean = String(rawToken || '').trim();
  if (!clean) return null;
  return clean.length >= 6 ? `••••${clean.slice(-4)}` : '••••';
}

function parseGitSecretJson(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return { username: '', token: '', updatedAt: null };
  try {
    const parsed = JSON.parse(txt);
    return {
      username: String(parsed?.username || '').trim(),
      token: String(parsed?.token || '').trim(),
      updatedAt: parsed?.updatedAt ? String(parsed.updatedAt) : null,
    };
  } catch {
    return { username: '', token: '', updatedAt: null };
  }
}

function resolveGitFloorNumber(floorOrCtx) {
  if (floorOrCtx === 2 || floorOrCtx === '2' || floorOrCtx === 'akuntansi') return 2;
  if (floorOrCtx === 1 || floorOrCtx === '1' || floorOrCtx === 'inventori') return 1;
  return null;
}

/**
 * Ambil kredensial Git (`GIT_USERNAME` & `GIT_TOKEN`) per lantai tanpa fallback silang antar-lantai:
 * 1. Encrypted DB (`git_credentials_1` / `git_credentials_2`) dari UI Setting → Koneksi
 * 2. `.env` per lantai (`GIT_USERNAME_1`/`GIT_TOKEN_1` atau `GIT_USERNAME_2`/`GIT_TOKEN_2`)
 * 3. `.env` global (`GIT_USERNAME`/`GIT_TOKEN` atau `GIT_PASSWORD`) sebagai fallback kompatibilitas lama
 */
export function resolveFloorGitCredentials(floorOrApp, env = process.env, ctx = {}) {
  const floorNum = resolveGitFloorNumber(floorOrApp) ?? resolveGitFloorNumber(ctx?.floor) ?? resolveGitFloorNumber(ctx?.appKey);
  if (floorNum === 1 || floorNum === 2) {
    const rawDb =
      typeof ctx?.db?.getSecret === 'function' ? ctx.db.getSecret(`git_credentials_${floorNum}`, '') : '';
    const dbCred = parseGitSecretJson(rawDb);
    if (dbCred.token) {
      return {
        floor: floorNum,
        username: dbCred.username || 'x-access-token',
        rawUsername: dbCred.username,
        token: dbCred.token,
        configured: true,
        source: 'db_secret',
        updatedAt: dbCred.updatedAt,
      };
    }

    const envFloorUser = String(env[`GIT_USERNAME_${floorNum}`] || '').trim();
    const envFloorPass = String(env[`GIT_TOKEN_${floorNum}`] || env[`GIT_PASSWORD_${floorNum}`] || '').trim();
    if (envFloorPass) {
      return {
        floor: floorNum,
        username: envFloorUser || 'x-access-token',
        rawUsername: envFloorUser,
        token: envFloorPass,
        configured: true,
        source: 'env_floor',
        updatedAt: null,
      };
    }

    if (ctx?.strictFloor !== true) {
      const globalUser = String(env.GIT_USERNAME || '').trim();
      const globalPass = String(env.GIT_TOKEN || env.GIT_PASSWORD || '').trim();
      if (globalPass) {
        return {
          floor: floorNum,
          username: globalUser || 'x-access-token',
          rawUsername: globalUser,
          token: globalPass,
          configured: true,
          source: 'env_global',
          updatedAt: null,
        };
      }
    }

    return {
      floor: floorNum,
      username: dbCred.username || envFloorUser || '',
      rawUsername: dbCred.username || envFloorUser || '',
      token: '',
      configured: false,
      source: 'none',
      updatedAt: dbCred.updatedAt,
    };
  }

  const globalUser = String(env.GIT_USERNAME || '').trim();
  const globalPass = String(env.GIT_TOKEN || env.GIT_PASSWORD || '').trim();
  return {
    floor: null,
    username: globalPass ? globalUser || 'x-access-token' : globalUser,
    rawUsername: globalUser,
    token: globalPass,
    configured: Boolean(globalPass),
    source: globalPass ? 'env_global' : 'none',
    updatedAt: null,
  };
}

/** Ringkasan aman status kredensial Git per lantai untuk UI (tanpa mengekspose token mentah). */
export function getGitCredentialsStatus(env = process.env, ctx = {}) {
  const floors = {};
  for (const fl of [1, 2]) {
    const cred = resolveFloorGitCredentials(fl, env, ctx);
    floors[String(fl)] = {
      floor: fl,
      appKey: fl === 2 ? 'akuntansi' : 'inventori',
      label: fl === 2 ? 'Lt. 2 · Akuntansi' : 'Lt. 1 · Inventori',
      configured: Boolean(cred.configured),
      username: cred.rawUsername || (cred.configured ? cred.username : null),
      tokenMask: maskGitToken(cred.token),
      source: cred.source,
      updatedAt: cred.updatedAt || null,
    };
  }
  return {
    anyConfigured: Boolean(floors['1']?.configured || floors['2']?.configured),
    floors,
  };
}

/**
 * Push branch fitur baru (mis. `feat/amr-117-inventori`) ke `origin`, agar user bisa merge manual ke `development` → `production`.
 * Dilarang push langsung ke branch dasar (`development`/`production`/`main`/`master`).
 */
export async function pushBranchToOrigin(repoPath, branchName, opts = {}) {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { pushed: false, error: 'Folder repositori target tidak ditemukan.' };
  }
  const cleanBranch = String(branchName || '').trim();
  if (!cleanBranch || isProtectedBranch(cleanBranch)) {
    return {
      pushed: false,
      error: `Push ditolak: hanya branch fitur baru (bukan "${cleanBranch || '-'}") yang dapat di-push.`,
    };
  }
  const localExists = await gitBranchExists(repoPath, cleanBranch);
  if (!localExists) {
    return { pushed: false, error: `Branch "${cleanBranch}" belum ditemukan di repositori.` };
  }
  const statusBefore = await getBranchPushStatus(repoPath, cleanBranch);
  if (!statusBefore.hasOrigin) {
    return { pushed: false, skipped: 'no_origin', branch: cleanBranch, remoteBranchExists: false, branchAheadCount: 0, needsPush: false };
  }

  const envSrc = opts.env || process.env;
  const floorNum = resolveGitFloorNumber(opts.floor) ?? resolveGitFloorNumber(opts.appKey);
  const resolvedCred = resolveFloorGitCredentials(floorNum, envSrc, { db: opts.db });
  const gitUser = String(resolvedCred.username || 'x-access-token').trim();
  const gitPass = String(resolvedCred.token || '').trim();
  let askpassPath = null;
  const execEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GCM_INTERACTIVE: 'never',
  };

  try {
    if (gitPass) {
      const uid = crypto.randomBytes(6).toString('hex');
      if (process.platform === 'win32') {
        askpassPath = path.join(os.tmpdir(), `aurora-askpass-${uid}.cmd`);
        fs.writeFileSync(
          askpassPath,
          '@echo off\r\necho %~1 | findstr /I "Username" >nul && (echo %AURORA_GIT_USER%) || (echo %AURORA_GIT_PASS%)\r\n',
          'utf8',
        );
      } else {
        askpassPath = path.join(os.tmpdir(), `aurora-askpass-${uid}.sh`);
        fs.writeFileSync(
          askpassPath,
          '#!/bin/sh\ncase "$1" in\n  *Username*|*username*) printf "%s\\n" "$AURORA_GIT_USER" ;;\n  *) printf "%s\\n" "$AURORA_GIT_PASS" ;;\nesac\n',
          { mode: 0o700 },
        );
      }
      execEnv.GIT_ASKPASS = askpassPath;
      execEnv.AURORA_GIT_USER = gitUser;
      execEnv.AURORA_GIT_PASS = gitPass;
    }

    await execFileAsync('git', ['-C', repoPath, 'push', '-u', 'origin', cleanBranch], {
      timeout: 25_000,
      windowsHide: true,
      env: execEnv,
    });
    const afterSt = await getBranchPushStatus(repoPath, cleanBranch);
    return {
      pushed: true,
      branch: cleanBranch,
      hasOrigin: true,
      remoteBranchExists: afterSt.remoteBranchExists,
      branchAheadCount: afterSt.branchAheadCount,
      needsPush: afterSt.needsPush,
      message: `Branch ${cleanBranch} berhasil di-push ke origin/${cleanBranch}. Silakan merge manual ke development lalu production.`,
    };
  } catch (err) {
    const rawMsg = String(err?.stderr || err?.stdout || err?.message || err || '').trim();
    const isAuthErr = /could not read Username|Authentication failed|Invalid username or token|Permission denied|401|403/i.test(rawMsg);
    const afterSt = await getBranchPushStatus(repoPath, cleanBranch).catch(() => statusBefore);
    return {
      pushed: false,
      branch: cleanBranch,
      authRequired: isAuthErr,
      hasOrigin: afterSt.hasOrigin,
      remoteBranchExists: afterSt.remoteBranchExists,
      branchAheadCount: afterSt.branchAheadCount,
      needsPush: afterSt.needsPush,
      error: isAuthErr
        ? floorNum
          ? `Belum ada kredensial Git push untuk Lantai ${floorNum} — isi GIT_USERNAME & GIT_TOKEN Lt.${floorNum} di Setting → Koneksi, lalu klik "Push ${cleanBranch}".`
          : `Belum ada kredensial Git push ke origin — isi GIT_USERNAME & GIT_TOKEN per lantai di Setting → Koneksi, lalu klik "Push ${cleanBranch}".`
        : `Gagal push branch ${cleanBranch}: ${rawMsg.split(/\r?\n/)[0].slice(0, 180)}`,
    };
  } finally {
    if (askpassPath) {
      try {
        fs.unlinkSync(askpassPath);
      } catch {
        /* abaikan */
      }
    }
  }
}

/**
 * Gabungkan (merge --no-ff) branch fitur dari worktree/branch tiket ke branch target (`development`),
 * dengan penjagaan dirty-tree + auto-abort jika konflik, lalu bersihkan worktree bila diminta.
 */
export async function mergeTicketWorktreeToBase(repoPath, ticketId, branchSlug = '', opts = {}) {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { ok: false, error: 'Folder repositori target tidak ditemukan.' };
  }
  const { cleanupAfter = true, targetBranch = '' } = opts;
  const workDir = ticketId ? resolveTicketWorkDir(repoPath, ticketId) : repoPath;
  const isWorktree = Boolean(workDir && workDir !== repoPath);

  try {
    const baseBranch = targetBranch.trim() || (await resolveBaseBranch(repoPath));
    let slug = String(branchSlug || '').trim();
    if (!slug && isWorktree) {
      const { stdout: wtHead } = await gitCmd(workDir, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => ({ stdout: '' }));
      slug = wtHead.trim();
    }
    if (!slug || slug === 'HEAD' || slug === baseBranch || slug === 'development' || slug === 'production' || slug === 'main' || slug === 'master') {
      return { ok: false, error: `Branch fitur "${slug || '-'}" tidak valid untuk digabungkan ke "${baseBranch}".` };
    }
    const exists = await gitBranchExists(repoPath, slug);
    if (!exists) {
      return { ok: false, error: `Branch "${slug}" belum ditemukan di repositori.` };
    }

    if (isWorktree) {
      const { stdout: wtStatus } = await gitCmd(workDir, ['status', '--porcelain']);
      if (wtStatus.trim().length > 0) {
        return {
          ok: false,
          dirty: true,
          error: `Worktree ${ticketId} masih memiliki perubahan belum di-commit. Commit dahulu sebelum digabung.`,
        };
      }
    }

    const { stdout: mainStatus } = await gitCmd(repoPath, ['status', '--porcelain']);
    if (mainStatus.trim().length > 0) {
      return {
        ok: false,
        dirty: true,
        error: 'Repo utama masih memiliki perubahan belum di-commit. Amankan dulu sebelum merge.',
      };
    }

    const { stdout: mainCurOut } = await gitCmd(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
    if (mainCurOut.trim() !== baseBranch) {
      await gitCmd(repoPath, ['checkout', baseBranch]);
    }

    try {
      await gitCmd(repoPath, ['merge', '--no-ff', slug, '-m', `Merge ${slug} (${ticketId || 'task'})`]);
    } catch (mergeErr) {
      await gitCmd(repoPath, ['merge', '--abort']).catch(() => undefined);
      return {
        ok: false,
        conflict: true,
        error: `Terjadi konflik saat merge "${slug}" ke "${baseBranch}" — merge dibatalkan otomatis (${mergeErr instanceof Error ? mergeErr.message : String(mergeErr)}).`,
      };
    }

    const { stdout: shaOut } = await gitCmd(repoPath, ['rev-parse', '--short', 'HEAD']).catch(() => ({ stdout: '' }));
    let cleanedWorktree = 0;
    if (cleanupAfter && isWorktree) {
      const cleanRes = await cleanupTicketWorktrees(repoPath, ticketId);
      cleanedWorktree = cleanRes.cleaned || 0;
    }

    return {
      ok: true,
      merged: true,
      baseBranch,
      branch: slug,
      mergeCommitHash: shaOut.trim() || null,
      cleanedWorktree,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Ambil ringkasan file & unified git diff untuk tiket (mendukung worktree aktif, branch tercommit, maupun branch sudah merged). */
export async function getTicketDiffSnapshot(repoPath, ticketId, branchSlug = '', maxBytes = 64 * 1024) {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { ok: false, error: 'Folder repositori tidak ditemukan.', files: [], diffText: '' };
  }
  const wtDir = resolveTicketWorkDir(repoPath, ticketId);
  const isWorktree = Boolean(wtDir && wtDir !== repoPath);
  const gitDir = isWorktree ? wtDir : repoPath;

  try {
    const baseBranch = await resolveBaseBranch(repoPath);
    const { stdout: curOut } = await gitCmd(gitDir, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => ({ stdout: '' }));
    const curBranch = curOut.trim();
    const targetBranch = branchSlug || curBranch;
    const branchExists = await gitBranchExists(repoPath, targetBranch);
    const pushSt = await getBranchPushStatus(repoPath, targetBranch, baseBranch);

    let alreadyMergedInGit = false;
    if (branchExists && targetBranch && targetBranch !== baseBranch) {
      try {
        await gitCmd(repoPath, ['merge-base', '--is-ancestor', targetBranch, baseBranch]);
        alreadyMergedInGit = true;
      } catch {
        alreadyMergedInGit = false;
      }
    }

    let diffArgs = null;
    if (isWorktree || (targetBranch && curBranch === targetBranch)) {
      const { stdout: mbOut } = await gitCmd(gitDir, ['merge-base', baseBranch, 'HEAD']).catch(() => ({ stdout: '' }));
      const baseRef = mbOut.trim() || (curBranch !== baseBranch ? baseBranch : 'HEAD');
      diffArgs = [baseRef];
    } else if (branchExists) {
      if (alreadyMergedInGit) {
        const { stdout: mbOut } = await gitCmd(repoPath, ['merge-base', `${targetBranch}^1`, targetBranch]).catch(() => ({ stdout: '' }));
        diffArgs = mbOut.trim() ? [`${targetBranch}^1..${targetBranch}`] : [`${baseBranch}...${targetBranch}`];
      } else {
        diffArgs = [`${baseBranch}...${targetBranch}`];
      }
    }

    if (!diffArgs) {
      return {
        ok: true,
        mode: isWorktree ? 'worktree' : 'branch',
        workDir: gitDir,
        baseBranch,
        branch: targetBranch || '-',
        alreadyMergedInGit,
        hasOrigin: pushSt.hasOrigin,
        remoteBranchExists: pushSt.remoteBranchExists,
        branchAheadCount: pushSt.branchAheadCount,
        needsPush: pushSt.needsPush,
        filesChanged: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        files: [],
        truncated: false,
        diffText: '',
      };
    }

    const [{ stdout: statusOut }, { stdout: numOut }, { stdout: rawDiff }, { stdout: untrackedOut }] = await Promise.all([
      gitCmd(gitDir, ['diff', '--name-status', ...diffArgs]).catch(() => ({ stdout: '' })),
      gitCmd(gitDir, ['diff', '--numstat', ...diffArgs]).catch(() => ({ stdout: '' })),
      execFileAsync('git', ['-C', gitDir, 'diff', '--no-color', '-U3', ...diffArgs], {
        timeout: 10000,
        maxBuffer: Math.max(256 * 1024, maxBytes * 4),
        windowsHide: true,
      }).catch(() => ({ stdout: '' })),
      isWorktree || curBranch === targetBranch
        ? gitCmd(gitDir, ['ls-files', '--others', '--exclude-standard']).catch(() => ({ stdout: '' }))
        : Promise.resolve({ stdout: '' }),
    ]);

    const fileMap = new Map();
    for (const line of statusOut.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [statusCode, ...rest] = line.split('\t');
      const filePath = rest[rest.length - 1]?.trim();
      if (!filePath) continue;
      fileMap.set(filePath, {
        path: filePath,
        status: statusCode.trim().charAt(0) || 'M',
        additions: 0,
        deletions: 0,
      });
    }
    for (const line of numOut.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [addStr, delStr, ...rest] = line.split('\t');
      const filePath = rest[rest.length - 1]?.trim();
      if (!filePath) continue;
      const existing = fileMap.get(filePath) || { path: filePath, status: 'M', additions: 0, deletions: 0 };
      existing.additions = addStr === '-' ? 0 : Number(addStr) || 0;
      existing.deletions = delStr === '-' ? 0 : Number(delStr) || 0;
      fileMap.set(filePath, existing);
    }
    for (const rawName of untrackedOut.split(/\r?\n/)) {
      const filePath = rawName.trim();
      if (!filePath || fileMap.has(filePath)) continue;
      fileMap.set(filePath, { path: filePath, status: 'A', additions: 0, deletions: 0, untracked: true });
    }

    const files = [...fileMap.values()];
    const totalAdditions = files.reduce((s, f) => s + f.additions, 0);
    const totalDeletions = files.reduce((s, f) => s + f.deletions, 0);
    const truncated = rawDiff.length > maxBytes;
    const diffText = truncated ? `${rawDiff.slice(0, maxBytes)}\n\n... [Diff dipotong karena melebihi ${Math.round(maxBytes / 1024)} KB]` : rawDiff;

    return {
      ok: true,
      mode: isWorktree ? 'worktree' : 'branch',
      workDir: gitDir,
      baseBranch,
      branch: targetBranch || '-',
      alreadyMergedInGit,
      hasOrigin: pushSt.hasOrigin,
      remoteBranchExists: pushSt.remoteBranchExists,
      branchAheadCount: pushSt.branchAheadCount,
      needsPush: pushSt.needsPush,
      filesChanged: files.length,
      totalAdditions,
      totalDeletions,
      files,
      truncated,
      diffText,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      files: [],
      diffText: '',
    };
  }
}

/** Commit aman seluruh perubahan pada branch tiket aktif (hanya jika HEAD === branchSlug; dilarang di development/production). */
export async function commitTicketBranch(repoPath, branchSlug, commitMessage) {
  if (!repoPath || !branchSlug || !fs.existsSync(repoPath)) {
    return { committed: false, reason: 'missing_repo' };
  }
  try {
    const { stdout: curOut } = await gitCmd(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const currentBranch = curOut.trim();
    if (currentBranch === 'development' || currentBranch === 'production' || currentBranch === 'main' || currentBranch === 'master') {
      return { committed: false, reason: `Dilindungi: dilarang auto-commit langsung ke branch "${currentBranch}".` };
    }
    if (currentBranch !== branchSlug) {
      return { committed: false, reason: `Branch aktif "${currentBranch}" tidak cocok dengan target "${branchSlug}".` };
    }

    const { stdout: statusOut } = await gitCmd(repoPath, ['status', '--porcelain']);
    if (!statusOut.trim()) {
      const { stdout: shaOut } = await gitCmd(repoPath, ['rev-parse', '--short', 'HEAD']).catch(() => ({ stdout: '' }));
      return { committed: false, reason: 'no_changes', commitHash: shaOut.trim() || null };
    }

    await gitCmd(repoPath, ['add', '-A']);
    const msg = String(commitMessage || `chore: update ${branchSlug}`).trim();
    await gitCmd(repoPath, ['commit', '-m', msg]);
    const { stdout: shaOut } = await gitCmd(repoPath, ['rev-parse', '--short', 'HEAD']);
    return { committed: true, commitHash: shaOut.trim(), branch: currentBranch };
  } catch (err) {
    return { committed: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Validasi QA otomatis pada file berubah di repo target (`php -l`, `node --check`, dan pemeriksaan standar cepat).
 */
export async function runRepoQaVerification(repoPath, branchSlug = '') {
  if (!repoPath || !fs.existsSync(repoPath)) {
    return { ok: false, checks: [], warnings: ['Repo target tidak ditemukan'], changedFiles: [] };
  }

  let changedFiles = [];
  let diffText = '';
  try {
    // Gabungkan file kotor saat ini dan commit terakhir pada branch fitur
    const { stdout: porcelain } = await gitCmd(repoPath, ['status', '--porcelain']);
    const dirty = porcelain
      .split(/\r?\n/)
      .map((l) => l.slice(3).trim())
      .filter(Boolean);

    let committedDiffFiles = [];
    try {
      const baseRef = await gitCmd(repoPath, ['show-ref', '--verify', '--quiet', 'refs/heads/development'])
        .then(() => 'development')
        .catch(() => 'HEAD~1');
      const { stdout: names } = await gitCmd(repoPath, ['diff', '--name-only', `${baseRef}...HEAD`]);
      committedDiffFiles = names.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const { stdout: dOut } = await gitCmd(repoPath, ['diff', '-U0', `${baseRef}...HEAD`]).catch(() => ({ stdout: '' }));
      diffText = dOut || '';
    } catch {
      /* fallback ke dirty files */
    }

    changedFiles = [...new Set([...dirty, ...committedDiffFiles])];
    if (!diffText && dirty.length > 0) {
      const { stdout: wdOut } = await gitCmd(repoPath, ['diff', '-U0']).catch(() => ({ stdout: '' }));
      diffText = wdOut || '';
    }
  } catch {
    changedFiles = [];
  }

  const phpBin = resolvePhpBin();
  const checks = [];
  const warnings = [];
  let hasError = false;

  const phpFiles = changedFiles.filter((f) => /\.php$/i.test(f) && fs.existsSync(path.join(repoPath, f)));
  const jsFiles = changedFiles.filter((f) => /\.js$/i.test(f) && fs.existsSync(path.join(repoPath, f)));

  for (const rel of phpFiles) {
    try {
      await execFileAsync(phpBin, ['-l', path.join(repoPath, rel)], { timeout: 8000, windowsHide: true });
      checks.push(`php -l ${rel}: OK`);
    } catch (err) {
      hasError = true;
      const msg = err?.stderr || err?.stdout || err?.message || 'Syntax error PHP';
      checks.push(`php -l ${rel}: GAGAL (${String(msg).trim().slice(0, 120)})`);
    }
  }
  if (phpFiles.length === 0) checks.push('php -l: tidak ada file PHP berubah');

  for (const rel of jsFiles) {
    try {
      await execFileAsync(process.execPath, ['--check', path.join(repoPath, rel)], { timeout: 8000, windowsHide: true });
      checks.push(`node --check ${rel}: OK`);
    } catch (err) {
      hasError = true;
      const msg = err?.stderr || err?.message || 'Syntax error JS';
      checks.push(`node --check ${rel}: GAGAL (${String(msg).trim().slice(0, 120)})`);
    }
  }
  if (jsFiles.length === 0) checks.push('node --check: tidak ada file JS berubah');

  // Guard cepat query tulis DB pada baris tambahan (+...)
  const addedLines = diffText
    .split(/\r?\n/)
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1))
    .join('\n');

  if (/\b(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE)\b/i.test(addedLines) && /\$(?:this->db|db)->(?:execute|query)\s*\(/i.test(addedLines)) {
    warnings.push('Terdeteksi query tulis DB di diff — pastikan sudah disetujui PM karena Developer wajib Read-Only DB.');
  } else {
    checks.push('DB Write Guard: bersih');
  }

  checks.push(`Branch ${branchSlug || 'aktif'}: ${changedFiles.length} file terverifikasi`);
  return {
    ok: !hasError,
    checks,
    warnings,
    changedFiles,
    qaSummary: checks.join('; '),
  };
}

/**
 * Periksa petunjuk perubahan DB & module baru di diff/worktree tiket (file .sql, *Model.php baru, & Controller.php baru).
 */
export async function inspectTicketDbDiffHints(repoPath, ticketId = null) {
  const workDir = ticketId ? resolveTicketWorkDir(repoPath, ticketId) : repoPath;
  if (!workDir || !fs.existsSync(workDir)) {
    return { addedModels: [], addedControllers: [], sqlFiles: [], sqlFilesText: null };
  }
  const addedModels = [];
  const addedControllers = [];
  const sqlFiles = [];
  const sqlChunks = [];
  try {
    const candidateFiles = new Map();
    const { stdout: porcelain } = await gitCmd(workDir, ['status', '--porcelain']).catch(() => ({ stdout: '' }));
    for (const line of porcelain.split(/\r?\n/)) {
      if (!line || line.length < 4) continue;
      const code = line.slice(0, 2);
      const rel = line.slice(3).trim().replace(/^"(.*)"$/, '$1');
      if (!rel || code.includes('D')) continue;
      candidateFiles.set(rel, code.includes('?') || code.includes('A') ? 'A' : 'M');
    }
    const baseRef = await gitCmd(workDir, ['show-ref', '--verify', '--quiet', 'refs/heads/development'])
      .then(() => 'development')
      .catch(() => 'HEAD~1');
    const { stdout: nameStatus } = await gitCmd(workDir, ['diff', '--name-status', `${baseRef}...HEAD`]).catch(() => ({ stdout: '' }));
    for (const line of nameStatus.split(/\r?\n/)) {
      const m = line.trim().match(/^([AMDTR])\d*\s+(.+)$/);
      if (!m || m[1] === 'D') continue;
      const rel = m[2].trim();
      if (!candidateFiles.has(rel)) candidateFiles.set(rel, m[1]);
    }

    for (const [rel, st] of candidateFiles.entries()) {
      const abs = path.join(workDir, rel);
      if (!fs.existsSync(abs)) continue;
      if (/\.sql$/i.test(rel)) {
        sqlFiles.push(rel);
        try {
          const content = fs.readFileSync(abs, 'utf8').trim();
          if (content && sqlChunks.join('\n').length < 32768) {
            sqlChunks.push(`-- ${rel}\n${content}`);
          }
        } catch {
          /* abaikan gagal baca .sql */
        }
      } else if (st === 'A' && /Model\.php$/i.test(rel)) {
        try {
          const content = fs.readFileSync(abs, 'utf8');
          if (/setSource\s*\(/i.test(content)) {
            addedModels.push(rel);
          }
        } catch {
          /* abaikan */
        }
      } else if (st === 'A' && /Controller\.php$/i.test(rel)) {
        try {
          const content = fs.readFileSync(abs, 'utf8');
          if (/@routeGroup\s*\(/i.test(content) && /\bindexAction\s*\(/i.test(content)) {
            addedControllers.push(rel);
          }
        } catch {
          /* abaikan */
        }
      }
    }
  } catch {
    /* abaikan jika bukan repo git */
  }
  return {
    addedModels,
    addedControllers,
    sqlFiles,
    sqlFilesText: sqlChunks.length > 0 ? sqlChunks.join('\n\n') : null,
  };
}
