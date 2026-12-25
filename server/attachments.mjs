import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import * as XLSX from 'xlsx';
import { resolveAmoraRestAuth } from './amora.mjs';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;
const MAX_TEXT_PER_FILE = 4500;
const MAX_TOTAL_TEXT = 12000;

const TEXT_EXTS = new Set([
  '.txt', '.md', '.csv', '.tsv', '.json', '.sql', '.xml', '.html', '.htm',
  '.php', '.volt', '.js', '.ts', '.jsx', '.tsx', '.css', '.yml', '.yaml', '.log',
]);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg']);
const EXCEL_EXTS = new Set(['.xlsx', '.xls', '.xlsm', '.xlsb', '.ods']);

export function sanitizeFileName(rawName, fallback = 'lampiran') {
  const base = path.basename(String(rawName || fallback)).replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').trim();
  return base.slice(0, 140) || fallback;
}

export function resolveAttachmentsDir(rootDir) {
  return path.join(rootDir, 'server', 'attachments');
}

/** Simpan file lampiran unggahan ke folder `server/attachments/<subDir>/`. */
export function saveUploadedAttachments(rootDir, files = [], subDir = 'uploads') {
  const safeSubDir = sanitizeFileName(subDir, 'uploads');
  const uploadDir = path.join(resolveAttachmentsDir(rootDir), safeSubDir);
  fs.mkdirSync(uploadDir, { recursive: true });
  const saved = [];
  for (const item of Array.isArray(files) ? files.slice(0, 8) : []) {
    const rawB64 = String(item?.dataBase64 || '').replace(/^data:[^;]+;base64,/i, '').trim();
    if (!rawB64) continue;
    const buf = Buffer.from(rawB64, 'base64');
    if (buf.length === 0) continue;
    if (buf.length > MAX_UPLOAD_BYTES) {
      throw new Error(`Ukuran file "${item?.name || 'lampiran'}" melebihi batas 15 MB.`);
    }
    const cleanName = sanitizeFileName(item?.name, 'lampiran.bin');
    const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const storedName = `${id}-${cleanName}`;
    const absPath = path.join(uploadDir, storedName);
    fs.writeFileSync(absPath, buf);
    saved.push({
      id,
      name: cleanName,
      localPath: path.relative(rootDir, absPath).replace(/\\/g, '/'),
      mimeType: String(item?.mimeType || '').trim() || undefined,
      size: buf.length,
      source: safeSubDir === 'chat' ? 'chat_upload' : 'manual_upload',
    });
  }
  return saved;
}

/** Simpan & ekstrak isi file yang diunggah ke Chat Bot Agen AI agar dapat dibaca dan dipahami model. */
export async function prepareChatAttachmentsContext(files = [], rootDir = process.cwd()) {
  if (!Array.isArray(files) || files.length === 0) {
    return { items: [] };
  }
  const savedList = saveUploadedAttachments(rootDir, files.slice(0, 6), 'chat');
  const items = [];
  let remainingBudget = MAX_TOTAL_TEXT;

  for (const saved of savedList) {
    const absPath = resolveSafeLocalPath(rootDir, saved.localPath);
    if (!absPath) continue;
    try {
      const buf = fs.readFileSync(absPath);
      const extracted = await extractAttachmentText(buf, saved.name, saved.mimeType || '');
      const clipped =
        remainingBudget > 200
          ? truncateClean(extracted.text, Math.min(MAX_TEXT_PER_FILE, remainingBudget))
          : '';
      remainingBudget = Math.max(0, remainingBudget - clipped.length);
      items.push({
        id: saved.id,
        name: saved.name,
        mimeType: saved.mimeType,
        size: saved.size,
        kind: extracted.kind,
        absPath,
        localPath: saved.localPath,
        status: 'ok',
        extractedText: clipped,
      });
    } catch (err) {
      items.push({
        id: saved.id,
        name: saved.name,
        mimeType: saved.mimeType,
        size: saved.size,
        absPath,
        localPath: saved.localPath,
        status: 'read_error',
        extractedText: `(Gagal mengekstrak isi file: ${err instanceof Error ? err.message : String(err)}. Baca path file lokal bila tersedia.)`,
      });
    }
  }
  return { items };
}

