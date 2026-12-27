import {
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppIcon, IconLabel } from './Icons';
import { formatJakartaTime } from './workflow';

export interface AgentChatAction {
  type:
    | 'open_kanban'
    | 'close_kanban'
    | 'open_create_task'
    | 'open_setting'
    | 'close_setting'
    | 'test_connections'
    | 'open_maintenance'
    | 'close_maintenance'
    | 'switch_floor'
    | 'focus_anomaly'
    | 'open_anomaly_panel'
    | 'close_anomaly_panel'
    | 'trigger_anomaly'
    | 'reset_camera'
    | 'open_mission_board'
    | 'close_mission_board'
    | 'select_ticket'
    | 'open_diff'
    | 'open_comment'
    | 'execute_ticket'
    | 'stop_execution'
    | 'switch_gaya'
    | 'open_gaya_menu'
    | 'close_gaya_menu'
    | 'open_notif'
    | 'close_notif'
    | 'mark_notif_read'
    | 'clear_notif'
    | 'toggle_notif_sound'
    | 'open_agent'
    | 'close_agent'
    | 'open_setup_modal'
    | 'close_setup_modal'
    | 'close_all_panels'
    | 'lock_dashboard'
    | 'enter_ceo_mode'
    | 'exit_ceo_mode'
    | 'set_ceo_view';
  label: string;
  tab?: 'ai' | 'koneksi' | 'skills' | 'knowledge';
  floor?: 1 | 2 | 'all';
  appKey?: string;
  ticketId?: string;
  gayaId?: string;
  missionFilter?: 'all' | 'masuk' | 'progress' | 'selesai';
  agentKey?: string;
  enabled?: boolean;
  ceoView?: 'first' | 'third';
}

export interface ChatAttachmentMeta {
  id?: string;
  name: string;
  mimeType?: string;
  size?: number;
  kind?: string;
  absPath?: string;
  localPath?: string;
  previewUrl?: string;
  extractedText?: string;
}

export interface PendingChatFile {
  name: string;
  dataBase64: string;
  mimeType?: string;
  size?: number;
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  attachments?: ChatAttachmentMeta[];
  actions?: AgentChatAction[];
  mode?: 'ai' | 'action' | 'assistant';
}

interface Props {
  activeFloor?: 1 | 2 | 'all';
  authenticated?: boolean;
  localContext?: {
    todoCount: number;
    inProgressCount?: number;
    reviewQaCount?: number;
    doneCount?: number;
    anomalyTotal: number;
    floorLabel: string;
    setupReady?: boolean;
    floorLocked?: boolean;
    aiSignedIn?: boolean;
  };
  onExecuteActions?: (actions: AgentChatAction[]) => void;
}

const SESSION_KEY = 'kantor-ai-chat-v1';
const MAX_CHAT_FILES = 6;
const MAX_CHAT_FILE_BYTES = 15 * 1024 * 1024;

const QUICK_PROMPTS = [
  'Ringkasan status task, koneksi & anomali saat ini',
  'Jelaskan alur kerja & fitur Kantor AI',
  'Brainstorming 3 ide fitur baru dalam bentuk tabel',
] as const;

