// Tes logika kantor: node scripts/test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runnerImport } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const O = (await runnerImport(path.join(root, 'src/office.ts'), { root, configFile: false, cacheDir: path.join(os.tmpdir(), 'kantor-vite'), logLevel: 'error' })).module;

let n = 0;
const t = (name, fn) => {
  fn();
  n++;
};
t('jadwal pagi, rapat, laporan, belajar, libur', () => {
  assert.equal(O.agentDoing('pm', 1, '07:32').label, 'sinkronisasi sprint PDAM…');
  assert.equal(O.agentDoing('anomali', 1, '07:45').activity, 'kerja');
  assert.equal(O.agentDoing('pm', 1, '09:05').activity, 'meeting');
  assert.equal(O.agentDoing('developer', 1, '09:05').activity, 'meeting');
  assert.equal(O.agentDoing('developer', 1, '15:50').activity, 'laporan');
  assert.equal(O.agentDoing('tester', 6, '21:00').activity, 'belajar');
  assert.equal(O.agentDoing('techwriter', 1, '10:00').activity, 'siaga');
  assert.equal(O.agentDoing('pm', 1, '23:00').activity, 'pulang');
  assert.equal(O.agentDoing('pm', 6, '07:32').activity, 'pulang');
  assert.equal(O.agentDoing('pm', 6, '07:32', true).activity, 'kerja');
});
t('timelapse empat babak, berulang', () => {
  assert.equal(O.LAPSE_SECONDS, 30);
  assert.equal(O.lapseAt(0).time, '07:28');
  assert.equal(O.lapseAt(10).act, 1);
  assert.equal(O.lapseAt(18).act, 2);
  assert.equal(O.lapseAt(30).time, '07:28');
});
t('agen santai pergi dan kembali', () => {
  const seen = new Set();
  for (let x = 0; x < 192; x += 0.5) seen.add(O.idleAt('pm', x).spot);
  assert.ok(seen.has('meja') && seen.has('ibadah') && seen.has('rapat') && seen.size === 6);

  const seenDev = new Set();
  for (let x = 0; x < 192; x += 0.5) seenDev.add(O.idleAt('developer', x).spot);
  assert.ok(seenDev.has('server') && seenDev.has('rapat'));

  const seenF2 = new Set();
  for (let x = 0; x < 192; x += 0.5) seenF2.add(O.idleAt('pm_ak', x).spot);
  assert.ok(seenF2.has('meja') && seenF2.has('rooftop') && seenF2.has('lounge') && seenF2.has('arsip') && seenF2.has('rapat') && !seenF2.has('ibadah'));

  const seenDevAk = new Set();
  for (let x = 0; x < 192; x += 0.5) seenDevAk.add(O.idleAt('developer_ak', x).spot);
  assert.ok(seenDevAk.has('pantry') && seenDevAk.has('rapat'));

  // Detik 75 (jendela 64..96): seluruh tim di Lantai 1 & Lantai 2 serentak rapat bersama di Ruang Rapat
  for (const k of ['pm', 'anomali', 'developer', 'tester', 'techwriter', 'pm_ak', 'anomali_ak', 'developer_ak', 'tester_ak', 'techwriter_ak']) {
    const res = O.idleAt(k, 75);
    assert.equal(res.spot, 'rapat');
    assert.equal(res.k, 1);
  }
});
t('meja dan Mission Board', () => {
  const desks = O.officeDesks(1, '10:00');
  assert.equal(desks.length, 10);
  assert.ok(desks.every((d) => d.bubble));
  assert.ok(O.missionBoard(desks).items.length >= 4);
});
t('parameter URL', () => {
  assert.deepEqual(O.params(new URLSearchParams('timelapse=1&rekam=1&jam=08.10')), { lapse: true, rec: true, time: '08:10', alwaysWork: true });
});
const G = (await runnerImport(path.join(root, 'src/gaya/daftar.ts'), { root, configFile: false, cacheDir: path.join(os.tmpdir(), 'kantor-vite'), logLevel: 'error' })).module;
t('16 gaya + asli, urutan pilihan gaya', () => {
  assert.equal(G.DAFTAR_GAYA.length, 17);
  assert.equal(new Set(G.DAFTAR_GAYA.map((g) => g.id)).size, 17);
  assert.equal(G.DAFTAR_GAYA.filter((g) => g.jenis === 'paduan').length, 9);
  assert.equal(G.gayaAwal('clay', 'voxel', 'asli'), 'clay');
  assert.equal(G.gayaAwal('ngawur', 'voxel', 'asli'), 'voxel');
  assert.equal(G.gayaAwal(null, null, 'taman'), 'taman');
  assert.equal(G.gayaAwal(null, 'x', 'y'), 'asli');
  assert.equal(G.cariGaya('ngawur').id, 'asli');
});
const W = (await runnerImport(path.join(root, 'src/workflow.ts'), { root, configFile: false, cacheDir: path.join(os.tmpdir(), 'kantor-vite'), logLevel: 'error' })).module;
t('alur maintenance 10 langkah dengan loop QA dan anomali 09:00', () => {
  let sim = W.createInitialSimState();
  assert.equal(sim.tickets.length, 0);
  assert.equal(sim.anomalies.length, 0);
  assert.equal(sim.activeTicketId, null);

  // Trigger SP Anomali 09:00 saat belum ada tiket task: tetap animasi ke PM & simpan count 0 jika bersih
  sim = W.triggerAnomaliReport(sim, {
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    count: 0,
    details: [
      {
        judul: 'Audit sp_simentor_anomali Normal (0 Anomali)',
        rincian: 'Seluruh 15 cek sp_simentor_anomali bersih.',
        tabel: 'sp_simentor_anomali',
        jumlah: 0,
        tingkat: 'sedang',
      },
    ],
  });
  assert.equal(sim.anomalies.length, 1);
  assert.equal(sim.anomalies[0].count, 0);
  const anmEmptyDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(anmEmptyDesks.find((d) => d.desk.key === 'anomali').doing.label, 'lapor 0 anomali ke PM');
  assert.equal(anmEmptyDesks.find((d) => d.desk.key === 'pm').doing.activity, 'laporan');
  // Setelah handoff 0 anomali selesai (>6 detik), Anomali & PM bebas kembali ke santai
  const anmAfterHandoff = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim, false, sim.handoff.ts + 7000);
  assert.equal(anmAfterHandoff.find((d) => d.desk.key === 'anomali').doing.activity, 'siaga');
  assert.equal(anmAfterHandoff.find((d) => d.desk.key === 'pm').doing.activity, 'siaga');

  sim = W.createInitialSimState();
  const chill = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.ok(chill.every((d) => d.doing.activity === 'siaga' && d.bubble === null && d.waiting.length === 0 && d.urgent.length === 0));
  sim = W.createTicket(sim, {
    source: 'whatsapp_amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'request',
    title: 'Penambahan fitur master stok',
    requiresDbWrite: true,
    time: '08:15',
  });
  sim = W.createTicket(sim, {
    source: 'whatsapp_amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'bug',
    title: 'Stok opname gudang selisih',
    time: '08:20',
  });
  // Task baru masuk antrian (activeTicketId = null): PM dan seluruh actor lain tetap santai sampai task dipilih & klik Eksekusi
  assert.equal(sim.activeTicketId, null);
  assert.equal(sim.handoff, null);
  const queuedDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.ok(queuedDesks.every((d) => d.doing.activity === 'siaga'));

  // Walau task dipilih pada Mission Board tapi belum klik Eksekusi, PM tetap santai
  sim = { ...sim, activeTicketId: 'AMR-102' };
  const selectedNotExecDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(selectedNotExecDesks.find((d) => d.desk.key === 'pm').doing.activity, 'siaga');

  // Saat klik Eksekusi (preparingActors: ['pm'] / executingTicketId: 'AMR-102'), PM menuju meja dan mulai langkah 1
  const execStartDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim, false, Date.now(), {
    phases: { pm: 'walking_to_desk' },
    preparingActors: ['pm'],
    executingTicketId: 'AMR-102',
  });
  assert.equal(execStartDesks.find((d) => d.desk.key === 'pm').doing.activity, 'kerja');
  assert.ok(execStartDesks.find((d) => d.desk.key === 'pm').doing.label.includes('menuju meja'));
  assert.equal(execStartDesks.find((d) => d.desk.key === 'developer').doing.activity, 'siaga');
  assert.equal(sim.tickets[0].stage, 'intake_pm');
  sim = W.advanceSimulation(sim, { rejectPm: true, reason: 'Modul tujuan belum disebutkan' }); // 1b. PM belum paham -> kembalikan
  assert.equal(sim.tickets[0].stage, 'pm_clarify');
  assert.equal(sim.tickets[0].pmClarifyCount, 1);
  assert.equal(sim.tickets[0].pmNotes[0], 'Modul tujuan belum disebutkan');
  sim = W.clarifyTicket(sim, { ticketId: 'AMR-102', clarification: 'khusus pada module Opname' }); // lanjutkan prompt sebelumnya
  assert.equal(sim.tickets[0].stage, 'intake_pm');
  assert.equal(sim.tickets[0].originalTitle, 'Stok opname gudang selisih');
  assert.equal(sim.tickets[0].clarifications.length, 1);
  assert.equal(sim.tickets[0].title, 'Stok opname gudang selisih — Klarifikasi: khusus pada module Opname');
  sim = W.advanceSimulation(sim); // 2. mapping_pm (PM sudah paham)
  assert.equal(sim.tickets[0].stage, 'mapping_pm');
  const step2Desks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(step2Desks.find((d) => d.desk.key === 'pm').doing.activity, 'kerja');
  assert.equal(step2Desks.find((d) => d.desk.key === 'developer').doing.activity, 'siaga');
  sim = W.advanceSimulation(sim); // 3-5. dev_work (Developer bertugas, PM santai karena AMR-101 belum dieksekusi)
  assert.equal(sim.tickets[0].stage, 'dev_work');
  assert.equal(sim.tickets[0].devBranch, 'fix/amr-102-inventori');
  const multiRoleDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(multiRoleDesks.find((d) => d.desk.key === 'developer').doing.activity, 'kerja');
  assert.equal(multiRoleDesks.find((d) => d.desk.key === 'pm').doing.activity, 'siaga');
  sim = W.advanceSimulation(sim); // 6. qa_test (Developer bebas santai, Tester otomatis bertugas)
  assert.equal(sim.tickets[0].stage, 'qa_test');
  const qaDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(qaDesks.find((d) => d.desk.key === 'developer').doing.activity, 'siaga');
  assert.equal(qaDesks.find((d) => d.desk.key === 'tester').doing.activity, 'kerja');
  sim = W.advanceSimulation(sim, { failQa: true }); // 7. qa_rework (Tester -> Dev)
  assert.equal(sim.tickets[0].stage, 'qa_rework');
  assert.equal(sim.tickets[0].reworkCount, 1);
  sim = W.advanceSimulation(sim); // kembali ke 6. qa_test
  assert.equal(sim.tickets[0].stage, 'qa_test');
  sim = W.advanceSimulation(sim, { failQa: false }); // 8. tech_doc
  assert.equal(sim.tickets[0].stage, 'tech_doc');
  const docDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(docDesks.find((d) => d.desk.key === 'tester').doing.activity, 'siaga');
  assert.equal(docDesks.find((d) => d.desk.key === 'techwriter').doing.activity, 'laporan');
  sim = W.advanceSimulation(sim); // pm_approve + laporan
  assert.equal(sim.tickets[0].stage, 'pm_approve');
  assert.ok(sim.tickets[0].reportSummary.includes('PDAM Tirta Sukapura'));
  sim = W.advanceSimulation(sim); // 9. done (siap merge manual oleh kita)
  assert.equal(sim.tickets[0].stage, 'done');
  assert.equal(sim.tickets[0].mergeStatus, 'ready_for_merge');
  sim = W.mergeTicketBranch(sim, 'development');
  assert.equal(sim.tickets[0].mergeStatus, 'merged_dev');
  sim = W.triggerAnomaliReport(sim, {
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    count: 12,
    details: [
      { judul: '[SP #6.0] Jumlah stok yang minus', rincian: 'Temuan SP 6.0', tabel: 'simentor_stok', jumlah: 8, tingkat: 'tinggi' },
      { judul: '[SP #14.0] Nilai rupiah LPB != OP', rincian: 'Temuan SP 14.0', tabel: 'simentor_lpb_detail', jumlah: 4, tingkat: 'sedang' },
    ],
  });
  assert.equal(sim.handoff.from, 'anomali');
  assert.equal(sim.handoff.to, 'pm');
  const desks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(desks.find((d) => d.desk.key === 'anomali').urgent.length, 1);
  assert.equal(desks.find((d) => d.desk.key === 'tester').doing.activity, 'siaga');
  // Walau handoff selesai (>6s), karena ada 12 temuan belum selesai maka Anomali TETAP di mejanya
  const persistentAnom = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim, false, sim.handoff.ts + 7000);
  assert.equal(persistentAnom.find((d) => d.desk.key === 'anomali').doing.activity, 'kerja');
  assert.equal(persistentAnom.find((d) => d.desk.key === 'anomali').doing.label, 'kawal 12 anomali');
  assert.ok(sim.anomalies[0].details.length >= 2);
  assert.equal(sim.anomalies[0].details.reduce((s, d) => s + d.jumlah, 0), 12);
  const anomTarget1 = W.getAnomalyRoomTarget('PDAM Tirta Sukapura', 'inventori');
  const anomTarget2 = W.getAnomalyRoomTarget('PDAM Tirta Sukapura', 'akuntansi');
  assert.ok(anomTarget1);
  assert.equal(anomTarget1.floor, 1);
  assert.equal(anomTarget1.roomKey, 'pm');
  assert.equal(anomTarget1.x, -2.1);
  assert.equal(anomTarget1.z, -6.2);
  assert.ok(anomTarget2);
  assert.equal(anomTarget2.floor, 2);
  assert.equal(anomTarget2.roomKey, 'pm');
  assert.equal(anomTarget2.x, -2.1);
  assert.equal(anomTarget2.z, -6.2);
  assert.equal(W.getAnomalyRoomTarget('PDAM Tirta Sukapura', 'lainnya'), null);
  const sb = W.simulationBoard(sim);
  assert.deepEqual(sb.metrics.map((m) => [m.label, m.nilai]), [
    ['Total task', '2'],
    ['Task aktif', '1'],
    ['Revisi QA', '1x'],
    ['Task selesai', '1'],
  ]);
  assert.equal(sb.items[0].name, 'AMR-102');
  assert.equal(sb.items.length, 2);
  assert.equal(sb.tickets[0].statusText, 'Merged: development');
  assert.equal(sb.tickets[0].step, 9);
  assert.ok(sb.tickets[1].title.includes('Penambahan fitur master stok'));
  // Uji gerbang Read-Only DB Developer (penyesuaian DB dilakukan manual oleh kita)
  sim = W.advanceSimulation({ ...sim, activeTicketId: 'AMR-101' }); // intake -> mapping
  sim = W.advanceSimulation(sim); // mapping -> dev_work (requiresDbWrite = true)
  assert.equal(sim.tickets[1].stage, 'dev_work');
  sim = W.advanceSimulation(sim); // tertahan sebelum kita konfirmasi DB disesuaikan
  assert.equal(sim.tickets[1].stage, 'dev_work');
  sim = W.confirmDbAdjusted(sim);
  assert.equal(sim.tickets[1].dbAdjustedByUser, true);
  sim = W.advanceSimulation(sim); // sekarang boleh lanjut ke qa_test
  assert.equal(sim.tickets[1].stage, 'qa_test');
  // Saat AMR-101 masuk qa_test dan semua tiket PM sudah tidak ada, PM santai, Tester kerja, Anomali masih kawal 12 temuan
  const laterDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim, false, sim.handoff.ts + 7000);
  assert.equal(laterDesks.find((d) => d.desk.key === 'pm').doing.activity, 'siaga');
  assert.equal(laterDesks.find((d) => d.desk.key === 'tester').doing.activity, 'kerja');
  assert.equal(laterDesks.find((d) => d.desk.key === 'anomali').doing.activity, 'kerja');
  // Re-audit saat sudah ada data anomali tetap membuat data anomali baru dengan ID, tanggal, & catatan terbaru
  sim = W.triggerAnomaliReport(sim, { pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', count: 0, reportedAt: '10:30', reportedDate: '21 Des 2026' });
  assert.equal(sim.anomalies.length, 2);
  assert.notEqual(sim.anomalies[0].id, sim.anomalies[1].id);
  assert.equal(sim.anomalies[0].count, 0);
  assert.equal(sim.anomalies[0].reportedAt, '10:30');
  assert.equal(sim.anomalies[0].reportedDate, '21 Des 2026');
  assert.equal(W.formatAnomalyDateTime(sim.anomalies[0]), '21 Des 2026 · 10:30 WIB');
  assert.ok(/^\d{1,2} [A-Za-z]+ \d{4} · 09:48 WIB$/.test(W.formatAnomalyDateTime({ reportedAt: '09:48' })));
  assert.ok(sim.anomalies[1].reportedDate);
  assert.equal(sim.anomalies[1].count, 12);
  // Setelah cek terbaru menemukan 0 anomali & handoff lewat, Anomali bebas kembali (santai)
  const cleanDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim, false, sim.handoff.ts + 7000);
  assert.equal(cleanDesks.find((d) => d.desk.key === 'anomali').doing.activity, 'siaga');
  // Clear menghapus seluruh anomali & log anomali namun tiket aktif tetap aman
  sim = W.clearAnomalies(sim);
  assert.equal(sim.anomalies.length, 0);
  assert.equal(sim.handoff, null);
  assert.equal(sim.logs.some((l) => l.kind === 'anomali'), false);
  assert.equal(sim.tickets.length, 2);

  const parsedRep = W.parseReportSections(
    'Laporan Selesai AMR-102: Hapus filter data stok minimum pada module Master Barang. Branch: feat/amr-102-inventori (commit 307e816). File berubah: app/Modules/Defaults/Master/Barang/Controller.php (hapus filter stok minimum), app/views/Defaults/Master/Barang/index.volt (hapus blok filter). Tanpa perubahan skema DB. Hasil QA: php -l OK, git diff bersih',
    { id: 'AMR-102', title: 'Hapus filter' },
  );
  assert.ok(parsedRep.ringkasan.includes('Hapus filter data stok minimum'));
  assert.equal(parsedRep.commitHash, '307e816');
  assert.equal(parsedRep.files.length, 2);
  assert.equal(parsedRep.qaChecks.length, 2);
  assert.ok(parsedRep.dbNote.includes('Tanpa perubahan skema DB'));
});
const { parseTabularMcp } = await import('../server/mcp.mjs');
t('parseTabularMcp mengurai output sp_simentor_anomali', () => {
  const sample = [
    'Results:',
    '',
    'nomor\tketerangan\tjumlah',
    '--------------------------------------------------------------------------------',
    '1.0\tDPB status terambil tapi tidak ada OP\t0',
    '6.0\tJumlah stok yang minus\t3',
    '',
    'Total rows: 2',
  ].join('\n');
  const parsed = parseTabularMcp(sample);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].nomor, '1.0');
  assert.equal(parsed[1].keterangan, 'Jumlah stok yang minus');
  assert.equal(parsed[1].jumlah, '3');
});
const { parseAgyStreamLine, parseAgyStreamEvents, createTicketExecutor, buildExecutionPrompt, classifyExecutionProfile, buildAgySpawnConfig, markExecutedChecklistDone, buildChecklistCommitMessage } = await import(
  '../server/executor.mjs'
);
const { buildCleanCliEnv, createOutputDeduper, createSafeLogStreamOps } = await import('../server/process-tools.mjs');
const {
  authorizeApiRequest,
  createLoginThrottle,
  createRateLimiter,
  createSessionToken,
  decryptSecret,
  encryptSecret,
  hashPassword,
  isEncryptedSecret,
  redactSecrets,
  resolveCorsOrigin,
  resolveMasterKey,
  verifyPassword,
  verifySessionToken,
} = await import('../server/security.mjs');
const { createAppDatabase } = await import('../server/storage.mjs');
const {
  cleanupTicketWorktrees,
  commitTicketBranch,
  discoverCandidateModuleFiles,
  getGitCredentialsStatus,
  getTicketDiffSnapshot,
  getWorktreeMode,
  prepareTicketBranch,
  prepareTicketWorkspace,
  resolveAppRepoPath,
  resolveFloorGitCredentials,
  resolveTicketWorkDir,
  runRepoQaVerification,
} = await import('../server/repo-tools.mjs');
t('executor: Fast-Track task ringan, spawn args, & kelanjutan klarifikasi prompt', () => {
  const lightTicket = {
    id: 'AMR-200',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'request',
    title: 'Ubah label judul jenis barang menjadi jenis barang persediaan',
    stage: 'intake_pm',
  };
  assert.equal(classifyExecutionProfile(lightTicket, 'auto'), 'fast');
  const fastPrompt = buildExecutionPrompt(lightTicket, 'http://127.0.0.1:3001', root);
  assert.ok(fastPrompt.includes('MODE CEPAT'));
  assert.ok(fastPrompt.includes('"toStage":"dev_work"'));
  assert.ok(fastPrompt.includes('"toStage":"done"'));
  assert.ok(fastPrompt.includes('"autoCommit":true'));

  const fastSpawn = buildAgySpawnConfig({
    prompt: fastPrompt,
    app: { repoPath: root },
    profile: 'fast',
    model: 'gemini-4-hydrogen-low',
  });
  assert.equal(fastSpawn.cwd, root);
  assert.ok(fastSpawn.args.includes('--disable-slash-commands'));
  assert.ok(fastSpawn.args.includes('--effort'));
  assert.equal(fastSpawn.args[fastSpawn.args.indexOf('--effort') + 1], 'low');
  assert.equal(fastSpawn.args.includes('--add-dir'), false);

  const fullSpawn = buildAgySpawnConfig({
    prompt: 'full',
    app: { repoPath: root },
    profile: 'full',
    model: '',
  });
  assert.ok(fullSpawn.args.includes('--disable-slash-commands'));
  assert.equal(fullSpawn.args.includes('--add-dir'), false);

  const heavyTicket = {
    id: 'AMR-201',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'bug',
    title: 'Perbaiki filter stok dan ekspor PDF',
    stage: 'intake_pm',
  };
  assert.equal(classifyExecutionProfile(heavyTicket, 'auto'), 'full');
  const prompt = buildExecutionPrompt(heavyTicket, 'http://127.0.0.1:3001', root);
  assert.ok(prompt.includes('ATURAN EKSEKUSI WAJIB'));
  assert.ok(prompt.includes('Read-Only'));

  const clarifiedPrompt = buildExecutionPrompt(
    {
      ...lightTicket,
      originalTitle: 'Ubah label judul',
      title: 'Ubah label judul — Klarifikasi: pada Master Jenis Barang',
      pmNotes: ['Sebutkan modul & nama label yang dimaksud'],
      clarifications: [{ question: 'Sebutkan modul & nama label yang dimaksud', answer: 'pada Master Jenis Barang', at: '12:12' }],
    },
    'http://127.0.0.1:3001',
    root,
  );
  assert.ok(clarifiedPrompt.includes('LANJUTAN KLARIFIKASI PROMPT SEBELUMNYA'));
  assert.ok(clarifiedPrompt.includes('Sebutkan modul & nama label yang dimaksud'));
  assert.ok(clarifiedPrompt.includes('pada Master Jenis Barang'));
  assert.ok(clarifiedPrompt.includes('Ubah label judul — Klarifikasi: pada Master Jenis Barang'));

  // Uji toStage loncat cepat PM->Dev & TechWriter->Done
  let fastSim = W.createTicket(W.createInitialSimState(), {
    source: 'amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'request',
    title: lightTicket.title,
    time: '09:10',
  });
  fastSim = W.advanceSimulation(fastSim, { ticketId: fastSim.tickets[0].id, toStage: 'dev_work' });
  assert.equal(fastSim.tickets[0].stage, 'dev_work');
  fastSim = W.advanceSimulation(fastSim, { ticketId: fastSim.tickets[0].id }); // qa_test
  fastSim = W.advanceSimulation(fastSim, { ticketId: fastSim.tickets[0].id, failQa: false }); // tech_doc
  fastSim = W.advanceSimulation(fastSim, { ticketId: fastSim.tickets[0].id, toStage: 'done', summary: 'Ringkasan: ubah label' });
  assert.equal(fastSim.tickets[0].stage, 'done');
  assert.equal(fastSim.tickets[0].mergeStatus, 'ready_for_merge');

  // Uji markExecutedChecklistDone (parsial vs seluruh checklist)
  const partialChk = markExecutedChecklistDone(
    [
      { id: 'c1', text: 'Checklist 1', done: false },
      { id: 'c2', text: 'Checklist 2', done: false },
      { id: 'c3', text: 'Checklist 3', done: false },
    ],
    [{ id: 'c1', text: 'Checklist 1', done: false }],
  );
  assert.equal(partialChk[0].done, true);
  assert.equal(partialChk[1].done, false);
  assert.equal(partialChk[2].done, false);
  assert.equal(partialChk.filter((x) => !x.done).length, 2);

  const finalChk = markExecutedChecklistDone(
    partialChk,
    [
      { id: 'c2', text: 'Checklist 2', done: false },
      { id: 'c3', text: 'Checklist 3', done: false },
    ],
  );
  assert.equal(finalChk.filter((x) => !x.done).length, 0);

  // Uji buildChecklistCommitMessage (1 checklist vs multi checklist vs task biasa) & prompt commitMessage
  const singleChkMsg = buildChecklistCommitMessage(lightTicket, 'inventori', [
    { id: '501', text: 'Perbaiki export excel mutasi stok', done: false },
  ]);
  assert.equal(singleChkMsg, 'feat(inventori): Perbaiki export excel mutasi stok (AMR-200 #501)');
  const multiChkMsg = buildChecklistCommitMessage(
    { ...lightTicket, kind: 'bug' },
    'akuntansi',
    [
      { id: '601', text: 'Perbaiki jurnal selisih', done: false },
      { id: '602', text: 'Tambah filter tanggal', done: false },
    ],
  );
  assert.equal(multiChkMsg, 'fix(akuntansi): Perbaiki jurnal selisih; Tambah filter tanggal (AMR-200 · 2 checklist)');
  const promptWithChecklist = buildExecutionPrompt(
    { ...lightTicket, checklist: [{ id: '501', text: 'Perbaiki export excel mutasi stok', done: false }] },
    'http://127.0.0.1:3001',
    root,
    { focusChecklist: [{ id: '501', text: 'Perbaiki export excel mutasi stok', done: false }] },
  );
  assert.ok(promptWithChecklist.includes('feat(inventori): Perbaiki export excel mutasi stok (AMR-200 #501)'));
});

