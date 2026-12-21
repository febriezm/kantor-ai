import fs from 'node:fs';
import path from 'node:path';

/** Mengurai frontmatter YAML sederhana (`name` & `description`) dari berkas markdown rule/skill. */
function parseFrontmatter(raw) {
  const text = String(raw || '');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { name: null, description: null };
  const lines = match[1].split(/\r?\n/);
  let name = null;
  let description = null;
  let inFoldedDesc = false;
  const descParts = [];

  for (const line of lines) {
    if (inFoldedDesc) {
      if (/^\s+/.test(line)) {
        descParts.push(line.trim());
        continue;
      }
      inFoldedDesc = false;
      description = descParts.join(' ').trim();
    }
    const nameMatch = line.match(/^name:\s*(.+)$/i);
    if (nameMatch) {
      name = nameMatch[1].trim().replace(/^['"]|['"]$/g, '');
      continue;
    }
    const descMatch = line.match(/^description:\s*(.*)$/i);
    if (descMatch) {
      const val = descMatch[1].trim();
      if (val === '>-' || val === '|' || val === '>') {
        inFoldedDesc = true;
      } else {
        description = val.replace(/^['"]|['"]$/g, '');
      }
    }
  }
  if (inFoldedDesc && descParts.length > 0) {
    description = descParts.join(' ').trim();
  }
  return { name, description };
}

function firstHeading(raw) {
  const line = String(raw || '')
    .split(/\r?\n/)
    .find((l) => l.startsWith('# '));
  return line ? line.replace(/^#\s+/, '').trim() : null;
}

/** Membaca ringkasan aturan, skill, peran, dan standar rekayasa dari folder `antigravity-team/`. */
export function readTeamStandardsSummary(rootDir) {
  const teamDir = path.join(rootDir, 'antigravity-team');
  if (!fs.existsSync(teamDir)) {
    return {
      available: false,
      rootPath: teamDir,
      rootRel: 'antigravity-team',
      rules: [],
      skills: [],
      roles: [],
      standards: [],
      digestText: '',
    };
  }

  const rulesDir = path.join(teamDir, 'rules');
  const rules = fs.existsSync(rulesDir)
    ? fs
        .readdirSync(rulesDir)
        .filter((f) => f.endsWith('.md'))
        .sort((a, b) => (a === 'AGENTS.md' ? -1 : b === 'AGENTS.md' ? 1 : a.localeCompare(b)))
        .map((file) => {
          const fullPath = path.join(rulesDir, file);
          const raw = fs.readFileSync(fullPath, 'utf8');
          const fm = parseFrontmatter(raw);
          return {
            id: fm.name || file.replace(/\.md$/i, ''),
            name: fm.name || firstHeading(raw) || file.replace(/\.md$/i, ''),
            description:
              fm.description ||
              (file === 'AGENTS.md'
                ? 'Panduan induk multi-agent Aurora (UI DataTables zero horizontal scroll, filter & ekspor minimalis, kebab-case routing, code naming matrix, audit trail LoggableModelTrait, format rupiah/clean_number, aset lokal, utf8mb4_general_ci, & MODULE.md).'
                : firstHeading(raw) || file),
            file: `antigravity-team/rules/${file}`,
            fullPath,
          };
        })
    : [];

  const skillsDir = path.join(teamDir, 'skills');
  const skills = fs.existsSync(skillsDir)
    ? fs
        .readdirSync(skillsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
        .flatMap((dirName) => {
          const skillPath = path.join(skillsDir, dirName, 'SKILL.md');
          if (!fs.existsSync(skillPath)) return [];
          const raw = fs.readFileSync(skillPath, 'utf8');
          const fm = parseFrontmatter(raw);
          return [
            {
              id: fm.name || dirName,
              name: fm.name || dirName,
              description: fm.description || firstHeading(raw) || dirName,
              file: `antigravity-team/skills/${dirName}/SKILL.md`,
              fullPath: skillPath,
            },
          ];
        })
    : [];

  const rolesDir = path.join(teamDir, '.agents', 'team', 'roles');
  const roles = fs.existsSync(rolesDir)
    ? fs
        .readdirSync(rolesDir)
        .filter((f) => f.endsWith('.md') && f !== 'README.md')
        .sort()
        .map((file) => ({
          id: file.replace(/\.md$/i, ''),
          file: `antigravity-team/.agents/team/roles/${file}`,
          fullPath: path.join(rolesDir, file),
        }))
    : [];

  const standardsDir = path.join(teamDir, '.agents', 'team', 'standards');
  const standards = fs.existsSync(standardsDir)
    ? fs
        .readdirSync(standardsDir)
        .filter((f) => f.endsWith('.md') && f !== 'README.md')
        .sort()
        .map((file) => ({
          id: file.replace(/\.md$/i, ''),
          file: `antigravity-team/.agents/team/standards/${file}`,
          fullPath: path.join(standardsDir, file),
        }))
    : [];

  const digestLines = [
    `Direktori Standar Tim: ${teamDir}`,
    ``,
    `Rules Aktif (${rules.length}):`,
    ...rules.map((r) => `- ${r.id} (${r.file}): ${r.description}`),
    ``,
    `Skills Aktif (${skills.length}):`,
    ...skills.map((s) => `- ${s.id} (${s.file}): ${s.description}`),
  ];

  return {
    available: true,
    rootPath: teamDir,
    rootRel: 'antigravity-team',
    rules,
    skills,
    roles,
    standards,
    digestText: digestLines.join('\n'),
  };
}

/**
 * Menyusun blok instruksi ringkas standar `antigravity-team` untuk disisipkan langsung ke prompt eksekusi agen (`agy`).
 */
export function buildTeamExecutionPromptSection(rootDir, opts = {}) {
  const summary = readTeamStandardsSummary(rootDir);
  if (!summary.available) return [];
  const profile = opts.profile === 'fast' ? 'fast' : 'full';
  const ruleIds = summary.rules.map((r) => r.id).join(', ');
  const skillIds = summary.skills.map((s) => s.id).join(', ');

  if (profile === 'fast') {
    return [
      ``,
      `STANDAR RINGKAS TIM AURORA (dari "${summary.rootRel}" — Rules: ${ruleIds}):`,
      `- Eksekusi otomatis sudah disetujui PM via tombol Eksekusi; JANGAN berhenti minta izin edit kode (kembalikan ke pm_clarify hanya bila instruksi task ambigu).`,
      `- Dilarang mutasi DB langsung (database-write-guard); ubah label/teks UI memakai Bahasa Indonesia baku ramah awam (ui-non-technical-labels, tanpa null/kode teknis).`,
      `- Patuhi kebab-case untuk URL/ID/CSS, camelCase di PHP/JS, snake_case di SQL, aset lokal (zero CDN).`,
      `- HEMAT WAKTU & TOKEN: Tidak perlu membaca full AGENTS.md / knowledge/*.md; langsung cari file view/controller/js terkait.`,
    ];
  }

  return [
    ``,
    `STANDAR WAJIB TIM AURORA ("${summary.rootPath}"):`,
    `- Rules aktif (${summary.rules.length}): ${ruleIds}.`,
    `- Skills teknis (${summary.skills.length}): ${skillIds}.`,
    `- Mode Eksekusi Otomatis: klik tombol Eksekusi adalah persetujuan PM — lanjut eksekusi di Git branch baru tanpa minta konfirmasi ulang (kecuali deskripsi task ambigu -> pm_clarify).`,
    `- Database Guard & Phalcon 5: hanya query Read-Only via MCP (dilarang INSERT/UPDATE/DELETE/DDL/CALL SP pengubah tabel; cantumkan skrip SQL lengkap di "DB:" bila perlu perubahan). Gunakan SET NAMES utf8mb4 COLLATE utf8mb4_general_ci, FETCH_ASSOC di argumen ke-2 fetchOne()/fetchAll(), assign()+save(), LoggableModelTrait untuk mutasi, & pertahankan kolom legacy.`,
    `- Konvensi Kode & UI: route/URL kebab-case (tanpa "_"), PHP/JS camelCase, SQL snake_case, DOM/CSS kebab-case; label & alert Bahasa Indonesia awam; DataTables zero horizontal scroll + filter + ekspor minimalis tanpa tanda tangan; AJAX wajib preloader & tombol spinner; ekspor PHP 8.4/clean_number(); aset 100% lokal.`,
    `- Efisiensi Konteks: JANGAN baca seluruh file rules/AGENTS.md atau skills dari awal; buka berkas spesifik di "${summary.rootPath}\\skills\\<skill>\\SKILL.md" atau "MODULE.md" modul target HANYA jika menyentuh area tersebut (mis. ekspor PDF/Excel -> php84-phalcon5-export-compat; AJAX/.input-currency -> ajax-preloader-loading-state).`,
  ];
}
