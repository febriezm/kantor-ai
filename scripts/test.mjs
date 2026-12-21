// Tes logika kantor: node scripts/test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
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
  for (let x = 0; x < 64; x += 0.5) seen.add(O.idleAt('pm', x).spot);
  assert.ok(seen.has('meja') && seen.has('ibadah') && seen.size === 5);

  const seenF2 = new Set();
  for (let x = 0; x < 64; x += 0.5) seenF2.add(O.idleAt('pm_ak', x).spot);
  assert.ok(seenF2.has('meja') && seenF2.has('rooftop') && seenF2.has('lounge') && seenF2.has('pantry') && !seenF2.has('ibadah') && seenF2.size === 5);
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
  assert.equal(sim.activeTicketId, 'AMR-102');
  // Tanpa klik ON/OFF: hanya PM (pemilik intake_pm) otomatis ke meja; role lain tetap bebas santai
  const intakeDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(intakeDesks.find((d) => d.desk.key === 'pm').doing.activity, 'kerja');
  assert.equal(intakeDesks.find((d) => d.desk.key === 'developer').doing.activity, 'siaga');
  assert.equal(intakeDesks.find((d) => d.desk.key === 'tester').doing.activity, 'siaga');
  assert.equal(intakeDesks.find((d) => d.desk.key === 'techwriter').doing.activity, 'siaga');
  assert.equal(intakeDesks.find((d) => d.desk.key === 'anomali').doing.activity, 'siaga');
  assert.equal(sim.tickets[0].stage, 'intake_pm');
  sim = W.advanceSimulation(sim, { rejectPm: true, reason: 'Modul tujuan belum disebutkan' }); // 1b. PM belum paham -> kembalikan
  assert.equal(sim.tickets[0].stage, 'pm_clarify');
  assert.equal(sim.tickets[0].pmClarifyCount, 1);
  assert.equal(sim.tickets[0].pmNotes[0], 'Modul tujuan belum disebutkan');
  sim = W.clarifyTicket(sim, { ticketId: 'AMR-102', title: 'Stok opname gudang selisih pada module Opname' }); // diperjelas user
  assert.equal(sim.tickets[0].stage, 'intake_pm');
  assert.equal(sim.tickets[0].title, 'Stok opname gudang selisih pada module Opname');
  sim = W.advanceSimulation(sim); // 2. mapping_pm (PM sudah paham)
  assert.equal(sim.tickets[0].stage, 'mapping_pm');
  const step2Desks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(step2Desks.find((d) => d.desk.key === 'pm').doing.activity, 'kerja');
  assert.equal(step2Desks.find((d) => d.desk.key === 'developer').doing.activity, 'siaga');
  sim = W.advanceSimulation(sim); // 3-5. dev_work (Developer bertugas, PM tetap di meja karena AMR-101 masih di intake_pm)
  assert.equal(sim.tickets[0].stage, 'dev_work');
  assert.equal(sim.tickets[0].devBranch, 'fix/amr-102-inventori');
  const multiRoleDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(multiRoleDesks.find((d) => d.desk.key === 'developer').doing.activity, 'kerja');
  assert.equal(multiRoleDesks.find((d) => d.desk.key === 'pm').doing.activity, 'kerja');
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
  assert.ok(W.getAnomalyRoomTarget('PDAM Tirta Sukapura', 'inventori'));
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
const { parseAgyStreamLine, createTicketExecutor, buildExecutionPrompt, classifyExecutionProfile, buildAgySpawnConfig } = await import(
  '../server/executor.mjs'
);
const { readTeamStandardsSummary } = await import('../server/team-standards.mjs');
const { discoverCandidateModuleFiles, prepareTicketBranch, commitTicketBranch, runRepoQaVerification } = await import(
  '../server/repo-tools.mjs'
);
t('integrasi antigravity-team: standar rules & skills otomatis masuk prompt eksekusi + Fast-Track task ringan', () => {
  const ts = readTeamStandardsSummary(root);
  assert.equal(ts.available, true);
  assert.ok(ts.rules.some((r) => r.id === 'database-write-guard'));
  assert.ok(ts.skills.some((s) => s.id === 'ajax-preloader-loading-state'));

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
  assert.ok(fastPrompt.includes('database-write-guard'));
  assert.ok(fastPrompt.includes('kebab-case'));

  const fastSpawn = buildAgySpawnConfig({
    prompt: fastPrompt,
    app: { repoPath: root },
    profile: 'fast',
    model: 'gemini-4-hydrogen-low',
    teamSummary: ts,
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
    teamSummary: ts,
  });
  assert.ok(fullSpawn.args.includes('--disable-slash-commands'));
  assert.ok(fullSpawn.args.includes('--add-dir'));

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
  assert.ok(prompt.includes('antigravity-team'));
  assert.ok(prompt.includes('database-write-guard'));
  assert.ok(prompt.includes('ajax-preloader-loading-state'));
  assert.ok(prompt.includes('FETCH_ASSOC'));
  assert.ok(prompt.includes('kebab-case'));

  // Uji toStage loncat cepat PM->Dev & TechWriter->Done
  let fastSim = W.createTicket(W.createInitialSimState(), {
    source: 'amora',
    pdam: 'PDAM Tirta Sukapura',
    appKey: 'inventori',
    kind: 'request',
    title: lightTicket.title,
    time: '09:10',
  });
  fastSim = W.advanceSimulation(fastSim, { toStage: 'dev_work' });
  assert.equal(fastSim.tickets[0].stage, 'dev_work');
  fastSim = W.advanceSimulation(fastSim); // qa_test
  fastSim = W.advanceSimulation(fastSim, { failQa: false }); // tech_doc
  fastSim = W.advanceSimulation(fastSim, { toStage: 'done', summary: 'Ringkasan: ubah label' });
  assert.equal(fastSim.tickets[0].stage, 'done');
  assert.equal(fastSim.tickets[0].mergeStatus, 'ready_for_merge');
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
t('parseAgyStreamLine mengurai event stream-json agy', () => {
  const initEv = parseAgyStreamLine(JSON.stringify({ event: 'init', conversation_id: 'abc12345-6789' }));
  assert.equal(initEv.kind, 'init');
  assert.equal(initEv.conversationId, 'abc12345-6789');

  const toolEv = parseAgyStreamLine(
    JSON.stringify({ event: 'tool_use', tool_name: 'replace_file_content', input: { TargetFile: 'c:/laragon/www/dev-inventori-sukapura/app/Controller.php' } }),
  );
  assert.equal(toolEv.kind, 'tool');
  assert.ok(toolEv.detail.includes('Controller.php'));

  const resEv = parseAgyStreamLine(JSON.stringify({ event: 'result', result: { status: 'OK', num_turns: 3, duration_seconds: 12 } }));
  assert.equal(resEv.kind, 'result_ok');

  const ex = createTicketExecutor(root);
  ex.notifyStageProgress({ id: 'AMR-102', appKey: 'inventori', stage: 'dev_work', devBranch: 'fix/amr-102-inventori', reworkCount: 0 }, 'advance');
  const st = ex.getStatus();
  assert.equal(st.feed.length, 1);
  assert.ok(st.currentAction.includes('AMR-102'));
});
const fs = await import('node:fs');
const { parseAgyModels, parseAgyUsage, createAiSettingsStore } = await import('../server/ai-settings.mjs');
t('Setting AI: parse models, quota, dan pelacakan token harian serta per task', () => {
  const models = parseAgyModels('gemini-4-neon-medium\tGemini 4 Neon (Medium)\nclaude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)');
  assert.equal(models.length, 2);
  assert.equal(models[0].id, 'gemini-4-neon-medium');

  const quota = parseAgyUsage('Gemini Models\tWeekly Limit Remaining\t20%\t2026-12-20T02:05:26Z\nClaude and GPT models\tFive Hour Limit Remaining\t98%\t2026-12-18T07:10:03Z');
  assert.equal(quota.length, 2);
  assert.equal(quota[0].remainingPct, 20);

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
    const st = aiStore.get();
    assert.equal(st.model, 'gemini-4-neon-medium');
    assert.equal(st.daily.totalTokens, 1750);
    assert.equal(st.remainingTokens, 50000 - 1750);
    assert.equal(st.tasks.length, 1);
    assert.equal(st.tasks[0].ticketId, 'AMR-101');
  } finally {
    if (fs.existsSync(tmpAi)) fs.unlinkSync(tmpAi);
  }
});
const { readKnowledgeDocs } = await import('../server/knowledge.mjs');
const { createWorkerServer } = await import('../server/index.mjs');
const tmpState = path.join(os.tmpdir(), `aurora-state-${Date.now()}.json`);
const tmpAiSrv = path.join(os.tmpdir(), `aurora-ai-srv-${Date.now()}.json`);
const srvAiStore = createAiSettingsStore(root, tmpAiSrv);
let execStartedFor = null;
const mockExecutor = {
  getStatus: () => ({ status: execStartedFor ? 'running' : 'idle', runningTicketId: execStartedFor, lastTicketId: execStartedFor, startedAt: null, finishedAt: null, lastMessage: null, conversationId: null }),
  startExecution: (tk) => {
    execStartedFor = tk?.id ?? null;
    return { ok: Boolean(tk), execution: mockExecutor.getStatus() };
  },
  stopExecution: () => {
    execStartedFor = null;
    return mockExecutor.getStatus();
  },
};
const srv = createWorkerServer({ stateFile: tmpState, aiStore: srvAiStore, executor: mockExecutor });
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
  const akDesks1 = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), akSim);
  assert.equal(akDesks1.find((d) => d.desk.key === 'pm_ak').doing.activity, 'kerja');
  assert.equal(akDesks1.find((d) => d.desk.key === 'pm').doing.activity, 'siaga');
  akSim = W.advanceSimulation(akSim, { time: '10:01' }); // intake -> mapping_pm
  akSim = W.advanceSimulation(akSim, { time: '10:02' }); // mapping -> dev_work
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
  assert.equal(docs.length, 4);
  assert.ok(docs.some((d) => d.appKey === 'inventori' && d.content.includes('Phalcon 5')));
  assert.ok(docs.some((d) => d.appKey === 'akuntansi'));

  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.knowledgeCount, 4);
  assert.equal(health.teamStandards.available, true);
  assert.ok(health.teamStandards.rulesCount >= 5);
  assert.ok(health.teamStandards.skillsCount >= 4);
  assert.equal(health.mcp.http.name, 'MCP HTTP');
  assert.equal(health.mcp.akuntansi.database, 'db_akuntansi_sukapura');
  assert.equal('kpi' in health.mcp, false);

  const kb = await (await fetch(`${base}/api/knowledge`)).json();
  assert.equal(kb.teamStandards.available, true);
  assert.ok(kb.teamStandards.digestText.includes('database-write-guard'));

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

  const adv = await (await fetch(`${base}/api/advance`, { method: 'POST', body: '{}' })).json();
  assert.equal(adv.state.tickets[0].stage, 'mapping_pm');

  const execRes = await (
    await fetch(`${base}/api/tickets/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticketId: hook.state.tickets[0].id }),
    })
  ).json();
  assert.equal(execRes.ok, true);
  assert.equal(execRes.execution.status, 'running');
  assert.equal(execRes.execution.runningTicketId, hook.state.tickets[0].id);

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
  });
  assert.equal(walkDesks.find((d) => d.desk.key === 'pm').doing.label, 'menuju meja kerja…');
  assert.equal(walkDesks.find((d) => d.desk.key === 'anomali').doing.activity, 'kerja');
  const settleDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:15'), prepSim, false, Date.now(), {
    phases: { pm: 'settling' },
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
  n++;
} finally {
  await new Promise((r) => srv.close(r));
  if (fs.existsSync(tmpState)) fs.unlinkSync(tmpState);
  if (fs.existsSync(tmpAiSrv)) fs.unlinkSync(tmpAiSrv);
}
console.log(`${n} tes lulus`);
