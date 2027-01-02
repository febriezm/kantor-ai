/**
 * server/telegram.mjs — Notifikasi & Bot Interaktif Telegram 2-Arah untuk Kantor AI.
 *
 * Fitur lengkap (zero external npm dependency — pure Node.js ESM fetch):
 * - Bot Token terenkripsi AES-256-GCM per lantai (Lt. 1 Inventori, Lt. 2 Akuntansi) + Global fallback
 * - Chat ID per lantai & Global mendukung chat personal, group, maupun forum topic (`chat_id:thread_id`)
 * - Push Alert HTML rapi + tombol inline (`▶ Eksekusi AI`, `📋 Detail`, `✅ Resolve Rustrak`)
 * - Multi-bot long-polling (`getUpdates`) otomatis tanpa konflik 409 (deduplikasi token identik)
 * - Strict whitelist Chat ID per lantai (chat asing ditolak & dicatat ke audit log)
 * - Perintah 2-arah: `/start`, `/help`, `/status`, `/tasks`, `/exec <id>`, `/stop`, `/anomali`,
 *   `/rustrak`, `/jawab <id> <jawaban>`, & direct Reply pada pesan Klarifikasi PM!
 */
import { findApp, STAGE_INFO, ticketKanbanColumn } from '../src/workflow.ts';
import { maskSecretValue } from './accounts.mjs';

const TG_API_BASE = 'https://api.telegram.org';
const DEFAULT_EVENTS = {
  newAmoraTask: true,
  rustrakBug: true,
  pmClarify: true,
  taskDone: true,
  anomalyAudit: true,
};

const MAX_REPLY_TRACK = 120;

