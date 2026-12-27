/**
 * Mesin navigasi, kolisi dinding, deteksi ruangan, dan akses tangga Lantai 1 <-> Lantai 2
 * untuk mode jalan-jalan CEO (First-Person & Third-Person) di Kantor AI 3D.
 */

export const CEO_FLOOR2_Y = 3.65;
export const CEO_WALK_SPEED = 2.95;
export const CEO_RUN_SPEED = 4.95;
export const CEO_RADIUS = 0.28;

export type CeoCameraView = 'first' | 'third';

export interface CeoPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

const STAIR_X_ENTRY = 10.9;
const STAIR_X_MIN = 11.02;
const STAIR_X_MAX = 12.22;
const STAIR_Z_START = 3.2;
const STAIR_Z_END = -1.6;
const STAIR_LANDING_Z_MIN = -2.55;
const STAIR_BOTTOM_Z_MAX = 3.65;

export interface CeoSeatSpot {
  id: string;
  floor: 1 | 2;
  label: string;
  x: number;
  yOffset: number;
  z: number;
  rotY: number;
  deskKey?: string;
}

/** Menghitung elevasi Y pada koridor tangga eksterior (sisi timur gedung). */
export function ceoStairElevationAt(z: number): number {
  if (z >= STAIR_Z_START) return 0;
  if (z <= STAIR_Z_END) return CEO_FLOOR2_Y;
  const u = (STAIR_Z_START - z) / (STAIR_Z_START - STAIR_Z_END);
  return Math.max(0, Math.min(1, u)) * CEO_FLOOR2_Y;
}

export function ceoFloorAtY(y: number): 1 | 2 {
  return y >= CEO_FLOOR2_Y * 0.5 ? 2 : 1;
}

export function isOnExteriorStairs(x: number): boolean {
  return x > STAIR_X_ENTRY;
}

/** Mengembalikan nama ruangan berdasarkan koordinat 3D CEO. */
export function ceoRoomNameAt(x: number, y: number, z: number): string {
  if (isOnExteriorStairs(x)) return 'Tangga Lt. 1 ↔ Lt. 2';
  const floor = ceoFloorAtY(y);
  if (z < -2.7) {
    return x < -1.0 ? 'Ruang PM & Anomali' : 'Ruang Meeting';
  }
  if (z < 3.5) {
    if (x < -7.2) return floor === 1 ? 'Ruang Server' : 'Ruang Arsip Audit';
    return 'Ruang Kerja Utama';
  }
  if (x < -4.8) return floor === 1 ? 'Mushola' : 'Rooftop Cafe';
  if (x < 2.8) return 'Santai & Lounge';
  return 'Dapur & Pantry';
}

export function teleportCeoToFloor(floor: 1 | 2): CeoPose {
  return {
    x: 3.55,
    y: floor === 2 ? CEO_FLOOR2_Y : 0,
    z: 2.15,
    yaw: 0,
    pitch: -0.04,
  };
}

export interface WallBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const INTERIOR_WALLS: readonly WallBox[] = [
  // Sekat antara Ruang PM & Ruang Meeting
  { x0: -1.1, x1: -0.9, z0: -8.5, z1: -2.7 },
  // Sekat selatan Zona Atas (z = -2.7), terbuka di pintu Ruang PM [-4.2..-2.8] & Meeting [4.1..5.6]
  { x0: -11.0, x1: -4.2, z0: -2.8, z1: -2.6 },
  { x0: -2.8, x1: 4.1, z0: -2.8, z1: -2.6 },
  { x0: 5.6, x1: 11.0, z0: -2.8, z1: -2.6 },
  // Sekat Ruang Server / Arsip (x = -7.2), terbuka di pintu [1.6..2.8]
  { x0: -7.28, x1: -7.12, z0: -2.7, z1: 1.6 },
  { x0: -7.28, x1: -7.12, z0: 2.8, z1: 3.5 },
  // Sekat selatan Ruang Kerja (z = 3.5), terbuka di pintu koridor [2.8..4.3]
  { x0: -11.0, x1: 2.8, z0: 3.4, z1: 3.6 },
  { x0: 4.3, x1: 11.0, z0: 3.4, z1: 3.6 },
  // Sekat Mushola / Rooftop Cafe (x = -4.8), terbuka di [3.5..5.4]
  { x0: -4.9, x1: -4.7, z0: 5.4, z1: 8.5 },
  // Sekat Dapur / Pantry (x = 2.8), terbuka di [3.5..5.8]
  { x0: 2.7, x1: 2.9, z0: 5.8, z1: 8.5 },
];

