/** Logika kantor (murni, dites di scripts/test.mjs): siapa sedang apa jam berapa, timelapse, dan aktivitas santai. */
import { AGEN, BABAK, JADWAL, JAM_KANTOR, LAPORAN, type Agen, type RoomKey } from './config';

export type Activity = 'kerja' | 'laporan' | 'belajar' | 'meeting' | 'siaga' | 'pulang';
export interface Doing {
  activity: Activity;
  label: string;
}
export interface Desk {
  key: string;
  room: RoomKey;
  floor: 1 | 2;
  appKey: string;
  color: string;
  x: number;
  z: number;
}
export interface DeskState {
  desk: Desk;
  agen: Agen;
  doing: Doing;
  bubble: string | null;
  waiting: string[];
  urgent: string[];
}

export const toMin = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Hari ISO (1 Senin … 7 Minggu) mengikuti zona waktu Jakarta (WIB / Asia/Jakarta). */
export const isoDay = (d: Date) => {
  try {
    const wdShort = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', weekday: 'short' })
      .format(d)
      .toLowerCase()
      .slice(0, 3);
    const map: Record<string, number> = { sun: 7, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
    if (map[wdShort]) return map[wdShort]!;
  } catch {
    // Abaikan dan gunakan fallback UTC+7
  }
  const wib = new Date(d.getTime() + 7 * 3_600_000);
  const wd = wib.getUTCDay();
  return wd === 0 ? 7 : wd;
};

/** Apa yang dikerjakan agen pada `hari` (1–7) jam `time` (HH:MM). `selaluKerja` = akhir pekan dianggap hari kerja. */
export function agentDoing(key: string, hari: number, time: string, selaluKerja = false): Doing {
  const wd = selaluKerja && hari > 5 ? 4 : hari;
  const t = toMin(time);
  for (const j of JADWAL) {
    if (j.agen !== '*' && !j.agen.includes(key)) continue;
    if (!j.hari.includes(wd)) continue;
    const s = toMin(j.mulai);
    if (t >= s && t < s + j.menit) return { activity: j.aktivitas, label: j.label };
  }
  if (wd <= 5 && t >= toMin(JAM_KANTOR.buka) && t < toMin(JAM_KANTOR.tutup)) return { activity: 'siaga', label: 'siap menerima perintah' };
  return { activity: 'pulang', label: wd > 5 ? 'libur akhir pekan' : 'di luar jam kerja' };
}

export const isNight = (time: string) => toMin(time) >= toMin('18:30') || toMin(time) < toMin('06:00');

const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

export function officeDesks(hari: number, time: string, selaluKerja = false): DeskState[] {
  return AGEN.map((a) => {
    const r = LAPORAN[a.key] ?? {};
    return {
      desk: { key: a.key, room: a.ruang, floor: a.lantai ?? 1, appKey: a.appKey ?? 'inventori', color: a.warna, x: a.x, z: a.z },
      agen: a,
      doing: agentDoing(a.key.replace(/_ak$/, ''), hari, time, selaluKerja),
      bubble: r.ringkasan ? clip(r.ringkasan, 110) : null,
      waiting: r.menunggu ?? [],
      urgent: r.mendesak ?? [],
    };
  });
}

export function missionBoard(desks: readonly DeskState[]) {
  return {
    items: desks.flatMap((d) => d.waiting.map((text) => ({ key: d.agen.key, name: d.agen.nama, color: d.agen.warna, text }))),
    metrics: desks.flatMap((d) => (LAPORAN[d.agen.key]?.angka ?? []).map((m) => ({ ...m, name: d.agen.nama }))),
  };
}

/* ---------- timelapse ---------- */

export const LAPSE_SECONDS = BABAK.reduce((n, a) => n + a.detik, 0);

export function lapseAt(t: number): { time: string; act: number; title: string; inAct: number } {
  let s = ((t % LAPSE_SECONDS) + LAPSE_SECONDS) % LAPSE_SECONDS;
  for (let i = 0; i < BABAK.length; i++) {
    const a = BABAK[i]!;
    if (s < a.detik || i === BABAK.length - 1) {
      const m = Math.min(Math.floor(toMin(a.dari) + Math.min(1, s / a.detik) * (toMin(a.sampai) - toMin(a.dari))), toMin(a.sampai));
      return { time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, act: i, title: a.judul, inAct: s };
    }
    s -= a.detik;
  }
  return { time: BABAK[0]!.dari, act: 0, title: BABAK[0]!.judul, inAct: 0 };
}

/* ---------- agen santai: ngopi di dapur, lihat papan, ngobrol di sofa, ibadah ---------- */

export type IdleSpot =
  | 'meja'
  | 'papan'
  | 'kopi'
  | 'sofa'
  | 'ibadah'
  | 'server'
  | 'rooftop'
  | 'lounge'
  | 'pantry'
  | 'arsip'
  | 'rapat';
export const IDLE_LABEL: Record<IdleSpot, string> = {
  meja: 'siap menerima perintah',
  papan: 'lihat Mission Board',
  kopi: 'ngopi di dapur',
  sofa: 'main PS5 & santai',
  ibadah: 'wudhu & sholat di mushola',
  server: 'cek rak di ruang server',
  rooftop: 'nyantai di rooftop cafe',
  lounge: 'santai & diskusi di lounge',
  pantry: 'seduh kopi di pantry',
  arsip: 'cek berkas di ruang arsip',
  rapat: 'rapat tim di ruang rapat',
};

// Rotasi santai Lt.1 & Lt.2 per role: putaran terjadwal memadukan pasangan rekan pada spot sosial (sofa, kopi, rooftop,
// lounge, pantry, papan, server, arsip, ibadah) agar reaksi tim interaktif & nyata; lalu detik 64..96 rapat serentak.
const ROTATION_F1: Record<string, readonly IdleSpot[]> = {
  pm: ['kopi', 'sofa', 'papan', 'ibadah'],
  anomali: ['server', 'papan', 'ibadah', 'kopi'],
  developer: ['sofa', 'papan', 'kopi', 'server'],
  tester: ['sofa', 'ibadah', 'kopi', 'server'],
  techwriter: ['kopi', 'sofa', 'ibadah', 'papan'],
};
const ROTATION_F2: Record<string, readonly IdleSpot[]> = {
  pm_ak: ['rooftop', 'arsip', 'lounge', 'papan'],
  anomali_ak: ['rooftop', 'arsip', 'lounge', 'pantry'],
  developer_ak: ['lounge', 'rooftop', 'pantry', 'papan'],
  tester_ak: ['lounge', 'rooftop', 'pantry', 'arsip'],
  techwriter_ak: ['arsip', 'pantry', 'papan', 'rooftop'],
};
const FALLBACK_SPOTS_F1: readonly IdleSpot[] = ['papan', 'kopi', 'sofa', 'ibadah'];
const FALLBACK_SPOTS_F2: readonly IdleSpot[] = ['papan', 'pantry', 'lounge', 'rooftop'];

export function idleAt(key: string, t: number): { spot: IdleSpot; k: number; walking: boolean; cycle: number } {
  const idx = AGEN.findIndex((a) => a.key === key);
  const i = Math.max(0, idx);
  const isF2 = idx >= 0 && AGEN[idx]!.lantai === 2;
  const ease = (x: number) => x * x * (3 - 2 * x);
  const g = ((t % 96) + 96) % 96;

  // Jendela detik 64..96: seluruh tim pada masing-masing lantai rapat bersama di Ruang Rapat dengan kecepatan jalan standar.
  if (g >= 64) {
    const m = g - 64;
    if (m < 5.5) return { spot: 'rapat', k: ease(m / 5.5), walking: true, cycle: m };
    if (m < 26.5) return { spot: 'rapat', k: 1, walking: false, cycle: m };
    return { spot: 'rapat', k: 1 - ease((m - 26.5) / 5.5), walking: true, cycle: m };
  }

  const block = Math.floor(t / 96) * 2 + (g >= 32 ? 1 : 0);
  const inRound = g % 32;
  const stagger = (i % 5) * 0.9;
  const cycle = inRound - stagger;
  const spots = (isF2 ? ROTATION_F2[key] ?? FALLBACK_SPOTS_F2 : ROTATION_F1[key] ?? FALLBACK_SPOTS_F1);
  const spot = spots[((block % spots.length) + spots.length) % spots.length]!;

  if (cycle < 0) return { spot: 'meja', k: 0, walking: false, cycle: 28 };
  if (cycle < 5.2) return { spot, k: ease(cycle / 5.2), walking: true, cycle };
  if (cycle < 22.0) return { spot, k: 1, walking: false, cycle };
  if (cycle < 27.2) return { spot, k: 1 - ease((cycle - 22.0) / 5.2), walking: true, cycle };
  return { spot: 'meja', k: 0, walking: false, cycle };
}

/** URL: ?timelapse=1 (satu hari 30 detik), &rekam=1 (gambar per frame untuk skrip rekam), &jam=08.10 (jam tetap). */
export function params(q: URLSearchParams) {
  const jam = q.get('jam');
  return {
    lapse: q.get('timelapse') === '1',
    rec: q.get('rekam') === '1',
    time: jam && /^([01]\d|2[0-3])[:.][0-5]\d$/.test(jam) ? jam.replace('.', ':') : null,
    /** Default true: kantor contoh tetap bekerja di akhir pekan. ?libur=1 untuk jadwal sungguhan. */
    alwaysWork: q.get('libur') !== '1',
  };
}
