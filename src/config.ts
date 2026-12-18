/**
 * ✏️ UBAH DI SINI: nama kantor, ruangan, agen, jadwal, dan data contoh.
 * Semua yang tampil di kantor diambil dari file ini. Nama dan angka di bawah fiktif.
 */

import laporanAgen from './laporan.json';
import type { GayaId } from './gaya/daftar';

export const KANTOR = {
  nama: 'PT Aurora Tekno Global',
  /** Baris kecil di bawah nama (mis. nama perusahaan). */
  subjudul: 'IT Consultant & Financial Technology',
};

/**
 * Gaya 3D kantor (lihat README, "Ganti gaya 3D"): 'asli' | 'clay' | 'felt' | 'voxel' | 'vinyl' | 'diorama' | 'kayu' |
 * 'stickman' | 'pulau' | 'toko' | 'menara' | 'taman' | 'gedung30' | 'hologram' | 'angkringan' | 'pecellele' | 'bakso'. Bisa ditimpa lewat ?gaya=<id> atau pemilih di layar.
 */
export const GAYA: GayaId = 'asli';
/** Tombol pemilih gaya di pojok kanan bawah. false = sembunyikan (mis. untuk video final). */
export const TAMPIL_PEMILIH_GAYA = true;
/** true = kamera bergantian zoom ke tiap agen; false = posisi kamera tetap idle di tampilan luas kantor. */
export const KAMERA_SUTRADARA = false;
/** Pengali zoom kamera saat mode idle (< 1 lebih jauh/luas, > 1 lebih dekat). */
export const KAMERA_ZOOM = 0.8;

/**
 * Empat zona utama (total 22m × 17m = 374 m²):
 * Atas (z −8.5…−2.7): Ruang PM & Ruang Meeting | Tengah (z −2.7…3.5): Ruang Server & Ruang Kerja | Bawah (z 3.5…8.5): Ibadah, Santai & Dapur.
 */
export const RUANGAN = [
  { key: 'pm', label: 'Ruang PM', x0: -11, x1: -1, z0: -8.5, z1: -2.7, warna: '#e9d9c4', karpet: '#c85a3a' },
  { key: 'meeting', label: 'Ruang Meeting', x0: -1, x1: 11, z0: -8.5, z1: -2.7, warna: '#efe3cf', karpet: '#6b5b95' },
  { key: 'kerja', label: 'Ruang Kerja', x0: -11, x1: 11, z0: -2.7, z1: 3.5, warna: '#e3d6c6', karpet: '#4a6fa5' },
  { key: 'santai', label: 'Santai & Dapur', x0: -11, x1: 11, z0: 3.5, z1: 8.5, warna: '#eae2d3', karpet: '#2a9d8f' },
] as const;
export type RoomKey = (typeof RUANGAN)[number]['key'];

export interface Agen {
  key: string;
  nama: string;
  /** Tugasnya, satu baris. */
  tugas: string;
  ruang: RoomKey;
  /** Lantai penempatan (1 = Inventori, 2 = Akuntansi). */
  lantai?: 1 | 2;
  /** Aplikasi yang ditangani oleh actor. */
  appKey?: string;
  /** Warna baju. */
  warna: string;
  /** Posisi meja (x kiri–kanan −11…11, z belakang–depan −8.5…8.5). */
  x: number;
  z: number;
}

/** Sepuluh agen PDAM Specialist: 5 agen Aplikasi Inventori di Lantai 1 & 5 agen Aplikasi Akuntansi di Lantai 2. */
export const AGEN: Agen[] = [
  // Lantai 1 — Aplikasi Inventori
  { key: 'pm', nama: 'PM', tugas: 'Manajemen proyek Aplikasi Inventori', ruang: 'pm', lantai: 1, appKey: 'inventori', warna: '#e4572e', x: -4.95, z: -6.2 },
  { key: 'anomali', nama: 'Anomali', tugas: 'Audit anomali Aplikasi Inventori', ruang: 'pm', lantai: 1, appKey: 'inventori', warna: '#8e6bd8', x: -2.1, z: -6.2 },
  { key: 'developer', nama: 'Developer', tugas: 'Pengembangan Aplikasi Inventori', ruang: 'kerja', lantai: 1, appKey: 'inventori', warna: '#3a86ff', x: -3.8, z: 0.3 },
  { key: 'tester', nama: 'Tester', tugas: 'QA mutasi & stok Inventori', ruang: 'kerja', lantai: 1, appKey: 'inventori', warna: '#2a9d8f', x: -0.4, z: 0.3 },
  { key: 'techwriter', nama: 'Technical Writer', tugas: 'SDD, SOP & laporan Inventori', ruang: 'kerja', lantai: 1, appKey: 'inventori', warna: '#f2b134', x: 6.6, z: 0.3 },
  // Lantai 2 — Aplikasi Akuntansi
  { key: 'pm_ak', nama: 'PM Akuntansi', tugas: 'Manajemen proyek Aplikasi Akuntansi', ruang: 'pm', lantai: 2, appKey: 'akuntansi', warna: '#fb7185', x: -4.95, z: -6.2 },
  { key: 'anomali_ak', nama: 'Anomali Akuntansi', tugas: 'Audit jurnal & neraca Akuntansi', ruang: 'pm', lantai: 2, appKey: 'akuntansi', warna: '#c084fc', x: -2.1, z: -6.2 },
  { key: 'developer_ak', nama: 'Dev Akuntansi', tugas: 'Pengembangan Aplikasi Akuntansi', ruang: 'kerja', lantai: 2, appKey: 'akuntansi', warna: '#38bdf8', x: -3.8, z: 0.3 },
  { key: 'tester_ak', nama: 'Tester Akuntansi', tugas: 'QA jurnal & laporan Akuntansi', ruang: 'kerja', lantai: 2, appKey: 'akuntansi', warna: '#4ade80', x: -0.4, z: 0.3 },
  { key: 'techwriter_ak', nama: 'Tech Writer Akuntansi', tugas: 'Dokumentasi & laporan Akuntansi', ruang: 'kerja', lantai: 2, appKey: 'akuntansi', warna: '#fbbf24', x: 6.6, z: 0.3 },
];