/** Benda & furnitur solid di kedua lantai (meja kerja, seluruh kursi, rak dinding, AC berdiri, tanaman, tempat sampah, & lounge). */
const COMMON_OBSTACLES: readonly WallBox[] = [
  // Meja Kerja 5 agen per lantai
  { x0: -5.68, x1: -4.22, z0: -6.62, z1: -5.78 }, // Meja PM
  { x0: -2.85, x1: -1.35, z0: -6.62, z1: -5.78 }, // Meja Anomali
  { x0: -4.55, x1: -3.05, z0: -0.14, z1: 0.72 }, // Meja Developer
  { x0: -1.15, x1: 0.35, z0: -0.14, z1: 0.72 }, // Meja Tester
  { x0: 5.85, x1: 7.35, z0: -0.14, z1: 0.72 }, // Meja Technical Writer
  // Kursi Kerja Utama 5 agen per lantai
  { x0: -5.23, x1: -4.67, z0: -7.24, z1: -6.66 }, // Kursi PM
  { x0: -2.38, x1: -1.82, z0: -7.24, z1: -6.66 }, // Kursi Anomali
  { x0: -4.08, x1: -3.52, z0: 0.74, z1: 1.32 }, // Kursi Developer
  { x0: -0.68, x1: -0.12, z0: 0.74, z1: 1.32 }, // Kursi Tester
  { x0: 6.32, x1: 6.88, z0: 0.74, z1: 1.32 }, // Kursi Technical Writer
  // Kursi Tamu di setiap meja agen
  { x0: -5.66, x1: -5.14, z0: -5.46, z1: -4.94 }, // Kursi Tamu PM kiri
  { x0: -4.76, x1: -4.24, z0: -5.46, z1: -4.94 }, // Kursi Tamu PM kanan
  { x0: -2.36, x1: -1.84, z0: -5.44, z1: -4.92 }, // Kursi Tamu Anomali
  { x0: -3.02, x1: -2.48, z0: 0.04, z1: 0.56 }, // Kursi Tamu Developer
  { x0: 0.38, x1: 0.92, z0: 0.04, z1: 0.56 }, // Kursi Tamu Tester
  { x0: 7.38, x1: 7.92, z0: 0.04, z1: 0.56 }, // Kursi Tamu Technical Writer
  // Tempat sampah & APAR bersama
  { x0: -6.08, x1: -5.72, z0: -5.98, z1: -5.62 },
  { x0: -1.43, x1: -1.07, z0: -5.98, z1: -5.62 },
  { x0: -7.63, x1: -7.27, z0: -3.58, z1: -3.22 },
  { x0: -3.33, x1: -2.97, z0: 0.74, z1: 1.1 },
  { x0: 0.07, x1: 0.43, z0: 0.74, z1: 1.1 },
  { x0: 7.07, x1: 7.43, z0: 0.74, z1: 1.1 },
  { x0: -2.78, x1: -2.42, z0: 2.78, z1: 3.12 }, // APAR Ruang Kerja
  // Rak, lemari, tanaman, & standing AC bersama
  { x0: -7.58, x1: -6.22, z0: -8.45, z1: -8.0 }, // Rak Ruang PM
  { x0: -6.68, x1: -5.52, z0: -2.55, z1: -2.02 }, // Lemari kerja kiri
  { x0: 6.62, x1: 7.78, z0: -2.55, z1: -2.02 }, // Dispenser/lemari kerja kanan
  { x0: 5.95, x1: 6.45, z0: -2.58, z1: -2.14 }, // Standing AC Ruang Kerja
  { x0: -1.8, x1: -1.2, z0: -8.05, z1: -7.45 }, // Tanaman PM kanan atas
  { x0: -6.8, x1: -6.2, z0: -1.8, z1: -1.2 }, // Tanaman Kerja kiri
  { x0: 10.15, x1: 10.8, z0: 0.05, z1: 0.65 }, // Tanaman Kerja timur
  { x0: 0.9, x1: 1.4, z0: 3.65, z1: 4.05 }, // Standing AC Lounge
  { x0: 3.12, x1: 3.58, z0: 7.5, z1: 8.0 }, // Standing AC Dapur/Pantry
  { x0: 4.1, x1: 4.7, z0: 7.7, z1: 8.3 }, // Tanaman Dapur/Pantry
  { x0: 10.0, x1: 10.7, z0: 7.5, z1: 8.2 }, // Tanaman pojok tenggara
  // Zona Game / Executive Lounge (-4.8 .. 2.8, z: 3.5 .. 8.5)
  { x0: -1.98, x1: 0.18, z0: 3.58, z1: 4.08 }, // Rak TV utara lounge
  { x0: -4.65, x1: -4.08, z0: 5.78, z1: 8.15 }, // Rak PS5 / HUD Monitor
  { x0: 1.75, x1: 2.68, z0: 5.7, z1: 8.3 }, // Sofa panjang timur
  { x0: -0.95, x1: 0.45, z0: 5.22, z1: 6.22 }, // Sofa 2-seater miring
  { x0: -2.98, x1: -2.12, z0: 5.22, z1: 6.08 }, // Kursi lengan tunggal
  { x0: -1.2, x1: 0.1, z0: 6.62, z1: 7.78 }, // Meja tamu lounge
  { x0: 2.0, x1: 2.4, z0: 5.22, z1: 5.62 }, // Lampu berdiri lounge
  { x0: -4.58, x1: -3.92, z0: 7.85, z1: 8.45 }, // Tanaman pojok lounge
  { x0: 2.0, x1: 2.42, z0: 7.88, z1: 8.45 }, // Tempat sampah lounge
];

