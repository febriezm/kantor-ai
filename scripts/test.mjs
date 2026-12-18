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
});
t('meja dan Mission Board', () => {
  const desks = O.officeDesks(1, '10:00');
  assert.equal(desks.length, 5);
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
  assert.equal(sim.started, false);
  const onStandbyDesks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.ok(onStandbyDesks.every((d) => d.doing.activity === 'kerja' && d.doing.label === 'siap bertugas' && d.bubble === null));
  assert.equal(sim.tickets[0].stage, 'intake_pm');
  sim = W.advanceSimulation(sim, { rejectPm: true }); // 1b. PM belum paham -> kembalikan
  assert.equal(sim.tickets[0].stage, 'pm_clarify');
  assert.equal(sim.tickets[0].pmClarifyCount, 1);
  sim = W.advanceSimulation(sim); // diklarifikasi ulang ke PM
  assert.equal(sim.tickets[0].stage, 'intake_pm');
  sim = W.advanceSimulation(sim); // 2. mapping_pm (PM sudah paham)
  assert.equal(sim.started, true);
  assert.equal(sim.tickets[0].stage, 'mapping_pm');
  const step2Desks = W.applyWorkflowToDesks(O.officeDesks(1, '10:00'), sim);
  assert.equal(step2Desks.find((d) => d.desk.key === 'developer').doing.activity, 'kerja');
  assert.equal(step2Desks.find((d) => d.desk.key === 'developer').doing.label, 'siap bertugas');
  assert.equal(step2Desks.find((d) => d.desk.key === 'developer').bubble, null);
  sim = W.advanceSimulation(sim); // 3-5. dev_work (buat branch baru)
  assert.equal(sim.tickets[0].stage, 'dev_work');
  assert.equal(sim.tickets[0].devBranch, 'fix/amr-102-inventori');
  sim = W.advanceSimulation(sim); // 6. qa_test
  assert.equal(sim.tickets[0].stage, 'qa_test');
  sim = W.advanceSimulation(sim, { failQa: true }); // 7. qa_rework (Tester -> Dev)
  assert.equal(sim.tickets[0].stage, 'qa_rework');
  assert.equal(sim.tickets[0].reworkCount, 1);
  sim = W.advanceSimulation(sim); // kembali ke 6. qa_test
  assert.equal(sim.tickets[0].stage, 'qa_test');
  sim = W.advanceSimulation(sim, { failQa: false }); // 8. tech_doc
  assert.equal(sim.tickets[0].stage, 'tech_doc');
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
  assert.equal(desks.find((d) => d.desk.key === 'tester').doing.label, 'siap bertugas');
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
const { readKnowledgeDocs } = await import('../server/knowledge.mjs');
const { createWorkerServer } = await import('../server/index.mjs');
const fs = await import('node:fs');
const tmpState = path.join(os.tmpdir(), `aurora-state-${Date.now()}.json`);
const srv = createWorkerServer({ stateFile: tmpState });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
try {
  const port = srv.address().port;
  const base = `http://127.0.0.1:${port}`;
  const docs = readKnowledgeDocs(root);
  assert.equal(docs.length, 3);
  assert.ok(docs.some((d) => d.appKey === 'inventori' && d.content.includes('Phalcon 5')));

  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.knowledgeCount, 3);
  assert.equal(health.mcp.http.name, 'MCP HTTP');
  assert.equal('kpi' in health.mcp, false);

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
  n++;
} finally {
  await new Promise((r) => srv.close(r));
  if (fs.existsSync(tmpState)) fs.unlinkSync(tmpState);
}
console.log(`${n} tes lulus`);
