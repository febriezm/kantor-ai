import nodemailer from 'nodemailer';
import { findApp, getClockPartsInZone } from '../src/workflow.ts';

const SECRET_KEY = 'email_config';
const LAST_ANOMALY_STATUS_KEY = 'email_last_anomaly_status';
const LAST_VERIFY_STATUS_KEY = 'email_last_verify_status';
const LAST_TEST_STATUS_KEY = 'email_last_test_status';
const LAST_TASK_STATUS_KEY = 'email_last_task_status';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEmailList(raw) {
  if (Array.isArray(raw)) {
    raw = raw.join(',');
  }
  const tokens = String(raw || '')
    .split(/[,;\s\n]+/)
    .map((x) => x.trim())
    .filter((x) => EMAIL_RE.test(x));
  const seen = new Set();
  const out = [];
  for (const addr of tokens) {
    const lower = addr.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(addr);
    }
  }
  return out;
}

function maskSecret(val = '') {
  const s = String(val || '').trim();
  if (!s) return null;
  if (s.length <= 4) return '••••';
  return `••••${s.slice(-4)}`;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function readStoredEmailConfig(db) {
  if (!db) return null;
  try {
    const raw = db.getSecret?.(SECRET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStoredEmailConfig(db, patch = {}) {
  if (!db) throw new Error('Database terenkripsi tidak tersedia.');
  const prev = readStoredEmailConfig(db) || {};
  const next = { ...prev };
  const assignStr = (k, val) => {
    if (val === undefined) return;
    const s = String(val ?? '').trim();
    if (!s) delete next[k];
    else next[k] = s;
  };
  if (patch.clearAll) {
    db.deleteKey?.(SECRET_KEY);
    return null;
  }
  if (patch.clearSmtp) {
    delete next.host;
    delete next.port;
    delete next.secure;
    delete next.user;
    delete next.pass;
    delete next.from;
  }
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  assignStr('host', patch.host);
  if (patch.port !== undefined) {
    const p = Number(patch.port);
    if (Number.isFinite(p) && p > 0 && p <= 65535) next.port = p;
    else if (patch.port === '' || patch.port === null) delete next.port;
  }
  if (typeof patch.secure === 'boolean') next.secure = patch.secure;
  assignStr('user', patch.user);
  if (patch.pass !== undefined && String(patch.pass).trim() !== '') {
    next.pass = String(patch.pass).trim();
  } else if (patch.clearPass) {
    delete next.pass;
  }
  assignStr('from', patch.from);
  if (patch.toGlobal !== undefined) {
    const s = parseEmailList(patch.toGlobal).join(', ');
    if (!s) delete next.toGlobal;
    else next.toGlobal = s;
  }
  if (patch.toFloor1 !== undefined) {
    const s = parseEmailList(patch.toFloor1).join(', ');
    if (!s) delete next.toFloor1;
    else next.toFloor1 = s;
  }
  if (patch.toFloor2 !== undefined) {
    const s = parseEmailList(patch.toFloor2).join(', ');
    if (!s) delete next.toFloor2;
    else next.toFloor2 = s;
  }
  next.updatedAt = new Date().toISOString();
  db.setSecret(SECRET_KEY, JSON.stringify(next));
  return next;
}

export function resolveEmailConfig(env = process.env, opts = {}) {
  const stored = readStoredEmailConfig(opts.db) || {};
  const envEnabledRaw = String(env.EMAIL_ENABLED ?? env.SMTP_ENABLED ?? 'true').trim().toLowerCase();
  const envEnabled = envEnabledRaw !== 'false' && envEnabledRaw !== '0';
  const enabled = typeof stored.enabled === 'boolean' ? stored.enabled : envEnabled;

  const host = String(stored.host || env.SMTP_HOST || '').trim();
  const rawPort = stored.port ?? Number(env.SMTP_PORT || 0);
  const port = Number.isFinite(Number(rawPort)) && Number(rawPort) > 0 ? Number(rawPort) : 587;
  const envSecureRaw = String(env.SMTP_SECURE || '').trim().toLowerCase();
  const envSecure = envSecureRaw ? envSecureRaw === 'true' || envSecureRaw === '1' : port === 465;
  const secure = typeof stored.secure === 'boolean' ? stored.secure : stored.port ? port === 465 : envSecure;

  const user = String(stored.user || env.SMTP_USER || '').trim();
  const pass = String(stored.pass || env.SMTP_PASS || '').trim();
  const from = String(stored.from || env.SMTP_FROM || user || 'kantor-ai@localhost').trim();

  const toGlobalRaw = stored.toGlobal !== undefined ? stored.toGlobal : (env.EMAIL_TO_GLOBAL || env.EMAIL_TO || '');
  const toFloor1Raw = stored.toFloor1 !== undefined ? stored.toFloor1 : (env.EMAIL_TO_1 || '');
  const toFloor2Raw = stored.toFloor2 !== undefined ? stored.toFloor2 : (env.EMAIL_TO_2 || '');

  const toGlobalList = parseEmailList(toGlobalRaw);
  const toFloor1List = parseEmailList(toFloor1Raw);
  const toFloor2List = parseEmailList(toFloor2Raw);

  const hasStoredSmtp = Boolean(stored.host || stored.user || stored.pass || stored.from);
  const hasEnvSmtp = Boolean(env.SMTP_HOST || env.SMTP_USER || env.SMTP_PASS);
  const smtpSource = hasStoredSmtp ? 'db_secret' : hasEnvSmtp ? 'env' : 'none';

  const hasStoredRecipients = Boolean(stored.toGlobal || stored.toFloor1 || stored.toFloor2);
  const hasEnvRecipients = Boolean(env.EMAIL_TO_GLOBAL || env.EMAIL_TO || env.EMAIL_TO_1 || env.EMAIL_TO_2);
  const recipientsSource = hasStoredRecipients ? 'db_secret' : hasEnvRecipients ? 'env' : 'none';

  const smtpConfigured = Boolean(host && (!user || pass));
  const anyRecipientConfigured = Boolean(toGlobalList.length || toFloor1List.length || toFloor2List.length);

  return {
    enabled,
    host,
    port,
    secure,
    user,
    pass,
    from,
    toGlobalList,
    toFloor1List,
    toFloor2List,
    smtpConfigured,
    anyRecipientConfigured,
    configured: Boolean(enabled && smtpConfigured && anyRecipientConfigured),
    smtpSource,
    recipientsSource,
    publicUrl: String(env.APP_PUBLIC_URL || 'https://kantor.aurora-ai-rnd.web.id').trim(),
    updatedAt: stored.updatedAt || null,
  };
}

export function getEmailStatus(env = process.env, opts = {}) {
  const cfg = resolveEmailConfig(env, opts);
  const lastAnomalyDelivery = opts.db?.getJson?.(LAST_ANOMALY_STATUS_KEY, null) || null;
  const lastVerifyStatus = opts.db?.getJson?.(LAST_VERIFY_STATUS_KEY, null) || null;
  const lastTestStatus = opts.db?.getJson?.(LAST_TEST_STATUS_KEY, null) || null;
  const lastTaskDelivery = opts.db?.getJson?.(LAST_TASK_STATUS_KEY, null) || null;
  return {
    enabled: cfg.enabled,
    smtpConfigured: cfg.smtpConfigured,
    anyRecipientConfigured: cfg.anyRecipientConfigured,
    configured: cfg.configured,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    user: cfg.user,
    from: cfg.from,
    hasPass: Boolean(cfg.pass),
    passMask: maskSecret(cfg.pass),
    toGlobalList: cfg.toGlobalList,
    toFloor1List: cfg.toFloor1List,
    toFloor2List: cfg.toFloor2List,
    toGlobalText: cfg.toGlobalList.join(', '),
    toFloor1Text: cfg.toFloor1List.join(', '),
    toFloor2Text: cfg.toFloor2List.join(', '),
    smtpSource: cfg.smtpSource,
    recipientsSource: cfg.recipientsSource,
    updatedAt: cfg.updatedAt,
    lastAnomalyDelivery,
    lastVerifyStatus,
    lastTestStatus,
    lastTaskDelivery,
  };
}

export function resolveAnomalyEmailTargets(cfg, floorReports = []) {
  const ordered = [...floorReports].sort((a, b) => Number(a.floor || 1) - Number(b.floor || 1));
  const globalRecipients = parseEmailList(cfg.toGlobalList);
  const globalSet = new Set(globalRecipients.map((e) => e.toLowerCase()));
  const floor1Recipients = parseEmailList(cfg.toFloor1List).filter((e) => !globalSet.has(e.toLowerCase()));
  const floor2Recipients = parseEmailList(cfg.toFloor2List).filter((e) => !globalSet.has(e.toLowerCase()));

  const targets = [];
  if (globalRecipients.length > 0 && ordered.length > 0) {
    targets.push({
      scope: 'global',
      scopeLabel: 'Global (Seluruh Lantai · Lt. 1 & Lt. 2)',
      scopeShort: 'Seluruh Lantai',
      to: globalRecipients,
      reports: ordered,
    });
  }
  const f1Reports = ordered.filter((r) => Number(r.floor) === 1);
  if (floor1Recipients.length > 0 && f1Reports.length > 0) {
    targets.push({
      scope: 'floor1',
      scopeLabel: 'Lantai 1 · Inventori',
      scopeShort: 'Lt. 1 Inventori',
      to: floor1Recipients,
      reports: f1Reports,
    });
  }
  const f2Reports = ordered.filter((r) => Number(r.floor) === 2);
  if (floor2Recipients.length > 0 && f2Reports.length > 0) {
    targets.push({
      scope: 'floor2',
      scopeLabel: 'Lantai 2 · Akuntansi',
      scopeShort: 'Lt. 2 Akuntansi',
      to: floor2Recipients,
      reports: f2Reports,
    });
  }
  return targets;
}

export function buildAnomalyEmailMessage({
  scope = 'global',
  scopeLabel = 'Global (Seluruh Lantai · Lt. 1 & Lt. 2)',
  scopeShort,
  reports = [],
  dateLabel = '',
  timeLabel = '09:00',
  publicUrl = '',
}) {
  const shortTag = scopeShort || (scope === 'floor1' ? 'Lt. 1 Inventori' : scope === 'floor2' ? 'Lt. 2 Akuntansi' : 'Seluruh Lantai');
  const totalCount = reports.reduce((s, r) => s + (r.ok ? Number(r.totalCount || 0) : 0), 0);
  const failedReports = reports.filter((r) => !r.ok);
  const isClean = failedReports.length === 0 && totalCount === 0;

  let subject;
  if (failedReports.length > 0 && totalCount === 0) {
    subject = `[Kantor AI] Audit Anomali (${shortTag}) · Perlu Cek DB — ${dateLabel}`;
  } else if (totalCount > 0) {
    subject = `[Kantor AI] ${totalCount} Temuan Anomali (${shortTag}) — ${dateLabel}`;
  } else {
    subject = `[Kantor AI] Audit Anomali Nihil / Aman 0 Kasus (${shortTag}) — ${dateLabel}`;
  }

  const lines = [
    `KANTOR AI — LAPORAN AUDIT ANOMALI HARIAN`,
    `Lingkup : ${scopeLabel}`,
    `Waktu   : ${dateLabel} · ${timeLabel} WIB`,
    `Total   : ${totalCount} kasus${failedReports.length > 0 ? ` (${failedReports.length} database gagal diakses)` : ''}`,
    ``,
  ];

  for (const r of reports) {
    lines.push(`=== Lantai ${r.floor} · ${r.appName} (${r.database || r.appKey}) ===`);
    if (!r.ok) {
      lines.push(`Status: GAGAL CEK — ${r.error || 'Tidak dapat terhubung ke MCP DB.'}`);
    } else if (Number(r.totalCount || 0) === 0) {
      lines.push(`Status: AMAN (0 temuan anomali)`);
      for (const d of r.details || []) {
        lines.push(`- ${d.judul}: ${d.rincian}`);
      }
    } else {
      lines.push(`Status: DITEMUKAN ${r.totalCount} KASUS ANOMALI`);
      for (const d of r.details || []) {
        lines.push(`- [${String(d.tingkat || 'sedang').toUpperCase()}] ${d.judul} (${d.jumlah} data · ${d.tabel})`);
        if (d.rincian) lines.push(`  ${d.rincian}`);
      }
    }
    lines.push(``);
  }
  if (publicUrl) {
    lines.push(`Buka Dashboard Kantor AI: ${publicUrl}`);
  }

  const summaryBg = isClean ? '#ecfdf5' : totalCount > 0 ? '#fef2f2' : '#fffbeb';
  const summaryBorder = isClean ? '#10b981' : totalCount > 0 ? '#ef4444' : '#f59e0b';
  const summaryColor = isClean ? '#065f46' : totalCount > 0 ? '#991b1b' : '#92400e';
  const summaryTitle = isClean
    ? 'Database Aman — 0 Temuan Anomali'
    : totalCount > 0
      ? `Ditemukan ${totalCount} Data Anomali Perlu Ditindaklanjuti`
      : 'Sebagian Pemeriksaan Database Gagal Terhubung';

  const floorSectionsHtml = reports
    .map((r) => {
      const floorCount = Number(r.totalCount || 0);
      const badgeBg = !r.ok ? '#fef3c7' : floorCount > 0 ? '#fee2e2' : '#d1fae5';
      const badgeFg = !r.ok ? '#92400e' : floorCount > 0 ? '#991b1b' : '#065f46';
      const badgeLabel = !r.ok ? 'Gagal Cek DB' : floorCount > 0 ? `${floorCount} Kasus` : '0 Kasus · Aman';

      let bodyHtml = '';
      if (!r.ok) {
        bodyHtml = `<div style="padding:12px 14px;background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;color:#92400e;font-size:13px;">
          <strong>Pemeriksaan MCP DB gagal:</strong> ${escapeHtml(r.error || 'Koneksi atau query gagal dijalankan.')}
        </div>`;
      } else {
        const rowsHtml = (r.details || [])
          .map((d) => {
            const qty = Number(d.jumlah || 0);
            const sev = String(d.tingkat || 'sedang').toLowerCase();
            const sevBg = qty === 0 ? '#ecfdf5' : sev === 'tinggi' ? '#fee2e2' : '#fef3c7';
            const sevFg = qty === 0 ? '#065f46' : sev === 'tinggi' ? '#991b1b' : '#92400e';
            const sevText = qty === 0 ? 'AMAN' : sev.toUpperCase();
            return `<tr>
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;vertical-align:top;">
                <div style="font-weight:700;color:#0f172a;font-size:13px;margin-bottom:3px;">${escapeHtml(d.judul)}</div>
                <div style="color:#475569;font-size:12px;line-height:1.45;">${escapeHtml(d.rincian)}</div>
                <div style="color:#64748b;font-size:11px;margin-top:4px;">Sumber: <code>${escapeHtml(d.tabel || '-')}</code></div>
              </td>
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:center;vertical-align:top;white-space:nowrap;">
                <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${sevBg};color:${sevFg};font-size:11px;font-weight:700;">${sevText}</span>
              </td>
              <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;text-align:right;vertical-align:top;font-weight:700;color:#0f172a;font-size:13px;white-space:nowrap;">
                ${qty.toLocaleString('id-ID')}
              </td>
            </tr>`;
          })
          .join('');
        bodyHtml = `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f8fafc;">
              <th align="left" style="padding:8px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;border-bottom:1px solid #e2e8f0;">Temuan &amp; Rincian</th>
              <th align="center" style="padding:8px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;border-bottom:1px solid #e2e8f0;">Status</th>
              <th align="right" style="padding:8px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;color:#64748b;border-bottom:1px solid #e2e8f0;">Jumlah</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`;
      }

      return `<div style="margin-top:18px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <span style="font-size:15px;font-weight:700;color:#0f172a;">Lantai ${escapeHtml(r.floor)} · ${escapeHtml(r.appName)} <span style="font-weight:500;color:#64748b;font-size:12px;">(${escapeHtml(r.database || r.appKey)})</span></span>
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${badgeBg};color:${badgeFg};font-size:11px;font-weight:700;margin-left:8px;">${badgeLabel}</span>
        </div>
        ${bodyHtml}
      </div>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 6px 24px rgba(15,23,42,0.08);">
    <div style="background:linear-gradient(135deg,#0f172a,#1e293b);padding:20px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#7dd3fc;font-weight:700;">PT Aurora Tekno Global · Kantor AI</div>
      <h1 style="margin:6px 0 4px;font-size:20px;line-height:1.3;color:#ffffff;">Laporan Audit Anomali Harian (09:00 WIB)</h1>
      <div style="font-size:13px;color:#cbd5e1;">${escapeHtml(scopeLabel)} · ${escapeHtml(dateLabel)} pukul ${escapeHtml(timeLabel)} WIB</div>
    </div>
    <div style="padding:20px 24px;">
      <div style="padding:14px 16px;border-radius:10px;background:${summaryBg};border:1px solid ${summaryBorder};color:${summaryColor};">
        <div style="font-weight:700;font-size:15px;">${escapeHtml(summaryTitle)}</div>
        <div style="font-size:12px;margin-top:4px;opacity:0.9;">PDAM Tirta Sukapura · Total terhitung: <strong>${totalCount.toLocaleString('id-ID')} kasus</strong></div>
      </div>
      ${floorSectionsHtml}
      ${
        publicUrl
          ? `<div style="margin-top:20px;text-align:center;">
              <a href="${escapeHtml(publicUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;">Buka Dashboard Kantor AI</a>
            </div>`
          : ''
      }
    </div>
    <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center;">
      Email ini dikirim otomatis oleh Scheduler Audit Anomali Kantor AI pada pukul ${escapeHtml(timeLabel)} WIB.
    </div>
  </div>
</body>
</html>`;

  return {
    subject,
    text: lines.join('\n'),
    html,
    totalCount,
  };
}

function createSmtpTransport(cfg, env = process.env, transportFactory) {
  if (typeof transportFactory === 'function') {
    return transportFactory(cfg);
  }
  const rejectUnauthorized = String(env.SMTP_TLS_REJECT_UNAUTH ?? 'true').trim().toLowerCase() !== 'false';
  const transportOpts = {
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    tls: { rejectUnauthorized },
  };
  if (cfg.user || cfg.pass) {
    transportOpts.auth = { user: cfg.user, pass: cfg.pass };
  }
  return nodemailer.createTransport(transportOpts);
}

export async function sendAnomalyEmails({
  env = process.env,
  db = null,
  floorReports = [],
  dateLabel = '',
  timeLabel = '09:00',
  publicUrl,
  transportFactory,
  recordHistory = true,
} = {}) {
  const cfg = resolveEmailConfig(env, { db });
  if (!cfg.enabled) {
    return { ok: false, skipped: 'disabled', deliveries: [] };
  }
  if (!cfg.smtpConfigured) {
    return { ok: false, skipped: 'smtp_not_configured', error: 'SMTP Host / kredensial belum disetel.', deliveries: [] };
  }
  const targets = resolveAnomalyEmailTargets(cfg, floorReports);
  if (targets.length === 0) {
    return { ok: false, skipped: 'no_recipients', error: 'Penerima email (Global / Lt. 1 / Lt. 2) belum diisi.', deliveries: [] };
  }

  const resolvedUrl = publicUrl !== undefined ? publicUrl : cfg.publicUrl;
  const transporter = createSmtpTransport(cfg, env, transportFactory);
  const deliveries = [];

  for (const target of targets) {
    const msg = buildAnomalyEmailMessage({
      scope: target.scope,
      scopeLabel: target.scopeLabel,
      scopeShort: target.scopeShort,
      reports: target.reports,
      dateLabel,
      timeLabel,
      publicUrl: resolvedUrl,
    });
    try {
      const info = await transporter.sendMail({
        from: cfg.from,
        to: target.to.join(', '),
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      deliveries.push({
        scope: target.scope,
        scopeLabel: target.scopeLabel,
        to: target.to,
        totalCount: msg.totalCount,
        ok: true,
        messageId: info?.messageId || null,
      });
    } catch (err) {
      deliveries.push({
        scope: target.scope,
        scopeLabel: target.scopeLabel,
        to: target.to,
        totalCount: msg.totalCount,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const okAny = deliveries.some((d) => d.ok);
  const okAll = deliveries.length > 0 && deliveries.every((d) => d.ok);
  const summary = {
    at: new Date().toISOString(),
    dateLabel,
    timeLabel,
    ok: okAll,
    partialOk: okAny && !okAll,
    deliveries,
  };

  if (recordHistory && db) {
    db.setJson?.(LAST_ANOMALY_STATUS_KEY, summary);
    const desc = deliveries
      .map((d) => `${d.scope}->${d.to.join(',')}:${d.ok ? 'ok' : `err(${d.error})`}`)
      .join('; ');
    db.logSecurityEvent?.('email', okAll ? 'anomaly_sent' : 'anomaly_error', desc);
  }

  return {
    ok: okAll,
    partialOk: okAny && !okAll,
    deliveries,
    summary,
    ...(okAll ? {} : { error: deliveries.find((d) => !d.ok)?.error || 'Sebagian email gagal dikirim.' }),
  };
}

export async function verifySmtpConnection({
  env = process.env,
  db = null,
  transportFactory,
  recordHistory = true,
} = {}) {
  const cfg = resolveEmailConfig(env, { db });
  if (!cfg.smtpConfigured) {
    return { ok: false, skipped: 'smtp_not_configured', error: 'SMTP Host / kredensial belum lengkap.' };
  }
  const transporter = createSmtpTransport(cfg, env, transportFactory);
  if (typeof transporter?.verify !== 'function') {
    return { ok: true, skipped: 'verify_not_supported', host: cfg.host, port: cfg.port };
  }
  try {
    await transporter.verify();
    const status = {
      at: new Date().toISOString(),
      ok: true,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      user: cfg.user || null,
      error: null,
    };
    if (recordHistory && db) {
      db.setJson?.(LAST_VERIFY_STATUS_KEY, status);
    }
    return { ok: true, status };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const status = {
      at: new Date().toISOString(),
      ok: false,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      user: cfg.user || null,
      error: errorMsg,
    };
    if (recordHistory && db) {
      db.setJson?.(LAST_VERIFY_STATUS_KEY, status);
    }
    return { ok: false, error: errorMsg, status };
  }
}

export async function sendTestEmail({
  env = process.env,
  db = null,
  to = '',
  scope = 'auto',
  transportFactory,
} = {}) {
  const cfg = resolveEmailConfig(env, { db });
  if (!cfg.smtpConfigured) {
    return { ok: false, error: 'SMTP_HOST / kredensial SMTP belum lengkap.' };
  }
  let recipients = parseEmailList(to);
  let resolvedScope = scope;
  if (recipients.length === 0) {
    if (scope === 'floor1') recipients = cfg.toFloor1List;
    else if (scope === 'floor2') recipients = cfg.toFloor2List;
    else if (scope === 'global') recipients = cfg.toGlobalList;
    else {
      if (cfg.toGlobalList.length > 0) {
        recipients = cfg.toGlobalList;
        resolvedScope = 'global';
      } else if (cfg.toFloor1List.length > 0) {
        recipients = cfg.toFloor1List;
        resolvedScope = 'floor1';
      } else {
        recipients = cfg.toFloor2List;
        resolvedScope = 'floor2';
      }
    }
  }
  if (recipients.length === 0) {
    return { ok: false, error: 'Isi minimal satu alamat email penerima untuk uji pengiriman.' };
  }

  const scopeText =
    resolvedScope === 'floor1'
      ? 'Lantai 1 · Inventori'
      : resolvedScope === 'floor2'
        ? 'Lantai 2 · Akuntansi'
        : 'Global (Seluruh Lantai)';
  const transporter = createSmtpTransport(cfg, env, transportFactory);
  try {
    const info = await transporter.sendMail({
      from: cfg.from,
      to: recipients.join(', '),
      subject: `[Kantor AI] Tes Koneksi Email SMTP (${scopeText})`,
      text: `Tes pengiriman email dari Kantor AI (PT Aurora Tekno Global) berhasil.\nLingkup: ${scopeText}\nPenerima: ${recipients.join(', ')}\nHost SMTP: ${cfg.host}:${cfg.port}`,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;padding:18px;border:1px solid #cbd5e1;border-radius:10px;max-width:520px;background:#ffffff;color:#0f172a;">
      <h2 style="margin:0 0 8px;font-size:17px;">Tes Email Kantor AI Berhasil</h2>
      <p style="margin:0 0 10px;font-size:13px;color:#334155;">Koneksi SMTP sudah siap untuk mengirim notifikasi laporan anomali harian pukul 09:00 WIB.</p>
      <div style="font-size:12px;color:#475569;line-height:1.6;">
        <div><strong>Lingkup:</strong> ${escapeHtml(scopeText)}</div>
        <div><strong>Penerima:</strong> ${escapeHtml(recipients.join(', '))}</div>
        <div><strong>SMTP:</strong> ${escapeHtml(cfg.host)}:${escapeHtml(cfg.port)} (${cfg.secure ? 'TLS/SSL' : 'STARTTLS'})</div>
      </div>
    </div>`,
    });

    const nowIso = new Date().toISOString();
    db?.setJson?.(LAST_TEST_STATUS_KEY, {
      at: nowIso,
      ok: true,
      scope: resolvedScope,
      to: recipients,
      messageId: info?.messageId || null,
      error: null,
    });
    db?.setJson?.(LAST_VERIFY_STATUS_KEY, {
      at: nowIso,
      ok: true,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      user: cfg.user || null,
      error: null,
    });
    db?.logSecurityEvent?.('email', 'test_sent', `${resolvedScope} -> ${recipients.join(', ')}`);
    return {
      ok: true,
      scope: resolvedScope,
      to: recipients,
      messageId: info?.messageId || null,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const nowIso = new Date().toISOString();
    db?.setJson?.(LAST_TEST_STATUS_KEY, {
      at: nowIso,
      ok: false,
      scope: resolvedScope,
      to: recipients,
      messageId: null,
      error: errorMsg,
    });
    db?.setJson?.(LAST_VERIFY_STATUS_KEY, {
      at: nowIso,
      ok: false,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      user: cfg.user || null,
      error: errorMsg,
    });
    db?.logSecurityEvent?.('email', 'test_error', `${resolvedScope} -> ${errorMsg}`);
    return {
      ok: false,
      scope: resolvedScope,
      to: recipients,
      error: errorMsg,
    };
  }
}

export function resolveTaskEmailTargets(cfg, ticket) {
  const app = findApp(ticket?.appKey || 'inventori');
  const floor = Number(app?.floor || 1);
  const globalRecipients = parseEmailList(cfg.toGlobalList);
  const globalSet = new Set(globalRecipients.map((e) => e.toLowerCase()));
  const rawFloorList = floor === 2 ? cfg.toFloor2List : cfg.toFloor1List;
  const floorRecipients = parseEmailList(rawFloorList).filter((e) => !globalSet.has(e.toLowerCase()));

  const targets = [];
  if (globalRecipients.length > 0) {
    targets.push({
      scope: 'global',
      scopeLabel: `Global (Seluruh Lantai · Task Lt. ${floor} ${app.nama})`,
      to: globalRecipients,
    });
  }
  if (floorRecipients.length > 0) {
    targets.push({
      scope: floor === 2 ? 'floor2' : 'floor1',
      scopeLabel: `Lantai ${floor} · ${app.nama}`,
      to: floorRecipients,
    });
  }
  return { app, floor, targets };
}

export function buildTaskCompletedEmailMessage({
  ticket = {},
  app = findApp(ticket?.appKey || 'inventori'),
  scopeLabel = '',
  trigger = 'ai_execution',
  durationSec = null,
  featureBranch = '',
  branchPushed = false,
  dateLabel = '',
  timeLabel = '',
  publicUrl = 'https://kantor.aurora-ai-rnd.web.id',
} = {}) {
  const ticketId = String(ticket?.id || 'TASK').trim();
  const title = String(ticket?.title || 'Task Maintenance').trim();
  const shortTitle = title.length > 64 ? `${title.slice(0, 61)}…` : title;
  const pdam = String(ticket?.pdam || app?.pdam || 'PDAM Tirta Sukapura').trim();
  const branch = String(featureBranch || ticket?.devBranch || '').trim();
  const kindMap = { error: 'URGENT', bug: 'BUG', request: 'REQUEST' };
  const kindLabel = kindMap[String(ticket?.kind || '').toLowerCase()] || 'TASK';
  const sourceLabel =
    ticket?.source === 'amora'
      ? `Amora${ticket?.externalId ? ` (#${ticket.externalId})` : ''}`
      : ticket?.source === 'whatsapp_amora'
        ? 'WhatsApp → Amora'
        : 'Buat Task Manual';

  const triggerLabel =
    trigger === 'kanban_manual'
      ? 'Dipindahkan ke kolom Done (Kanban)'
      : trigger === 'workflow_advance'
        ? 'Diselesaikan via Alur Kerja Kantor AI'
        : `Eksekusi AI Selesai${Number.isFinite(Number(durationSec)) && Number(durationSec) > 0 ? ` (${Math.round(Number(durationSec))} detik)` : ''}`;

  const checklist = Array.isArray(ticket?.checklist) ? ticket.checklist : [];
  const doneChecklistCount = checklist.filter((c) => c?.done).length;
  const summaryText = String(ticket?.reportSummary || '').trim();
  const dbQueryText = String(ticket?.dbQuery || '').trim();

  const subject = `[Kantor AI] Task Selesai: ${ticketId} · ${shortTitle} (Lt. ${app.floor} ${app.nama})`;

  const lines = [
    `KANTOR AI — NOTIFIKASI TASK SELESAI`,
    `ID Task  : ${ticketId}`,
    `Judul    : ${title}`,
    `Aplikasi : Lantai ${app.floor} · ${app.nama} (${pdam})`,
    `Jenis    : ${kindLabel} · Sumber: ${sourceLabel}`,
    `Status   : ${triggerLabel}`,
    `Waktu    : ${dateLabel} · ${timeLabel} WIB`,
    ...(branch ? [`Branch   : ${branch}${branchPushed ? ' (Sudah di-push ke origin)' : ''}`] : []),
    ...(scopeLabel ? [`Penerima : ${scopeLabel}`] : []),
    ...(checklist.length > 0
      ? [
          ``,
          `Checklist (${doneChecklistCount}/${checklist.length} selesai):`,
          ...checklist.map((c) => `- [${c?.done ? 'x' : ' '}] ${String(c?.text || '').trim()}`),
        ]
      : []),
    ...(summaryText ? [``, `Ringkasan Laporan:`, summaryText] : []),
    ...(dbQueryText ? [``, `Query SQL Database (Eksekusi Manual oleh Operator di ${app.mcpDb}):`, dbQueryText] : []),
    ...(publicUrl ? [``, `Buka Dashboard Kantor AI: ${publicUrl}`] : []),
  ];

  const checklistHtml =
    checklist.length > 0
      ? `<div style="margin-top:16px;">
          <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">
            Checklist (${doneChecklistCount}/${checklist.length} selesai)
          </div>
          <ul style="margin:0;padding:0;list-style:none;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
            ${checklist
              .map(
                (c, i) => `<li style="padding:8px 12px;${i > 0 ? 'border-top:1px solid #e2e8f0;' : ''}font-size:12px;color:${c?.done ? '#065f46' : '#475569'};background:${c?.done ? '#f0fdf4' : '#ffffff'};">
                  <strong>${c?.done ? '✓' : '○'}</strong> ${escapeHtml(c?.text || '')}
                </li>`,
              )
              .join('')}
          </ul>
        </div>`
      : '';

  const summaryHtml = summaryText
    ? `<div style="margin-top:16px;">
        <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:6px;">Ringkasan Hasil Pekerjaan</div>
        <div style="padding:12px 14px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#1e293b;font-size:12px;line-height:1.55;white-space:pre-wrap;">${escapeHtml(summaryText)}</div>
      </div>`
    : '';

  const dbQueryHtml = dbQueryText
    ? `<div style="margin-top:16px;">
        <div style="font-size:13px;font-weight:700;color:#92400e;margin-bottom:6px;">Query SQL Database (Eksekusi Manual · ${escapeHtml(app.mcpDb)})</div>
        <pre style="margin:0;padding:12px 14px;border-radius:8px;border:1px solid #f59e0b;background:#0f172a;color:#e2e8f0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;overflow-x:auto;">${escapeHtml(dbQueryText)}</pre>
      </div>`
    : '';

  const html = `<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 6px 24px rgba(15,23,42,0.08);">
    <div style="background:linear-gradient(135deg,#0f172a,#1e293b);padding:20px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#6ee7b7;font-weight:700;">PT Aurora Tekno Global · Kantor AI</div>
      <h1 style="margin:6px 0 4px;font-size:20px;line-height:1.3;color:#ffffff;">Task Selesai Dikerjakan</h1>
      <div style="font-size:13px;color:#cbd5e1;">Lantai ${escapeHtml(app.floor)} · ${escapeHtml(app.nama)} · ${escapeHtml(dateLabel)} pukul ${escapeHtml(timeLabel)} WIB</div>
    </div>
    <div style="padding:20px 24px;">
      <div style="padding:14px 16px;border-radius:10px;background:#ecfdf5;border:1px solid #10b981;color:#065f46;">
        <div style="font-weight:700;font-size:15px;">${escapeHtml(ticketId)} · ${escapeHtml(title)}</div>
        <div style="font-size:12px;margin-top:4px;">${escapeHtml(triggerLabel)}</div>
      </div>

      <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;font-size:13px;">
        <tbody>
          <tr>
            <td style="padding:9px 12px;background:#f8fafc;color:#64748b;font-weight:600;width:145px;border-bottom:1px solid #e2e8f0;">Aplikasi &amp; PDAM</td>
            <td style="padding:9px 12px;color:#0f172a;border-bottom:1px solid #e2e8f0;">Lantai ${escapeHtml(app.floor)} · ${escapeHtml(app.nama)} (${escapeHtml(pdam)})</td>
          </tr>
          <tr>
            <td style="padding:9px 12px;background:#f8fafc;color:#64748b;font-weight:600;border-bottom:1px solid #e2e8f0;">Jenis &amp; Sumber</td>
            <td style="padding:9px 12px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(kindLabel)} · ${escapeHtml(sourceLabel)}</td>
          </tr>
          <tr>
            <td style="padding:9px 12px;background:#f8fafc;color:#64748b;font-weight:600;${branch ? 'border-bottom:1px solid #e2e8f0;' : ''}">Waktu Selesai</td>
            <td style="padding:9px 12px;color:#0f172a;${branch ? 'border-bottom:1px solid #e2e8f0;' : ''}">${escapeHtml(dateLabel)} · ${escapeHtml(timeLabel)} WIB</td>
          </tr>
          ${
            branch
              ? `<tr>
                  <td style="padding:9px 12px;background:#f8fafc;color:#64748b;font-weight:600;">Branch Git</td>
                  <td style="padding:9px 12px;color:#0f172a;"><code>${escapeHtml(branch)}</code>${branchPushed ? ' <span style="display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:11px;font-weight:700;">Pushed ke origin</span>' : ''}</td>
                </tr>`
              : ''
          }
        </tbody>
      </table>

      ${checklistHtml}
      ${summaryHtml}
      ${dbQueryHtml}
      ${
        publicUrl
          ? `<div style="margin-top:20px;text-align:center;">
              <a href="${escapeHtml(publicUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;">Buka Dashboard Kantor AI</a>
            </div>`
          : ''
      }
    </div>
    <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;text-align:center;">
      Email ini dikirim otomatis oleh Kantor AI saat task berstatus Done.
    </div>
  </div>
</body>
</html>`;

  return { subject, text: lines.join('\n'), html };
}

export async function sendTaskCompletedEmails({
  env = process.env,
  db = null,
  ticket = null,
  trigger = 'ai_execution',
  durationSec = null,
  featureBranch = '',
  branchPushed = false,
  dateLabel,
  timeLabel,
  publicUrl,
  transportFactory,
  recordHistory = true,
} = {}) {
  if (!ticket) return { ok: false, skipped: 'no_ticket', deliveries: [] };
  const cfg = resolveEmailConfig(env, { db });
  if (!cfg.enabled) {
    return { ok: false, skipped: 'disabled', deliveries: [] };
  }
  if (!cfg.smtpConfigured) {
    return { ok: false, skipped: 'smtp_not_configured', error: 'SMTP Host / kredensial belum disetel.', deliveries: [] };
  }

  const { app, floor, targets } = resolveTaskEmailTargets(cfg, ticket);
  if (targets.length === 0) {
    return { ok: false, skipped: 'no_recipients', error: `Penerima email Global / Lt.${floor} belum diisi.`, deliveries: [] };
  }

  const clock = getClockPartsInZone(new Date(), (env.AUDIT_TIMEZONE || 'Asia/Jakarta').trim() || 'Asia/Jakarta');
  const resolvedDate = dateLabel || clock.indoDate;
  const resolvedTime = timeLabel || clock.hm;
  const resolvedUrl = publicUrl !== undefined ? publicUrl : cfg.publicUrl;
  const transporter = createSmtpTransport(cfg, env, transportFactory);
  const deliveries = [];

  for (const target of targets) {
    const msg = buildTaskCompletedEmailMessage({
      ticket,
      app,
      scopeLabel: target.scopeLabel,
      trigger,
      durationSec,
      featureBranch,
      branchPushed,
      dateLabel: resolvedDate,
      timeLabel: resolvedTime,
      publicUrl: resolvedUrl,
    });
    try {
      const info = await transporter.sendMail({
        from: cfg.from,
        to: target.to.join(', '),
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
      });
      deliveries.push({
        scope: target.scope,
        scopeLabel: target.scopeLabel,
        to: target.to,
        ok: true,
        messageId: info?.messageId || null,
      });
    } catch (err) {
      deliveries.push({
        scope: target.scope,
        scopeLabel: target.scopeLabel,
        to: target.to,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const okAny = deliveries.some((d) => d.ok);
  const okAll = deliveries.length > 0 && deliveries.every((d) => d.ok);
  const summary = {
    at: new Date().toISOString(),
    ticketId: String(ticket.id || ''),
    title: String(ticket.title || ''),
    floor,
    trigger,
    dateLabel: resolvedDate,
    timeLabel: resolvedTime,
    ok: okAll,
    partialOk: okAny && !okAll,
    deliveries,
  };

  if (recordHistory && db) {
    db.setJson?.(LAST_TASK_STATUS_KEY, summary);
    const desc = deliveries
      .map((d) => `${d.scope}->${d.to.join(',')}:${d.ok ? 'ok' : `err(${d.error})`}`)
      .join('; ');
    db.logSecurityEvent?.('email', okAll ? 'task_done_sent' : 'task_done_error', `${ticket.id} (${trigger}): ${desc}`);
  }

  return {
    ok: okAll,
    partialOk: okAny && !okAll,
    deliveries,
    summary,
    ...(okAll ? {} : { error: deliveries.find((d) => !d.ok)?.error || 'Sebagian email gagal dikirim.' }),
  };
}