/** Benda & furnitur solid khusus Lantai 1. */
const FLOOR1_OBSTACLES: readonly WallBox[] = [
  // Ruang PM Lt.1: TV, formasi sofa U, meja tamu, piano, gitar, tanaman
  { x0: -10.95, x1: -10.4, z0: -5.9, z1: -3.9 },
  { x0: -9.75, x1: -8.55, z0: -8.15, z1: -7.25 }, // Keyboard piano + bangku
  { x0: -10.75, x1: -10.05, z0: -8.2, z1: -7.5 }, // Gitar akustik
  { x0: -10.75, x1: -10.05, z0: -3.55, z1: -2.9 }, // Tanaman PM barat daya
  { x0: -7.85, x1: -7.02, z0: -5.9, z1: -3.9 }, // Sofa timur U
  { x0: -9.7, x1: -8.0, z0: -6.68, z1: -5.94 }, // Sofa utara U
  { x0: -9.7, x1: -8.0, z0: -3.81, z1: -3.08 }, // Sofa selatan U
  { x0: -9.25, x1: -8.55, z0: -5.42, z1: -4.38 }, // Meja tamu U
  // Ruang Meeting Lt.1: TV + Meja rapat oak 3.6m + 6 Kursi Meeting + Tanaman + Tempat sampah
  { x0: 3.8, x1: 6.2, z0: -8.5, z1: -8.0 },
  { x0: 3.18, x1: 6.82, z0: -6.28, z1: -4.72 },
  { x0: 2.52, x1: 3.08, z0: -5.75, z1: -5.25 }, // Kursi Meeting barat
  { x0: 3.85, x1: 4.35, z0: -6.82, z1: -6.28 }, // Kursi Meeting utara kiri
  { x0: 5.65, x1: 6.15, z0: -6.82, z1: -6.28 }, // Kursi Meeting utara kanan
  { x0: 3.85, x1: 4.35, z0: -4.72, z1: -4.18 }, // Kursi Meeting selatan kiri
  { x0: 5.65, x1: 6.15, z0: -4.72, z1: -4.18 }, // Kursi Meeting selatan kanan
  { x0: 6.92, x1: 7.48, z0: -5.75, z1: -5.25 }, // Kursi Meeting timur
  { x0: 9.6, x1: 10.0, z0: -3.7, z1: -3.3 }, // Tempat sampah Meeting
  { x0: 9.95, x1: 10.65, z0: -8.15, z1: -7.45 },
  // Ruang Server Lt.1
  { x0: -10.95, x1: -10.2, z0: -2.0, z1: 3.1 }, // 4 rak server + UPS
  { x0: -8.25, x1: -7.75, z0: -2.25, z1: -0.9 }, // Tabung FM-200 + tempat sampah
  // Ruang Kerja Lt.1 ekstra
  { x0: 8.9, x1: 10.3, z0: -2.48, z1: -2.02 }, // Rak buku timur
  { x0: -6.05, x1: -5.15, z0: 2.62, z1: 3.22 }, // Meja printer
  { x0: -4.7, x1: -4.1, z0: 2.62, z1: 3.22 }, // Tanaman selatan kerja
  // Mushola & Wudhu Lt.1
  { x0: -10.25, x1: -6.55, z0: 3.55, z1: 4.25 }, // Bak wudhu & keran
  { x0: -5.75, x1: -4.95, z0: 6.4, z1: 8.25 }, // Lemari mukena & keranjang
  { x0: -10.8, x1: -10.1, z0: 7.7, z1: 8.4 }, // Tanaman pojok mushola
  // Cafe Bar Kayu Lt.1
  { x0: 4.82, x1: 10.2, z0: 3.6, z1: 4.38 }, // Meja racik, kulkas, dispenser, bin
  { x0: 5.42, x1: 8.78, z0: 5.5, z1: 6.42 }, // Island Cafe Bar Kayu
  { x0: 5.46, x1: 8.7, z0: 6.52, z1: 6.96 }, // 5 Kursi Bar Stool Cafe
  { x0: 8.85, x1: 9.25, z0: 7.4, z1: 7.8 }, // Tempat sampah cafe
];

