import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Material,
  type BufferGeometry,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RUANGAN } from './config';
import { buatKitGaya } from './gaya';
import type { Dunia, Peran } from './gaya/alat';

type AgentKey = string;
import { idleAt, type DeskState, type IdleSpot } from './office';

/*
 * Kantor AI 3D (Three.js). Bentuk dan bahan datang dari gaya aktif (src/gaya/<id>.ts, `gaya`); tanpa model 3D, tekstur dari
 * kanvas, supaya ringan di HP. Label dan gelembung adalah HTML
 * di atas kanvas (`anchors`); komponen ini hanya memindahkannya tiap frame. `manual` (rekam): tanpa loop, halaman menggambar
 * frame t lewat `drive.current(t)`.
 */

export interface SceneProps {
  desks: readonly DeskState[];
  night: boolean;
  boardCount: number;
  anchors: React.RefObject<Map<AgentKey, HTMLElement>>;
  boardAnchor: React.RefObject<HTMLElement | null>;
  /** Bigger, agents walking, lamps at night: the full-screen office. */
  cinematic?: boolean;
  /** true = kamera sutradara bergantian zoom ke tiap agen; false = kamera tetap idle. */
  director?: boolean;
  /** Pengali zoom kamera saat mode idle (default 0.9). */
  idleZoom?: number;
  manual?: boolean;
  drive?: React.RefObject<((t: number) => void) | null>;
  onReady?: () => void;
  onFail?: () => void;
  /** Id gaya 3D (src/gaya). Ganti = scene dibangun ulang. */
  gaya?: string;
  /** Paket serah-terima task antar agen pada simulasi maintenance. */
  handoff?: { from: string; to: string; color: string; ts?: number } | null;
  /** Fokus kamera opsional ke ruangan tertentu (mis. klik Card Temuan Anomali). */
  cameraFocus?: { x: number; z: number; zoom?: number } | null;
}

const shade = (hex: string, f: number) => {
  const c = new Color(hex);
  c.multiplyScalar(f);
  return `#${c.getHexString()}`;
};
const ROOMS = RUANGAN.map((r) => ({ key: r.key, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, floor: r.warna, floorNight: shade(r.warna, 0.32), rug: r.karpet }));
const X0 = -11;
const X1 = 11;
const W = X1 - X0;
const CX = (X0 + X1) / 2;
const Z0 = -8.5;
const Z1 = 8.5;
const D = Z1 - Z0;
const SKIN = ['#f1c7a5', '#d9a07b', '#c68863', '#e8b896', '#b97a56', '#f0c09c'];
const HAIR = ['#2b1d16', '#1b1330', '#5a3825', '#2b1d16', '#7a4a2a', '#1b1330'];
const BOARD = new Vector3(1.6, 0, -1.55);
const MEETING_SEATS = [
  { x: 2.8, z: -5.5, rotY: -Math.PI / 2 },
  { x: 4.1, z: -6.55, rotY: Math.PI },
  { x: 5.9, z: -6.55, rotY: Math.PI },
  { x: 4.1, z: -4.45, rotY: 0 },
  { x: 5.9, z: -4.45, rotY: 0 },
  { x: 7.2, z: -5.5, rotY: Math.PI / 2 },
] as const;

// Slot unik per aktor (5 agen) di tiap zona agar tidak pernah bertumpuk / menyatu posisinya.
const WUDHU_SLOTS = [
  { x: -9.8, z: 4.42 },
  { x: -9.1, z: 4.42 },
  { x: -8.4, z: 4.42 },
  { x: -7.7, z: 4.42 },
  { x: -7.0, z: 4.42 },
] as const;

const MUSHOLA_SLOTS = [
  { x: -9.15, z: 5.65 },
  { x: -9.15, z: 6.55 },
  { x: -9.15, z: 7.45 },
  { x: -7.25, z: 6.05 },
  { x: -7.25, z: 7.05 },
] as const;

const SOFA_SLOTS = [
  { x: -0.68, z: 5.61, rotY: Math.PI - 0.58 },
  { x: 1.98, z: 6.18, rotY: Math.PI / 2 },
  { x: 0.02, z: 6.07, rotY: Math.PI - 0.58 },
  { x: 1.98, z: 7.0, rotY: Math.PI / 2 },
  { x: 1.98, z: 7.82, rotY: Math.PI / 2 },
] as const;

const KOPI_SLOTS = [
  { x: 6.05, z: 6.74 },
  { x: 6.75, z: 6.74 },
  { x: 7.45, z: 6.74 },
  { x: 8.15, z: 6.74 },
  { x: 5.45, z: 6.74 },
] as const;

interface Actor {
  key: AgentKey;
  root: Group;
  body: Mesh;
  head: Mesh;
  armL: Mesh;
  armR: Mesh;
  legL: Mesh;
  legR: Mesh;
  pad: Group;
  screen: Mesh;
  deskTop: Mesh;
  book: Mesh;
  lamp: Mesh;
  light: PointLight | null;
  seat: Vector3;
  homeRotY: number;
  label: Vector3;
  phase: number;
  index: number;
  prevAct: string;
  prevK: number;
  prevDest: Vector3;
  prevPos: Vector3;
  walkBack: { fromDest: Vector3; fromK: number; startT: number; dur: number } | null;
  walkOut: { toDest: Vector3; toK: number; startT: number; dur: number } | null;
}

const smooth = (x: number) => x * x * (3 - 2 * x);