function isImageAttachment(name?: string, mimeType?: string): boolean {
  const m = String(mimeType || '').toLowerCase();
  if (m.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(String(name || ''));
}

function resolveChatImageSrc(att: { name?: string; mimeType?: string; previewUrl?: string; localPath?: string }): string | null {
  if (!isImageAttachment(att.name, att.mimeType)) return null;
  if (att.previewUrl) return att.previewUrl;
  const rel = String(att.localPath || '').trim();
  const base = rel ? rel.split('/').pop()?.split('\\').pop() || '' : '';
  return base ? `/api/chat/attachments?file=${encodeURIComponent(base)}` : null;
}

function formatChatFileBytes(size?: number): string {
  if (!size || !Number.isFinite(size)) return '';
  if (size >= 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

function readChatFileAsBase64(file: File): Promise<PendingChatFile> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_CHAT_FILE_BYTES) {
      reject(new Error(`Ukuran "${file.name}" melebihi batas 15 MB.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      const idx = raw.indexOf(',');
      const cleanName = file.name || `lampiran-${Date.now()}`;
      const mimeType = file.type || undefined;
      resolve({
        name: cleanName,
        dataBase64: idx >= 0 ? raw.slice(idx + 1) : raw,
        mimeType,
        size: file.size,
        previewUrl: isImageAttachment(cleanName, mimeType) ? raw : undefined,
      });
    };
    reader.onerror = () => reject(reader.error || new Error(`Gagal membaca file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function compactAttachmentsForStorage(list?: ChatAttachmentMeta[]): ChatAttachmentMeta[] | undefined {
  if (!Array.isArray(list) || list.length === 0) return undefined;
  return list.slice(0, MAX_CHAT_FILES).map((a) => ({
    id: a.id,
    name: a.name,
    mimeType: a.mimeType,
    size: a.size,
    kind: a.kind,
    absPath: a.absPath,
    localPath: a.localPath,
    extractedText: a.extractedText ? String(a.extractedText).slice(0, 1500) : undefined,
  }));
}

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-30) : [];
  } catch {
    return [];
  }
}

function saveMessages(list: ChatMessage[]) {
  try {
    const compact = list.slice(-30).map((m) => ({
      ...m,
      attachments: compactAttachmentsForStorage(m.attachments),
    }));
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(compact));
  } catch {
    /* abaikan kuota storage */
  }
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={`b-${keyIdx++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={`c-${keyIdx++}`}>{token.slice(1, -1)}</code>);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * Renderer Markdown ringan & aman (bold, inline code, blok kode, list, dan tabel Markdown).
 */
function renderMarkdown(raw: string): ReactNode {
  const segments = String(raw || '').split(/(```[\s\S]*?```)/g);
  return segments.map((seg, sIdx) => {
    if (seg.startsWith('```') && seg.endsWith('```')) {
      const code = seg.replace(/^```[^\n]*\n?/, '').replace(/```$/, '').trim();
      return (
        <pre key={`pre-${sIdx}`} className="ko-chat-code">
          <code>{code}</code>
        </pre>
      );
    }

    const lines = seg.split(/\r?\n/);
    const blocks: ReactNode[] = [];
    let listItems: string[] = [];
    let listOrdered = false;
    let tableRows: string[][] = [];

    const flushList = () => {
      if (listItems.length === 0) return;
      const Tag = listOrdered ? 'ol' : 'ul';
      blocks.push(
        <Tag key={`lst-${sIdx}-${blocks.length}`} className="ko-chat-list">
          {listItems.map((it, i) => (
            <li key={i}>{renderInlineMarkdown(it)}</li>
          ))}
        </Tag>,
      );
      listItems = [];
    };

    const flushTable = () => {
      if (tableRows.length === 0) return;
      const [hdr, ...rest] = tableRows;
      const body = rest.filter((r) => !r.every((cell) => /^:?-{2,}:?$/.test(cell)));
      blocks.push(
        <div key={`tbl-${sIdx}-${blocks.length}`} className="ko-chat-table-wrap">
          <table className="ko-chat-table">
            <thead>
              <tr>
                {hdr!.map((h, i) => (
                  <th key={i}>{renderInlineMarkdown(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx}>{renderInlineMarkdown(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      tableRows = [];
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (/^\|.+\|$/.test(trimmed)) {
        flushList();
        tableRows.push(parseTableRow(trimmed));
        continue;
      }
      flushTable();

      const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
      const numMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (bulletMatch) {
        if (listItems.length > 0 && listOrdered) flushList();
        listOrdered = false;
        listItems.push(bulletMatch[1]!);
      } else if (numMatch) {
        if (listItems.length > 0 && !listOrdered) flushList();
        listOrdered = true;
        listItems.push(numMatch[1]!);
      } else {
        flushList();
        if (trimmed) {
          blocks.push(
            <p key={`p-${sIdx}-${blocks.length}`} className="ko-chat-p">
              {renderInlineMarkdown(trimmed)}
            </p>,
          );
        }
      }
    }
    flushTable();
    flushList();
    return <div key={`seg-${sIdx}`}>{blocks}</div>;
  });
}

function buildAuthGateReply(msg: string): string {
  if (/\b(login|masuk|password|sandi|key|kunci|lupa|gagal)\b/i.test(msg)) {
    return [
      'Anda berada di halaman **Masuk ke Dashboard (`AuthGate`)**.',
      '- Masukkan **Username** & **Kata Sandi** akses server untuk membuka ruang kerja Kantor AI.',
      '- Setelah masuk ke dashboard, Anda dapat memberi perintah bebas atau menanyakan topik apa pun.',
    ].join('\n');
  }
  return 'Silakan login terlebih dahulu melalui form **Masuk ke Dashboard** agar saya dapat terhubung penuh ke engine AI backend dan konteks workspace.';
}

function buildOfflineDashboardReply(
  msg: string,
  ctx?: Props['localContext'],
  opts?: { regenerate?: boolean },
): { reply: string; actions: AgentChatAction[] } {
  const lower = msg.toLowerCase();
  const actions: AgentChatAction[] = [];
  const isQuestion =
    /\?$/.test(lower.trim()) ||
    /\b(cara|bagaimana|apa|siapa|kenapa|mengapa|fitur|fungsi|status|contoh|jelaskan|tulis|buatkan)\b/i.test(lower);

  if (!isQuestion) {
    if (/\b(tutup|bersihkan)\s+(semua\s+)?(modal|panel|jendela|layar)\b/i.test(lower)) {
      actions.push({ type: 'close_all_panels', label: 'Tutup Semua Panel' });
    } else if (/\b(buka|tampilkan|lihat)\s+(papan\s+)?kanban\b/i.test(lower)) {
      actions.push({ type: 'open_kanban', label: 'Buka Kanban Board' });
    } else if (/\btutup\s+(papan\s+)?kanban\b/i.test(lower)) {
      actions.push({ type: 'close_kanban', label: 'Tutup Kanban Board' });
    } else if (/\b(buat\s+task|tambah\s+task|task\s+baru)\b/i.test(lower)) {
      actions.push({ type: 'open_create_task', label: '+ Buat Task Baru' });
    } else if (/\b(buka|lihat)\s+(menu\s+)?setting\b|\b(buka|ke)\s+(tab\s+)?(koneksi|skills?|knowledge|email|smtp)\b/i.test(lower)) {
      let tab: 'ai' | 'koneksi' | 'skills' | 'knowledge' = 'ai';
      if (/\b(smtp|koneksi|email|jwt|git|mcp|amora)\b/i.test(lower)) tab = 'koneksi';
      else if (/\bskills?\b/i.test(lower)) tab = 'skills';
      else if (/\bknowledge\b/i.test(lower)) tab = 'knowledge';
      actions.push({ type: 'open_setting', tab, label: `Buka Setting (${tab})` });
    } else if (/\btutup\s+(menu\s+)?setting\b/i.test(lower)) {
      actions.push({ type: 'close_setting', label: 'Tutup Setting' });
    } else if (/\b(buka|lihat)\s+(panel\s+)?maintenance\b/i.test(lower)) {
      actions.push({ type: 'open_maintenance', label: 'Buka Maintenance PDAM' });
    } else if (/\btutup\s+(panel\s+)?maintenance\b/i.test(lower)) {
      actions.push({ type: 'close_maintenance', label: 'Tutup Maintenance PDAM' });
    } else if (/\bpindah\s+(ke\s+)?lantai\s*(?:2|dua)|lihat\s+akuntansi\b/i.test(lower)) {
      actions.push({ type: 'switch_floor', floor: 2, label: 'Lt. 2 · Akuntansi' });
    } else if (/\bpindah\s+(ke\s+)?lantai\s*(?:1|satu)|lihat\s+inventori\b/i.test(lower)) {
      actions.push({ type: 'switch_floor', floor: 1, label: 'Lt. 1 · Inventori' });
    }
  }

  if (actions.length > 0 && !opts?.regenerate) {
    return {
      reply: `Siap! Perintah **${actions.map((a) => a.label).join(', ')}** telah dijalankan.`,
      actions,
    };
  }

  if (/\b(alur|workflow|fitur|kantor ai|kanban|maintenance|anomali|setting|kunci)\b/i.test(lower) && !/\b(status|berapa|rekap|ringkasan)\b/i.test(lower)) {
    return {
      reply: [
        '**Gambaran Fitur Kantor AI 3D (PT Aurora Tekno Global):**',
        '- **2 Lantai 3D**: Lantai 1 (`Inventori / SIMENTOR`) & Lantai 2 (`Akuntansi / AKSARA`) dengan 10 agen spesialis dan 17 Gaya 3D.',
        '- **Kanban Board & Amora**: 4 kolom (`To Do`, `In Progress`, `Review / QA`, `Done`), `+ Buat Task` + lampiran file, komentar Write-Back, & sync tiap 5 detik.',
        '- **Maintenance PDAM**: Key per lantai, `Eksekusi AI` (PM → Dev branch baru → QA → Tech Writer), dan `Diff Kode` (`Push Branch` / `Hapus Worktree`).',
        '- **Audit Anomali & Email SMTP**: Audit DB MCP Read-Only tiap `09:00 WIB`, `Sorot 3D`, & notifikasi email harian/task selesai.',
      ].join('\n'),
      actions,
    };
  }

  if (ctx) {
    return {
      reply: [
        `Mode lokal aktif pada **${ctx.floorLabel}**:`,
        `- Task: \`${ctx.todoCount}\` To Do · \`${ctx.inProgressCount ?? 0}\` In Progress · \`${ctx.reviewQaCount ?? 0}\` Review/QA · \`${ctx.doneCount ?? 0}\` Done`,
        `- **Anomali**: \`${ctx.anomalyTotal}\` kasus · **Setup Lantai**: ${ctx.setupReady === false ? 'Belum lengkap' : 'Siap'} · **Key Lantai**: ${ctx.floorLocked ? 'Terkunci' : 'Terbuka'}`,
        '- Hubungkan backend API & login Antigravity untuk pemrosesan AI penuh.',
      ].join('\n'),
      actions,
    };
  }
  return {
    reply: 'Backend AI belum merespons. Pastikan server worker aktif untuk percakapan AI penuh.',
    actions,
  };
}