/** Benda & furnitur solid khusus Lantai 2. */
const FLOOR2_OBSTACLES: readonly WallBox[] = [
  // Ruang PM Lt.2: sayap meja L, partisi kisi, meja konsultasi, 2 swivel chair, bench, credenza, lampu, brankas
  { x0: -6.28, x1: -5.65, z0: -6.78, z1: -5.45 },
  { x0: -6.78, x1: -6.52, z0: -7.75, z1: -4.85 },
  { x0: -10.92, x1: -10.45, z0: -5.9, z1: -3.9 },
  { x0: -9.55, x1: -8.15, z0: -5.6, z1: -4.2 }, // Meja konsultasi bundar
  { x0: -9.21, x1: -8.49, z0: -6.46, z1: -5.74 }, // Swivel chair utara
  { x0: -10.26, x1: -9.54, z0: -5.26, z1: -4.54 }, // Swivel chair barat
  { x0: -8.02, x1: -7.28, z0: -5.7, z1: -4.1 }, // Bench eksekutif
  { x0: -10.42, x1: -9.98, z0: -3.65, z1: -3.25 }, // Lampu berdiri PM Lt.2
  { x0: -10.75, x1: -9.95, z0: -8.25, z1: -7.45 }, // Brankas besi
  // Ruang Meeting Lt.2: TV, Meja Bundar 2.76m + 6 Kursi, Podium, Briefing Sofa & Coffee table, Easel, Credenza, Tanaman
  { x0: 2.0, x1: 4.4, z0: -8.5, z1: -8.05 },
  { x0: 1.82, x1: 4.58, z0: -6.88, z1: -4.12 },
  { x0: 1.22, x1: 1.78, z0: -5.78, z1: -5.22 }, // Kursi bundar 1
  { x0: 2.08, x1: 2.62, z0: -7.28, z1: -6.72 }, // Kursi bundar 2
  { x0: 3.78, x1: 4.32, z0: -7.28, z1: -6.72 }, // Kursi bundar 3
  { x0: 4.62, x1: 5.18, z0: -5.78, z1: -5.22 }, // Kursi bundar 4
  { x0: 3.78, x1: 4.32, z0: -4.28, z1: -3.72 }, // Kursi bundar 5
  { x0: 2.08, x1: 2.62, z0: -4.28, z1: -3.72 }, // Kursi bundar 6
  { x0: 5.85, x1: 6.55, z0: -7.5, z1: -6.9 },
  { x0: 7.62, x1: 8.78, z0: -5.4, z1: -4.8 },
  { x0: 7.22, x1: 9.18, z0: -4.48, z1: -3.72 },
  { x0: 9.35, x1: 10.35, z0: -7.65, z1: -6.75 },
  { x0: 10.15, x1: 10.8, z0: -5.95, z1: -4.45 },
  { x0: 0.05, x1: 0.65, z0: -8.1, z1: -7.5 }, // Tanaman meeting Lt.2
  { x0: 10.2, x1: 10.6, z0: -3.7, z1: -3.3 }, // Tempat sampah meeting Lt.2
  // Ruang Arsip Lt.2: Compactus, Focus Call booth walls + kursi, Meja Scanner + kursi, shredder & bin
  { x0: -10.9, x1: -10.15, z0: -0.7, z1: 2.6 },
  { x0: -10.12, x1: -8.4, z0: -2.55, z1: -1.82 },
  { x0: -9.42, x1: -8.98, z0: -1.67, z1: -1.23 }, // Kursi bilik Focus Call
  { x0: -8.85, x1: -8.05, z0: -0.45, z1: 0.95 }, // Meja scanner
  { x0: -8.02, x1: -7.48, z0: -0.02, z1: 0.52 }, // Kursi scanner arsip
  { x0: -8.9, x1: -7.8, z0: 2.65, z1: 3.08 }, // Shredder & bak biru arsip
  // Ruang Kerja Lt.2 ekstra
  { x0: -6.02, x1: -4.52, z0: 2.6, z1: 3.3 }, // Mesin fotokopi & bak biru
  { x0: -4.42, x1: -3.98, z0: 2.75, z1: 3.2 }, // Air Purifier Kerja Lt.2
  { x0: 8.2, x1: 9.9, z0: -2.48, z1: -1.96 }, // Loker 6 pintu
  { x0: 10.1, x1: 10.6, z0: -0.35, z1: 0.05 }, // Kiosk absensi
  // Rooftop Cafe Outdoor Lt.2
  { x0: -9.2, x1: -6.4, z0: 3.6, z1: 4.25 }, // Mini Coffee Bar
  { x0: -10.7, x1: -10.0, z0: 4.3, z1: 5.9 }, // Planter box utara
  { x0: -10.7, x1: -10.0, z0: 6.7, z1: 8.3 }, // Planter box selatan
  { x0: -9.52, x1: -7.78, z0: 5.1, z1: 6.0 }, // Meja bistro 1 + 2 kursi
  { x0: -7.12, x1: -5.38, z0: 6.9, z1: 7.8 }, // Meja bistro 2 + 2 kursi
  { x0: -9.52, x1: -7.78, z0: 7.1, z1: 8.0 }, // Meja bistro 3 + 2 kursi
  { x0: -5.55, x1: -5.12, z0: 6.0, z1: 6.4 }, // Tempat sampah rooftop
  { x0: -5.68, x1: -5.02, z0: 7.68, z1: 8.32 }, // Tanaman rooftop
  // Modern Office Pantry Lt.2
  { x0: 4.2, x1: 10.65, z0: 3.6, z1: 4.55 }, // Kulkas, dispenser, pantry cabinet, vending machine, bin
  { x0: 5.62, x1: 8.78, z0: 5.75, z1: 6.75 }, // Meja makan Bistro Pantry
  { x0: 5.75, x1: 8.65, z0: 6.78, z1: 7.32 }, // 5 Kursi Bistro Pantry
  { x0: 9.15, x1: 9.55, z0: 7.4, z1: 7.8 }, // Tempat sampah pantry
];

export function getFloorObstacles(floor: 1 | 2): readonly WallBox[] {
  return floor === 2 ? FLOOR2_OBSTACLES : FLOOR1_OBSTACLES;
}

function hitsBox(x: number, z: number, r: number, b: WallBox): boolean {
  return x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1;
}

export function isWalkableForFloor(x: number, floor: 1 | 2, z: number, r = 0.24): boolean {
  if (z < -8.5 + r || z > 8.5 - r) return false;
  if (x < -11.0 + r || x + r > 10.98) return false;
  for (const w of INTERIOR_WALLS) if (hitsBox(x, z, r, w)) return false;
  for (const ob of COMMON_OBSTACLES) if (hitsBox(x, z, r, ob)) return false;
  for (const ob of getFloorObstacles(floor)) if (hitsBox(x, z, r, ob)) return false;
  return true;
}

function isWalkable(x: number, y: number, z: number, r = CEO_RADIUS): boolean {
  if (z < -8.5 + r || z > 8.5 - r) return false;
  if (x < -11.0 + r) return false;

  // Area tangga eksterior di sisi timur (x > STAIR_X_ENTRY)
  if (x > STAIR_X_ENTRY) {
    if (x + r > STAIR_X_MAX + 0.16) return false;
    if (z - r < STAIR_LANDING_Z_MIN || z + r > STAIR_BOTTOM_Z_MAX) return false;
    return true;
  }

  const floor = ceoFloorAtY(y);
  // Cegah keluar melewati tepi timur lantai kecuali di mulut tangga sesuai ketinggian lantai
  if (x + r > 10.98) {
    const inBottomGate = floor === 1 && z >= 1.75 && z <= 3.12;
    const inTopGate = floor === 2 && z >= -2.35 && z <= -1.25;
    if (!inBottomGate && !inTopGate) return false;
  }

  for (const w of INTERIOR_WALLS) {
    if (hitsBox(x, z, r, w)) return false;
  }
  for (const ob of COMMON_OBSTACLES) {
    if (hitsBox(x, z, r, ob)) return false;
  }
  for (const ob of getFloorObstacles(floor)) {
    if (hitsBox(x, z, r, ob)) return false;
  }
  return true;
}