// Uji pre-scan modul, auto-prepare branch, auto-commit aman, & Auto-QA pada repo sementara
{
  const { execFileSync } = await import('node:child_process');
  const fsSync = await import('node:fs');
  const tmpRepo = fsSync.mkdtempSync(path.join(os.tmpdir(), 'aurora-repo-test-'));
  try {
    fsSync.mkdirSync(path.join(tmpRepo, 'app', 'Modules', 'Defaults', 'Master', 'Jenis'), { recursive: true });
    fsSync.mkdirSync(path.join(tmpRepo, 'app', 'views', 'Defaults', 'Master', 'Jenis'), { recursive: true });
    fsSync.writeFileSync(path.join(tmpRepo, 'app', 'Modules', 'Defaults', 'Master', 'Jenis', 'Controller.php'), '<?php\nclass Controller {}\n');
    fsSync.writeFileSync(
      path.join(tmpRepo, 'app', 'views', 'Defaults', 'Master', 'Jenis', 'index.volt'),
      '<h4>Master Jenis Barang Persediaan</h4>\n',
    );
    fsSync.writeFileSync(path.join(tmpRepo, 'app', 'views', 'Defaults', 'Master', 'Jenis', 'index.js'), 'const title = "Jenis";\n');

    const cands = discoverCandidateModuleFiles(tmpRepo, 'Ubah label judul master jenis barang persediaan menjadi jenis barang');
    assert.ok(cands.length >= 2);
    assert.equal(cands[0].rel, 'app/views/Defaults/Master/Jenis/index.volt');
    assert.equal(cands[0].matchLine?.line, 1);

    execFileSync('git', ['init', '-b', 'development'], { cwd: tmpRepo, windowsHide: true });
    execFileSync('git', ['config', 'user.email', 'test@aurora.local'], { cwd: tmpRepo, windowsHide: true });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: tmpRepo, windowsHide: true });
    execFileSync('git', ['add', '-A'], { cwd: tmpRepo, windowsHide: true });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: tmpRepo, windowsHide: true });

    const forbidden = await commitTicketBranch(tmpRepo, 'development', 'should fail');
    assert.equal(forbidden.committed, false);

    const prep = await prepareTicketBranch(tmpRepo, 'feat/amr-999-inventori');
    assert.equal(prep.prepared, true);
    assert.equal(prep.branch, 'feat/amr-999-inventori');

    fsSync.writeFileSync(
      path.join(tmpRepo, 'app', 'views', 'Defaults', 'Master', 'Jenis', 'index.volt'),
      '<h4>Jenis Barang</h4>\n',
    );
    fsSync.writeFileSync(path.join(tmpRepo, 'app', 'views', 'Defaults', 'Master', 'Jenis', 'index.js'), 'const title = "Jenis Barang";\n');

    const cm = await commitTicketBranch(tmpRepo, 'feat/amr-999-inventori', 'fix(inventori): ubah label jenis');
    assert.equal(cm.committed, true);
    assert.ok(cm.commitHash);

    const qaOk = await runRepoQaVerification(tmpRepo, 'feat/amr-999-inventori');
    assert.equal(qaOk.ok, true);
    assert.ok(qaOk.checks.some((c) => c.includes('index.js: OK')));

    fsSync.writeFileSync(path.join(tmpRepo, 'app', 'views', 'Defaults', 'Master', 'Jenis', 'index.js'), 'const broken = (\n');
    const qaBad = await runRepoQaVerification(tmpRepo, 'feat/amr-999-inventori');
    assert.equal(qaBad.ok, false);
    assert.ok(qaBad.checks.some((c) => c.includes('GAGAL')));
    n++;
  } finally {
    fsSync.rmSync(tmpRepo, { recursive: true, force: true });
  }
}
t('parseAgyStreamLine & parseAgyStreamEvents mengurai event stream-json agy', () => {
  const initEv = parseAgyStreamLine(JSON.stringify({ event: 'init', conversation_id: 'abc12345-6789' }));
  assert.equal(initEv.kind, 'init');
  assert.equal(initEv.conversationId, 'abc12345-6789');

  const toolEv = parseAgyStreamLine(
    JSON.stringify({ event: 'tool_use', tool_name: 'replace_file_content', input: { TargetFile: 'c:/laragon/www/dev-inventori-sukapura/app/Controller.php' } }),
  );
  assert.equal(toolEv.kind, 'tool');
  assert.ok(toolEv.detail.includes('Controller.php'));

  const multiEv = parseAgyStreamEvents(
    JSON.stringify({
      type: 'assistant',
      message: {
        content: [
          { type: 'thinking', thinking: 'Mengecek file Master Barang terlebih dahulu.' },
          { type: 'tool_use', name: 'run_command', input: { CommandLine: 'php -l app/Modules/Defaults/Master/Barang/Controller.php' } },
          { type: 'text', text: 'Perubahan label selesai diterapkan.' },
        ],
      },
    }),
  );
  assert.equal(multiEv.length, 3);
  assert.equal(multiEv[0].kind, 'thinking');
  assert.equal(multiEv[1].kind, 'cmd');
  assert.ok(multiEv[1].detail.startsWith('$ php -l'));
  assert.equal(multiEv[2].kind, 'message');

  const resEv = parseAgyStreamLine(JSON.stringify({ event: 'result', result: { status: 'OK', num_turns: 3, duration_seconds: 12 } }));
  assert.equal(resEv.kind, 'result_ok');

  const ex = createTicketExecutor(root);
  ex.notifyStageProgress({ id: 'AMR-102', appKey: 'inventori', stage: 'dev_work', devBranch: 'fix/amr-102-inventori', reworkCount: 0 }, 'advance');
  const st = ex.getStatus();
  assert.equal(st.feed.length, 1);
  assert.ok(st.currentAction.includes('AMR-102'));
});
const { EventEmitter } = await import('node:events');
const fsSyncMod = await import('node:fs');
const { execFileSync: execFileSyncMod } = await import('node:child_process');
{
  // Uji process-tools, idle timeout, dedup stream, log persisten, dan orphan recovery (Poin 1)
  const cleanEnv = buildCleanCliEnv({ PATH: '/usr/bin', CLAUDECODE: '1', CLAUDE_CODE: '1' });
  assert.equal(cleanEnv.CLAUDECODE, undefined);
  assert.equal(cleanEnv.CLAUDE_CODE, undefined);
  assert.equal(cleanEnv.NO_COLOR, '1');
  assert.equal(cleanEnv.FORCE_COLOR, '0');
  assert.equal(cleanEnv.CI, '1');

  const deduper = createOutputDeduper(1500);
  assert.equal(deduper.shouldSkip('AMR-1', 'stdout', 'baris sama', 1000), false);
  assert.equal(deduper.shouldSkip('AMR-1', 'stdout', 'baris sama', 1500), true);
  assert.equal(deduper.shouldSkip('AMR-1', 'stdout', 'baris sama', 3000), false);

  const tmpLogsDir = fsSyncMod.mkdtempSync(path.join(os.tmpdir(), 'aurora-exec-logs-'));
  const tmpTargetRepo = fsSyncMod.mkdtempSync(path.join(os.tmpdir(), 'aurora-exec-repo-'));
  try {
    const safeOps = createSafeLogStreamOps(path.join(tmpLogsDir, 'safe-ops.log'));
    assert.equal(safeOps.safeWrite('baris pertama\n'), true);
    await new Promise((r) => safeOps.safeEnd(r));
    assert.equal(safeOps.safeWrite('setelah ditutup\n'), false);

    execFileSyncMod('git', ['init', '-b', 'development'], { cwd: tmpTargetRepo, windowsHide: true });
    execFileSyncMod('git', ['config', 'user.email', 'test@aurora.local'], { cwd: tmpTargetRepo, windowsHide: true });
    execFileSyncMod('git', ['config', 'user.name', 'Test'], { cwd: tmpTargetRepo, windowsHide: true });
    fsSyncMod.writeFileSync(path.join(tmpTargetRepo, 'README.md'), 'init\n');
    execFileSyncMod('git', ['add', '-A'], { cwd: tmpTargetRepo, windowsHide: true });
    execFileSyncMod('git', ['commit', '-m', 'init'], { cwd: tmpTargetRepo, windowsHide: true });

    // Siapkan marker orphan seolah worker sebelumnya mati paksa
    fsSyncMod.writeFileSync(
      path.join(tmpLogsDir, 'active-run.json'),
      JSON.stringify({ ticketId: 'AMR-098', pid: 999999, startedAt: Date.now() - 10000 }),
    );

    let killedPid = null;
    let spawnedChild = null;
    const fakeSpawn = () => {
      const ch = new EventEmitter();
      ch.pid = 424242;
      ch.stdout = new EventEmitter();
      ch.stderr = new EventEmitter();
      ch.kill = () => undefined;
      spawnedChild = ch;
      return ch;
    };

    const exTest = createTicketExecutor(root, null, {
      logsDir: tmpLogsDir,
      idleTimeoutMs: 70,
      hardTimeoutMs: 5000,
      dedupWindowMs: 1500,
      spawnFn: fakeSpawn,
      killFn: (pid) => {
        killedPid = pid;
      },
      isPidAliveFn: () => false,
      findAppFn: () => ({
        key: 'inventori',
        floor: 1,
        nama: 'Inventori Test',
        knowledgeFile: 'knowledge/inventori.md',
        repoPath: tmpTargetRepo,
        mcpDb: 'db_test',
      }),
      prepareBranchFn: async (_rp, slug) => ({ prepared: true, branch: slug }),
      discoverCandidatesFn: () => [],
    });

    assert.equal(exTest.recoverOrphans(), true);
    assert.equal(fsSyncMod.existsSync(path.join(tmpLogsDir, 'active-run.json')), false);
    const orphanLog = exTest.getExecutionLogs('AMR-098', 50);
    assert.equal(orphanLog.exists, true);
    assert.ok(orphanLog.content.includes('ORPHAN RECOVERY'));

    // Jalankan simulasi eksekusi + dedup stdout + idle timeout pada repo sementara terisolasi
    const startOut = await exTest.startExecution(
      {
        id: 'AMR-950',
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'inventori',
        kind: 'request',
        title: 'Ubah label testing timeout',
        stage: 'intake_pm',
      },
      'http://127.0.0.1:3001',
      null,
    );
    assert.equal(startOut.ok, true);
    assert.equal(exTest.getStatus().status, 'running');
    assert.equal(exTest.getStatus().pid, 424242);

    const dupLine = `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Memproses baris sama' }] } })}\n`;
    spawnedChild.stdout.emit('data', Buffer.from(dupLine));
    spawnedChild.stdout.emit('data', Buffer.from(dupLine));
    const midFeed = exTest.getStatus().feed.filter((f) => f.detail.includes('Memproses baris sama'));
    assert.equal(midFeed.length, 1);

    // Tunggu idle timeout (~70ms) memicu killFn & status error + bersihkan active-run.json
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(killedPid, 424242);
    assert.equal(exTest.getStatus().status, 'error');
    assert.equal(exTest.getStatus().runningTicketId, null);
    assert.ok(exTest.getStatus().lastMessage.includes('idle timeout'));
    assert.equal(fsSyncMod.existsSync(path.join(tmpLogsDir, 'active-run.json')), false);
    assert.equal(fsSyncMod.existsSync(path.join(tmpLogsDir, 'AMR-950.prompt.txt')), false);

    const runLog = exTest.getExecutionLogs('AMR-950', 100);
    assert.equal(runLog.exists, true);
    assert.ok(runLog.content.includes('RUN TIMEOUT'));
    assert.ok(runLog.content.includes('Memproses baris sama'));

    // Uji hard timeout terpisah
    let hardKilled = null;
    const exHard = createTicketExecutor(root, null, {
      logsDir: tmpLogsDir,
      idleTimeoutMs: 5000,
      hardTimeoutMs: 60,
      spawnFn: fakeSpawn,
      killFn: (pid) => {
        hardKilled = pid;
      },
      isPidAliveFn: () => false,
      findAppFn: () => ({
        key: 'inventori',
        floor: 1,
        nama: 'Inventori Test',
        knowledgeFile: 'knowledge/inventori.md',
        repoPath: tmpTargetRepo,
        mcpDb: 'db_test',
      }),
      prepareBranchFn: async (_rp, slug) => ({ prepared: true, branch: slug }),
      discoverCandidatesFn: () => [],
    });
    await exHard.startExecution(
      { id: 'AMR-951', pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', kind: 'bug', title: 'Test hard timeout', stage: 'intake_pm' },
      'http://127.0.0.1:3001',
      null,
    );
    await new Promise((r) => setTimeout(r, 140));
    assert.equal(hardKilled, 424242);
    assert.equal(exHard.getStatus().status, 'error');
    assert.ok(exHard.getStatus().lastMessage.includes('hard timeout'));
    n++;
  } finally {
    fsSyncMod.rmSync(tmpLogsDir, { recursive: true, force: true });
    fsSyncMod.rmSync(tmpTargetRepo, { recursive: true, force: true });
  }
}
const fs = await import('node:fs');
const { parseAgyModels, parseAgyUsage, parseAgyLoginStatus, extractLoginAuthUrl, createAiSettingsStore } = await import(
  '../server/ai-settings.mjs'
);
t('Setting AI: parse models, quota, dan pelacakan token harian serta per task', () => {
  const models = parseAgyModels('gemini-4-neon-medium\tGemini 4 Neon (Medium)\nclaude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)');
  assert.equal(models.length, 2);
  assert.equal(models[0].id, 'gemini-4-neon-medium');

  const quota = parseAgyUsage('Gemini Models\tWeekly Limit Remaining\t20%\t2026-12-20T02:05:26Z\nClaude and GPT models\tFive Hour Limit Remaining\t98%\t2026-12-18T07:10:03Z');
  assert.equal(quota.length, 2);
  assert.equal(quota[0].remainingPct, 20);

  const authOk = parseAgyLoginStatus('Signed in as user@aurora.co.id (Google OAuth).', 0);
  assert.equal(authOk.signedIn, true);
  assert.equal(authOk.email, 'user@aurora.co.id');
  assert.equal(authOk.provider, 'Google OAuth');
  assert.equal(parseAgyLoginStatus('Not signed in.', 1).signedIn, false);
  assert.equal(
    extractLoginAuthUrl('Open URL: https://accounts.google.com/o/oauth2/v2/auth?client_id=123&scope=email'),
    'https://accounts.google.com/o/oauth2/v2/auth?client_id=123&scope=email',
  );

  const tmpAi = path.join(os.tmpdir(), `aurora-ai-${Date.now()}.json`);
  try {
    const aiStore = createAiSettingsStore(root, tmpAi);
    aiStore.updateSettings({ model: 'gemini-4-neon-medium', executionSpeed: 'auto', fastModel: 'auto', tokenBudget: 50000 });
    assert.ok(aiStore.resolveModelForProfile('fast').includes('low'));
    assert.equal(aiStore.resolveModelForProfile('full'), 'gemini-4-neon-medium');
    aiStore.recordUsage({
      ticketId: 'AMR-101',
      title: 'Filter stok minimum',
      model: 'gemini-4-neon-medium',
      usage: { input_tokens: 1200, output_tokens: 350, thinking_tokens: 200, cache_read_tokens: 500, total_tokens: 1750 },
    });
    aiStore.recordUsage({
      ticketId: 'AMR-102',
      title: 'Ubah label jenis barang',
      model: 'gemini-4-hydrogen-low',
      usage: { input_tokens: 900, output_tokens: 250, thinking_tokens: 100, cache_read_tokens: 300, total_tokens: 1250 },
    });
    // Task baru setelah Reset yang kebetulan memakai ID AMR-101 lagi pada hari yang sama tidak boleh menimpa AMR-101 sebelumnya
    aiStore.recordUsage({
      ticketId: 'AMR-101',
      title: 'Tambah kolom status aktif',
      model: 'gemini-4-hydrogen-low',
      usage: { input_tokens: 500, output_tokens: 100, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 600 },
    });
    // Catat juga tanggal berbeda untuk memastikan riwayat per hari terpisah rapi
    aiStore.recordUsage({
      ticketId: 'AMR-099',
      title: 'Perbaiki export PDF kemarin',
      model: 'gemini-4-neon-medium',
      date: '2026-01-15',
      usage: { input_tokens: 2000, output_tokens: 400, thinking_tokens: 100, cache_read_tokens: 0, total_tokens: 2500 },
    });
    const st = aiStore.get();
    assert.equal(st.model, 'gemini-4-neon-medium');
    assert.equal(st.daily.totalTokens, 3600);
    assert.equal(st.remainingTokens, 50000 - 3600);
    assert.equal(st.tasks.length, 3);
    assert.equal(st.historyByDate['2026-01-15'].daily.totalTokens, 2500);
    assert.equal(st.historyByDate['2026-01-15'].tasks.length, 1);
    assert.ok(st.availableDates.includes('2026-01-15'));

    // Reset hari ini tidak menghapus riwayat tanggal lain
    const afterReset = aiStore.updateSettings({ resetUsage: true, resetDate: st.today });
    assert.equal(afterReset.daily.totalTokens, 0);
    assert.equal(afterReset.tasks.length, 0);
    assert.equal(afterReset.historyByDate['2026-01-15'].tasks.length, 1);
  } finally {
    if (fs.existsSync(tmpAi)) fs.unlinkSync(tmpAi);
  }
});
const { readKnowledgeDocs } = await import('../server/knowledge.mjs');
const { createSkillsStore, normalizeSkillId } = await import('../server/skills.mjs');
const { createWorkerServer } = await import('../server/index.mjs');
const tmpState = path.join(os.tmpdir(), `aurora-state-${Date.now()}.json`);
const tmpAiSrv = path.join(os.tmpdir(), `aurora-ai-srv-${Date.now()}.json`);
const tmpSkillsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-skills-'));
const srvAiStore = createAiSettingsStore(root, tmpAiSrv);
const srvSkillsStore = createSkillsStore(root, tmpSkillsDir);

// Uji CRUD Skills Manager + injeksi prompt terprioritas (Poin 2)
assert.equal(normalizeSkillId('Standar Phalcon 5!'), 'standar-phalcon-5');
assert.equal(normalizeSkillId('***'), '');
{
  const invalidEmpty = srvSkillsStore.create({ name: 'Kosong', content: '   ' });
  assert.equal(invalidEmpty.ok, false);
  const c1 = srvSkillsStore.create({
    id: 'phalcon-db-guard',
    name: 'Phalcon DB Read-Only',
    content: '# DB Guard\nSelalu pakai query READ ONLY via MCP dan LoggableModelTrait.',
    appKeys: ['inventori'],
    roles: ['developer', 'tester'],
    priority: 120,
    fastTrackIncluded: false,
  });
  assert.equal(c1.ok, true);
  assert.equal(fs.existsSync(path.join(tmpSkillsDir, 'phalcon-db-guard', 'skills.md')), true);
  const c2 = srvSkillsStore.create({
    id: 'ui-indo-baku',
    name: 'Bahasa Indonesia Baku',
    content: '# Label UI\nGunakan istilah awam Bahasa Indonesia tanpa null/kode teknis.',
    appKeys: ['all'],
    roles: ['developer'],
    priority: 200,
    fastTrackIncluded: true,
  });
  assert.equal(c2.ok, true);
  const listAll = srvSkillsStore.list();
  assert.equal(listAll[0].id, 'ui-indo-baku'); // prio 200 di atas 120

  const fullBlock = srvSkillsStore.buildSkillsPromptBlock('inventori', { profile: 'full' }).join('\n');
  assert.ok(fullBlock.includes('Phalcon DB Read-Only'));
  assert.ok(fullBlock.includes('Bahasa Indonesia Baku'));
  const akBlock = srvSkillsStore.buildSkillsPromptBlock('akuntansi', { profile: 'full' }).join('\n');
  assert.equal(akBlock.includes('Phalcon DB Read-Only'), false);
  assert.ok(akBlock.includes('Bahasa Indonesia Baku'));
  const fastBlock = srvSkillsStore.buildSkillsPromptBlock('inventori', { profile: 'fast' }).join('\n');
  assert.equal(fastBlock.includes('Phalcon DB Read-Only'), false);
  assert.ok(fastBlock.includes('Bahasa Indonesia Baku'));

  const fastPromptWithSkill = buildExecutionPrompt(
    { id: 'AMR-301', pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', kind: 'request', title: 'Ubah label', stage: 'intake_pm' },
    'http://127.0.0.1:3001',
    root,
    { profile: 'fast', skillsBlock: srvSkillsStore.buildSkillsPromptBlock('inventori', { profile: 'fast' }) },
  );
  assert.ok(fastPromptWithSkill.includes('Bahasa Indonesia Baku'));
  const spawnWithSkills = buildAgySpawnConfig({ prompt: 'full', app: { repoPath: root }, profile: 'full', skillsDir: tmpSkillsDir });
  assert.ok(spawnWithSkills.args.includes('--add-dir'));
  n++;
}
let mockSignedIn = true;
const srvAiWrapped = {
  ...srvAiStore,
  getAccountStatus: async () =>
    mockSignedIn
      ? { signedIn: true, email: 'test@aurora.local', provider: 'Google OAuth', raw: 'Signed in as test@aurora.local' }
      : { signedIn: false, email: null, provider: null, raw: 'Not signed in.' },
  getModels: async () => (mockSignedIn ? [{ id: 'gemini-4-neon-medium', name: 'Gemini 4 Neon (Medium)' }] : []),
};
let execStartedFor = null;
let capturedExecBaseUrl = null;
const mockExecutor = {
  getStatus: () => ({ status: execStartedFor ? 'running' : 'idle', runningTicketId: execStartedFor, lastTicketId: execStartedFor, startedAt: null, finishedAt: null, lastMessage: null, conversationId: null }),
  startExecution: (tk, baseUrl) => {
    execStartedFor = tk?.id ?? null;
    capturedExecBaseUrl = baseUrl;
    return { ok: Boolean(tk), execution: mockExecutor.getStatus() };
  },
  getExecutionLogs: (ticketId) => ({
    ok: true,
    ticketId,
    exists: true,
    logFile: `server/logs/${ticketId}.log`,
    content: `[14:00:00] Test persistent log for ${ticketId}`,
    totalLines: 1,
  }),
  stopExecution: () => {
    execStartedFor = null;
    return mockExecutor.getStatus();
  },
  resetExecution: () => {
    execStartedFor = null;
    return { status: 'idle', runningTicketId: null, lastTicketId: null, startedAt: null, finishedAt: null, lastMessage: null, conversationId: null, feed: [], repo: null };
  },
};
const prevSrvAuth = {
  AUTH_ENABLED: process.env.AUTH_ENABLED,
  AUTH_PASSWORD: process.env.AUTH_PASSWORD,
  AUTH_USERNAME: process.env.AUTH_USERNAME,
  API_AUTH_TOKEN: process.env.API_AUTH_TOKEN,
  FLOOR_KEY_1: process.env.FLOOR_KEY_1,
  FLOOR_KEY_2: process.env.FLOOR_KEY_2,
  FLOOR_KEY_INVENTORI: process.env.FLOOR_KEY_INVENTORI,
  FLOOR_KEY_AKUNTANSI: process.env.FLOOR_KEY_AKUNTANSI,
};
process.env.AUTH_ENABLED = 'false';
process.env.AUTH_PASSWORD = '';
process.env.AUTH_USERNAME = '';
process.env.API_AUTH_TOKEN = '';
process.env.FLOOR_KEY_1 = '';
process.env.FLOOR_KEY_2 = '';
process.env.FLOOR_KEY_INVENTORI = '';
process.env.FLOOR_KEY_AKUNTANSI = '';

const srv = createWorkerServer({ stateFile: tmpState, aiStore: srvAiWrapped, skillsStore: srvSkillsStore, executor: mockExecutor });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
try {
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}`;
  // Lantai 2: Aplikasi Akuntansi routing independen ke actor *_ak tanpa mengganggu actor Lantai 1
  let akSim = W.createInitialSimState();
  akSim = W.createTicket(akSim, {
    source: 'amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'akuntansi',
    kind: 'request',
    title: 'Tambah filter periode neraca saldo',
    time: '10:00',
  });
  const akDesksIdle = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), akSim);
  assert.equal(akDesksIdle.find((d) => d.desk.key === 'pm_ak').doing.activity, 'siaga');
  const akDesks1 = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), akSim, false, Date.now(), { executingTicketId: 'AMR-101' });
  assert.equal(akDesks1.find((d) => d.desk.key === 'pm_ak').doing.activity, 'kerja');
  assert.equal(akDesks1.find((d) => d.desk.key === 'pm').doing.activity, 'siaga');
  akSim = W.advanceSimulation(akSim, { ticketId: 'AMR-101', time: '10:01' }); // intake -> mapping_pm
  akSim = W.advanceSimulation(akSim, { ticketId: 'AMR-101', time: '10:02' }); // mapping -> dev_work
  assert.equal(akSim.tickets[0].devBranch, 'feat/amr-101-akuntansi');
  assert.equal(akSim.handoff.from, 'pm_ak');
  assert.equal(akSim.handoff.to, 'developer_ak');
  const akDesks2 = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), akSim);
  assert.equal(akDesks2.find((d) => d.desk.key === 'developer_ak').doing.activity, 'kerja');
  assert.equal(akDesks2.find((d) => d.desk.key === 'developer').doing.activity, 'siaga');
  assert.equal(W.getAnomalyRoomTarget('PDAM Tirta Sukapura', 'akuntansi')?.floor, 2);
  assert.equal(W.simulationBoard(akSim, 1).tickets.length, 0);
  assert.equal(W.simulationBoard(akSim, 2).tickets.length, 1);

  let mixAnom = W.triggerAnomaliReport(akSim, { appKey: 'inventori', count: 2, details: [{ judul: 'A', rincian: 'r', tabel: 't', jumlah: 2, tingkat: 'tinggi' }] });
  mixAnom = W.triggerAnomaliReport(mixAnom, { appKey: 'akuntansi', count: 1, details: [{ judul: 'B', rincian: 'r', tabel: 't', jumlah: 1, tingkat: 'sedang' }] });
  assert.equal(mixAnom.anomalies.length, 2);
  const onlyInv = W.clearAnomalies(mixAnom, 'akuntansi');
  assert.equal(onlyInv.anomalies.length, 1);
  assert.equal(onlyInv.anomalies[0].appKey, 'inventori');

  const docs = readKnowledgeDocs(root);
  assert.equal(docs.length, 3);
  assert.ok(docs.some((d) => d.appKey === 'inventori' && d.content.includes('Phalcon 5')));
  assert.ok(docs.some((d) => d.appKey === 'akuntansi' && d.content.includes('db_accis_sukapura_tasik')));

  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.knowledgeCount, 3);
  assert.equal(health.mcp.http.name, 'MCP HTTP');
  assert.equal(health.mcp.akuntansi.database, process.env.MCP_AKUNTANSI_DATABASE || 'db_accis_sukapura_tasik');
  assert.equal('kpi' in health.mcp, false);

  const kb = await (await fetch(`${base}/api/knowledge`)).json();
  assert.equal(Array.isArray(kb.docs), true);

  const hook = await (
    await fetch(`${base}/api/amora/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', kind: 'error', title: 'Kartu stok mutasi selisih' }),
    })
  ).json();
  assert.equal(hook.ok, true);
  assert.equal(hook.state.tickets[0].pdam, 'PDAM Tirta Sukapura');
  assert.equal(hook.state.tickets[0].appKey, 'inventori');
  assert.equal(hook.state.tickets[0].title, 'Kartu stok mutasi selisih');

  await fetch(`${base}/api/advance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticketId: hook.state.tickets[0].id, rejectPm: true, reason: 'Sebutkan modul & gudang' }),
  });
  const clarifyRes = await (
    await fetch(`${base}/api/tickets/clarify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId: hook.state.tickets[0].id, clarification: 'modul Opname Gudang Pusat' }),
    })
  ).json();
  assert.equal(clarifyRes.ok, true);
  assert.equal(clarifyRes.state.tickets[0].originalTitle, 'Kartu stok mutasi selisih');
  assert.equal(clarifyRes.state.tickets[0].title, 'Kartu stok mutasi selisih — Klarifikasi: modul Opname Gudang Pusat');
  assert.equal(clarifyRes.state.tickets[0].stage, 'intake_pm');

  const adv = await (await fetch(`${base}/api/advance`, { method: 'POST', body: '{}' })).json();
  assert.equal(adv.state.tickets[0].stage, 'mapping_pm');

  const execRes = await (
    await fetch(`${base}/api/tickets/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Host: 'proxy.example.com' },
      body: JSON.stringify({ ticketId: hook.state.tickets[0].id }),
    })
  ).json();
  assert.equal(execRes.ok, true);
  assert.equal(execRes.execution.status, 'running');
  assert.equal(execRes.execution.runningTicketId, hook.state.tickets[0].id);
  assert.equal(capturedExecBaseUrl, base);

  const execLogsRes = await (await fetch(`${base}/api/execution/logs?ticketId=${hook.state.tickets[0].id}`)).json();
  assert.equal(execLogsRes.ok, true);
  assert.equal(execLogsRes.exists, true);
  assert.ok(execLogsRes.content.includes(hook.state.tickets[0].id));

  // Saat akun logout / ganti akun, eksekusi task, audit anomali, dan daftar model terkunci / kosong
  mockSignedIn = false;
  const lockedExec = await fetch(`${base}/api/tickets/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ticketId: hook.state.tickets[0].id }),
  });
  assert.equal(lockedExec.status, 400);
  assert.equal((await lockedExec.json()).ok, false);
  const lockedAnom = await fetch(`${base}/api/anomalies/audit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appKey: 'inventori' }),
  });
  assert.equal(lockedAnom.status, 400);
  assert.equal((await lockedAnom.json()).ok, false);
  const lockedAi = await (await fetch(`${base}/api/ai/settings`)).json();
  assert.equal(lockedAi.models.length, 0);
  mockSignedIn = true;

  const stopRes = await (await fetch(`${base}/api/tickets/execute/stop`, { method: 'POST', body: '{}' })).json();
  assert.equal(stopRes.ok, true);
  assert.equal(stopRes.execution.status, 'idle');

  const clr = await (await fetch(`${base}/api/anomalies/clear`, { method: 'POST', body: '{}' })).json();
  assert.equal(clr.ok, true);
  assert.equal(clr.state.anomalies.length, 0);

  const aiSave = await (
    await fetch(`${base}/api/ai/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'claude-sonnet-5-5-medium', tokenBudget: 250000 }),
    })
  ).json();
  assert.equal(aiSave.ok, true);
  assert.equal(aiSave.ai.model, 'claude-sonnet-5-5-medium');
  assert.equal(aiSave.ai.tokenBudget, 250000);

  // Uji status menuju meja & diam dulu (walking_to_desk -> settling -> ready) pada workflow UI & worker
  let prepSim = W.createTicket(W.createInitialSimState(), {
    source: 'amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'bug',
    title: 'Periksa stok gudang',
    time: '10:15',
  });
  const walkDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:15'), prepSim, false, Date.now(), {
    phases: { pm: 'walking_to_desk' },
    preparingActors: ['anomali'],
    executingTicketId: 'AMR-101',
  });
  assert.equal(walkDesks.find((d) => d.desk.key === 'pm').doing.label, 'menuju meja kerja…');
  assert.equal(walkDesks.find((d) => d.desk.key === 'anomali').doing.activity, 'kerja');
  const settleDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:15'), prepSim, false, Date.now(), {
    phases: { pm: 'settling' },
    executingTicketId: 'AMR-101',
  });
  assert.equal(settleDesks.find((d) => d.desk.key === 'pm').doing.label, 'diam & bersiap di meja…');

  // Aktifkan UI client lalu verifikasi /api/advance menunggu actor tujuan ready di meja
  await fetch(`${base}/api/state?ui=1`);
  await fetch(`${base}/api/actors/desk-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phases: { pm: 'ready', developer: 'idle' } }),
  });
  let advDone = false;
  const advWait = fetch(`${base}/api/advance`, { method: 'POST', body: '{}' }).then(async (r) => {
    advDone = true;
    return r.json();
  });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(advDone, false);
  await fetch(`${base}/api/actors/desk-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phases: { developer: 'settling' } }),
  });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(advDone, false);
  await fetch(`${base}/api/actors/desk-status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phases: { developer: 'ready' } }),
  });
  const advWaited = await advWait;
  assert.equal(advDone, true);
  assert.equal(advWaited.state.tickets[0].stage, 'dev_work');

  const rst = await (await fetch(`${base}/api/reset`, { method: 'POST', body: '{}' })).json();
  assert.equal(rst.state.tickets.length, 0);
  assert.equal(rst.execution.status, 'idle');
  assert.equal(rst.execution.lastTicketId, null);

  // Uji HTTP API /api/skills CRUD + toggle + delete
  const skList1 = await (await fetch(`${base}/api/skills`)).json();
  assert.equal(skList1.ok, true);
  assert.equal(skList1.skills.length, 2);
  const skCreate = await (
    await fetch(`${base}/api/skills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Checklist QA Volt',
        description: 'Validasi JS dan Volt',
        content: '# QA Volt\nPastikan tidak ada error JS di index.volt.',
        appKeys: ['inventori'],
        priority: 150,
      }),
    })
  ).json();
  assert.equal(skCreate.ok, true);
  assert.equal(skCreate.skill.id, 'checklist-qa-volt');

  const skUpd = await (
    await fetch(`${base}/api/skills`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'checklist-qa-volt', priority: 300, fastTrackIncluded: true }),
    })
  ).json();
  assert.equal(skUpd.ok, true);
  assert.equal(skUpd.skill.priority, 300);
  assert.equal(skUpd.skill.fastTrackIncluded, true);

  const skTog = await (
    await fetch(`${base}/api/skills/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'checklist-qa-volt', enabled: false }),
    })
  ).json();
  assert.equal(skTog.ok, true);
  assert.equal(skTog.skill.enabled, false);

  const skDel = await (await fetch(`${base}/api/skills?id=checklist-qa-volt`, { method: 'DELETE' })).json();
  assert.equal(skDel.ok, true);
  assert.equal(skDel.deletedId, 'checklist-qa-volt');
  assert.equal(skDel.skills.length, 2);

  // Uji Poin 3: resolveAppRepoPath, git worktree terisolasi, diff viewer API, dan cleanup worktree
  const tmpWtRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-wt-repo-'));
  const prevRepoEnv = process.env.REPO_PATH_INVENTORI;
  const prevWtMode = process.env.GIT_WORKTREE_MODE;
  try {
    fs.mkdirSync(path.join(tmpWtRepo, 'app', 'views'), { recursive: true });
    fs.writeFileSync(path.join(tmpWtRepo, 'app', 'views', 'index.js'), 'const judul = "Lama";\n');
    const { execFileSync: execGit } = await import('node:child_process');
    execGit('git', ['init', '-b', 'development'], { cwd: tmpWtRepo, windowsHide: true });
    execGit('git', ['config', 'user.email', 'test@aurora.local'], { cwd: tmpWtRepo, windowsHide: true });
    execGit('git', ['config', 'user.name', 'Test'], { cwd: tmpWtRepo, windowsHide: true });
    execGit('git', ['add', '-A'], { cwd: tmpWtRepo, windowsHide: true });
    execGit('git', ['commit', '-m', 'init dev'], { cwd: tmpWtRepo, windowsHide: true });

    process.env.REPO_PATH_INVENTORI = tmpWtRepo;
    process.env.GIT_WORKTREE_MODE = 'worktree';
    assert.equal(resolveAppRepoPath({ key: 'inventori', repoPath: '/fallback' }), path.resolve(tmpWtRepo));
    assert.equal(resolveAppRepoPath({ key: 'inventori', repoPath: '/fallback' }, {}), '/fallback');
    assert.equal(getWorktreeMode(), 'worktree');

    // Buat tiket baru lalu siapkan worktree terisolasi
    const wtCreate = await (
      await fetch(`${base}/api/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'amora',
          pdam: 'PDAM Tirta Sukapura',
          appKey: 'inventori',
          kind: 'request',
          title: 'Ubah judul halaman stok',
        }),
      })
    ).json();
    const wtTicket = wtCreate.state.tickets[0];
    const wtBranch = `feat/${wtTicket.id.toLowerCase()}-inventori`;
    const wtPrep = await prepareTicketWorkspace(tmpWtRepo, wtTicket.id, wtBranch, 'worktree');
    assert.equal(wtPrep.prepared, true);
    assert.equal(wtPrep.mode, 'worktree');
    assert.ok(wtPrep.workDir.includes('.aurora-worktrees'));
    assert.equal(resolveTicketWorkDir(tmpWtRepo, wtTicket.id), wtPrep.workDir);

    // Repo utama harus tetap bersih di branch development (.git/info/exclude menahan .aurora-worktrees/)
    const mainBranch = execGit('git', ['-C', tmpWtRepo, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim();
    const mainStatus = execGit('git', ['-C', tmpWtRepo, 'status', '--porcelain'], { encoding: 'utf8', windowsHide: true }).trim();
    assert.equal(mainBranch, 'development');
    assert.equal(mainStatus, '');

    // Ubah file di dalam worktree & commit + QA
    fs.writeFileSync(path.join(wtPrep.workDir, 'app', 'views', 'index.js'), 'const judul = "Baru";\n');
    const wtCommit = await commitTicketBranch(wtPrep.workDir, wtBranch, 'feat(inventori): ubah judul');
    assert.equal(wtCommit.committed, true);
    const wtQa = await runRepoQaVerification(wtPrep.workDir, wtBranch);
    assert.equal(wtQa.ok, true);

    // Cek endpoint HTTP GET /api/tickets/diff dalam mode worktree
    const diffRes1 = await (await fetch(`${base}/api/tickets/diff?ticketId=${encodeURIComponent(wtTicket.id)}`)).json();
    assert.equal(diffRes1.ok, true);
    assert.equal(diffRes1.mode, 'worktree');
    assert.equal(diffRes1.filesChanged, 1);
    assert.equal(diffRes1.totalAdditions, 1);
    assert.equal(diffRes1.totalDeletions, 1);
    assert.ok(diffRes1.diffText.includes('+const judul = "Baru";'));

    // Cleanup worktree -> diff tetap tersedia dari branch commit
    const cleaned = await cleanupTicketWorktrees(tmpWtRepo, wtTicket.id);
    assert.equal(cleaned.cleaned, 1);
    assert.equal(resolveTicketWorkDir(tmpWtRepo, wtTicket.id), tmpWtRepo);
    const diffSnap2 = await getTicketDiffSnapshot(tmpWtRepo, wtTicket.id, wtBranch);
    assert.equal(diffSnap2.ok, true);
    assert.equal(diffSnap2.mode, 'branch');
    assert.ok(diffSnap2.diffText.includes('+const judul = "Baru";'));

    // Buat worktree kedua + file kotor lalu uji POST /api/tickets/worktree-cleanup & POST /api/tickets/git-merge
    const wtCreate2 = await (
      await fetch(`${base}/api/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'amora',
          pdam: 'PDAM Tirta Sukapura',
          appKey: 'inventori',
          kind: 'bug',
          title: 'Perbaiki footer tabel stok',
        }),
      })
    ).json();
    const wtTicket2 = wtCreate2.state.tickets[0];
    const wtBranch2 = `fix/${wtTicket2.id.toLowerCase()}-inventori`;
    const wtPrep2 = await prepareTicketWorkspace(tmpWtRepo, wtTicket2.id, wtBranch2, 'worktree');
    assert.equal(wtPrep2.prepared, true);
    fs.writeFileSync(path.join(wtPrep2.workDir, 'app', 'views', 'index.js'), 'const judul = "Footer Baru";\n');

    // Cleanup tanpa force pada worktree kotor harus ditolak (400 dirty)
    const dirtyCleanRes = await fetch(`${base}/api/tickets/worktree-cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId: wtTicket2.id, force: false }),
    });
    assert.equal(dirtyCleanRes.status, 400);
    const dirtyCleanJson = await dirtyCleanRes.json();
    assert.equal(dirtyCleanJson.dirty, true);

    // Commit lalu gabungkan via HTTP POST /api/tickets/git-merge (otomatis merge ke development + bersihkan worktree)
    const wtCommit2 = await commitTicketBranch(wtPrep2.workDir, wtBranch2, 'fix(inventori): perbaiki footer');
    assert.equal(wtCommit2.committed, true);
    const gitMergeRes = await fetch(`${base}/api/tickets/git-merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId: wtTicket2.id, cleanupAfter: true }),
    });
    assert.equal(gitMergeRes.status, 200);
    const gitMergeJson = await gitMergeRes.json();
    assert.equal(gitMergeJson.ok, true);
    assert.equal(gitMergeJson.merged, true);
    assert.equal(gitMergeJson.baseBranch, 'development');
    assert.equal(gitMergeJson.cleanedWorktree, 1);
    assert.ok(gitMergeJson.mergeCommitHash);
    assert.equal(gitMergeJson.state.tickets.find((t) => t.id === wtTicket2.id).mergeStatus, 'merged_dev');
    assert.ok(fs.readFileSync(path.join(tmpWtRepo, 'app', 'views', 'index.js'), 'utf8').includes('Footer Baru'));
    assert.equal(resolveTicketWorkDir(tmpWtRepo, wtTicket2.id), tmpWtRepo);
    const mergedSnap2 = await getTicketDiffSnapshot(tmpWtRepo, wtTicket2.id, wtBranch2);
    assert.equal(mergedSnap2.ok, true);
    assert.equal(mergedSnap2.alreadyMergedInGit, true);
    assert.ok(mergedSnap2.diffText.includes('Footer Baru'));

    // Uji push branch fitur ke bare remote origin -> origin/development tetap bersih, hanya branch fitur yang ter-push
    const tmpBareOrigin = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-bare-origin-'));
    try {
      execGit('git', ['init', '--bare', tmpBareOrigin], { windowsHide: true });
      execGit('git', ['-C', tmpWtRepo, 'remote', 'add', 'origin', tmpBareOrigin], { windowsHide: true });
      const beforePushDiff = await (await fetch(`${base}/api/tickets/diff?ticketId=${encodeURIComponent(wtTicket2.id)}`)).json();
      assert.equal(beforePushDiff.hasOrigin, true);
      assert.equal(beforePushDiff.remoteBranchExists, false);
      assert.equal(beforePushDiff.needsPush, true);

      const pushRes = await fetch(`${base}/api/tickets/git-push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: wtTicket2.id, branch: wtBranch2 }),
      });
      assert.equal(pushRes.status, 200);
      const pushJson = await pushRes.json();
      assert.equal(pushJson.ok, true);
      assert.equal(pushJson.pushed, true);
      assert.equal(pushJson.branch, wtBranch2);
      assert.equal(pushJson.remoteBranchExists, true);
      assert.equal(pushJson.needsPush, false);
      const diffAfterPush = await (await fetch(`${base}/api/tickets/diff?ticketId=${encodeURIComponent(wtTicket2.id)}`)).json();
      assert.equal(diffAfterPush.hasOrigin, true);
      assert.equal(diffAfterPush.remoteBranchExists, true);
      assert.equal(diffAfterPush.branchAheadCount, 0);
      assert.equal(diffAfterPush.needsPush, false);

      // Push langsung ke branch development wajib ditolak (400)
      const denyBasePush = await fetch(`${base}/api/tickets/git-push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: wtTicket2.id, branch: 'development' }),
      });
      assert.equal(denyBasePush.status, 400);

      // Uji kredensial Git per lantai (unit isolation: Lt.1 vs Lt.2, db_secret override, tokenMask)
      const unitEnvCreds = resolveFloorGitCredentials(1, {
        GIT_USERNAME_1: 'inv-user',
        GIT_TOKEN_1: 'secret-inv-1234',
        GIT_USERNAME_2: 'ak-user',
        GIT_TOKEN_2: 'secret-ak-9876',
      });
      assert.equal(unitEnvCreds.username, 'inv-user');
      assert.equal(unitEnvCreds.token, 'secret-inv-1234');
      assert.equal(unitEnvCreds.source, 'env_floor');
      const unitEnvF2 = resolveFloorGitCredentials(2, {
        GIT_USERNAME_1: 'inv-user',
        GIT_TOKEN_1: 'secret-inv-1234',
      });
      assert.equal(unitEnvF2.configured, false);
      const unitStatus = getGitCredentialsStatus({
        GIT_USERNAME_1: 'inv-user',
        GIT_TOKEN_1: 'secret-inv-1234',
      });
      assert.equal(unitStatus.floors['1'].tokenMask, '••••1234');
      assert.equal(unitStatus.floors['2'].configured, false);
    } finally {
      try {
        execGit('git', ['-C', tmpWtRepo, 'remote', 'remove', 'origin'], { windowsHide: true });
      } catch {
        /* abaikan */
      }
      if (fs.existsSync(tmpBareOrigin)) fs.rmSync(tmpBareOrigin, { recursive: true, force: true });
    }

    // Tiket ketiga: jika worktree sudah dihapus via POST /api/tickets/worktree-cleanup, maka POST /api/tickets/git-merge wajib ditolak (400)
    const wtCreate3 = await (
      await fetch(`${base}/api/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'amora',
          pdam: 'PDAM Tirta Sukapura',
          appKey: 'inventori',
          kind: 'request',
          title: 'Uji blokir merge setelah hapus worktree',
        }),
      })
    ).json();
    const wtTicket3 = wtCreate3.state.tickets[0];
    const wtBranch3 = `feat/${wtTicket3.id.toLowerCase()}-inventori`;
    const wtPrep3 = await prepareTicketWorkspace(tmpWtRepo, wtTicket3.id, wtBranch3, 'worktree');
    assert.equal(wtPrep3.prepared, true);
    fs.writeFileSync(path.join(wtPrep3.workDir, 'app', 'views', 'index.js'), 'const judul = "Harus Diblokir";\n');
    const wtCommit3 = await commitTicketBranch(wtPrep3.workDir, wtBranch3, 'feat(inventori): uji blokir merge');
    assert.equal(wtCommit3.committed, true);

    const wtCleanRes3 = await fetch(`${base}/api/tickets/worktree-cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId: wtTicket3.id, force: false }),
    });
    assert.equal(wtCleanRes3.status, 200);
    const wtCleanJson3 = await wtCleanRes3.json();
    assert.equal(wtCleanJson3.ok, true);
    assert.equal(wtCleanJson3.worktreeCleaned, true);
    assert.equal(wtCleanJson3.state.tickets.find((t) => t.id === wtTicket3.id).worktreeCleaned, true);

    const diffAfterClean3 = await (await fetch(`${base}/api/tickets/diff?ticketId=${encodeURIComponent(wtTicket3.id)}`)).json();
    assert.equal(diffAfterClean3.worktreeCleaned, true);

    const blockedMergeRes = await fetch(`${base}/api/tickets/git-merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId: wtTicket3.id, cleanupAfter: true }),
    });
    assert.equal(blockedMergeRes.status, 400);
    const blockedMergeJson = await blockedMergeRes.json();
    assert.equal(blockedMergeJson.ok, false);
    assert.equal(blockedMergeJson.worktreeCleaned, true);
    assert.notEqual(blockedMergeJson.state.tickets.find((t) => t.id === wtTicket3.id).mergeStatus, 'merged_dev');

    const missingDiffRes = await fetch(`${base}/api/tickets/diff?ticketId=TIDAK-ADA`);
    assert.equal(missingDiffRes.status, 404);
    n++;
  } finally {
    if (prevRepoEnv === undefined) delete process.env.REPO_PATH_INVENTORI;
    else process.env.REPO_PATH_INVENTORI = prevRepoEnv;
    if (prevWtMode === undefined) delete process.env.GIT_WORKTREE_MODE;
    else process.env.GIT_WORKTREE_MODE = prevWtMode;
    if (fs.existsSync(tmpWtRepo)) fs.rmSync(tmpWtRepo, { recursive: true, force: true });
  }
  n++;
} finally {
  await new Promise((r) => srv.close(r));
  for (const [k, v] of Object.entries(prevSrvAuth)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  if (fs.existsSync(tmpState)) fs.unlinkSync(tmpState);
  if (fs.existsSync(tmpAiSrv)) fs.unlinkSync(tmpAiSrv);
  if (fs.existsSync(tmpSkillsDir)) fs.rmSync(tmpSkillsDir, { recursive: true, force: true });
}

// Uji Poin 4: Keamanan (AES-256-GCM, redaction, CORS/Bearer auth, rate limiter) & SQLite WAL + migrasi JSON
{
  const fsSync = await import('node:fs');
  const httpMod = await import('node:http');
  const tmpSecDir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'aurora-sec-db-'));
  const keyFile = path.join(tmpSecDir, '.aurora-master.key');
  const dbPath = path.join(tmpSecDir, 'kantor-test.db');
  const legacyStatePath = path.join(tmpSecDir, 'legacy-state.json');
  const legacyAiPath = path.join(tmpSecDir, 'legacy-ai.json');
  let db1 = null;
  let db2 = null;
  let srvSec = null;
  const prevAuthEnv = process.env.API_AUTH_TOKEN;
  const prevSecPass = process.env.AUTH_PASSWORD;
  const prevSecUser = process.env.AUTH_USERNAME;
  const prevSecEnabled = process.env.AUTH_ENABLED;
  process.env.AUTH_PASSWORD = '';
  process.env.AUTH_USERNAME = '';
  process.env.AUTH_ENABLED = 'false';

  try {
    // 1. Master key & AES-256-GCM
    const k1 = resolveMasterKey(tmpSecDir, { keyFile });
    const k2 = resolveMasterKey(tmpSecDir, { keyFile });
    assert.equal(k1.length, 32);
    assert.equal(k1.equals(k2), true);
    const cipher = encryptSecret('rahasia-super-aman', k1);
    assert.equal(isEncryptedSecret(cipher), true);
    assert.equal(decryptSecret(cipher, k1), 'rahasia-super-aman');
    assert.throws(() => decryptSecret(`${cipher.slice(0, -2)}AA`, k1));

    // 2. Redaksi secret pada log
    const rawLog = 'postgres://admin:Rahasia123@db.local:5432/inv Bearer abcdefghijkl12345 api_key=secretvalue99';
    const masked = redactSecrets(rawLog, { API_AUTH_TOKEN: 'secretvalue99' });
    assert.ok(!masked.includes('Rahasia123'));
    assert.ok(!masked.includes('abcdefghijkl12345'));
    assert.ok(!masked.includes('secretvalue99'));
    assert.ok(masked.includes('[REDACTED]'));

    // 3. CORS & Rate Limiter
    assert.equal(resolveCorsOrigin({ headers: { origin: 'http://localhost:5173' } }, {}), 'http://localhost:5173');
    assert.equal(resolveCorsOrigin({ headers: { origin: 'https://evil.example' } }, {}), null);
    assert.equal(authorizeApiRequest({ method: 'GET', headers: { origin: 'https://evil.example' } }, '/api/state', {}).status, 403);
    const rl = createRateLimiter({ maxRequests: 10, windowMs: 60_000 });
    for (let i = 0; i < 10; i++) assert.equal(rl.check('1.2.3.4', 1000).allowed, true);
    assert.equal(rl.check('1.2.3.4', 1000).allowed, false);

    // 4. SQLite WAL + migrasi otomatis JSON + secret table + audit log
    const seedState = W.createTicket(W.createInitialSimState(), {
      source: 'amora',
      pdam: 'PDAM Tirta Sukapura',
      appKey: 'inventori',
      kind: 'bug',
      title: 'Migrasi SQLite test',
      time: '08:30',
    });
    fsSync.writeFileSync(legacyStatePath, JSON.stringify(seedState));
    fsSync.writeFileSync(legacyAiPath, JSON.stringify({ model: 'gemini-4-neon-medium', tokenBudget: 500_000 }));

    const { createWorkflowStore } = await import('../server/store.mjs');
    const { createAiSettingsStore } = await import('../server/ai-settings.mjs');
    db1 = createAppDatabase(tmpSecDir, { dbPath, masterKey: k1 });
    assert.equal(db1.getJournalMode().toLowerCase(), 'wal');

    db1.setSecret('amora_token', 'tok-rahasia-xyz');
    assert.equal(db1.getSecret('amora_token'), 'tok-rahasia-xyz');

    const wfStore1 = createWorkflowStore(tmpSecDir, { stateFile: legacyStatePath, db: db1 });
    const aiStore1 = createAiSettingsStore(tmpSecDir, { settingsFile: legacyAiPath, db: db1 });
    assert.equal(wfStore1.get().tickets[0].title, 'Migrasi SQLite test');
    assert.equal(aiStore1.get().model, 'gemini-4-neon-medium');
    assert.equal(aiStore1.get().tokenBudget, 500_000);
    wfStore1.addTicket({ source: 'amora', pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', kind: 'request', title: 'Disimpan di SQLite' });
    db1.close();
    db1 = null;

    // Buka ulang DB di instance baru -> data tetap ada meski file JSON tidak dibaca
    db2 = createAppDatabase(tmpSecDir, { dbPath, masterKey: k1 });
    const wfStore2 = createWorkflowStore(tmpSecDir, { stateFile: path.join(tmpSecDir, 'tidak-ada.json'), db: db2 });
    assert.equal(wfStore2.get().tickets.length, 2);
    assert.equal(wfStore2.get().tickets[0].title, 'Disimpan di SQLite');
    assert.ok(db2.listSecurityEvents(10).some((e) => e.action === 'migrate_json'));

    // 5. HTTP Server Security Guard (Bearer Auth + CORS + /api/security/status)
    const { createApiHandler } = await import('../server/index.mjs');
    process.env.AUTH_ENABLED = '';
    process.env.API_AUTH_TOKEN = 'aurora-secret-token-2026';
    const secHandler = createApiHandler({ db: db2, aiStore: createAiSettingsStore(tmpSecDir, { settingsFile: legacyAiPath, db: db2 }) });
    srvSec = httpMod.createServer(secHandler);
    await new Promise((r) => srvSec.listen(0, '127.0.0.1', r));
    const secPort = srvSec.address().port;
    const secBase = `http://127.0.0.1:${secPort}`;

    // /api/health terbuka & menyertakan status security
    const healthRes = await (await fetch(`${secBase}/api/health`)).json();
    assert.equal(healthRes.ok, true);
    assert.equal(healthRes.security.sqliteWal, true);
    assert.equal(healthRes.security.encryption, 'aes-256-gcm');
    assert.equal(healthRes.security.authEnabled, true);

    // /api/security/status tanpa token harus 401
    const unauthRes = await fetch(`${secBase}/api/security/status`);
    assert.equal(unauthRes.status, 401);

    // Dengan Bearer token valid harus 200
    const authRes = await fetch(`${secBase}/api/security/status`, {
      headers: { Authorization: 'Bearer aurora-secret-token-2026', Origin: 'http://localhost:5173' },
    });
    assert.equal(authRes.status, 200);
    assert.equal(authRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const secStatus = await authRes.json();
    assert.equal(secStatus.sqliteWal, true);
    assert.equal(secStatus.journalMode, 'wal');
    assert.ok(secStatus.recentEvents.some((e) => e.action === 'auth_denied'));

    // 6. Auth Sederhana VPS (scrypt hash, session HMAC cookie, brute-force throttle, static dist/, & logout)
    const hashed = hashPassword('rahasia-vps-2026');
    assert.ok(hashed.startsWith('scrypt:'));
    assert.equal(verifyPassword('rahasia-vps-2026', hashed), true);
    assert.equal(verifyPassword('salah', hashed), false);

    const tok = createSessionToken({ username: 'admin', ttlMs: 60_000, masterKey: k1 });
    const verTok = verifySessionToken(tok.token, k1);
    assert.equal(verTok.valid, true);
    assert.equal(verTok.username, 'admin');
    assert.equal(verifySessionToken(`${tok.token}x`, k1).valid, false);

    const throttle = createLoginThrottle({ maxAttempts: 5, windowMs: 60_000, lockMs: 30_000 });
    for (let i = 0; i < 4; i++) assert.equal(throttle.recordFailure('9.9.9.9', 1000).locked, false);
    assert.equal(throttle.recordFailure('9.9.9.9', 1000).locked, true);
    assert.equal(throttle.isLocked('9.9.9.9', 1500).locked, true);
    throttle.reset('9.9.9.9');
    assert.equal(throttle.isLocked('9.9.9.9', 1500).locked, false);

    const tmpDist = path.join(tmpSecDir, 'dist');
    fsSync.mkdirSync(tmpDist, { recursive: true });
    fsSync.writeFileSync(path.join(tmpDist, 'index.html'), '<!doctype html><html><body>KantorVPS</body></html>');

    const prevAuthUser = process.env.AUTH_USERNAME;
    const prevAuthPass = process.env.AUTH_PASSWORD;
    const prevApiTok = process.env.API_AUTH_TOKEN;
    let srvVps = null;
    try {
      process.env.AUTH_ENABLED = '';
      process.env.API_AUTH_TOKEN = '';
      process.env.AUTH_USERNAME = 'admin';
      process.env.AUTH_PASSWORD = hashed;
      const vpsHandler = createApiHandler({
        db: db2,
        distDir: tmpDist,
        aiStore: createAiSettingsStore(tmpSecDir, { settingsFile: legacyAiPath, db: db2 }),
        internalToken: 'internal-worker-secret-test',
      });
      srvVps = httpMod.createServer(vpsHandler);
      await new Promise((r) => srvVps.listen(0, '127.0.0.1', r));
      const vpsBase = `http://127.0.0.1:${srvVps.address().port}`;

      // Static root disajikan + anti path traversal
      const htmlRes = await fetch(`${vpsBase}/`);
      assert.equal(htmlRes.status, 200);
      assert.equal(htmlRes.headers.get('x-frame-options'), 'DENY');
      assert.ok((await htmlRes.text()).includes('KantorVPS'));
      const travRes = await fetch(`${vpsBase}/../legacy-state.json`);
      assert.equal(travRes.status, 404);

      // Session awal belum terautentikasi & endpoint terlindungi harus 401
      const sess0 = await (await fetch(`${vpsBase}/api/auth/session`)).json();
      assert.equal(sess0.authRequired, true);
      assert.equal(sess0.authenticated, false);
      assert.equal(sess0.usernameRequired, true);
      assert.equal((await fetch(`${vpsBase}/api/state`)).status, 401);

      // Internal worker token tetap diterima untuk CLI callback
      const intRes = await fetch(`${vpsBase}/api/state`, {
        headers: { Authorization: 'Bearer internal-worker-secret-test' },
      });
      assert.equal(intRes.status, 200);

      // Login gagal -> 401, lalu login valid -> Set-Cookie aurora_session HttpOnly
      const badLogin = await fetch(`${vpsBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'wrong' }),
      });
      assert.equal(badLogin.status, 401);

      const goodLogin = await fetch(`${vpsBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'rahasia-vps-2026' }),
      });
      assert.equal(goodLogin.status, 200);
      const setCookie = goodLogin.headers.get('set-cookie') || '';
      assert.ok(setCookie.includes('aurora_session='));
      assert.ok(setCookie.includes('HttpOnly'));
      const cookiePair = setCookie.split(';')[0];

      // Cookie sesi bisa mengakses endpoint terlindungi
      const stateWithCookie = await fetch(`${vpsBase}/api/state`, { headers: { Cookie: cookiePair } });
      assert.equal(stateWithCookie.status, 200);

      // Logout mengosongkan sesi
      const logoutRes = await fetch(`${vpsBase}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookiePair }, body: '{}' });
      assert.equal(logoutRes.status, 200);
      assert.ok((logoutRes.headers.get('set-cookie') || '').includes('Max-Age=0'));
    } finally {
      if (srvVps) await new Promise((r) => srvVps.close(r));
      if (prevAuthUser === undefined) delete process.env.AUTH_USERNAME;
      else process.env.AUTH_USERNAME = prevAuthUser;
      if (prevAuthPass === undefined) delete process.env.AUTH_PASSWORD;
      else process.env.AUTH_PASSWORD = prevAuthPass;
      if (prevApiTok === undefined) delete process.env.API_AUTH_TOKEN;
      else process.env.API_AUTH_TOKEN = prevApiTok;
    }
    n++;

    // 7. Poin 1 Baru: Multi-Account Pool, JSON Quota, Cooldown Recovery, & Auto-Swap 429 Failover
    const {
      parseAgyUsageOutput,
      recoverExpiredCooldowns,
      selectBestExecutionCandidate,
      getModelQuotaGroup,
    } = await import('../server/accounts.mjs');

    assert.equal(getModelQuotaGroup('gemini-4-neon-medium'), 'gemini');
    assert.equal(getModelQuotaGroup('claude-sonnet-5-5-medium'), 'claude');

    const jsonUsageSample = JSON.stringify({
      status: 'SUCCESS',
      command: {
        data: {
          groups: [
            {
              name: 'Gemini Models',
              buckets: [
                { window: 'weekly', name: 'Weekly Limit Remaining', remaining_fraction: 0.6894, reset_time: '2026-12-27T02:05:26Z' },
              ],
            },
            {
              name: 'Claude and GPT models',
              buckets: [
                { window: '5h', name: 'Five Hour Limit Remaining', remaining_fraction: 0.7511, reset_time: '2026-12-22T12:08:57Z' },
              ],
            },
          ],
        },
      },
    });
    const parsedJsonUsage = parseAgyUsageOutput(jsonUsageSample);
    assert.equal(parsedJsonUsage.length, 2);
    assert.equal(parsedJsonUsage[0].remainingPct, 68.9);
    assert.equal(parsedJsonUsage[1].remainingPct, 75.1);

    // Uji Pool Akun via HTTP API /api/ai/accounts* & rahasia AES-256-GCM terenkripsi di SQLite
    const prevPoolFk1 = process.env.FLOOR_KEY_1;
    const prevPoolFk2 = process.env.FLOOR_KEY_2;
    process.env.AUTH_ENABLED = 'false';
    process.env.API_AUTH_TOKEN = '';
    process.env.AUTH_PASSWORD = '';
    process.env.AUTH_USERNAME = '';
    process.env.FLOOR_KEY_1 = '';
    process.env.FLOOR_KEY_2 = '';
    const poolSrv = httpMod.createServer(
      createApiHandler({
        db: db2,
        aiStore: createAiSettingsStore(tmpSecDir, { settingsFile: legacyAiPath, db: db2 }),
      }),
    );
    await new Promise((r) => poolSrv.listen(0, '127.0.0.1', r));
    const poolBase = `http://127.0.0.1:${poolSrv.address().port}`;
    try {
      const addBackupRes = await (
        await fetch(`${poolBase}/api/ai/accounts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            label: 'Backup CLI Node',
            kind: 'custom_cli',
            customBin: 'C:\\tools\\backup-agy.exe',
            apiKey: 'AIzaTestSecretKey123456',
            preferredModel: 'claude-sonnet-5-5-medium',
            priority: 80,
          }),
        })
      ).json();
      assert.equal(addBackupRes.ok, true);
      const savedBackup = addBackupRes.ai.accounts.find((a) => a.label === 'Backup CLI Node');
      assert.ok(savedBackup);
      assert.equal(savedBackup.hasSecret, true);
      assert.ok(savedBackup.secretMask.includes('AIza'));
      assert.ok(!JSON.stringify(addBackupRes).includes('AIzaTestSecretKey123456'));
      assert.equal(db2.getSecret(`ai_account_secret_${savedBackup.id}`), 'AIzaTestSecretKey123456');

      const swapPolicyRes = await (
        await fetch(`${poolBase}/api/ai/accounts/auto-swap`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: true, minQuotaPct: 10, allowCrossGroupModelSwap: true }),
        })
      ).json();
      assert.equal(swapPolicyRes.ok, true);
      assert.equal(swapPolicyRes.autoSwap.minQuotaPct, 10);

      // Uji cooldown recovery & cross-group selection (Gemini < 10% -> Claude)
      const crossSel = selectBestExecutionCandidate({
        accounts: [{ id: 'utama', label: 'Utama', kind: 'antigravity_oauth', email: 'u@test.local', priority: 100, enabled: true, status: 'ready' }],
        activeAccountId: 'utama',
        cachedAccount: { signedIn: true, email: 'u@test.local' },
        cachedQuota: [
          { group: 'Gemini Models', window: '5h', remainingPct: 4, resetAt: null },
          { group: 'Claude and GPT models', window: '5h', remainingPct: 80, resetAt: null },
        ],
        requestedModel: 'gemini-4-neon-medium',
      });
      assert.equal(crossSel.ok, true);
      assert.equal(crossSel.target.group, 'claude');
      assert.ok(crossSel.target.model.includes('claude'));

      const pastCooldown = recoverExpiredCooldowns([
        { id: 'c1', label: 'C1', kind: 'custom_cli', customBin: 'x', status: 'cooldown', cooldownUntil: new Date(Date.now() - 5000).toISOString() },
      ]);
      assert.equal(pastCooldown.changed, true);
      assert.equal(pastCooldown.accounts[0].status, 'ready');

      const actRes = await (
        await fetch(`${poolBase}/api/ai/accounts/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: savedBackup.id }),
        })
      ).json();
      assert.equal(actRes.ok, true);
      assert.equal(actRes.ai.activeAccountId, savedBackup.id);

      const delPoolRes = await (await fetch(`${poolBase}/api/ai/accounts?id=${encodeURIComponent(savedBackup.id)}`, { method: 'DELETE' })).json();
      assert.equal(delPoolRes.ok, true);
    } finally {
      if (prevPoolFk1 === undefined) delete process.env.FLOOR_KEY_1; else process.env.FLOOR_KEY_1 = prevPoolFk1;
      if (prevPoolFk2 === undefined) delete process.env.FLOOR_KEY_2; else process.env.FLOOR_KEY_2 = prevPoolFk2;
      await new Promise((r) => poolSrv.close(r));
    }

    // Uji auto-swap 429 end-to-end di executor: percobaan 1 (gemini) gagal 429 -> otomatis retry percobaan 2 (claude) sukses!
    const swapAiStore = createAiSettingsStore(tmpSecDir, { settingsFile: path.join(tmpSecDir, 'swap-ai.json'), db: db2 });
    swapAiStore.updateSettings({ model: 'gemini-4-neon-medium' });
    swapAiStore.upsertAccount({ label: 'Akun Utama', kind: 'antigravity_oauth', email: 'utama@aurora.local' });

    const swapRepoDir = path.join(tmpSecDir, 'swap-repo');
    fsSync.mkdirSync(swapRepoDir, { recursive: true });
    let callNum = 0;
    const spawnedModels = [];
    const mockSpawnSwap = (_bin, args) => {
      callNum++;
      const modelIdx = args.indexOf('--model');
      spawnedModels.push(modelIdx >= 0 ? args[modelIdx + 1] : '');
      const child = new EventEmitter();
      child.pid = 77000 + callNum;
      child.killed = false;
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => {
        child.killed = true;
      };
      setTimeout(() => {
        if (callNum === 1) {
          child.stdout.emit(
            'data',
            `${JSON.stringify({ event: 'result', result: { status: 'ERROR', error: 'HTTP 429 RESOURCE_EXHAUSTED quota limit' } })}\n`,
          );
          child.emit('close', 1);
        } else {
          child.stdout.emit(
            'data',
            `${JSON.stringify({ event: 'result', result: { status: 'OK', num_turns: 1, duration_seconds: 1, usage: { total_tokens: 120 } } })}\n`,
          );
          child.emit('close', 0);
        }
      }, 25);
      return child;
    };

    const swapExec = createTicketExecutor(root, swapAiStore, {
      logsDir: path.join(tmpSecDir, 'swap-logs'),
      spawnFn: mockSpawnSwap,
      findAppFn: () => ({ key: 'inventori', nama: 'Aplikasi Inventori', floor: 1, knowledgeFile: 'knowledge/inventori.md', mcpDb: 'mcp', repoPath: swapRepoDir }),
      prepareBranchFn: async () => ({ prepared: true, branch: 'feat/amr-888-inventori' }),
      discoverCandidatesFn: () => [],
      killFn: () => {},
    });
    const origSelect = swapAiStore.selectExecutionCandidate;
    swapAiStore.selectExecutionCandidate = (arg) => origSelect({ ...arg, cachedAccountOverride: { signedIn: true, email: 'utama@aurora.local' } });

    const swapTicket = { id: 'AMR-888', pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', kind: 'request', title: 'Uji auto-swap 429', stage: 'dev_work' };
    const startSwap = await swapExec.startExecution(swapTicket, 'http://127.0.0.1:3001', { get: () => ({ tickets: [swapTicket] }) });
    assert.equal(startSwap.ok, true);
    await new Promise((r) => setTimeout(r, 200));
    const endSwapStatus = swapExec.getStatus();
    assert.equal(endSwapStatus.status, 'done');
    assert.equal(callNum, 2);
    assert.equal(spawnedModels[0], 'gemini-4-neon-medium');
    assert.ok(spawnedModels[1].includes('claude'));
    assert.ok(endSwapStatus.feed.some((f) => f.title.includes('Auto-Swap')));

    // Uji scheduler audit 09:00 WIB: zona Asia/Jakarta & catch-up saat lewat 09:00 tanpa duplikasi
    const { createAuditSchedulerRunner } = await import('../server/index.mjs');
    const wibExact = W.getClockPartsInZone(new Date('2026-12-23T02:00:00Z'), 'Asia/Jakarta');
    assert.equal(wibExact.dayKey, '2026-12-23');
    assert.equal(wibExact.hm, '09:00');
    assert.equal(wibExact.indoDate, '23 Des 2026');
    assert.equal(wibExact.indoDateLong, 'Rabu, 23 Desember 2026');
    assert.equal(wibExact.isoDay, 3);
    assert.equal(W.formatIndoDateInput('2026-12-24'), '24 Des 2026');
    assert.equal(W.formatJakartaTime('2026-12-24T05:30:00Z'), '12:30');
    assert.equal(W.formatJakartaDateTime('2026-12-24T05:30:00Z'), '24 Des 2026 · 12:30 WIB');
    assert.equal(W.formatJakartaCommentDateTime('2026-12-24T06:34:00Z'), '24 Desember 2026, 13:34 WIB');
    const auditedApps = [];
    const runSched = createAuditSchedulerRunner(
      { get: () => ({ anomalies: [] }) },
      { isUiActive: () => false },
      {
        db: db2,
        aiStore: { getAccountStatus: async () => ({ signedIn: true }), get: () => ({ loginSession: null }) },
        targetTime: '09:00',
        timeZone: 'Asia/Jakarta',
        sendEmailFn: async () => ({ ok: true, skipped: 'unit_test', deliveries: [] }),
        auditFn: async (_store, appKey = 'inventori') => {
          auditedApps.push(appKey);
          return { mode: 'mcp_live' };
        },
      },
    );
    const beforeWib = await runSched(new Date('2026-12-23T01:45:00Z')); // 08:45 WIB (09:45 CST)
    assert.equal(beforeWib.ran, false);
    assert.equal(beforeWib.reason, 'before_target');
    const catchUpWib = await runSched(new Date('2026-12-23T02:15:00Z')); // 09:15 WIB (catch-up setelah 09:00)
    assert.equal(catchUpWib.ran, true);
    assert.ok(auditedApps.includes('inventori'));
    const callsAfterCatchUp = auditedApps.length;
    const expectedCalls = process.env.MCP_AKUNTANSI_URL && process.env.MCP_AKUNTANSI_TOKEN ? 2 : 1;
    assert.equal(callsAfterCatchUp, expectedCalls);
    const repeatWib = await runSched(new Date('2026-12-23T02:20:00Z'));
    assert.equal(repeatWib.ran, false);
    assert.equal(repeatWib.reason, 'already_ran_today');
    assert.equal(auditedApps.length, callsAfterCatchUp);

    // Uji sinkronisasi Amora via HTTP MCP Server (JSON tool & tabular db-mcp vw_tasks + read-only guard)
    const { assertReadOnlyAmoraSql, buildAmoraVwTasksSql, getAmoraStatus, syncAmoraTasks } = await import('../server/amora.mjs');
    assert.throws(() => assertReadOnlyAmoraSql('INSERT INTO vw_tasks VALUES (1)'), /SELECT \(read-only\)|INSERT\/UPDATE\/DELETE/i);
    assert.throws(() => assertReadOnlyAmoraSql('REPLACE INTO vw_tasks VALUES (1)'), /SELECT \(read-only\)|INSERT\/UPDATE\/DELETE/i);
    assert.throws(() => assertReadOnlyAmoraSql('UPDATE vw_tasks SET is_done = 1'), /SELECT \(read-only\)|INSERT\/UPDATE\/DELETE/i);
    assert.throws(() => assertReadOnlyAmoraSql('DELETE FROM vw_tasks WHERE id = 1'), /SELECT \(read-only\)|INSERT\/UPDATE\/DELETE/i);
    assert.throws(() => assertReadOnlyAmoraSql('SELECT 1; DELETE FROM vw_tasks'), /multi-statement/i);
    const defaultVwSql = buildAmoraVwTasksSql();
    assert.ok(/^SELECT\b/i.test(defaultVwSql));
    assert.ok(defaultVwSql.includes('FROM vw_tasks'));
    assert.ok(defaultVwSql.includes('is_done = 0'));
    assert.ok(defaultVwSql.includes('(client_id = 51 AND product_id = 44)'));
    assert.ok(defaultVwSql.includes('(client_id = 51 AND product_id = 21)'));

    const mcpCalls = [];
    const srvAmoraMcp = httpMod.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const rpc = JSON.parse(body || '{}');
        if (rpc.method === 'initialize') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'mcp-session-id': 'amora-sess-1' });
          return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2024-11-05' } }));
        }
        if (rpc.method === 'notifications/initialized') {
          res.writeHead(202);
          return res.end();
        }
        if (rpc.method === 'tools/call') {
          mcpCalls.push({ name: rpc.params?.name, args: rpc.params?.arguments });
          const text =
            rpc.params?.name === 'list_tasks'
              ? JSON.stringify({
                  tasks: [
                    { id: 'AM-1', title: 'Perbaiki export neraca SAKEP', jenis: 'bug', aplikasi: 'akuntansi', pelapor: 'Budi' },
                  ],
                })
              : 'Results:\n\nid\ttitle\tdescription\ttype\tis_done\tclient_id\tclient_name\tproduct_id\tproduct_name\treporter\n--------------------------------------------------------------------------------\n4401\tFix stok minus\t<p>Cek kartu stok barang</p>\tbugs\t0\t51\tTirta Sukapura (TSK)\t44\tInventori\tAgus\n3706\tCatatan Akuntansi\t<ol><li><p>Perbaiki enter</p></li></ol>\tnormal\t0\t51\tTirta Sukapura (TSK)\t21\tAkuntansi\tRamdani\nTotal rows: 2\n';
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text }] } }));
        }
        res.writeHead(404);
        res.end();
      });
    });
    await new Promise((r) => srvAmoraMcp.listen(0, '127.0.0.1', r));
    const amoraPort = srvAmoraMcp.address().port;
    try {
      const mcpEnv1 = {
        AMORA_MCP_URL: `http://127.0.0.1:${amoraPort}/mcp`,
        AMORA_MCP_TOKEN: 'amora-tok-123',
        AMORA_MCP_TOOL: 'list_tasks',
      };
      assert.equal(getAmoraStatus(mcpEnv1).mode, 'mcp');
      assert.equal(getAmoraStatus(mcpEnv1).configured, true);
      const sync1 = await syncAmoraTasks(mcpEnv1);
      assert.equal(sync1.ok, true);
      assert.equal(sync1.mode, 'mcp');
      assert.equal(sync1.tasks.length, 1);
      assert.equal(sync1.tasks[0].appKey, 'akuntansi');
      assert.equal(sync1.tasks[0].externalId, 'AM-1');
      assert.equal(mcpCalls[0].name, 'list_tasks');

      // Mode URL + TOKEN + DATABASE saja -> otomatis query_<db> read-only ke vw_tasks
      const mcpEnv2 = {
        AMORA_MCP_URL: `http://127.0.0.1:${amoraPort}/mcp`,
        AMORA_MCP_TOKEN: 'amora-tok-123',
        AMORA_MCP_DATABASE: 'db_aurora_apps_amora',
      };
      assert.equal(getAmoraStatus(mcpEnv2).tool, 'query_db_aurora_apps_amora');
      assert.equal(getAmoraStatus(mcpEnv2).view, 'vw_tasks');
      const sync2 = await syncAmoraTasks(mcpEnv2);
      assert.equal(sync2.ok, true);
      assert.equal(sync2.querySource, 'vw_tasks');
      assert.equal(sync2.tasks.length, 2);
      assert.equal(mcpCalls[1].name, 'query_db_aurora_apps_amora');
      assert.ok(/^SELECT\b/i.test(mcpCalls[1].args.query));
      assert.equal(sync2.tasks[0].appKey, 'inventori');
      assert.equal(sync2.tasks[0].kind, 'bug');
      assert.equal(sync2.tasks[0].pdam, 'PDAM Tirta Sukapura');
      assert.equal(sync2.tasks[0].title, 'Fix stok minus — Cek kartu stok barang');
      assert.equal(sync2.tasks[1].appKey, 'akuntansi');
      assert.equal(sync2.tasks[1].kind, 'request');
      assert.equal(sync2.tasks[1].pdam, 'PDAM Tirta Sukapura');
      assert.equal(sync2.tasks[1].title, 'Catatan Akuntansi — Perbaiki enter');
    } finally {
      await new Promise((r) => srvAmoraMcp.close(r));
    }
    n++;

    // Uji audit HTTP MCP Akuntansi dengan MCP_AKUNTANSI_ANOMALI_SP=cek_anomali (read-only SELECT, bukan CALL)
    const { buildAkuntansiCekAnomaliSql, runRealMcpAudit } = await import('../server/mcp.mjs');
    const akSql = buildAkuntansiCekAnomaliSql(2026);
    assert.ok(/^SELECT\b/i.test(akSql));
    assert.ok(!/\bCALL\b/i.test(akSql));
    const akQueries = [];
    const srvAkMcp = httpMod.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const rpc = JSON.parse(body || '{}');
        if (rpc.method === 'initialize') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'mcp-session-id': 'ak-sess-1' });
          return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2024-11-05' } }));
        }
        if (rpc.method === 'notifications/initialized') {
          res.writeHead(202);
          return res.end();
        }
        if (rpc.method === 'tools/call') {
          const q = rpc.params?.arguments?.query || '';
          akQueries.push({ tool: rpc.params?.name, query: q });
          const text = q.includes('cek_anomali_rekap')
            ? 'Results:\n\nkategori\tnama\tjml\n--------\nPERSEDIAAN\tBPB Jurnal masuk tetapi barang tidak ada\t7\nJURNAL\tAda nilai debit & kredit jurnal tidak sama\t0\nTotal rows: 2\n'
            : 'Results:\n\nref\ttanggal\n--------\nBPB-2026-001\t2026-12-01\nBPB-2026-002\t2026-12-02\nTotal rows: 2\n';
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text }] } }));
        }
        res.writeHead(404);
        res.end();
      });
    });
    await new Promise((r) => srvAkMcp.listen(0, '127.0.0.1', r));
    const akPort = srvAkMcp.address().port;
    try {
      const akRes = await runRealMcpAudit(
        {
          MCP_AKUNTANSI_URL: `http://127.0.0.1:${akPort}/mcp`,
          MCP_AKUNTANSI_TOKEN: 'ak-tok-123',
          MCP_AKUNTANSI_DATABASE: 'db_accis_sukapura_tasik',
          MCP_AKUNTANSI_ANOMALI_SP: 'cek_anomali',
        },
        'akuntansi',
      );
      assert.equal(akRes.ok, true);
      assert.equal(akRes.appKey, 'akuntansi');
      assert.equal(akRes.totalCount, 7);
      assert.equal(akRes.details.length, 1);
      assert.equal(akRes.details[0].judul, 'BPB Jurnal masuk tetapi barang tidak ada');
      assert.equal(akRes.details[0].jumlah, 7);
      assert.equal(akRes.details[0].tingkat, 'tinggi');
      assert.ok(akRes.details[0].rincian.includes('Contoh nomor/kode: BPB-2026-001, BPB-2026-002.'));
      assert.ok(akRes.liveSources.includes('cek_anomali@db_accis_sukapura_tasik'));
      assert.ok(akRes.liveSources.includes('cek_anomali_detail'));
      assert.equal(akQueries.length, 2);
      assert.equal(akQueries[0].tool, 'query_db_accis_sukapura_tasik');
      assert.ok(/^SELECT\b/i.test(akQueries[0].query));
      assert.ok(!/\bCALL\b/i.test(akQueries[0].query));
    } finally {
      await new Promise((r) => srvAkMcp.close(r));
    }
    n++;

    // Uji Amora Auto-Sync scheduler (masuk otomatis Lt.1+Lt.2 + ikut hapus jika dihapus di Amora) & test koneksi
    const { createAmoraSyncRunner } = await import('../server/index.mjs');
    const { testMcpConnections } = await import('../server/mcp.mjs');
    const { testAmoraConnection } = await import('../server/amora.mjs');
    const fakeTickets = [
      { id: 'AMR-MANUAL', source: 'whatsapp_amora', pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', kind: 'request', title: 'Task Manual Lokal' },
    ];
    let amoraSeq = 1;
    const autoStore = {
      get: () => ({ tickets: fakeTickets }),
      addTicket: (tk) => {
        fakeTickets.push({ id: `AMR-${amoraSeq++}`, ...tk });
        return autoStore.get();
      },
      removeTickets: (ids) => {
        const rm = new Set(ids);
        for (let i = fakeTickets.length - 1; i >= 0; i--) {
          if (rm.has(fakeTickets[i].id)) fakeTickets.splice(i, 1);
        }
        return autoStore.get();
      },
    };
    let amoraDeleted = false;
    const srvConn = httpMod.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const rpc = JSON.parse(body || '{}');
        if (rpc.method === 'initialize') {
          res.writeHead(200, { 'Content-Type': 'application/json', 'mcp-session-id': 'conn-sess-1' });
          return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2024-11-05' } }));
        }
        if (rpc.method === 'notifications/initialized') {
          res.writeHead(202);
          return res.end();
        }
        if (rpc.method === 'tools/call') {
          const q = rpc.params?.arguments?.query || '';
          const text = q.includes('COUNT(*) AS aktif')
            ? 'Results:\n\naktif\n--------\n3\nTotal rows: 1\n'
            : q.includes('WHERE id IN')
              ? amoraDeleted
                ? 'Results:\n\nid\tis_done\n--------\n3706\t0\nTotal rows: 1\n'
                : 'Results:\n\nid\tis_done\n--------\n4401\t0\n3706\t0\nTotal rows: 2\n'
              : q.includes('FROM vw_tasks')
                ? amoraDeleted
                  ? 'Results:\n\nid\ttitle\tdescription\ttype\tis_done\tclient_id\tclient_name\tproduct_id\tproduct_name\treporter\n--------------------------------------------------------------------------------\n3706\tPerbaiki trans jurnal\t<p>Urutan enter</p>\tnormal\t0\t51\tTirta Sukapura (TSK)\t21\tAkuntansi\tRamdani\nTotal rows: 1\n'
                  : 'Results:\n\nid\ttitle\tdescription\ttype\tis_done\tclient_id\tclient_name\tproduct_id\tproduct_name\treporter\n--------------------------------------------------------------------------------\n4401\tCek stok FIFO\t<p>Perbaiki selisih FIFO</p>\tbugs\t0\t51\tTirta Sukapura (TSK)\t44\tInventori\tAgus\n3706\tPerbaiki trans jurnal\t<p>Urutan enter</p>\tnormal\t0\t51\tTirta Sukapura (TSK)\t21\tAkuntansi\tRamdani\nTotal rows: 2\n'
                : 'Results:\n\nok\n--------\n1\nTotal rows: 1\n';
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text }] } }));
        }
        res.writeHead(404);
        res.end();
      });
    });
    await new Promise((r) => srvConn.listen(0, '127.0.0.1', r));
    const connPort = srvConn.address().port;
    try {
      const connEnv = {
        MCP_HTTP_URL: `http://127.0.0.1:${connPort}/mcp`,
        MCP_HTTP_TOKEN: 'inv-tok',
        MCP_HTTP_DATABASE: 'db_inventori_sukapura',
        MCP_AKUNTANSI_URL: `http://127.0.0.1:${connPort}/mcp`,
        MCP_AKUNTANSI_TOKEN: 'ak-tok',
        MCP_AKUNTANSI_DATABASE: 'db_accis_sukapura_tasik',
        AMORA_MCP_URL: `http://127.0.0.1:${connPort}/mcp`,
        AMORA_MCP_TOKEN: 'am-tok',
        AMORA_MCP_DATABASE: 'db_aurora_apps_amora',
      };
      const { createAmoraTaskNotifier } = await import('../server/notifications.mjs');
      const testNotifier = createAmoraTaskNotifier();
      const autoRunner = createAmoraSyncRunner(autoStore, { env: connEnv, amoraNotifier: testNotifier });
      const firstRun = await autoRunner();
      assert.equal(firstRun.ran, true);
      assert.equal(firstRun.imported, 2);
      assert.equal(firstRun.removed, 0);
      assert.equal(fakeTickets.length, 3);
      assert.equal(fakeTickets[1].appKey, 'inventori');
      assert.equal(fakeTickets[2].appKey, 'akuntansi');
      assert.equal(testNotifier.listRecent().length, 2);
      assert.ok(testNotifier.listRecent().some((a) => a.externalId === '4401' && a.floor === 1));
      assert.ok(testNotifier.listRecent().some((a) => a.externalId === '3706' && a.floor === 2));
      const secondRun = await autoRunner();
      assert.equal(secondRun.ran, true);
      assert.equal(secondRun.imported, 0);
      assert.equal(secondRun.removed, 0);
      assert.equal(fakeTickets.length, 3);
      assert.equal(testNotifier.listRecent().length, 2);

      // Uji HTTP webhook + /api/state amoraAlerts + /api/reset membersihkan amoraAlerts
      const alertStateFile = path.join(os.tmpdir(), `aurora-alert-state-${Date.now()}.json`);
      const alertSrv = httpMod.createServer(
        createApiHandler({ stateFile: alertStateFile, internalToken: 'tok-alert-int' }),
      );
      await new Promise((r) => alertSrv.listen(0, '127.0.0.1', r));
      const aBase = `http://127.0.0.1:${alertSrv.address().port}`;
      try {
        const hdrs = { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alert-int' };
        const wh = await (
          await fetch(`${aBase}/api/amora/webhook`, {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({
              externalId: '8801',
              pdam: 'PDAM Tirta Sukapura',
              appKey: 'akuntansi',
              kind: 'bug',
              title: 'Task baru notifikasi Amora Lt.2',
            }),
          })
        ).json();
        assert.equal(wh.ok, true);
        const stAfterWh = await (await fetch(`${aBase}/api/state`, { headers: { Authorization: 'Bearer tok-alert-int' } })).json();
        assert.equal(Array.isArray(stAfterWh.amoraAlerts), true);
        assert.equal(stAfterWh.amoraAlerts.length, 1);
        assert.equal(stAfterWh.amoraAlerts[0].floor, 2);
        assert.equal(stAfterWh.amoraAlerts[0].externalId, '8801');
        assert.ok(stAfterWh.amoraAlerts[0].ticketId);
        const clrAlerts = await (await fetch(`${aBase}/api/amora/alerts/clear`, { method: 'POST', headers: hdrs, body: '{}' })).json();
        assert.equal(clrAlerts.ok, true);
        assert.equal(clrAlerts.amoraAlerts.length, 0);
        const stAfterClrAlerts = await (await fetch(`${aBase}/api/state`, { headers: { Authorization: 'Bearer tok-alert-int' } })).json();
        assert.equal(stAfterClrAlerts.amoraAlerts.length, 0);

        // Webhook kedua lalu uji /api/reset juga membersihkan amoraAlerts
        await fetch(`${aBase}/api/amora/webhook`, {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({
            externalId: '8802',
            pdam: 'PDAM Tirta Sukapura',
            appKey: 'inventori',
            kind: 'request',
            title: 'Task baru kedua',
          }),
        });
        const rstRes = await fetch(`${aBase}/api/reset`, { method: 'POST', headers: hdrs, body: '{}' });
        assert.equal(rstRes.status, 200);
        const stAfterReset = await (await fetch(`${aBase}/api/state`, { headers: { Authorization: 'Bearer tok-alert-int' } })).json();
        assert.equal(stAfterReset.amoraAlerts.length, 0);
      } finally {
        await new Promise((r) => alertSrv.close(r));
        if (fsSync.existsSync(alertStateFile)) fsSync.rmSync(alertStateFile, { force: true });
      }

      // Task #4401 dihapus di Amora -> Mission Board otomatis menghapus AMR-1, membiarkan AMR-MANUAL & #3706
      amoraDeleted = true;
      const thirdRun = await autoRunner();
      assert.equal(thirdRun.ran, true);
      assert.equal(thirdRun.removed, 1);
      assert.equal(fakeTickets.length, 2);
      assert.ok(fakeTickets.some((t) => t.id === 'AMR-MANUAL'));
      assert.ok(fakeTickets.some((t) => t.externalId === '3706'));
      assert.ok(!fakeTickets.some((t) => t.externalId === '4401'));

      // Uji normalisasi payload form + Buat Task ala Amora (metadata lengkap)
      const { normalizeWebhookPayload } = await import('../server/amora.mjs');
      const manualFormNorm = normalizeWebhookPayload({
        source: 'amora',
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'akuntansi',
        kind: 'bug',
        title: 'Perbaiki urutan enter trans jurnal',
        description: 'Sesuaikan perpindahan fokus saat Enter di baris DHHD.',
        startDate: '2026-12-23',
        deadline: '2026-12-24',
        epic: 'Modul Jurnal & Akuntansi',
        categories: ['FE', 'BE'],
        assignees: ['Developer'],
        watchers: ['PM', 'Tester'],
        checklist: [{ text: 'Cek tab order di DHHD', done: false }],
        attachments: ['screenshot-jurnal.png'],
      });
      assert.equal(manualFormNorm.appKey, 'akuntansi');
      assert.equal(manualFormNorm.kind, 'bug');
      assert.deepEqual(manualFormNorm.categories, ['FE', 'BE']);
      assert.equal(manualFormNorm.deadline, '2026-12-24');
      assert.equal(manualFormNorm.checklist.length, 1);
      assert.equal(manualFormNorm.attachments[0].name, 'screenshot-jurnal.png');

      // Uji deleteManualTicket: manual bisa dihapus, task hasil sync Amora (punya externalId) ditolak
      let delState = W.createInitialSimState();
      delState = W.createTicket(delState, {
        source: 'amora',
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'inventori',
        kind: 'request',
        title: 'Task Manual Lokal',
      });
      delState = W.createTicket(delState, {
        externalId: '3706',
        source: 'amora',
        pdam: 'PDAM Tirta Sukapura',
        appKey: 'akuntansi',
        kind: 'bug',
        title: 'Task Sinkron Amora',
      });
      const manualId = delState.tickets.find((x) => !x.externalId).id;
      const amoraId = delState.tickets.find((x) => x.externalId === '3706').id;
      const denyAmora = W.deleteManualTicket(delState, amoraId);
      assert.equal(denyAmora.deleted, false);
      assert.ok(denyAmora.reason.includes('Amora'));
      const allowManual = W.deleteManualTicket(delState, manualId);
      assert.equal(allowManual.deleted, true);
      assert.equal(allowManual.state.tickets.length, 1);
      assert.equal(allowManual.state.tickets[0].id, amoraId);
      const boardSnap = W.simulationBoard(delState, 'all');
      assert.equal(boardSnap.tickets.find((t) => t.id === manualId).isManual, true);
      assert.equal(boardSnap.tickets.find((t) => t.id === amoraId).isManual, false);

      // Uji parsing & sync checklist Amora (to_do_list JSON is_done=0 vs is_done=1) + prompt fokus checklist
      const { parseAmoraTodoList } = await import('../server/amora.mjs');
      const parsedTodo = parseAmoraTodoList(
        JSON.stringify([
          { id: 8782, title: 'hilangkan kata pdam', is_done: 1, position: 1 },
          { id: 8987, title: 'validasi tgl dhhd', is_done: 0, position: -1 },
        ]),
      );
      assert.equal(parsedTodo.length, 2);
      assert.equal(parsedTodo[0].id, '8987');
      assert.equal(parsedTodo[0].done, false);
      assert.equal(parsedTodo[1].id, '8782');
      assert.equal(parsedTodo[1].done, true);
      const { state: withTodo, changed: todoChanged } = W.syncTicketChecklist(delState, amoraId, parsedTodo);
      assert.equal(todoChanged, true);
      assert.equal(withTodo.tickets[0].checklist.length, 2);
      const { changed: todoSame } = W.syncTicketChecklist(withTodo, amoraId, parsedTodo);
      assert.equal(todoSame, false);

      // Uji ekstrak lampiran Amora (comments + deskripsi HTML) & pembacaan PDF/Word/Excel (+ Buat Task & URL)
      const { parseAmoraAttachments } = await import('../server/amora.mjs');
      const { saveUploadedAttachments, extractAttachmentText, prepareTaskAttachmentsContext } = await import('../server/attachments.mjs');
      const parsedAtts = parseAmoraAttachments(
        JSON.stringify([
          { id: 19, attachments: [{ id: 1094, file_name: 'CONTOH.xlsx', file_url: 'https://task-api.erpsystempdam.com/storage/tasks/1/CONTOH.xlsx' }] },
        ]),
        '<img src="http://task-api.erpsystempdam.com/storage/editor/1/preview.png" />',
      );
      assert.equal(parsedAtts.length, 2);
      assert.equal(parsedAtts[0].name, 'CONTOH.xlsx');
      assert.equal(parsedAtts[1].url, 'https://task-api.erpsystempdam.com/storage/editor/1/preview.png');

      const XLSXMod = await import('xlsx');
      const wb = XLSXMod.utils.book_new();
      const ws = XLSXMod.utils.aoa_to_sheet([['Kode', 'Nama Akun', 'Saldo'], ['11.01', 'Kas', 150000]]);
      XLSXMod.utils.book_append_sheet(wb, ws, 'Neraca');
      const xlsxBuf = XLSXMod.write(wb, { type: 'buffer', bookType: 'xlsx' });
      const xlsxExtracted = await extractAttachmentText(xlsxBuf, 'contoh_neraca.xlsx');
      assert.equal(xlsxExtracted.kind, 'excel');
      assert.ok(xlsxExtracted.text.includes('Sheet: Neraca'));
      assert.ok(xlsxExtracted.text.includes('11.01,Kas,150000'));

      const attTmpDir = path.join(tmpSecDir, 'att-test');
      const uploadedAtts = saveUploadedAttachments(attTmpDir, [
        { name: 'format_laporan.csv', dataBase64: Buffer.from('No,Uraian\n1,Gaji Direksi\n').toString('base64'), size: 25 },
      ]);
      assert.equal(uploadedAtts.length, 1);
      const attCtx = await prepareTaskAttachmentsContext(
        [...uploadedAtts, { id: '99', name: 'contoh_neraca.xlsx', url: 'https://example.test/contoh_neraca.xlsx' }],
        attTmpDir,
        'AMR-999',
        {
          fetchFn: async () => ({
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
            arrayBuffer: async () => xlsxBuf,
          }),
        },
      );
      assert.equal(attCtx.items.length, 2);
      assert.equal(attCtx.items[0].status, 'ok');
      assert.equal(attCtx.items[1].status, 'ok');
      const joinedPromptAtt = attCtx.promptLines.join('\n');
      assert.ok(joinedPromptAtt.includes('Gaji Direksi'));
      assert.ok(joinedPromptAtt.includes('11.01,Kas,150000'));
      assert.equal(classifyExecutionProfile({ title: 'Ubah label', attachments: uploadedAtts }, 'auto'), 'full');

      const mcpCheck = await testMcpConnections(connEnv);
      assert.equal(mcpCheck.inventori.ok, true);
      assert.equal(mcpCheck.akuntansi.ok, true);
      const amoraCheck = await testAmoraConnection(connEnv);
      assert.equal(amoraCheck.ok, true);
      assert.equal(amoraCheck.activeTasks, 3);
    } finally {
      await new Promise((r) => srvConn.close(r));
    }
    n++;

    // Uji Key per Lantai (Opsi A): lock/unlock Lt.1 & Lt.2, proteksi + Buat Task / Cek Anomali / Reset, sensor log
    const prevFloorAuthEnabled = process.env.AUTH_ENABLED;
    const prevFk1 = process.env.FLOOR_KEY_1;
    const prevFk2 = process.env.FLOOR_KEY_2;
    process.env.AUTH_ENABLED = 'false';
    process.env.FLOOR_KEY_1 = 'kunci-lt1-rahasia';
    process.env.FLOOR_KEY_2 = hashPassword('kunci-lt2-scrypt');
    assert.ok(!redactSecrets('Key kunci-lt1-rahasia bocor', process.env).includes('kunci-lt1-rahasia'));
    const floorDb = db2;
    const floorSrv = httpMod.createServer(createApiHandler({ db: floorDb, internalToken: 'tok-int-floor' }));
    await new Promise((r) => floorSrv.listen(0, '127.0.0.1', r));
    const floorPort = floorSrv.address().port;
    const fBase = `http://127.0.0.1:${floorPort}`;
    try {
      const fPost = (p, body, extraHeaders = {}) =>
        fetch(`${fBase}${p}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...extraHeaders },
          body: JSON.stringify(body ?? {}),
        });
      // Belum unlock: GET /api/state tetap boleh, mutasi Lt.1/Lt.2/Reset ditolak 403
      const stRes = await fetch(`${fBase}/api/state`);
      assert.equal(stRes.status, 200);
      const stJson = await stRes.json();
      assert.equal(stJson.floorAccess.floors['1'].required, true);
      assert.equal(stJson.floorAccess.floors['1'].unlocked, false);
      assert.equal(stJson.floorAccess.floors['2'].unlocked, false);

      const denyLt1 = await fPost('/api/tickets', { appKey: 'inventori', pdam: 'PDAM Tirta Sukapura', kind: 'bug', title: 'Test' });
      assert.equal(denyLt1.status, 403);
      const denyLt2Audit = await fPost('/api/anomalies/audit', { appKey: 'akuntansi' });
      assert.equal(denyLt2Audit.status, 403);
      const denyReset = await fPost('/api/reset', {});
      assert.equal(denyReset.status, 403);

      // Unlock Lt.2 dengan key salah -> 401; key benar -> 200 + Set-Cookie
      const badUnlock = await fPost('/api/floors/unlock', { floor: 2, key: 'salah' });
      assert.equal(badUnlock.status, 401);
      const okUnlock2 = await fPost('/api/floors/unlock', { floor: 2, key: 'kunci-lt2-scrypt', operator: 'Sari' });
      assert.equal(okUnlock2.status, 200);
      const rawFloorCookie = okUnlock2.headers.get('set-cookie') || '';
      const cookiePair = rawFloorCookie.split(';')[0];
      assert.ok(cookiePair.startsWith('aurora_floor_keys='));

      // Cookie Lt.2 bisa buat task & upload lampiran Lt.2, tetap ditolak di Lt.1; demikian sebaliknya
      const upLt1Denied = await fPost(
        '/api/attachments/upload',
        { appKey: 'inventori', floor: 1, files: [{ name: 'coba.txt', dataBase64: Buffer.from('halo').toString('base64') }] },
        { Cookie: cookiePair },
      );
      assert.equal(upLt1Denied.status, 403);

      const okUnlock1 = await fPost('/api/floors/unlock', { floor: 1, key: 'kunci-lt1-rahasia', operator: 'Budi' });
      assert.equal(okUnlock1.status, 200);
      const cookieLt1Only = (okUnlock1.headers.get('set-cookie') || '').split(';')[0];
      const upLt1Allowed = await fPost(
        '/api/attachments/upload',
        { appKey: 'inventori', floor: 1, files: [{ name: 'contoh_lt1.txt', dataBase64: Buffer.from('isi-lt1').toString('base64') }] },
        { Cookie: cookieLt1Only },
      );
      assert.equal(upLt1Allowed.status, 201);
      const upJson = await upLt1Allowed.json();
      const createWithAtt = await fPost(
        '/api/tickets',
        { appKey: 'inventori', pdam: 'PDAM Tirta Sukapura', kind: 'request', title: 'Laporan Stok', attachments: upJson.attachments },
        { Cookie: cookieLt1Only },
      );
      assert.equal(createWithAtt.status, 201);
      const createdTicketId = (await createWithAtt.json()).state.tickets[0].id;
      const dlRes = await fetch(`${fBase}/api/attachments/download?ticketId=${encodeURIComponent(createdTicketId)}&index=0`);
      assert.equal(dlRes.status, 200);
      assert.equal(await dlRes.text(), 'isi-lt1');
      if (upJson.attachments[0]?.localPath && fsSync.existsSync(upJson.attachments[0].localPath)) {
        fsSync.unlinkSync(upJson.attachments[0].localPath);
      }

      const allowLt2 = await fPost(
        '/api/tickets',
        { appKey: 'akuntansi', pdam: 'PDAM Tirta Sukapura', kind: 'request', title: 'Task Lt 2 Valid' },
        { Cookie: cookiePair },
      );
      assert.equal(allowLt2.status, 201);
      const stillDenyLt1 = await fPost(
        '/api/tickets',
        { appKey: 'inventori', pdam: 'PDAM Tirta Sukapura', kind: 'request', title: 'Task Lt 1 Ditolak' },
        { Cookie: cookiePair },
      );
      assert.equal(stillDenyLt1.status, 403);

      // Internal token AI callback (/api/advance) tetap diizinkan
      const advBypass = await fPost('/api/advance', {}, { Authorization: 'Bearer tok-int-floor' });
      assert.notEqual(advBypass.status, 403);

      // Lock kembali Lt.2
      const relock2 = await fPost('/api/floors/lock', { floor: 2 }, { Cookie: cookiePair });
      assert.equal(relock2.status, 200);
      const relockJson = await relock2.json();
      assert.equal(relockJson.floorAccess.floors['2'].unlocked, false);

      // Uji Simpan JWT Amora per lantai: hanya perlu Key lantai terkait (Lt.1 terbuka -> 200, Lt.2 terkunci -> 403)
      const saveJwtLt1 = await fPost(
        '/api/amora/token',
        { floor: 1, token: '' },
        { Cookie: cookieLt1Only },
      );
      assert.equal(saveJwtLt1.status, 200);
      const saveJwtLt2Denied = await fPost(
        '/api/amora/token',
        { floor: 2, token: '' },
        { Cookie: cookieLt1Only },
      );
      assert.equal(saveJwtLt2Denied.status, 403);

      // Uji Simpan Kredensial Git per lantai (AES-256-GCM DB + pembatasan Key per lantai + masking di /api/state)
      const saveGitLt1 = await fPost(
        '/api/git/credentials',
        { floor: 1, username: 'dev-inv', token: 'tok_inv_secret_1234' },
        { Cookie: cookieLt1Only },
      );
      assert.equal(saveGitLt1.status, 200);
      const saveGitLt1Json = await saveGitLt1.json();
      assert.equal(saveGitLt1Json.ok, true);
      assert.equal(saveGitLt1Json.git.floors['1'].configured, true);
      assert.equal(saveGitLt1Json.git.floors['1'].username, 'dev-inv');
      assert.equal(saveGitLt1Json.git.floors['1'].tokenMask, '••••1234');
      assert.equal(saveGitLt1Json.git.floors['1'].source, 'db_secret');

      const saveGitLt2Denied = await fPost(
        '/api/git/credentials',
        { floor: 2, username: 'dev-ak', token: 'tok_ak_secret_5678' },
        { Cookie: cookieLt1Only },
      );
      assert.equal(saveGitLt2Denied.status, 403);

      // Unlock Lt.2 lewat unlock cookie baru untuk menyimpan Lt.2
      const unl2ForGit = await fPost('/api/floors/unlock', { floor: 2, key: 'kunci-lt2-scrypt', operator: 'Budi' }, { Cookie: cookieLt1Only });
      assert.equal(unl2ForGit.status, 200);
      const cookieBothForGit = [
        cookieLt1Only.split('; ')[0],
        ...(unl2ForGit.headers.getSetCookie ? unl2ForGit.headers.getSetCookie() : [unl2ForGit.headers.get('set-cookie')])
          .filter(Boolean)
          .map((c) => c.split(';')[0]),
      ].join('; ');
      const saveGitLt2 = await fPost(
        '/api/git/credentials',
        { floor: 2, username: 'dev-ak', token: 'tok_ak_secret_5678' },
        { Cookie: cookieBothForGit },
      );
      assert.equal(saveGitLt2.status, 200);
      const saveGitLt2Json = await saveGitLt2.json();
      assert.equal(saveGitLt2Json.git.floors['2'].username, 'dev-ak');
      assert.equal(saveGitLt2Json.git.floors['2'].tokenMask, '••••5678');

      // Update username saja pada Lt.1 mempertahankan token terenkripsi sebelumnya
      const updGitUser1 = await fPost(
        '/api/git/credentials',
        { floor: 1, username: 'dev-inv-2', token: '' },
        { Cookie: cookieLt1Only },
      );
      assert.equal(updGitUser1.status, 200);
      const updGitUser1Json = await updGitUser1.json();
      assert.equal(updGitUser1Json.git.floors['1'].username, 'dev-inv-2');
      assert.equal(updGitUser1Json.git.floors['1'].tokenMask, '••••1234');

      // Raw token tidak pernah bocor ke GET /api/state
      const floorStateRaw = await (await fetch(`${fBase}/api/state`)).text();
      assert.equal(floorStateRaw.includes('tok_inv_secret_1234'), false);
      assert.equal(floorStateRaw.includes('tok_ak_secret_5678'), false);
      const floorStateJson = JSON.parse(floorStateRaw);
      assert.equal(floorStateJson.integrations.git.floors['1'].username, 'dev-inv-2');
      assert.equal(floorStateJson.integrations.git.floors['2'].username, 'dev-ak');

      // Hapus Lt.1 tidak menghapus Lt.2, dan simpan username tanpa token setelah hapus ditolak (400)
      const clrGitLt1 = await (await fPost('/api/git/credentials', { floor: 1, clear: true }, { Cookie: cookieLt1Only })).json();
      assert.equal(clrGitLt1.ok, true);
      assert.equal(clrGitLt1.cleared, true);
      assert.equal(clrGitLt1.git.floors['2'].username, 'dev-ak');
      const missTokGit1 = await fPost('/api/git/credentials', { floor: 1, username: 'dev-inv-3', token: '' }, { Cookie: cookieLt1Only });
      assert.equal(missTokGit1.status, 400);
      await fPost('/api/git/credentials', { floor: 2, clear: true }, { Cookie: cookieBothForGit });
      await fPost('/api/floors/lock', { floor: 2 }, { Cookie: cookieBothForGit });

      // Uji Kanban stage move endpoint (Lt.1 terbuka boleh pindah, Lt.2 terkunci 403)
      const moveLt1 = await fPost(
        '/api/tickets/stage',
        { ticketId: createdTicketId, stage: 'qa_test' },
        { Cookie: cookieLt1Only },
      );
      assert.equal(moveLt1.status, 200);
      const moveLt1Json = await moveLt1.json();
      assert.equal(moveLt1Json.moved, true);
      assert.equal(moveLt1Json.state.tickets.find((x) => x.id === createdTicketId)?.stage, 'qa_test');

      const lt2TicketId = (await allowLt2.json()).state.tickets[0].id;
      const moveLt2Denied = await fPost(
        '/api/tickets/stage',
        { ticketId: lt2TicketId, stage: 'done' },
        { Cookie: cookieLt1Only },
      );
      assert.equal(moveLt2Denied.status, 403);

      // Uji fungsi murni Kanban column mapping & moveTicketStage
      assert.equal(W.KANBAN_COLUMNS.length, 4);
      assert.equal(W.ticketKanbanColumn({ id: 'T-1', stage: 'intake_pm' }), 'todo');
      assert.equal(W.ticketKanbanColumn({ id: 'T-1', stage: 'intake_pm' }, 'T-1'), 'in_progress');
      assert.equal(W.ticketKanbanColumn({ id: 'T-1', stage: 'dev_work' }), 'in_progress');
      assert.equal(W.ticketKanbanColumn({ id: 'T-1', stage: 'qa_test' }), 'review_qa');
      assert.equal(W.ticketKanbanColumn({ id: 'T-1', stage: 'done' }), 'done');
      const movedLocal = W.moveTicketStage(moveLt1Json.state, createdTicketId, 'done', '21:40');
      assert.equal(movedLocal.moved, true);
      assert.equal(movedLocal.state.tickets.find((x) => x.id === createdTicketId)?.stage, 'done');
    } finally {
      if (prevFloorAuthEnabled === undefined) delete process.env.AUTH_ENABLED;
      else process.env.AUTH_ENABLED = prevFloorAuthEnabled;
      if (prevFk1 === undefined) delete process.env.FLOOR_KEY_1;
      else process.env.FLOOR_KEY_1 = prevFk1;
      if (prevFk2 === undefined) delete process.env.FLOOR_KEY_2;
      else process.env.FLOOR_KEY_2 = prevFk2;
      await new Promise((r) => floorSrv.close(r));
    }
    n++;
  } finally {
    if (prevAuthEnv === undefined) delete process.env.API_AUTH_TOKEN;
    else process.env.API_AUTH_TOKEN = prevAuthEnv;
    if (prevSecPass === undefined) delete process.env.AUTH_PASSWORD;
    else process.env.AUTH_PASSWORD = prevSecPass;
    if (prevSecUser === undefined) delete process.env.AUTH_USERNAME;
    else process.env.AUTH_USERNAME = prevSecUser;
    if (prevSecEnabled === undefined) delete process.env.AUTH_ENABLED;
    else process.env.AUTH_ENABLED = prevSecEnabled;
    if (srvSec) await new Promise((r) => srvSec.close(r));
    db1?.close();
    db2?.close();
    if (fsSync.existsSync(tmpSecDir)) fsSync.rmSync(tmpSecDir, { recursive: true, force: true });
  }
}

// Uji parse ringkasan riwayat log persisten untuk card Eksekusi AI pasca-restart / ganti task
{
  const fsSync = await import('node:fs');
  const { createTicketExecutor } = await import('../server/executor.mjs');
  const tmpExecDir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'aurora-exec-log-'));
  try {
    const logsDir = path.join(tmpExecDir, 'server', 'logs');
    fsSync.mkdirSync(logsDir, { recursive: true });
    fsSync.writeFileSync(
      path.join(logsDir, 'AMR-999.log'),
      [
        '===== eksekusi AMR-999 mulai 2026-12-22T12:30:38.945Z | profil=Mode Cepat =====',
        '[20:30:38] 🚀 Mulai AMR-999: "Tes task selesai"',
        '[20:30:41] 🔗 Sesi AI Terhubung: ID sesi a7ba3bb8 aktif.',
        '[20:31:24] ✅ SELESAI (46 dtk): AMR-999 selesai dieksekusi dalam 46 dtk.',
      ].join('\n'),
    );
    const ex = createTicketExecutor(tmpExecDir, null);
    const logRes = ex.getExecutionLogs('AMR-999', 100);
    assert.equal(logRes.exists, true);
    assert.equal(logRes.summary?.status, 'done');
    assert.equal(logRes.summary?.durationSec, 46);
    assert.equal(logRes.summary?.conversationId, 'a7ba3bb8');
    assert.equal(logRes.summary?.feed?.length, 3);
    assert.equal(logRes.summary?.feed?.[0]?.kind, 'success');
    n++;
  } finally {
    if (fsSync.existsSync(tmpExecDir)) fsSync.rmSync(tmpExecDir, { recursive: true, force: true });
  }
}

// Uji Amora REST API (Bearer JWT, board/detail sync, download resmi /tasks/attachments/{id}/download, write-back, & MCP fallback)
{
  const fsSync = await import('node:fs');
  const {
    decodeAmoraJwtMeta,
    getAmoraStatus,
    resolveAmoraRestAuth,
    syncAmoraTasks,
    syncTicketProgressToAmora,
    writeBackAmoraStatus,
  } = await import('../server/amora.mjs');
  const { prepareTaskAttachmentsContext } = await import('../server/attachments.mjs');
  const { createAppDatabase } = await import('../server/storage.mjs');

  const futureExp = Math.floor(Date.now() / 1000) + 86400 * 10;
  const fakePayload = Buffer.from(JSON.stringify({ username: '950', role: 'staff', role_level: 4, iat: futureExp - 100, exp: futureExp })).toString('base64url');
  const fakeJwt = `hdr.${fakePayload}.sig`;

  const meta = decodeAmoraJwtMeta(fakeJwt);
  assert.equal(meta?.valid, true);
  assert.equal(meta?.expired, false);
  assert.equal(meta?.username, '950');
  assert.ok((meta?.expiresInDays ?? 0) >= 9);

  const tmpRestDir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'aurora-amora-rest-'));
  let restDb = null;
  try {
    restDb = createAppDatabase(tmpRestDir, { dbPath: path.join(tmpRestDir, 'test.db') });
    // Pastikan ai-amora-scanner/auth.json tidak otomatis aktif jika AMORA_AUTH_FILE kosong & Token DB kosong
    const scannerDir = path.join(tmpRestDir, 'ai-amora-scanner');
    fsSync.mkdirSync(scannerDir, { recursive: true });
    fsSync.writeFileSync(path.join(scannerDir, 'auth.json'), JSON.stringify({ accessToken: fakeJwt }), 'utf8');
    const noFallbackAuth = resolveAmoraRestAuth(
      { AMORA_MODE: 'rest', AMORA_BASE_URL: 'https://task-api.erpsystempdam.com', AMORA_API_TOKEN: '', AMORA_AUTH_FILE: '' },
      { db: restDb, rootDir: tmpRestDir },
    );
    assert.equal(noFallbackAuth.configured, false);
    assert.equal(noFallbackAuth.tokenSource, 'none');

    restDb.setSecret('amora_api_token_1', fakeJwt);
    const mockEnv = {
      AMORA_MODE: 'auto',
      AMORA_BASE_URL: 'https://task-api.erpsystempdam.com',
      AMORA_WRITE_BACK: 'true',
      AMORA_MCP_URL: 'http://127.0.0.1:8788/mcp',
      AMORA_MCP_DATABASE: 'db_amora_fallback',
    };
    const st = getAmoraStatus(mockEnv, { db: restDb, rootDir: tmpRestDir });
    assert.equal(st.mode, 'rest');
    assert.equal(st.mcpFallbackAvailable, true);
    assert.equal(st.writeBackEnabled, true);
    assert.equal(st.tokenSource, 'db_secret');
    assert.equal(st.floors?.['1']?.configured, true);
    assert.equal(st.floors?.['2']?.configured, false);
    assert.equal(resolveAmoraRestAuth(mockEnv, { db: restDb, rootDir: tmpRestDir, floor: 2 }).configured, false);

    let card3811Status = 'in_progress';
    const calls = [];
    const mockFetch = async (url, init = {}) => {
      const commentText =
        typeof FormData !== 'undefined' && init.body instanceof FormData
          ? String(init.body.get('comment_text') || '')
          : String(init.body || '');
      calls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body, commentText });
      if (String(url).includes('/references/user')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: [
                { id: 698, username: '950', name: 'Febrie Zaeni Muchtar' },
                { id: 676, username: '945', name: 'Ramdani Pratama Saepudin' },
              ],
            }),
        };
      }
      if (String(url).includes('/tasks/board')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: [
                {
                  id: 3811,
                  title: 'Lap Barang PRC',
                  status: card3811Status,
                  priority: 'High',
                  client_id: 51,
                  product_id: 44,
                  categories: [{ name: 'BE' }],
                },
                {
                  id: 3812,
                  title: 'Task Done Lt.1',
                  status: 'done',
                  priority: 'Low',
                  client_id: 51,
                  product_id: 44,
                },
                {
                  id: 3901,
                  title: 'Task Lt.2 Akuntansi (Belum Isi JWT Lt.2)',
                  status: 'todo',
                  client_id: 51,
                  product_id: 21,
                },
                {
                  id: 3785,
                  title: 'Task PDAM Lain (Tirta Patriot)',
                  status: 'todo',
                  client_id: 50,
                  product_id: 21,
                },
                {
                  id: 3430,
                  title: 'Manajemen Aset Sukapura (Produk di luar Lantai 1 & 2)',
                  status: 'todo',
                  client_id: 51,
                  product_id: 29,
                },
              ],
            }),
        };
      }
      if (String(url).endsWith('/tasks/3811') && (!init.method || init.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: {
                id: 3811,
                title: 'Lap Barang PRC',
                description: '<p>Sesuaikan laporan barang</p>',
                status: card3811Status,
                client_id: 51,
                product_id: 44,
                can_edit: true,
                can_interact: true,
                checklist_items: [{ id: 8771, title: 'Cek query Excel', is_done: false, position: 1 }],
                task_comments: [
                  {
                    id: 2080,
                    sender_user_id: 698,
                    created_at: '2026-12-24T06:34:00.000Z',
                    comment_text: 'Contoh laporan',
                    task_attachments: [
                      {
                        id: 1217,
                        file_name: 'contoh-prc.txt',
                        file_path: 'resources/uploads/tasks/3811/1798-contoh-prc.txt',
                        mime_type: 'text/plain',
                        file_size: 16,
                      },
                    ],
                  },
                  {
                    id: 2081,
                    sender_user_id: 698,
                    created_at: '2026-12-24T06:35:00.000Z',
                    comment_text: '',
                    task_attachments: [
                      {
                        id: 1218,
                        file_name: 'contoh-only.xlsx',
                        mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        file_size: 722944,
                      },
                    ],
                  },
                ],
              },
            }),
        };
      }
      if (String(url).endsWith('/tasks/3812') && (!init.method || init.method === 'GET')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: {
                id: 3812,
                title: 'Task Done Lt.1',
                status: 'done',
                client_id: 51,
                product_id: 44,
              },
            }),
        };
      }
      if (String(url).endsWith('/tasks/attachments/1217/download')) {
        return {
          ok: true,
          status: 200,
          headers: new Map([['content-type', 'text/plain']]),
          arrayBuffer: async () => Buffer.from('ISI CONTOH PRC\n'),
        };
      }
      if (String(url).endsWith('/resources/uploads/tasks/3811/1798-contoh-prc.txt')) {
        return { ok: false, status: 404, headers: new Map(), arrayBuffer: async () => new ArrayBuffer(0) };
      }
      if (String(url).endsWith('/tasks/3811/status') || String(url).includes('/checklists/') || String(url).endsWith('/tasks/3811/comments')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ code: 200, data: { id: 999 } }) };
      }
      return { ok: false, status: 404, text: async () => '' };
    };

    const synced = await syncAmoraTasks(mockEnv, { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch });
    assert.equal(synced.ok, true);
    assert.equal(synced.mode, 'rest');
    assert.equal(synced.tasks.length, 2);
    const t3811 = synced.tasks.find((x) => x.externalId === '3811');
    const t3812 = synced.tasks.find((x) => x.externalId === '3812');
    assert.equal(t3811?.stage, 'dev_work');
    assert.equal(t3812?.stage, 'done');
    assert.equal(synced.tasks.some((x) => x.externalId === '3901'), false);
    assert.equal(synced.unconfiguredFloors.includes(2), true);
    assert.equal(t3811.attachments[0].url, 'https://task-api.erpsystempdam.com/tasks/attachments/1217/download');
    assert.equal(t3811.checklist[0].id, '8771');
    assert.equal(t3811.amoraComments?.length, 2);
    assert.equal(t3811.amoraComments[0].text, 'Contoh laporan');
    assert.equal(t3811.amoraComments[0].senderId, '698');
    assert.equal(t3811.amoraComments[0].author, 'Febrie Zaeni Muchtar');
    assert.equal(t3811.amoraComments[1].text, '');
    assert.equal(t3811.amoraComments[1].attachments?.[0]?.name, 'contoh-only.xlsx');
    assert.equal(synced.restOutOfScopeIds.has('3785'), true);
    assert.equal(synced.restOutOfScopeIds.has('3430'), true);

    // Uji auto-prune task PDAM/produk lain & task Lt.2 saat JWT Lt.2 belum diisi, sekaligus pertahankan task manual
    const { syncAndImportAmoraTasks } = await import('../server/index.mjs');
    const { createWorkflowStore } = await import('../server/store.mjs');
    const pruneStore = createWorkflowStore(tmpRestDir, { db: restDb });
    pruneStore.addTicket({ externalId: '3785', source: 'amora', pdam: 'Tirta Patriot', appKey: 'akuntansi', kind: 'request', title: 'Bocor PDAM lain' });
    pruneStore.addTicket({ source: 'amora', pdam: 'PDAM Tirta Sukapura', appKey: 'inventori', kind: 'request', title: 'Task Manual Lokal' });
    const restOnlyEnv = { ...mockEnv, AMORA_MODE: 'rest' };
    const pruneOut = await syncAndImportAmoraTasks(pruneStore, restOnlyEnv, { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch });
    assert.equal(pruneOut.ok, true);
    assert.equal(pruneOut.removed, 1);
    assert.equal(pruneOut.imported, 2);
    assert.equal(pruneStore.get().tickets.some((x) => x.externalId === '3785'), false);
    assert.equal(pruneStore.get().tickets.some((x) => x.externalId === '3811'), true);
    assert.equal(pruneStore.get().tickets.some((x) => x.externalId === '3812' && x.stage === 'done'), true);

    // Uji sinkronisasi status Amora -> Kantor AI (In Progress -> Review -> Done, serta tetap pertahankan sub-tahap tech_doc dalam Review)
    card3811Status = 'review';
    const revOut = await syncAndImportAmoraTasks(pruneStore, restOnlyEnv, { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch });
    assert.equal(revOut.updated, 1);
    const local3811Rev = pruneStore.get().tickets.find((x) => x.externalId === '3811');
    assert.equal(local3811Rev?.stage, 'qa_test');

    // Sub-tahap tech_doc di kolom yang sama (Review / QA) tidak ditimpa balik ke qa_test
    pruneStore.moveTicketStage(local3811Rev.id, 'tech_doc');
    const keepSubOut = await syncAndImportAmoraTasks(pruneStore, restOnlyEnv, { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch });
    assert.equal(keepSubOut.updated, 0);
    assert.equal(pruneStore.get().tickets.find((x) => x.externalId === '3811')?.stage, 'tech_doc');

    card3811Status = 'done';
    const doneOut = await syncAndImportAmoraTasks(pruneStore, restOnlyEnv, { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch });
    assert.equal(doneOut.updated, 1);
    assert.equal(pruneStore.get().tickets.find((x) => x.externalId === '3811')?.stage, 'done');

    // Jika JWT Lt.1 dihapus, task sinkronisasi Amora Lt.1 ikut dibersihkan sementara task manual tetap aman
    restDb.deleteKey('amora_api_token_1');
    const clearedOut = await syncAndImportAmoraTasks(pruneStore, restOnlyEnv, { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch });
    assert.equal(clearedOut.removed, 2);
    assert.equal(pruneStore.get().tickets.some((x) => x.externalId), false);
    assert.equal(pruneStore.get().tickets.some((x) => x.title === 'Task Manual Lokal'), true);
    restDb.setSecret('amora_api_token_1', fakeJwt);

    // Uji auto-upgrade unduhan lampiran URL lama resources/uploads/ -> /tasks/attachments/1217/download
    const attCtx = await prepareTaskAttachmentsContext(
      [{ id: '1217', name: 'contoh-prc.txt', url: 'https://task-api.erpsystempdam.com/resources/uploads/tasks/3811/1798-contoh-prc.txt' }],
      tmpRestDir,
      'AMR-3811',
      { db: restDb, appKey: 'inventori', fetchFn: mockFetch },
    );
    assert.equal(attCtx.items[0].status, 'ok');
    assert.ok(attCtx.items[0].extractedText.includes('ISI CONTOH PRC'));

    // Uji write-back status, checklist toggle, & komentar hasil
    card3811Status = 'in_progress';
    const wb = await syncTicketProgressToAmora(
      mockEnv,
      {
        id: 'AMR-3811',
        externalId: '3811',
        stage: 'done',
        devBranch: 'feat/amr-3811-inventori',
        reportSummary: 'Ringkasan: Laporan PRC selesai',
      },
      { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch, completedChecklist: [{ id: '8771', text: 'Cek query Excel' }] },
    );
    assert.equal(wb.ok, true);
    assert.equal(wb.status?.amoraStatus, 'done');
    assert.equal(wb.checklist?.toggled, 1);
    assert.equal(wb.comment?.ok, true);
    assert.equal(wb.comment?.senderId, '698');
    assert.equal(wb.comment?.author, 'Febrie Zaeni Muchtar');

    const wbClarify = await syncTicketProgressToAmora(
      mockEnv,
      {
        id: 'AMR-3811',
        externalId: '3811',
        stage: 'pm_clarify',
        pmNotes: ['Apakah filter berlaku untuk semua gudang?'],
        pmClarifyCount: 1,
      },
      { db: restDb, rootDir: tmpRestDir, fetchFn: mockFetch },
    );
    assert.equal(wbClarify.ok, true);
    assert.equal(wbClarify.comment?.ok, true);
    assert.ok(calls.some((c) => c.url.endsWith('/tasks/3811/comments') && c.commentText.includes('Klarifikasi #1')));

    // Uji respect flag can_edit=false menolak mutasi status secara aman
    const roFetch = async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: { id: 3811, status: 'todo', can_edit: false, client_id: 51 } }),
    });
    const noPerm = await writeBackAmoraStatus(mockEnv, '3811', 'done', { db: restDb, rootDir: tmpRestDir, fetchFn: roFetch });
    assert.equal(noPerm.ok, false);
    assert.equal(noPerm.skipped, 'no_permission');
    n++;
  } finally {
    restDb?.close();
    if (fsSync.existsSync(tmpRestDir)) fsSync.rmSync(tmpRestDir, { recursive: true, force: true });
  }
}

// Uji Point 2: Pengiriman email temuan anomali jam 09:00 WIB (Global, Lt.1, Lt.2 + kondisi 0 kasus + API & scheduler)
{
  const fsSync = await import('node:fs');
  const mailerMod = await import('../server/mailer.mjs');
  const { createAppDatabase } = await import('../server/storage.mjs');
  const { createWorkflowStore } = await import('../server/store.mjs');
  const { createApiHandler, createAuditSchedulerRunner } = await import('../server/index.mjs');
  const tmpMailDir = path.join(os.tmpdir(), `kantor-mailer-${Date.now()}`);
  fsSync.mkdirSync(tmpMailDir, { recursive: true });
  let mailDb = null;
  try {
    mailDb = createAppDatabase(root, { dbPath: path.join(tmpMailDir, 'mail.db') });
    mailerMod.saveStoredEmailConfig(mailDb, {
      enabled: true,
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      user: 'bot@aurora.test',
      pass: 'rahasia-smtp-1234',
      from: 'Kantor AI <bot@aurora.test>',
      toGlobal: 'lead@pdam.test, boss@pdam.test',
      toFloor1: 'inv@pdam.test, lead@pdam.test', // lead@pdam.test terdeduplikasi agar tidak dobel
      toFloor2: 'akunt@pdam.test',
    });

    const emailStatus = mailerMod.getEmailStatus({}, { db: mailDb });
    assert.equal(emailStatus.smtpConfigured, true);
    assert.equal(emailStatus.configured, true);
    assert.equal(emailStatus.passMask, '••••1234');
    assert.deepEqual(emailStatus.toGlobalList, ['lead@pdam.test', 'boss@pdam.test']);
    assert.deepEqual(emailStatus.toFloor1List, ['inv@pdam.test', 'lead@pdam.test']);
    assert.deepEqual(emailStatus.toFloor2List, ['akunt@pdam.test']);

    const sentMails = [];
    const mockTransportFactory = () => ({
      verify: async () => true,
      sendMail: async (payload) => {
        sentMails.push(payload);
        return { messageId: `<msg-${sentMails.length}@aurora.test>` };
      },
    });

    const reportsZeroAndPositive = [
      {
        floor: 1,
        appKey: 'inventori',
        appName: 'Inventori',
        database: 'db_inventori_sukapura',
        ok: true,
        totalCount: 0,
        details: [
          {
            judul: 'Database Aman — Tidak Ada Anomali',
            rincian: 'Seluruh 15 pengecekan normal.',
            tabel: 'Audit 09:00 · db_inventori_sukapura',
            jumlah: 0,
            tingkat: 'sedang',
          },
        ],
      },
      {
        floor: 2,
        appKey: 'akuntansi',
        appName: 'Akuntansi',
        database: 'db_accis_sukapura_tasik',
        ok: true,
        totalCount: 3,
        details: [
          {
            judul: 'Jurnal Tidak Balance <Selisih>',
            rincian: 'Ditemukan 3 jurnal selisih.',
            tabel: 'trx_jurnal · cek_anomali',
            jumlah: 3,
            tingkat: 'tinggi',
          },
        ],
      },
    ];

    const outBatch = await mailerMod.sendAnomalyEmails({
      env: {},
      db: mailDb,
      floorReports: reportsZeroAndPositive,
      dateLabel: '24 Des 2026',
      timeLabel: '09:00',
      transportFactory: mockTransportFactory,
    });
    assert.equal(outBatch.ok, true);
    assert.equal(sentMails.length, 3);

    const mGlobal = sentMails.find((m) => m.to.includes('lead@pdam.test'));
    const mFloor1 = sentMails.find((m) => m.to === 'inv@pdam.test');
    const mFloor2 = sentMails.find((m) => m.to === 'akunt@pdam.test');
    assert.ok(mGlobal && mGlobal.html.includes('Inventori') && mGlobal.html.includes('Akuntansi'));
    assert.ok(mGlobal.html.includes('https://kantor.aurora-ai-rnd.web.id'));
    assert.ok(mGlobal.subject.includes('3 Temuan Anomali'));
    assert.ok(mFloor1 && mFloor1.subject.includes('Nihil / Aman 0 Kasus'));
    assert.ok(mFloor1.html.includes('Inventori') && !mFloor1.html.includes('Jurnal Tidak Balance'));
    assert.ok(mFloor2 && mFloor2.subject.includes('3 Temuan Anomali'));
    assert.ok(mFloor2.html.includes('&lt;Selisih&gt;') && !mFloor2.html.includes('db_inventori_sukapura'));

    // Verifikasi scheduler 09:00 WIB tetap mengirim email meski hasil audit 0 kasus
    sentMails.length = 0;
    const schedStore = createWorkflowStore(root, { db: mailDb });
    const prevAkUrl = process.env.MCP_AKUNTANSI_URL;
    const prevAkTok = process.env.MCP_AKUNTANSI_TOKEN;
    process.env.MCP_AKUNTANSI_URL = 'https://mcp.example.test/mcp';
    process.env.MCP_AKUNTANSI_TOKEN = 'tok-ak';
    try {
      const schedRunner = createAuditSchedulerRunner(
        schedStore,
        { isUiActive: () => false },
        {
          db: mailDb,
          aiStore: { getAccountStatus: async () => ({ signedIn: true }), get: () => ({ loginSession: null }) },
          targetTime: '09:00',
          timeZone: 'Asia/Jakarta',
          ignoreExistingState: true,
          env: {},
          emailTransportFactory: mockTransportFactory,
          auditFn: async (st, appKey = 'inventori') => {
            const next = st.auditAnomalies({
              appKey,
              pdam: 'PDAM Tirta Sukapura',
              count: 0,
              reportedAt: '09:00',
              reportedDate: '25 Des 2026',
              details: [{ judul: 'Database Aman', rincian: '0 kasus', tabel: appKey, jumlah: 0, tingkat: 'sedang' }],
            });
            return {
              state: next,
              mode: 'mcp_live',
              mcp: {
                ok: true,
                pdam: 'PDAM Tirta Sukapura',
                appKey,
                totalCount: 0,
                details: [{ judul: 'Database Aman', rincian: '0 kasus', tabel: appKey, jumlah: 0, tingkat: 'sedang' }],
              },
            };
          },
        },
      );
      const schedOut = await schedRunner(new Date('2026-12-25T02:00:00Z')); // 09:00 WIB
      assert.equal(schedOut.ran, true);
      assert.equal(schedOut.email?.ok, true);
      assert.equal(sentMails.length, 3);
      assert.ok(sentMails.every((m) => m.subject.includes('0 Kasus')));
    } finally {
      if (prevAkUrl === undefined) delete process.env.MCP_AKUNTANSI_URL;
      else process.env.MCP_AKUNTANSI_URL = prevAkUrl;
      if (prevAkTok === undefined) delete process.env.MCP_AKUNTANSI_TOKEN;
      else process.env.MCP_AKUNTANSI_TOKEN = prevAkTok;
    }

    // Verifikasi HTTP endpoints /api/email/config & /api/email/test
    const apiHandler = createApiHandler({
      db: mailDb,
      internalToken: 'tok-mail-int',
      aiStore: { getAccountStatus: async () => ({ signedIn: true }), get: () => ({ accounts: [] }), getQuota: async () => [] },
      emailTransportFactory: mockTransportFactory,
    });
    const invokeMailApi = (method, reqPath, bodyObj = null) =>
      new Promise((resolve) => {
        const res = {
          statusCode: 200,
          headers: {},
          body: '',
          writeHead(code, hdrs) {
            this.statusCode = code;
            this.headers = hdrs || {};
          },
          end(chunk) {
            this.body = chunk ? String(chunk) : '';
            resolve({ status: this.statusCode, data: JSON.parse(this.body || '{}') });
          },
        };
        apiHandler(
          {
            method,
            url: reqPath,
            headers: { host: '127.0.0.1:3001', authorization: 'Bearer tok-mail-int' },
            socket: { remoteAddress: '127.0.0.1' },
            ...(bodyObj !== null ? { __rawBody: JSON.stringify(bodyObj) } : {}),
          },
          res,
        );
      });

    const cfgPost = await invokeMailApi('POST', '/api/email/config', {
      host: 'smtp.example.test',
      port: 587,
      toFloor1: 'only-f1@pdam.test',
    });
    assert.equal(cfgPost.status, 200);
    assert.equal(cfgPost.data.verify?.ok, true);
    assert.equal(cfgPost.data.email?.lastVerifyStatus?.ok, true);
    assert.deepEqual(cfgPost.data.email?.toFloor1List, ['only-f1@pdam.test']);

    sentMails.length = 0;
    const testMailRes = await invokeMailApi('POST', '/api/email/test', { scope: 'floor1' });
    assert.equal(testMailRes.status, 200);
    assert.equal(testMailRes.data.ok, true);
    assert.equal(testMailRes.data.email?.lastTestStatus?.ok, true);
    assert.equal(sentMails[0]?.to, 'only-f1@pdam.test');

    // Point 3: Notifikasi email saat task selesai (Global + per lantai, via AI execution & Kanban Done)
    sentMails.length = 0;
    const taskF1Out = await mailerMod.sendTaskCompletedEmails({
      env: {},
      db: mailDb,
      trigger: 'ai_execution',
      durationSec: 42,
      featureBranch: 'feat/amr-701-inventori',
      branchPushed: true,
      transportFactory: mockTransportFactory,
      ticket: {
        id: 'AMR-701',
        appKey: 'inventori',
        pdam: 'PDAM Tirta Sukapura',
        kind: 'request',
        source: 'amora',
        externalId: '701',
        title: 'Tambah filter tanggal pada laporan mutasi stok',
        checklist: [{ id: '1', text: 'Tambah filter tanggal', done: true }],
        reportSummary: 'Filter tanggal mutasi stok berhasil ditambahkan.',
      },
    });
    assert.equal(taskF1Out.ok, true);
    assert.equal(sentMails.length, 2); // Global + Lt.1 saja (bukan Lt.2)
    assert.ok(sentMails.some((m) => m.to.includes('lead@pdam.test')));
    assert.ok(sentMails.some((m) => m.to === 'only-f1@pdam.test'));
    assert.ok(!sentMails.some((m) => m.to === 'akunt@pdam.test'));
    assert.ok(sentMails.every((m) => m.subject.includes('Task Selesai: AMR-701')));
    assert.ok(sentMails.every((m) => m.html.includes('feat/amr-701-inventori')));
    assert.ok(sentMails.every((m) => m.html.includes('https://kantor.aurora-ai-rnd.web.id')));

    // Uji trigger manual Kanban (/api/tickets/stage -> done) mengirim email khusus lantai task tersebut + Global
    sentMails.length = 0;
    const createdAk = await invokeMailApi('POST', '/api/tickets', {
      pdam: 'PDAM Tirta Sukapura',
      appKey: 'akuntansi',
      kind: 'bug',
      title: 'Perbaiki saldo neraca bulanan',
    });
    assert.equal(createdAk.status, 201);
    const akId = createdAk.data.state?.tickets?.[0]?.id;
    assert.ok(akId);
    const movedDone = await invokeMailApi('POST', '/api/tickets/stage', { ticketId: akId, stage: 'done' });
    assert.equal(movedDone.status, 200);
    assert.equal(movedDone.data.moved, true);
    assert.equal(movedDone.data.emailNotify?.ok, true);
    assert.equal(sentMails.length, 2); // Global + Lt.2 saja (bukan Lt.1)
    assert.ok(sentMails.some((m) => m.to.includes('lead@pdam.test')));
    assert.ok(sentMails.some((m) => m.to === 'akunt@pdam.test'));
    assert.ok(!sentMails.some((m) => m.to === 'only-f1@pdam.test'));
    assert.ok(sentMails.every((m) => m.html.includes('Dipindahkan ke kolom Done (Kanban)')));
    assert.ok(mailerMod.getEmailStatus({}, { db: mailDb }).lastTaskDelivery?.ticketId === akId);

    // Pindah keluar dari done ke dev_work tidak boleh mengirim email selesai lagi
    sentMails.length = 0;
    const movedBack = await invokeMailApi('POST', '/api/tickets/stage', { ticketId: akId, stage: 'dev_work' });
    assert.equal(movedBack.status, 200);
    assert.equal(sentMails.length, 0);
    n++;

    // Uji Chat Bot Agen AI general-purpose (server/chat.mjs & POST /api/chat)
    const chatMod = await import(pathToFileURL(path.join(root, 'server/chat.mjs')).href);
    const acts1 = chatMod.parseChatActions('Buka Setting Koneksi dan pindah ke lantai 2 akuntansi', null);
    assert.ok(acts1.some((a) => a.type === 'switch_floor' && a.floor === 2));
    assert.ok(acts1.some((a) => a.type === 'open_setting' && a.tab === 'koneksi'));
    // Prompt bebas/penjelasan tidak boleh salah memicu aksi UI
    assert.equal(chatMod.parseChatActions('Buatkan contoh email bahasa Inggris cara buka kanban', null).length, 0);
    // Uji prompt dinamis general-purpose, custom systemPrompt, temperature, & regenerasi
    const gpPrompt = chatMod.buildGeneralPurposePrompt({
      message: 'Buatkan tabel perbandingan REST dan GraphQL',
      history: [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Halo!' }],
      context: { floorLabel: 'Lantai 1 · Inventori', counts: { todo: 1, inProgress: 0, reviewQa: 0, done: 0 }, todoSamples: [], anomalyTotal: 0 },
      systemPrompt: 'Anggap kamu arsitek backend dan jawab singkat',
      temperature: 1.2,
      regenerate: true,
      variationSeed: 777,
    });
    assert.ok(gpPrompt.includes('general-purpose'));
    assert.ok(gpPrompt.includes('Anggap kamu arsitek backend'));
    assert.ok(gpPrompt.includes('Mode Kreatif-Random'));
    assert.ok(gpPrompt.includes('REGENERASI'));
    const chatOutFallback = await chatMod.processAgentChat({
      message: 'Ringkasan task To Do & anomali dalam bentuk tabel bahasa Inggris',
      activeFloor: 2,
      systemPrompt: 'Always respond concisely in English',
      temperature: 1.1,
      regenerate: true,
      variationSeed: 123,
      allowCli: false,
    });
    assert.equal(chatOutFallback.ok, true);
    assert.equal(chatOutFallback.temperature, 1.1);
    assert.ok(String(chatOutFallback.reply).includes('| To Do |'));
    // Uji sinkronisasi Model AI Antigravity (model, executionSpeed, fastModel) dengan Chat Bot
    const fakeAiStore = {
      resolveModelForProfile: (p) => (p === 'fast' ? 'gemini-4-hydrogen-low' : 'claude-sonnet-5-5-medium'),
      selectExecutionCandidate: ({ requestedModel, profile }) => ({
        ok: true,
        target: { accountId: 'acc-1', model: requestedModel, profile },
      }),
    };
    const planFast = chatMod.resolveChatModelPlan({
      aiSettings: { model: 'claude-sonnet-5-5-medium', executionSpeed: 'fast', fastModel: 'gemini-4-hydrogen-low' },
      aiStore: fakeAiStore,
    });
    assert.equal(planFast.profile, 'fast');
    assert.equal(planFast.model, 'gemini-4-hydrogen-low');
    const planFull = chatMod.resolveChatModelPlan({
      aiSettings: { model: 'claude-sonnet-5-5-medium', executionSpeed: 'full', fastModel: 'auto' },
      aiStore: fakeAiStore,
    });
    assert.equal(planFull.profile, 'full');
    assert.equal(planFull.model, 'claude-sonnet-5-5-medium');
    // Uji HTTP /api/chat validasi & handler dengan aiStore offline deterministik
    const chatOfflineHandler = createApiHandler({
      db: mailDb,
      internalToken: 'tok-chat-int',
      aiStore: { getAccountStatus: async () => ({ signedIn: false }), get: () => ({ accounts: [] }) },
    });
    const invokeChatApi = (bodyObj) =>
      new Promise((resolve) => {
        const res = {
          statusCode: 200,
          headers: {},
          body: '',
          writeHead(code, hdrs) {
            this.statusCode = code;
            this.headers = hdrs || {};
          },
          end(chunk) {
            this.body = chunk ? String(chunk) : '';
            resolve({ status: this.statusCode, data: JSON.parse(this.body || '{}') });
          },
        };
        chatOfflineHandler(
          {
            method: 'POST',
            url: '/api/chat',
            headers: { host: '127.0.0.1:3001', authorization: 'Bearer tok-chat-int' },
            socket: { remoteAddress: '127.0.0.1' },
            __rawBody: JSON.stringify(bodyObj),
          },
          res,
        );
      });
    const chatResEmpty = await invokeChatApi({ message: '   ' });
    assert.equal(chatResEmpty.status, 400);
    const chatResSummary = await invokeChatApi({
      message: 'Ringkasan task To Do & anomali dalam bentuk tabel',
      activeFloor: 2,
    });
    assert.equal(chatResSummary.status, 200);
    assert.equal(chatResSummary.data.ok, true);
    assert.ok(String(chatResSummary.data.reply).includes('| To Do |'));
    // Uji upload & parsing file pada Chat Bot (/api/chat dengan CSV & prompt pemahaman isi file)
    const csvB64 = Buffer.from('kode,nama,stok\nBRG-01,Pipa PVC 2 Inch,45\nBRG-02,Meter Air,12\n', 'utf8').toString('base64');
    const chatResUpload = await invokeChatApi({
      message: '',
      files: [{ name: 'stok-barang.csv', mimeType: 'text/csv', dataBase64: csvB64 }],
    });
    assert.equal(chatResUpload.status, 200);
    assert.equal(chatResUpload.data.ok, true);
    assert.ok(Array.isArray(chatResUpload.data.attachments) && chatResUpload.data.attachments.length === 1);
    assert.ok(String(chatResUpload.data.attachments[0].extractedText).includes('Pipa PVC 2 Inch'));
    assert.ok(String(chatResUpload.data.reply).includes('Pipa PVC 2 Inch'));
    // Uji pemahaman pengetahuan utuh Kantor AI + kondisi live (koneksi, key lantai, skills, knowledge)
    assert.ok(chatMod.KANTOR_AI_KNOWLEDGE_DOC.includes('SIMENTOR'));
    assert.ok(chatMod.KANTOR_AI_KNOWLEDGE_DOC.includes('AKSARA'));
    assert.ok(chatMod.KANTOR_AI_KNOWLEDGE_DOC.includes('17 Gaya 3D'));
    assert.equal(chatMod.parseChatActions('Kenapa tombol eksekusi di Lantai 2 terkunci?', null).length, 0);
    assert.equal(chatMod.parseChatActions('Apa fungsi setting koneksi?', null).length, 0);
    const actKnowledge = chatMod.parseChatActions('Buka setting knowledge', null);
    assert.ok(actKnowledge.some((a) => a.type === 'open_setting' && a.tab === 'knowledge'));
    // Uji seluruh perintah fitur, menu, modal, tema gaya, panel, & agent melalui Chat Bot
    const ticketStateForCmd = { tickets: [{ id: 'AMR-201', appKey: 'akuntansi' }] };
    assert.ok(chatMod.parseChatActions('Ganti tema hologram', null).some((a) => a.type === 'switch_gaya' && a.gayaId === 'hologram'));
    assert.ok(chatMod.parseChatActions('Pakai tema pecel lele', null).some((a) => a.type === 'switch_gaya' && a.gayaId === 'pecellele'));
    assert.ok(chatMod.parseChatActions('Ubah gaya menjadi balok kayu', null).some((a) => a.type === 'switch_gaya' && a.gayaId === 'kayu'));
    assert.ok(chatMod.parseChatActions('Buka daftar gaya', null).some((a) => a.type === 'open_gaya_menu'));
    assert.ok(chatMod.parseChatActions('Buka Kanban', null).some((a) => a.type === 'open_kanban'));
    assert.ok(chatMod.parseChatActions('Buat task baru', null).some((a) => a.type === 'open_create_task'));
    assert.ok(chatMod.parseChatActions('Buka setting skills', null).some((a) => a.type === 'open_setting' && a.tab === 'skills'));
    assert.ok(chatMod.parseChatActions('Tes koneksi', null).some((a) => a.type === 'test_connections'));
    assert.ok(chatMod.parseChatActions('Buka Maintenance PDAM', null).some((a) => a.type === 'open_maintenance'));
    assert.ok(chatMod.parseChatActions('Buka Mission Board selesai', null).some((a) => a.type === 'open_mission_board' && a.missionFilter === 'selesai'));
    assert.ok(chatMod.parseChatActions('Buka panel anomali lantai 1', null).some((a) => a.type === 'open_anomaly_panel' && a.floor === 1));
    assert.ok(chatMod.parseChatActions('Reset kamera', null).some((a) => a.type === 'reset_camera'));
    assert.ok(chatMod.parseChatActions('Buka menu notifikasi', null).some((a) => a.type === 'open_notif'));
    assert.ok(chatMod.parseChatActions('Tandai semua notifikasi dibaca', null).some((a) => a.type === 'mark_notif_read'));
    assert.ok(chatMod.parseChatActions('Matikan suara ping', null).some((a) => a.type === 'toggle_notif_sound' && a.enabled === false));
    assert.ok(chatMod.parseChatActions('Buka diff kode AMR-201', ticketStateForCmd).some((a) => a.type === 'open_diff' && a.ticketId === 'AMR-201'));
    assert.ok(chatMod.parseChatActions('Buka komentar AMR-201', ticketStateForCmd).some((a) => a.type === 'open_comment' && a.ticketId === 'AMR-201'));
    assert.ok(chatMod.parseChatActions('Eksekusi AMR-201', ticketStateForCmd).some((a) => a.type === 'execute_ticket' && a.ticketId === 'AMR-201'));
    assert.ok(chatMod.parseChatActions('Hentikan eksekusi AI', null).some((a) => a.type === 'stop_execution'));
    assert.ok(chatMod.parseChatActions('Buka profil agen Developer', null).some((a) => a.type === 'open_agent' && a.agentKey === 'developer'));
    assert.ok(chatMod.parseChatActions('Buka pengaturan awal wajib', null).some((a) => a.type === 'open_setup_modal'));
    assert.ok(chatMod.parseChatActions('Tutup semua panel', null).some((a) => a.type === 'close_all_panels'));
    const extracted = chatMod.extractAiEmittedActions('Siap diubah!\n[KANTOR_ACTION:switch_gaya|angkringan] [KANTOR_ACTION:open_diff|AMR-201]', ticketStateForCmd);
    assert.equal(extracted.reply, 'Siap diubah!');
    assert.ok(extracted.actions.some((a) => a.type === 'switch_gaya' && a.gayaId === 'angkringan'));
    assert.ok(extracted.actions.some((a) => a.type === 'open_diff' && a.ticketId === 'AMR-201'));
    assert.ok(chatMod.parseChatActions('Masuk mode CEO First-Person', null).some((a) => a.type === 'enter_ceo_mode' && a.ceoView === 'first'));
    assert.ok(chatMod.parseChatActions('Ganti kamera Third-Person', null).some((a) => a.type === 'set_ceo_view' && a.ceoView === 'third'));
    assert.ok(chatMod.parseChatActions('Keluar mode CEO', null).some((a) => a.type === 'exit_ceo_mode'));
    const extractedCeo = chatMod.extractAiEmittedActions('Selamat berkeliling!\n[KANTOR_ACTION:enter_ceo_mode|first]', null);
    assert.ok(extractedCeo.actions.some((a) => a.type === 'enter_ceo_mode' && a.ceoView === 'first'));

    const richCtx = chatMod.buildChatContextSummary({
      activeFloor: 2,
      state: {
        activeTicketId: 'AMR-201',
        tickets: [{ id: 'AMR-201', appKey: 'akuntansi', stage: 'dev_work', title: 'Perbaiki jurnal DPH', devBranch: 'feat/amr-201-akuntansi', pdam: 'PDAM Tirta Sukapura', kind: 'bug', createdAt: '10:00', time: '10:00', pmNotes: [], qaNotes: [], logs: [], dbAdjustedByUser: false }],
        anomalies: [],
      },
      integrations: {
        amora: { mode: 'rest', configured: true, floors: { '1': { configured: true, tokenMeta: { expired: false } }, '2': { configured: false } } },
        git: { floors: { '1': { configured: true, username: 'ops-inv' }, '2': { configured: false } } },
        mcp: { http: { configured: true, database: 'db_inventori_sukapura' }, akuntansi: { configured: true, database: 'db_accis_sukapura_tasik' } },
        email: { enabled: true, smtpConfigured: true, anyRecipientConfigured: true, toGlobalList: ['lead@pdam.id'], host: 'smtp.gmail.com' },
        skills: { count: 1, activeCount: 1 },
      },
      floorAccess: {
        anyRequired: true,
        floors: {
          '1': { floor: 1, required: true, unlocked: true, operator: 'Budi' },
          '2': { floor: 2, required: true, unlocked: false, operator: null },
        },
      },
      execution: { status: 'running', runningTicketId: 'AMR-201', currentAction: 'Editing controller' },
      skills: [{ id: 'zero', name: 'Zero Bug Phalcon', description: 'Validasi strict', enabled: true, roles: ['all'] }],
      knowledgeDocs: [{ appKey: 'akuntansi', file: 'knowledge/akuntansi.md', title: 'Knowledge Akuntansi', content: 'AKSARA Phalcon 5 Phoenix' }],
    });
    const richPrompt = chatMod.buildGeneralPurposePrompt({
      message: 'Kenapa tidak bisa eksekusi task di Lantai 2?',
      context: richCtx,
    });
    assert.ok(richPrompt.includes('PENGETAHUAN LENGKAP APLIKASI KANTOR AI'));
    assert.ok(richPrompt.includes('Lt.2=TERKUNCI'));
    assert.ok(richPrompt.includes('Zero Bug Phalcon'));
    assert.ok(richPrompt.includes('knowledge/akuntansi.md'));

    const lockAnswer = await chatMod.processAgentChat({
      message: 'Kenapa tombol eksekusi di Lantai 2 terkunci?',
      activeFloor: 2,
      allowCli: false,
      floorAccess: {
        anyRequired: true,
        floors: {
          '1': { floor: 1, required: true, unlocked: true, operator: 'Budi' },
          '2': { floor: 2, required: true, unlocked: false },
        },
      },
      integrations: {
        amora: { mode: 'rest', configured: true, floors: { '1': { configured: true }, '2': { configured: false } } },
        git: { floors: { '1': { configured: true }, '2': { configured: false } } },
        mcp: { http: { configured: true }, akuntansi: { configured: true } },
        email: { enabled: true, smtpConfigured: true, anyRecipientConfigured: true, toGlobalList: ['lead@pdam.id'] },
      },
    });
    assert.ok(String(lockAnswer.reply).includes('Key Lantai 2 masih terkunci'));
    assert.ok(String(lockAnswer.reply).includes('Setup Awal Wajib'));

    // Uji anomali dengan audit berulang tidak dihitung ganda (hanya hitung audit terbaru per app)
    const { summarizeLatestAnomalies } = (
      await runnerImport(path.join(root, 'src/workflow.ts'), {
        root,
        configFile: false,
        cacheDir: path.join(os.tmpdir(), 'kantor-vite'),
        logLevel: 'error',
      })
    ).module;
    const repeatedAnomalyState = {
      tickets: [],
      anomalies: [
        {
          id: 'ANM-902',
          pdam: 'PDAM Tirta Sukapura',
          appKey: 'inventori',
          summary: '15 temuan',
          count: 15,
          reportedAt: '13:00',
          reportedDate: '27 Desember 2026',
          details: [{ judul: 'Stok Minus', rincian: '15 barang minus', tabel: 'simentor_stok', jumlah: 15, tingkat: 'tinggi' }],
        },
        {
          id: 'ANM-901',
          pdam: 'PDAM Tirta Sukapura',
          appKey: 'inventori',
          summary: '15 temuan',
          count: 15,
          reportedAt: '11:00',
          reportedDate: '27 Desember 2026',
          details: [{ judul: 'Stok Minus', rincian: '15 barang minus', tabel: 'simentor_stok', jumlah: 15, tingkat: 'tinggi' }],
        },
        {
          id: 'ANM-900',
          pdam: 'PDAM Tirta Sukapura',
          appKey: 'inventori',
          summary: '15 temuan',
          count: 15,
          reportedAt: '09:00',
          reportedDate: '27 Desember 2026',
          details: [{ judul: 'Stok Minus', rincian: '15 barang minus', tabel: 'simentor_stok', jumlah: 15, tingkat: 'tinggi' }],
        },
        {
          id: 'ANM-899',
          pdam: 'PDAM Tirta Sukapura',
          appKey: 'akuntansi',
          summary: '2 temuan',
          count: 2,
          reportedAt: '09:00',
          reportedDate: '27 Desember 2026',
          details: [{ judul: 'Selisih Jurnal', rincian: '2 jurnal', tabel: 'mjournal', jumlah: 2, tingkat: 'sedang' }],
        },
      ],
    };
    const sumL1 = summarizeLatestAnomalies(repeatedAnomalyState.anomalies, 1);
    assert.equal(sumL1.totalCount, 15);
    assert.equal(sumL1.latestByApp.length, 1);
    assert.equal(sumL1.auditCountByApp.inventori, 3);
    const anomCtx = chatMod.buildChatContextSummary({
      state: repeatedAnomalyState,
      activeFloor: 1,
    });
    assert.equal(anomCtx.anomalyTotal, 15);
    assert.equal(anomCtx.anomalies.length, 1);
    assert.equal(anomCtx.anomalies[0].auditRuns, 3);
    const anomChatReply = await chatMod.processAgentChat({
      message: 'Tampilkan temuan anomali khususnya pada lantai satu',
      activeFloor: 'all',
      state: repeatedAnomalyState,
      allowCli: false,
    });
    assert.ok(String(anomChatReply.reply).includes('15'));
    assert.ok(!String(anomChatReply.reply).includes('45'));
    assert.ok(String(anomChatReply.reply).includes('3× audit'));
    // Uji GET /api/chat/attachments melayani file chat dan menolak path traversal
    const uploadedBasename = path.basename(chatResUpload.data.attachments[0].localPath);
    const attGetRes = await new Promise((resolve) => {
      const chunks = [];
      const res = {
        statusCode: 200,
        headers: {},
        writeHead(code, hdrs) {
          this.statusCode = code;
          this.headers = hdrs || {};
        },
        end(chunk) {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          resolve({ status: this.statusCode, headers: this.headers, body: Buffer.concat(chunks) });
        },
      };
      chatOfflineHandler(
        {
          method: 'GET',
          url: `/api/chat/attachments?file=${encodeURIComponent(uploadedBasename)}`,
          headers: { host: '127.0.0.1:3001', authorization: 'Bearer tok-chat-int' },
          socket: { remoteAddress: '127.0.0.1' },
        },
        res,
      );
    });
    assert.equal(attGetRes.status, 200);
    assert.ok(attGetRes.body.toString('utf8').includes('Pipa PVC 2 Inch'));
    // Uji POST /api/chat/clear menghapus file unggahan chat di server tanpa menyentuh lampiran task
    const clearChatRes = await new Promise((resolve) => {
      const res = {
        statusCode: 200,
        headers: {},
        body: '',
        writeHead(code, hdrs) {
          this.statusCode = code;
          this.headers = hdrs || {};
        },
        end(chunk) {
          this.body = chunk ? String(chunk) : '';
          resolve({ status: this.statusCode, data: JSON.parse(this.body || '{}') });
        },
      };
      chatOfflineHandler(
        {
          method: 'POST',
          url: '/api/chat/clear',
          headers: { host: '127.0.0.1:3001', authorization: 'Bearer tok-chat-int' },
          socket: { remoteAddress: '127.0.0.1' },
        },
        res,
      );
    });
    assert.equal(clearChatRes.status, 200);
    assert.equal(clearChatRes.data.ok, true);
    assert.ok(clearChatRes.data.deletedCount >= 1);
    assert.equal(fsSync.existsSync(chatResUpload.data.attachments[0].absPath), false);
    // Pastikan prompt general-purpose menyertakan konten file & instruksi membacanya
    const gpFilePrompt = chatMod.buildGeneralPurposePrompt({
      message: 'Hitung total stok semua barang',
      attachments: chatResUpload.data.attachments,
      context: { floorLabel: 'Lantai 1 · Inventori', counts: { todo: 0, inProgress: 0, reviewQa: 0, done: 0 }, todoSamples: [], anomalyTotal: 0 },
    });
    assert.ok(gpFilePrompt.includes('FILE YANG DIUNGGAH PENGGUNA'));
    assert.ok(gpFilePrompt.includes('Pipa PVC 2 Inch'));
    // Uji pembersihan artefak saat hapus task & full reset (cleanupTicketAttachments, clearAllTaskAttachments, removeByTicketIds)
    const { saveUploadedAttachments, cleanupTicketAttachments, clearAllTaskAttachments } = await import(
      pathToFileURL(path.join(root, 'server/attachments.mjs')).href
    );
    const { createAmoraTaskNotifier } = await import(pathToFileURL(path.join(root, 'server/notifications.mjs')).href);
    const tmpCleanDir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'kantor-ai-clean-'));
    try {
      const savedTaskFiles = saveUploadedAttachments(tmpCleanDir, [
        { name: 'lampiran-a.txt', mimeType: 'text/plain', dataBase64: Buffer.from('isi A').toString('base64') },
        { name: 'lampiran-shared.txt', mimeType: 'text/plain', dataBase64: Buffer.from('isi Shared').toString('base64') },
      ]);
      const cacheA = path.join(tmpCleanDir, 'server', 'attachments', 'cache', 'AMR-901');
      fsSync.mkdirSync(cacheA, { recursive: true });
      fsSync.writeFileSync(path.join(cacheA, 'cached.pdf'), 'pdf');
      const tkA = { id: 'AMR-901', attachments: [savedTaskFiles[0], savedTaskFiles[1]] };
      const tkB = { id: 'AMR-902', attachments: [savedTaskFiles[1]] };
      cleanupTicketAttachments(tmpCleanDir, tkA, [tkB]);
      assert.equal(fsSync.existsSync(path.join(tmpCleanDir, savedTaskFiles[0].localPath)), false);
      assert.equal(fsSync.existsSync(cacheA), false);
      // File yang masih dipakai task lain tidak boleh ikut terhapus saat hapus single task
      assert.equal(fsSync.existsSync(path.join(tmpCleanDir, savedTaskFiles[1].localPath)), true);
      // Saat full reset, seluruh sisa file upload & cache terhapus bersih
      const wiped = clearAllTaskAttachments(tmpCleanDir);
      assert.ok(wiped.deletedCount >= 1);
      assert.equal(fsSync.existsSync(path.join(tmpCleanDir, savedTaskFiles[1].localPath)), false);
      // Uji pembersihan alert notifikasi berdasarkan ticketId yang dihapus
      const nTest = createAmoraTaskNotifier();
      nTest.recordNewTasks([
        { id: 'AMR-901', externalId: '901', appKey: 'inventori', title: 'Task A' },
        { id: 'AMR-902', externalId: '902', appKey: 'akuntansi', title: 'Task B' },
      ]);
      assert.equal(nTest.listRecent().length, 2);
      nTest.removeByTicketIds(['AMR-901']);
      assert.equal(nTest.listRecent().length, 1);
      assert.equal(nTest.listRecent()[0].ticketId, 'AMR-902');
    } finally {
      fsSync.rmSync(tmpCleanDir, { recursive: true, force: true });
    }
    n++;
  } finally {
    mailDb?.close();
    if (fsSync.existsSync(tmpMailDir)) fsSync.rmSync(tmpMailDir, { recursive: true, force: true });
  }
}

{
  // Uji evaluateInitialSetup per lantai: checklist wajib Token JWT Amora, Git Push, MCP DB, dan Notifikasi Email
  const S = (await runnerImport(path.join(root, 'src/setupChecklist.ts'), { root, configFile: false, cacheDir: path.join(os.tmpdir(), 'kantor-vite'), logLevel: 'error' })).module;

  const emptyAll = S.evaluateInitialSetup(null, 'all');
  assert.equal(emptyAll.allReady, false);
  assert.equal(emptyAll.doneCount, 0);
  assert.equal(emptyAll.totalCount, 8);
  assert.deepEqual(emptyAll.incompleteFloors.map((f) => f.floor), [1, 2]);
  const emptyF1 = S.evaluateInitialSetup(null, 1);
  assert.equal(emptyF1.totalCount, 4);
  assert.deepEqual(emptyF1.missingItems.map((i) => i.id), ['amora', 'git', 'mcp', 'email']);

  // Jika Lantai 1 sudah lengkap semua, Lantai 1 TIDAK muncul di incompleteFloors -> hanya Lantai 2 yang muncul
  const f1DoneF2Partial = S.evaluateInitialSetup({
    amora: {
      mode: 'rest',
      configured: true,
      floors: {
        '1': { configured: true, tokenMeta: { expired: false } },
        '2': { configured: true, tokenMeta: { expired: true } },
      },
    },
    git: {
      floors: {
        '1': { configured: true },
        '2': { configured: false },
      },
    },
    mcp: {
      http: { configured: true },
      akuntansi: { configured: true },
    },
    email: {
      enabled: true,
      smtpConfigured: true,
      anyRecipientConfigured: true,
      toGlobalList: [],
      toFloor1List: ['inv@pdam.id'],
      toFloor2List: [],
      host: 'smtp.gmail.com',
    },
  }, 'all');
  assert.equal(f1DoneF2Partial.allReady, false);
  assert.deepEqual(f1DoneF2Partial.incompleteFloors.map((f) => f.floor), [2]);
  const f1OnlyCheck = S.evaluateInitialSetup({
    amora: { mode: 'rest', configured: true, floors: { '1': { configured: true, tokenMeta: { expired: false } } } },
    git: { floors: { '1': { configured: true } } },
    mcp: { http: { configured: true } },
    email: { enabled: true, smtpConfigured: true, toGlobalList: [], toFloor1List: ['inv@pdam.id'], toFloor2List: [] },
  }, 1);
  assert.equal(f1OnlyCheck.allReady, true);
  assert.equal(f1OnlyCheck.incompleteFloors.length, 0);
  const f2OnlyCheck = f1DoneF2Partial.incompleteFloors[0];
  assert.equal(f2OnlyCheck.doneCount, 1); // MCP Lt.2 siap; JWT expired + Git kosong + Email Lt.2/Global kosong
  assert.deepEqual(f2OnlyCheck.missingItems.map((i) => i.id), ['amora', 'git', 'email']);
  assert.ok(f2OnlyCheck.missingItems[0].statusText.includes('kedaluwarsa'));

  const fullRestSummary = S.evaluateInitialSetup({
    amora: {
      mode: 'rest',
      configured: true,
      floors: {
        '1': { configured: true, tokenMeta: { expired: false } },
        '2': { configured: true, tokenMeta: { expired: false } },
      },
    },
    git: {
      floors: {
        '1': { configured: true },
        '2': { configured: true },
      },
    },
    mcp: {
      http: { configured: true },
      akuntansi: { configured: true },
    },
    email: {
      enabled: true,
      smtpConfigured: true,
      anyRecipientConfigured: true,
      toGlobalList: ['lead@pdam.id'],
      toFloor1List: [],
      toFloor2List: [],
      host: 'smtp.gmail.com',
    },
  }, 'all');
  assert.equal(fullRestSummary.allReady, true);
  assert.equal(fullRestSummary.doneCount, 8);
  assert.equal(fullRestSummary.incompleteFloors.length, 0);

  const mcpModeSummary = S.evaluateInitialSetup({
    amora: { mode: 'mcp', configured: true },
    git: { floors: { '1': { configured: false }, '2': { configured: false } } },
    mcp: { http: { configured: false }, akuntansi: { configured: false } },
    email: { enabled: false, smtpConfigured: false, anyRecipientConfigured: false },
  }, 1);
  assert.equal(mcpModeSummary.items.find((i) => i.id === 'amora').ok, true);
  assert.equal(mcpModeSummary.doneCount, 1);
  n++;
}

{
  // Uji navigasi 3D Mode CEO (kolisi dinding, melewati pintu ruangan, & naik tangga Lt.1 -> Lt.2)
  const C = (await runnerImport(path.join(root, 'src/ceoWalk.ts'), { root, configFile: false, cacheDir: path.join(os.tmpdir(), 'kantor-vite'), logLevel: 'error' })).module;
  assert.equal(C.ceoFloorAtY(0), 1);
  assert.equal(C.ceoFloorAtY(C.CEO_FLOOR2_Y), 2);
  assert.equal(C.ceoRoomNameAt(-4.5, 0, -5.0), 'Ruang PM & Anomali');
  assert.equal(C.ceoRoomNameAt(-9.0, 0, 1.0), 'Ruang Server');
  assert.equal(C.ceoRoomNameAt(-9.0, C.CEO_FLOOR2_Y, 1.0), 'Ruang Arsip Audit');
  assert.equal(C.ceoRoomNameAt(-8.0, 0, 6.0), 'Mushola');
  assert.equal(C.ceoRoomNameAt(-8.0, C.CEO_FLOOR2_Y, 6.0), 'Rooftop Cafe');
  assert.equal(C.ceoRoomNameAt(11.6, 1.5, 1.0), 'Tangga Lt. 1 ↔ Lt. 2');

  // Tembok solid Ruang PM di x=-6.0, z=-2.7 harus menahan langkah menembus -2.7
  const blockedWall = C.stepCeoPosition({ x: -6.0, y: 0, z: -2.2 }, 0, -0.45);
  assert.ok(blockedWall.z > -2.6);
  // Pintu Ruang PM di x=-3.5 bisa dilewati menuju Ruang PM
  let pmWalk = { x: -3.5, y: 0, z: -2.0 };
  for (let i = 0; i < 6; i++) pmWalk = C.stepCeoPosition(pmWalk, 0, -0.25);
  assert.ok(pmWalk.z < -2.9);
  assert.equal(C.ceoRoomNameAt(pmWalk.x, pmWalk.y, pmWalk.z), 'Ruang PM & Anomali');

  // Naik & turun tangga eksterior sisi timur dengan langkah kecil 60fps (0.04m/langkah) tanpa nyangkut
  let stairUp = { x: 10.6, y: 0, z: 2.7 };
  for (let i = 0; i < 25; i++) stairUp = C.stepCeoPosition(stairUp, 0.04, 0);
  assert.ok(C.isOnExteriorStairs(stairUp.x));
  for (let i = 0; i < 125; i++) stairUp = C.stepCeoPosition(stairUp, 0, -0.04);
  assert.equal(C.ceoFloorAtY(stairUp.y), 2);
  assert.ok(stairUp.y >= C.CEO_FLOOR2_Y - 0.01);
  // Keluar mulus dari bordes atas ke dalam Lantai 2 (langkah 0.04m/frame)
  for (let i = 0; i < 28; i++) stairUp = C.stepCeoPosition(stairUp, -0.04, 0);
  assert.equal(C.isOnExteriorStairs(stairUp.x), false);
  assert.ok(stairUp.x < 10.75);
  assert.equal(C.ceoFloorAtY(stairUp.y), 2);

  // Turun kembali dari Lantai 2 -> tangga -> masuk Lantai 1 (termasuk dari bibir tangga z = 3.25)
  let stairDown = { x: 10.6, y: C.CEO_FLOOR2_Y, z: -1.85 };
  for (let i = 0; i < 25; i++) stairDown = C.stepCeoPosition(stairDown, 0.04, 0);
  assert.ok(C.isOnExteriorStairs(stairDown.x));
  for (let i = 0; i < 130; i++) stairDown = C.stepCeoPosition(stairDown, 0, 0.04);
  assert.equal(C.ceoFloorAtY(stairDown.y), 1);
  for (let i = 0; i < 28; i++) stairDown = C.stepCeoPosition(stairDown, -0.04, 0);
  assert.equal(C.isOnExteriorStairs(stairDown.x), false);
  assert.ok(stairDown.x < 10.75);
  assert.equal(C.ceoFloorAtY(stairDown.y), 1);

  // Pastikan seluruh pintu ruangan bebas dilewati (Meeting, Server/Arsip, Koridor Selatan, Mushola/Rooftop, Pantry)
  const testPass = (start, dx, dz, steps, expectedRoom) => {
    let p = { ...start };
    for (let i = 0; i < steps; i++) p = C.stepCeoPosition(p, dx, dz);
    assert.equal(C.ceoRoomNameAt(p.x, p.y, p.z), expectedRoom);
  };
  testPass({ x: 4.85, y: 0, z: -2.0 }, 0, -0.05, 30, 'Ruang Meeting');
  testPass({ x: -6.5, y: 0, z: 2.2 }, -0.05, 0, 30, 'Ruang Server');
  testPass({ x: -6.5, y: C.CEO_FLOOR2_Y, z: 2.2 }, -0.05, 0, 30, 'Ruang Arsip Audit');
  testPass({ x: 3.55, y: 0, z: 2.8 }, 0, 0.05, 30, 'Dapur & Pantry');
  testPass({ x: 3.55, y: 0, z: 4.3 }, -0.05, 0, 30, 'Santai & Lounge');
  testPass({ x: -4.2, y: 0, z: 4.5 }, -0.05, 0, 30, 'Mushola');
  testPass({ x: -4.2, y: C.CEO_FLOOR2_Y, z: 4.5 }, -0.05, 0, 30, 'Rooftop Cafe');
  testPass({ x: 2.2, y: 0, z: 4.5 }, 0.05, 0, 30, 'Dapur & Pantry');

  // Kursi/meja duduk CEO mencakup seluruh 10 meja agen & seluruh meja rapat/cafe/pantry/rooftop/lounge
  const ceoTestDesks = O.officeDesks(1, '09:00');
  const seats = C.buildAllCeoSeats(ceoTestDesks);
  assert.ok(seats.filter((s) => Boolean(s.deskKey)).length === ceoTestDesks.length);
  assert.equal(seats.filter((s) => s.label === 'Meja Cafe Bar' && s.yOffset === 0.18).length, 5);
  assert.ok(seats.some((s) => s.id === 'pm_piano_1' && s.floor === 1));
  assert.ok(seats.some((s) => s.id === 'lounge_1_5' && s.yOffset === -0.16));
  assert.ok(seats.some((s) => s.label === 'Meja Meeting Lt. 1' && s.floor === 1 && s.yOffset === -0.02));
  assert.ok(seats.some((s) => s.label === 'Meja Meeting Bundar' && s.floor === 2));
  assert.ok(seats.some((s) => s.label === 'Meja Bistro Pantry' && s.floor === 2));
  assert.ok(seats.some((s) => s.label === 'Meja Rooftop Cafe' && s.floor === 2));
  assert.ok(seats.some((s) => s.label === 'Meja Game Lounge' && s.floor === 1));
  assert.ok(seats.some((s) => s.label === 'Meja Executive Lounge' && s.floor === 2));
  const nearPmSeat = C.nearestCeoSeat(seats, -4.6, 1, -5.0);
  assert.ok(nearPmSeat && nearPmSeat.deskKey === 'pm' && Math.abs(nearPmSeat.x - (-4.5)) < 0.05);

  // Kolisi benda/furnitur solid pada Lt. 1 & Lt. 2 (CEO tidak menembus meja kerja, rapat, bar, bistro, rak server, sofa)
  const blkDesk = C.stepCeoPosition({ x: -3.8, y: 0, z: 1.05 }, 0, -0.35);
  assert.ok(blkDesk.z > 0.72); // Menabrak sisi selatan meja Developer
  const blkMeet1 = C.stepCeoPosition({ x: 5.0, y: 0, z: -4.4 }, 0, -0.4);
  assert.ok(blkMeet1.z > -4.72); // Menabrak meja rapat oak Lt.1
  const blkMeet2 = C.stepCeoPosition({ x: 3.2, y: C.CEO_FLOOR2_Y, z: -3.8 }, 0, -0.4);
  assert.ok(blkMeet2.z > -4.12); // Menabrak meja bundar Lt.2
  const blkCafe = C.stepCeoPosition({ x: 7.1, y: 0, z: 6.72 }, 0, -0.4);
  assert.ok(blkCafe.z > 6.42); // Menabrak island Cafe Bar Lt.1
  const blkServer = C.stepCeoPosition({ x: -9.8, y: 0, z: 0.6 }, -0.4, 0);
  assert.ok(blkServer.x > -10.2); // Menabrak rak server Lt.1
  const blkSofa = C.stepCeoPosition({ x: 1.45, y: 0, z: 7.0 }, 0.4, 0);
  assert.ok(blkSofa.x < 1.75); // Menabrak sofa panjang lounge

  // Kursi-kursi di seluruh lantai juga solid dan tidak dapat ditembus CEO maupun aktor
  assert.equal(C.isWalkableForFloor(-3.8, 1, 1.02, 0.24), false); // Kursi Developer
  assert.equal(C.isWalkableForFloor(-4.5, 1, -5.2, 0.24), false); // Kursi Tamu PM
  assert.equal(C.isWalkableForFloor(2.8, 1, -5.5, 0.24), false); // Kursi Meeting Lt.1
  assert.equal(C.isWalkableForFloor(7.08, 1, 6.74, 0.24), false); // Bar stool Cafe Lt.1
  assert.equal(C.isWalkableForFloor(7.2, 2, 7.05, 0.24), false); // Kursi Bistro Pantry Lt.2
  assert.equal(C.isWalkableForFloor(-9.25, 2, 5.55, 0.24), false); // Kursi Rooftop Cafe Lt.2
  assert.equal(C.isWalkableForFloor(-7.75, 2, 0.25, 0.24), false); // Kursi Scanner Arsip Lt.2
  const blkDevChair = C.stepCeoPosition({ x: -3.8, y: 0, z: 1.65 }, 0, -0.4);
  assert.ok(blkDevChair.z > 1.32); // CEO tertahan oleh kursi Developer

  // CEO tidak menembus aktor yang sedang berada pada lantai yang sama
  const ceoBlockedByActor = C.stepCeoPosition({ x: 3.55, y: 0, z: 2.15 }, 0, -0.45, [{ x: 3.55, z: 1.45 }]);
  assert.ok(ceoBlockedByActor.z >= 1.98); // Tertahan minimal CEO_RADIUS + 0.26 = 0.54m di depan aktor

  // Semua kursi dari buildAllCeoSeats memiliki posisi keluar stepOutOfSeat yang bebas kolisi
  for (const s of seats) {
    const out = C.stepOutOfSeat(s);
    assert.ok(C.isWalkableForFloor(out.x, s.floor, out.z, C.CEO_RADIUS), `stepOutOfSeat gagal untuk ${s.id}`);
  }

  // Jalur A* aktor antar-ruangan bebas dari dinding, kursi, maupun benda solid (Lt.1 & Lt.2)
  const pathF1 = C.findWalkableFloorPath(-4.95, -6.92, 6.38, 6.7, 1);
  assert.ok(pathF1.length >= 4);
  for (let i = 1; i < pathF1.length - 1; i++) {
    assert.ok(C.isWalkableForFloor(pathF1[i][0], 1, pathF1[i][1], 0.2), `titik jalur Lt.1 ${i} menabrak benda`);
  }
  const pathF2 = C.findWalkableFloorPath(-4.95, -6.92, -8.09, 5.55, 2);
  assert.ok(pathF2.length >= 4);
  for (let i = 1; i < pathF2.length - 1; i++) {
    assert.ok(C.isWalkableForFloor(pathF2[i][0], 2, pathF2[i][1], 0.2), `titik jalur Lt.2 ${i} menabrak benda`);
  }

  // Di Lantai 2 di luar bordes tidak boleh jatuh keluar sisi timur (x=10.6, z=5.0 tertahan)
  const f2Edge = C.stepCeoPosition({ x: 10.6, y: C.CEO_FLOOR2_Y, z: 5.0 }, 0.3, 0);
  assert.ok(f2Edge.x <= 10.75);
  n++;
}

await t('wajib lampirkan query SQL (dbQuery) untuk task yang berhubungan dengan database', async () => {
  // 1. Deskripsi saja bukan statement SQL executable
  assert.equal(W.looksLikeSqlStatements('tabel baru simentor_bon & simentor_bon_detail (perlu migrasi/pembuatan tabel di DB)'), false);
  const sampleSql = [
    'CREATE TABLE IF NOT EXISTS simentor_bon (',
    '  id INT AUTO_INCREMENT PRIMARY KEY,',
    '  id_cabang INT NOT NULL,',
    '  tanggal DATE NOT NULL,',
    '  keterangan TEXT NULL,',
    '  status_ambil TINYINT(1) NOT NULL DEFAULT 0',
    ') ENGINE=InnoDB;',
    '',
    'CREATE TABLE IF NOT EXISTS simentor_bon_detail (',
    '  id INT AUTO_INCREMENT PRIMARY KEY,',
    '  id_bon INT NOT NULL,',
    '  id_barang INT NOT NULL,',
    '  qty DECIMAL(12,2) NOT NULL DEFAULT 0',
    ') ENGINE=InnoDB;',
  ].join('\n');
  assert.equal(W.looksLikeSqlStatements(sampleSql), true);
  assert.equal(W.looksLikeSqlStatements('SELECT * FROM simentor_bon'), false);

  // 2. Deteksi kebutuhan migrasi DB dari judul / klarifikasi / bagian DB laporan
  const needFromProse = W.detectDbMigrationNeed({
    title: '(BON) Module baru — Klarifikasi: dibuat tabel baru simentor_bon',
    summary: 'Ringkasan: Tambah BON | DB: tabel baru simentor_bon & simentor_bon_detail (perlu migrasi/pembuatan tabel di DB)',
  });
  assert.equal(needFromProse.required, true);

  const noNeed = W.detectDbMigrationNeed({
    title: 'Ubah label tombol simpan pada form BON',
    summary: 'Ringkasan: Ubah label tombol | DB: tanpa perubahan skema DB',
  });
  assert.equal(noNeed.required, false);

  // 3. Prompt Fast-Track dan Standar Lengkap wajib menginstruksikan dbQuery
  const dbTicket = {
    id: 'AMR-124',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'request',
    title: '(BON) Module pengingat BKP — Klarifikasi: dibuat tabel baru simentor_bon & simentor_bon_detail',
    stage: 'intake_pm',
  };
  assert.equal(classifyExecutionProfile(dbTicket, 'auto'), 'full');
  const fastPromptDb = buildExecutionPrompt(dbTicket, 'http://127.0.0.1:3001', root, { profile: 'fast' });
  const fullPromptDb = buildExecutionPrompt(dbTicket, 'http://127.0.0.1:3001', root, { profile: 'full' });
  assert.ok(fastPromptDb.includes('"dbQuery"'));
  assert.ok(fullPromptDb.includes('"dbQuery"'));

  // 4. advanceSimulation menyimpan dbQuery, menandai requiresDbWrite saat done, & parseReportSections mengurai bersih
  let dbSim = W.createTicket(W.createInitialSimState(), {
    source: 'amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'request',
    title: dbTicket.title,
    time: '10:15',
  });
  const tid = dbSim.tickets[0].id;
  dbSim = W.advanceSimulation(dbSim, {
    ticketId: tid,
    toStage: 'done',
    summary: `Ringkasan: Tambah modul BON | Branch: feat/${tid.toLowerCase()}-inventori (commit abc1234) | File: app/Modules/Defaults/Pengeluaran/Bon/BonModel.php (Model header) | DB: tabel baru simentor_bon & simentor_bon_detail | QA: php -l OK`,
    dbQuery: sampleSql,
    time: '10:18',
  });
  assert.equal(dbSim.tickets[0].stage, 'done');
  assert.equal(dbSim.tickets[0].requiresDbWrite, true);
  assert.equal(dbSim.tickets[0].dbAdjustedByUser, false);
  assert.ok(dbSim.tickets[0].dbQuery.includes('CREATE TABLE IF NOT EXISTS simentor_bon_detail'));
  const rep = W.parseReportSections(dbSim.tickets[0].reportSummary, dbSim.tickets[0]);
  assert.ok(rep.dbQuery && rep.dbQuery.includes('CREATE TABLE IF NOT EXISTS simentor_bon'));
  assert.equal(rep.files.length, 1);

  dbSim = W.confirmDbAdjusted(dbSim, undefined, '10:25', tid);
  assert.equal(dbSim.tickets[0].dbAdjustedByUser, true);

  // 5. Email task selesai ikut melampirkan query SQL
  const { buildTaskCompletedEmailMessage } = await import('../server/mailer.mjs');
  const mailMsg = buildTaskCompletedEmailMessage({
    ticket: dbSim.tickets[0],
    dateLabel: '29 Des 2026',
    timeLabel: '10:18',
  });
  assert.ok(mailMsg.text.includes('CREATE TABLE IF NOT EXISTS simentor_bon_detail'));
  assert.ok(mailMsg.html.includes('Query SQL Database (Eksekusi Manual'));

  // 6. Uji endpoint /api/advance menolak toStage=done untuk task DB tanpa SQL lalu menerima setelah dbQuery diisi
  const fsSync = await import('node:fs');
  const { createAppDatabase: createTmpDb } = await import('../server/storage.mjs');
  const { createAiSettingsStore: createTmpAi } = await import('../server/ai-settings.mjs');
  const { createApiHandler } = await import('../server/index.mjs');
  const tmpDir = path.join(os.tmpdir(), `kantor-dbquery-${Date.now()}`);
  fsSync.mkdirSync(tmpDir, { recursive: true });
  const tmpDb = createTmpDb(root, { dbPath: path.join(tmpDir, 'test.db') });
  const tmpAi = createTmpAi(tmpDir, { db: tmpDb });
  const handler = createApiHandler({
    db: tmpDb,
    internalToken: 'tok-dbquery-int',
    aiStore: tmpAi,
  });
  const invokeDbApi = (method, reqPath, bodyObj = null) =>
    new Promise((resolve) => {
      const res = {
        statusCode: 200,
        headers: {},
        body: '',
        writeHead(code, hdrs) {
          this.statusCode = code;
          this.headers = hdrs || {};
        },
        end(chunk) {
          this.body = chunk ? String(chunk) : '';
          resolve({ status: this.statusCode, data: JSON.parse(this.body || '{}') });
        },
      };
      handler(
        {
          method,
          url: reqPath,
          headers: { host: '127.0.0.1:3001', authorization: 'Bearer tok-dbquery-int' },
          socket: { remoteAddress: '127.0.0.1' },
          ...(bodyObj !== null ? { __rawBody: JSON.stringify(bodyObj) } : {}),
        },
        res,
      );
    });
  try {
    const mk = await invokeDbApi('POST', '/api/tickets', {
      appKey: 'inventori',
      pdam: 'PDAM Tirta Sukapura',
      kind: 'request',
      title: 'Buat tabel baru simentor_bon dan simentor_bon_detail untuk modul BON',
    });
    assert.equal(mk.status, 201);
    const apiTid = mk.data.state.tickets[0].id;

    // Tanpa dbQuery -> 400
    const badDone = await invokeDbApi('POST', '/api/advance', {
      ticketId: apiTid,
      toStage: 'done',
      summary: 'Ringkasan: Tambah BON | DB: tabel baru simentor_bon & simentor_bon_detail (perlu migrasi/pembuatan tabel di DB) | QA: OK',
    });
    assert.equal(badDone.status, 400);
    assert.equal(badDone.data.requiresDbQuery, true);

    // Dengan dbQuery -> 200
    const okDone = await invokeDbApi('POST', '/api/advance', {
      ticketId: apiTid,
      toStage: 'done',
      summary: 'Ringkasan: Tambah BON | DB: tabel baru simentor_bon & simentor_bon_detail (query SQL terlampir) | QA: OK',
      dbQuery: sampleSql,
    });
    assert.equal(okDone.status, 200);
    const doneTk = okDone.data.state.tickets.find((t) => t.id === apiTid);
    assert.equal(doneTk.stage, 'done');
    assert.ok(doneTk.dbQuery.includes('simentor_bon_detail'));

    const adjRes = await invokeDbApi('POST', '/api/tickets/db-adjusted', { ticketId: apiTid });
    assert.equal(adjRes.status, 200);
    assert.equal(adjRes.data.state.tickets.find((t) => t.id === apiTid).dbAdjustedByUser, true);

    // 7. Module baru wajib menyertakan INSERT INTO system_menu & system_menu_otorisasi selain tabel baru
    assert.equal(W.hasSystemMenuAndAuthSql(sampleSql), false);
    const fullModuleSql = `${sampleSql}\n\nINSERT INTO system_menu (nama_menu, jenis, parent_menu, link_menu, icon, urutan, is_aktif, is_tampil, keterangan) VALUES ('BON Pengingat BKP', 0, 4, 'panel/pengeluaran/bon', 'clipboard', 99, 1, 1, 'BON');\nINSERT INTO system_menu_otorisasi (id_menu, id_role, hak_input, hak_ubah, hak_hapus, hak_cetak, hak_verifikasi, hak_unverifikasi) VALUES (LAST_INSERT_ID(), 1, 1, 1, 1, 1, 1, 0);`;
    assert.equal(W.hasSystemMenuAndAuthSql(fullModuleSql), true);

    const mkMod = await invokeDbApi('POST', '/api/tickets', {
      appKey: 'inventori',
      pdam: 'PDAM Tirta Sukapura',
      kind: 'request',
      title: '(BON) Penambahan module baru pengingat BKP — dibuat tabel baru simentor_bon & simentor_bon_detail',
    });
    assert.equal(mkMod.status, 201);
    const modTid = mkMod.data.state.tickets[0].id;

    // Module baru hanya dengan CREATE TABLE tanpa system_menu & system_menu_otorisasi -> 400
    const missingMenuDone = await invokeDbApi('POST', '/api/advance', {
      ticketId: modTid,
      toStage: 'done',
      summary: 'Ringkasan: Tambah module BON | DB: tabel baru simentor_bon & simentor_bon_detail | QA: OK',
      dbQuery: sampleSql,
    });
    assert.equal(missingMenuDone.status, 400);
    assert.equal(missingMenuDone.data.requiresMenuSql, true);

    // Module baru dengan CREATE TABLE + system_menu + system_menu_otorisasi -> 200
    const okModDone = await invokeDbApi('POST', '/api/advance', {
      ticketId: modTid,
      toStage: 'done',
      summary: 'Ringkasan: Tambah module BON | DB: tabel baru simentor_bon, simentor_bon_detail, system_menu & system_menu_otorisasi | QA: OK',
      dbQuery: fullModuleSql,
    });
    assert.equal(okModDone.status, 200);
    const doneModTk = okModDone.data.state.tickets.find((t) => t.id === modTid);
    assert.ok(doneModTk.dbQuery.includes('system_menu'));
    assert.ok(doneModTk.dbQuery.includes('system_menu_otorisasi'));

    // 8. Task yang sudah selesai (done) dapat ditambah prompt lanjutan (revisi) & dieksekusi ulang
    const revRes = await invokeDbApi('POST', '/api/tickets/clarify', {
      ticketId: modTid,
      clarification: 'Ubah warna tombol Flag BKP menjadi hijau dan aktifkan filter Belum Dibuat BKP default',
    });
    assert.equal(revRes.status, 200);
    const revTk = revRes.data.state.tickets.find((t) => t.id === modTid);
    assert.equal(revTk.stage, 'intake_pm');
    assert.equal(revTk.devBranch, doneModTk.devBranch);
    assert.equal(revTk.clarifications.at(-1).kind, 'followup');
    assert.ok(revTk.title.includes('Ubah warna tombol Flag BKP menjadi hijau'));

    const revPrompt = buildExecutionPrompt(revTk, 'http://127.0.0.1:3001', root, { profile: 'full' });
    assert.ok(revPrompt.includes('REVISI / PROMPT LANJUTAN USER SETELAH TASK SELESAI'));
    assert.ok(revPrompt.includes('Ubah warna tombol Flag BKP menjadi hijau'));

    // Revisi UI saja setelah task sebelumnya sudah punya dbQuery -> tetap 200 meski tanpa mengulang SQL
    const revDone = await invokeDbApi('POST', '/api/advance', {
      ticketId: modTid,
      toStage: 'done',
      summary: 'Ringkasan: Update warna tombol Flag BKP & default filter | DB: tanpa perubahan skema DB | QA: OK',
    });
    assert.equal(revDone.status, 200);
    const revDoneTk = revDone.data.state.tickets.find((t) => t.id === modTid);
    assert.equal(revDoneTk.stage, 'done');
    assert.ok(revDoneTk.dbQuery.includes('system_menu'));
  } finally {
    try {
      tmpDb.close?.();
      fsSync.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* abaikan cleanup temp */
    }
  }
});

await t('task Amora yang diedit di aplikasi Amora otomatis tersinkron ke Kantor AI', async () => {
  const { syncAndImportAmoraTasks } = await import('../server/index.mjs');
  const { createAppDatabase: createSyncDb } = await import('../server/storage.mjs');
  const { createWorkflowStore: createSyncStore } = await import('../server/store.mjs');
  const fsSync = await import('node:fs');
  const tmpSyncDir = path.join(os.tmpdir(), `kantor-amora-edit-${Date.now()}`);
  fsSync.mkdirSync(tmpSyncDir, { recursive: true });
  const syncDb = createSyncDb(root, { dbPath: path.join(tmpSyncDir, 'sync.db') });
  const syncStore = createSyncStore(root, { db: syncDb, stateFile: path.join(tmpSyncDir, 'state.json') });

  let remoteTask = {
    externalId: '5501',
    source: 'amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'request',
    title: 'Laporan Mutasi Lama — Deskripsi awal',
    description: 'Deskripsi awal',
    stage: 'intake_pm',
    deadline: '2026-12-30',
    categories: ['Laporan'],
    assignees: ['Andi'],
    checklist: [{ id: 'c1', text: 'Cek A', done: false }],
    attachments: [{ id: 'a1', name: 'lampiran-1.png', url: 'https://amora.test/a1.png', source: 'amora_comment' }],
    amoraComments: [],
    reporter: 'Internal Amora',
  };

  const mockSyncFn = async () => ({
    ok: true,
    mode: 'rest',
    querySource: 'rest_board',
    configuredFloors: [1],
    unconfiguredFloors: [],
    restValidIds: new Set(['5501']),
    restOutOfScopeIds: new Set(),
    tasks: [{ ...remoteTask }],
  });

  try {
    // 1. Task baru masuk dari Amora
    const first = await syncAndImportAmoraTasks(syncStore, { AMORA_MODE: 'rest' }, { db: syncDb, rootDir: tmpSyncDir, syncFn: mockSyncFn, amoraNotifier: null });
    assert.equal(first.imported, 1);
    const localBefore = syncStore.get().tickets.find((x) => x.externalId === '5501');
    assert.equal(localBefore.title, 'Laporan Mutasi Lama — Deskripsi awal');
    assert.equal(localBefore.kind, 'request');

    // 2. Task diedit di Amora (judul, deskripsi, jenis urgent, deadline, kategori, assignees, checklist, status)
    remoteTask = {
      ...remoteTask,
      kind: 'error',
      title: 'Laporan Mutasi Baru Revisi — Deskripsi diedit dari Amora',
      description: 'Deskripsi diedit dari Amora',
      stage: 'qa_test',
      deadline: '2027-01-05',
      categories: ['Laporan', 'Urgent'],
      assignees: ['Andi', 'Budi'],
      checklist: [
        { id: 'c1', text: 'Cek A', done: true },
        { id: 'c2', text: 'Cek B tambahan', done: false },
      ],
    };
    const second = await syncAndImportAmoraTasks(syncStore, { AMORA_MODE: 'rest' }, { db: syncDb, rootDir: tmpSyncDir, syncFn: mockSyncFn, amoraNotifier: null });
    assert.equal(second.imported, 0);
    assert.equal(second.updated, 1);
    assert.equal(syncStore.get().tickets.length, 1);

    const localAfter = syncStore.get().tickets.find((x) => x.externalId === '5501');
    assert.equal(localAfter.id, localBefore.id);
    assert.equal(localAfter.title, 'Laporan Mutasi Baru Revisi — Deskripsi diedit dari Amora');
    assert.equal(localAfter.description, 'Deskripsi diedit dari Amora');
    assert.equal(localAfter.kind, 'error');
    assert.equal(localAfter.deadline, '2027-01-05');
    assert.deepEqual(localAfter.categories, ['Laporan', 'Urgent']);
    assert.deepEqual(localAfter.assignees, ['Andi', 'Budi']);
    assert.equal(localAfter.checklist.length, 2);
    assert.equal(localAfter.checklist[0].done, true);
    assert.equal(localAfter.stage, 'qa_test');

    // 3. Jika task sudah punya klarifikasi/revisi lokal lalu judul Amora diedit lagi, keduanya tetap terhubung
    syncStore.clarify({ ticketId: localAfter.id, clarification: 'khusus gudang pusat' });
    remoteTask = {
      ...remoteTask,
      title: 'Laporan Mutasi Final V2',
      description: undefined,
      deadline: undefined,
    };
    const third = await syncAndImportAmoraTasks(syncStore, { AMORA_MODE: 'rest' }, { db: syncDb, rootDir: tmpSyncDir, syncFn: mockSyncFn, amoraNotifier: null });
    assert.equal(third.updated, 1);
    const localThird = syncStore.get().tickets.find((x) => x.externalId === '5501');
    assert.equal(localThird.originalTitle, 'Laporan Mutasi Final V2');
    assert.equal(localThird.title, 'Laporan Mutasi Final V2 — Klarifikasi: khusus gudang pusat');
    assert.equal(localThird.description, undefined);
    assert.equal(localThird.deadline, undefined);
  } finally {
    try {
      syncDb.close?.();
      fsSync.rmSync(tmpSyncDir, { recursive: true, force: true });
    } catch {
      /* abaikan */
    }
  }
});
await (async () => { // Rustrak Observability test
  const R = await import(pathToFileURL(path.join(root, 'server/rustrak.mjs')).href);
  const E = await import(pathToFileURL(path.join(root, 'server/executor.mjs')).href);

  // 1. Replay summarizer: non-password visible, password masked, MouseMove/CSS dibuang, <= 60 baris
  const fakeEvents = [
    { type: 4, timestamp: 1000, data: { href: 'https://sukapura.erpsystempdam.com/akuntansi/panel/dhhd', width: 1440, height: 900 } },
    {
      type: 2,
      timestamp: 1010,
      data: {
        node: {
          id: 1, tagName: 'div', attributes: {}, childNodes: [
            { id: 10, tagName: 'input', attributes: { name: 'kode_voucher', id: 'kode_voucher', type: 'text' } },
            { id: 11, tagName: 'input', attributes: { name: 'user_password', id: 'pwd', type: 'password' } },
            { id: 12, tagName: 'button', attributes: { id: 'btn-simpan', class: 'btn btn-primary' }, childNodes: [{ id: 13, type: 3, textContent: 'Simpan DHHD' }] },
            { id: 14, tagName: 'div', attributes: { class: 'notyf__message' }, childNodes: [{ id: 15, type: 3, textContent: 'Terjadi kesalahan sistem: SQLSTATE[42000] parameter SP tidak cocok' }] },
          ],
        },
      },
    },
    { type: 3, timestamp: 1500, data: { source: 1, positions: [{ x: 10, y: 20 }] } }, // MouseMove -> dibuang
    { type: 3, timestamp: 1600, data: { source: 15, adds: [] } }, // CSS -> dibuang
    { type: 3, timestamp: 2000, data: { source: 5, id: 10, text: 'DHHD-2026-001' } },
    { type: 3, timestamp: 2500, data: { source: 5, id: 11, text: 'Rahasia123!' } },
    { type: 3, timestamp: 3000, data: { source: 2, id: 12 } },
    { type: 3, timestamp: 3400, data: { source: 2, id: 12 } }, // klik berulang digabung x2
  ];
  const summary = R.summarizeRrwebEvents(fakeEvents, 'rep_20270102_abc');
  assert.ok(summary.includes('REPLAY rep_20270102_abc'));
  assert.ok(summary.includes('DHHD-2026-001'), 'Input non-password harus terlihat jelas');
  assert.ok(!summary.includes('Rahasia123!'), 'Password wajib disensor');
  assert.ok(summary.includes('[disensor]'));
  assert.ok(summary.includes('x2'), 'Klik berulang harus digabung');
  assert.ok(summary.includes('SQLSTATE[42000]'));
  assert.ok(summary.split('\n').length <= 60, 'Ringkasan replay maksimal 60 baris');

  // 2. Anomali membaca isu Rustrak -> lapor ke PM (handoff 3D anomali_ak -> pm_ak) & korelasi request_id
  let s = W.createInitialSimState();
  const r1 = W.reportRustrakBugToPm(s, {
    externalId: 'RST-1-42',
    appKey: 'akuntansi',
    title: '[Lapor User] TransJurnal/Dhhd: Simpan DHHD error 500',
    observability: {
      provider: 'rustrak',
      projectId: 1,
      issueId: '42',
      requestId: 'rep_20270102_abc',
      reportType: 'user_report',
      operator: 'budi_akuntansi',
      userReport: 'Pas klik simpan DHHD muncul error 500',
      replayUrl: 'https://replay.aurora-ai-rnd.web.id/player?id=rep_20270102_abc',
      replayAvailable: true,
      replaySummary: summary,
      rustrakUrl: 'https://rustrak.aurora-ai-rnd.web.id/projects/1/issues/42',
    },
    time: '09:15',
  });
  assert.equal(r1.action, 'created');
  assert.equal(r1.ticket.source, 'rustrak');
  assert.equal(r1.ticket.stage, 'intake_pm');
  assert.equal(r1.state.handoff?.from, 'anomali_ak');
  assert.equal(r1.state.handoff?.to, 'pm_ak');
  assert.equal(r1.state.anomalies[0].source, 'rustrak');
  assert.equal(r1.state.anomalies[0].ticketId, r1.ticket.id);

  // Korelasi Backend /2 dengan request_id identik -> digabung ke tiket yang sama (bukan duplikat)
  const r2 = W.reportRustrakBugToPm(r1.state, {
    externalId: 'RST-2-99',
    appKey: 'akuntansi',
    title: '[PHP 500] TransJurnal/Dhhd :: saveDataOrUpdate: DatabaseSPException',
    observability: {
      provider: 'rustrak',
      projectId: 2,
      issueId: '99',
      requestId: 'rep_20270102_abc',
      reportType: 'php_error',
      moduleAction: 'TransJurnal/Dhhd :: saveDataOrUpdate',
      stacktrace: 'DatabaseSPException at app/Modules/Defaults/TransJurnal/Dhhd/Controller.php:142',
      rustrakUrl: 'https://rustrak.aurora-ai-rnd.web.id/projects/2/issues/99',
    },
    time: '09:15',
  });
  assert.equal(r2.action, 'merged');
  assert.equal(r2.state.tickets.length, 1, 'Frontend /1 + Backend /2 dengan request_id sama wajib jadi 1 tiket');
  assert.equal(r2.ticket.id, r1.ticket.id);
  assert.deepEqual(r2.ticket.observability.correlatedProjectIds.sort(), [1, 2]);
  assert.ok(r2.ticket.observability.replaySummary.includes('DHHD-2026-001'));
  assert.ok(r2.ticket.observability.stacktrace.includes('Dhhd/Controller.php:142'));

  // 3. Executor prompt menyuntikkan ringkasan replay & guardrail, branch fix/rustrak-..., dan bisa dihapus lokal
  const prompt = E.buildExecutionPrompt(r2.ticket, 'http://127.0.0.1:3001', root);
  assert.ok(prompt.includes('LAPORAN BUG OBSERVABILITY'));
  assert.ok(prompt.includes('fix/rustrak-'));
  assert.ok(prompt.includes('DHHD-2026-001'));
  assert.ok(prompt.includes('SentryBootstrap::captureException'));
  const delOut = W.deleteManualTicket(r2.state, r2.ticket.id, '09:20');
  assert.equal(delOut.deleted, true, 'Tiket Rustrak harus bisa dihapus/diabaikan secara lokal');
  n++;
})();
await (async () => { // Multi-Engine AI (Claude CLI, OpenAI-Compat / CipRouter, & Per-Floor Override) test
  const A = await import(pathToFileURL(path.join(root, 'server/accounts.mjs')).href);
  const E = await import(pathToFileURL(path.join(root, 'server/executor.mjs')).href);
  const OA = await import(pathToFileURL(path.join(root, 'server/openai-agent.mjs')).href);
  const fsMod = await import('node:fs');

  // 1. Per-floor override: Lt.2 memilih OpenAI-Compat CipRouter walau agy belum login; Lt.1 tetap Antigravity
  const pool = [
    A.normalizeAccountRecord({ id: 'agy-1', label: 'Google Febri', kind: 'antigravity_oauth', email: 'febri@pdam.test' }),
    A.normalizeAccountRecord({ id: 'ciprouter', label: 'CipRouter (Hermes VPS)', kind: 'openai_compat', baseUrl: 'https://ciprouter.com/v1', preferredModel: 'deepseek-v4.1-flash-1017-uncen', hasSecret: true }),
    A.normalizeAccountRecord({ id: 'claude-1', label: 'Claude Code CLI', kind: 'claude_cli', preferredModel: 'claude-sonnet-4-5', hasSecret: true }),
  ];
  const selLt2 = A.selectBestExecutionCandidate({
    accounts: pool,
    activeAccountId: 'agy-1',
    cachedAccount: { signedIn: false },
    floorOverride: { accountId: 'ciprouter', model: '' },
    readSecret: (id) => (id === 'ciprouter' ? 'sk-cip-test' : ''),
  });
  assert.equal(selLt2.ok, true);
  assert.equal(selLt2.target.kind, 'openai_compat');
  assert.equal(selLt2.target.baseUrl, 'https://ciprouter.com/v1');
  assert.equal(selLt2.target.model, 'deepseek-v4.1-flash-1017-uncen');
  assert.equal(selLt2.target.apiKey, 'sk-cip-test');

  // 2. Claude Code CLI spawn args
  const claudeCfg = E.buildClaudeSpawnConfig({ prompt: 'Fix bug #1', app: W.findApp('akuntansi'), model: 'claude-sonnet-4-5' });
  assert.ok(claudeCfg.args.includes('-p'));
  assert.ok(claudeCfg.args.includes('stream-json'));
  assert.ok(claudeCfg.args.includes('--dangerously-skip-permissions'));
  assert.ok(claudeCfg.args.includes('claude-sonnet-4-5'));

  // 3. Sandboxed coding tools (read_file, edit_file, path-jail, .env guard, git push guard)
  const tmpWs = fsMod.mkdtempSync(path.join(os.tmpdir(), 'kantor-oa-'));
  try {
    fsMod.writeFileSync(path.join(tmpWs, 'demo.php'), '<?php\necho "halo";\n');
    fsMod.writeFileSync(path.join(tmpWs, '.env'), 'SECRET=123\n');
    const rOk = await OA.executeAgentTool('read_file', { path: 'demo.php' }, { cwd: tmpWs });
    assert.equal(rOk.ok, true);
    assert.ok(rOk.content.includes('echo "halo"'));
    const rEnv = await OA.executeAgentTool('read_file', { path: '.env' }, { cwd: tmpWs });
    assert.equal(rEnv.ok, false, '.env wajib diblokir');
    const eOk = await OA.executeAgentTool('edit_file', { path: 'demo.php', old_string: 'echo "halo";', new_string: 'echo "fixed";' }, { cwd: tmpWs });
    assert.equal(eOk.ok, true);
    assert.ok(fsMod.readFileSync(path.join(tmpWs, 'demo.php'), 'utf8').includes('echo "fixed";'));
    const badCmd = await OA.executeAgentTool('run_shell', { command: 'git push origin main' }, { cwd: tmpWs });
    assert.equal(badCmd.ok, false, 'git push wajib diblokir guardrail');
  } finally {
    fsMod.rmSync(tmpWs, { recursive: true, force: true });
  }
  n++;
})();
await (async () => { // Hermes-Parity Providers Manager (Paste Import, Key Pool 429 Rotation, Fallback Chain, Duplicate, Export/Import) test
  const P = await import(pathToFileURL(path.join(root, 'server/providers.mjs')).href);
  const A = await import(pathToFileURL(path.join(root, 'server/accounts.mjs')).href);
  const AS = await import(pathToFileURL(path.join(root, 'server/ai-settings.mjs')).href);
  const OA = await import(pathToFileURL(path.join(root, 'server/openai-agent.mjs')).href);
  const httpMod = await import('node:http');
  const fsMod = await import('node:fs');

  // 1. Paste Import (curl + Bearer + custom header + model)
  const parsed = await P.parsePastedImport(
    `curl https://api.deepseek.com/v1/chat/completions -H "Authorization: Bearer sk-demo-1234567890" -H "X-Title: Kantor AI" -d '{"model":"deepseek-chat"}'`,
    { probe: false },
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.endpoint.baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(parsed.endpoint.apiKey, 'sk-demo-1234567890');
  assert.equal(parsed.endpoint.model, 'deepseek-chat');
  assert.equal(parsed.endpoint.apiMode, 'chat_completions');
  assert.equal(parsed.endpoint.headers['X-Title'], 'Kantor AI');

  // 2. Sanitize headers & extra_body
  const cleanH = P.sanitizeCustomHeaders({ 'X-Test': 'ok\r\nEvil', Host: 'evil.com', 'Content-Length': '99' });
  assert.equal(cleanH['X-Test'], 'okEvil');
  assert.equal(cleanH.Host, undefined);
  const cleanB = P.sanitizeExtraBody({ temperature: 0.3, messages: [{ role: 'user', content: 'hack' }], tools: [] });
  assert.equal(cleanB.temperature, 0.3);
  assert.equal(cleanB.messages, undefined);
  assert.equal(cleanB.tools, undefined);

  // 3. Key Pool terenkripsi + Duplicate + Export tanpa secret + Fallback Chain ordering
  const tmpDir = fsMod.mkdtempSync(path.join(os.tmpdir(), 'kantor-prov-'));
  try {
    const storeAi = AS.createAiSettingsStore(tmpDir, { settingsFile: path.join(tmpDir, 'ai.json') });
    const u1 = storeAi.upsertAccount({
      id: 'prov-a',
      label: 'Provider A',
      kind: 'openai_compat',
      baseUrl: 'https://prov-a.example/v1',
      apiKey: 'sk-primary-aaaa1111',
      preferredModel: 'model-a',
      headers: { 'X-App': 'Kantor' },
      extraBody: { temperature: 0.2 },
      timeoutSec: 45,
    });
    assert.equal(u1.ok, true);
    const u2 = storeAi.upsertAccount({
      id: 'prov-b',
      label: 'Provider B',
      kind: 'openai_compat',
      baseUrl: 'https://prov-b.example/v1',
      apiKey: 'sk-second-bbbb2222',
      preferredModel: 'model-b',
    });
    assert.equal(u2.ok, true);
    const u3 = storeAi.upsertAccount({
      id: 'prov-c',
      label: 'Provider C',
      kind: 'anthropic_api',
      baseUrl: 'https://api.anthropic.com',
      apiKey: 'sk-ant-cccc3333',
      preferredModel: 'claude-sonnet-4-5',
    });
    assert.equal(u3.ok, true);

    // Tambah key cadangan ke Key Pool prov-a
    const kpAdd = storeAi.addProviderPoolKey('prov-a', { label: 'Cadangan 1', apiKey: 'sk-backup-99998888' });
    assert.equal(kpAdd.ok, true);
    const kpInfo = storeAi.getProviderKeyPool('prov-a');
    assert.equal(kpInfo.totalKeys, 2);
    assert.ok(!JSON.stringify(kpInfo).includes('sk-backup-99998888'), 'Key Pool JSON tidak boleh membocorkan plaintext');
    assert.deepEqual(storeAi.readAccountKeyList('prov-a'), ['sk-primary-aaaa1111', 'sk-backup-99998888']);

    // Duplicate provider harus menyalin key terenkripsi tanpa membocorkan plaintext
    const dup = storeAi.duplicateProvider('prov-a');
    assert.equal(dup.ok, true);
    assert.notEqual(dup.accountRecord.id, 'prov-a');
    assert.deepEqual(storeAi.readAccountKeyList(dup.accountRecord.id), ['sk-primary-aaaa1111', 'sk-backup-99998888']);

    // Export JSON aman (tanpa plaintext secret)
    const exp = storeAi.exportProvidersSafe();
    assert.equal(exp.ok, true);
    assert.ok(!JSON.stringify(exp).includes('sk-primary-aaaa1111'));
    assert.ok(!JSON.stringify(exp).includes('sk-backup-99998888'));

    // Fallback Chain: urutkan prov-c (#1) lalu prov-b (#2) -> saat floor override prov-a gagal, wajib pilih prov-c dulu!
    storeAi.updateFallbackChain({ action: 'add', id: 'prov-b' });
    storeAi.updateFallbackChain({ action: 'add', id: 'prov-c' });
    const reord = storeAi.updateFallbackChain({ action: 'reorder', ids: ['prov-c', 'prov-b'] });
    assert.equal(reord.ok, true);
    assert.deepEqual(reord.chain.map((x) => x.id), ['prov-c', 'prov-b']);
    storeAi.setFloorOverride(2, { accountId: 'prov-a', model: '' });
    const selFb = storeAi.selectExecutionCandidate({
      floor: 2,
      failedAttempts: ['prov-a:*'],
      cachedAccountOverride: { signedIn: true, email: 'febri@pdam.test' },
    });
    assert.equal(selFb.ok, true);
    assert.equal(selFb.target.accountId, 'prov-c', 'Fallback Chain #1 harus diprioritaskan sebelum OAuth');
    assert.ok(selFb.target.swappedReason.includes('Fallback Chain #1'));

    // 4. Rotasi Key Pool otomatis saat HTTP 429 pada runApiCodingAgent
    const seenAuth = [];
    const mockSrv = httpMod.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        seenAuth.push({ auth: req.headers.authorization, xApp: req.headers['x-app'], body: JSON.parse(body || '{}') });
        if (req.headers.authorization === 'Bearer sk-key-1') {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: { message: 'rate limited' } }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Siap selesai' } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }));
      });
    });
    await new Promise((r) => mockSrv.listen(0, '127.0.0.1', r));
    const port = mockSrv.address().port;
    try {
      const agentOut = await OA.runApiCodingAgent({
        apiFormat: 'openai',
        apiMode: 'chat_completions',
        baseUrl: `http://127.0.0.1:${port}/v1`,
        apiKeys: ['sk-key-1', 'sk-key-2'],
        headers: { 'X-App': 'KantorAI-Test' },
        extraBody: { temperature: 0.25 },
        timeoutSec: 15,
        model: 'test-model',
        prompt: 'Halo',
        cwd: tmpDir,
      });
      assert.equal(agentOut.ok, true);
      assert.equal(agentOut.output, 'Siap selesai');
      assert.equal(seenAuth.length, 2, 'Key #1 429 harus otomatis rotasi ke Key #2');
      assert.equal(seenAuth[0].auth, 'Bearer sk-key-1');
      assert.equal(seenAuth[1].auth, 'Bearer sk-key-2');
      assert.equal(seenAuth[1].xApp, 'KantorAI-Test');
      assert.equal(seenAuth[1].body.temperature, 0.25);
    } finally {
      await new Promise((r) => mockSrv.close(r));
    }
  } finally {
    fsMod.rmSync(tmpDir, { recursive: true, force: true });
  }
  n++;
})();
await (async () => { // Per-Role Engine & Model Override + Smart Handoff Multi-Model Pipeline test
  const AS = await import(pathToFileURL(path.join(root, 'server/ai-settings.mjs')).href);
  const E = await import(pathToFileURL(path.join(root, 'server/executor.mjs')).href);
  const { EventEmitter } = await import('node:events');
  const fsMod = await import('node:fs');

  const tmpDir = fsMod.mkdtempSync(path.join(os.tmpdir(), 'kantor-role-pipe-'));
  const repoDir = path.join(tmpDir, 'repo');
  fsMod.mkdirSync(repoDir, { recursive: true });
  try {
    const roleAi = AS.createAiSettingsStore(tmpDir, { settingsFile: path.join(tmpDir, 'ai.json') });
    roleAi.upsertAccount({ id: 'agy-utama', label: 'Antigravity Utama', kind: 'antigravity_oauth', email: 'utama@pdam.test' });
    roleAi.upsertAccount({ id: 'ciprouter', label: 'CipRouter (Hermes VPS)', kind: 'openai_compat', baseUrl: 'https://ciprouter.com/v1', apiKey: 'sk-cip-123456', preferredModel: 'deepseek-v4.1-flash-1017-uncen' });
    roleAi.upsertAccount({ id: 'claude-qa', label: 'Claude Code CLI', kind: 'claude_cli', customBin: 'claude', preferredModel: 'claude-sonnet-4-5' });

    // Default sebelum role override: mode tunggal (hasDistinctRoleOverrides = false)
    assert.equal(roleAi.hasDistinctRoleOverrides(2), false);

    // Atur Floor 2 default CipRouter, tapi PM = Antigravity Gemini Neon, Tester = Claude CLI, Dev & TechWriter = CipRouter DeepSeek
    roleAi.setFloorOverride(2, { accountId: 'ciprouter', model: 'deepseek-v4.1-flash-1017-uncen' });
    const roRes = roleAi.setFloorRoleOverrides(2, {
      pm: { accountId: 'agy-utama', model: 'gemini-4-neon-medium' },
      developer: { accountId: 'ciprouter', model: 'deepseek-v4.1-flash-1017-uncen' },
      tester: { accountId: 'claude-qa', model: 'claude-sonnet-4-5' },
      techwriter: { accountId: 'ciprouter', model: 'deepseek-v4.1-flash-1017-uncen' },
    });
    assert.equal(roRes.ok, true);
    assert.equal(roleAi.hasDistinctRoleOverrides(2), true);
    assert.equal(roleAi.hasDistinctRoleOverrides(1), false, 'Lantai 1 harus tetap tidak terpengaruh');

    // Pastikan PM tidak mewarisi model DeepSeek dari Floor 2 ketika hanya ganti accountId
    const pmIso = roleAi.resolveRoleOverride(2, 'pm');
    assert.equal(pmIso.accountId, 'agy-utama');
    assert.equal(pmIso.model, 'gemini-4-neon-medium');

    // Jalankan simulasi Estafet Penuh 4 Role + 1x QA Rework (PM[agy] -> Dev[API] -> Tester[claude] -> Rework Dev[API] -> Tester[claude] -> TechWriter[API] -> DONE)
    const ticketState = {
      id: 'AMR-900',
      pdam: 'PDAM Tirta Sukapura',
      appKey: 'akuntansi',
      kind: 'bug',
      title: 'Fix rounding neraca SAKEP',
      stage: 'intake_pm',
      reworkCount: 0,
      qaNotes: [],
    };
    const fakeStore = { get: () => ({ tickets: [ticketState] }) };
    const origSel = roleAi.selectExecutionCandidate;
    roleAi.selectExecutionCandidate = (arg) => origSel({ ...arg, cachedAccountOverride: { signedIn: true, email: 'utama@pdam.test' } });

    const hops = [];
    let qaCalls = 0;

    const mockSpawn = (bin, args) => {
      const ee = new EventEmitter();
      ee.stdout = new EventEmitter();
      ee.stderr = new EventEmitter();
      ee.pid = 77700 + hops.length;
      const mIdx = args.indexOf('--model');
      const model = mIdx >= 0 ? args[mIdx + 1] : '';
      const promptArg = args[args.indexOf('-p') + 1] || '';
      setTimeout(() => {
        if (ticketState.stage === 'intake_pm') {
          hops.push(`pm:${bin}:${model}`);
          assert.ok(promptArg.includes('TUGAS KHUSUS ROLE PM'));
          ticketState.stage = 'dev_work';
          ee.stdout.emit('data', `${JSON.stringify({ event: 'result', result: { status: 'OK', response: 'Brief PM: perbaiki pembulatan di NeracaController.php' } })}\n`);
        } else if (ticketState.stage === 'qa_test') {
          qaCalls++;
          hops.push(`tester:${bin}:${model}`);
          assert.ok(promptArg.includes('TUGAS KHUSUS ROLE TESTER QA'));
          assert.ok(promptArg.includes('RINGKASAN ESTAFET DARI ROLE SEBELUMNYA'));
          if (qaCalls === 1) {
            ticketState.stage = 'qa_rework';
            ticketState.reworkCount = 1;
            ticketState.qaNotes.push('Tambahkan pembulatan di subtotal juga.');
          } else {
            ticketState.stage = 'tech_doc';
          }
          ee.stdout.emit('data', `${JSON.stringify({ event: 'result', result: { status: 'OK', response: qaCalls === 1 ? 'QA fail: subtotal belum dibulatkan' : 'QA lulus 100%' } })}\n`);
        }
        ee.emit('close', 0);
      }, 15);
      return ee;
    };

    const mockApiAgent = async ({ model, prompt }) => {
      if (ticketState.stage === 'dev_work' || ticketState.stage === 'qa_rework') {
        hops.push(`developer:api:${model}`);
        assert.ok(prompt.includes('TUGAS KHUSUS ROLE DEVELOPER'));
        assert.ok(prompt.includes('Brief PM: perbaiki pembulatan'));
        ticketState.stage = 'qa_test';
        return { ok: true, output: 'Commit abc123 selesai edit NeracaController.php', usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 } };
      }
      if (ticketState.stage === 'tech_doc') {
        hops.push(`techwriter:api:${model}`);
        assert.ok(prompt.includes('TUGAS KHUSUS ROLE TECHNICAL WRITER'));
        assert.ok(prompt.includes('QA lulus 100%'));
        ticketState.stage = 'done';
        return { ok: true, output: 'Laporan selesai dikirim ke PM.', usage: { inputTokens: 8, outputTokens: 4, totalTokens: 12 } };
      }
      return { ok: true, output: 'done', usage: { totalTokens: 1 } };
    };

    const pipeExec = E.createTicketExecutor(root, roleAi, {
      logsDir: path.join(tmpDir, 'logs'),
      spawnFn: mockSpawn,
      runApiAgentFn: mockApiAgent,
      findAppFn: () => ({ key: 'akuntansi', nama: 'Aplikasi Akuntansi', floor: 2, knowledgeFile: 'knowledge/akuntansi.md', mcpDb: 'mcp', repoPath: repoDir }),
      prepareBranchFn: async () => ({ prepared: true, branch: 'fix/amr-900-akuntansi' }),
      discoverCandidatesFn: () => [],
      killFn: () => {},
    });

    const stRes = await pipeExec.startExecution(ticketState, 'http://127.0.0.1:3001', fakeStore);
    assert.equal(stRes.ok, true);
    await new Promise((r) => setTimeout(r, 350));
    const endSt = pipeExec.getStatus();
    assert.equal(endSt.status, 'done');
    assert.equal(ticketState.stage, 'done');
    assert.equal(hops.length, 6, `Harus terjadi 6 estafet termasuk 1x QA rework, aktual: ${JSON.stringify(hops)}`);
    assert.ok(hops[0].startsWith('pm:') && hops[0].endsWith(':gemini-4-neon-medium'));
    assert.equal(hops[1], 'developer:api:deepseek-v4.1-flash-1017-uncen');
    assert.equal(hops[2], 'tester:claude:claude-sonnet-4-5');
    assert.equal(hops[3], 'developer:api:deepseek-v4.1-flash-1017-uncen');
    assert.equal(hops[4], 'tester:claude:claude-sonnet-4-5');
    assert.equal(hops[5], 'techwriter:api:deepseek-v4.1-flash-1017-uncen');
    assert.ok(endSt.feed.some((f) => f.title.includes('Estafet Role: PM ➔ Developer')));

    // Reset role overrides kembali ke mode tunggal
    roleAi.setFloorRoleOverrides(2, {}, { reset: true });
    assert.equal(roleAi.hasDistinctRoleOverrides(2), false);
  } finally {
    fsMod.rmSync(tmpDir, { recursive: true, force: true });
  }
  n++;
})();
await (async () => { // Hardening & Regression Suite (Audit 9 Bugs: Claude stream-json, DeepSeek reasoning/SSE/bad-JSON, SSRF+FloorGuard, failQa reason, multi-issue Rustrak, redactSecrets, fail-fast)
  const E = await import(pathToFileURL(path.join(root, 'server/executor.mjs')).href);
  const OA = await import(pathToFileURL(path.join(root, 'server/openai-agent.mjs')).href);
  const P = await import(pathToFileURL(path.join(root, 'server/providers.mjs')).href);
  const SEC = await import(pathToFileURL(path.join(root, 'server/security.mjs')).href);
  const AS = await import(pathToFileURL(path.join(root, 'server/ai-settings.mjs')).href);
  const httpMod = await import('node:http');
  const fsMod = await import('node:fs');

  // 1. Claude Code CLI stream-json: init, success (string result + top-level usage), & is_error=true
  const cInit = E.parseAgyStreamEvents(JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sess-claude-1', model: 'claude-sonnet-4-5' }));
  assert.equal(cInit[0].kind, 'init');
  assert.equal(cInit[0].conversationId, 'sess-claude-1');
  const cOk = E.parseAgyStreamEvents(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Perbaikan selesai di DhhdController.php', num_turns: 4, duration_ms: 9200, usage: { input_tokens: 120, output_tokens: 45, cache_read_input_tokens: 80 } }));
  assert.equal(cOk[0].kind, 'result_ok');
  assert.equal(cOk[0].response, 'Perbaikan selesai di DhhdController.php');
  assert.equal(cOk[0].usage.input_tokens, 120);
  const cErr = E.parseAgyStreamEvents(JSON.stringify({ type: 'result', subtype: 'error_max_turns', is_error: true, result: 'API key invalid' }));
  assert.equal(cErr[0].kind, 'result_error');
  assert.ok(cErr[0].error.includes('API key invalid'));

  // 2. Anti-SSRF URL validation
  assert.equal(P.assertSafeProviderUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(P.assertSafeProviderUrl('http://127.0.0.1:3001/api/state').ok, false);
  assert.equal(P.assertSafeProviderUrl('http://127.0.0.1:8090/api/projects').ok, false);
  assert.equal(P.assertSafeProviderUrl('http://127.0.0.1:11434/v1').ok, true, 'Ollama lokal wajib tetap diizinkan');
  assert.equal(P.assertSafeProviderUrl('https://ciprouter.com/v1').ok, true);

  // 3. failQa: true mempertahankan reason spesifik dari Tester
  let simQa = W.createInitialSimState();
  simQa = W.createTicket(simQa, { appKey: 'akuntansi', kind: 'bug', title: 'Test failQa reason' });
  const qaTid = simQa.tickets[0].id;
  simQa = W.advanceSimulation(simQa, { ticketId: qaTid, toStage: 'qa_test' });
  simQa = W.advanceSimulation(simQa, { ticketId: qaTid, failQa: true, reason: 'Query lupa filter deleted_at IS NULL' });
  const qaTk = simQa.tickets.find((t) => t.id === qaTid);
  assert.equal(qaTk.stage, 'qa_rework');
  assert.ok(qaTk.qaNotes[0].includes('Query lupa filter deleted_at IS NULL'));

  // 4. Korelasi Rustrak menyimpan semua pasangan correlatedIssues (Frontend /1 + Backend /2)
  let simRst = W.createInitialSimState();
  const rA = W.reportRustrakBugToPm(simRst, {
    externalId: 'RST-1-10',
    appKey: 'akuntansi',
    title: 'Frontend Error',
    observability: { provider: 'rustrak', projectId: 1, issueId: '10', requestId: 'req_corr_99', reportType: 'js_error' },
  });
  const rB = W.reportRustrakBugToPm(rA.state, {
    externalId: 'RST-2-25',
    appKey: 'akuntansi',
    title: 'Backend PHP 500',
    observability: { provider: 'rustrak', projectId: 2, issueId: '25', requestId: 'req_corr_99', reportType: 'php_error' },
  });
  assert.equal(rB.ticket.observability.correlatedIssues.length, 2);
  assert.deepEqual(
    rB.ticket.observability.correlatedIssues.map((x) => `${x.projectId}:${x.issueId}`).sort(),
    ['1:10', '2:25'],
  );

  // 5. redactSecrets men-sensor prefix router modern (tip_, or-, gsk_, xai-, sk-ant-)
  const redacted = SEC.redactSecrets('err tip_abc1234567890 or-xyz1234567890 gsk_qqq1234567890 xai-aaa1234567890');
  assert.ok(!redacted.includes('tip_abc1234567890'));
  assert.ok(!redacted.includes('or-xyz1234567890'));
  assert.ok(!redacted.includes('gsk_qqq1234567890'));
  assert.ok(!redacted.includes('xai-aaa1234567890'));

  // 6. openai-agent: strip stream=true, handle reasoning_content + bad tool JSON self-correction
  const tmpDir = fsMod.mkdtempSync(path.join(os.tmpdir(), 'kantor-hard-'));
  try {
    let reqIdx = 0;
    const seenBodies = [];
    const srv = httpMod.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const parsed = JSON.parse(body || '{}');
        seenBodies.push(parsed);
        reqIdx++;
        if (reqIdx === 1) {
          // Turn 1: model kirim reasoning_content + tool_call dengan JSON rusak -> harus dibalas error JSON, bukan eksekusi {}
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({
            choices: [{
              message: {
                role: 'assistant',
                content: null,
                reasoning_content: 'Saya cek dulu file target...',
                tool_calls: [{ id: 'tc_bad', type: 'function', function: { name: 'read_file', arguments: '{broken_json' } }],
              },
            }],
          }));
        }
        // Turn 2: pastikan assistant message membawa reasoning_content & tool error dikembalikan; lalu balas SSE fallback!
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.end('data: {"choices":[{"delta":{"reasoning_content":"Oke fix."}}]}\n\ndata: {"choices":[{"delta":{"content":"Selesai aman"}}]}\n\ndata: [DONE]\n\n');
      });
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    try {
      const out = await OA.runApiCodingAgent({
        apiFormat: 'openai',
        baseUrl: `http://127.0.0.1:${port}/v1`,
        apiKey: 'sk-test-hard',
        extraBody: { stream: true, temperature: 0.2 },
        model: 'deepseek-reasoner',
        prompt: 'Cek',
        cwd: tmpDir,
      });
      assert.equal(seenBodies[0].stream, false, 'extraBody.stream=true wajib dibuang dan dipaksa false');
      assert.equal(seenBodies[1].messages.some((m) => m.role === 'assistant' && m.reasoning_content === 'Saya cek dulu file target...'), true);
      assert.equal(seenBodies[1].messages.some((m) => m.role === 'tool' && String(m.content).includes('tidak valid')), true);
      assert.equal(out.ok, true);
      assert.equal(out.output, 'Selesai aman');
    } finally {
      await new Promise((r) => srv.close(r));
    }

    // 7. startExecution fail-fast saat initialSel.ok === false (tidak memaksa spawn agy)
    const emptyAi = AS.createAiSettingsStore(tmpDir, { settingsFile: path.join(tmpDir, 'ai-empty.json') });
    emptyAi.updateAutoSwap({ enabled: false });
    let spawnedCount = 0;
    const ffExec = E.createTicketExecutor(root, emptyAi, {
      logsDir: path.join(tmpDir, 'logs'),
      spawnFn: () => { spawnedCount++; throw new Error('Tidak boleh spawn'); },
      findAppFn: () => ({ key: 'inventori', nama: 'Inventori', floor: 1, knowledgeFile: 'knowledge/inventori.md', mcpDb: 'mcp', repoPath: tmpDir }),
      prepareBranchFn: async () => ({ prepared: true, branch: 'fix/x' }),
      discoverCandidatesFn: () => [],
    });
    const ffRes = await ffExec.startExecution({ id: 'AMR-FF', pdam: 'PDAM', appKey: 'inventori', kind: 'bug', title: 'Test FF', stage: 'intake_pm' }, 'http://127.0.0.1:3001', { get: () => ({ tickets: [] }) });
    assert.equal(ffRes.ok, false);
    assert.equal(spawnedCount, 0, 'Fail-fast wajib mencegah spawn CLI saat tidak ada provider siap');

    // 8. Guard Key Lantai pada /api/ai/accounts & /api/ai/providers/* (403 jika terkunci / lintas lantai)
    const { createApiHandler } = await import(pathToFileURL(path.join(root, 'server/index.mjs')).href);
    const guardAi = AS.createAiSettingsStore(tmpDir, { settingsFile: path.join(tmpDir, 'ai-guard.json') });
    guardAi.upsertAccount({ id: 'prov-lt2', label: 'CipRouter Lt2', kind: 'openai_compat', baseUrl: 'https://ciprouter.com/v1', apiKey: 'tip_secret999999' });
    guardAi.setFloorOverride(2, { accountId: 'prov-lt2', model: 'deepseek-chat' });
    const prevAuthG = process.env.AUTH_ENABLED;
    const prevFk1G = process.env.FLOOR_KEY_1;
    const prevFk2G = process.env.FLOOR_KEY_2;
    process.env.AUTH_ENABLED = 'false';
    process.env.FLOOR_KEY_1 = 'kunci-f1-test';
    process.env.FLOOR_KEY_2 = 'kunci-f2-test';
    const guardSrv = httpMod.createServer(createApiHandler({ stateFile: path.join(tmpDir, 'st-guard.json'), aiStore: guardAi }));
    await new Promise((r) => guardSrv.listen(0, '127.0.0.1', r));
    const gBase = `http://127.0.0.1:${guardSrv.address().port}`;
    try {
      // Tanpa cookie lantai -> DELETE provider Lt.2 wajib 403
      const rLocked = await fetch(`${gBase}/api/ai/accounts?id=prov-lt2`, { method: 'DELETE' });
      assert.equal(rLocked.status, 403);
      // Buka Key Lt.1 saja -> tetap 403 saat mencoba hapus provider milik Lt.2!
      const u1 = await fetch(`${gBase}/api/floors/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ floor: 1, key: 'kunci-f1-test' }) });
      const c1 = (u1.headers.get('set-cookie') || '').split(';')[0];
      const rCross = await fetch(`${gBase}/api/ai/accounts?id=prov-lt2`, { method: 'DELETE', headers: { Cookie: c1 } });
      assert.equal(rCross.status, 403, 'Operator Lt.1 tidak boleh menghapus provider yang dipakai Lt.2');
      // Buka Key Lt.2 -> boleh hapus provider Lt.2 (200)
      const u2 = await fetch(`${gBase}/api/floors/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ floor: 2, key: 'kunci-f2-test' }) });
      const c2 = (u2.headers.get('set-cookie') || '').split(';')[0];
      const rOwn = await fetch(`${gBase}/api/ai/accounts?id=prov-lt2`, { method: 'DELETE', headers: { Cookie: c2 } });
      assert.equal(rOwn.status, 200);
    } finally {
      if (prevAuthG === undefined) delete process.env.AUTH_ENABLED; else process.env.AUTH_ENABLED = prevAuthG;
      if (prevFk1G === undefined) delete process.env.FLOOR_KEY_1; else process.env.FLOOR_KEY_1 = prevFk1G;
      if (prevFk2G === undefined) delete process.env.FLOOR_KEY_2; else process.env.FLOOR_KEY_2 = prevFk2G;
      await new Promise((r) => guardSrv.close(r));
    }
  } finally {
    fsMod.rmSync(tmpDir, { recursive: true, force: true });
  }
  n++;
})();