function clearDirContents(dirPath) {
  const resolvedRoot = path.resolve(dirPath);
  if (!fs.existsSync(resolvedRoot)) return 0;
  let deletedCount = 0;
  for (const entry of fs.readdirSync(resolvedRoot, { withFileTypes: true })) {
    const target = path.resolve(resolvedRoot, entry.name);
    if (!target.startsWith(`${resolvedRoot}${path.sep}`)) continue;
    try {
      fs.rmSync(target, { recursive: entry.isDirectory(), force: true });
      deletedCount++;
    } catch {
      /* abaikan file terkunci */
    }
  }
  return deletedCount;
}

/** Hapus seluruh file sementara unggahan Chat Bot di `server/attachments/chat/` agar tidak menumpuk. */
export function clearChatAttachments(rootDir = process.cwd()) {
  const chatDir = path.resolve(resolveAttachmentsDir(rootDir), 'chat');
  return { deletedCount: clearDirContents(chatDir) };
}

/** Hapus cache unduhan Amora & file upload lokal milik satu tiket yang dihapus agar tidak menumpuk di server. */
export function cleanupTicketAttachments(rootDir = process.cwd(), ticket = null, remainingTickets = []) {
  if (!ticket || typeof ticket !== 'object') return { deletedCount: 0 };
  let deletedCount = 0;
  const attBase = resolveAttachmentsDir(rootDir);
  const uploadsRoot = path.resolve(attBase, 'uploads');
  const cacheTicketDir = path.resolve(attBase, 'cache', sanitizeFileName(ticket.id, 'task'));

  if (cacheTicketDir.startsWith(`${path.resolve(attBase, 'cache')}${path.sep}`) && fs.existsSync(cacheTicketDir)) {
    try {
      fs.rmSync(cacheTicketDir, { recursive: true, force: true });
      deletedCount++;
    } catch {
      /* abaikan */
    }
  }

  const collectRefs = (tk) => {
    const out = [];
    for (const a of tk?.attachments || []) {
      if (a && typeof a === 'object' && a.localPath) out.push(String(a.localPath));
    }
    for (const c of tk?.amoraComments || []) {
      for (const a of c?.attachments || []) {
        if (a && typeof a === 'object' && a.localPath) out.push(String(a.localPath));
      }
    }
    return out;
  };

  const stillReferenced = new Set();
  for (const rem of Array.isArray(remainingTickets) ? remainingTickets : []) {
    if (!rem || rem.id === ticket.id) continue;
    for (const rel of collectRefs(rem)) {
      stillReferenced.add(path.resolve(rootDir, rel));
    }
  }

  for (const rel of collectRefs(ticket)) {
    const abs = path.resolve(rootDir, rel);
    if (!abs.startsWith(`${uploadsRoot}${path.sep}`)) continue;
    if (stillReferenced.has(abs) || !fs.existsSync(abs)) continue;
    try {
      fs.rmSync(abs, { force: true });
      deletedCount++;
    } catch {
      /* abaikan */
    }
  }

  return { deletedCount };
}

/** Hapus seluruh file lampiran upload manual & cache Amora (untuk aksi full Reset). */
export function clearAllTaskAttachments(rootDir = process.cwd()) {
  const attBase = resolveAttachmentsDir(rootDir);
  const deletedUploads = clearDirContents(path.join(attBase, 'uploads'));
  const deletedCache = clearDirContents(path.join(attBase, 'cache'));
  return { deletedCount: deletedUploads + deletedCache };
}