/** Mengembalikan posisi lantai aman saat CEO berdiri keluar dari kursi atau sofa, menghindari aktor lain bila perlu. */
export function stepOutOfSeat(
  seat: CeoSeatSpot,
  avoidActors: readonly { x: number; z: number; r?: number }[] = [],
): CeoPose {
  const y = seat.floor === 2 ? CEO_FLOOR2_Y : 0;
  const clearOfActors = (cx: number, cz: number) =>
    avoidActors.every((a) => Math.hypot(cx - a.x, cz - a.z) >= CEO_RADIUS + (a.r ?? 0.26));
  if (isWalkable(seat.x, y, seat.z, CEO_RADIUS) && clearOfActors(seat.x, seat.z)) {
    return { x: seat.x, y, z: seat.z, yaw: seat.rotY, pitch: -0.04 };
  }
  const fx = -Math.sin(seat.rotY);
  const fz = -Math.cos(seat.rotY);
  const dirs: [number, number][] = [
    [fx, fz],
    [-fx, -fz],
    [-fz, fx],
    [fz, -fx],
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
    [0.707, 0.707],
    [-0.707, 0.707],
    [0.707, -0.707],
    [-0.707, -0.707],
  ];
  for (const dist of [0.58, 0.76, 0.96, 1.18, 1.4]) {
    for (const [dx, dz] of dirs) {
      const cx = seat.x + dx * dist;
      const cz = seat.z + dz * dist;
      if (isWalkable(cx, y, cz, CEO_RADIUS) && clearOfActors(cx, cz)) {
        return { x: cx, y, z: cz, yaw: seat.rotY, pitch: -0.04 };
      }
    }
  }
  for (const dist of [0.58, 0.76, 0.96, 1.18, 1.4]) {
    for (const [dx, dz] of dirs) {
      const cx = seat.x + dx * dist;
      const cz = seat.z + dz * dist;
      if (isWalkable(cx, y, cz, CEO_RADIUS)) {
        return { x: cx, y, z: cz, yaw: seat.rotY, pitch: -0.04 };
      }
    }
  }
  return { x: seat.x, y, z: seat.z, yaw: seat.rotY, pitch: -0.04 };
}

function hasLineOfSight(ax: number, az: number, bx: number, bz: number, floor: 1 | 2, r = 0.22): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(dist / 0.16));
  for (let i = 1; i < steps; i++) {
    const u = i / steps;
    const x = ax + (bx - ax) * u;
    const z = az + (bz - az) * u;
    if (!isWalkableForFloor(x, floor, z, r)) return false;
  }
  return true;
}

const GRID_STEP = 0.4;
const GRID_X0 = -10.8;
const GRID_Z0 = -8.2;
const GRID_W = 55; // -10.8 .. +10.8
const GRID_H = 42; // -8.2 .. +8.2
const PATH_CACHE = new Map<string, [number, number][]>();

function nearestWalkableCell(x: number, z: number, floor: 1 | 2): [number, number] {
  const ix0 = Math.max(0, Math.min(GRID_W - 1, Math.round((x - GRID_X0) / GRID_STEP)));
  const iz0 = Math.max(0, Math.min(GRID_H - 1, Math.round((z - GRID_Z0) / GRID_STEP)));
  if (isWalkableForFloor(GRID_X0 + ix0 * GRID_STEP, floor, GRID_Z0 + iz0 * GRID_STEP, 0.22)) {
    return [ix0, iz0];
  }
  let best: [number, number] = [ix0, iz0];
  let bestD = 9999;
  for (let rad = 1; rad <= 6; rad++) {
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const ix = ix0 + dx;
        const iz = iz0 + dz;
        if (ix < 0 || ix >= GRID_W || iz < 0 || iz >= GRID_H) continue;
        const wx = GRID_X0 + ix * GRID_STEP;
        const wz = GRID_Z0 + iz * GRID_STEP;
        if (isWalkableForFloor(wx, floor, wz, 0.22)) {
          const d = Math.hypot(wx - x, wz - z);
          if (d < bestD) {
            bestD = d;
            best = [ix, iz];
          }
        }
      }
    }
    if (bestD < 9999) break;
  }
  return best;
}

/**
 * Menghitung jalur bebas hambatan furnitur & dinding di antara dua titik pada lantai terkait untuk aktor.
 */