export default function OfficeScene({ desks, night, boardCount, anchors, boardAnchor, cinematic, director, idleZoom = 0.9, manual, drive, onReady, onFail, gaya, handoff = null, cameraFocus = null }: SceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ desks, night, boardCount, handoff, cameraFocus, dirty: true });
  live.current = { desks, night, boardCount, handoff, cameraFocus, dirty: true };

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: WebGLRenderer;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    try {
      renderer = new WebGLRenderer({ antialias: !touch || !!manual, alpha: true, powerPreference: manual ? 'high-performance' : 'low-power', preserveDrawingBuffer: !!manual });
    } catch {
      onFail?.();
      return;
    }
    renderer.setPixelRatio(manual ? 1 : Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2));
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden', 'true');

    const scene = new Scene();
    const K = buatKitGaya(gaya);
    if (cinematic && K.kabut) scene.fog = new Fog(K.kabut[0], 58, 92);
    const kantor = new Group();
    scene.add(kantor);
    const camera = new OrthographicCamera(-15, 15, 10, -10, 0.1, 150);
    const target = new Vector3(CX, 1.2, 0.0);

    const C = K.cahaya;
    const hemi = new HemisphereLight(C.langit, C.bumi, C.kuat);
    const sun = new DirectionalLight(C.matahari, C.mKuat);
    sun.position.set(-6, 12, 8);
    const amb = new AmbientLight('#ffffff', 0.35);
    scene.add(hemi, sun, amb);

    const disposables: { dispose(): void }[] = [];
    const geo = <T extends BufferGeometry>(g: T) => (disposables.push(g), g);
    // Semua bahan & bentuk lewat kit gaya; peran objek ikut di bahan (userData.peran) supaya bentuknya juga ikut gaya.
    const mat = (color: string, peran: Peran, emissive?: string) => K.bahan(color, peran, emissive);
    const peranDari = (m: Material) => (m.userData.peran ?? 'kayu') as Peran;
    const add = (mesh: Mesh, x: number, y: number, z: number, parent: Scene | Group | Mesh = kantor) => {
      mesh.position.set(x, y, z);
      parent.add(mesh);
      K.hias?.(mesh, peranDari(mesh.material as Material));
      return mesh;
    };
    const box = (w: number, h: number, d: number, m: Material, x: number, y: number, z: number, parent?: Group) => add(new Mesh(K.kotak(w, h, d, peranDari(m)), m), x, y, z, parent);
    const cyl = (rt: number, rb: number, h: number, m: Material) => new Mesh(K.tabung(rt, rb, h, peranDari(m)), m);
    const ball = (r: number, m: Material, kubah = false) => new Mesh(K.bola(r, peranDari(m), kubah), m);
    const cone = (r: number, h: number, m: Material, open = false) => new Mesh(K.kerucut(r, h, peranDari(m), open), m);

    // ---------- the building (22m x 17m: Zona Atas PM & Meeting, Zona Tengah Server & Kerja, Zona Bawah Mushola/Santai/Dapur) ----------
    const lineM = mat('#cdb79c', 'garis');
    const floors = ROOMS.map((r) => {
      const m = mat(r.floor, 'lantai');
      const rw = r.x1 - r.x0;
      const rd = r.z1 - r.z0;
      const cx = (r.x0 + r.x1) / 2;
      const cz = (r.z0 + r.z1) / 2;
      box(rw - 0.04, 0.14, rd - 0.02, m, cx, -0.07, cz);
      for (let z = r.z0 + 0.5; z < r.z1 - 0.15; z += 0.8) box(rw - 0.1, 0.005, 0.02, lineM, cx, 0.002, z);
      if (r.key === 'pm') {
        box(3.8, 0.02, 3.6, mat(r.rug, 'karpet'), -8.8, 0.012, -4.9);
      } else if (r.key === 'meeting') {
        box(5.2, 0.02, 3.2, mat(r.rug, 'karpet'), 5.0, 0.012, -5.5);
      } else if (r.key === 'kerja') {
        box(13.6, 0.02, 2.9, mat(r.rug, 'karpet'), 1.6, 0.012, 0.55);
      } else {
        box(4.8, 0.02, 2.8, mat(r.rug, 'karpet'), -0.9, 0.012, 6.95);
      }
      return { m, r };
    });
    box(W + 0.6, 0.5, D + 0.6, mat('#3a2a5c', 'alas'), CX, -0.4, 0.15);
    const wallM = mat('#fbf6ef', 'dinding');
    const wallSideM = mat('#f1e8dc', 'dinding');
    const trimM = mat('#271b3f', 'bingkai');
    const woodM = mat('#a87c56', 'kayu');
    box(W, 3.45, 0.18, wallM, CX, 1.725, Z0 - 0.09);
    box(0.18, 3.45, D, wallSideM, X0 - 0.09, 1.725, 0);
    box(W, 0.12, 0.22, woodM, CX, 0.06, Z0 - 0.02);
    box(0.22, 0.12, D, woodM, X0 - 0.02, 0.06, 0);
    const glassM = mat('#bfe3ff', 'kaca', '#7fb8e6');
    const partGlassM = mat('#d6ecff', 'kaca', '#5fa8e6');
    partGlassM.transparent = true;
    partGlassM.opacity = 0.32;

    // Sekat tembok solid untuk seluruh ruangan (kecuali Ruang Server yang berdinding kaca transparan).
    const solidWallZ = (x: number, z0: number, z1: number, h = 1.25) => {
      const len = z1 - z0;
      const cz = (z0 + z1) / 2;
      box(0.16, h, len, wallSideM, x, h / 2, cz);
      box(0.18, 0.06, len, woodM, x, h + 0.03, cz);
      box(0.18, 0.08, len, woodM, x, 0.04, cz);
    };
    const solidWallX = (z: number, x0: number, x1: number, h = 1.25) => {
      const len = x1 - x0;
      const cx = (x0 + x1) / 2;
      box(len, h, 0.16, wallSideM, cx, h / 2, z);
      box(len, 0.06, 0.18, woodM, cx, h + 0.03, z);
      box(len, 0.08, 0.18, woodM, cx, 0.04, z);
    };
    const glassWallZ = (x: number, z0: number, z1: number) => {
      const len = z1 - z0;
      const cz = (z0 + z1) / 2;
      box(0.1, 0.35, len, wallSideM, x, 0.175, cz);
      box(0.05, 1.85, len - 0.04, partGlassM, x, 1.275, cz);
      box(0.12, 0.06, len, trimM, x, 2.23, cz);
    };
    const glassWallX = (z: number, x0: number, x1: number) => {
      const len = x1 - x0;
      const cx = (x0 + x1) / 2;
      box(len, 0.35, 0.1, wallSideM, cx, 0.175, z);
      box(len - 0.04, 1.85, 0.05, partGlassM, cx, 1.275, z);
      box(len, 0.06, 0.12, trimM, cx, 2.23, z);
    };

    // 1) Sekat tembok Zona Atas (Ruang PM | Ruang Meeting tertutup penuh) langsung berbatasan dengan Ruang Kerja di z = -2.7.
    solidWallZ(-1.0, Z0, -2.7, 1.35);
    solidWallX(-2.7, -11.0, -4.2); // Pintu Ruang PM di x = -4.2 .. -2.8 (tengah antara meja PM & Anomali)
    solidWallX(-2.7, -2.8, 0.2);
    box(2.8, 3.05, 0.16, wallM, BOARD.x, 1.525, -2.7); // Feature wall Mission Board (x = 0.2 .. 3.0)
    box(2.84, 0.1, 0.2, woodM, BOARD.x, 0.05, -2.7);
    box(2.84, 0.06, 0.2, woodM, BOARD.x, 3.08, -2.7);
    solidWallX(-2.7, 3.0, 4.1); // Pintu Ruang Meeting di x = 4.1 .. 5.6
    solidWallX(-2.7, 5.6, 11.0);

    // 2) Sekat Ruang Server (-11 .. -7.2, z: -2.7 .. 3.5): kaca bening HANYA pada bagian depan (x = -7.2 menghadap Ruang Kerja), sisi kiri ke Mushola/Santai menggunakan tembok.
    glassWallZ(-7.2, -2.7, 1.6);
    box(0.12, 0.06, 1.2, trimM, -7.2, 2.23, 2.2);
    glassWallZ(-7.2, 2.8, 3.5);

    // 3) Sekat tembok selatan Ruang Server & Ruang Kerja (z = 3.5 penuh tembok, pintu koridor di x = 2.8 .. 4.3).
    solidWallX(3.5, -11.0, 2.8);
    solidWallX(3.5, 4.3, 11.0);

    // 4) Sekat tembok Zona Bawah (Mushola -11..-4.8 | Santai -4.8..2.8 | Dapur 2.8..11).
    solidWallZ(-4.8, 5.4, 8.5); // Pintu Mushola di z = 3.5 .. 5.4
    solidWallZ(2.8, 5.8, 8.5); // Pintu Dapur di z = 3.5 .. 5.8

    // Jendela proporsional per ruangan (dinding utara Z0 = -8.5 & dinding barat X0 = -11, bebas halangan furnitur).
    const backWindow = (x: number, y: number, w: number, h: number) => {
      box(w, h, 0.06, trimM, x, y, Z0 + 0.02);
      box(w - 0.14, h - 0.14, 0.04, glassM, x, y, Z0 + 0.05);
      box(0.05, h - 0.14, 0.05, trimM, x, y, Z0 + 0.07);
    };
    backWindow(-9.2, 2.0, 1.5, 1.05); // Ruang PM kiri
    backWindow(-2.2, 2.0, 1.35, 1.05); // Ruang PM kanan
    backWindow(0.9, 1.95, 1.3, 1.15); // Ruang Meeting kiri TV
    backWindow(9.1, 1.95, 1.3, 1.15); // Ruang Meeting kanan TV
    for (const z of [-7.3, 5.0]) {
      box(0.06, 1.1, 1.45, trimM, X0, 1.9, z);
      box(0.04, 0.96, 1.31, glassM, X0 + 0.03, 1.9, z);
    }

    // Mission Board (di Ruang Kerja tengah, menempel pada feature wall z = -2.7).
    box(2.4, 1.35, 0.08, trimM, BOARD.x, 1.65, -2.61);
    box(2.22, 1.18, 0.04, mat('#f7f2ea', 'papan'), BOARD.x, 1.65, -2.56);
    const noteColors = ['#ffd166', '#f3355b', '#7bdff2', '#b2f7ef', '#f7aef8', '#cdb4db', '#ffd166', '#7bdff2'];
    const notes = noteColors.map((c, i) => {
      const n = box(0.42, 0.34, 0.02, mat(c, 'catatan', c), BOARD.x - 0.78 + (i % 4) * 0.52, 1.92 - Math.floor(i / 4) * 0.48, -2.53);
      (n.material as MeshLambertMaterial).emissiveIntensity = K.selaluMalam ? 0.7 : 0.2;
      n.rotation.z = ((i * 37) % 7) / 60 - 0.05;
      return n;
    });

    // Helper furnitur profesional.
    const legM = mat('#4b3b62', 'kaki');
    const chairM = mat('#3a2a5c', 'kursi');
    const metalM = mat('#8fa2b2', 'logam');
    const screenMat = (color: string, glow: string) => mat(color, 'layar', glow);
    const shelf = (x: number, z: number, rot = 0) => {
      const g = new Group();
      box(1.35, 1.9, 0.4, woodM, 0, 0.95, 0, g);
      const bookColors = ['#e4572e', '#2a9d8f', '#f2b134', '#3a86ff', '#8e6bd8', '#ff5d8f'];
      for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) box(0.14, 0.36, 0.26, mat(bookColors[(i + row) % 6]!, 'buku'), -0.48 + i * 0.19, 0.42 + row * 0.58, 0.04, g);
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      kantor.add(g);
    };
    const guestChair = (x: number, z: number, rotY = 0, cMat: Material = chairM) => {
      const g = new Group();
      box(0.5, 0.08, 0.48, cMat, 0, 0.48, 0, g);
      box(0.5, 0.52, 0.08, cMat, 0, 0.76, 0.22, g);
      for (const lx of [-0.2, 0.2]) for (const lz of [-0.18, 0.18]) box(0.05, 0.46, 0.05, metalM, lx, 0.23, lz, g);
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      kantor.add(g);
    };
    const potM = mat('#c26b3b', 'pot');
    const leafM = mat('#3f9b4f', 'daun');
    const leaf2M = mat('#5bbf5e', 'daun');
    const plant = (x: number, z: number, s = 1) => {
      add(cyl(0.2 * s, 0.16 * s, 0.4 * s, potM), x, 0.2 * s, z);
      add(cone(0.34 * s, 0.9 * s, leafM), x, 0.85 * s, z);
      add(ball(0.26 * s, leaf2M), x + 0.12 * s, 0.7 * s, z + 0.1 * s);
    };
    const acBodyM = mat('#e8eef5', 'kertas');
    const acTrimM = mat('#94a3b8', 'logam');
    const acVentM = mat('#1e293b', 'bingkai');
    const acUnit = (x: number, y = 2.86, zWall = Z0) => {
      box(0.98, 0.3, 0.22, acBodyM, x, y, zWall + 0.11);
      box(0.98, 0.04, 0.23, acTrimM, x, y + 0.02, zWall + 0.11);
      box(0.86, 0.06, 0.04, acVentM, x, y - 0.1, zWall + 0.21);
      box(0.07, 0.035, 0.02, screenMat('#4ade80', '#4ade80'), x + 0.36, y + 0.06, zWall + 0.22);
    };
    const acUnitLeft = (z: number, y = 2.82, xWall = X0) => {
      box(0.22, 0.3, 0.98, acBodyM, xWall + 0.11, y, z);
      box(0.23, 0.04, 0.98, acTrimM, xWall + 0.11, y + 0.02, z);
      box(0.04, 0.06, 0.86, acVentM, xWall + 0.21, y - 0.1, z);
      box(0.02, 0.035, 0.07, screenMat('#4ade80', '#4ade80'), xWall + 0.22, y + 0.06, z + 0.36);
    };
    const acStanding = (x: number, z: number, rotY = 0) => {
      const g = new Group();
      box(0.46, 1.65, 0.34, acBodyM, 0, 0.825, 0, g);
      box(0.48, 0.05, 0.36, acTrimM, 0, 1.65, 0, g);
      box(0.36, 0.38, 0.04, acVentM, 0, 1.32, 0.16, g);
      box(0.09, 0.05, 0.03, screenMat('#38bdf8', '#38bdf8'), 0, 1.02, 0.17, g);
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      kantor.add(g);
    };
    const binBodyM = mat('#475569', 'logam');
    const binRimM = mat('#1e293b', 'bingkai');
    const trashBin = (x: number, z: number, cMat: Material = binBodyM) => {
      add(cyl(0.16, 0.13, 0.36, cMat), x, 0.18, z);
      add(cyl(0.17, 0.17, 0.045, binRimM), x, 0.36, z);
    };
    const wallClock = (x: number, y: number, zWall = Z0) => {
      add(cyl(0.22, 0.22, 0.05, trimM), x, y, zWall + 0.04).rotation.x = Math.PI / 2;
      add(cyl(0.18, 0.18, 0.055, acBodyM), x, y, zWall + 0.045).rotation.x = Math.PI / 2;
      box(0.02, 0.11, 0.02, trimM, x, y + 0.04, zWall + 0.08);
      box(0.08, 0.02, 0.02, trimM, x + 0.04, y, zWall + 0.08);
    };
    const certFrameZ = (x: number, y: number, zWall = Z0) => {
      box(0.54, 0.42, 0.04, mat('#c99a5b', 'kayu'), x, y, zWall + 0.025);
      box(0.42, 0.3, 0.045, acBodyM, x, y, zWall + 0.03);
      box(0.26, 0.025, 0.02, trimM, x - 0.02, y + 0.05, zWall + 0.05);
      box(0.2, 0.02, 0.02, binBodyM, x - 0.04, y - 0.01, zWall + 0.05);
      add(cyl(0.035, 0.035, 0.02, mat('#f2b134', 'catatan')), x + 0.12, y - 0.07, zWall + 0.05).rotation.x = Math.PI / 2;
    };
    const certFrameX = (z: number, y: number, xWall = X0) => {
      box(0.04, 0.42, 0.54, mat('#c99a5b', 'kayu'), xWall + 0.025, y, z);
      box(0.045, 0.3, 0.42, acBodyM, xWall + 0.03, y, z);
      box(0.02, 0.025, 0.26, trimM, xWall + 0.05, y + 0.05, z - 0.02);
      box(0.02, 0.02, 0.2, binBodyM, xWall + 0.05, y - 0.01, z - 0.04);
      add(cyl(0.035, 0.035, 0.02, mat('#f2b134', 'catatan')), xWall + 0.05, y - 0.07, z + 0.12).rotation.z = Math.PI / 2;
    };
    const waterDispenser = (x: number, z: number) => {
      box(0.38, 0.9, 0.38, acBodyM, x, 0.45, z);
      box(0.32, 0.2, 0.06, trimM, x, 0.72, z + 0.17);
      add(cyl(0.03, 0.03, 0.06, mat('#ef4444', 'catatan')), x - 0.07, 0.72, z + 0.2);
      add(cyl(0.03, 0.03, 0.06, mat('#3b82f6', 'catatan')), x + 0.07, 0.72, z + 0.2);
      add(cyl(0.16, 0.16, 0.42, mat('#7dd3fc', 'kaca', '#38bdf8')), x, 1.11, z);
    };

    // AC di seluruh ruangan (Ruang PM, Meeting, Ruang Server, Ruang Kerja, Mushola, Santai, & Dapur).
    acUnit(-4.8, 2.88);
    acUnit(2.6, 2.88);
    acUnitLeft(0.2, 2.82); // AC khusus di dalam Ruang Server
    acUnit(BOARD.x, 2.78, -2.62); // AC Ruang Kerja di atas feature wall Mission Board
    acStanding(10.45, -2.1, -Math.PI / 4); // AC tambahan sisi kanan Ruang Kerja
    acUnitLeft(7.6, 2.82); // AC Mushola (terpisah dari jendela z = 5.0 & kaligrafi z = 6.4)
    acStanding(-4.15, 3.84, 0); // AC Ruang Santai menempel rapi di sudut dinding utara
    acStanding(3.35, 7.75, Math.PI / 2); // AC Ruang Dapur di sisi kiri agar sisi kulkas bersih

    // 1) Ruang PM (-11 .. -1, z: -8.5 .. -2.7): meja PM & Anomali, rak buku, jam dinding, figura sertifikat, alat musik ujung atas, ruang tamu 3 sofa, TV, 2 kursi tamu, tong sampah.
    shelf(-6.9, -8.22, 0);
    wallClock(-3.5, 2.55);
    for (const cx of [-5.65, -4.95, -4.25]) certFrameZ(cx, 1.88);
    certFrameX(-3.75, 1.98);
    certFrameX(-3.05, 1.98);
    guestChair(-5.4, -5.2, 0);
    guestChair(-4.5, -5.2, 0);
    trashBin(-5.9, -5.8);
    trashBin(-1.25, -5.8);
    trashBin(-7.45, -3.4);
    // TV dinding kiri Ruang PM menghadap +X ke ruang tamu private.
    box(0.44, 0.54, 1.9, woodM, -10.66, 0.27, -4.9);
    box(0.08, 0.92, 1.62, trimM, -10.86, 1.58, -4.9);
    box(0.03, 0.8, 1.48, screenMat('#1d2d50', '#3a86ff'), -10.81, 1.58, -4.9);
    // Ruang tamu private dengan 3 sofa (formasi U) mengelilingi meja tamu di depan TV.
    const pmSofaSeatM = mat('#5b4a72', 'sofa');
    const pmSofaBackM = mat('#3a2a5c', 'sofa');
    // Sofa 1 (timur, 3-seater menghadap -X ke TV).
    box(0.76, 0.42, 1.95, pmSofaSeatM, -7.45, 0.21, -4.9);
    box(0.18, 0.5, 1.95, pmSofaBackM, -7.12, 0.62, -4.9);
    box(0.14, 0.24, 0.36, mat('#ffd166', 'sofa'), -7.32, 0.52, -5.5);
    box(0.14, 0.24, 0.36, mat('#7bdff2', 'sofa'), -7.32, 0.52, -4.3);
    // Sofa 2 (utara) & Sofa 3 (selatan): 2 sofa berhadapan menghadap meja tamu.
    for (const [sz, bz, pz] of [[-6.3, -6.58, -6.42], [-3.45, -3.17, -3.33]] as const) {
      box(1.65, 0.42, 0.72, pmSofaSeatM, -8.85, 0.21, sz);
      box(1.65, 0.5, 0.18, pmSofaBackM, -8.85, 0.62, bz);
      box(0.16, 0.34, 0.72, pmSofaBackM, -9.6, 0.45, sz);
      box(0.16, 0.34, 0.72, pmSofaBackM, -8.1, 0.45, sz);
      box(0.36, 0.24, 0.14, mat(sz < -5 ? '#ffd166' : '#ff8fa3', 'sofa'), -8.85, 0.52, pz);
    }
    // Meja tamu tengah + majalah & cangkir.
    box(0.62, 0.3, 1.05, woodM, -8.9, 0.15, -4.9);
    box(0.24, 0.03, 0.32, mat('#ffffff', 'kertas'), -8.9, 0.32, -5.05);
    add(cyl(0.05, 0.04, 0.1, mat('#ffd166', 'kertas')), -8.9, 0.35, -4.65);
    // Alat musik disimpan di ujung atas Ruang PM (pojok kiri-atas): keyboard piano berbangku & gitar akustik di stand.
    const kb = new Group();
    box(1.06, 0.09, 0.38, trimM, 0, 0.74, 0, kb);
    box(0.96, 0.025, 0.16, acBodyM, 0, 0.79, 0.08, kb);
    for (let k = -4; k <= 4; k++) if (k !== -1 && k !== 2) box(0.035, 0.025, 0.09, trimM, k * 0.1, 0.805, 0.03, kb);
    box(0.42, 0.22, 0.03, trimM, 0, 0.9, -0.14, kb).rotation.x = -0.25;
    for (const lx of [-0.42, 0.42]) {
      box(0.05, 0.72, 0.05, metalM, lx, 0.36, 0, kb);
      box(0.05, 0.05, 0.42, metalM, lx, 0.025, 0, kb);
    }
    box(0.56, 0.07, 0.28, trimM, 0, 0.46, 0.48, kb);
    for (const bx of [-0.22, 0.22]) box(0.05, 0.44, 0.22, metalM, bx, 0.22, 0.48, kb);
    kb.position.set(-9.15, 0, -7.88);
    kantor.add(kb);
    const gt = new Group();
    add(cyl(0.18, 0.2, 0.1, mat('#c87d3b', 'kayu')), 0, 0.34, 0, gt).rotation.x = Math.PI / 2;
    add(cyl(0.13, 0.14, 0.1, mat('#c87d3b', 'kayu')), 0, 0.56, 0, gt).rotation.x = Math.PI / 2;
    add(cyl(0.055, 0.055, 0.02, trimM), 0, 0.44, 0.052, gt).rotation.x = Math.PI / 2;
    box(0.05, 0.46, 0.04, woodM, 0, 0.86, 0, gt);
    box(0.08, 0.12, 0.04, trimM, 0, 1.12, 0, gt);
    box(0.24, 0.04, 0.28, trimM, 0, 0.02, 0, gt);
    box(0.04, 0.28, 0.04, trimM, 0, 0.16, -0.1, gt);
    gt.position.set(-10.4, 0, -7.85);
    gt.rotation.y = 0.55;
    kantor.add(gt);
    plant(-10.4, -3.2, 1.05);
    plant(-1.5, -7.75, 0.95);

    // 2) Ruang Meeting (-1 .. +11, z: -8.5 .. -2.7): ruang rapat privat, TV besar, proyektor, figura sertifikat, meja 3.6m (tanpa gelas), speaker rapat, 6 kursi.
    box(2.35, 0.5, 0.44, woodM, 5.0, 0.25, Z0 + 0.25);
    box(2.45, 1.32, 0.09, trimM, 5.0, 1.82, Z0 + 0.06);
    box(2.26, 1.16, 0.03, screenMat('#13293d', '#38bdf8'), 5.0, 1.82, Z0 + 0.12);
    box(0.65, 0.2, 0.02, mat('#ffd166', 'catatan', '#ffd166'), 4.45, 2.02, Z0 + 0.15);
    box(0.84, 0.42, 0.02, mat('#7bdff2', 'catatan', '#7bdff2'), 5.58, 1.76, Z0 + 0.15);
    for (const [cx, cy] of [[2.25, 1.88], [3.05, 1.88], [6.95, 1.66], [7.75, 1.66]] as const) certFrameZ(cx, cy);
    wallClock(7.35, 2.45);
    trashBin(9.8, -3.5);
    // Logo perusahaan PT Aurora Tekno Global pada tembok Ruang Meeting tepat di atas TV besar.
    box(1.76, 0.56, 0.04, trimM, 5.0, 2.94, Z0 + 0.025);
    box(1.66, 0.48, 0.045, acBodyM, 5.0, 2.94, Z0 + 0.032);
    {
      const logoCanvas = document.createElement('canvas');
      logoCanvas.width = 512;
      logoCanvas.height = 148;
      const ctx = logoCanvas.getContext('2d');
      const logoTex = new CanvasTexture(logoCanvas);
      logoTex.colorSpace = SRGBColorSpace;
      disposables.push(logoTex);
      const drawPlaque = (img?: HTMLImageElement) => {
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, 512, 148);
        if (img) {
          ctx.drawImage(img, 24, 24, 100, 100);
        } else {
          const g = ctx.createLinearGradient(24, 24, 124, 124);
          g.addColorStop(0, '#0f1ed8');
          g.addColorStop(1, '#269e9c');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(28, 120);
          ctx.lineTo(68, 28);
          ctx.lineTo(96, 62);
          ctx.lineTo(56, 120);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#1b1330';
        ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('AURORA', 142, 68);
        ctx.fillStyle = '#475569';
        ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('PT Aurora Tekno Global', 142, 98);
        ctx.fillStyle = '#0284c7';
        ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('IT Consultant & Financial Technology', 142, 120);
        logoTex.needsUpdate = true;
      };
      drawPlaque();
      const logoImg = new Image();
      logoImg.onload = () => {
        drawPlaque(logoImg);
        live.current.dirty = true;
      };
      logoImg.src = '/logo-aurora.png';
      const logoMat = new MeshLambertMaterial({ map: logoTex, emissive: '#ffffff', emissiveMap: logoTex, emissiveIntensity: 0.18 });
      logoMat.userData.peran = 'kertas';
      disposables.push(logoMat);
      add(new Mesh(geo(new PlaneGeometry(1.6, 0.46)), logoMat), 5.0, 2.94, Z0 + 0.058);
    }
    // Proyektor gantung di atas meja rapat menghadap TV/layar (-Z).
    box(0.06, 0.65, 0.06, metalM, 5.0, 3.16, -4.3);
    box(0.46, 0.16, 0.38, mat('#f3efe8', 'kertas'), 5.0, 2.8, -4.3);
    add(cyl(0.07, 0.07, 0.1, trimM), 5.0, 2.79, -4.52).rotation.x = Math.PI / 2;
    add(cyl(0.05, 0.05, 0.04, screenMat('#38bdf8', '#38bdf8')), 5.0, 2.79, -4.57).rotation.x = Math.PI / 2;
    const beamM = new MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.1, depthWrite: false });
    disposables.push(beamM);
    const beam = add(cone(0.8, 3.8, beamM, true), 5.0, 2.35, -6.4);
    beam.rotation.x = -Math.PI / 2 - 0.22;
    // Meja Rapat Besar, folder rapat, kotak kabel, speakerphone rapat (tanpa gelas), & 6 Kursi Meeting.
    box(3.6, 0.08, 1.5, mat('#c9a27c', 'meja'), 5.0, 0.78, -5.5);
    box(0.1, 0.72, 0.85, legM, 3.7, 0.38, -5.5);
    box(0.1, 0.72, 0.85, legM, 6.3, 0.38, -5.5);
    box(0.75, 0.03, 0.24, trimM, 5.0, 0.83, -5.5);
    add(cyl(0.14, 0.16, 0.04, trimM), 5.0, 0.84, -5.2);
    for (const [bx, bz] of [[4.15, -5.58], [5.85, -5.42]] as const) box(0.36, 0.03, 0.28, mat('#ffffff', 'kertas'), bx, 0.83, bz);
    for (const ms of MEETING_SEATS) guestChair(ms.x, ms.z, ms.rotY);
    plant(10.3, -7.8, 1.0);
    plant(-0.35, -7.8, 0.95);

    // 3a) Ruang Server Khusus (-11 .. -7.2, z: -2.7 .. +3.5): berdinding kaca bening, 4 rak server + UPS + FM-200 + AC khusus di dalamnya.
    box(3.72, 0.03, 6.12, mat('#1e293b', 'alas'), -9.1, 0.015, 0.4);
    for (const sz of [-1.6, -0.5, 0.6, 1.7]) {
      box(0.56, 1.82, 0.62, trimM, -10.55, 0.91, sz);
      for (let sy = 0; sy < 4; sy++) {
        box(0.03, 0.18, 0.48, binBodyM, -10.26, 0.42 + sy * 0.36, sz);
        box(0.02, 0.035, 0.05, screenMat('#4ade80', '#4ade80'), -10.24, 0.44 + sy * 0.36, sz - 0.14);
        box(0.02, 0.035, 0.05, screenMat('#38bdf8', '#38bdf8'), -10.24, 0.44 + sy * 0.36, sz - 0.06);
      }
    }
    box(0.46, 0.68, 0.42, binBodyM, -10.55, 0.34, 2.8);
    box(0.03, 0.06, 0.06, screenMat('#facc15', '#facc15'), -10.31, 0.55, 2.8);
    add(cyl(0.12, 0.12, 0.78, mat('#dc2626', 'logam')), -8.0, 0.39, -2.0);
    add(cyl(0.03, 0.03, 0.1, trimM), -8.0, 0.82, -2.0);
    trashBin(-8.0, -1.1);

    // 3b) Ruang Kerja Tengah (-7.2 .. +11.0, z: -2.7 .. +3.5): lemari arsip, printer, P3K, mesin absensi, APAR, CCTV, 4 tong sampah meja.
    box(1.1, 0.88, 0.46, woodM, -6.1, 0.44, -2.28);
    box(1.1, 0.88, 0.46, woodM, 7.2, 0.44, -2.28);
    box(0.84, 0.9, 0.54, woodM, -6.15, 0.45, 2.75);
    box(0.48, 0.32, 0.38, trimM, -6.15, 1.06, 2.75);
    box(0.28, 0.05, 0.2, mat('#ffffff', 'kertas'), -6.15, 1.24, 2.75);
    // Mesin Absensi & Kotak P3K pada dinding utara Ruang Kerja (z = -2.7) menghadap +Z.
    box(0.2, 0.24, 0.08, trimM, -1.3, 0.82, -2.59);
    box(0.11, 0.1, 0.03, screenMat('#38bdf8', '#38bdf8'), -1.3, 0.85, -2.54);
    box(0.32, 0.38, 0.08, acBodyM, 3.55, 0.82, -2.59);
    box(0.16, 0.04, 0.02, mat('#ef4444', 'catatan'), 3.55, 0.82, -2.54);
    box(0.04, 0.16, 0.02, mat('#ef4444', 'catatan'), 3.55, 0.82, -2.54);
    // CCTV sudut feature wall & APAR.
    add(ball(0.1, trimM, true), 2.8, 2.9, -2.55).rotation.x = Math.PI;
    add(cyl(0.09, 0.09, 0.48, mat('#dc2626', 'logam')), -5.2, 0.24, 2.85);
    add(cyl(0.03, 0.03, 0.08, trimM), -5.2, 0.52, 2.85);
    // Tong sampah di masing-masing 3 meja Ruang Kerja (Developer, Tester, Technical Writter) + rak arsip kanan.
    for (const [bx, bz] of [[-2.9, 0.7], [0.5, 0.7], [7.5, 0.7]] as const) trashBin(bx, bz);
    shelf(9.6, -2.25, 0);
    plant(-6.5, -1.5, 0.9);
    plant(-4.4, 2.88, 0.85);
    plant(10.35, 2.85, 0.95);

    // 4) Zona Bawah (-11.0 .. +11.0, z: +3.5 .. +8.5):
    // 4a) Tempat Ibadah / Mushola (-11.0 .. -4.8, z: +3.5 .. +8.5): tempat wudhu di dinding utara + 5 sajadah menghadap kiblat (-X).
    box(3.6, 0.08, 0.62, mat('#cbd5e1', 'kaki'), -8.4, 0.04, 3.86);
    box(3.3, 0.02, 0.14, trimM, -8.4, 0.085, 3.92);
    box(3.6, 0.95, 0.06, mat('#dbeafe', 'kertas'), -8.4, 0.56, 3.58);
    box(3.4, 0.04, 0.05, metalM, -8.4, 0.86, 3.63);
    const wudhuWaterM = mat('#38bdf8', 'air', '#38bdf8');
    const wudhuStreams = WUDHU_SLOTS.map((ws) => {
      box(0.05, 0.06, 0.14, metalM, ws.x, 0.84, 3.71);
      box(0.46, 0.04, 0.3, woodM, ws.x, 0.02, 4.14);
      const stream = box(0.03, 0.46, 0.03, wudhuWaterM, ws.x, 0.54, 3.78);
      stream.visible = false;
      return stream;
    });
    box(4.6, 0.025, 3.1, mat('#1f7a6e', 'karpet'), -8.1, 0.015, 6.6);
    MUSHOLA_SLOTS.forEach((ms, si) => {
      box(1.12, 0.02, 0.58, mat(si === 1 ? '#8f2d46' : '#14534a', 'karpet'), ms.x, 0.032, ms.z);
      box(0.18, 0.022, 0.52, mat('#d4a373', 'kayu'), ms.x - 0.44, 0.035, ms.z);
    });
    box(0.04, 0.72, 0.62, mat('#d4a373', 'kayu'), X0 + 0.04, 1.45, 6.4);
    box(0.34, 0.78, 0.72, woodM, -5.35, 0.39, 7.85);
    box(0.22, 0.12, 0.34, mat('#ffffff', 'kertas'), -5.35, 0.84, 7.85);
    box(0.3, 0.28, 0.6, woodM, -5.55, 0.14, 4.15);
    plant(-10.45, 8.05, 0.85);

    // 4b) Area Santai (-4.8 .. +2.8, z: +3.5 .. +8.5): tata letak lounge L-shape nyaman & estetik (TV, sideboard, sofa menempel dinding, armchair, coffee table, lampu).
    // Sideboard rendah & lukisan dekoratif di dinding utara (z = 3.5) menghadap +Z.
    box(2.1, 0.58, 0.42, woodM, -0.9, 0.29, 3.82);
    box(0.36, 0.08, 0.26, mat('#e4572e', 'buku'), -1.4, 0.62, 3.82);
    box(0.32, 0.07, 0.24, mat('#3a86ff', 'buku'), -1.4, 0.69, 3.82);
    add(cyl(0.14, 0.1, 0.16, potM), -0.45, 0.66, 3.82);
    add(ball(0.14, leaf2M), -0.45, 0.8, 3.82);
    for (const ax of [-1.45, -0.35]) {
      box(0.68, 0.46, 0.03, trimM, ax, 0.96, 3.59);
      box(0.56, 0.34, 0.02, mat(ax < -1 ? '#ffd166' : '#7bdff2', 'kertas'), ax, 0.96, 3.61);
    }
    // Kabinet media, TV game layar lebar, soundbar & Game Console PS5 pada partisi barat (-4.8) menghadap +X.
    box(0.48, 0.48, 2.3, woodM, -4.36, 0.24, 6.95);
    box(0.08, 0.92, 1.76, trimM, -4.46, 1.18, 6.95);
    box(0.03, 0.8, 1.6, screenMat('#13293d', '#38bdf8'), -4.41, 1.18, 6.95);
    const ps5HudA = box(0.02, 0.14, 0.68, screenMat('#4ade80', '#4ade80'), -4.39, 1.38, 6.72);
    const ps5HudB = box(0.02, 0.26, 0.45, screenMat('#facc15', '#facc15'), -4.39, 1.1, 7.32);
    const ps5HudC = box(0.02, 0.18, 0.36, screenMat('#f43f5e', '#f43f5e'), -4.39, 1.06, 6.58);
    box(0.1, 0.07, 1.1, trimM, -4.24, 0.51, 6.95);
    // Konsol Game PS5 (putih-hitam dengan LED biru menyala) + dock aksesoris di atas kabinet TV.
    box(0.15, 0.36, 0.25, acBodyM, -4.28, 0.66, 7.82);
    box(0.08, 0.34, 0.21, trimM, -4.28, 0.66, 7.82);
    const ps5Led = box(0.02, 0.26, 0.03, screenMat('#38bdf8', '#38bdf8'), -4.2, 0.67, 7.82);
    box(0.14, 0.1, 0.2, trimM, -4.28, 0.53, 6.08);
    box(0.03, 0.04, 0.12, screenMat('#4ade80', '#4ade80'), -4.2, 0.54, 6.08);
    // Sofa utama 3-seater menempel rapi di dinding timur (x = 2.8) menghadap -X ke meja kopi & TV PS5.
    box(0.84, 0.42, 2.55, mat('#5b4a72', 'sofa'), 2.2, 0.21, 7.0);
    box(0.18, 0.5, 2.55, mat('#3a2a5c', 'sofa'), 2.55, 0.62, 7.0);
    box(0.14, 0.24, 0.34, mat('#ffd166', 'sofa'), 2.35, 0.52, 5.92);
    box(0.14, 0.24, 0.34, mat('#7bdff2', 'sofa'), 2.35, 0.52, 8.08);
    // Sofa tambahan 2-seater khusus main game PS5, diserongkan menghadap meja kopi & TV PS5.
    const sofa2M = mat('#3d5a80', 'sofa');
    const sofa2BackM = mat('#293d5c', 'sofa');
    const sofa2Group = new Group();
    box(1.75, 0.4, 0.8, sofa2M, 0, 0.2, 0, sofa2Group);
    box(1.75, 0.5, 0.18, sofa2BackM, 0, 0.61, -0.32, sofa2Group);
    box(0.16, 0.32, 0.8, sofa2BackM, -0.79, 0.44, 0, sofa2Group);
    box(0.16, 0.32, 0.8, sofa2BackM, 0.79, 0.44, 0, sofa2Group);
    box(0.36, 0.24, 0.14, mat('#ffd166', 'sofa'), -0.43, 0.5, -0.17, sofa2Group);
    box(0.36, 0.24, 0.14, mat('#ff8fa3', 'sofa'), 0.43, 0.5, -0.17, sofa2Group);
    sofa2Group.position.set(-0.25, 0, 5.72);
    sofa2Group.rotation.y = -0.58;
    kantor.add(sofa2Group);
    // Kursi Santai (Lounge Armchair) bersudut diagonal menghadap meja kopi & TV PS5.
    const loungeM = mat('#2a9d8f', 'sofa');
    const loungeDarkM = mat('#1e6f65', 'sofa');
    const chairGroup = new Group();
    box(0.8, 0.36, 0.78, loungeM, 0, 0.18, 0, chairGroup);
    box(0.8, 0.52, 0.16, loungeDarkM, 0, 0.58, -0.31, chairGroup);
    box(0.14, 0.34, 0.78, loungeDarkM, -0.39, 0.45, 0, chairGroup);
    box(0.14, 0.34, 0.78, loungeDarkM, 0.39, 0.45, 0, chairGroup);
    box(0.46, 0.22, 0.14, mat('#ffd166', 'sofa'), 0, 0.44, -0.15, chairGroup);
    chairGroup.position.set(-2.55, 0, 5.65);
    chairGroup.rotation.y = -0.78;
    kantor.add(chairGroup);
    // Meja kopi desainer berkaki ramping + 2 stik gamepad nirkabel, majalah, cangkir, mini sukulen; standing lamp & tong sampah.
    box(1.25, 0.06, 1.1, woodM, -0.55, 0.33, 7.2);
    for (const lx of [-1.06, -0.04]) for (const lz of [6.76, 7.64]) box(0.06, 0.3, 0.06, legM, lx, 0.15, lz);
    box(0.3, 0.04, 0.24, mat('#ffffff', 'kertas'), -0.92, 0.38, 7.05);
    add(cyl(0.08, 0.06, 0.1, potM), -0.95, 0.41, 7.42);
    add(ball(0.09, leaf2M), -0.95, 0.5, 7.42);
    add(cyl(0.05, 0.04, 0.1, mat('#ffd166', 'kertas')), -0.22, 0.41, 7.48);
    for (const [gx, gz, glowC] of [[-0.42, 6.98, '#38bdf8'], [-0.14, 7.12, '#f43f5e']] as const) {
      box(0.18, 0.035, 0.11, trimM, gx, 0.38, gz);
      box(0.04, 0.02, 0.04, screenMat(glowC, glowC), gx + 0.04, 0.4, gz);
    }
    add(cyl(0.18, 0.18, 0.04, metalM), 2.2, 0.02, 5.42);
    add(cyl(0.03, 0.03, 1.45, metalM), 2.2, 0.74, 5.42);
    const standLamp = add(cone(0.22, 0.26, mat('#fff3b0', 'lampu', '#000000'), true), 2.2, 1.5, 5.42);
    trashBin(2.2, 8.32);
    plant(-4.25, 8.2, 0.95);

    // 4c) Ruang Dapur / Kitchen Set Cafe Bar (+2.8 .. +11.0, z: +3.5 .. +8.5): back bar espresso & pastry, kulkas, dispenser, meja cafe bar & 4 bar stool.
    // Back bar counter di dinding utara dapur (sink, mesin espresso, grinder kopi, etalase pastry kaca, kulkas).
    const barWoodM = mat('#6b4423', 'kayu');
    const barTopM = mat('#f5efe6', 'kertas');
    box(3.2, 0.88, 0.64, barWoodM, 7.45, 0.44, 3.94);
    box(3.24, 0.06, 0.68, barTopM, 7.45, 0.9, 3.94);
    box(0.42, 0.03, 0.32, metalM, 6.25, 0.94, 3.94);
    box(0.04, 0.18, 0.04, metalM, 6.25, 1.03, 3.74);
    // Mesin espresso 2-group + grinder kopi + 2 cangkir espresso + etalase pastry kaca.
    box(0.56, 0.36, 0.34, metalM, 7.2, 1.11, 3.92);
    box(0.52, 0.06, 0.16, trimM, 7.2, 1.02, 4.06);
    add(cyl(0.04, 0.035, 0.07, mat('#ffffff', 'kertas')), 7.1, 1.02, 4.1);
    add(cyl(0.04, 0.035, 0.07, mat('#ffd166', 'kertas')), 7.3, 1.02, 4.1);
    add(cyl(0.07, 0.08, 0.28, trimM), 7.82, 1.07, 3.92);
    add(cyl(0.09, 0.05, 0.14, partGlassM), 7.82, 1.26, 3.92);
    box(0.64, 0.34, 0.36, partGlassM, 8.5, 1.1, 3.94);
    box(0.66, 0.04, 0.38, trimM, 8.5, 0.95, 3.94);
    for (const px of [8.35, 8.65]) add(ball(0.07, mat('#e6a15c', 'catatan')), px, 1.04, 3.94);
    // Kulkas, dispenser air, dan 2 tong sampah cafe bar.
    box(0.62, 1.54, 0.62, mat('#e5eaf2', 'kertas'), 9.85, 0.77, 4.02);
    box(0.42, 0.04, 0.03, metalM, 9.85, 0.94, 4.35);
    waterDispenser(5.05, 4.0);
    trashBin(5.65, 4.0, mat('#5b6475', 'logam'));
    trashBin(9.05, 7.6, mat('#5b6475', 'logam'));
    // Meja Kitchen Set model Cafe Bar Island (dinding kayu berbilah, top marmer putih, pijakan kaki, teko V60 & gelas, + 4 kursi bar).
    box(3.1, 1.02, 0.62, barWoodM, 7.1, 0.51, 5.95);
    for (let sx = -1.35; sx <= 1.35; sx += 0.3) box(0.07, 0.96, 0.04, woodM, 7.1 + sx, 0.51, 6.27);
    box(3.32, 0.08, 0.86, barTopM, 7.1, 1.05, 5.95);
    box(3.05, 0.04, 0.05, metalM, 7.1, 0.18, 6.32);
    // Sajian di atas meja cafe bar: toples kue, V60 carafe, cangkir kopi, & daftar menu.
    add(cyl(0.11, 0.11, 0.16, partGlassM), 6.2, 1.17, 5.95);
    add(cyl(0.08, 0.11, 0.18, trimM), 7.8, 1.18, 5.92);
    add(cyl(0.05, 0.04, 0.11, mat('#ffffff', 'kertas')), 6.75, 1.14, 5.98);
    add(cyl(0.05, 0.04, 0.11, mat('#ffd166', 'kertas')), 7.25, 1.14, 5.98);
    box(0.18, 0.18, 0.04, trimM, 8.25, 1.18, 5.95);
    // 4 High Bar Stools di depan meja cafe bar (menghadap -Z ke bar).
    for (const bx of [6.05, 6.75, 7.45, 8.15]) {
      const st = new Group();
      add(cyl(0.19, 0.19, 0.06, barWoodM), 0, 0.68, 0, st);
      box(0.32, 0.22, 0.05, barWoodM, 0, 0.82, 0.17, st);
      add(cyl(0.035, 0.035, 0.66, trimM), 0, 0.34, 0, st);
      add(cyl(0.2, 0.2, 0.03, metalM), 0, 0.015, 0, st);
      add(cyl(0.14, 0.14, 0.02, metalM), 0, 0.24, 0, st);
      st.position.set(bx, 0, 6.74);
      kantor.add(st);
    }
    plant(3.35, 4.1, 0.95);
    plant(10.35, 7.85, 1.0);

    const pendant: { shade: Mesh; bulb: Mesh; light: PointLight | null; glow: string; intensity: number }[] = [];
    const roomLampDefs: { x: number; z: number; distance: number; intensity: number; shade?: string; glow?: string; noLight?: boolean }[] = [
      { x: -6.0, z: -5.6, distance: 12, intensity: 9.0 }, // Ruang PM
      { x: 5.0, z: -5.5, distance: 13, intensity: 9.0 }, // Ruang Meeting
      { x: -9.1, z: 0.4, distance: 10, intensity: 7.5, shade: '#60a5fa', glow: '#e0f2fe' }, // Ruang Server
      { x: -2.0, z: 0.4, distance: 12, intensity: 8.5 }, // Ruang Kerja (kiri)
      { x: 6.6, z: 0.4, distance: 12, intensity: 8.5 }, // Ruang Kerja (kanan)
      { x: -7.8, z: 6.0, distance: 10, intensity: 7.5 }, // Mushola
      { x: -0.8, z: 6.95, distance: 11, intensity: 7.5 }, // Area Santai
      { x: 7.1, z: 5.95, distance: 11, intensity: 8.5 }, // Ruang Dapur / Cafe Bar utama
      { x: 5.9, z: 5.95, distance: 0, intensity: 0, noLight: true }, // Pendant aksen Cafe Bar kiri
      { x: 8.3, z: 5.95, distance: 0, intensity: 0, noLight: true }, // Pendant aksen Cafe Bar kanan
    ];
    for (const rl of roomLampDefs) {
      const shadeColor = rl.shade ?? '#ffb35c';
      const glow = rl.glow ?? '#ffe29a';
      box(0.02, 0.95, 0.02, trimM, rl.x, 3.35, rl.z);
      const shade = add(cone(rl.noLight ? 0.26 : 0.36, rl.noLight ? 0.22 : 0.28, mat('#271b3f', 'lampu', '#000000'), true), rl.x, 2.8, rl.z);
      const bulb = add(ball(rl.noLight ? 0.08 : 0.11, mat('#fff6d6', 'lampu', '#000000')), rl.x, 2.68, rl.z);
      bulb.visible = false;
      let light: PointLight | null = null;
      if (!rl.noLight) {
        light = new PointLight(glow, 0, rl.distance, 1.2);
        light.position.set(rl.x, 2.62, rl.z);
        kantor.add(light);
        disposables.push({ dispose: () => (light!.dispose(), light!.removeFromParent()) });
      }
      (shade.material as MeshLambertMaterial).userData.shadeGlow = shadeColor;
      pendant.push({ shade, bulb, light, glow, intensity: rl.intensity });
    }

    let grassM: Material & { color: Color } | null = null;
    // ---------- world building (gaya paduan) ----------
    const dunia: Dunia = K.dunia?.({
      scene,
      kantor,
      K,
      pasang: (g, m, x, y, z, induk = kantor) => {
        const me = new Mesh(g, m);
        me.position.set(x, y, z);
        induk.add(me);
        return me;
      },
    }) ?? {};
    const naik = dunia.tinggi ?? 0;
    kantor.position.y = naik;
    target.y += naik;
    // ---------- outside: lawn, trees, a stone path (full screen) ----------
    if (cinematic && !dunia.gantiLuar) {
      const L = K.luar;
      const grassMat = mat('#8cc672', 'tanah');
      grassM = grassMat;
      if (L.bentuk === 'bulat') add(cyl(L.ukuran / 2, L.ukuran / 2 + 0.3, 0.3, grassMat), 0, -0.8, 0);
      else box(L.ukuran, 0.2, L.ukuran, grassMat, 0, -0.75, 0);
      if (L.alas) box(L.ukuran + 0.6, 0.7, L.ukuran + 0.6, mat(L.alas, 'alas'), 0, -1.2, 0);
      const trunkM = mat('#7a4a2a', 'batang');
      const crownM = [mat('#4f9d4a', 'daun'), mat('#6dbb5a', 'daun'), mat('#f6a5c0', 'daun')];
      const tree = (x: number, z: number, s: number, c: number) => {
        add(cyl(0.12 * s, 0.16 * s, 1.0 * s, trunkM), x, -0.65 + 0.5 * s, z);
        add(ball(0.8 * s, crownM[c]!), x, -0.65 + 1.45 * s, z);
        add(ball(0.55 * s, crownM[c]!), x + 0.45 * s, -0.65 + 1.2 * s, z + 0.3 * s);
      };
      // Behind and left of the office only: nothing in front of the camera.
      const spots: [number, number, number, number][] = [
        [-13.5, -10.5, 1.3, 0], [-14.5, -1.2, 1.1, 1], [-14, 8.5, 1.4, 2], [-7.5, -12.0, 1.2, 1], [-1.5, -12.2, 1.5, 0], [5.5, -11.8, 1.2, 2],
        [12.4, -10.8, 1.3, 1], [-15.5, 11.5, 1.2, 0], [15.5, -13.5, 1.4, 2], [-11.5, -13.2, 1.1, 2],
      ];
      const muat = (x: number, z: number) => (L.bentuk === 'bulat' ? Math.hypot(x, z) < L.ukuran / 2 - 1 : Math.abs(x) < L.ukuran / 2 - 0.8 && Math.abs(z) < L.ukuran / 2 - 0.8);
      for (const [x, z, s2, c] of spots) if (muat(x, z)) tree(x, z, s2, c);
      const stoneM = mat('#d8cfc2', 'batu');
      for (let i = 0; i < 7; i++) {
        const sx = -11.8 - i * 0.75;
        if (!muat(sx, 0.2)) continue;
        const st = add(cyl(0.35, 0.38, 0.06, stoneM), sx, -0.63, 0.2 + (i % 2) * 0.3);
        st.scale.set(1, 1, 0.7);
      }
      if (L.awan) {
        const awanM = mat('#ffffff', 'awan');
        for (const [cx, cy, cz] of [[-6, 6.5, -10], [5, 7.2, -11], [11, 6, -6]] as const) {
          add(ball(0.9, awanM), cx, cy, cz);
          add(ball(0.65, awanM), cx + 0.9, cy - 0.15, cz);
          add(ball(0.6, awanM), cx - 0.9, cy - 0.18, cz);
        }
      }
    }

    // ---------- desks and agents ----------
    const shadowM = new MeshBasicMaterial({ color: '#1b1330', transparent: true, opacity: 0.14, depthWrite: false });
    disposables.push(shadowM);
    const nightLights = !!cinematic && !touch;
    const hk = 0.24 * (K.agen.kepala - 1);
    const actors: Actor[] = desks.map((d, i) => {
      const { x, z } = d.desk;
      const facesSouth = d.desk.room === 'pm';
      const dir = facesSouth ? -1 : 1;
      const homeRotY = facesSouth ? Math.PI : 0;
      const deskTop = box(1.45, 0.08, 0.78, mat('#c9a27c', 'meja', '#000000'), x, 0.78, z);
      box(1.35, 0.7, 0.05, legM, x, 0.38, z - 0.32 * dir);
      box(0.06, 0.74, 0.68, woodM, x - 0.66, 0.38, z);
      box(0.06, 0.74, 0.68, woodM, x + 0.66, 0.38, z);
      const monX = x - 0.05;
      const monZ = z - 0.22 * dir;
      box(0.66, 0.44, 0.05, trimM, monX, 1.12, monZ);
      const screen = box(0.6, 0.36, 0.01, mat('#1b1330', 'layar', '#000000'), monX, 1.12, monZ + 0.03 * dir);
      box(0.08, 0.16, 0.08, trimM, monX, 0.9, monZ);
      if (d.desk.key === 'developer') {
        box(0.36, 0.26, 0.04, trimM, x + 0.45, 1.02, z - 0.12).rotation.set(0, -0.5, 0);
      } else if (d.desk.key === 'anomali') {
        box(0.36, 0.26, 0.04, trimM, x + 0.45, 1.02, z + 0.12).rotation.set(0, Math.PI + 0.5, 0);
      }
      box(0.52, 0.02, 0.18, mat('#efe9f6', 'kertas'), x - 0.05, 0.83, z + 0.08 * dir);
      add(cyl(0.06, 0.05, 0.12, mat(d.desk.color, 'pot')), x + (facesSouth ? -0.52 : 0.5), 0.88, z + 0.15 * dir);
      const book = box(0.34, 0.06, 0.26, mat('#f3355b', 'buku'), x + (facesSouth ? -0.32 : 0.32), 0.86, z + 0.12 * dir);
      const lamp = add(ball(0.1, mat('#fff3b0', 'lampu', '#ffcf4d')), x - 0.52, 1.1, z - 0.15 * dir);
      box(0.04, 0.28, 0.04, trimM, x - 0.52, 0.96, z - 0.15 * dir);
      let light: PointLight | null = null;
      if (nightLights) {
        light = new PointLight('#ffb35c', 0, 4.5, 1.6);
        light.position.set(x - 0.4, 1.5, z + 0.2 * dir);
        kantor.add(light);
      }
      box(0.56, 0.08, 0.56, chairM, x, 0.5, z + 0.75 * dir);
      box(0.56, 0.62, 0.08, chairM, x, 0.84, z + 1.03 * dir);
      box(0.06, 0.46, 0.06, legM, x, 0.25, z + 0.75 * dir);
      const sh = add(new Mesh(geo(new CircleGeometry(0.95, 24)), shadowM), x, 0.006, z + 0.3 * dir);
      sh.rotation.x = -Math.PI / 2;
      const root = new Group();
      const seat = new Vector3(x, 0, z + 0.72 * dir);
      root.position.copy(seat);
      root.rotation.y = homeRotY;
      const shirt = mat(d.desk.color, 'baju');
      const pants = mat('#2b2340', 'celana');
      const skin = mat(SKIN[i % SKIN.length]!, 'kulit');
      const body = add(new Mesh(K.kapsul(0.23, 0.4, 'baju'), shirt), 0, 0.92, 0, root);
      body.scale.setScalar(K.agen.badan);
      const head = add(ball(0.22, skin), 0, 1.42 + hk, 0, root);
      const hair = add(ball(0.235, mat(HAIR[i % HAIR.length]!, 'rambut'), true), 0, 0.02, 0.02, head);
      hair.rotation.x = 0.35;
      // Kepala besar (chibi): skala dari leher, jadi tetap menempel di badan.
      head.scale.setScalar(K.agen.kepala);
      const limb = (r: number, len: number, m: Material, px: number, py: number) => {
        const g = K.kapsul(r, len, peranDari(m));
        g.translate(0, -len / 2 - r / 2, 0);
        return add(new Mesh(g, m), px, py, 0, root);
      };
      const armL = limb(0.07, 0.34, shirt, -0.29, 1.12);
      const armR = limb(0.07, 0.34, shirt, 0.29, 1.12);
      const legL = limb(0.085, 0.38, pants, -0.11, 0.62);
      const legR = limb(0.085, 0.38, pants, 0.11, 0.62);
      const pad = new Group();
      box(0.24, 0.04, 0.13, mat('#f8fafc', 'kertas'), 0, 0, 0, pad);
      box(0.14, 0.042, 0.06, trimM, 0, 0, 0.02, pad);
      box(0.1, 0.015, 0.02, screenMat('#38bdf8', '#38bdf8'), 0, 0.022, -0.04, pad);
      pad.position.set(0, 0.96, -0.34);
      pad.visible = false;
      root.add(pad);
      kantor.add(root);
      return {
        key: d.desk.key,
        root,
        body,
        head,
        armL,
        armR,
        legL,
        legR,
        pad,
        screen,
        deskTop,
        book,
        lamp,
        light,
        seat,
        homeRotY,
        label: new Vector3(),
        phase: i * 1.7,
        index: i,
        prevAct: 'siaga',
        prevK: 0,
        prevDest: seat.clone(),
        prevPos: seat.clone(),
        walkBack: null,
        walkOut: null,
      };
    });

    // ---------- camera ----------
    let portrait = false;
    const fit = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      const aspect = w / h;
      // Portrait full screen (reels): the camera turns toward the long side, so the office runs down the screen.
      portrait = !!cinematic && aspect < 0.8;
      let halfW = (cinematic ? (portrait ? 9.6 : 13.5) : 14.2) * (dunia.lebar ?? 1);
      let halfH = halfW / aspect;
      const minH = (cinematic ? (portrait ? 6.2 : 9.2) : 9.6) * (dunia.lebar ?? 1);
      if (halfH < minH) {
        halfH = minH;
        halfW = halfH * aspect;
      }
      camera.left = -halfW;
      camera.right = halfW;
      camera.top = halfH;
      camera.bottom = -halfH;
      camera.updateProjectionMatrix();
      live.current.dirty = true;
      // Rekam (manual): ukuran kanvas berubah = kanvas terhapus, jadi gambar ulang frame terakhir.
      redraw?.();
    };
    let redraw: (() => void) | null = null;
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const reduce = !manual && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The director (cinematic): a wide shot, then close-ups that glide from agent to agent, every SHOT seconds.
    const SHOT = 3.2;
    const home = target.clone();
    const shotAim = (i: number, out: Vector3): number => {
      if (i < 0 || i % 3 === 0 || !actors.length) {
        out.copy(home);
        return 1.02 * (dunia.zoomJauh ?? 1);
      }
      const shown = actors.filter((x) => x.root.visible);
      const pick = (shown.length ? shown : actors)[(i * 2 + Math.floor(i / 3)) % (shown.length || actors.length)]!;
      out.set(pick.root.position.x, 1.1 + naik, pick.root.position.z);
      return portrait ? 1.7 : 1.6;
    };
    const aimA = new Vector3();
    const aimB = new Vector3();
    const look = new Vector3();
    const camLook = home.clone();
    let camZoom = idleZoom * (dunia.zoomJauh ?? 1);
    const placeCamera = (t: number) => {
      const autoCam = !!cinematic && !!director && !reduce;
      const swing = autoCam ? (portrait ? 0.14 : 0.32) * Math.sin(t * 0.21) : 0;
      const a = (portrait ? 1.15 : Math.PI / 4) + swing;
      const baseZoom = idleZoom * (dunia.zoomJauh ?? 1);
      const cf = !autoCam ? live.current.cameraFocus : null;
      let zoom = baseZoom;
      look.copy(home);
      if (autoCam) {
        const i = Math.floor(t / SHOT);
        const zA = shotAim(i - 1, aimA);
        const zB = shotAim(i, aimB);
        const f = Math.min(1, (t - i * SHOT) / 1.1);
        const e = f * f * (3 - 2 * f);
        look.copy(aimA).lerp(aimB, e);
        zoom = (zA + (zB - zA) * e) * (1 + 0.03 * Math.sin(t * 0.5));
      } else {
        const targetZoom = cf ? (cf.zoom ?? 1.55) * (dunia.zoomJauh ?? 1) : baseZoom;
        if (cf) look.set(cf.x, 1.0 + naik, cf.z);
        const lerpK = reduce ? 1 : 0.12;
        camLook.lerp(look, lerpK);
        camZoom += (targetZoom - camZoom) * lerpK;
        look.copy(camLook);
        zoom = camZoom;
      }
      camera.position.set(look.x + 34 * Math.sin(a), look.y + 25, look.z + 34 * Math.cos(a));
      camera.lookAt(look);
      if (Math.abs(camera.zoom - zoom) > 1e-4) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
    };

    const proj = new Vector3();
    const place = (node: HTMLElement | null | undefined, at: Vector3) => {
      if (!node) return;
      proj.copy(at).project(camera);
      const x = ((proj.x + 1) / 2) * el.clientWidth;
      const y = ((1 - proj.y) / 2) * el.clientHeight;
      node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    };
    const boardAt = new Vector3(BOARD.x, 2.6 + naik, -2.55);
    const labelAt = new Vector3();
    const dest = new Vector3();
    const pos = new Vector3();
    const ahead = new Vector3();
    const tmp = new Vector3();
    // Jalur antar-ruang: Ruang Kerja langsung berbatasan dengan Ruang PM & Meeting di z = -2.7, poros tengah x = 3.55, dan sisi bawah z = 4.9.
    // PM keluar pintu depannya ke Ruang Kerja (z = -1.7) lalu ke tujuannya tanpa pernah melewati Ruang Meeting.
    const pathAt = (from: Vector3, to: Vector3, k: number, out: Vector3, _scratch: Vector3) => {
      const zoneOf = (z: number) => (z < -2.7 ? 'top' : z < 3.5 ? 'mid' : 'bot');
      const zA = zoneOf(from.z);
      const zB = zoneOf(to.z);
      const pts: [number, number][] = [[from.x, from.z]];
      const pushBot = () => {
        pts.push([3.55, 4.9]);
        if (to.x > 4.5 && to.z > 6.3) pts.push([4.6, 4.9], [4.6, 7.45], [to.x, 7.45]);
        else if (to.x >= 1.7 && to.x <= 2.3 && to.z >= 5.9) pts.push([1.35, 4.9], [1.35, to.z]);
        else if (to.x > -1.5 && to.x < 1.0 && to.z > 5.0 && to.z < 6.4) pts.push([0.95, 4.9], [0.95, 6.65]);
        else pts.push([to.x, 4.9]);
      };
      if (zA === 'top') {
        const doorX = from.x < -1.0 ? -3.5 : 4.85;
        if (zB === 'top') {
          const sameRoom = (from.x < -1.0 && to.x < -1.0) || (from.x >= -1.0 && to.x >= -1.0);
          if (sameRoom && from.x < -1.0) {
            pts.push([-3.5, from.z], [-3.5, to.z]);
          } else {
            const toDoorX = to.x < -1.0 ? -3.5 : 4.85;
            pts.push([doorX, from.z], [doorX, -1.7], [toDoorX, -1.7], [toDoorX, to.z]);
          }
        } else if (zB === 'mid') {
          pts.push([doorX, from.z], [doorX, -1.7], [to.x, -1.7]);
        } else {
          pts.push([doorX, from.z], [doorX, -1.7], [3.55, -1.7]);
          pushBot();
        }
      } else if (zA === 'mid') {
        if (zB === 'top') {
          const toDoorX = to.x < -1.0 ? -3.5 : 4.85;
          pts.push([from.x, 2.0], [3.55, 2.0], [3.55, -1.7], [toDoorX, -1.7], [toDoorX, to.z]);
        } else if (zB === 'mid') {
          if (to.z < 0) pts.push([from.x, 2.0], [3.55, 2.0], [3.55, -1.65], [to.x, -1.65]);
          else pts.push([from.x, 2.0], [to.x, 2.0]);
        } else {
          pts.push([from.x, 2.0], [3.55, 2.0]);
          pushBot();
        }
      } else {
        // Awal perjalanan dari zona bawah (mushola / sofa / PS5 / dapur) menuju pintu koridor tengah z = 4.9 -> x = 3.55.
        if (from.x > 4.5 && from.z > 6.3) pts.push([4.6, 7.45], [4.6, 4.9]);
        else if (from.x >= 1.7 && from.x <= 2.3 && from.z >= 5.9) pts.push([1.35, from.z], [1.35, 4.9]);
        else if (from.x > -1.5 && from.x < 1.0 && from.z > 5.0 && from.z < 6.4) pts.push([0.95, 6.65], [0.95, 4.9]);
        else pts.push([from.x, 4.9]);
        pts.push([3.55, 4.9]);
        if (zB === 'top') {
          const toDoorX = to.x < -1.0 ? -3.5 : 4.85;
          pts.push([3.55, 2.0], [3.55, -1.7], [toDoorX, -1.7], [toDoorX, to.z]);
        } else if (zB === 'mid') {
          pts.push([3.55, 2.0]);
          if (to.z < 0) pts.push([3.55, -1.65], [to.x, -1.65]);
          else pts.push([to.x, 2.0]);
        } else {
          pushBot();
        }
      }
      pts.push([to.x, to.z]);
      let total = 0;
      const segs: number[] = [];
      for (let i = 1; i < pts.length; i++) {
        const len = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
        segs.push(len);
        total += len;
      }
      if (!total) return out.set(to.x, 0, to.z);
      let d = Math.max(0, Math.min(1, k)) * total;
      for (let i = 0; i < segs.length; i++) {
        const l = segs[i]!;
        if (d <= l || i === segs.length - 1) {
          const r = l ? d / l : 1;
          const [ax, az] = pts[i]!;
          const [bx, bz] = pts[i + 1]!;
          return out.set(ax + (bx - ax) * r, 0, az + (bz - az) * r);
        }
        d -= l;
      }
      return out.set(to.x, 0, to.z);
    };

    const orbMat = new MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.92 });
    disposables.push(orbMat);
    const handoffOrb = new Mesh(geo(new SphereGeometry(0.14, 12, 10)), orbMat);
    handoffOrb.visible = false;
    kantor.add(handoffOrb);

    const visitPos = (to: Actor, out: Vector3) => {
      if (to.key === 'pm') return out.set(-3.95, 0, -5.45);
      if (to.key === 'anomali') return out.set(-3.2, 0, -5.45);
      return out.set(to.seat.x - 1.05, 0, to.seat.z - 0.15);
    };
    let lastHoTs = 0;
    let hoStartT = -99;
    let lastHo: { from: string; to: string; color: string; fromOrigin: Vector3 | null } | null = null;
    const visitDest = new Vector3();

    let lastNight: boolean | null = null;
    const applyState = (t: number) => {
      const { desks: list, boardCount: count, handoff: ho } = live.current;
      if (ho && ho.ts && ho.ts !== lastHoTs) {
        lastHoTs = ho.ts;
        if (ho.from !== ho.to) {
          hoStartT = t;
          const fromActor = actors.find((x) => x.key === ho.from);
          const fromOrigin = fromActor && fromActor.prevPos.distanceTo(fromActor.seat) > 0.35 ? fromActor.prevPos.clone() : null;
          lastHo = { from: ho.from, to: ho.to, color: ho.color, fromOrigin };
        } else {
          lastHo = null;
        }
      } else if (!ho) {
        lastHo = null;
        lastHoTs = 0;
      }
      const hoDt = lastHo ? t - hoStartT : 99;
      const hoActive = !!lastHo && hoDt >= 0 && hoDt < 4.0 && !reduce;
      const hoFrom = hoActive ? actors.find((x) => x.key === lastHo!.from) ?? null : null;
      const hoTo = hoActive ? actors.find((x) => x.key === lastHo!.to) ?? null : null;
      const talkPhase = !!(hoFrom && hoTo && hoDt >= 1.4 && hoDt < 2.8);
      if (hoFrom && hoTo && talkPhase) {
        const u = (hoDt - 1.4) / 1.4;
        handoffOrb.visible = true;
        orbMat.color.set(lastHo!.color);
        visitPos(hoTo, visitDest);
        handoffOrb.position.set(
          visitDest.x + (hoTo.seat.x - visitDest.x) * u,
          1.42 + Math.sin(u * Math.PI) * 0.65,
          visitDest.z + (hoTo.seat.z - visitDest.z) * u,
        );
        handoffOrb.scale.setScalar(0.85 + 0.2 * Math.sin(t * 10));
      } else {
        handoffOrb.visible = false;
      }
      const isNight = live.current.night || !!K.selaluMalam;
      if (isNight !== lastNight) {
        lastNight = isNight;
        const w = K.warna;
        hemi.intensity = isNight ? 0.35 * (K.selaluMalam ? 2.4 : 1) : C.kuat;
        hemi.color.set(isNight ? (K.selaluMalam ? C.langit : '#7d8cff') : C.langit);
        sun.intensity = isNight ? 0.15 * (K.selaluMalam ? 3 : 1) : C.mKuat;
        sun.color.set(isNight ? '#8fa2ff' : C.matahari);
        amb.intensity = isNight ? 0.22 : 0.35;
        glassM.color.set(w(isNight ? '#18204a' : '#bfe3ff', 'kaca'));
        glassM.emissive.set(isNight ? '#10173a' : '#7fb8e6');
        for (const f of floors) f.m.color.set(w(isNight ? f.r.floorNight : f.r.floor, 'lantai'));
        grassM?.color.set(w(isNight ? '#2c4a33' : '#8cc672', 'tanah'));
        lineM.color.set(w(isNight ? '#3c3029' : '#cdb79c', 'garis'));
        for (const p of pendant) {
          const sm = p.shade.material as MeshLambertMaterial;
          const bm = p.bulb.material as MeshLambertMaterial;
          sm.emissive.set(isNight ? (sm.userData.shadeGlow as string) : '#000000');
          sm.emissiveIntensity = isNight ? 0.75 : 0;
          p.bulb.visible = isNight;
          bm.emissive.set(isNight ? p.glow : '#000000');
          bm.emissiveIntensity = isNight ? 1.15 : 0;
          if (p.light) p.light.intensity = isNight ? (K.selaluMalam ? p.intensity * 0.45 : p.intensity) : 0;
        }
        const slm = standLamp.material as MeshLambertMaterial;
        slm.emissive.set(isNight ? '#ffcf4d' : '#000000');
        slm.emissiveIntensity = isNight ? 0.95 : 0;
        if (scene.fog && K.kabut) (scene.fog as Fog).color.set(isNight ? K.kabut[1] : K.kabut[0]);
        dunia.malam?.(isNight);
      }
      notes.forEach((n, i) => (n.visible = i < count));
      wudhuStreams.forEach((ws) => (ws.visible = false));
      let ps5Active = false;
      for (const a of actors) {
        const d = list.find((x) => x.desk.key === a.key);
        const act = d?.doing.activity ?? 'pulang';
        const away = act === 'pulang';
        a.root.visible = !away;
        const busy = act === 'kerja' || act === 'laporan';
        const sm = a.screen.material as MeshLambertMaterial;
        sm.emissive.set(busy ? (act === 'laporan' ? '#7bdff2' : '#66e3a5') : act === 'belajar' ? '#ffd166' : act === 'siaga' ? '#5b4a92' : '#000000');
        sm.emissiveIntensity = busy ? 0.8 + (reduce ? 0 : 0.2 * Math.sin(t * 9 + a.phase)) : 0.6;
        a.book.visible = act === 'belajar';
        const lampOn = act === 'belajar' || (isNight && !away);
        a.lamp.visible = lampOn;
        if (a.light) a.light.intensity = lampOn && isNight ? 2.2 : 0;
        const dm = a.deskTop.material as MeshLambertMaterial;
        if (d?.urgent.length) {
          dm.emissive.set('#f3355b');
          dm.emissiveIntensity = reduce ? 0.5 : 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 6));
        } else dm.emissiveIntensity = 0;

        // Seated, visiting peer desk on simulation handoff, meeting in Ruang Meeting, or (siaga, cinematic) idle spots.
        let k = 0;
        let walking = false;
        let going = true;
        let talking = false;
        let spot: IdleSpot = 'meja';
        let idleCycle = 0;
        let ibadahSub: 'none' | 'wudhu' | 'to_sajadah' | 'sholat' = 'none';
        let sofaRotY = Math.PI / 2;
        let origin = a.seat;
        const meeting = act === 'meeting';
        const mSeat = MEETING_SEATS[a.index % MEETING_SEATS.length]!;
        const wSlot = WUDHU_SLOTS[a.index % WUDHU_SLOTS.length]!;
        const mSlot = MUSHOLA_SLOTS[a.index % MUSHOLA_SLOTS.length]!;
        const sSlot = SOFA_SLOTS[a.index % SOFA_SLOTS.length]!;
        const kSlot = KOPI_SLOTS[a.index % KOPI_SLOTS.length]!;
        if (hoFrom === a && hoTo) {
          a.walkOut = null;
          a.walkBack = null;
          visitPos(hoTo, dest);
          if (hoDt < 1.4) {
            origin = lastHo?.fromOrigin ?? a.seat;
            k = smooth(hoDt / 1.4);
            walking = true;
            going = true;
          } else if (hoDt < 2.8) {
            origin = lastHo?.fromOrigin ?? a.seat;
            k = 1;
            talking = true;
          } else {
            origin = a.seat;
            k = 1 - smooth((hoDt - 2.8) / 1.2);
            walking = true;
            going = false;
          }
        } else if (meeting) {
          k = 1;
          dest.set(mSeat.x, 0, mSeat.z);
        } else {
          if (cinematic && act === 'siaga' && !reduce) {
            const idle = idleAt(a.key, t);
            k = idle.k;
            walking = idle.walking;
            spot = idle.spot;
            idleCycle = idle.cycle;
            going = walking && idleAt(a.key, t + 0.05).k >= k;
          }
          if (spot === 'papan') dest.set(BOARD.x + (a.index - 2) * 0.65, 0, -1.55);
          else if (spot === 'kopi') dest.set(kSlot.x, 0, kSlot.z);
          else if (spot === 'sofa') {
            dest.set(sSlot.x, 0, sSlot.z);
            sofaRotY = sSlot.rotY;
          } else if (spot === 'ibadah') {
            if (idleCycle < 4.3) {
              dest.set(wSlot.x, 0, wSlot.z);
              if (idleCycle >= 2.2) ibadahSub = 'wudhu';
            } else if (idleCycle < 5.2) {
              dest.set(mSlot.x, 0, mSlot.z);
              ibadahSub = 'to_sajadah';
              walking = true;
            } else if (idleCycle < 10.2) {
              dest.set(mSlot.x, 0, mSlot.z);
              ibadahSub = 'sholat';
            } else {
              dest.set(mSlot.x, 0, mSlot.z);
            }
          } else dest.copy(a.seat);
        }

        // Hindari actor langsung berpindah/loncat ke meja atau area santai saat mendapat/menyelesaikan task: jalankan animasi berjalan menyusuri lorong.
        if (!reduce && hoFrom !== a && !meeting) {
          if (act !== 'siaga' && a.walkOut) {
            const uOut = smooth(Math.min(1, Math.max(0, (t - a.walkOut.startT) / a.walkOut.dur)));
            const curK = a.walkOut.toK * uOut;
            if (curK > 0.03) {
              a.walkBack = {
                fromDest: a.walkOut.toDest.clone(),
                fromK: curK,
                startT: t,
                dur: Math.max(0.6, Math.min(2.4, a.walkOut.toDest.distanceTo(a.seat) * 0.28 * curK)),
              };
            }
            a.walkOut = null;
          }
          if (k === 0 && a.prevK > 0.03 && !a.walkBack) {
            a.walkOut = null;
            a.walkBack = {
              fromDest: a.prevDest.clone(),
              fromK: a.prevK,
              startT: t,
              dur: Math.max(0.8, Math.min(2.6, a.prevDest.distanceTo(a.seat) * 0.28)),
            };
          } else if (act === 'siaga' && a.prevAct !== 'siaga' && k > 0.12 && a.prevK < 0.04 && !a.walkOut && !a.walkBack) {
            a.walkOut = {
              toDest: dest.clone(),
              toK: k,
              startT: t,
              dur: Math.max(0.8, Math.min(2.6, dest.distanceTo(a.seat) * 0.28)),
            };
          }

          if (a.walkBack) {
            if (k > 0.05) {
              a.walkBack = null;
            } else {
              const dt = t - a.walkBack.startT;
              if (dt < a.walkBack.dur) {
                const u = smooth(dt / a.walkBack.dur);
                k = a.walkBack.fromK * (1 - u);
                dest.copy(a.walkBack.fromDest);
                walking = true;
                going = false;
                spot = 'meja';
                ibadahSub = 'none';
              } else {
                a.walkBack = null;
              }
            }
          } else if (a.walkOut) {
            const dt = t - a.walkOut.startT;
            if (dt < a.walkOut.dur && k > 0.05) {
              const u = smooth(dt / a.walkOut.dur);
              k = k * u;
              walking = true;
              going = true;
              ibadahSub = 'none';
            } else {
              a.walkOut = null;
            }
          }
        }
        a.prevAct = act;
        a.prevK = k;
        a.prevDest.copy(dest);

        const standing = k > 0 || origin !== a.seat;
        if (spot === 'ibadah' && ibadahSub === 'to_sajadah') {
          const u = smooth((idleCycle - 4.3) / 0.9);
          pos.set(wSlot.x + (mSlot.x - wSlot.x) * u, 0, wSlot.z + (mSlot.z - wSlot.z) * u);
        } else {
          pathAt(origin, dest, k, pos, ahead);
        }
        a.prevPos.copy(pos);
        a.root.position.copy(pos);

        const playingPs5 = spot === 'sofa' && k === 1 && !talking;
        if (playingPs5) ps5Active = true;
        const sitting = meeting || !standing || ((spot === 'kopi' || spot === 'sofa') && k === 1 && !talking);
        if (!meeting && standing && walking) {
          if (spot === 'ibadah' && ibadahSub === 'to_sajadah') {
            a.root.rotation.set(0, Math.atan2(-(mSlot.x - wSlot.x), -(mSlot.z - wSlot.z)), 0);
          } else {
            pathAt(origin, dest, Math.min(1, Math.max(0, k + (going ? 0.02 : -0.02))), ahead, tmp);
            const dx = ahead.x - pos.x;
            const dz = ahead.z - pos.z;
            if (dx * dx + dz * dz > 1e-8) a.root.rotation.set(0, Math.atan2(-dx, -dz), 0);
          }
        } else if (talking && hoTo) a.root.rotation.set(0, Math.atan2(-(hoTo.seat.x - pos.x), -(hoTo.seat.z - pos.z)), 0);
        else if (meeting) a.root.rotation.set(0, mSeat.rotY, 0);
        else if (spot === 'sofa' && k === 1) a.root.rotation.set(0, sofaRotY, 0);
        else if (spot === 'ibadah' && ibadahSub === 'wudhu') a.root.rotation.set(0, 0, 0);
        else if (spot === 'ibadah' && ibadahSub === 'sholat') a.root.rotation.set(0, Math.PI / 2, 0);
        else if (standing) a.root.rotation.set(0, 0, 0);
        else a.root.rotation.set(0, a.homeRotY, 0);

        a.root.position.y = spot === 'kopi' && k === 1 && !talking ? 0.14 : spot === 'sofa' && k === 1 && !talking ? -0.1 : 0;
        a.label.set(pos.x, (standing && !sitting ? 1.95 : (cinematic ? 1.75 : 2.1)) + hk * 2, pos.z);
        if (reduce) continue;

        // Reset dasar tiap frame sebelum pose spesifik (mencegah sisa offset gerakan rukuk/sujud/ps5).
        a.body.position.set(0, 0.92, 0);
        a.body.rotation.set(0, 0, 0);
        a.head.position.set(0, 1.42 + hk, 0);
        a.head.rotation.set(0, 0, 0);
        a.armL.position.set(-0.29, 1.12, 0);
        a.armR.position.set(0.29, 1.12, 0);
        a.legL.position.set(-0.11, 0.62, 0);
        a.legR.position.set(0.11, 0.62, 0);
        a.pad.visible = false;

        const s = Math.sin(t * 9 + a.phase);
        if (spot === 'ibadah' && ibadahSub === 'wudhu') {
          const stream = wudhuStreams[a.index % wudhuStreams.length];
          if (stream) {
            stream.visible = true;
            stream.scale.y = 0.8 + 0.25 * Math.sin(t * 24);
          }
          const splash = 0.32 * Math.sin(t * 8 + a.phase);
          a.body.position.set(0, 0.96, 0);
          a.body.rotation.set(-0.12, 0, 0);
          a.head.position.set(0, 1.45 + hk, -0.06);
          a.head.rotation.set(-0.34 + 0.08 * Math.sin(t * 6), 0.1 * Math.sin(t * 4), 0);
          a.legL.position.set(-0.11, 0.7, 0);
          a.legR.position.set(0.11, 0.7, 0);
          a.legL.rotation.set(0, 0, 0);
          a.legR.rotation.set(0, 0, 0);
          a.armL.position.set(-0.27, 1.15, -0.04);
          a.armR.position.set(0.27, 1.15, -0.04);
          a.armL.rotation.set(1.18 + splash, 0, 0.22);
          a.armR.rotation.set(1.18 - splash, 0, -0.22);
        } else if (spot === 'ibadah' && ibadahSub === 'sholat') {
          const pu = Math.max(0, Math.min(1, (idleCycle - 5.2) / 5.0));
          a.legL.position.set(-0.11, 0.7, 0);
          a.legR.position.set(0.11, 0.7, 0);
          a.legL.rotation.set(0, 0, 0);
          a.legR.rotation.set(0, 0, 0);
          if (pu < 0.16) {
            // Takbiratul ihram -> bersedekap.
            a.body.position.set(0, 0.98, 0);
            a.head.position.set(0, 1.48 + hk, 0);
            a.armL.position.set(-0.29, 1.18, 0);
            a.armR.position.set(0.29, 1.18, 0);
            if (pu < 0.06) {
              const raise = smooth(pu / 0.06);
              a.armL.rotation.set(2.3 * raise, 0, 0.15);
              a.armR.rotation.set(2.3 * raise, 0, -0.15);
            } else {
              a.armL.rotation.set(1.12, 0, 0.45);
              a.armR.rotation.set(1.12, 0, -0.45);
              a.head.rotation.set(-0.15, 0, 0);
            }
          } else if (pu < 0.34) {
            // Rukuk: membungkuk menghadap kiblat (-Z lokal = -X dunia).
            const bend = pu < 0.21 ? smooth((pu - 0.16) / 0.05) : pu > 0.29 ? 1 - smooth((pu - 0.29) / 0.05) : 1;
            const pitch = -1.24 * bend;
            a.body.position.set(0, 0.72 + 0.26 * Math.cos(pitch), 0.26 * Math.sin(pitch));
            a.body.rotation.set(pitch, 0, 0);
            a.head.position.set(0, 0.72 + 0.76 * Math.cos(pitch), 0.76 * Math.sin(pitch));
            a.head.rotation.set(pitch * 0.65, 0, 0);
            a.armL.position.set(-0.27, 0.72 + 0.46 * Math.cos(pitch), 0.46 * Math.sin(pitch));
            a.armR.position.set(0.27, 0.72 + 0.46 * Math.cos(pitch), 0.46 * Math.sin(pitch));
            a.armL.rotation.set(0.22 * bend, 0, 0.08);
            a.armR.rotation.set(0.22 * bend, 0, -0.08);
          } else if (pu < 0.44) {
            // I'tidal: berdiri tegak sejenak.
            a.body.position.set(0, 0.98, 0);
            a.head.position.set(0, 1.48 + hk, 0);
            a.armL.position.set(-0.29, 1.18, 0);
            a.armR.position.set(0.29, 1.18, 0);
            a.armL.rotation.set(0.08, 0, 0.08);
            a.armR.rotation.set(0.08, 0, -0.08);
          } else if (pu < 0.72) {
            // Sujud di atas sajadah.
            a.legL.position.set(-0.11, 0.22, -0.04);
            a.legR.position.set(0.11, 0.22, -0.04);
            a.legL.rotation.set(-1.35, 0, 0);
            a.legR.rotation.set(-1.35, 0, 0);
            const pitch = -1.36;
            a.body.position.set(0, 0.28 + 0.24 * Math.cos(pitch), 0.24 + 0.24 * Math.sin(pitch));
            a.body.rotation.set(pitch, 0, 0);
            a.head.position.set(0, 0.22 * K.agen.kepala + 0.04, -0.44);
            a.head.rotation.set(-1.1, 0, 0);
            a.armL.position.set(-0.24, 0.32, -0.22);
            a.armR.position.set(0.24, 0.32, -0.22);
            a.armL.rotation.set(1.25, 0, 0.15);
            a.armR.rotation.set(1.25, 0, -0.15);
          } else {
            // Duduk Iftirasy / Tahiyat -> Salam kanan & kiri.
            a.legL.position.set(-0.11, 0.24, -0.08);
            a.legR.position.set(0.11, 0.24, -0.08);
            a.legL.rotation.set(-1.42, 0, 0);
            a.legR.rotation.set(-1.42, 0, 0);
            a.body.position.set(0, 0.56, 0.12);
            a.head.position.set(0, 1.06 + hk, 0.12);
            a.armL.position.set(-0.26, 0.76, 0.12);
            a.armR.position.set(0.26, 0.76, 0.12);
            a.armL.rotation.set(0.85, 0, 0.15);
            a.armR.rotation.set(0.95, 0, -0.15);
            if (pu >= 0.88) {
              const su = (pu - 0.88) / 0.12;
              const yaw = su < 0.5 ? -0.68 * Math.sin((su / 0.5) * Math.PI) : 0.68 * Math.sin(((su - 0.5) / 0.5) * Math.PI);
              a.head.rotation.set(0, yaw, 0);
            }
          }
        } else if (!sitting) {
          const bob = walking ? 0.03 * Math.abs(s) : 0;
          a.body.position.y = 0.98 + bob;
          a.head.position.y = 1.48 + hk + bob;
          a.armL.position.y = a.armR.position.y = 1.18 + bob;
          a.legL.position.y = a.legR.position.y = 0.7;
          a.legL.rotation.set(walking ? 0.6 * s : 0, 0, 0);
          a.legR.rotation.set(walking ? -0.6 * s : 0, 0, 0);
          if (talking) {
            a.armL.rotation.set(0.65 + 0.25 * Math.sin(t * 7), 0, 0.14);
            a.armR.rotation.set(0.75 + 0.25 * Math.cos(t * 7), 0, -0.14);
            a.head.rotation.set(0.05 * Math.sin(t * 4), 0.1 * Math.sin(t * 3), 0);
          } else {
            a.armL.rotation.set(walking ? -0.5 * s : 0, 0, 0.08);
            a.armR.rotation.set(walking ? 0.5 * s : 0, 0, -0.08);
            a.head.rotation.set(walking ? 0 : 0.15, 0, 0);
          }
        } else {
          a.legL.position.y = a.legR.position.y = 0.62;
          a.legL.rotation.set(1.4, 0, 0);
          a.legR.rotation.set(1.4, 0, 0);
          a.body.position.y = 0.92;
          a.head.position.y = 1.42 + hk;
          a.armL.position.y = a.armR.position.y = 1.12;
          if (talkPhase && hoTo === a) {
            a.armL.rotation.set(0.65 + 0.15 * Math.sin(t * 6), 0, 0.15);
            a.armR.rotation.set(0.65 + 0.15 * Math.cos(t * 6), 0, -0.15);
            a.head.rotation.set(0.06 * Math.sin(t * 4), a.key === 'anomali' ? -0.5 : 0.5, 0);
          } else if (playingPs5) {
            a.pad.visible = true;
            a.pad.position.set(0, 0.96 + 0.02 * Math.sin(t * 7 + a.phase), -0.35);
            a.pad.rotation.set(0.22 + 0.1 * Math.cos(t * 9 + a.phase), 0, 0.18 * Math.sin(t * 7 + a.phase));
            a.armL.rotation.set(1.16 + 0.14 * Math.sin(t * 14 + a.phase), 0, 0.24);
            a.armR.rotation.set(1.16 + 0.14 * Math.cos(t * 14 + a.phase), 0, -0.24);
            a.body.position.y = 0.92 + 0.022 * Math.abs(Math.sin(t * 5 + a.phase));
            a.head.rotation.set(-0.04 + 0.06 * Math.sin(t * 4.5 + a.phase), 0.14 * Math.sin(t * 3.1 + a.phase), 0.05 * Math.sin(t * 6));
          } else if (busy) {
            a.armL.rotation.set(1.15 + 0.12 * Math.sin(t * 16 + a.phase), 0, 0.1);
            a.armR.rotation.set(1.15 + 0.12 * Math.sin(t * 16 + a.phase + 2), 0, -0.1);
            a.body.position.y = 0.92 + 0.012 * Math.abs(s);
            a.head.rotation.set(-0.08 + 0.04 * Math.sin(t * 3 + a.phase), 0.08 * Math.sin(t * 1.3 + a.phase), 0);
          } else if (meeting) {
            a.armL.rotation.set(0.7 + 0.18 * Math.max(0, Math.sin(t * 2.2 + a.phase)), 0, 0.15);
            a.armR.rotation.set(0.7 + 0.18 * Math.max(0, Math.cos(t * 2.0 + a.phase)), 0, -0.15);
            a.body.position.y = 0.92 + 0.01 * Math.sin(t * 1.8 + a.phase);
            a.head.rotation.set(0.05 * Math.sin(t * 2 + a.phase), 0.35 * Math.sin(t * 0.9 + a.phase), 0);
          } else if (act === 'belajar') {
            a.armL.rotation.set(0.9, 0, 0.2);
            a.armR.rotation.set(0.9 + 0.2 * Math.max(0, Math.sin(t * 0.8 + a.phase)), 0, -0.2);
            a.head.rotation.set(-0.38 + 0.04 * Math.sin(t * 1.2 + a.phase), -0.32, 0);
          } else {
            a.armL.rotation.set(0.5, 0, 0.12);
            a.armR.rotation.set(0.5, 0, -0.12);
            a.body.position.y = 0.92 + 0.01 * Math.sin(t * 1.6 + a.phase);
            a.head.rotation.set(0, 0.5 * Math.sin(t * 0.4 + a.phase), 0);
          }
        }
      }
      if (!reduce) {
        ps5HudA.scale.z = ps5Active ? 0.65 + 0.45 * Math.sin(t * 7) : 1;
        ps5HudB.position.y = ps5Active ? 1.1 + 0.12 * Math.sin(t * 5.2) : 1.1;
        ps5HudC.position.z = ps5Active ? 6.58 + 0.14 * Math.cos(t * 6.5) : 6.58;
        (ps5Led.material as MeshLambertMaterial).emissiveIntensity = ps5Active ? 1.1 + 0.4 * Math.sin(t * 8) : 0.7;
      }
    };

    const draw = (t: number) => {
      placeCamera(t);
      applyState(t);
      renderer.render(scene, camera);
      for (const a of actors) place(anchors.current?.get(a.key), labelAt.set(a.label.x, a.label.y + naik, a.label.z));
      place(boardAnchor.current, boardAt);
      live.current.dirty = false;
    };
    let lastT = 0;
    if (drive) drive.current = (t: number) => draw((lastT = t));
    if (manual) redraw = () => draw(lastT);

    let raf = 0;
    let running = true;
    let visible = true;
    let last = 0;
    const minGap = touch ? 1000 / 30 : 0;
    const start = performance.now();
    const frame = (now: number) => {
      raf = 0;
      if (!running || !visible || document.hidden) return;
      if (now - last >= minGap) {
        last = now;
        draw((now - start) / 1000);
      }
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!manual && !raf && running) raf = requestAnimationFrame(frame);
    };
    const poll = reduce ? window.setInterval(() => live.current.dirty && kick(), 250) : 0;
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      if (visible) kick();
    });
    io.observe(el);
    const onVis = () => !document.hidden && kick();
    document.addEventListener('visibilitychange', onVis);
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      onFail?.();
    });
    if (manual) draw(0);
    kick();
    onReady?.();

    return () => {
      running = false;
      if (drive) drive.current = null;
      if (raf) cancelAnimationFrame(raf);
      window.clearInterval(poll);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      for (const d of disposables) d.dispose();
      K.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // The scene is built once per set of desks; their state is read live from `live`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desks.map((d) => d.desk.key).join(','), cinematic, director, idleZoom, manual, gaya]);

  return <div ref={host} className="ko-canvas" />;
}
