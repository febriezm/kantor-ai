import type { ExecutionStatus } from './SimPanel';
import {
  JAKARTA_TIMEZONE,
  OWNER_LABEL,
  STAGE_INFO,
  getClockPartsInZone,
  type AppCatalogItem,
  type MaintenanceTicket,
  type ParsedReportSections,
  type WorkflowLog,
} from './workflow';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatLogStepBadge(stepNo: string): string {
  const s = String(stepNo || '').trim();
  if (s === '3–5' || s === '3-5') return 'Langkah 3';
  if (s === '6') return 'Langkah 4';
  if (s === '7') return 'Revisi QA';
  if (s === '8') return 'Langkah 5';
  if (s === '9' || /^selesai$/i.test(s)) return 'Selesai';
  if (s === '1b') return 'Klarifikasi';
  if (s === '4b') return 'Revisi QA';
  if (s === '5b') return 'Cek DB';
  if (s === '10') return 'Audit 09:00';
  return /^\d+$/.test(s) ? `Langkah ${s}` : s || 'Info';
}

export function printTechnicalReport(params: {
  ticket: MaintenanceTicket;
  app: AppCatalogItem;
  rep: ParsedReportSections;
  logs: WorkflowLog[];
  execution?: ExecutionStatus | null;
}): boolean {
  const { ticket, app, rep, logs, execution } = params;
  const win = window.open('', '_blank', 'width=940,height=820');
  if (!win) return false;

  const now = new Date();
  const wibClock = getClockPartsInZone(now, JAKARTA_TIMEZONE);
  const printDate = wibClock.indoDate;
  const printTime = `${wibClock.hm} WIB`;
  const statusLabel = ticket.stage === 'done' ? 'Selesai & Terverifikasi' : STAGE_INFO[ticket.stage].title;
  const qaLabel = ticket.reworkCount === 0 ? 'Lolos QA (Tanpa Revisi)' : `Lolos QA (${ticket.reworkCount}x Revisi)`;
  const commitHash =
    rep.commitHash ||
    (execution?.repo?.lastCommit ? execution.repo.lastCommit.split(/\s+/)[0] : null) ||
    '-';

  const chronologicalLogs = [...logs].reverse();
  const clarifications = ticket.clarifications ?? [];

  const clarificationsHtml =
    clarifications.length > 0
      ? `<div class="sub-box">
          <strong>Riwayat Klarifikasi Task (${clarifications.length}x)</strong>
          ${
            ticket.originalTitle && ticket.originalTitle !== ticket.title
              ? `<p class="muted"><em>Permintaan awal:</em> ${esc(ticket.originalTitle)}</p>`
              : ''
          }
          <ol>
            ${clarifications
              .map(
                (c) =>
                  `<li><span>[${esc(c.at)} WIB]</span> <b>Pertanyaan PM:</b> ${esc(c.question || 'Butuh detail tambahan')} &rarr; <b>Jawaban User:</b> ${esc(c.answer)}</li>`,
              )
              .join('')}
          </ol>
        </div>`
      : '';

  const filesHtml =
    rep.files.length > 0
      ? `<table class="data-tbl">
          <thead>
            <tr>
              <th style="width:42px;text-align:center;">No</th>
              <th>File yang Diubah</th>
              <th>Keterangan Perubahan</th>
            </tr>
          </thead>
          <tbody>
            ${rep.files
              .map(
                (f, i) => `<tr>
                  <td style="text-align:center;">${i + 1}</td>
                  <td><code>${esc(f.path)}</code></td>
                  <td>${esc(f.note || 'Disesuaikan sesuai kebutuhan task')}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>`
      : '<p class="muted">Tidak ada daftar file spesifik pada ringkasan laporan.</p>';

  const qaChecksHtml =
    rep.qaChecks.length > 0 || rep.dbNote || ticket.qaNotes.length > 0
      ? `<ul class="check-list">
          ${rep.dbNote ? `<li><strong>Database:</strong> ${esc(rep.dbNote)}</li>` : ''}
          ${rep.qaChecks.map((q) => `<li>${esc(q)}</li>`).join('')}
          ${ticket.qaNotes.map((n) => `<li class="note">Catatan QA: ${esc(n)}</li>`).join('')}
        </ul>`
      : '<p class="muted">Pemeriksaan sintaks &amp; standar proyek lulus tanpa catatan.</p>';

  const logsHtml =
    chronologicalLogs.length > 0
      ? `<table class="data-tbl">
          <thead>
            <tr>
              <th style="width:72px;">Waktu</th>
              <th style="width:110px;">Tahap</th>
              <th style="width:180px;">Pelaku Proses</th>
              <th>Rincian Aktivitas</th>
            </tr>
          </thead>
          <tbody>
            ${chronologicalLogs
              .map((l) => {
                const fromLabel = OWNER_LABEL[l.from] ?? l.from;
                const toLabel = OWNER_LABEL[l.to] ?? l.to;
                const actorText = fromLabel === toLabel ? fromLabel : `${fromLabel} → ${toLabel}`;
                return `<tr>
                  <td>${esc(l.time)} WIB</td>
                  <td>${esc(formatLogStepBadge(l.stepNo))}</td>
                  <td>${esc(actorText)}</td>
                  <td>${esc(l.message)}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>`
      : '<p class="muted">Tidak ada riwayat log aktivitas tercatat.</p>';

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Laporan Task ${esc(ticket.id)} - ${esc(ticket.pdam)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      background: #f1f5f9;
      margin: 0;
      padding: 24px;
      line-height: 1.48;
      font-size: 13px;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 28px 32px;
      box-shadow: 0 12px 32px rgb(15 23 42 / 0.08);
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .toolbar button {
      border: 0;
      border-radius: 8px;
      padding: 9px 16px;
      font-weight: 600;
      cursor: pointer;
      background: #2563eb;
      color: #fff;
    }
    .toolbar button.sec {
      background: #e2e8f0;
      color: #1e293b;
    }
    .kop {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 2px solid #0f172a;
      margin-bottom: 18px;
    }
    .kop h1 {
      margin: 0 0 4px;
      font-size: 18px;
      letter-spacing: -0.01em;
    }
    .kop small {
      color: #475569;
      display: block;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: #dcfce7;
      color: #166534;
      border: 1px solid #86efac;
    }
    .section {
      margin-bottom: 18px;
    }
    .section h2 {
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #1e3a8a;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
      margin: 0 0 10px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 18px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 14px;
    }
    .meta-item {
      display: grid;
      gap: 2px;
    }
    .meta-item span {
      font-size: 11px;
      color: #64748b;
      text-transform: uppercase;
    }
    .meta-item b, .meta-item code {
      font-size: 12.5px;
      color: #0f172a;
    }
    .box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 14px;
    }
    .box p { margin: 0 0 8px; }
    .box p:last-child { margin-bottom: 0; }
    .sub-box {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px dashed #cbd5e1;
      font-size: 12px;
    }
    .sub-box ol { margin: 6px 0 0; padding-left: 18px; }
    .data-tbl {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    .data-tbl th, .data-tbl td {
      border: 1px solid #cbd5e1;
      padding: 7px 9px;
      text-align: left;
      vertical-align: top;
    }
    .data-tbl th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 700;
    }
    .check-list {
      margin: 0;
      padding-left: 18px;
    }
    .check-list li { margin-bottom: 4px; }
    .check-list li.note { color: #b45309; }
    .muted { color: #64748b; margin: 0; }
    code {
      font-family: Consolas, 'Courier New', monospace;
      background: #f1f5f9;
      padding: 1px 4px;
      border-radius: 4px;
      font-size: 11.5px;
    }
    pre.sql-box {
      margin: 0;
      padding: 12px 14px;
      border-radius: 8px;
      background: #0f172a;
      color: #e2e8f0;
      border: 1px solid #334155;
      font-family: Consolas, 'Courier New', monospace;
      font-size: 11.5px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .signs {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-top: 24px;
      padding-top: 14px;
      border-top: 1px solid #e2e8f0;
      text-align: center;
      font-size: 11.5px;
    }
    .sign-box {
      border: 1px dashed #cbd5e1;
      border-radius: 8px;
      padding: 10px 8px;
    }
    .sign-space { height: 42px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .sheet { border: 0; box-shadow: none; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>Pratinjau Cetak Laporan Technical Writer · <b>${esc(ticket.id)}</b></span>
    <div style="display:flex;gap:8px;">
      <button type="button" class="sec" onclick="window.close()">Tutup</button>
      <button type="button" onclick="window.print()">🖨 Cetak / Simpan PDF</button>
    </div>
  </div>
  <main class="sheet">
    <header class="kop">
      <div>
        <h1>LAPORAN PENYELESAIAN TASK MAINTENANCE</h1>
        <small>PT Aurora Tekno Global · ${esc(ticket.pdam)} — ${esc(app.nama)} (Lantai ${esc(app.floor)})</small>
        <small>Dicetak pada ${esc(printDate)} pukul ${esc(printTime)}</small>
      </div>
      <div style="text-align:right;">
        <span class="badge">${esc(statusLabel)}</span>
        <small style="margin-top:6px;">${esc(qaLabel)}</small>
      </div>
    </header>

    <section class="section">
      <h2>1. Identitas &amp; Metadata Task</h2>
      <div class="meta-grid">
        <div class="meta-item"><span>ID Tiket &amp; Jenis</span><b>${esc(ticket.id)} · ${esc(ticket.kind.toUpperCase())}</b></div>
        <div class="meta-item"><span>Klien &amp; Aplikasi</span><b>${esc(ticket.pdam)} · ${esc(app.nama)}</b></div>
        <div class="meta-item"><span>Sumber &amp; Pelapor</span><b>${esc(ticket.source === 'whatsapp_amora' ? 'WhatsApp → Amora' : 'Aplikasi Amora')} (${esc(ticket.reporter)})</b></div>
        <div class="meta-item"><span>Waktu Task Masuk</span><b>${esc(ticket.createdAt)} WIB</b></div>
        <div class="meta-item"><span>Branch Git</span><code>${esc(ticket.devBranch || '-')}</code></div>
        <div class="meta-item"><span>Commit Hash</span><code>${esc(commitHash)}</code></div>
        <div class="meta-item"><span>Basis Data MCP</span><code>${esc(app.mcpDb)} (${ticket.requiresDbWrite ? 'Perlu penyesuaian DB' : 'Read-Only · Tanpa ubah skema'})</code></div>
        <div class="meta-item"><span>Revisi &amp; Klarifikasi</span><b>${esc(ticket.reworkCount)}x Revisi QA · ${esc(ticket.pmClarifyCount)}x Klarifikasi PM</b></div>
      </div>
    </section>

    <section class="section">
      <h2>2. Deskripsi Kebutuhan Task</h2>
      <div class="box">
        <p><strong>${esc(ticket.title)}</strong></p>
        ${clarificationsHtml}
      </div>
    </section>

    <section class="section">
      <h2>3. Ringkasan Laporan Technical Writer</h2>
      <div class="box">
        <p><strong>Ringkasan Hasil:</strong> ${esc(rep.ringkasan)}</p>
        ${
          ticket.reportSummary && ticket.reportSummary !== rep.ringkasan
            ? `<p class="muted" style="font-size:12px;"><strong>Catatan Lengkap:</strong> ${esc(ticket.reportSummary)}</p>`
            : ''
        }
      </div>
    </section>

    <section class="section">
      <h2>4. Daftar File yang Diubah (${rep.files.length})</h2>
      ${filesHtml}
    </section>

    <section class="section">
      <h2>5. Verifikasi Kualitas (QA) &amp; Database</h2>
      <div class="box">${qaChecksHtml}</div>
    </section>

    ${
      rep.dbQuery
        ? `<section class="section">
      <h2>6. Query SQL Database (Eksekusi Manual · ${esc(app.mcpDb)})</h2>
      <pre class="sql-box">${esc(rep.dbQuery)}</pre>
    </section>

    <section class="section">
      <h2>7. Log Aktivitas Pengerjaan (${chronologicalLogs.length} catatan)</h2>
      ${logsHtml}
    </section>`
        : `<section class="section">
      <h2>6. Log Aktivitas Pengerjaan (${chronologicalLogs.length} catatan)</h2>
      ${logsHtml}
    </section>`
    }

    <footer class="signs">
      <div class="sign-box"><b>Project Manager</b><div class="sign-space"></div><span>Analisis &amp; Validasi</span></div>
      <div class="sign-box"><b>Developer</b><div class="sign-space"></div><span>Implementasi Kode</span></div>
      <div class="sign-box"><b>Tester QA</b><div class="sign-space"></div><span>Pengujian &amp; Diff</span></div>
      <div class="sign-box"><b>Technical Writer</b><div class="sign-space"></div><span>Dokumentasi Akhir</span></div>
    </footer>
  </main>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    try {
      win.print();
    } catch {
      /* abaikan bila user menutup jendela lebih dulu */
    }
  }, 260);
  return true;
}