export function findWalkableFloorPath(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  floor: 1 | 2,
): [number, number][] {
  if (Math.hypot(toX - fromX, toZ - fromZ) < 0.08) {
    return [[fromX, fromZ], [toX, toZ]];
  }
  if (hasLineOfSight(fromX, fromZ, toX, toZ, floor, 0.22)) {
    return [[fromX, fromZ], [toX, toZ]];
  }

  const [sx, sz] = nearestWalkableCell(fromX, fromZ, floor);
  const [gx, gz] = nearestWalkableCell(toX, toZ, floor);
  const cacheKey = `${floor}:${sx}:${sz}:${gx}:${gz}`;
  const cached = PATH_CACHE.get(cacheKey);
  if (cached) {
    return [[fromX, fromZ], ...cached, [toX, toZ]];
  }

  const total = GRID_W * GRID_H;
  const gScore = new Float32Array(total).fill(1e9);
  const fScore = new Float32Array(total).fill(1e9);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open: number[] = [];

  const startIdx = sz * GRID_W + sx;
  const goalIdx = gz * GRID_W + gx;
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(gx - sx, gz - sz);
  open.push(startIdx);

  const cellOk = (ix: number, iz: number) =>
    ix >= 0 && ix < GRID_W && iz >= 0 && iz < GRID_H && isWalkableForFloor(GRID_X0 + ix * GRID_STEP, floor, GRID_Z0 + iz * GRID_STEP, 0.22);

  while (open.length) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]!]! < fScore[open[bestPos]!]!) bestPos = i;
    }
    const cur = open.splice(bestPos, 1)[0]!;
    if (cur === goalIdx) break;
    if (closed[cur]) continue;
    closed[cur] = 1;

    const cx = cur % GRID_W;
    const cz = (cur / GRID_W) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!cellOk(nx, nz)) continue;
      if (dx !== 0 && dz !== 0 && (!cellOk(cx + dx, cz) || !cellOk(cx, cz + dz))) continue;
      const nIdx = nz * GRID_W + nx;
      if (closed[nIdx]) continue;
      const tentG = gScore[cur]! + (dx !== 0 && dz !== 0 ? 1.4142 : 1);
      if (tentG < gScore[nIdx]!) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentG;
        fScore[nIdx] = tentG + Math.hypot(gx - nx, gz - nz);
        open.push(nIdx);
      }
    }
  }

  const rawPts: [number, number][] = [];
  let cur = goalIdx;
  if (cameFrom[cur] !== -1 || cur === startIdx) {
    while (cur !== -1) {
      const ix = cur % GRID_W;
      const iz = (cur / GRID_W) | 0;
      rawPts.push([Number((GRID_X0 + ix * GRID_STEP).toFixed(2)), Number((GRID_Z0 + iz * GRID_STEP).toFixed(2))]);
      if (cur === startIdx) break;
      cur = cameFrom[cur]!;
    }
    rawPts.reverse();
  }

  // Perhalus jalur (line-of-sight string pulling) agar langkah aktor lurus & alami
  const smoothed: [number, number][] = [];
  if (rawPts.length) {
    let anchor = 0;
    smoothed.push(rawPts[0]!);
    while (anchor < rawPts.length - 1) {
      let far = rawPts.length - 1;
      while (far > anchor + 1) {
        if (hasLineOfSight(rawPts[anchor]![0], rawPts[anchor]![1], rawPts[far]![0], rawPts[far]![1], floor, 0.22)) {
          break;
        }
        far--;
      }
      smoothed.push(rawPts[far]!);
      anchor = far;
    }
  }

  if (PATH_CACHE.size > 300) PATH_CACHE.clear();
  PATH_CACHE.set(cacheKey, smoothed);
  return [[fromX, fromZ], ...smoothed, [toX, toZ]];
}

/**
 * Menggerakkan posisi CEO dengan sliding wall/furniture/actor collision serta transisi elevasi tangga Lt.1 <-> Lt.2.
 */
export function stepCeoPosition(
  cur: { x: number; y: number; z: number },
  dx: number,
  dz: number,
  avoidActors: readonly { x: number; z: number; r?: number }[] = [],
): { x: number; y: number; z: number } {
  let nx = cur.x;
  let ny = cur.y;
  let nz = cur.z;

  const hitsActor = (tx: number, tz: number, refX: number, refZ: number) => {
    for (const a of avoidActors) {
      const minD = CEO_RADIUS + (a.r ?? 0.26);
      const dCand = Math.hypot(tx - a.x, tz - a.z);
      if (dCand < minD) {
        const dRef = Math.hypot(refX - a.x, refZ - a.z);
        if (dCand <= dRef + 1e-4) return true;
      }
    }
    return false;
  };

  const canStep = (tx: number, ty: number, tz: number, refX: number, refZ: number) =>
    isWalkable(tx, ty, tz) && !hitsActor(tx, tz, refX, refZ);

  const wasOnStairs = isOnExteriorStairs(cur.x);
  const candX = cur.x + dx;

  if (wasOnStairs) {
    if (candX <= STAIR_X_ENTRY) {
      // Keluar dari tangga menuju Lantai 1 (mulut bawah) atau Lantai 2 (bordes atas)
      if (ny < 1.3 && nz >= 1.75 && nz <= 3.7) {
        const exitZ = Math.min(3.1, Math.max(1.82, nz));
        if (canStep(candX, 0, exitZ, cur.x, cur.z)) {
          nx = candX;
          nz = exitZ;
          ny = 0;
        }
      } else if (ny >= CEO_FLOOR2_Y - 1.3 && nz >= -2.68 && nz <= -1.15) {
        const exitZ = Math.min(-1.3, Math.max(-2.3, nz));
        if (canStep(candX, CEO_FLOOR2_Y, exitZ, cur.x, cur.z)) {
          nx = candX;
          nz = exitZ;
          ny = CEO_FLOOR2_Y;
        }
      }
      // Di pertengahan tangga (bukan mulut Lt.1 / Lt.2), tahan agar tidak menembus tembok luar
      if (nx > STAIR_X_ENTRY) {
        nx = Math.max(STAIR_X_MIN, Math.min(STAIR_X_MAX, candX));
      }
    } else if (canStep(candX, ny, nz, cur.x, cur.z)) {
      nx = Math.min(STAIR_X_MAX, candX);
    }
  } else if (candX > STAIR_X_ENTRY) {
    // Masuk ke tangga dari dalam lantai hanya melalui mulut tangga yang sesuai
    const onFloor1Gate = ny < CEO_FLOOR2_Y * 0.5 && nz >= 1.75 && nz <= 3.12;
    const onFloor2Gate = ny >= CEO_FLOOR2_Y * 0.5 && nz >= -2.35 && nz <= -1.25;
    if ((onFloor1Gate || onFloor2Gate) && canStep(candX, ny, nz, cur.x, cur.z)) {
      nx = Math.min(STAIR_X_MAX, candX);
    }
  } else if (canStep(candX, ny, nz, cur.x, cur.z)) {
    nx = candX;
  }

  const candZ = nz + dz;
  if (canStep(nx, ny, candZ, nx, nz)) {
    nz = candZ;
  }

  if (isOnExteriorStairs(nx)) {
    nx = Math.min(STAIR_X_MAX, nx);
    ny = ceoStairElevationAt(nz);
  } else {
    ny = ny >= CEO_FLOOR2_Y * 0.5 ? CEO_FLOOR2_Y : 0;
  }

  return { x: nx, y: ny, z: nz };
}

