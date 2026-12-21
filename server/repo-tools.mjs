import { execFile } from 'node:child_process';
import fs from 'node:fs';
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

    let branchExists = false;
    try {
      await gitCmd(repoPath, ['show-ref', '--verify', '--quiet', `refs/heads/${branchSlug}`]);
      branchExists = true;
    } catch {
      branchExists = false;
    }

    if (branchExists) {
      await gitCmd(repoPath, ['checkout', branchSlug]);
      return { prepared: true, branch: branchSlug, reused: true };
    }

    let baseBranch = null;
    try {
      await gitCmd(repoPath, ['show-ref', '--verify', '--quiet', 'refs/heads/development']);
      baseBranch = 'development';
    } catch {
      baseBranch = currentBranch;
    }

    await gitCmd(repoPath, ['checkout', '-b', branchSlug, baseBranch]);
    return { prepared: true, branch: branchSlug, base: baseBranch };
  } catch (err) {
    return { prepared: false, reason: err instanceof Error ? err.message : String(err) };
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

  // Guard cepat standar antigravity-team pada baris tambahan (+...)
  const addedLines = diffText
    .split(/\r?\n/)
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .map((l) => l.slice(1))
    .join('\n');

  if (/\b(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE)\b/i.test(addedLines) && /\$(?:this->db|db)->(?:execute|query)\s*\(/i.test(addedLines)) {
    warnings.push('Terdeteksi query tulis DB di diff — pastikan sudah disetujui PM sesuai database-write-guard.');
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