export default function AiChatWidget({
  activeFloor = 1,
  authenticated = true,
  localContext,
  onExecuteActions,
}: Props) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(loadSavedMessages);
  const [draft, setDraft] = useState('');
  const [pendingFiles, setPendingFiles] = useState<PendingChatFile[]>([]);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; name: string } | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const appendFiles = async (rawFiles: File[]) => {
    if (rawFiles.length === 0) return;
    setFileErr(null);
    const availableSlots = Math.max(0, MAX_CHAT_FILES - pendingFiles.length);
    if (availableSlots === 0) {
      setFileErr(`Maksimal ${MAX_CHAT_FILES} file per pesan.`);
      return;
    }
    try {
      const loaded = await Promise.all(rawFiles.slice(0, availableSlots).map(readChatFileAsBase64));
      setPendingFiles((prev) => [...prev, ...loaded].slice(0, MAX_CHAT_FILES));
    } catch (err) {
      setFileErr(err instanceof Error ? err.message : 'Gagal membaca file lampiran.');
    }
  };

  const handlePickFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    await appendFiles(picked);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles = Array.from(e.clipboardData?.files || []);
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void appendFiles(pastedFiles);
    }
  };

  const handlePanelDragOver = (e: DragEvent<HTMLElement>) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      if (!dragOver) setDragOver(true);
    }
  };

  const handlePanelDragLeave = (e: DragEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragOver(false);
  };

  const handlePanelDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length > 0 && !busy) {
      void appendFiles(dropped);
    }
  };

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const copyMessageText = async (id: string, text: string) => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      /* fallback ke execCommand */
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedId(id);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1600);
    }
  };

  useEffect(() => {
    saveMessages(messages);
  }, [messages]);

  useEffect(() => {
    const onGlobalClear = () => {
      setMessages([]);
      setPendingFiles([]);
      setFileErr(null);
      setLightboxImage(null);
      try {
        window.sessionStorage.removeItem(SESSION_KEY);
      } catch {
        /* abaikan */
      }
    };
    window.addEventListener('kantor-ai-chat-clear', onGlobalClear);
    return () => window.removeEventListener('kantor-ai-chat-clear', onGlobalClear);
  }, []);

  useEffect(() => {
    if (!open) return;
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [open, messages.length, busy]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = 120;
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [draft, open]);

  const requestAgentReply = async ({
    promptText,
    priorHistory,
    files = [],
    attachmentsContext = [],
    regenerate = false,
  }: {
    promptText: string;
    priorHistory: ChatMessage[];
    files?: PendingChatFile[];
    attachmentsContext?: ChatAttachmentMeta[];
    regenerate?: boolean;
  }): Promise<{
    reply: Omit<ChatMessage, 'id' | 'role'>;
    parsedAttachments?: ChatAttachmentMeta[];
  }> => {
    const variationSeed = Date.now() + Math.floor(Math.random() * 1000);
    try {
      if (!authenticated) {
        await new Promise((r) => window.setTimeout(r, 240));
        return {
          reply: {
            text: buildAuthGateReply(promptText),
            at: new Date().toISOString(),
            mode: 'assistant',
          },
        };
      }

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: promptText,
          activeFloor,
          files: files.length > 0 ? files : undefined,
          attachmentsContext: attachmentsContext.length > 0 ? attachmentsContext : undefined,
          regenerate,
          variationSeed,
          history: priorHistory.slice(-10).map((m) => ({
            role: m.role,
            text: m.text,
            attachments: m.attachments?.map((a) => ({
              name: a.name,
              kind: a.kind,
              extractedText: a.extractedText,
            })),
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.reply) {
        const actions: AgentChatAction[] = Array.isArray(data.actions) ? data.actions : [];
        if (actions.length > 0 && !regenerate) onExecuteActions?.(actions);
        const parsedAttachments: ChatAttachmentMeta[] | undefined =
          Array.isArray(data.attachments) && data.attachments.length > 0 ? data.attachments : undefined;
        return {
          parsedAttachments,
          reply: {
            text: String(data.reply),
            at: data.at || new Date().toISOString(),
            actions: actions.length > 0 ? actions : undefined,
            mode: data.mode || 'assistant',
          },
        };
      }
      const fb = buildOfflineDashboardReply(promptText, localContext, {
        regenerate,
      });
      if (fb.actions.length > 0 && !regenerate) onExecuteActions?.(fb.actions);
      return {
        reply: {
          text: data?.error ? `⚠ ${data.error}` : fb.reply,
          at: new Date().toISOString(),
          actions: fb.actions.length > 0 ? fb.actions : undefined,
          mode: 'assistant',
        },
      };
    } catch {
      const fb = buildOfflineDashboardReply(promptText, localContext, {
        regenerate,
      });
      if (fb.actions.length > 0 && !regenerate) onExecuteActions?.(fb.actions);
      return {
        reply: {
          text: fb.reply,
          at: new Date().toISOString(),
          actions: fb.actions.length > 0 ? fb.actions : undefined,
          mode: 'assistant',
        },
      };
    }
  };

  const sendMessage = async (textOverride?: string) => {
    if (busy) return;
    const rawText = String(textOverride ?? draft).trim();
    const filesToSend = textOverride ? [] : pendingFiles;
    if (!rawText && filesToSend.length === 0) return;

    const displayPrompt =
      rawText || `Tolong baca, pahami, dan jelaskan isi ${filesToSend.length} file yang saya lampirkan.`;
    const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const initialAtts: ChatAttachmentMeta[] | undefined =
      filesToSend.length > 0
        ? filesToSend.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            size: f.size,
            previewUrl: f.previewUrl,
          }))
        : undefined;

    const userMsg: ChatMessage = {
      id: userMsgId,
      role: 'user',
      text: displayPrompt,
      attachments: initialAtts,
      at: new Date().toISOString(),
    };
    const priorHistory = messages;
    setMessages([...priorHistory, userMsg]);
    if (!textOverride) {
      setDraft('');
      setPendingFiles([]);
      setFileErr(null);
    }
    setBusy(true);

    try {
      const { reply, parsedAttachments } = await requestAgentReply({
        promptText: displayPrompt,
        priorHistory,
        files: filesToSend.map(({ name, dataBase64, mimeType, size }) => ({
          name,
          dataBase64,
          mimeType,
          size,
        })),
        regenerate: false,
      });
      setMessages((prev) => {
        const mergedAtts = parsedAttachments?.map((pa, idx) => ({
          ...pa,
          previewUrl: filesToSend[idx]?.previewUrl || initialAtts?.[idx]?.previewUrl,
        }));
        const updated = mergedAtts
          ? prev.map((m) => (m.id === userMsgId ? { ...m, attachments: mergedAtts } : m))
          : prev;
        return [
          ...updated,
          {
            id: `b-${Date.now()}`,
            role: 'assistant',
            ...reply,
          },
        ];
      });
    } finally {
      setBusy(false);
    }
  };

  const regenerateLast = async () => {
    if (busy || messages.length === 0) return;
    const lastIdx = messages.length - 1;
    if (messages[lastIdx]?.role !== 'assistant') return;
    const prevUserIdx = lastIdx - 1;
    if (prevUserIdx < 0 || messages[prevUserIdx]?.role !== 'user') return;

    const prevUserMsg = messages[prevUserIdx]!;
    const promptText = prevUserMsg.text;
    const priorHistory = messages.slice(0, prevUserIdx);
    const trimmedMsgs = messages.slice(0, lastIdx);
    setMessages(trimmedMsgs);
    setBusy(true);

    try {
      const { reply } = await requestAgentReply({
        promptText,
        priorHistory,
        attachmentsContext: prevUserMsg.attachments || [],
        regenerate: true,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'assistant',
          ...reply,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const clearHistory = async () => {
    if (busy || (messages.length === 0 && pendingFiles.length === 0)) return;
    setMessages([]);
    setPendingFiles([]);
    setFileErr(null);
    setLightboxImage(null);
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch {
      /* abaikan */
    }
    if (!authenticated) return;
    try {
      await fetch('/api/chat/clear', { method: 'POST' });
    } catch {
      /* abaikan jika server sedang offline */
    }
  };

  const lastMsgIdx = messages.length - 1;
  const canRegenerate =
    !busy &&
    messages.length >= 2 &&
    messages[lastMsgIdx]?.role === 'assistant' &&
    messages[lastMsgIdx - 1]?.role === 'user';

  return (
    <div className="ko-chat-dock">
      {open && (
        <section
          className={`ko-chat-panel${dragOver ? ' is-drag-over' : ''}`}
          role="dialog"
          aria-label="Chat Bot Agen AI"
          onDragOver={handlePanelDragOver}
          onDragLeave={handlePanelDragLeave}
          onDrop={handlePanelDrop}
        >
          <header className="ko-chat-head">
            <div className="ko-chat-brand">
              <span className="ko-chat-avatar" aria-hidden="true">
                <AppIcon name="bot" size={18} />
              </span>
              <div className="ko-chat-head-copy">
                <strong>Asisten Agen AI</strong>
                <small className={`ko-chat-status${busy ? ' is-busy' : ''}`}>
                  <i aria-hidden="true" />
                  {busy ? 'Sedang berpikir…' : 'Online · Siap'}
                </small>
              </div>
            </div>
            <div className="ko-chat-head-acts">
              <button
                type="button"
                className="ko-chat-icon-btn"
                onClick={() => void clearHistory()}
                disabled={busy || (messages.length === 0 && pendingFiles.length === 0)}
                title="Bersihkan riwayat chat"
                aria-label="Bersihkan riwayat chat"
              >
                <AppIcon name="trash" size={14} />
              </button>
              <button
                type="button"
                className="ko-chat-icon-btn"
                onClick={() => setOpen(false)}
                title="Tutup / Minimize chat"
                aria-label="Tutup chat"
              >
                <AppIcon name="close" size={14} strokeWidth={2.1} />
              </button>
            </div>
          </header>

          <div className="ko-chat-messages" role="log" aria-live="polite">
            {messages.length === 0 ? (
              <div className="ko-chat-empty">
                <p>
                  Bebas tanyakan apa saja — brainstorming, tulis email, analisis, coding, tanya jawab umum, format tabel, atau perintah di <strong>Kantor AI</strong>.
                </p>
                <div className="ko-chat-prompts">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="ko-chat-prompt-btn"
                      disabled={busy}
                      onClick={() => void sendMessage(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => {
                const showRegen = canRegenerate && idx === lastMsgIdx;
                return (
                  <div key={m.id} className={`ko-chat-msg ${m.role === 'user' ? 'is-user' : 'is-bot'}`}>
                    {m.role === 'assistant' && (
                      <span className="ko-chat-msg-avatar" aria-hidden="true">
                        <AppIcon name="bot" size={14} />
                      </span>
                    )}
                    <div className="ko-chat-msg-col">
                      <div className="ko-chat-bubble">
                        {m.role === 'user' && m.attachments && m.attachments.length > 0 && (() => {
                          const imageAtts = m.attachments
                            .map((att) => ({ att, src: resolveChatImageSrc(att) }))
                            .filter((x): x is { att: ChatAttachmentMeta; src: string } => Boolean(x.src));
                          const docAtts = m.attachments.filter((att) => !resolveChatImageSrc(att));
                          return (
                            <>
                              {imageAtts.length > 0 && (
                                <div className="ko-chat-msg-imgs">
                                  {imageAtts.map(({ att, src }, aIdx) => (
                                    <button
                                      key={`${att.name}-img-${aIdx}`}
                                      type="button"
                                      className="ko-chat-sent-img-btn"
                                      onClick={() => setLightboxImage({ src, name: att.name })}
                                      title={`${att.name} — klik untuk perbesar`}
                                    >
                                      <img src={src} alt={att.name} className="ko-chat-sent-img" />
                                    </button>
                                  ))}
                                </div>
                              )}
                              {docAtts.length > 0 && (
                                <div className="ko-chat-msg-atts">
                                  {docAtts.map((att, aIdx) => {
                                    const sizeLabel = formatChatFileBytes(att.size);
                                    return (
                                      <span key={`${att.name}-${aIdx}`} className="ko-chat-att-chip" title={att.name}>
                                        <AppIcon name="paperclip" size={11} />
                                        <span>{att.name}</span>
                                        {sizeLabel && <small>{sizeLabel}</small>}
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          );
                        })()}
                        {m.role === 'user' ? <span className="ko-chat-p">{m.text}</span> : renderMarkdown(m.text)}
                        {m.actions && m.actions.length > 0 && (
                          <div className="ko-chat-action-pills">
                            {m.actions.map((act, aIdx) => (
                              <span key={`${act.type}-${aIdx}`} className="ko-chat-action-pill">
                                <IconLabel icon="check" size={11} gap={4}>{act.label}</IconLabel>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="ko-chat-msg-foot">
                        <time className="ko-chat-time">{formatJakartaTime(new Date(m.at))} WIB</time>
                        {m.role === 'assistant' && (
                          <div className="ko-chat-foot-acts">
                            <button
                              type="button"
                              className={`ko-chat-foot-icon-btn${copiedId === m.id ? ' is-copied' : ''}`}
                              onClick={() => void copyMessageText(m.id, m.text)}
                              title={copiedId === m.id ? 'Tersalin!' : 'Salin jawaban'}
                              aria-label={copiedId === m.id ? 'Tersalin' : 'Salin jawaban'}
                            >
                              <AppIcon name={copiedId === m.id ? 'check' : 'copy'} size={13} strokeWidth={copiedId === m.id ? 2.3 : 2} />
                            </button>
                            {showRegen && (
                              <button
                                type="button"
                                className="ko-chat-foot-icon-btn"
                                onClick={() => void regenerateLast()}
                                title="Coba lagi"
                                aria-label="Coba lagi"
                              >
                                <AppIcon name="refresh" size={13} strokeWidth={2.1} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {busy && (
              <div className="ko-chat-msg is-bot">
                <span className="ko-chat-msg-avatar" aria-hidden="true">
                  <AppIcon name="bot" size={14} />
                </span>
                <div className="ko-chat-msg-col">
                  <div className="ko-chat-bubble ko-chat-typing" aria-label="Agen AI sedang memproses">
                    <span className="ko-chat-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          <div className="ko-cmt-composer-shell ko-chat-composer-shell">
            {fileErr && (
              <div className="ko-cmt-composer-err">
                <IconLabel icon="alert" size={13}>{fileErr}</IconLabel>
              </div>
            )}
            {pendingFiles.length > 0 && (
              <div className="ko-cmt-pending-files">
                {pendingFiles.map((f, idx) =>
                  f.previewUrl ? (
                    <div key={`${f.name}-${idx}`} className="ko-chat-pending-thumb" title={`${f.name}${f.size ? ` (${formatChatFileBytes(f.size)})` : ''}`}>
                      <img
                        src={f.previewUrl}
                        alt={f.name}
                        onClick={() => setLightboxImage({ src: f.previewUrl!, name: f.name })}
                      />
                      <button
                        type="button"
                        className="ko-chat-pending-thumb-rm"
                        aria-label={`Hapus ${f.name}`}
                        title={`Hapus ${f.name}`}
                        onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <AppIcon name="close" size={11} />
                      </button>
                    </div>
                  ) : (
                    <span key={`${f.name}-${idx}`} className="ko-cmt-pending-pill">
                      <AppIcon name="paperclip" size={12} />
                      <span>{f.name}</span>
                      {f.size ? <small>{formatChatFileBytes(f.size)}</small> : null}
                      <button
                        type="button"
                        aria-label={`Hapus ${f.name}`}
                        onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <AppIcon name="close" size={11} />
                      </button>
                    </span>
                  ),
                )}
              </div>
            )}
            <form
              className="ko-cmt-composer-box"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                style={{ display: 'none' }}
                onChange={handlePickFiles}
              />
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder="Minta Asisten Agen AI"
                disabled={busy}
                aria-label="Minta Asisten Agen AI"
              />
              <button
                type="button"
                className="ko-cmt-icon-btn"
                title="Lampirkan file (PDF, Word, Excel, CSV, Teks, Gambar)"
                aria-label="Lampirkan file"
                disabled={busy || pendingFiles.length >= MAX_CHAT_FILES}
                onClick={() => fileInputRef.current?.click()}
              >
                <AppIcon name="paperclip" size={16} />
              </button>
              <button
                type="submit"
                className="ko-cmt-send-btn"
                disabled={busy || (!draft.trim() && pendingFiles.length === 0)}
                aria-label="Kirim pesan"
                title="Kirim pesan (Enter)"
              >
                <AppIcon name={busy ? 'loader' : 'send'} size={15} strokeWidth={2.1} />
              </button>
            </form>
            <small className="ko-cmt-composer-hint">
              Enter kirim · Shift+Enter baris baru · Lampirkan / paste / drag file
            </small>
          </div>
        </section>
      )}

      <button
        type="button"
        className={`ko-gaya-btn ko-chat-btn${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-label={open ? 'Tutup Chat Bot Agen AI' : 'Buka Chat Bot Agen AI'}
        title={open ? 'Tutup Chat Bot Agen AI' : 'Tanya Asisten Agen AI'}
        onClick={() => setOpen((v) => !v)}
      >
        <AppIcon name={open ? 'close' : 'bot'} size={15} />
        <span>{open ? 'Tutup Chat' : 'Agen AI'}</span>
      </button>

      {lightboxImage && (
        <div
          className="ko-chat-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${lightboxImage.name}`}
          onClick={() => setLightboxImage(null)}
        >
          <div className="ko-chat-lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="ko-chat-lightbox-head">
              <span>{lightboxImage.name}</span>
              <button
                type="button"
                className="ko-chat-icon-btn"
                onClick={() => setLightboxImage(null)}
                aria-label="Tutup pratinjau gambar"
              >
                <AppIcon name="close" size={14} />
              </button>
            </div>
            <img src={lightboxImage.src} alt={lightboxImage.name} className="ko-chat-lightbox-img" />
          </div>
        </div>
      )}
    </div>
  );
}