/** Membangun daftar seluruh titik kursi/meja di Lantai 1 & Lantai 2 yang dapat diduduki CEO. */
export function buildAllCeoSeats(
  desks: readonly { desk: { key: string; x: number; z: number; room: string; floor?: 1 | 2 }; agen: { nama: string } }[],
): CeoSeatSpot[] {
  const seats: CeoSeatSpot[] = [];

  const seatFwd = (x: number, z: number, rotY: number, d = 0.04) => ({
    x: Number((x - Math.sin(rotY) * d).toFixed(3)),
    z: Number((z - Math.cos(rotY) * d).toFixed(3)),
  });

  for (const d of desks) {
    const floor: 1 | 2 = d.desk.floor === 2 ? 2 : 1;
    const baseKey = d.desk.key.replace(/_ak$/, '');
    const facesSouth = d.desk.room === 'pm';
    if (baseKey === 'pm') {
      // Kursi tamu fisik ganda tepat di depan meja PM (-5.4 & -4.5, z = -5.2)
      const sR = seatFwd(-4.5, -5.2, 0);
      const sL = seatFwd(-5.4, -5.2, 0);
      seats.push(
        { id: `desk_${d.desk.key}`, floor, label: `Meja ${d.agen.nama}`, x: sR.x, yOffset: -0.02, z: sR.z, rotY: 0, deskKey: d.desk.key },
        { id: `desk_${d.desk.key}_l`, floor, label: `Kursi Tamu ${d.agen.nama}`, x: sL.x, yOffset: -0.02, z: sL.z, rotY: 0 },
      );
    } else if (facesSouth) {
      // Kursi tamu fisik tepat di depan meja Anomali (-2.1, -5.18)
      const s = seatFwd(d.desk.x, d.desk.z + 1.02, 0);
      seats.push({ id: `desk_${d.desk.key}`, floor, label: `Meja ${d.agen.nama}`, x: s.x, yOffset: -0.02, z: s.z, rotY: 0, deskKey: d.desk.key });
    } else {
      // Kursi tamu fisik tepat di samping meja kerja Developer / Tester / Technical Writer (x + 1.04)
      const s = seatFwd(d.desk.x + 1.04, d.desk.z, Math.PI / 2);
      seats.push({ id: `desk_${d.desk.key}`, floor, label: `Meja ${d.agen.nama}`, x: s.x, yOffset: -0.02, z: s.z, rotY: Math.PI / 2, deskKey: d.desk.key });
    }
  }

  // Ruang PM Lt.1: 3 Sofa tamu mengelilingi meja tamu (-8.9, -4.9) + Bangku Keyboard Piano
  seats.push(
    { id: 'pm_sofa_1_e', floor: 1, label: 'Sofa Tamu PM', x: -7.52, yOffset: -0.11, z: -4.9, rotY: Math.PI / 2 },
    { id: 'pm_sofa_1_n', floor: 1, label: 'Sofa Tamu PM', x: -8.85, yOffset: -0.11, z: -6.22, rotY: Math.PI },
    { id: 'pm_sofa_1_s', floor: 1, label: 'Sofa Tamu PM', x: -8.85, yOffset: -0.11, z: -3.53, rotY: 0 },
    { id: 'pm_piano_1', floor: 1, label: 'Bangku Keyboard PM', x: -9.15, yOffset: -0.04, z: -7.4, rotY: 0 },
  );

  // Ruang PM Lt.2: Pojok Konsultasi Bundar (-8.85, -4.9)
  seats.push(
    { id: 'pm_consult_2_e', floor: 2, label: 'Meja Konsultasi PM', x: -7.7, yOffset: -0.11, z: -4.9, rotY: Math.PI / 2 },
    { id: 'pm_consult_2_n', floor: 2, label: 'Meja Konsultasi PM', x: -8.85, yOffset: -0.1, z: -6.04, rotY: Math.PI },
    { id: 'pm_consult_2_w', floor: 2, label: 'Meja Konsultasi PM', x: -9.84, yOffset: -0.1, z: -4.9, rotY: -Math.PI / 2 },
  );

  // Ruang Meeting Lt.1 (6 kursi mengelilingi meja rapat oak 5.0, -5.5)
  const meet1 = [
    { x: 2.8, z: -5.5, rotY: -Math.PI / 2 },
    { x: 4.1, z: -6.55, rotY: Math.PI },
    { x: 5.9, z: -6.55, rotY: Math.PI },
    { x: 4.1, z: -4.45, rotY: 0 },
    { x: 5.9, z: -4.45, rotY: 0 },
    { x: 7.2, z: -5.5, rotY: Math.PI / 2 },
  ];
  meet1.forEach((m, i) => {
    const p = seatFwd(m.x, m.z, m.rotY);
    seats.push({ id: `meet_1_${i}`, floor: 1, label: 'Meja Meeting Lt. 1', x: p.x, yOffset: -0.02, z: p.z, rotY: m.rotY });
  });

  // Ruang Meeting Lt.2: Meja Bundar + Briefing Lounge Sofa
  const meet2 = [
    { x: 1.5, z: -5.5, rotY: -Math.PI / 2 },
    { x: 2.35, z: -7.0, rotY: Math.PI + 0.52 },
    { x: 4.05, z: -7.0, rotY: Math.PI - 0.52 },
    { x: 4.9, z: -5.5, rotY: Math.PI / 2 },
    { x: 4.05, z: -4.0, rotY: 0.52 },
    { x: 2.35, z: -4.0, rotY: -0.52 },
  ];
  meet2.forEach((m, i) => {
    const p = seatFwd(m.x, m.z, m.rotY);
    seats.push({ id: `meet_2_${i}`, floor: 2, label: 'Meja Meeting Bundar', x: p.x, yOffset: -0.02, z: p.z, rotY: m.rotY });
  });
  seats.push({ id: 'briefing_sofa_2', floor: 2, label: 'Sofa Briefing Meeting', x: 8.2, yOffset: -0.13, z: -4.18, rotY: 0 });

  // Ruang Arsip Lt.2: Meja Focus Call & Meja Scanner
  const scPos = seatFwd(-7.75, 0.25, Math.PI / 2);
  seats.push(
    { id: 'focus_booth_2', floor: 2, label: 'Meja Focus Call', x: -9.2, yOffset: -0.02, z: -1.45, rotY: 0 },
    { id: 'scanner_desk_2', floor: 2, label: 'Meja Scanner Arsip', x: scPos.x, yOffset: -0.02, z: scPos.z, rotY: Math.PI / 2 },
  );

  // Cafe Bar Kayu Lt.1 (5 bar stools sejajar di depan meja counter)
  [5.68, 6.38, 7.08, 7.78, 8.48].forEach((bx, i) => {
    seats.push({ id: `cafe_bar_1_${i}`, floor: 1, label: 'Meja Cafe Bar', x: bx, yOffset: 0.18, z: 6.7, rotY: 0 });
  });

  // Meja Bistro Pantry Lt.2 (5 kursi makan)
  [6.0, 6.6, 7.2, 7.8, 8.4].forEach((px, i) => {
    seats.push({ id: `pantry_2_${i}`, floor: 2, label: 'Meja Bistro Pantry', x: px, yOffset: -0.02, z: 7.01, rotY: 0 });
  });

  // Rooftop Cafe Outdoor Lt.2 (3 meja cafe bistro, 6 kursi berhadapan)
  const rooftop = [
    { x: -9.25, z: 5.55, rotY: -Math.PI / 2 },
    { x: -8.05, z: 5.55, rotY: Math.PI / 2 },
    { x: -6.85, z: 7.35, rotY: -Math.PI / 2 },
    { x: -5.65, z: 7.35, rotY: Math.PI / 2 },
    { x: -9.25, z: 7.55, rotY: -Math.PI / 2 },
    { x: -8.05, z: 7.55, rotY: Math.PI / 2 },
  ];
  rooftop.forEach((r, i) => {
    const p = seatFwd(r.x, r.z, r.rotY);
    seats.push({ id: `rooftop_2_${i}`, floor: 2, label: 'Meja Rooftop Cafe', x: p.x, yOffset: -0.02, z: p.z, rotY: r.rotY });
  });

  // Lounge & Santai (Lt.1 & Lt.2): Sofa Sudut (-0.25, 5.72), Sofa Timur (2.2, 7.0), & Armchair (-2.55, 5.65)
  const lounge: { x: number; z: number; rotY: number; yOffset: number }[] = [
    { x: -0.59, z: 5.53, rotY: Math.PI - 0.58, yOffset: -0.13 },
    { x: 0.13, z: 6.0, rotY: Math.PI - 0.58, yOffset: -0.13 },
    { x: 2.02, z: 6.2, rotY: Math.PI / 2, yOffset: -0.11 },
    { x: 2.02, z: 7.0, rotY: Math.PI / 2, yOffset: -0.11 },
    { x: 2.02, z: 7.8, rotY: Math.PI / 2, yOffset: -0.11 },
    { x: -2.51, z: 5.69, rotY: Math.PI - 0.78, yOffset: -0.16 },
  ];
  for (const fl of [1, 2] as const) {
    lounge.forEach((l, i) =>
      seats.push({ id: `lounge_${fl}_${i}`, floor: fl, label: fl === 1 ? 'Meja Game Lounge' : 'Meja Executive Lounge', x: l.x, yOffset: l.yOffset, z: l.z, rotY: l.rotY }),
    );
  }

  return seats;
}

/** Mencari kursi/meja terdekat dari posisi CEO pada lantai yang sama. */
export function nearestCeoSeat(
  seats: readonly CeoSeatSpot[],
  x: number,
  floor: 1 | 2,
  z: number,
  maxDist = 1.65,
): CeoSeatSpot | null {
  let best: CeoSeatSpot | null = null;
  let bestD = maxDist;
  for (const s of seats) {
    if (s.floor !== floor) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}
