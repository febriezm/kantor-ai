import fs from 'node:fs';
import path from 'node:path';

export const SKILL_NAME_RE = /^[A-Za-z0-9_-]{1,80}$/;
export const MAX_SKILL_CONTENT_BYTES = 100_000;

/** Normalkan input menjadi slug valid (huruf/angka/`-`/`_`), mengembalikan string kosong bila tidak valid. */
export function normalizeSkillId(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '');
  return SKILL_NAME_RE.test(clean) ? clean : '';
}

function firstHeading(raw) {
  const line = String(raw || '')
    .split(/\r?\n/)
    .find((l) => /^#\s+/.test(l.trim()));
  return line ? line.trim().replace(/^#+\s*/, '').trim() : '';
}

function normalizeStringList(val, fallback = ['all']) {
  if (!Array.isArray(val) || val.length === 0) return [...fallback];
  const out = val.map((x) => String(x || '').trim()).filter(Boolean);
  return out.length > 0 ? [...new Set(out)] : [...fallback];
}

function safeExcerpt(markdown, maxChars = 240) {
  const compact = String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (compact.length <= maxChars) return compact;
  return `${compact.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Pengelola Custom Skill lokal (`skills/<slug>/skills.md` + `meta.json`) terinspirasi pola Claw Empire
 * (`custom-skills.ts` & `prompt-skills.ts`).
 */
export function createSkillsStore(rootDir, customSkillsDir) {
  const skillsDir = customSkillsDir || path.join(rootDir, 'skills');

  const resolveSkillDir = (id) => {
    const cleanId = normalizeSkillId(id);
    if (!cleanId) return null;
    const direct = path.join(skillsDir, cleanId);
    if (fs.existsSync(direct)) return { id: cleanId, dirPath: direct };
    if (!fs.existsSync(skillsDir)) return null;
    const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
    const matched = entries.find((e) => e.isDirectory() && e.name.toLowerCase() === cleanId);
    return matched ? { id: matched.name.toLowerCase(), dirPath: path.join(skillsDir, matched.name) } : null;
  };

  const readOne = (dirName) => {
    const dirPath = path.join(skillsDir, dirName);
    const mdPath = path.join(dirPath, 'skills.md');
    const altMdPath = path.join(dirPath, 'SKILL.md');
    const actualMdPath = fs.existsSync(mdPath) ? mdPath : fs.existsSync(altMdPath) ? altMdPath : null;
    if (!actualMdPath) return null;

    const content = fs.readFileSync(actualMdPath, 'utf8');
    let meta = {};
    const metaPath = path.join(dirPath, 'meta.json');
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) || {};
      } catch {
        meta = {};
      }
    }

    const canonicalId = normalizeSkillId(meta.id || dirName) || dirName.toLowerCase();
    const fallbackStat = fs.statSync(actualMdPath);
    const createdAt = meta.createdAt || fallbackStat.birthtime?.toISOString?.() || new Date().toISOString();
    const updatedAt = meta.updatedAt || fallbackStat.mtime?.toISOString?.() || createdAt;
    const priorityNum = Number(meta.priority);

    return {
      id: canonicalId,
      name: String(meta.name || firstHeading(content) || canonicalId).trim(),
      description: String(meta.description || safeExcerpt(content, 120)).trim(),
      content,
      appKeys: normalizeStringList(meta.appKeys, ['all']),
      roles: normalizeStringList(meta.roles, ['all']),
      enabled: meta.enabled !== false,
      priority: Number.isFinite(priorityNum) ? Math.max(0, Math.min(999, Math.round(priorityNum))) : 100,
      fastTrackIncluded: Boolean(meta.fastTrackIncluded),
      file: `skills/${dirName}/${path.basename(actualMdPath)}`,
      createdAt,
      updatedAt,
    };
  };

  const list = () => {
    if (!fs.existsSync(skillsDir)) return [];
    const entries = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.'));
    const out = [];
    for (const d of entries) {
      try {
        const item = readOne(d.name);
        if (item) out.push(item);
      } catch {
        /* abaikan direktori rusak */
      }
    }
    return out.sort((a, b) => b.priority - a.priority || b.updatedAt.localeCompare(a.updatedAt));
  };

  const get = (id) => {
    const resolved = resolveSkillDir(id);
    if (!resolved) return null;
    try {
      return readOne(path.basename(resolved.dirPath));
    } catch {
      return null;
    }
  };

  const writeSkillFiles = (id, payload) => {
    const dirPath = path.join(skillsDir, id);
    fs.mkdirSync(dirPath, { recursive: true });
    fs.writeFileSync(path.join(dirPath, 'skills.md'), payload.content, 'utf8');
    const meta = {
      id,
      name: payload.name,
      description: payload.description,
      appKeys: payload.appKeys,
      roles: payload.roles,
      enabled: payload.enabled,
      priority: payload.priority,
      fastTrackIncluded: payload.fastTrackIncluded,
      createdAt: payload.createdAt,
      updatedAt: payload.updatedAt,
    };
    fs.writeFileSync(path.join(dirPath, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
    return readOne(id);
  };

  const create = (input = {}) => {
    const rawId = String(input.id || input.name || '').trim();
    const id = normalizeSkillId(rawId);
    if (!id) {
      return { ok: false, status: 400, error: 'Nama / ID skill tidak valid (gunakan huruf, angka, "-" atau "_", maks 80 karakter).' };
    }
    if (resolveSkillDir(id)) {
      return { ok: false, status: 409, error: `Skill "${id}" sudah ada. Gunakan Edit untuk memperbarui.` };
    }
    const content = String(input.content || '').trim();
    if (!content) {
      return { ok: false, status: 400, error: 'Isi instruksi skill (Markdown) tidak boleh kosong.' };
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_SKILL_CONTENT_BYTES) {
      return { ok: false, status: 400, error: `Ukuran konten skill melebihi batas (${MAX_SKILL_CONTENT_BYTES / 1000} KB).` };
    }
    const now = new Date().toISOString();
    const prio = Number(input.priority);
    const skill = writeSkillFiles(id, {
      name: String(input.name || firstHeading(content) || id).trim(),
      description: String(input.description || safeExcerpt(content, 120)).trim(),
      content,
      appKeys: normalizeStringList(input.appKeys, ['all']),
      roles: normalizeStringList(input.roles, ['all']),
      enabled: input.enabled !== false,
      priority: Number.isFinite(prio) ? Math.max(0, Math.min(999, Math.round(prio))) : 100,
      fastTrackIncluded: Boolean(input.fastTrackIncluded),
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, status: 201, skill };
  };

  const update = (id, patch = {}) => {
    const resolved = resolveSkillDir(id);
    if (!resolved) {
      return { ok: false, status: 404, error: `Skill "${id}" tidak ditemukan.` };
    }
    const existing = readOne(path.basename(resolved.dirPath));
    if (!existing) {
      return { ok: false, status: 404, error: `Skill "${id}" tidak ditemukan.` };
    }
    const content = patch.content !== undefined ? String(patch.content || '').trim() : existing.content;
    if (!content) {
      return { ok: false, status: 400, error: 'Isi instruksi skill (Markdown) tidak boleh kosong.' };
    }
    if (Buffer.byteLength(content, 'utf8') > MAX_SKILL_CONTENT_BYTES) {
      return { ok: false, status: 400, error: `Ukuran konten skill melebihi batas (${MAX_SKILL_CONTENT_BYTES / 1000} KB).` };
    }
    const prio = patch.priority !== undefined ? Number(patch.priority) : existing.priority;
    const skill = writeSkillFiles(existing.id, {
      name: patch.name !== undefined ? String(patch.name || '').trim() || existing.name : existing.name,
      description: patch.description !== undefined ? String(patch.description || '').trim() : existing.description,
      content,
      appKeys: patch.appKeys !== undefined ? normalizeStringList(patch.appKeys, ['all']) : existing.appKeys,
      roles: patch.roles !== undefined ? normalizeStringList(patch.roles, ['all']) : existing.roles,
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled,
      priority: Number.isFinite(prio) ? Math.max(0, Math.min(999, Math.round(prio))) : existing.priority,
      fastTrackIncluded: patch.fastTrackIncluded !== undefined ? Boolean(patch.fastTrackIncluded) : existing.fastTrackIncluded,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true, status: 200, skill };
  };

  const toggle = (id, enabled) => {
    const existing = get(id);
    if (!existing) {
      return { ok: false, status: 404, error: `Skill "${id}" tidak ditemukan.` };
    }
    const nextEnabled = enabled === undefined ? !existing.enabled : Boolean(enabled);
    return update(existing.id, { enabled: nextEnabled });
  };

  const remove = (id) => {
    const resolved = resolveSkillDir(id);
    if (!resolved) {
      return { ok: false, status: 404, error: `Skill "${id}" tidak ditemukan.` };
    }
    fs.rmSync(resolved.dirPath, { recursive: true, force: true });
    return { ok: true, status: 200, deletedId: resolved.id };
  };

  const getSummary = () => {
    const all = list();
    const active = all.filter((s) => s.enabled);
    return {
      total: all.length,
      activeCount: active.length,
      fastCount: active.filter((s) => s.fastTrackIncluded).length,
    };
  };

  /**
   * Susun blok instruksi skill aktif & terprioritas untuk diinjeksikan ke prompt eksekusi agen (`agy`).
   * Mode cepat (`fast`) membatasi hanya skill bertanda `fastTrackIncluded` agar eksekusi tetap ringan.
   */
  const buildSkillsPromptBlock = (appKey = 'inventori', { profile = 'full' } = {}) => {
    const allActive = list().filter(
      (s) => s.enabled && (s.appKeys.includes('all') || s.appKeys.includes(appKey)),
    );
    const selected = profile === 'fast' ? allActive.filter((s) => s.fastTrackIncluded) : allActive;
    if (selected.length === 0) return [];

    const maxBudget = profile === 'fast' ? 1200 : 3200;
    const perSkillMax = profile === 'fast' ? 280 : 520;
    const lines = [
      ``,
      `CUSTOM SKILLS AKTIF (Prioritas Skills Manager):`,
      `[Skills Rule] Prioritaskan kepatuhan pada Custom Skills aktif berikut sebelum aturan umum:`,
    ];
    let usedChars = lines.join('\n').length;

    for (const sk of selected) {
      const roleInfo = sk.roles.includes('all') ? 'Semua Role' : sk.roles.join(', ');
      const header = `- [${sk.name}] (id=${sk.id}, prio=${sk.priority}, role=${roleInfo}, file="${path.join(skillsDir, sk.id, 'skills.md')}"):`;
      const body = safeExcerpt(sk.content, perSkillMax);
      const block = `${header}\n  ${body}`;
      if (usedChars + block.length + 1 > maxBudget) {
        lines.push(`- (+${selected.length - (lines.length - 3)} skill lainnya ada di folder "${skillsDir}")`);
        break;
      }
      lines.push(block);
      usedChars += block.length + 1;
    }

    return lines;
  };

  return { skillsDir, list, get, create, update, toggle, remove, getSummary, buildSkillsPromptBlock };
}