export function escapeHtml(raw = '') {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Parse daftar target Chat ID Telegram (dipisah koma / spasi / baris baru).
 * Mendukung format: `123456789`, `-1001234567890`, atau `-1001234567890:42` (group:topic).
 */
export function parseTelegramTargets(raw = '') {
  const tokens = String(raw || '')
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const tok of tokens) {
    const m = tok.match(/^(-?\d{4,20})(?:[:/](\d{1,12}))?$/);
    if (!m) continue;
    const chatId = m[1];
    const threadId = m[2] ? Number(m[2]) : null;
    const key = `${chatId}:${threadId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ chatId, threadId, raw: threadId ? `${chatId}:${threadId}` : chatId });
    if (out.length >= 15) break;
  }
  return out;
}

function readStoredTelegramConfig(db) {
  if (!db || typeof db.getJson !== 'function') return {};
  try {
    const raw = db.getJson('telegram_config', {});
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function readBotToken(scope, env = process.env, db = null) {
  const dbKey =
    scope === '1'
      ? 'telegram_bot_token_1'
      : scope === '2'
        ? 'telegram_bot_token_2'
        : 'telegram_bot_token_global';
  const envKey =
    scope === '1'
      ? 'TELEGRAM_BOT_TOKEN_1'
      : scope === '2'
        ? 'TELEGRAM_BOT_TOKEN_2'
        : 'TELEGRAM_BOT_TOKEN';
  const fromDb = db && typeof db.getSecret === 'function' ? String(db.getSecret(dbKey) || '').trim() : '';
  if (fromDb) return { token: fromDb, source: 'db_secret' };
  const fromEnv = String(env?.[envKey] || '').trim();
  if (fromEnv) return { token: fromEnv, source: 'env' };
  return { token: '', source: 'none' };
}

export function resolveTelegramConfig(env = process.env, { db = null } = {}) {
  const stored = readStoredTelegramConfig(db);
  const gTok = readBotToken('global', env, db);
  const f1Tok = readBotToken('1', env, db);
  const f2Tok = readBotToken('2', env, db);

  const chatGlobalRaw = stored.chatGlobal !== undefined ? String(stored.chatGlobal || '') : String(env?.TELEGRAM_CHAT_ID || '');
  const chatFloor1Raw = stored.chatFloor1 !== undefined ? String(stored.chatFloor1 || '') : String(env?.TELEGRAM_CHAT_ID_1 || '');
  const chatFloor2Raw = stored.chatFloor2 !== undefined ? String(stored.chatFloor2 || '') : String(env?.TELEGRAM_CHAT_ID_2 || '');

  const chatGlobalList = parseTelegramTargets(chatGlobalRaw);
  const chatFloor1List = parseTelegramTargets(chatFloor1Raw);
  const chatFloor2List = parseTelegramTargets(chatFloor2Raw);

  const enabled = stored.enabled !== undefined ? Boolean(stored.enabled) : String(env?.TELEGRAM_ENABLED ?? 'true').toLowerCase() !== 'false';
  const interactiveEnabled = stored.interactiveEnabled !== undefined ? Boolean(stored.interactiveEnabled) : true;
  const events = {
    ...DEFAULT_EVENTS,
    ...(stored.events && typeof stored.events === 'object' ? stored.events : {}),
  };

  const tokenForFloor = (fl) => {
    const flTok = fl === 2 ? f2Tok.token : f1Tok.token;
    return flTok || gTok.token || '';
  };

  const anyToken = Boolean(gTok.token || f1Tok.token || f2Tok.token);
  const anyChat = chatGlobalList.length > 0 || chatFloor1List.length > 0 || chatFloor2List.length > 0;
  const floor1Configured = Boolean(tokenForFloor(1) && (chatFloor1List.length > 0 || chatGlobalList.length > 0));
  const floor2Configured = Boolean(tokenForFloor(2) && (chatFloor2List.length > 0 || chatGlobalList.length > 0));
  const configured = Boolean(enabled && anyToken && anyChat);

  return {
    enabled,
    interactiveEnabled,
    configured,
    events,
    tokens: {
      global: gTok.token,
      '1': f1Tok.token,
      '2': f2Tok.token,
    },
    tokenSources: {
      global: gTok.source,
      '1': f1Tok.source,
      '2': f2Tok.source,
    },
    botInfo: stored.botInfo && typeof stored.botInfo === 'object' ? stored.botInfo : {},
    chatGlobalText: chatGlobalList.map((x) => x.raw).join(', '),
    chatFloor1Text: chatFloor1List.map((x) => x.raw).join(', '),
    chatFloor2Text: chatFloor2List.map((x) => x.raw).join(', '),
    chatGlobalList,
    chatFloor1List,
    chatFloor2List,
    floor1Configured,
    floor2Configured,
    tokenForFloor,
    publicAppUrl: String(env?.APP_PUBLIC_URL || 'https://kantor.aurora-ai-rnd.web.id').trim().replace(/\/+$/, ''),
    updatedAt: stored.updatedAt || null,
    lastStatus: stored.lastStatus || null,
  };
}

export function getTelegramStatus(env = process.env, { db = null, pollerStats = null } = {}) {
  const cfg = resolveTelegramConfig(env, { db });
  const maskBot = (tok) => (tok ? maskSecretValue(tok) : null);
  return {
    enabled: cfg.enabled,
    interactiveEnabled: cfg.interactiveEnabled,
    configured: cfg.configured,
    events: cfg.events,
    global: {
      hasToken: Boolean(cfg.tokens.global),
      tokenMask: maskBot(cfg.tokens.global),
      tokenSource: cfg.tokenSources.global,
      botUsername: cfg.botInfo?.global?.username || null,
      chatText: cfg.chatGlobalText,
      chatCount: cfg.chatGlobalList.length,
    },
    floors: {
      '1': {
        floor: 1,
        configured: cfg.floor1Configured,
        hasOwnToken: Boolean(cfg.tokens['1']),
        tokenMask: maskBot(cfg.tokens['1']),
        tokenSource: cfg.tokenSources['1'],
        usingGlobalFallback: !cfg.tokens['1'] && Boolean(cfg.tokens.global),
        botUsername: cfg.botInfo?.['1']?.username || (!cfg.tokens['1'] ? cfg.botInfo?.global?.username || null : null),
        chatText: cfg.chatFloor1Text,
        chatCount: cfg.chatFloor1List.length,
      },
      '2': {
        floor: 2,
        configured: cfg.floor2Configured,
        hasOwnToken: Boolean(cfg.tokens['2']),
        tokenMask: maskBot(cfg.tokens['2']),
        tokenSource: cfg.tokenSources['2'],
        usingGlobalFallback: !cfg.tokens['2'] && Boolean(cfg.tokens.global),
        botUsername: cfg.botInfo?.['2']?.username || (!cfg.tokens['2'] ? cfg.botInfo?.global?.username || null : null),
        chatText: cfg.chatFloor2Text,
        chatCount: cfg.chatFloor2List.length,
      },
    },
    poller: pollerStats || null,
    updatedAt: cfg.updatedAt,
    lastStatus: cfg.lastStatus,
  };
}

// ─── Telegram Bot HTTP API ────────────────────────────────────────────────────

async function tgApiCall(token, method, payload = null, { timeoutMs = 15_000, fetchFn = fetch, signal = null } = {}) {
  if (!token) return { ok: false, error: 'Bot Token Telegram belum diisi.' };
  const url = `${TG_API_BASE}/bot${encodeURIComponent(token)}/${method}`;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) return { ok: false, aborted: true, error: 'Dibatalkan.' };
    signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const opts = payload
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: controller.signal }
      : { method: 'GET', signal: controller.signal };
    const resp = await fetchFn(url, opts);
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        status: resp.status,
        error: data?.description || `Telegram HTTP ${resp.status}`,
      };
    }
    return { ok: true, result: data.result };
  } catch (err) {
    return { ok: false, aborted: controller.signal.aborted, error: err instanceof Error ? err.message : 'Gagal menghubungi API Telegram' };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

export async function verifyTelegramBot(token, opts = {}) {
  const clean = String(token || '').trim();
  if (!clean) return { ok: false, error: 'Bot Token kosong.' };
  const res = await tgApiCall(clean, 'getMe', null, opts);
  if (!res.ok) return res;
  return {
    ok: true,
    id: res.result?.id || null,
    username: res.result?.username ? `@${res.result.username}` : null,
    firstName: res.result?.first_name || 'Bot Telegram',
  };
}

export async function sendTelegramMessage({
  token,
  chatId,
  threadId = null,
  text,
  replyMarkup = null,
  parseMode = 'HTML',
  disablePreview = true,
  fetchFn = fetch,
} = {}) {
  const payload = {
    chat_id: String(chatId),
    text: String(text || '').slice(0, 4000),
    parse_mode: parseMode,
    disable_web_page_preview: disablePreview,
  };
  if (threadId && Number.isInteger(Number(threadId))) {
    payload.message_thread_id = Number(threadId);
  }
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }
  const res = await tgApiCall(token, 'sendMessage', payload, { fetchFn });
  return res.ok
    ? { ok: true, messageId: res.result?.message_id || null, chatId: String(chatId) }
    : { ok: false, chatId: String(chatId), error: res.error };
}

export async function saveTelegramConfig(db, payload = {}, env = process.env, opts = {}) {
  if (!db || typeof db.getJson !== 'function' || typeof db.setJson !== 'function') {
    throw new Error('Penyimpanan database tidak tersedia.');
  }
  const prev = readStoredTelegramConfig(db);
  const next = {
    ...prev,
    botInfo: { ...(prev.botInfo || {}) },
    events: { ...DEFAULT_EVENTS, ...(prev.events || {}) },
  };

  if (typeof payload.enabled === 'boolean') next.enabled = payload.enabled;
  if (typeof payload.interactiveEnabled === 'boolean') next.interactiveEnabled = payload.interactiveEnabled;
  if (payload.events && typeof payload.events === 'object') {
    for (const k of Object.keys(DEFAULT_EVENTS)) {
      if (typeof payload.events[k] === 'boolean') next.events[k] = payload.events[k];
    }
  }
  if (payload.chatGlobal !== undefined) next.chatGlobal = String(payload.chatGlobal || '').trim();
  if (payload.chatFloor1 !== undefined) next.chatFloor1 = String(payload.chatFloor1 || '').trim();
  if (payload.chatFloor2 !== undefined) next.chatFloor2 = String(payload.chatFloor2 || '').trim();

  const verifyResults = {};
  const handleTokenScope = async (scope, rawTok, clearFlag) => {
    const dbKey =
      scope === '1' ? 'telegram_bot_token_1' : scope === '2' ? 'telegram_bot_token_2' : 'telegram_bot_token_global';
    if (clearFlag) {
      db.deleteKey?.(dbKey);
      delete next.botInfo[scope];
      db.logSecurityEvent?.('telegram', 'token_cleared', `Scope ${scope}`);
      return;
    }
    const clean = String(rawTok || '').trim();
    if (!clean) return;
    db.setSecret(dbKey, clean);
    db.logSecurityEvent?.('telegram', 'token_updated', `Scope ${scope}`);
    if (opts.verify !== false) {
      const ver = await verifyTelegramBot(clean, opts);
      verifyResults[scope] = ver;
      if (ver.ok) {
        next.botInfo[scope] = { username: ver.username, firstName: ver.firstName, id: ver.id };
      }
    }
  };

  if ('botTokenGlobal' in payload || payload.clearTokenGlobal) {
    await handleTokenScope('global', payload.botTokenGlobal, Boolean(payload.clearTokenGlobal));
  }
  if ('botToken1' in payload || payload.clearToken1) {
    await handleTokenScope('1', payload.botToken1, Boolean(payload.clearToken1));
  }
  if ('botToken2' in payload || payload.clearToken2) {
    await handleTokenScope('2', payload.botToken2, Boolean(payload.clearToken2));
  }

  next.updatedAt = new Date().toISOString();
  db.setJson('telegram_config', next);
  return { ok: true, verify: verifyResults, telegram: getTelegramStatus(env, { db }) };
}

function collectDeliveriesForFloor(cfg, floor) {
  const fl = floor === 2 ? 2 : 1;
  const deliveries = [];
  const seen = new Set();
  const pushTarget = (token, target, scope) => {
    if (!token || !target?.chatId) return;
    const key = `${token.slice(0, 12)}|${target.chatId}|${target.threadId ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    deliveries.push({ token, chatId: target.chatId, threadId: target.threadId, scope });
  };
  const floorTargets = fl === 2 ? cfg.chatFloor2List : cfg.chatFloor1List;
  const floorToken = cfg.tokenForFloor(fl);
  for (const t of floorTargets) pushTarget(floorToken, t, fl === 2 ? 'floor2' : 'floor1');
  if (cfg.tokens.global) {
    for (const t of cfg.chatGlobalList) pushTarget(cfg.tokens.global, t, 'global');
  }
  return deliveries;
}

export async function sendTelegramTest({ env = process.env, db = null, scope = 'global', fetchFn = fetch } = {}) {
  const cfg = resolveTelegramConfig(env, { db });
  const token =
    scope === 'floor1'
      ? cfg.tokenForFloor(1)
      : scope === 'floor2'
        ? cfg.tokenForFloor(2)
        : cfg.tokens.global || cfg.tokens['2'] || cfg.tokens['1'];
  const targets =
    scope === 'floor1'
      ? cfg.chatFloor1List
      : scope === 'floor2'
        ? cfg.chatFloor2List
        : cfg.chatGlobalList;

  if (!token) {
    return { ok: false, error: `Bot Token untuk ${scope} belum diisi. Buat bot di @BotFather lalu tempel tokennya.` };
  }
  const botCheck = await verifyTelegramBot(token, { fetchFn });
  if (!botCheck.ok) {
    return { ok: false, error: `Bot Token tidak valid: ${botCheck.error}` };
  }
  if (targets.length === 0) {
    return { ok: false, bot: botCheck, error: `Bot ${botCheck.username || botCheck.firstName} valid, tetapi Chat ID untuk ${scope} belum diisi.` };
  }

  const label = scope === 'floor1' ? 'Lantai 1 · Inventori' : scope === 'floor2' ? 'Lantai 2 · Akuntansi' : 'Global · Semua Lantai';
  const text = [
    `✅ <b>Koneksi Bot Telegram Kantor AI Aktif</b>`,
    `• Cakupan: <b>${escapeHtml(label)}</b>`,
    `• Bot: <code>${escapeHtml(botCheck.username || botCheck.firstName)}</code>`,
    `• Mode: <b>${cfg.interactiveEnabled ? '2-Arah Interaktif' : '1-Arah Notifikasi'}</b>`,
    ``,
    `Ketik <code>/help</code> atau <code>/status</code> untuk mulai mengendalikan Kantor AI dari Telegram.`,
  ].join('\n');

  const results = [];
  for (const t of targets) {
    const r = await sendTelegramMessage({ token, chatId: t.chatId, threadId: t.threadId, text, fetchFn });
    results.push(r);
  }
  const anyOk = results.some((r) => r.ok);
  if (db && typeof db.getJson === 'function') {
    const stored = readStoredTelegramConfig(db);
    stored.lastStatus = {
      at: new Date().toISOString(),
      ok: anyOk,
      scope,
      message: anyOk ? `Tes terkirim via ${botCheck.username || 'bot'}` : results[0]?.error || 'Gagal kirim',
    };
    const bScope = scope === 'floor1' ? '1' : scope === 'floor2' ? '2' : 'global';
    stored.botInfo = { ...(stored.botInfo || {}), [bScope]: { username: botCheck.username, firstName: botCheck.firstName, id: botCheck.id } };
    db.setJson('telegram_config', stored);
  }
  return {
    ok: anyOk,
    bot: botCheck,
    results,
    message: anyOk
      ? `Pesan tes terkirim ke ${results.filter((r) => r.ok).length}/${results.length} Chat ID via ${botCheck.username || botCheck.firstName}.`
      : results[0]?.error || 'Gagal mengirim pesan tes Telegram.',
    telegram: getTelegramStatus(env, { db }),
  };
}

// ─── Outgoing Event Notifiers ─────────────────────────────────────────────────

export async function notifyTelegramNewTasks({ env = process.env, db = null, tickets = [], origin = 'sync', fetchFn = fetch } = {}) {
  const cfg = resolveTelegramConfig(env, { db });
  if (!cfg.configured || !Array.isArray(tickets) || tickets.length === 0) return { ok: true, skipped: true, sent: 0 };

  let sent = 0;
  for (const tk of tickets.slice(0, 6)) {
    const isRustrak = tk?.source === 'rustrak';
    if (isRustrak && !cfg.events.rustrakBug) continue;
    if (!isRustrak && !cfg.events.newAmoraTask) continue;
    const app = findApp(tk.appKey || 'inventori');
    const deliveries = collectDeliveriesForFloor(cfg, app.floor);
    if (deliveries.length === 0) continue;

    const obs = tk.observability;
    const header = isRustrak
      ? `🚨 <b>Bug Rustrak Baru · ${escapeHtml(tk.id)}</b>`
      : `📥 <b>Task Baru Masuk · ${escapeHtml(tk.id)}</b>`;
    const lines = [
      header,
      `• Lantai ${app.floor} · <b>${escapeHtml(app.nama)}</b>`,
      `• Judul: ${escapeHtml(tk.title)}`,
      ...(tk.reporter ? [`• Pelapor: <code>${escapeHtml(tk.reporter)}</code>`] : []),
      ...(obs?.endpoint ? [`• Endpoint: <code>${escapeHtml(obs.endpoint)}</code>`] : []),
      ...(obs?.userReport ? [`• Keterangan User: "${escapeHtml(obs.userReport.slice(0, 220))}"`] : []),
      ...(obs?.replayUrl ? [`• 🎬 <a href="${escapeHtml(obs.replayUrl)}">Tonton Replay Layar (rrweb)</a>`] : []),
      ...(obs?.rustrakUrl ? [`• 🔍 <a href="${escapeHtml(obs.rustrakUrl)}">Buka Issue di Rustrak</a>`] : []),
      `• Sumber: <code>${escapeHtml(origin)}</code>`,
    ];

    const inlineRow = [
      { text: '▶ Eksekusi AI', callback_data: `exec:${tk.id}` },
      { text: '📋 Detail', callback_data: `detail:${tk.id}` },
    ];
    const replyMarkup = cfg.interactiveEnabled ? { inline_keyboard: [inlineRow] } : null;

    for (const d of deliveries) {
      const r = await sendTelegramMessage({
        token: d.token,
        chatId: d.chatId,
        threadId: d.threadId,
        text: lines.join('\n'),
        replyMarkup,
        fetchFn,
      });
      if (r.ok) sent++;
    }
  }
  return { ok: true, sent };
}

export async function notifyTelegramPmClarify({ env = process.env, db = null, ticket, onMessageSent = null, fetchFn = fetch } = {}) {
  const cfg = resolveTelegramConfig(env, { db });
  if (!cfg.configured || !cfg.events.pmClarify || !ticket) return { ok: true, skipped: true, sent: 0 };

  const app = findApp(ticket.appKey || 'inventori');
  const deliveries = collectDeliveriesForFloor(cfg, app.floor);
  if (deliveries.length === 0) return { ok: true, skipped: true, sent: 0 };

  const lastNote = ticket.pmNotes?.[ticket.pmNotes.length - 1] || 'PM membutuhkan detail tambahan untuk melanjutkan task.';
  const text = [
    `❓ <b>PM Minta Klarifikasi · ${escapeHtml(ticket.id)}</b>`,
    `• Lantai ${app.floor} · <b>${escapeHtml(app.nama)}</b>`,
    `• Task: ${escapeHtml(ticket.title)}`,
    ``,
    `<b>Pertanyaan PM:</b>`,
    escapeHtml(lastNote),
    ``,
    cfg.interactiveEnabled
      ? `💬 <i>Balas (Reply) langsung pesan ini atau ketik:</i>\n<code>/jawab ${escapeHtml(ticket.id)} jawaban Anda...</code>`
      : `Buka dashboard Kantor AI untuk membalas klarifikasi.`,
  ].join('\n');

  let sent = 0;
  for (const d of deliveries) {
    const r = await sendTelegramMessage({ token: d.token, chatId: d.chatId, threadId: d.threadId, text, fetchFn });
    if (r.ok) {
      sent++;
      if (r.messageId) onMessageSent?.(d.chatId, r.messageId, ticket.id);
    }
  }
  return { ok: true, sent };
}

export async function notifyTelegramTaskDone({
  env = process.env,
  db = null,
  ticket,
  durationSec = null,
  featureBranch = '',
  branchPushed = false,
  fetchFn = fetch,
} = {}) {
  const cfg = resolveTelegramConfig(env, { db });
  if (!cfg.configured || !cfg.events.taskDone || !ticket) return { ok: true, skipped: true, sent: 0 };

  const app = findApp(ticket.appKey || 'inventori');
  const deliveries = collectDeliveriesForFloor(cfg, app.floor);
  if (deliveries.length === 0) return { ok: true, skipped: true, sent: 0 };

  const branch = featureBranch || ticket.devBranch || '-';
  const lines = [
    `✅ <b>Task Selesai · ${escapeHtml(ticket.id)}</b>`,
    `• Lantai ${app.floor} · <b>${escapeHtml(app.nama)}</b>`,
    `• Judul: ${escapeHtml(ticket.title)}`,
    `• Branch: <code>${escapeHtml(branch)}</code>${branchPushed ? ' (sudah di-push ke origin)' : ''}`,
    ...(durationSec ? [`• Durasi: ${durationSec} detik`] : []),
    ...(ticket.dbQuery ? [`• 🗄️ <b>Ada Query SQL Migrasi/DB</b> (siap copy di Kanban/Diff)`] : []),
    ...(ticket.reportSummary ? [``, `<b>Ringkasan:</b>\n${escapeHtml(String(ticket.reportSummary).slice(0, 700))}`] : []),
  ];

  const buttons = [];
  if (cfg.interactiveEnabled && ticket.source === 'rustrak' && !ticket.observability?.resolvedInRustrak) {
    buttons.push([{ text: '✅ Resolve Issue di Rustrak', callback_data: `resolve_rst:${ticket.id}` }]);
  }
  const replyMarkup = buttons.length ? { inline_keyboard: buttons } : null;

  let sent = 0;
  for (const d of deliveries) {
    const r = await sendTelegramMessage({
      token: d.token,
      chatId: d.chatId,
      threadId: d.threadId,
      text: lines.join('\n'),
      replyMarkup,
      fetchFn,
    });
    if (r.ok) sent++;
  }
  return { ok: true, sent };
}

export async function notifyTelegramAnomalyAudit({ env = process.env, db = null, floorReports = [], dateLabel = '', timeLabel = '', fetchFn = fetch } = {}) {
  const cfg = resolveTelegramConfig(env, { db });
  if (!cfg.configured || !cfg.events.anomalyAudit || !Array.isArray(floorReports) || floorReports.length === 0) {
    return { ok: true, skipped: true, sent: 0 };
  }
  let sent = 0;
  for (const rep of floorReports) {
    const fl = rep.floor === 2 ? 2 : 1;
    const deliveries = collectDeliveriesForFloor(cfg, fl);
    if (deliveries.length === 0) continue;
    const total = Number(rep.totalCount || 0);
    const items = Array.isArray(rep.details) ? rep.details.slice(0, 6) : [];
    const lines = [
      `${total > 0 ? '⚠️' : '🟢'} <b>Audit Anomali Lt.${fl} · ${escapeHtml(rep.appName || (fl === 2 ? 'Akuntansi' : 'Inventori'))}</b>`,
      `• Waktu: ${escapeHtml(dateLabel)} ${escapeHtml(timeLabel)} WIB`,
      `• Total Temuan: <b>${total} kasus</b>`,
      ...items.map((it) => `  - ${escapeHtml(it.judul)}: <b>${it.jumlah}</b>`),
    ];
    for (const d of deliveries) {
      const r = await sendTelegramMessage({ token: d.token, chatId: d.chatId, threadId: d.threadId, text: lines.join('\n'), fetchFn });
      if (r.ok) sent++;
    }
  }
  return { ok: true, sent };
}

// ─── Interactive 2-Way Multi-Bot Controller (Long-Polling) ────────────────────

export function createTelegramBotManager({
  env = process.env,
  db = null,
  store,
  aiStore,
  executor,
  getBaseUrl = () => 'http://127.0.0.1:3001',
  runAuditFn = null,
  runRustrakSyncFn = null,
  resolveRustrakFn = null,
  fetchFn = fetch,
} = {}) {
  const pollers = new Map(); // token -> { abortCtrl, offset, active, floors: Set, allowedChats: Map<chatId, Set<floor>> }
  const clarifyMessageMap = new Map(); // `${chatId}:${messageId}` -> ticketId

  const rememberClarifyMessage = (chatId, messageId, ticketId) => {
    if (!chatId || !messageId || !ticketId) return;
    clarifyMessageMap.set(`${String(chatId)}:${String(messageId)}`, String(ticketId));
    if (clarifyMessageMap.size > MAX_REPLY_TRACK) {
      const firstKey = clarifyMessageMap.keys().next().value;
      if (firstKey) clarifyMessageMap.delete(firstKey);
    }
  };

  const buildBotGroups = () => {
    const cfg = resolveTelegramConfig(env, { db });
    if (!cfg.enabled || !cfg.interactiveEnabled) return new Map();
    const groups = new Map();
    const attach = (token, chatList, floors) => {
      if (!token || chatList.length === 0) return;
      let g = groups.get(token);
      if (!g) {
        g = { token, allowedChats: new Map() };
        groups.set(token, g);
      }
      for (const t of chatList) {
        let flSet = g.allowedChats.get(t.chatId);
        if (!flSet) {
          flSet = new Set();
          g.allowedChats.set(t.chatId, flSet);
        }
        for (const f of floors) flSet.add(f);
      }
    };
    attach(cfg.tokens.global, cfg.chatGlobalList, [1, 2]);
    attach(cfg.tokenForFloor(1), cfg.chatFloor1List, [1]);
    attach(cfg.tokenForFloor(2), cfg.chatFloor2List, [2]);
    return groups;
  };

  const filterFloorTickets = (allowedFloors) => {
    const all = store?.get?.()?.tickets || [];
    return all.filter((tk) => allowedFloors.has(findApp(tk.appKey || 'inventori').floor));
  };

  const executeTicketFromBot = async (ticket, token, chatId, threadId) => {
    const app = findApp(ticket.appKey || 'inventori');
    const aiSnap = aiStore?.get?.() || {};
    const flKey = String(app.floor);
    const flReady = Boolean(aiSnap.floorReadiness?.[flKey]?.ready || (aiSnap.account?.signedIn && !aiSnap.loginSession?.active));
    if (!flReady) {
      return sendTelegramMessage({
        token,
        chatId,
        threadId,
        text: `⚠️ Engine AI Lantai ${app.floor} belum siap. Login Antigravity atau pilih provider di Setting → Providers.`,
        fetchFn,
      });
    }
    store?.selectTicket?.(ticket.id);
    const res = await executor.startExecution(ticket, getBaseUrl(), store, {});
    if (!res?.ok) {
      return sendTelegramMessage({
        token,
        chatId,
        threadId,
        text: `⚠️ Gagal memulai eksekusi <b>${escapeHtml(ticket.id)}</b>: ${escapeHtml(res?.error || 'error')}`,
        fetchFn,
      });
    }
    return sendTelegramMessage({
      token,
      chatId,
      threadId,
      text: `🚀 <b>Eksekusi AI Dimulai · ${escapeHtml(ticket.id)}</b>\n• Lantai ${app.floor} · ${escapeHtml(app.nama)}\n• ${escapeHtml(ticket.title)}`,
      replyMarkup: { inline_keyboard: [[{ text: '🛑 Hentikan Eksekusi', callback_data: `stop:${ticket.id}` }]] },
      fetchFn,
    });
  };

  const handleIncomingUpdate = async (update, { token, allowedChats }) => {
    if (!update || typeof update !== 'object') return { handled: false };

    // 1. Inline Button Callback
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id || '');
      const threadId = cq.message?.message_thread_id || null;
      const allowedFloors = allowedChats.get(chatId);
      if (!allowedFloors) {
        db?.logSecurityEvent?.('telegram', 'unauthorized_callback', `chat=${chatId}`);
        return { handled: false, unauthorized: true };
      }
      const dataStr = String(cq.data || '').trim();
      const [action, argId] = dataStr.split(':');
      await tgApiCall(token, 'answerCallbackQuery', { callback_query_id: cq.id, text: 'Memproses...' }, { fetchFn }).catch(() => undefined);

      const tickets = filterFloorTickets(allowedFloors);
      const tk = argId ? tickets.find((t) => t.id.toLowerCase() === argId.toLowerCase()) : null;

      if (action === 'exec') {
        if (!tk) {
          await sendTelegramMessage({ token, chatId, threadId, text: `⚠️ Tiket <code>${escapeHtml(argId || '')}</code> tidak ditemukan di lantai Anda.`, fetchFn });
          return { handled: true, action: 'exec_not_found' };
        }
        await executeTicketFromBot(tk, token, chatId, threadId);
        return { handled: true, action: 'exec', ticketId: tk.id };
      }
      if (action === 'stop') {
        const runningId = executor?.getStatus?.()?.runningTicketId;
        if (!runningId) {
          await sendTelegramMessage({ token, chatId, threadId, text: 'ℹ️ Tidak ada eksekusi AI yang sedang berjalan.', fetchFn });
        } else {
          executor.stopExecution();
          await sendTelegramMessage({ token, chatId, threadId, text: `🛑 Eksekusi <b>${escapeHtml(runningId)}</b> dihentikan.`, fetchFn });
        }
        return { handled: true, action: 'stop' };
      }
      if (action === 'detail') {
        if (!tk) {
          await sendTelegramMessage({ token, chatId, threadId, text: `⚠️ Tiket <code>${escapeHtml(argId || '')}</code> tidak ditemukan.`, fetchFn });
          return { handled: true, action: 'detail_not_found' };
        }
        const stInfo = STAGE_INFO[tk.stage]?.title || tk.stage;
        const lines = [
          `📋 <b>Detail ${escapeHtml(tk.id)}</b> (${escapeHtml(stInfo)})`,
          `• Judul: ${escapeHtml(tk.title)}`,
          ...(tk.devBranch ? [`• Branch: <code>${escapeHtml(tk.devBranch)}</code>`] : []),
          ...(tk.description ? [`• Deskripsi: ${escapeHtml(tk.description.slice(0, 600))}`] : []),
          ...(tk.observability?.replayUrl ? [`• 🎬 <a href="${escapeHtml(tk.observability.replayUrl)}">Tonton Replay</a>`] : []),
          ...(tk.observability?.rustrakUrl ? [`• 🔍 <a href="${escapeHtml(tk.observability.rustrakUrl)}">Buka Rustrak</a>`] : []),
        ];
        await sendTelegramMessage({
          token,
          chatId,
          threadId,
          text: lines.join('\n'),
          replyMarkup: tk.stage !== 'done' ? { inline_keyboard: [[{ text: '▶ Eksekusi AI', callback_data: `exec:${tk.id}` }]] } : null,
          fetchFn,
        });
        return { handled: true, action: 'detail', ticketId: tk.id };
      }
      if (action === 'resolve_rst' && tk && resolveRustrakFn) {
        const res = await resolveRustrakFn(tk);
        await sendTelegramMessage({
          token,
          chatId,
          threadId,
          text: res?.ok
            ? `✅ Issue Rustrak untuk <b>${escapeHtml(tk.id)}</b> berhasil ditandai <b>Resolved</b>.`
            : `⚠️ Gagal resolve Rustrak: ${escapeHtml(res?.error || 'error')}`,
          fetchFn,
        });
        return { handled: true, action: 'resolve_rst', ticketId: tk.id };
      }
      return { handled: true, action: 'unknown_callback' };
    }

    // 2. Incoming Text Message (Commands or Reply-to-Clarify)
    const msg = update.message;
    if (!msg || typeof msg.text !== 'string') return { handled: false };
    const chatId = String(msg.chat?.id || '');
    const threadId = msg.message_thread_id || null;
    const allowedFloors = allowedChats.get(chatId);
    if (!allowedFloors) {
      db?.logSecurityEvent?.('telegram', 'unauthorized_message', `chat=${chatId}`);
      return { handled: false, unauthorized: true };
    }

    const rawText = msg.text.trim();
    const replyToId = msg.reply_to_message?.message_id;

    // 2a. Direct Reply pada pesan PM Minta Klarifikasi -> otomatis clarify + lanjut eksekusi!
    if (replyToId && !rawText.startsWith('/')) {
      const mappedTicketId = clarifyMessageMap.get(`${chatId}:${replyToId}`);
      if (mappedTicketId) {
        const tk = filterFloorTickets(allowedFloors).find((t) => t.id === mappedTicketId);
        if (tk) {
          store?.clarify?.({ ticketId: tk.id, clarification: rawText });
          const updatedTk = store?.get?.()?.tickets?.find((t) => t.id === tk.id) || tk;
          await sendTelegramMessage({
            token,
            chatId,
            threadId,
            text: `💬 Klarifikasi untuk <b>${escapeHtml(tk.id)}</b> diterima. Melanjutkan eksekusi AI...`,
            fetchFn,
          });
          await executeTicketFromBot(updatedTk, token, chatId, threadId);
          return { handled: true, action: 'reply_clarify', ticketId: tk.id };
        }
      }
      return { handled: false };
    }

    if (!rawText.startsWith('/')) return { handled: false };
    const parts = rawText.split(/\s+/);
    const cmd = parts[0].split('@')[0].toLowerCase();
    const restText = rawText.slice(parts[0].length).trim();
    const floorList = [...allowedFloors].sort();
    const defaultFloor = floorList.includes(2) && !floorList.includes(1) ? 2 : floorList[0] || 1;

    if (cmd === '/start' || cmd === '/help') {
      const flDesc = floorList.map((f) => (f === 1 ? 'Lt.1 Inventori' : 'Lt.2 Akuntansi')).join(' & ');
      const helpText = [
        `🤖 <b>Bot Kantor AI (2-Arah)</b>`,
        `• Akses aktif: <b>${escapeHtml(flDesc)}</b>`,
        ``,
        `<b>Daftar Perintah:</b>`,
        `• <code>/status</code> — status AI live & ringkasan Kanban`,
        `• <code>/tasks</code> — daftar task aktif + tombol ▶ Eksekusi`,
        `• <code>/exec AMR-12</code> — jalankan Eksekusi AI untuk tiket tertentu`,
        `• <code>/stop</code> — hentikan eksekusi AI yang berjalan`,
        `• <code>/anomali</code> — jalankan cek anomali DB sekarang`,
        `• <code>/rustrak</code> — tarik isu bug Rustrak terbaru`,
        `• <code>/jawab AMR-12 jawaban...</code> — kirim klarifikasi PM & lanjutkan AI`,
        `<i>Tips: saat ada pesan "PM Minta Klarifikasi", cukup Reply langsung pesan tersebut!</i>`,
      ].join('\n');
      await sendTelegramMessage({ token, chatId, threadId, text: helpText, fetchFn });
      return { handled: true, action: 'help' };
    }

    if (cmd === '/status') {
      const execSt = executor?.getStatus?.() || {};
      const aiSnap = aiStore?.get?.() || {};
      const tks = filterFloorTickets(allowedFloors);
      const todo = tks.filter((t) => ticketKanbanColumn(t, execSt.runningTicketId) === 'todo').length;
      const prog = tks.filter((t) => ticketKanbanColumn(t, execSt.runningTicketId) === 'in_progress').length;
      const rev = tks.filter((t) => ticketKanbanColumn(t, execSt.runningTicketId) === 'review_qa').length;
      const done = tks.filter((t) => ticketKanbanColumn(t, execSt.runningTicketId) === 'done').length;
      const engLines = floorList.map((fl) => {
        const rd = aiSnap.floorReadiness?.[String(fl)];
        return `• Engine Lt.${fl}: <b>${escapeHtml(rd?.label || 'Antigravity')}</b> (${rd?.ready ? 'Siap' : 'Perlu Login'})`;
      });
      const text = [
        `📊 <b>Status Kantor AI</b>`,
        `• Eksekutor: <b>${execSt.status === 'running' ? `Berjalan (${escapeHtml(execSt.runningTicketId)})` : 'Standby / Idle'}</b>`,
        ...engLines,
        `• Kanban: <b>${todo}</b> To Do · <b>${prog}</b> Progress · <b>${rev}</b> Review · <b>${done}</b> Done`,
      ].join('\n');
      await sendTelegramMessage({ token, chatId, threadId, text, fetchFn });
      return { handled: true, action: 'status' };
    }

    if (cmd === '/tasks') {
      const activeTks = filterFloorTickets(allowedFloors).filter((t) => t.stage !== 'done').slice(0, 8);
      if (activeTks.length === 0) {
        await sendTelegramMessage({ token, chatId, threadId, text: '✅ Tidak ada task aktif yang menunggu di lantai Anda.', fetchFn });
        return { handled: true, action: 'tasks_empty' };
      }
      const lines = [
        `📌 <b>Task Aktif (${activeTks.length})</b>`,
        ...activeTks.map((t) => `• <b>${escapeHtml(t.id)}</b> [${escapeHtml(t.stage)}] ${escapeHtml(t.title.slice(0, 72))}`),
      ];
      const keyboard = activeTks.slice(0, 5).map((t) => [
        { text: `▶ Eksekusi ${t.id}`, callback_data: `exec:${t.id}` },
        { text: `📋 Detail`, callback_data: `detail:${t.id}` },
      ]);
      await sendTelegramMessage({ token, chatId, threadId, text: lines.join('\n'), replyMarkup: { inline_keyboard: keyboard }, fetchFn });
      return { handled: true, action: 'tasks' };
    }

    if (cmd === '/exec') {
      const tid = restText.split(/\s+/)[0] || '';
      const tk = filterFloorTickets(allowedFloors).find((t) => t.id.toLowerCase() === tid.toLowerCase());
      if (!tk) {
        await sendTelegramMessage({ token, chatId, threadId, text: `⚠️ Gunakan: <code>/exec AMR-12</code>. Tiket "${escapeHtml(tid)}" tidak ditemukan di lantai Anda.`, fetchFn });
        return { handled: true, action: 'exec_not_found' };
      }
      await executeTicketFromBot(tk, token, chatId, threadId);
      return { handled: true, action: 'exec', ticketId: tk.id };
    }

    if (cmd === '/stop') {
      const runningId = executor?.getStatus?.()?.runningTicketId;
      if (!runningId) {
        await sendTelegramMessage({ token, chatId, threadId, text: 'ℹ️ Tidak ada eksekusi AI yang sedang berjalan.', fetchFn });
      } else {
        executor.stopExecution();
        await sendTelegramMessage({ token, chatId, threadId, text: `🛑 Eksekusi <b>${escapeHtml(runningId)}</b> dihentikan.`, fetchFn });
      }
      return { handled: true, action: 'stop' };
    }

    if (cmd === '/jawab') {
      const m = restText.match(/^(\S+)\s+([\s\S]+)$/);
      if (!m) {
        await sendTelegramMessage({ token, chatId, threadId, text: '⚠️ Format: <code>/jawab AMR-12 jawaban klarifikasi Anda</code>', fetchFn });
        return { handled: true, action: 'jawab_invalid' };
      }
      const [, tid, answer] = m;
      const tk = filterFloorTickets(allowedFloors).find((t) => t.id.toLowerCase() === tid.toLowerCase());
      if (!tk) {
        await sendTelegramMessage({ token, chatId, threadId, text: `⚠️ Tiket <code>${escapeHtml(tid)}</code> tidak ditemukan di lantai Anda.`, fetchFn });
        return { handled: true, action: 'jawab_not_found' };
      }
      store?.clarify?.({ ticketId: tk.id, clarification: answer.trim() });
      const updatedTk = store?.get?.()?.tickets?.find((t) => t.id === tk.id) || tk;
      await sendTelegramMessage({ token, chatId, threadId, text: `💬 Klarifikasi untuk <b>${escapeHtml(tk.id)}</b> tersimpan. Melanjutkan eksekusi AI...`, fetchFn });
      await executeTicketFromBot(updatedTk, token, chatId, threadId);
      return { handled: true, action: 'jawab', ticketId: tk.id };
    }

    if (cmd === '/anomali' && runAuditFn) {
      const appKey = defaultFloor === 2 ? 'akuntansi' : 'inventori';
      await sendTelegramMessage({ token, chatId, threadId, text: `🔎 Menjalankan audit anomali Lt.${defaultFloor} (${appKey})...`, fetchFn });
      const res = await runAuditFn(appKey).catch((err) => ({ mode: 'error', mcp: { error: err?.message } }));
      const total = res?.mcp?.totalCount ?? 0;
      const msgOut = res?.mode === 'mcp_live'
        ? `${total > 0 ? '⚠️' : '🟢'} Audit selesai: <b>${total} temuan anomali</b> (${appKey}).`
        : `⚠️ Audit gagal: ${escapeHtml(res?.mcp?.error || 'MCP tidak tersedia')}`;
      await sendTelegramMessage({ token, chatId, threadId, text: msgOut, fetchFn });
      return { handled: true, action: 'anomali' };
    }

    if (cmd === '/rustrak' && runRustrakSyncFn) {
      const res = await runRustrakSyncFn(defaultFloor).catch((err) => ({ ok: false, message: err?.message }));
      await sendTelegramMessage({
        token,
        chatId,
        threadId,
        text: `🔍 Sync Rustrak Lt.${defaultFloor}: ${escapeHtml(res?.message || 'selesai')}`,
        fetchFn,
      });
      return { handled: true, action: 'rustrak' };
    }

    await sendTelegramMessage({ token, chatId, threadId, text: 'ℹ️ Perintah tidak dikenal. Ketik <code>/help</code> untuk melihat daftar perintah.', fetchFn });
    return { handled: true, action: 'unknown' };
  };

  const runPollerLoop = async (state) => {
    while (state.active) {
      try {
        const res = await tgApiCall(
          state.token,
          'getUpdates',
          {
            offset: state.offset,
            timeout: 25,
            allowed_updates: ['message', 'callback_query'],
          },
          { timeoutMs: 35_000, fetchFn, signal: state.abortCtrl?.signal },
        );
        if (!state.active) break;
        if (!res.ok) {
          state.lastError = res.error || 'Polling error';
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        state.lastError = null;
        state.lastPollAt = new Date().toISOString();
        const updates = Array.isArray(res.result) ? res.result : [];
        for (const u of updates) {
          if (typeof u.update_id === 'number' && u.update_id >= state.offset) {
            state.offset = u.update_id + 1;
          }
          await handleIncomingUpdate(u, state).catch(() => undefined);
        }
      } catch {
        if (!state.active) break;
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  };

  const syncPollers = () => {
    const desired = buildBotGroups();
    for (const [tok, st] of [...pollers.entries()]) {
      if (!desired.has(tok)) {
        st.active = false;
        try { st.abortCtrl?.abort(); } catch { /* ignore */ }
        pollers.delete(tok);
      } else {
        st.allowedChats = desired.get(tok).allowedChats;
      }
    }
    for (const [tok, grp] of desired.entries()) {
      if (pollers.has(tok)) continue;
      const st = {
        token: tok,
        allowedChats: grp.allowedChats,
        abortCtrl: new AbortController(),
        offset: 0,
        active: true,
        lastPollAt: null,
        lastError: null,
      };
      pollers.set(tok, st);
      runPollerLoop(st).catch(() => undefined);
    }
  };

  const stop = () => {
    for (const st of pollers.values()) {
      st.active = false;
      try { st.abortCtrl?.abort(); } catch { /* ignore */ }
    }
    pollers.clear();
  };

  const getPollerStats = () => ({
    activeBots: pollers.size,
    running: pollers.size > 0,
    lastError: [...pollers.values()].find((p) => p.lastError)?.lastError || null,
  });

  return {
    start: syncPollers,
    syncPollers,
    stop,
    getPollerStats,
    rememberClarifyMessage,
    handleIncomingUpdate,
  };
}