export type Aktivitas = 'kerja' | 'laporan' | 'belajar' | 'meeting';

/** Jadwal kerja (WIB). `agen: '*'` = semua agen. `hari` 1 = Senin … 7 = Minggu. `menit` = lama tampil. */
export const JADWAL: { agen: string[] | '*'; mulai: string; menit: number; hari: number[]; aktivitas: Aktivitas; label: string }[] = [
  { agen: ['pm'], mulai: '07:32', menit: 30, hari: [1, 2, 3, 4, 5], aktivitas: 'kerja', label: 'sinkronisasi sprint PDAM…' },
  { agen: ['anomali'], mulai: '07:45', menit: 35, hari: [1, 2, 3, 4, 5], aktivitas: 'kerja', label: 'audit anomali kartu stok Inventori…' },
  { agen: ['developer'], mulai: '07:58', menit: 40, hari: [1, 2, 3, 4, 5], aktivitas: 'kerja', label: 'coding modul Aplikasi Inventori…' },
  { agen: ['tester'], mulai: '08:10', menit: 35, hari: [1, 2, 3, 4, 5], aktivitas: 'kerja', label: 'uji FIFO & stock opname Inventori…' },
  { agen: ['techwriter'], mulai: '08:20', menit: 30, hari: [1, 2, 3, 4, 5], aktivitas: 'kerja', label: 'menyusun SOP Aplikasi Inventori…' },
  { agen: '*', mulai: '09:00', menit: 30, hari: [1, 2, 3, 4, 5], aktivitas: 'meeting', label: 'rapat koordinasi tim PDAM…' },
  { agen: '*', mulai: '15:42', menit: 25, hari: [1, 2, 3, 4, 5], aktivitas: 'laporan', label: 'menulis laporan harian…' },
  { agen: '*', mulai: '20:00', menit: 120, hari: [1, 2, 3, 4, 5, 6, 7], aktivitas: 'belajar', label: 'belajar malam…' },
];

/** Jam kantor: di luar jadwal, agen "siap menerima perintah" (atau ngopi, lihat papan, ngobrol). */
export const JAM_KANTOR = { buka: '07:30', tutup: '18:00' };

export interface Laporan {
  /** Ringkasan hari ini (gelembung di atas kepala). */
  ringkasan?: string;
  /** Butir yang menunggu keputusanmu (tanda "!" dan Mission Board). */
  menunggu?: string[];
  /** Butir mendesak (mejanya berkedip). */
  mendesak?: string[];
  /** Angka hari ini (Mission Board). Jangan isi nominal uang kalau videonya mau dibagikan. */
  angka?: { label: string; nilai: string }[];
}

/**
 * Laporan hari ini per agen. Ini data contoh; untuk data asli, isi dari API/JSON agenmu (lihat README, "Sambungkan agen
 * asli").
 */
export const LAPORAN: Record<string, Laporan> = laporanAgen;

/** Timelapse: satu hari dalam empat babak (detik = lama tiap babak di video). */
export const BABAK = [
  { dari: '07:28', sampai: '08:44', detik: 8, judul: 'Pagi · audit & sprint PDAM' },
  { dari: '08:58', sampai: '09:28', detik: 8, judul: 'Rapat · koordinasi tim PDAM' },
  { dari: '15:36', sampai: '16:10', detik: 7, judul: 'Sore · laporan harian' },
  { dari: '19:52', sampai: '20:26', detik: 7, judul: 'Malam · belajar' },
];