function truncateClean(text, limit = MAX_TEXT_PER_FILE) {
  const clean = String(text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return '';
  if (clean.length <= limit) return clean;
  return `${clean.slice(0, limit)}\n...(terpotong, baca file lokal untuk isi lengkap)`;
}

/** Ekstrak teks/struktur isi dari PDF, Word (.docx), Excel (.xlsx/.xls), teks/CSV, atau gambar. */
export async function extractAttachmentText(buffer, fileName = '', mimeType = '') {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  const mime = String(mimeType || '').toLowerCase();

  if (ext === '.pdf' || mime.includes('pdf')) {
    const out = await extractText(new Uint8Array(buffer), { mergePages: true });
    const text = truncateClean(Array.isArray(out?.text) ? out.text.join('\n') : out?.text || '');
    return {
      kind: 'pdf',
      pages: out?.totalPages,
      text: text || '(PDF tidak memiliki layer teks — kemungkinan hasil scan; baca file lokal secara visual jika perlu.)',
    };
  }

  if (ext === '.docx' || mime.includes('wordprocessingml')) {
    const res = await mammoth.extractRawText({ buffer });
    return {
      kind: 'word',
      text: truncateClean(res?.value || '') || '(Dokumen Word kosong.)',
    };
  }

  if (EXCEL_EXTS.has(ext) || mime.includes('spreadsheetml') || mime.includes('ms-excel')) {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const parts = [];
    for (const sheetName of (wb.SheetNames || []).slice(0, 6)) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
      const rows = csv.split(/\r?\n/).filter((l) => l.replace(/,/g, '').trim().length > 0);
      if (rows.length > 0) {
        parts.push(`[Sheet: ${sheetName} (${rows.length} baris)]\n${rows.slice(0, 80).join('\n')}`);
      }
    }
    return {
      kind: 'excel',
      sheets: wb.SheetNames || [],
      text: truncateClean(parts.join('\n\n')) || '(Workbook Excel kosong.)',
    };
  }

  if (TEXT_EXTS.has(ext) || mime.startsWith('text/') || mime.includes('json') || mime.includes('xml')) {
    return {
      kind: 'text',
      text: truncateClean(buffer.toString('utf8')) || '(File teks kosong.)',
    };
  }

  if (IMAGE_EXTS.has(ext) || mime.startsWith('image/')) {
    return {
      kind: 'image',
      text: `(File gambar ${ext || mime}; baca langsung path file lokal untuk melihat layout/visual contoh laporan.)`,
    };
  }

  if (ext === '.doc') {
    return {
      kind: 'word_legacy',
      text: '(Format Word lama .doc biner; ekstrak otomatis hanya mendukung .docx, coba baca path lokal jika diperlukan.)',
    };
  }

  return {
    kind: 'binary',
    text: `(File biner ${ext || mime || 'tidak dikenal'}, ${Math.max(1, Math.round(buffer.length / 1024))} KB.)`,
  };
}

function resolveSafeLocalPath(rootDir, rawLocalPath) {
  if (!rawLocalPath) return null;
  const candidate = path.isAbsolute(rawLocalPath) ? rawLocalPath : path.resolve(rootDir, rawLocalPath);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  return null;
}