// Uji Telegram Bot 2-Arah: parser target, enkripsi token per lantai & global, redaksi, notifikasi keluar,
// perintah 2-arah (/status, /tasks, callback exec, reply-to-clarify, whitelist), dan guard Key Lantai
await (async () => {
  const os = await import('node:os');
  const fsMod = await import('node:fs');
  const httpMod = await import('node:http');
  const TG = await import(pathToFileURL(path.join(root, 'server/telegram.mjs')).href);
  const SEC = await import(pathToFileURL(path.join(root, 'server/security.mjs')).href);
  const DB = await import(pathToFileURL(path.join(root, 'server/storage.mjs')).href);
  const W = await import(pathToFileURL(path.join(root, 'src/workflow.ts')).href);
  const { createApiHandler } = await import(pathToFileURL(path.join(root, 'server/index.mjs')).href);

  // 1. parseTelegramTargets (personal, group, forum topic, dedup)
  const parsedTargets = TG.parseTelegramTargets('123456789, -1001234567890:42, -1001234567890/42, invalid_abc, -99887766');
  assert.equal(parsedTargets.length, 3);
  assert.equal(parsedTargets[0].chatId, '123456789');
  assert.equal(parsedTargets[0].threadId, null);
  assert.equal(parsedTargets[1].chatId, '-1001234567890');
  assert.equal(parsedTargets[1].threadId, 42);
  assert.equal(parsedTargets[2].chatId, '-99887766');

  // 2. redactSecrets men-sensor Telegram Bot Token
  const fakeTok1 = '7123456789:AAHdemoTokenFloor1SecretValue_123456';
  const fakeTok2 = '8234567890:BBIdemoTokenFloor2SecretValue_654321';
  const maskedLog = SEC.redactSecrets(`curl https://api.telegram.org/bot${fakeTok1}/sendMessage`);
  assert.ok(!maskedLog.includes(fakeTok1), 'Telegram bot token wajib tersensor di log');
  assert.ok(maskedLog.includes('[REDACTED]'));

  const tmpTgDir = fsMod.mkdtempSync(path.join(os.tmpdir(), 'kantor-tg-'));
  const tgDb = DB.createAppDatabase(tmpTgDir, { dbPath: path.join(tmpTgDir, 'tg.sqlite') });
  try {
    const sentCalls = [];
    let nextMsgId = 500;
    const mockFetch = async (url, init = {}) => {
      const urlStr = String(url);
      const body = init.body ? JSON.parse(init.body) : null;
      if (urlStr.includes('/getMe')) {
        const isF2 = urlStr.includes(encodeURIComponent(fakeTok2));
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, result: { id: isF2 ? 222 : 111, username: isF2 ? 'akuntansi_bot' : 'inventori_bot', first_name: isF2 ? 'Bot Lt2' : 'Bot Lt1' } }),
        };
      }
      if (urlStr.includes('/sendMessage') || urlStr.includes('/answerCallbackQuery')) {
        sentCalls.push({ url: urlStr, body });
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, result: { message_id: ++nextMsgId } }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, result: [] }) };
    };

    // 3. saveTelegramConfig (AES-256-GCM per lantai) & zero plaintext leak
    const saved = await TG.saveTelegramConfig(
      tgDb,
      {
        enabled: true,
        interactiveEnabled: true,
        botToken1: fakeTok1,
        chatFloor1: '111000111',
        botToken2: fakeTok2,
        chatFloor2: '222000222, -100777888:9',
      },
      {},
      { fetchFn: mockFetch },
    );
    assert.equal(saved.ok, true);
    assert.equal(saved.telegram.floors['1'].botUsername, '@inventori_bot');
    assert.equal(saved.telegram.floors['2'].botUsername, '@akuntansi_bot');
    const serializedStatus = JSON.stringify(saved.telegram);
    assert.ok(!serializedStatus.includes(fakeTok1), 'Status publik dilarang membocorkan token Lt.1');
    assert.ok(!serializedStatus.includes(fakeTok2), 'Status publik dilarang membocorkan token Lt.2');
    assert.equal(tgDb.getSecret('telegram_bot_token_2'), fakeTok2);

    // 4. Outgoing Notifiers: Rustrak Bug + PM Clarify (reply track) + Task Done (Resolve button)
    const rstTicket = {
      id: 'RST-901',
      appKey: 'akuntansi',
      source: 'rustrak',
      title: 'SQLSTATE 42S22 pada Jurnal Umum',
      stage: 'intake_pm',
      reporter: 'Anomali (Rustrak)',
      observability: {
        provider: 'rustrak',
        projectId: 2,
        issueId: '901',
        replayUrl: 'https://replay.aurora-ai-rnd.web.id/player?id=req_901',
        rustrakUrl: 'https://rustrak.aurora-ai-rnd.web.id/projects/2/issues/901',
      },
    };
    const outNew = await TG.notifyTelegramNewTasks({ env: {}, db: tgDb, tickets: [rstTicket], origin: 'rustrak', fetchFn: mockFetch });
    assert.equal(outNew.sent, 2, 'Harus mengirim ke kedua target Chat ID Lt.2 (personal + group:topic)');
    const rstMsg = sentCalls.find((c) => c.body?.text?.includes('RST-901'));
    assert.ok(rstMsg.body.text.includes('replay.aurora-ai-rnd.web.id/player?id=req_901'));
    assert.equal(rstMsg.body.reply_markup.inline_keyboard[0][0].callback_data, 'exec:RST-901');

    // 5. 2-Way Interactive Bot Manager: unauthorized block, /status, callback exec, direct Reply-to-Clarify
    let simState = W.createInitialSimState();
    simState = W.createTicket(simState, {
      source: 'amora',
      pdam: 'PDAM Tirta Sukapura',
      appKey: 'akuntansi',
      kind: 'bug',
      title: 'Fix Neraca Saldo',
    });
    const t2Id = simState.tickets[0].id;
    let clarifiedPayload = null;
    const execCalls = [];
    const fakeStore = {
      get: () => simState,
      selectTicket: () => {},
      clarify: (p) => { clarifiedPayload = p; },
    };
    const fakeAiStore = {
      get: () => ({ floorReadiness: { '1': { ready: true, label: 'Antigravity' }, '2': { ready: true, label: 'DeepSeek' } } }),
    };
    const fakeExec = {
      getStatus: () => ({ status: 'idle', runningTicketId: null }),
      startExecution: async (tk) => { execCalls.push(tk.id); return { ok: true }; },
      stopExecution: () => ({ status: 'idle' }),
    };
    const mgr = TG.createTelegramBotManager({
      env: {},
      db: tgDb,
      store: fakeStore,
      aiStore: fakeAiStore,
      executor: fakeExec,
      fetchFn: mockFetch,
    });

    // Notify PM Clarify -> catat messageId untuk Direct Reply
    const clTicket = { ...simState.tickets[0], stage: 'pm_clarify', pmNotes: ['Kolom mana yang dijumlahkan?'] };
    let trackedMid = null;
    await TG.notifyTelegramPmClarify({
      env: {},
      db: tgDb,
      ticket: clTicket,
      onMessageSent: (cid, mid, tid) => {
        if (cid === '222000222') trackedMid = mid;
        mgr.rememberClarifyMessage(cid, mid, tid);
      },
      fetchFn: mockFetch,
    });
    assert.ok(trackedMid, 'Message ID klarifikasi harus tercatat');

    const allowedChats = new Map([['222000222', new Set([2])]]);
    // Unauthorized chat ditolak
    const unauthOut = await mgr.handleIncomingUpdate(
      { message: { chat: { id: 999999999 }, text: '/status' } },
      { token: fakeTok2, allowedChats },
    );
    assert.equal(unauthOut.unauthorized, true);

    // /status dari chat sah -> balas status Lt.2
    const statusOut = await mgr.handleIncomingUpdate(
      { message: { chat: { id: 222000222 }, text: '/status' } },
      { token: fakeTok2, allowedChats },
    );
    assert.equal(statusOut.handled, true);
    assert.equal(statusOut.action, 'status');

    // Inline callback exec -> jalankan executor
    const cbOut = await mgr.handleIncomingUpdate(
      { callback_query: { id: 'cq1', data: `exec:${t2Id}`, message: { chat: { id: 222000222 } } } },
      { token: fakeTok2, allowedChats },
    );
    assert.equal(cbOut.action, 'exec');
    assert.equal(execCalls.includes(t2Id), true);

    // Direct Reply pada pesan PM Clarify -> submit klarifikasi + auto-resume eksekusi!
    const replyOut = await mgr.handleIncomingUpdate(
      { message: { chat: { id: 222000222 }, text: 'Jumlahkan kolom debet saja', reply_to_message: { message_id: trackedMid } } },
      { token: fakeTok2, allowedChats },
    );
    assert.equal(replyOut.action, 'reply_clarify');
    assert.equal(clarifiedPayload?.ticketId, t2Id);
    assert.equal(clarifiedPayload?.clarification, 'Jumlahkan kolom debet saja');

    // Task Done Rustrak menyertakan tombol Resolve Issue di Rustrak
    sentCalls.length = 0;
    await TG.notifyTelegramTaskDone({ env: {}, db: tgDb, ticket: { ...rstTicket, stage: 'done', devBranch: 'fix/rst-901' }, durationSec: 45, branchPushed: true, fetchFn: mockFetch });
    const doneCall = sentCalls.find((c) => c.body?.text?.includes('Task Selesai'));
    assert.ok(doneCall);
    assert.equal(doneCall.body.reply_markup.inline_keyboard[0][0].callback_data, 'resolve_rst:RST-901');

    // 6. Guard Key Lantai pada /api/telegram/config (Lt.1 tidak bisa ubah bot Lt.2, Lt.2 bisa)
    const prevAuthT = process.env.AUTH_ENABLED;
    const prevFk1T = process.env.FLOOR_KEY_1;
    const prevFk2T = process.env.FLOOR_KEY_2;
    process.env.AUTH_ENABLED = 'false';
    process.env.FLOOR_KEY_1 = 'tg-kunci-lt1';
    process.env.FLOOR_KEY_2 = 'tg-kunci-lt2';
    const tgSrv = httpMod.createServer(
      createApiHandler({
        db: tgDb,
        stateFile: path.join(tmpTgDir, 'tg-state.json'),
        telegramFetchFn: mockFetch,
      }),
    );
    await new Promise((r) => tgSrv.listen(0, '127.0.0.1', r));
    const tgBase = `http://127.0.0.1:${tgSrv.address().port}`;
    try {
      const rNoCookie = await fetch(`${tgBase}/api/telegram/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken2: fakeTok2, chatFloor2: '222000222' }),
      });
      assert.equal(rNoCookie.status, 403);

      const u1 = await fetch(`${tgBase}/api/floors/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ floor: 1, key: 'tg-kunci-lt1' }) });
      const c1 = (u1.headers.get('set-cookie') || '').split(';')[0];
      const rCrossTg = await fetch(`${tgBase}/api/telegram/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c1 },
        body: JSON.stringify({ botToken2: fakeTok2 }),
      });
      assert.equal(rCrossTg.status, 403, 'Operator Lt.1 dilarang mengubah Bot Token Lt.2');

      const u2 = await fetch(`${tgBase}/api/floors/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ floor: 2, key: 'tg-kunci-lt2' }) });
      const c2 = (u2.headers.get('set-cookie') || '').split(';')[0];
      const rOwnTg = await fetch(`${tgBase}/api/telegram/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: c2 },
        body: JSON.stringify({ botToken2: fakeTok2, chatFloor2: '222000222' }),
      });
      assert.equal(rOwnTg.status, 200);
      const rOwnJson = await rOwnTg.json();
      assert.equal(rOwnJson.ok, true);
      assert.ok(!JSON.stringify(rOwnJson).includes(fakeTok2), 'Respons /api/telegram/config dilarang membocorkan token');
    } finally {
      if (prevAuthT === undefined) delete process.env.AUTH_ENABLED; else process.env.AUTH_ENABLED = prevAuthT;
      if (prevFk1T === undefined) delete process.env.FLOOR_KEY_1; else process.env.FLOOR_KEY_1 = prevFk1T;
      if (prevFk2T === undefined) delete process.env.FLOOR_KEY_2; else process.env.FLOOR_KEY_2 = prevFk2T;
      await new Promise((r) => tgSrv.close(r));
    }
  } finally {
    tgDb.close?.();
    fsMod.rmSync(tmpTgDir, { recursive: true, force: true });
  }
  n++;
})();
console.log(`${n} tes lulus`);