/** Unduh (jika URL Amora) + ekstrak isi lampiran task untuk disisipkan ke prompt agen AI. */
export async function prepareTaskAttachmentsContext(attachments, rootDir, ticketId = 'task', opts = {}) {
  if (!Array.isArray(attachments) || attachments.length === 0) {
    return { items: [], promptLines: [] };
  }

  const fetchFn = opts.fetchFn ?? fetch;
  const safeTicket = sanitizeFileName(ticketId, 'task');
  const cacheDir = path.join(resolveAttachmentsDir(rootDir), 'cache', safeTicket);
  const items = [];
  let remainingBudget = MAX_TOTAL_TEXT;

  for (let i = 0; i < attachments.length; i++) {
    const raw = attachments[i];
    const att =
      typeof raw === 'string'
        ? /^https?:\/\//i.test(raw.trim())
          ? { name: path.basename(raw.trim().split('?')[0]) || `lampiran-${i + 1}`, url: raw.trim(), source: 'amora' }
          : { name: path.basename(raw.trim()) || raw.trim(), localPath: raw.trim(), source: 'manual' }
        : {
            id: raw?.id,
            name: String(raw?.name || `lampiran-${i + 1}`).trim(),
            url: raw?.url ? String(raw.url).trim() : undefined,
            localPath: raw?.localPath ? String(raw.localPath).trim() : undefined,
            mimeType: raw?.mimeType ? String(raw.mimeType).trim() : undefined,
            size: typeof raw?.size === 'number' ? raw.size : undefined,
            source: raw?.source,
          };

    let absFile = resolveSafeLocalPath(rootDir, att.localPath);
    let downloadError = null;
    let detectedMime = att.mimeType || '';

    if (!absFile && (att.url || (att.id && /^\d+$/.test(String(att.id).trim())))) {
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        const cleanName = sanitizeFileName(att.name, `lampiran-${i + 1}`);
        const cachedPath = path.join(cacheDir, `${att.id ? `${sanitizeFileName(att.id)}-` : ''}${cleanName}`);
        if (fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 0) {
          absFile = cachedPath;
        } else {
          const restAuth = resolveAmoraRestAuth(process.env, { db: opts.db, rootDir, appKey: opts.appKey, floor: opts.floor });
          const token = String(opts.amoraApiToken || restAuth.token || '').trim();
          const baseApi = String(opts.amoraBaseUrl || restAuth.baseUrl || 'https://task-api.erpsystempdam.com')
            .trim()
            .replace(/\/+$/, '');
          const officialAttUrl =
            att.id && /^\d+$/.test(String(att.id).trim()) ? `${baseApi}/tasks/attachments/${String(att.id).trim()}/download` : '';
          const primaryUrl =
            officialAttUrl && (!att.url || /\/resources\/uploads\//i.test(att.url)) ? officialAttUrl : att.url || officialAttUrl;

          const buildReqHeaders = (targetUrl) => {
            const headers = {};
            if (token && (!baseApi || targetUrl.startsWith(baseApi) || /task-api\.erpsystempdam\.com/i.test(targetUrl))) {
              headers.Authorization = `Bearer ${token}`;
              headers.Origin = restAuth.origin || 'https://task.erpsystempdam.com';
              headers.Referer = restAuth.referer || 'https://task.erpsystempdam.com/kanban';
            }
            return headers;
          };

          const tryFetchBuffer = async (targetUrl) => {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 15_000);
            try {
              const res = await fetchFn(targetUrl, { headers: buildReqHeaders(targetUrl), signal: controller.signal });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              detectedMime = res.headers.get('content-type') || detectedMime;
              const buf = Buffer.from(await res.arrayBuffer());
              if (buf.length > MAX_DOWNLOAD_BYTES) {
                throw new Error(`Ukuran unduhan melebihi 20 MB (${Math.round(buf.length / (1024 * 1024))} MB)`);
              }
              return buf;
            } finally {
              clearTimeout(timer);
            }
          };

          let buf;
          try {
            buf = await tryFetchBuffer(primaryUrl);
          } catch (firstErr) {
            if (officialAttUrl && primaryUrl !== officialAttUrl) {
              buf = await tryFetchBuffer(officialAttUrl);
            } else {
              throw firstErr;
            }
          }
          fs.writeFileSync(cachedPath, buf);
          absFile = cachedPath;
        }
      } catch (err) {
        downloadError = err instanceof Error ? err.message : String(err);
      }
    }

    if (absFile) {
      try {
        const buf = fs.readFileSync(absFile);
        const extracted = await extractAttachmentText(buf, att.name || absFile, detectedMime);
        const clipped = remainingBudget > 200 ? truncateClean(extracted.text, Math.min(MAX_TEXT_PER_FILE, remainingBudget)) : '';
        remainingBudget = Math.max(0, remainingBudget - clipped.length);
        items.push({
          ...att,
          absPath: absFile,
          status: 'ok',
          kind: extracted.kind,
          extractedText: clipped,
        });
      } catch (err) {
        items.push({
          ...att,
          absPath: absFile,
          status: 'read_error',
          extractedText: `(Gagal mengekstrak teks: ${err instanceof Error ? err.message : String(err)}. Silakan baca path file langsung jika memungkinkan.)`,
        });
      }
    } else {
      items.push({
        ...att,
        status: downloadError ? 'download_error' : 'name_only',
        extractedText: downloadError
          ? `(Gagal mengunduh lampiran dari ${att.url}: ${downloadError})`
          : `(Hanya nama file "${att.name}" tanpa konten file terunggah.)`,
      });
    }
  }

  const promptLines = [
    `LAMPIRAN FILE TASK (REFERENSI / CONTOH FORMAT LAPORAN / DOKUMEN PENDUKUNG):`,
    ...items.flatMap((it, idx) => {
      const head = `${idx + 1}. File: "${it.name}"${it.kind ? ` [${it.kind.toUpperCase()}]` : ''}${it.absPath ? ` | Path lokal: "${it.absPath}"` : it.url ? ` | URL: ${it.url}` : ''}`;
      return [
        head,
        ...(it.extractedText ? ['```', it.extractedText, '```'] : []),
      ];
    }),
  ];

  return { items, promptLines };
}
