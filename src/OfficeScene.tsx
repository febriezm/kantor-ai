import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  BoxGeometry,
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
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RUANGAN } from './config';
import { buatKitGaya } from './gaya';
import type { Bahan, Dunia, Peran } from './gaya/alat';
import { createFaceTextures, createMonitorTextures } from './actorExpressions';

type AgentKey = string;
import { idleAt, type DeskState, type IdleSpot } from './office';
import type { ActorDeskPhase } from './workflow';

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
  /** Tampilan lantai aktif: 1 (Inventori), 2 (Akuntansi), atau 'all' (gedung 2 lantai). */
  floorView?: 1 | 2 | 'all';
  /** Jumlah catatan di Mission Board Lantai 2 (opsional, default sama dengan boardCount). */
  boardCount2?: number;
  /** Actor yang sedang dipanggil menuju mejanya sebelum mulai eksekusi/audit. */
  preparingActors?: readonly string[];
  /** Aktifkan jeda diam sejenak di meja sebelum mulai mengerjakan task (false pada timelapse/rekam). */
  deskPreparation?: boolean;
  /** ID tiket & timestamp mulai eksekusi live agar ekspresi lama/bingung selaras dengan waktu nyata. */
  executingTicketId?: string | null;
  executingStartedAt?: number | null;
  /** Callback saat fase kesiapan meja tiap actor berubah. */
  onActorDeskPhaseChange?: (phases: Record<string, ActorDeskPhase>) => void;
  /** Callback saat user mengklik papan tulis (Kanban) di scene 3D. */
  onOpenKanban?: () => void;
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
const FLOOR2_Y = 3.65;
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

const MEETING_SEATS_F2 = [
  { x: 1.5, z: -5.5, rotY: -Math.PI / 2 },
  { x: 2.35, z: -7.0, rotY: Math.PI + 0.52 },
  { x: 4.05, z: -7.0, rotY: Math.PI - 0.52 },
  { x: 4.9, z: -5.5, rotY: Math.PI / 2 },
  { x: 4.05, z: -4.0, rotY: 0.52 },
  { x: 2.35, z: -4.0, rotY: -0.52 },
] as const;

const ROOFTOP_SLOTS = [
  { x: -9.25, z: 5.55, rotY: -Math.PI / 2 },
  { x: -8.05, z: 5.55, rotY: Math.PI / 2 },
  { x: -6.85, z: 7.35, rotY: -Math.PI / 2 },
  { x: -5.65, z: 7.35, rotY: Math.PI / 2 },
  { x: -8.05, z: 7.55, rotY: Math.PI / 2 },
] as const;

const PANTRY_SLOTS = [
  { x: 6.0, z: 7.05 },
  { x: 6.6, z: 7.05 },
  { x: 7.2, z: 7.05 },
  { x: 7.8, z: 7.05 },
  { x: 8.4, z: 7.05 },
] as const;

const SERVER_SLOTS = [
  { x: -9.25, z: -1.45, rotY: Math.PI / 2 },
  { x: -9.25, z: -0.35, rotY: Math.PI / 2 },
  { x: -9.25, z: 0.75, rotY: Math.PI / 2 },
  { x: -9.25, z: 1.75, rotY: Math.PI / 2 },
  { x: -9.45, z: 2.65, rotY: Math.PI / 2 },
] as const;

const ARSIP_SLOTS = [
  { x: -9.5, z: 0.95, rotY: Math.PI / 2, mode: 'stand' as const },
  { x: -9.5, z: 2.05, rotY: Math.PI / 2, mode: 'stand' as const },
  { x: -9.5, z: -0.2, rotY: Math.PI / 2, mode: 'stand' as const },
  { x: -9.2, z: -1.45, rotY: 0, mode: 'sit' as const },
  { x: -7.75, z: 0.25, rotY: Math.PI / 2, mode: 'sit' as const },
] as const;

interface Actor {
  key: AgentKey;
  baseKey: string;
  floor: 1 | 2;
  root: Group;
  body: Mesh;
  head: Mesh;
  faceMat: MeshBasicMaterial;
  armL: Mesh;
  armR: Mesh;
  legL: Mesh;
  legR: Mesh;
  pad: Group;
  screen: Mesh;
  sideScreen: Mesh | null;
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
  prevBusy: boolean;
  prevDest: Vector3;
  prevPos: Vector3;
  walkBack: { fromDest: Vector3; fromK: number; startT: number; dur: number } | null;
  walkOut: { toDest: Vector3; toK: number; startT: number; dur: number } | null;
  deskPhase: ActorDeskPhase;
  settleUntil: number;
  bootStartT: number;
  workStartT: number;
  doneUntilT: number;
}

const DESK_SETTLE_SEC = 0.8;

const smooth = (x: number) => x * x * (3 - 2 * x);

export default function OfficeScene({ desks, night, boardCount, anchors, boardAnchor, cinematic, director, idleZoom = 0.9, manual, drive, onReady, onFail, gaya, handoff = null, cameraFocus = null, floorView = 1, boardCount2, preparingActors = [], deskPreparation = true, executingTicketId = null, executingStartedAt = null, onActorDeskPhaseChange, onOpenKanban }: SceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ desks, night, boardCount, boardCount2, handoff, cameraFocus, floorView, preparingActors, deskPreparation, executingTicketId, executingStartedAt, onActorDeskPhaseChange, onOpenKanban, dirty: true });
  live.current = { desks, night, boardCount, boardCount2, handoff, cameraFocus, floorView, preparingActors, deskPreparation, executingTicketId, executingStartedAt, onActorDeskPhaseChange, onOpenKanban, dirty: true };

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
    const monTex = createMonitorTextures(disposables);
    const faceInk = gaya === 'stickman' ? '#ffffff' : gaya === 'hologram' ? '#67e8f9' : '#1e1b2e';
    const faceZ = gaya === 'voxel' || gaya === 'gedung30' ? -0.201 : -0.223;
    const faceTex = createFaceTextures(disposables, faceInk);
    const faceGeo = geo(new PlaneGeometry(0.21, 0.135));
    const mainScreenGeo = geo(new BoxGeometry(0.6, 0.36, 0.01));
    const sideScreenGeo = geo(new BoxGeometry(0.32, 0.22, 0.01));
    // Semua bahan & bentuk lewat kit gaya; peran objek ikut di bahan (userData.peran) supaya bentuknya juga ikut gaya.
    const mat = (color: string, peran: Peran, emissive?: string) => K.bahan(color, peran, emissive);
    const peranDari = (m: Material) => (m.userData.peran ?? 'kayu') as Peran;
    const add = (mesh: Mesh, x: number, y: number, z: number, parent: Scene | Group | Mesh = curParent) => {
      mesh.position.set(x, y, z);
      parent.add(mesh);
      K.hias?.(mesh, peranDari(mesh.material as Material));
      return mesh;
    };
    const box = (w: number, h: number, d: number, m: Material, x: number, y: number, z: number, parent?: Group) => add(new Mesh(K.kotak(w, h, d, peranDari(m)), m), x, y, z, parent);
    const cyl = (rt: number, rb: number, h: number, m: Material) => new Mesh(K.tabung(rt, rb, h, peranDari(m)), m);
    const ball = (r: number, m: Material, kubah = false) => new Mesh(K.bola(r, peranDari(m), kubah), m);
    const cone = (r: number, h: number, m: Material, open = false) => new Mesh(K.kerucut(r, h, peranDari(m), open), m);

    const floor1Group = new Group();
    const floor2Group = new Group();
    floor2Group.position.y = FLOOR2_Y;
    floor2Group.visible = floorView !== 1;
    const stairsGroup = new Group();
    stairsGroup.visible = floorView !== 1;
    kantor.add(floor1Group, floor2Group, stairsGroup);
    let curParent: Group = kantor;
    const boardHitTargets: Mesh[] = [];

    // ---------- the building (22m x 17m × 2 lantai: Lt.1 Inventori & Lt.2 Akuntansi) ----------
    const lineM = mat('#cdb79c', 'garis');
    const wallM = mat('#fbf6ef', 'dinding');
    const wallSideM = mat('#f1e8dc', 'dinding');
    const trimM = mat('#271b3f', 'bingkai');
    const woodM = mat('#a87c56', 'kayu');
    const glassM = mat('#bfe3ff', 'kaca', '#7fb8e6');
    const partGlassM = mat('#d6ecff', 'kaca', '#5fa8e6');
    partGlassM.transparent = true;
    partGlassM.opacity = 0.24;
    const legM = mat('#4b3b62', 'kaki');
    const chairM = mat('#3a2a5c', 'kursi');
    const metalM = mat('#8fa2b2', 'logam');
    const screenMat = (color: string, glow: string) => mat(color, 'layar', glow);
    const potM = mat('#c26b3b', 'pot');
    const leafM = mat('#3f9b4f', 'daun');
    const leaf2M = mat('#5bbf5e', 'daun');
    const acBodyM = mat('#e8eef5', 'kertas');
    const acTrimM = mat('#94a3b8', 'logam');
    const acVentM = mat('#1e293b', 'bingkai');
    const binBodyM = mat('#475569', 'logam');
    const binRimM = mat('#1e293b', 'bingkai');
    const barWoodM = mat('#6b4423', 'kayu');
    const barTopM = mat('#f5efe6', 'kertas');
    const beamM = new MeshBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.1, depthWrite: false });
    disposables.push(beamM);

    box(W + 0.6, 0.5, D + 0.6, mat('#3a2a5c', 'alas'), CX, -0.4, 0.15, kantor);
    // Pelat lantai 2 + lis pemisah antar lantai & tangga penghubung eksterior di sisi kanan.
    box(W + 0.44, 0.18, D + 0.44, mat('#3a2a5c', 'alas'), CX, -0.23, 0, floor2Group);
    box(W + 0.46, 0.08, 0.14, metalM, CX, 0.04, Z1 + 0.12, floor2Group);
    box(0.14, 0.08, D + 0.46, metalM, X1 + 0.12, 0.04, 0, floor2Group);
    {
      const steps = 13;
      const sx = 11.72;
      const zStart = 3.2;
      const zEnd = -1.6;
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.5) / steps;
        box(1.05, 0.08, 0.38, metalM, sx, u * (FLOOR2_Y - 0.15), zStart + (zEnd - zStart) * u, stairsGroup);
      }
      // Bordes atas Lantai 2 + tiang penyangga tangga + rel pegangan.
      box(1.18, 0.14, 1.35, mat('#3a2a5c', 'alas'), sx, FLOOR2_Y - 0.14, -2.05, stairsGroup);
      box(0.08, 0.88, 1.35, trimM, sx + 0.55, FLOOR2_Y + 0.36, -2.05, stairsGroup);
      for (const pz of [-2.4, 0.8, 3.1]) {
        const ph = pz < -1 ? FLOOR2_Y : pz < 1.5 ? FLOOR2_Y * 0.58 : 0.9;
        box(0.1, ph, 0.1, trimM, sx + 0.52, ph / 2, pz, stairsGroup);
      }
      const railLen = Math.hypot(zStart - zEnd, FLOOR2_Y - 0.2);
      const rail = box(0.06, 0.06, railLen, metalM, sx + 0.52, FLOOR2_Y * 0.5 + 0.72, (zStart + zEnd) / 2, stairsGroup);
      rail.rotation.x = Math.atan2(FLOOR2_Y - 0.2, zStart - zEnd);
    }

    const floors: { m: Bahan; r: { floor: string; floorNight: string } }[] = [];
    const notesByFloor: Record<1 | 2, Mesh[]> = { 1: [], 2: [] };
    const wudhuStreamsByFloor: Record<1 | 2, Mesh[]> = { 1: [], 2: [] };
    const standLamps: Mesh[] = [];
    const ps5Huds: { floor: 1 | 2; a: Mesh; b: Mesh; c: Mesh; led: Mesh }[] = [];
    const pendant: { shade: Mesh; bulb: Mesh; light: PointLight | null; glow: string; intensity: number; floor: 1 | 2 }[] = [];

    const FLOOR2_PALETTE: Record<string, { floor: string; rug: string }> = {
      pm: { floor: '#dbe4ec', rug: '#0f766e' },
      meeting: { floor: '#e5e8ee', rug: '#1e3a5f' },
      kerja: { floor: '#dce1e7', rug: '#334155' },
      santai: { floor: '#e8e3d9', rug: '#0d9488' },
    };

    const buildFloor = (floorNum: 1 | 2) => {
      curParent = floorNum === 1 ? floor1Group : floor2Group;
      for (const r of ROOMS) {
        const pal = floorNum === 2 ? FLOOR2_PALETTE[r.key] : null;
        const rFloor = pal ? pal.floor : r.floor;
        const rRug = pal ? pal.rug : r.rug;
        const rm = { ...r, floor: rFloor, floorNight: shade(rFloor, 0.32), rug: rRug };
        const m = mat(rm.floor, 'lantai');
        const rw = r.x1 - r.x0;
        const rd = r.z1 - r.z0;
        const cx = (r.x0 + r.x1) / 2;
        const cz = (r.z0 + r.z1) / 2;
        if (floorNum === 2 && r.key === 'santai') {
          // Zona kiri (-11 .. -4.8) adalah Rooftop Cafe outdoor berdek kayu & turf; zona kanan (-4.8 .. 11) lantai interior.
          box(rw - 6.24, 0.14, rd - 0.02, m, 3.1, -0.07, cz);
          for (let z = r.z0 + 0.5; z < r.z1 - 0.15; z += 0.8) box(rw - 6.3, 0.005, 0.02, lineM, 3.1, 0.002, z);
          const deckM = mat('#8b5e3c', 'kayu');
          box(6.16, 0.14, rd - 0.02, deckM, -7.9, -0.07, cz);
          for (let z = r.z0 + 0.4; z < r.z1 - 0.15; z += 0.45) box(6.05, 0.008, 0.03, mat('#5c3a21', 'kayu'), -7.9, 0.003, z);
          box(1.15, 0.02, rd - 0.4, mat('#4f9d4a', 'daun'), -10.35, 0.012, cz);
          box(4.8, 0.02, 2.8, mat(rm.rug, 'karpet'), -0.9, 0.012, 6.95);
        } else {
          box(rw - 0.04, 0.14, rd - 0.02, m, cx, -0.07, cz);
          for (let z = r.z0 + 0.5; z < r.z1 - 0.15; z += 0.8) box(rw - 0.1, 0.005, 0.02, lineM, cx, 0.002, z);
          if (r.key === 'pm') {
            if (floorNum === 2) add(cyl(1.85, 1.85, 0.02, mat(rm.rug, 'karpet')), -8.85, 0.012, -4.9);
            else box(3.8, 0.02, 3.6, mat(rm.rug, 'karpet'), -8.8, 0.012, -4.9);
          } else if (r.key === 'meeting') {
            if (floorNum === 2) {
              add(cyl(2.25, 2.25, 0.02, mat(rm.rug, 'karpet')), 3.2, 0.012, -5.5);
              box(3.1, 0.02, 2.6, mat('#0f766e', 'karpet'), 8.4, 0.012, -4.9);
            } else {
              box(5.2, 0.02, 3.2, mat(rm.rug, 'karpet'), 5.0, 0.012, -5.5);
            }
          } else if (r.key === 'kerja') {
            box(13.6, 0.02, 2.9, mat(rm.rug, 'karpet'), 1.6, 0.012, 0.55);
          } else {
            box(4.8, 0.02, 2.8, mat(rm.rug, 'karpet'), -0.9, 0.012, 6.95);
          }
        }
        floors.push({ m, r: rm });
      }
      box(W, 3.45, 0.18, wallM, CX, 1.725, Z0 - 0.09);
      box(W, 0.12, 0.22, woodM, CX, 0.06, Z0 - 0.02);
      if (floorNum === 1) {
        box(0.18, 3.45, D, wallSideM, X0 - 0.09, 1.725, 0);
        box(0.22, 0.12, D, woodM, X0 - 0.02, 0.06, 0);
      } else {
        // Lantai 2 sisi barat: dinding penuh untuk Ruang PM & Ruang Arsip (-8.5..+3.5), terbuka menjadi balkon railing kaca untuk Rooftop Cafe (+3.5..+8.5).
        box(0.18, 3.45, 12.0, wallSideM, X0 - 0.09, 1.725, -2.5);
        box(0.22, 0.12, 12.0, woodM, X0 - 0.02, 0.06, -2.5);
        const railWoodM = mat('#9c6644', 'kayu');
        // Railing kaca + pegangan kayu teak sepanjang tepi barat (X0) & depan (Z1) Rooftop Cafe.
        box(0.12, 0.18, 5.0, wallSideM, X0 - 0.02, 0.09, 6.0);
        box(0.05, 0.8, 4.92, partGlassM, X0 - 0.02, 0.58, 6.0);
        box(0.1, 0.06, 5.05, railWoodM, X0 - 0.02, 1.02, 6.0);
        for (const pz of [3.54, 6.0, 8.46]) box(0.08, 1.04, 0.08, trimM, X0 - 0.02, 0.52, pz);
        box(6.2, 0.18, 0.12, wallSideM, -7.9, 0.09, Z1 - 0.04);
        box(6.1, 0.8, 0.05, partGlassM, -7.9, 0.58, Z1 - 0.04);
        box(6.25, 0.06, 0.1, railWoodM, -7.9, 1.02, Z1 - 0.04);
        for (const px of [-7.9, -4.82]) box(0.08, 1.04, 0.08, trimM, px, 0.52, Z1 - 0.04);
      }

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

    // 2) Sekat Ruang Kaca Barat: Lt.1 = Ruang Server (dinding kaca) | Lt.2 = Ruang Arsip Audit (dinding tembok normal seperti ruangan lain).
    if (floorNum === 1) {
      glassWallZ(-7.2, -2.7, 1.6);
      box(0.12, 0.06, 1.2, trimM, -7.2, 2.23, 2.2);
      glassWallZ(-7.2, 2.8, 3.5);
    } else {
      solidWallZ(-7.2, -2.7, 1.6);
      solidWallZ(-7.2, 2.8, 3.5);
    }

    // 3) Sekat selatan Ruang Kiri & Ruang Kerja (z = 3.5, pintu koridor x = 2.8 .. 4.3): memakai tembok normal biasa.
    solidWallX(3.5, -11.0, 2.8);
    solidWallX(3.5, 4.3, 11.0);

    // 4) Sekat Zona Bawah (-11..-4.8 | -4.8..2.8 | 2.8..11):
    // Lantai 2 memakai dinding kaca ke Rooftop Cafe (-4.8) & dinding kaca sisi depan kamera (z = 8.46) pada area santai/game.
    if (floorNum === 1) {
      solidWallZ(-4.8, 5.4, 8.5);
    } else {
      glassWallZ(-4.8, 5.4, 8.5);
      glassWallX(8.46, -4.8, 2.8);
    }
    solidWallZ(2.8, 5.8, 8.5); // Pintu Dapur / Pantry di z = 3.5 .. 5.8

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
    for (const z of floorNum === 1 ? [-7.3, 5.0] : [-7.3]) {
      box(0.06, 1.1, 1.45, trimM, X0, 1.9, z);
      box(0.04, 0.96, 1.31, glassM, X0 + 0.03, 1.9, z);
    }

    // Mission Board / Papan Tulis (di Ruang Kerja tengah, menempel pada feature wall z = -2.7).
    const boardFrame = box(2.4, 1.35, 0.08, trimM, BOARD.x, 1.65, -2.61);
    const boardFace = box(2.22, 1.18, 0.04, mat('#f7f2ea', 'papan'), BOARD.x, 1.65, -2.56);
    boardHitTargets.push(boardFrame, boardFace);
    const noteColors =
      floorNum === 2
        ? ['#38bdf8', '#2dd4bf', '#a7f3d0', '#fbbf24', '#60a5fa', '#c084fc', '#2dd4bf', '#38bdf8']
        : ['#ffd166', '#f3355b', '#7bdff2', '#b2f7ef', '#f7aef8', '#cdb4db', '#ffd166', '#7bdff2'];
    const notes = noteColors.map((c, i) => {
      const n = box(0.42, 0.34, 0.02, mat(c, 'catatan', c), BOARD.x - 0.78 + (i % 4) * 0.52, 1.92 - Math.floor(i / 4) * 0.48, -2.53);
      (n.material as MeshLambertMaterial).emissiveIntensity = K.selaluMalam ? 0.7 : 0.2;
      n.rotation.z = ((i * 37) % 7) / 60 - 0.05;
      boardHitTargets.push(n);
      return n;
    });
    notesByFloor[floorNum] = notes;

    // Helper furnitur profesional.
    const shelf = (x: number, z: number, rot = 0) => {
      const g = new Group();
      box(1.35, 1.9, 0.4, woodM, 0, 0.95, 0, g);
      const bookColors = ['#e4572e', '#2a9d8f', '#f2b134', '#3a86ff', '#8e6bd8', '#ff5d8f'];
      for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) box(0.14, 0.36, 0.26, mat(bookColors[(i + row) % 6]!, 'buku'), -0.48 + i * 0.19, 0.42 + row * 0.58, 0.04, g);
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      curParent.add(g);
    };
    const guestChair = (x: number, z: number, rotY = 0, cMat: Material = chairM) => {
      const g = new Group();
      box(0.5, 0.08, 0.48, cMat, 0, 0.48, 0, g);
      box(0.5, 0.52, 0.08, cMat, 0, 0.76, 0.22, g);
      for (const lx of [-0.2, 0.2]) for (const lz of [-0.18, 0.18]) box(0.05, 0.46, 0.05, metalM, lx, 0.23, lz, g);
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      curParent.add(g);
    };
    const plant = (x: number, z: number, s = 1) => {
      add(cyl(0.2 * s, 0.16 * s, 0.4 * s, potM), x, 0.2 * s, z);
      add(cone(0.34 * s, 0.9 * s, leafM), x, 0.85 * s, z);
      add(ball(0.26 * s, leaf2M), x + 0.12 * s, 0.7 * s, z + 0.1 * s);
    };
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
      curParent.add(g);
    };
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
    if (floorNum === 1) acUnitLeft(7.6, 2.82); // AC Mushola Lt.1 (Lt.2 adalah Rooftop outdoor)
    acStanding(-4.15, 3.84, 0); // AC Ruang Santai menempel rapi di sudut dinding utara
    acStanding(3.35, 7.75, Math.PI / 2); // AC Ruang Dapur di sisi kiri agar sisi kulkas bersih

    // 1) Ruang PM (-11 .. -1, z: -8.5 .. -2.7):
    // Lantai 1: meja PM & Anomali, alat musik, 3 sofa formasi U ungu, TV.
    // Lantai 2: ruang Kepala Divisi Akuntansi — Brankas besi, Dashboard LED Finansial, L-Sofa Kulit Navy-Teal, meja kaca, Air Purifier & Coat Rack.
    shelf(-6.9, -8.22, 0);
    wallClock(-3.5, 2.55);
    for (const cx of [-5.65, -4.95, -4.25]) certFrameZ(cx, 1.88);
    certFrameX(-3.75, 1.98);
    certFrameX(-3.05, 1.98);
    guestChair(-5.4, -5.2, 0, floorNum === 2 ? mat('#1e3a5f', 'kursi') : chairM);
    guestChair(-4.5, -5.2, 0, floorNum === 2 ? mat('#1e3a5f', 'kursi') : chairM);
    trashBin(-5.9, -5.8);
    trashBin(-1.25, -5.8);
    trashBin(-7.45, -3.4);
    if (floorNum === 1) {
      // TV dinding kiri Ruang PM menghadap +X ke ruang tamu private.
      box(0.44, 0.54, 1.9, woodM, -10.66, 0.27, -4.9);
      box(0.08, 0.92, 1.62, trimM, -10.86, 1.58, -4.9);
      box(0.03, 0.8, 1.48, screenMat('#1d2d50', '#3a86ff'), -10.81, 1.58, -4.9);
      // Ruang tamu private dengan 3 sofa (formasi U) mengelilingi meja tamu di depan TV.
      const pmSofaSeatM = mat('#5b4a72', 'sofa');
      const pmSofaBackM = mat('#3a2a5c', 'sofa');
      box(0.76, 0.42, 1.95, pmSofaSeatM, -7.45, 0.21, -4.9);
      box(0.18, 0.5, 1.95, pmSofaBackM, -7.12, 0.62, -4.9);
      box(0.14, 0.24, 0.36, mat('#ffd166', 'sofa'), -7.32, 0.52, -5.5);
      box(0.14, 0.24, 0.36, mat('#7bdff2', 'sofa'), -7.32, 0.52, -4.3);
      for (const [sz, bz, pz] of [[-6.3, -6.58, -6.42], [-3.45, -3.17, -3.33]] as const) {
        box(1.65, 0.42, 0.72, pmSofaSeatM, -8.85, 0.21, sz);
        box(1.65, 0.5, 0.18, pmSofaBackM, -8.85, 0.62, bz);
        box(0.16, 0.34, 0.72, pmSofaBackM, -9.6, 0.45, sz);
        box(0.16, 0.34, 0.72, pmSofaBackM, -8.1, 0.45, sz);
        box(0.36, 0.24, 0.14, mat(sz < -5 ? '#ffd166' : '#ff8fa3', 'sofa'), -8.85, 0.52, pz);
      }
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
      curParent.add(kb);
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
      curParent.add(gt);
      plant(-10.4, -3.2, 1.05);
      plant(-1.5, -7.75, 0.95);
    } else {
      // Lantai 2 PM (Konsep Studio Eksekutif Terbuka): partisi kisi kayu vertikal, meja L-Shape PM, pojok konsultasi bundar + 2 barrel chair + gallery wall, tanpa formasi U sofa & TV.
      // 1) Kisi-kisi kayu vertikal estetik memisahkan area kerja PM & area konsultasi tamu.
      for (let kz = -7.6; kz <= -4.9; kz += 0.42) box(0.06, 2.1, 0.12, mat('#6e4c36', 'kayu'), -6.65, 1.05, kz);
      box(0.08, 0.06, 2.95, trimM, -6.65, 2.12, -6.25);
      // 2) Tambahan sayap meja eksekutif bentuk-L untuk PM Akuntansi + rak dokumen kerja.
      box(0.58, 0.07, 1.25, mat('#c9a27c', 'meja'), -5.95, 0.77, -6.1);
      box(0.52, 0.68, 0.45, mat('#4b3b62', 'kaki'), -5.95, 0.36, -6.5);
      box(0.26, 0.14, 0.3, acBodyM, -5.95, 0.88, -6.42);
      // 3) Dinding galeri seni bisnis di sisi barat (-10.85) + credenza tipis (menggantikan TV hiburan).
      box(0.36, 0.72, 1.95, mat('#5c4033', 'kayu'), -10.68, 0.36, -4.9);
      for (const gz of [-5.5, -4.3]) {
        box(0.04, 0.64, 0.86, trimM, -10.86, 1.62, gz);
        box(0.03, 0.5, 0.72, mat(gz < -4.9 ? '#0f766e' : '#38bdf8', 'catatan'), -10.83, 1.62, gz);
      }
      // 4) Pojok Konsultasi Klien Bundar: 1 meja kaca bundar, 1 sofa bench ramping timur, 2 kursi putar terracotta, lampu lantai lengkung.
      add(cyl(0.68, 0.68, 0.05, partGlassM), -8.85, 0.46, -4.9);
      add(cyl(0.06, 0.06, 0.44, metalM), -8.85, 0.22, -4.9);
      add(cyl(0.32, 0.32, 0.03, metalM), -8.85, 0.015, -4.9);
      add(cyl(0.06, 0.05, 0.12, potM), -8.85, 0.54, -4.9);
      add(ball(0.11, leaf2M), -8.85, 0.65, -4.9);
      // Bench eksekutif ramping di sisi timur meja bundar.
      box(0.68, 0.42, 1.55, mat('#1e3a5f', 'sofa'), -7.65, 0.21, -4.9);
      box(0.14, 0.42, 1.55, mat('#0f2744', 'sofa'), -7.38, 0.56, -4.9);
      // 2 Barrel Swivel Chairs warna terracotta di utara & barat meja bundar.
      const barrelSeatM = mat('#c26b3b', 'sofa');
      const barrelBackM = mat('#9a4e24', 'sofa');
      for (const [bx, bz, bry] of [[-8.85, -6.1, Math.PI], [-9.9, -4.9, -Math.PI / 2]] as const) {
        const bc = new Group();
        add(cyl(0.36, 0.32, 0.38, barrelSeatM), 0, 0.24, 0, bc);
        box(0.58, 0.42, 0.16, barrelBackM, 0, 0.56, 0.26, bc);
        box(0.28, 0.2, 0.12, mat('#fef3c7', 'sofa'), 0, 0.48, 0.12, bc);
        add(cyl(0.24, 0.24, 0.03, metalM), 0, 0.015, 0, bc);
        bc.position.set(bx, 0, bz);
        bc.rotation.y = bry;
        curParent.add(bc);
      }
      // 5) Brankas Digital + Rak Dinding Terbuka di dinding utara + Lampu Berdiri.
      box(0.72, 1.18, 0.66, binBodyM, -10.35, 0.59, -7.85);
      box(0.64, 1.06, 0.04, trimM, -10.35, 0.59, -7.51);
      add(cyl(0.08, 0.08, 0.05, metalM), -10.22, 0.66, -7.47).rotation.x = Math.PI / 2;
      box(0.14, 0.04, 0.03, screenMat('#4ade80', '#4ade80'), -10.46, 0.88, -7.48);
      for (const sy of [1.25, 1.75]) {
        box(1.5, 0.06, 0.34, mat('#6e4c36', 'kayu'), -8.85, sy, -8.25);
        for (let bi = 0; bi < 4; bi++) box(0.14, 0.3, 0.22, mat(bi % 2 ? '#0f766e' : '#1e3a5f', 'buku'), -9.3 + bi * 0.28, sy + 0.18, -8.25);
      }
      add(cyl(0.16, 0.16, 0.04, metalM), -10.2, 0.02, -3.45);
      add(cyl(0.025, 0.025, 1.65, metalM), -10.2, 0.84, -3.45);
      const pmLamp = add(cone(0.2, 0.24, mat('#fff3b0', 'lampu', '#000000'), true), -10.2, 1.7, -3.45);
      standLamps.push(pmLamp);
      plant(-7.35, -8.0, 0.9);
      plant(-1.5, -7.7, 0.95);
    }

    // 2) Ruang Meeting (-1 .. +11, z: -8.5 .. -2.7):
    // Lantai 1: meja rapat oak 3.6m, TV tengah + proyektor.
    // Lantai 2 (Executive Round Conference & Townhall Suite): Meja Marmer Bundar 2.7m di kiri-tengah + karpet bundar + lampu halo, Dual Command Screens, + Briefing Lounge Sofa & Coffee Bar di kanan!
    if (floorNum === 1) {
      box(2.35, 0.5, 0.44, woodM, 5.0, 0.25, Z0 + 0.25);
      box(2.45, 1.32, 0.09, trimM, 5.0, 1.82, Z0 + 0.06);
      box(2.26, 1.16, 0.03, screenMat('#13293d', '#38bdf8'), 5.0, 1.82, Z0 + 0.12);
      box(0.65, 0.2, 0.02, mat('#ffd166', 'catatan', '#ffd166'), 4.45, 2.02, Z0 + 0.15);
      box(0.84, 0.42, 0.02, mat('#7bdff2', 'catatan', '#7bdff2'), 5.58, 1.76, Z0 + 0.15);
      for (const [cx, cy] of [[2.25, 1.88], [3.05, 1.88], [6.95, 1.66], [7.75, 1.66]] as const) certFrameZ(cx, cy);
      wallClock(7.35, 2.45);
      trashBin(9.8, -3.5);
    } else {
      // Dinding Utara Lantai 2: Dual Display Command Center (layar utama kiri di atas area meja bundar + layar KPI kanan di atas area lounge briefing).
      for (const sx of [1.4, 1.56, 4.84, 5.0]) box(0.07, 1.8, 0.06, mat('#6e4c36', 'kayu'), sx, 1.75, Z0 + 0.06);
      box(2.35, 0.46, 0.4, mat('#5c4033', 'kayu'), 3.2, 0.23, Z0 + 0.24);
      box(2.45, 1.28, 0.08, trimM, 3.2, 1.8, Z0 + 0.06);
      box(2.26, 1.12, 0.03, screenMat('#0f172a', '#2dd4bf'), 3.2, 1.8, Z0 + 0.11);
      box(0.75, 0.35, 0.02, mat('#4ade80', 'catatan', '#4ade80'), 2.7, 1.85, Z0 + 0.13);
      box(0.84, 0.48, 0.02, mat('#38bdf8', 'catatan', '#38bdf8'), 3.68, 1.76, Z0 + 0.13);
      // Layar kedua di sisi kanan untuk presentasi Briefing Lounge.
      box(1.9, 1.1, 0.08, trimM, 8.2, 1.82, Z0 + 0.06);
      box(1.74, 0.96, 0.03, screenMat('#13293d', '#fbbf24'), 8.2, 1.82, Z0 + 0.11);
      wallClock(6.2, 2.5);
      trashBin(10.4, -3.5);
    }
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
        ctx.fillText('AURORA', 142, 66);
        ctx.fillStyle = '#475569';
        ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('PT Aurora Tekno Global', 142, 96);
        ctx.fillStyle = floorNum === 2 ? '#0f766e' : '#0284c7';
        ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(floorNum === 2 ? 'Lantai 2 · Divisi Akuntansi PDAM' : 'Lantai 1 · Divisi Inventori PDAM', 142, 120);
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
    if (floorNum === 1) {
      // Proyektor gantung di atas meja rapat menghadap TV/layar (-Z).
      box(0.06, 0.65, 0.06, metalM, 5.0, 3.16, -4.3);
      box(0.46, 0.16, 0.38, mat('#f3efe8', 'kertas'), 5.0, 2.8, -4.3);
      add(cyl(0.07, 0.07, 0.1, trimM), 5.0, 2.79, -4.52).rotation.x = Math.PI / 2;
      add(cyl(0.05, 0.05, 0.04, screenMat('#38bdf8', '#38bdf8')), 5.0, 2.79, -4.57).rotation.x = Math.PI / 2;
      const beam = add(cone(0.8, 3.8, beamM, true), 5.0, 2.35, -6.4);
      beam.rotation.x = -Math.PI / 2 - 0.22;
      // Meja Rapat Besar oak 3.6m + 6 Kursi Meeting.
      box(3.6, 0.08, 1.5, mat('#c9a27c', 'meja'), 5.0, 0.78, -5.5);
      box(0.1, 0.72, 0.85, legM, 3.7, 0.38, -5.5);
      box(0.1, 0.72, 0.85, legM, 6.3, 0.38, -5.5);
      box(0.75, 0.03, 0.24, trimM, 5.0, 0.83, -5.5);
      add(cyl(0.14, 0.16, 0.04, trimM), 5.0, 0.84, -5.2);
      for (const [bx, bz] of [[4.15, -5.58], [5.85, -5.42]] as const) box(0.36, 0.03, 0.28, mat('#ffffff', 'kertas'), bx, 0.83, bz);
      for (const ms of MEETING_SEATS) guestChair(ms.x, ms.z, ms.rotY);
      plant(10.3, -7.8, 1.0);
    } else {
      // Lantai 2 Boardroom Bundar + Briefing Lounge Timur:
      // 1) Meja Marmer Bundar 2.76m di (3.2, -5.5) + tiang pedestal + Polycom + laptop & notebook + 6 kursi melingkar (`MEETING_SEATS_F2`).
      add(cyl(1.38, 1.38, 0.08, mat('#f8fafc', 'meja')), 3.2, 0.78, -5.5);
      add(cyl(1.41, 1.41, 0.04, trimM), 3.2, 0.75, -5.5);
      add(cyl(0.42, 0.56, 0.74, mat('#334155', 'kaki')), 3.2, 0.37, -5.5);
      add(cyl(0.18, 0.2, 0.04, trimM), 3.2, 0.84, -5.5);
      for (const [lx, lz] of [[2.55, -5.5], [3.85, -5.5], [3.2, -6.15], [3.2, -4.85]] as const) {
        box(0.34, 0.025, 0.24, mat('#1e293b', 'kertas'), lx, 0.835, lz);
      }
      for (const ms of MEETING_SEATS_F2) guestChair(ms.x, ms.z, ms.rotY, mat('#d6b98c', 'kursi'));
      // Lampu Halo Ring modern menggantung di atas meja bundar.
      add(cyl(0.65, 0.65, 0.06, trimM), 3.2, 2.75, -5.5);
      const ringGlow = add(cyl(0.58, 0.58, 0.04, mat('#fff3b0', 'lampu', '#000000')), 3.2, 2.73, -5.5);
      standLamps.push(ringGlow);
      // 2) Area Briefing & Lounge Kanan Ruang Rapat: Podium presentasi, Sofa Briefing, Meja Kopi Mini, Flipchart Grafik, & Coffee Credenza.
      const podWoodM = mat('#5c4033', 'kayu');
      box(0.54, 1.06, 0.44, podWoodM, 6.2, 0.53, -7.2);
      box(0.64, 0.05, 0.52, trimM, 6.2, 1.08, -7.2).rotation.x = 0.15;
      // Sofa Briefing 2-seater menghadap utara ke layar KPI kanan + meja kopi kecil.
      box(1.9, 0.4, 0.72, mat('#1e3a5f', 'sofa'), 8.2, 0.2, -4.1);
      box(1.9, 0.48, 0.16, mat('#0f2744', 'sofa'), 8.2, 0.56, -3.78);
      box(0.34, 0.22, 0.12, mat('#2dd4bf', 'sofa'), 7.65, 0.48, -3.94);
      box(0.34, 0.22, 0.12, mat('#fbbf24', 'sofa'), 8.75, 0.48, -3.94);
      box(1.1, 0.05, 0.52, partGlassM, 8.2, 0.34, -5.1);
      for (const lx of [7.75, 8.65]) box(0.05, 0.3, 0.42, metalM, lx, 0.16, -5.1);
      // Flipchart beroda miring di pojok kanan atas & Credenza mesin kopi kapsul.
      const easel = new Group();
      box(0.95, 1.15, 0.05, acBodyM, 0, 1.48, 0, easel);
      box(1.02, 1.22, 0.03, trimM, 0, 1.48, -0.02, easel);
      box(0.12, 0.4, 0.02, mat('#0ea5e9', 'catatan'), -0.25, 1.38, 0.03, easel);
      box(0.12, 0.62, 0.02, mat('#10b981', 'catatan'), 0, 1.49, 0.03, easel);
      box(0.12, 0.78, 0.02, mat('#f59e0b', 'catatan'), 0.25, 1.57, 0.03, easel);
      for (const lx of [-0.36, 0.36]) box(0.04, 1.0, 0.04, metalM, lx, 0.5, 0, easel);
      easel.position.set(9.85, 0, -7.2);
      easel.rotation.y = -0.48;
      curParent.add(easel);
      box(0.52, 0.78, 1.45, podWoodM, 10.45, 0.39, -5.2);
      box(0.28, 0.32, 0.24, trimM, 10.45, 0.94, -5.5);
      box(0.22, 0.08, 0.32, mat('#0f766e', 'buku'), 10.45, 0.82, -4.9);
      plant(0.35, -7.8, 1.0);
    }
    plant(-0.35, -7.8, 0.95);

    // 3a) Zona Kaca Barat (-11 .. -7.2, z: -2.7 .. +3.5):
    // Lantai 1: Ruang Server (4 rak server + UPS + FM-200).
    // Lantai 2: Ruang Arsip Finansial & Focus Call (3 lemari Compactus berlabel, bilik Focus Call akustik, meja scanner & paper shredder).
    if (floorNum === 1) {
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
    } else {
      const meetSeatMat = mat('#1e3a5f', 'kursi');
      box(3.72, 0.03, 6.12, mat('#cbd5e1', 'alas'), -9.1, 0.015, 0.4);
      const cabM = mat('#475569', 'logam');
      const boxKartM = mat('#d6b98c', 'kayu');
      for (const [sz, tagC] of [[-0.2, '#0ea5e9'], [0.95, '#10b981'], [2.1, '#f59e0b']] as const) {
        box(0.62, 1.88, 0.92, cabM, -10.52, 0.94, sz);
        box(0.04, 1.72, 0.82, mat('#e2e8f0', 'kertas'), -10.19, 0.94, sz);
        box(0.03, 0.16, 0.34, mat(tagC, 'catatan'), -10.16, 1.48, sz);
        box(0.42, 0.28, 0.46, boxKartM, -10.52, 2.02, sz);
      }
      const boothM = mat('#0f766e', 'sofa');
      box(1.5, 1.95, 0.12, boothM, -9.2, 0.98, -2.42);
      box(0.12, 1.95, 1.4, boothM, -10.0, 0.98, -1.75);
      box(1.1, 0.06, 0.48, woodM, -9.2, 0.74, -2.1);
      box(0.46, 0.32, 0.04, trimM, -9.2, 1.04, -2.25);
      box(0.42, 0.26, 0.02, screenMat('#13293d', '#38bdf8'), -9.2, 1.04, -2.22);
      add(cyl(0.2, 0.2, 0.06, mat('#1e3a5f', 'kursi')), -9.2, 0.48, -1.45);
      add(cyl(0.04, 0.04, 0.46, metalM), -9.2, 0.23, -1.45);
      box(0.74, 0.74, 1.35, woodM, -8.45, 0.37, 0.25);
      box(0.36, 0.26, 0.4, acBodyM, -8.45, 0.87, -0.1);
      box(0.3, 0.04, 0.26, mat('#ffffff', 'kertas'), -8.45, 0.76, 0.5);
      guestChair(-7.75, 0.25, Math.PI / 2, meetSeatMat);
      box(0.36, 0.56, 0.32, trimM, -8.0, 0.28, 2.85);
      trashBin(-8.7, 2.85, mat('#2563eb', 'logam'));
    }

    // 3b) Ruang Kerja Tengah (-7.2 .. +11.0, z: -2.7 .. +3.5):
    box(1.1, 0.88, 0.46, woodM, -6.1, 0.44, -2.28);
    if (floorNum === 2) {
      waterDispenser(7.2, -2.28);
      box(0.95, 1.32, 0.62, acBodyM, -6.1, 0.66, 2.75);
      box(0.86, 0.32, 0.52, trimM, -6.1, 1.15, 2.75);
      box(0.36, 0.06, 0.26, mat('#ffffff', 'kertas'), -6.1, 1.35, 2.75);
      box(0.36, 0.46, 0.32, mat('#2563eb', 'logam'), -5.3, 0.23, 2.78);
      // 6-Door Staff Lockers (3 kolom x 2 baris).
      box(1.65, 1.88, 0.46, mat('#1e3a5f', 'kayu'), 9.05, 0.94, -2.22);
      for (let c = 0; c < 3; c++) {
        for (let r = 0; r < 2; r++) {
          box(0.48, 0.82, 0.04, mat((c + r) % 2 ? '#e2e8f0' : '#0f766e', 'kertas'), 8.53 + c * 0.52, 0.52 + r * 0.88, -1.97);
          box(0.03, 0.14, 0.03, metalM, 8.69 + c * 0.52, 0.52 + r * 0.88, -1.94);
        }
      }
      // Acoustic desk dividers + Check-in Kiosk dekat tangga Lantai 2 + Air Purifier.
      for (const dx of [-3.8, -0.4, 6.6]) box(1.5, 0.46, 0.05, mat('#0f766e', 'sofa'), dx, 1.04, -0.14);
      box(0.36, 1.15, 0.3, trimM, 10.25, 0.575, -1.25);
      box(0.44, 0.32, 0.04, trimM, 10.25, 1.24, -1.25).rotation.x = -0.45;
      box(0.38, 0.26, 0.02, screenMat('#0f172a', '#2dd4bf'), 10.25, 1.25, -1.23).rotation.x = -0.45;
      add(cyl(0.16, 0.18, 0.56, acBodyM), -4.2, 0.28, 2.88);
      add(cyl(0.12, 0.12, 0.02, screenMat('#4ade80', '#4ade80')), -4.2, 0.57, 2.88);
    } else {
      box(1.1, 0.88, 0.46, woodM, 7.2, 0.44, -2.28);
      box(0.84, 0.9, 0.54, woodM, -6.15, 0.45, 2.75);
      box(0.48, 0.32, 0.38, trimM, -6.15, 1.06, 2.75);
      box(0.28, 0.05, 0.2, mat('#ffffff', 'kertas'), -6.15, 1.24, 2.75);
      shelf(9.6, -2.25, 0);
      plant(-4.4, 2.88, 0.85);
    }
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
    for (const [bx, bz] of [[-2.9, 0.7], [0.5, 0.7], [7.5, 0.7]] as const) trashBin(bx, bz);
    plant(-6.5, -1.5, 0.9);
    plant(10.35, 2.85, 0.95);

    // 4) Zona Bawah (-11.0 .. +11.0, z: +3.5 .. +8.5):
    // Lantai 1: Mushola + Wudhu | PS5 Game Lounge | Cafe Bar Kayu.
    // Lantai 2: Perpustakaan Regulasi & Ruang Baca | Executive Strategy Lounge | Modern Office Pantry & Vending Bistro.
    if (floorNum === 1) {
      box(3.6, 0.08, 0.62, mat('#cbd5e1', 'kaki'), -8.4, 0.04, 3.86);
      box(3.3, 0.02, 0.14, trimM, -8.4, 0.085, 3.92);
      box(3.6, 0.95, 0.06, mat('#dbeafe', 'kertas'), -8.4, 0.56, 3.58);
      box(3.4, 0.04, 0.05, metalM, -8.4, 0.86, 3.63);
      const wudhuWaterM = mat('#38bdf8', 'air', '#38bdf8');
      wudhuStreamsByFloor[floorNum] = WUDHU_SLOTS.map((ws) => {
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

      box(2.1, 0.58, 0.42, woodM, -0.9, 0.29, 3.82);
      box(0.36, 0.08, 0.26, mat('#e4572e', 'buku'), -1.4, 0.62, 3.82);
      box(0.32, 0.07, 0.24, mat('#3a86ff', 'buku'), -1.4, 0.69, 3.82);
      add(cyl(0.14, 0.1, 0.16, potM), -0.45, 0.66, 3.82);
      add(ball(0.14, leaf2M), -0.45, 0.8, 3.82);
      for (const ax of [-1.45, -0.35]) {
        box(0.68, 0.46, 0.03, trimM, ax, 0.96, 3.59);
        box(0.56, 0.34, 0.02, mat(ax < -1 ? '#ffd166' : '#7bdff2', 'kertas'), ax, 0.96, 3.61);
      }
      box(0.48, 0.48, 2.3, woodM, -4.36, 0.24, 6.95);
      box(0.08, 0.92, 1.76, trimM, -4.46, 1.18, 6.95);
      box(0.03, 0.8, 1.6, screenMat('#13293d', '#38bdf8'), -4.41, 1.18, 6.95);
      const ps5HudA = box(0.02, 0.14, 0.68, screenMat('#4ade80', '#4ade80'), -4.39, 1.38, 6.72);
      const ps5HudB = box(0.02, 0.26, 0.45, screenMat('#facc15', '#facc15'), -4.39, 1.1, 7.32);
      const ps5HudC = box(0.02, 0.18, 0.36, screenMat('#f43f5e', '#f43f5e'), -4.39, 1.06, 6.58);
      box(0.1, 0.07, 1.1, trimM, -4.24, 0.51, 6.95);
      box(0.15, 0.36, 0.25, acBodyM, -4.28, 0.66, 7.82);
      box(0.08, 0.34, 0.21, trimM, -4.28, 0.66, 7.82);
      const ps5Led = box(0.02, 0.26, 0.03, screenMat('#38bdf8', '#38bdf8'), -4.2, 0.67, 7.82);
      box(0.14, 0.1, 0.2, trimM, -4.28, 0.53, 6.08);
      box(0.03, 0.04, 0.12, screenMat('#4ade80', '#4ade80'), -4.2, 0.54, 6.08);
      box(0.84, 0.42, 2.55, mat('#5b4a72', 'sofa'), 2.2, 0.21, 7.0);
      box(0.18, 0.5, 2.55, mat('#3a2a5c', 'sofa'), 2.55, 0.62, 7.0);
      box(0.14, 0.24, 0.34, mat('#ffd166', 'sofa'), 2.35, 0.52, 5.92);
      box(0.14, 0.24, 0.34, mat('#7bdff2', 'sofa'), 2.35, 0.52, 8.08);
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
      curParent.add(sofa2Group);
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
      curParent.add(chairGroup);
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
      standLamps.push(standLamp);
      ps5Huds.push({ floor: floorNum, a: ps5HudA, b: ps5HudB, c: ps5HudC, led: ps5Led });
      trashBin(2.2, 8.32);
      plant(-4.25, 8.2, 0.95);

      box(3.2, 0.88, 0.64, barWoodM, 7.45, 0.44, 3.94);
      box(3.24, 0.06, 0.68, barTopM, 7.45, 0.9, 3.94);
      box(0.42, 0.03, 0.32, metalM, 6.25, 0.94, 3.94);
      box(0.04, 0.18, 0.04, metalM, 6.25, 1.03, 3.74);
      box(0.56, 0.36, 0.34, metalM, 7.2, 1.11, 3.92);
      box(0.52, 0.06, 0.16, trimM, 7.2, 1.02, 4.06);
      add(cyl(0.04, 0.035, 0.07, mat('#ffffff', 'kertas')), 7.1, 1.02, 4.1);
      add(cyl(0.04, 0.035, 0.07, mat('#ffd166', 'kertas')), 7.3, 1.02, 4.1);
      add(cyl(0.07, 0.08, 0.28, trimM), 7.82, 1.07, 3.92);
      add(cyl(0.09, 0.05, 0.14, partGlassM), 7.82, 1.26, 3.92);
      box(0.64, 0.34, 0.36, partGlassM, 8.5, 1.1, 3.94);
      box(0.66, 0.04, 0.38, trimM, 8.5, 0.95, 3.94);
      for (const px of [8.35, 8.65]) add(ball(0.07, mat('#e6a15c', 'catatan')), px, 1.04, 3.94);
      box(0.62, 1.54, 0.62, mat('#e5eaf2', 'kertas'), 9.85, 0.77, 4.02);
      box(0.42, 0.04, 0.03, metalM, 9.85, 0.94, 4.35);
      waterDispenser(5.05, 4.0);
      trashBin(5.65, 4.0, mat('#5b6475', 'logam'));
      trashBin(9.05, 7.6, mat('#5b6475', 'logam'));
      box(3.1, 1.02, 0.62, barWoodM, 7.1, 0.51, 5.95);
      for (let sx = -1.35; sx <= 1.35; sx += 0.3) box(0.07, 0.96, 0.04, woodM, 7.1 + sx, 0.51, 6.27);
      box(3.32, 0.08, 0.86, barTopM, 7.1, 1.05, 5.95);
      box(3.05, 0.04, 0.05, metalM, 7.1, 0.18, 6.32);
      add(cyl(0.11, 0.11, 0.16, partGlassM), 6.2, 1.17, 5.95);
      add(cyl(0.08, 0.11, 0.18, trimM), 7.8, 1.18, 5.92);
      add(cyl(0.05, 0.04, 0.11, mat('#ffffff', 'kertas')), 6.75, 1.14, 5.98);
      add(cyl(0.05, 0.04, 0.11, mat('#ffd166', 'kertas')), 7.25, 1.14, 5.98);
      box(0.18, 0.18, 0.04, trimM, 8.25, 1.18, 5.95);
      for (const bx of [6.05, 6.75, 7.45, 8.15]) {
        const st = new Group();
        add(cyl(0.19, 0.19, 0.06, barWoodM), 0, 0.68, 0, st);
        box(0.32, 0.22, 0.05, barWoodM, 0, 0.82, 0.17, st);
        add(cyl(0.035, 0.035, 0.66, trimM), 0, 0.34, 0, st);
        add(cyl(0.2, 0.2, 0.03, metalM), 0, 0.015, 0, st);
        add(cyl(0.14, 0.14, 0.02, metalM), 0, 0.24, 0, st);
        st.position.set(bx, 0, 6.74);
        curParent.add(st);
      }
      plant(3.35, 4.1, 0.95);
      plant(10.35, 7.85, 1.0);
    } else {
      // 4a-Lt2) Rooftop Cafe Outdoor (-11.0 .. -4.8): Mini Bar Kopi, kanopi awning cafe, lampu bohlam gantung, planter bunga & meja bistro kayu outdoor.
      const cafeWoodM = mat('#7f4f24', 'kayu');
      const libWoodM = mat('#5c4033', 'kayu');
      // Mini Coffee Bar & Kanopi Awning Cafe menempel dinding utara (z = 3.5 .. 4.35).
      box(2.7, 0.88, 0.56, cafeWoodM, -7.8, 0.44, 3.92);
      for (let sx = -1.2; sx <= 1.2; sx += 0.3) box(0.06, 0.82, 0.04, mat('#b08968', 'kayu'), -7.8 + sx, 0.44, 4.21);
      box(2.78, 0.06, 0.62, mat('#f8fafc', 'kertas'), -7.8, 0.9, 3.92);
      box(0.46, 0.34, 0.32, metalM, -8.35, 1.1, 3.9);
      add(cyl(0.09, 0.09, 0.16, partGlassM), -7.65, 1.02, 3.92);
      add(cyl(0.04, 0.04, 0.18, mat('#ef4444', 'catatan')), -7.2, 1.02, 3.9);
      add(cyl(0.04, 0.04, 0.18, mat('#22c55e', 'catatan')), -7.05, 1.02, 3.9);
      // Papan Menu & Kanopi Awning Garis-Garis di atas Mini Bar Cafe.
      box(1.5, 0.65, 0.04, trimM, -7.8, 1.65, 3.6);
      box(1.36, 0.52, 0.02, mat('#1e293b', 'papan'), -7.8, 1.65, 3.62);
      for (let k = 0; k < 6; k++) {
        box(0.46, 0.05, 0.9, mat(k % 2 ? '#fef3c7' : '#c2410c', 'karpet'), -8.95 + k * 0.46, 2.38, 3.98).rotation.x = 0.25;
      }
      // Tiang & untaian lampu bohlam cafe hangat di tepi utara & barat rooftop.
      for (const [px, pz] of [[-10.65, 3.72], [-10.65, 8.2], [-5.25, 3.72]] as const) {
        add(cyl(0.035, 0.04, 2.55, trimM), px, 1.275, pz);
      }
      box(5.45, 0.025, 0.025, trimM, -7.95, 2.55, 3.72);
      box(0.025, 0.025, 4.5, trimM, -10.65, 2.55, 5.96);
      for (const bx of [-9.9, -8.8, -7.7, -6.6, -5.6]) {
        const b = add(ball(0.07, mat('#fff3b0', 'lampu', '#ffcf4d')), bx, 2.47, 3.72);
        standLamps.push(b);
      }
      for (const bz of [4.6, 5.8, 7.0, 8.0]) {
        const b = add(ball(0.07, mat('#fff3b0', 'lampu', '#ffcf4d')), -10.65, 2.47, bz);
        standLamps.push(b);
      }
      // Planter Box Tanaman & Bunga di sepanjang railing barat Rooftop Cafe.
      for (const pz of [5.1, 7.5]) {
        box(0.55, 0.36, 1.45, mat('#7a4a2a', 'kayu'), -10.35, 0.18, pz);
        for (const dz of [-0.45, 0, 0.45]) {
          add(ball(0.22, leafM), -10.35, 0.5, pz + dz);
          add(ball(0.07, mat(dz === 0 ? '#f43f5e' : '#facc15', 'catatan')), -10.22, 0.58, pz + dz);
        }
      }
      // 3 Meja Cafe Bundar Rooftop: masing-masing 1 meja untuk 2 kursi berhadapan + payung penutup cafe.
      const cafeChairM = mat('#9c6644', 'kursi');
      const cafeTableTopM = mat('#b08968', 'kayu');
      const cafePatioSets: [number, number, string][] = [
        [-8.65, 5.55, '#d97706'],
        [-6.25, 7.35, '#0f766e'],
        [-8.65, 7.55, '#c2410c'],
      ];
      for (const [tx, tz, payungColor] of cafePatioSets) {
        add(cyl(0.44, 0.44, 0.05, cafeTableTopM), tx, 0.74, tz);
        add(cyl(0.04, 0.04, 0.72, trimM), tx, 0.36, tz);
        add(cyl(0.24, 0.24, 0.03, trimM), tx, 0.015, tz);
        // Tiang & payung penutup di atas setiap meja cafe.
        add(cyl(0.025, 0.025, 1.72, trimM), tx, 1.62, tz);
        add(cone(0.86, 0.38, mat(payungColor, 'karpet'), true), tx, 2.52, tz);
        add(ball(0.05, trimM), tx, 2.72, tz);
        // Lentera meja hangat + 2 gelas kopi berhadapan.
        const ln = box(0.09, 0.14, 0.09, mat('#fff3b0', 'lampu', '#ffcf4d'), tx, 0.84, tz + 0.14);
        standLamps.push(ln);
        add(cyl(0.04, 0.035, 0.1, mat('#ffffff', 'kertas')), tx - 0.18, 0.82, tz - 0.06);
        add(cyl(0.04, 0.035, 0.1, mat('#fef3c7', 'kertas')), tx + 0.18, 0.82, tz - 0.06);
        guestChair(tx - 0.6, tz, -Math.PI / 2, cafeChairM);
        guestChair(tx + 0.6, tz, Math.PI / 2, cafeChairM);
      }
      trashBin(-5.35, 6.2, mat('#334155', 'logam'));
      plant(-5.35, 8.0, 0.95);

      // 4b-Lt2) Executive Collaboration Lounge (-4.8 .. +2.8, dinding atas tembok normal + dinding depan posisi kamera pakai kaca).
      box(2.1, 0.56, 0.42, libWoodM, -0.9, 0.28, 3.82);
      add(cyl(0.09, 0.12, 0.18, mat('#f59e0b', 'catatan')), -1.45, 0.66, 3.82);
      add(ball(0.11, mat('#38bdf8', 'kaca', '#0284c7')), -0.45, 0.68, 3.82);
      for (const ax of [-1.45, -0.35]) {
        box(0.72, 0.48, 0.03, trimM, ax, 0.98, 3.59);
        box(0.58, 0.36, 0.02, mat(ax < -1 ? '#2dd4bf' : '#60a5fa', 'kertas'), ax, 0.98, 3.61);
      }
      box(0.46, 0.5, 2.1, libWoodM, -4.36, 0.25, 6.95);
      box(0.08, 0.95, 1.82, trimM, -4.46, 1.2, 6.95);
      box(0.03, 0.82, 1.66, screenMat('#0f172a', '#2dd4bf'), -4.41, 1.2, 6.95);
      const hud2A = box(0.02, 0.14, 0.68, screenMat('#2dd4bf', '#2dd4bf'), -4.39, 1.4, 6.72);
      const hud2B = box(0.02, 0.26, 0.45, screenMat('#38bdf8', '#38bdf8'), -4.39, 1.12, 7.32);
      const hud2C = box(0.02, 0.18, 0.36, screenMat('#fbbf24', '#fbbf24'), -4.39, 1.08, 6.58);
      const hud2Led = box(0.04, 0.04, 0.4, screenMat('#2dd4bf', '#2dd4bf'), -4.4, 0.72, 6.95);
      box(0.32, 0.92, 0.54, libWoodM, -4.42, 0.46, 5.2);
      for (const mz of [5.05, 5.2, 5.35]) box(0.22, 0.26, 0.04, mat('#38bdf8', 'buku'), -4.32, 0.65, mz);
      const lSeatM = mat('#e2e8f0', 'sofa');
      const lBackM = mat('#1e3a5f', 'sofa');
      box(0.84, 0.42, 2.55, lSeatM, 2.2, 0.21, 7.0);
      box(0.18, 0.5, 2.55, lBackM, 2.55, 0.62, 7.0);
      box(0.14, 0.24, 0.34, mat('#0f766e', 'sofa'), 2.35, 0.52, 5.92);
      box(0.14, 0.24, 0.34, mat('#f59e0b', 'sofa'), 2.35, 0.52, 8.08);
      const s2g = new Group();
      box(1.75, 0.4, 0.8, lSeatM, 0, 0.2, 0, s2g);
      box(1.75, 0.5, 0.18, lBackM, 0, 0.61, -0.32, s2g);
      box(0.16, 0.32, 0.8, lBackM, -0.79, 0.44, 0, s2g);
      box(0.16, 0.32, 0.8, lBackM, 0.79, 0.44, 0, s2g);
      box(0.36, 0.24, 0.14, mat('#38bdf8', 'sofa'), -0.43, 0.5, -0.17, s2g);
      box(0.36, 0.24, 0.14, mat('#2dd4bf', 'sofa'), 0.43, 0.5, -0.17, s2g);
      s2g.position.set(-0.25, 0, 5.72);
      s2g.rotation.y = -0.58;
      curParent.add(s2g);
      const chG = new Group();
      box(0.8, 0.36, 0.78, mat('#d97706', 'sofa'), 0, 0.18, 0, chG);
      box(0.8, 0.52, 0.16, mat('#92400e', 'sofa'), 0, 0.58, -0.31, chG);
      box(0.14, 0.34, 0.78, mat('#92400e', 'sofa'), -0.39, 0.45, 0, chG);
      box(0.14, 0.34, 0.78, mat('#92400e', 'sofa'), 0.39, 0.45, 0, chG);
      box(0.46, 0.22, 0.14, mat('#fef3c7', 'sofa'), 0, 0.44, -0.15, chG);
      chG.position.set(-2.55, 0, 5.65);
      chG.rotation.y = -0.78;
      curParent.add(chG);
      box(1.3, 0.06, 1.1, partGlassM, -0.55, 0.34, 7.2);
      for (const lx of [-1.06, -0.04]) for (const lz of [6.76, 7.64]) box(0.06, 0.3, 0.06, metalM, lx, 0.15, lz);
      box(0.44, 0.03, 0.44, mat('#78350f', 'kayu'), -0.55, 0.38, 7.2);
      box(0.36, 0.035, 0.36, mat('#fef3c7', 'kertas'), -0.55, 0.385, 7.2);
      box(0.28, 0.04, 0.22, mat('#ffffff', 'kertas'), -0.98, 0.38, 7.05);
      add(cyl(0.05, 0.04, 0.1, mat('#2dd4bf', 'kertas')), -0.18, 0.41, 7.45);
      add(cyl(0.18, 0.18, 0.04, metalM), 2.2, 0.02, 5.42);
      add(cyl(0.03, 0.03, 1.45, metalM), 2.2, 0.74, 5.42);
      const standLamp2 = add(cone(0.22, 0.26, mat('#fff3b0', 'lampu', '#000000'), true), 2.2, 1.5, 5.42);
      standLamps.push(standLamp2);
      ps5Huds.push({ floor: 2, a: hud2A, b: hud2B, c: hud2C, led: hud2Led });
      trashBin(2.2, 8.05);
      plant(-4.25, 7.95, 0.95);

      // 4c-Lt2) Modern Office Pantry & Vending Bistro (+2.8 .. +11.0): Kabinet gantung, Microwave, Mesin Kopi, Vending Machine, Kulkas 2 Pintu, Meja Bistro & 5 kursi makan.
      const panCabM = mat('#475569', 'kayu');
      const panTopM = mat('#f8fafc', 'kertas');
      box(3.3, 0.88, 0.64, panCabM, 7.55, 0.44, 3.94);
      box(3.34, 0.06, 0.68, panTopM, 7.55, 0.9, 3.94);
      box(3.1, 0.62, 0.38, acBodyM, 7.55, 2.25, 3.74);
      for (const cx of [6.5, 7.55, 8.6]) box(0.95, 0.56, 0.03, mat('#cbd5e1', 'kertas'), cx, 2.25, 3.94);
      box(0.44, 0.03, 0.32, metalM, 6.3, 0.94, 3.94);
      box(0.42, 0.42, 0.34, trimM, 7.25, 1.14, 3.92);
      box(0.14, 0.08, 0.04, screenMat('#38bdf8', '#38bdf8'), 7.25, 1.24, 4.1);
      box(0.56, 0.32, 0.36, metalM, 8.15, 1.09, 3.94);
      box(0.38, 0.22, 0.04, trimM, 8.08, 1.09, 4.12);
      box(0.1, 0.14, 0.03, screenMat('#4ade80', '#4ade80'), 8.34, 1.1, 4.12);
      add(cyl(0.05, 0.05, 0.12, mat('#f59e0b', 'kertas')), 8.85, 0.99, 3.95);
      box(0.92, 1.88, 0.68, trimM, 10.15, 0.94, 4.15);
      box(0.74, 1.12, 0.06, screenMat('#1e293b', '#38bdf8'), 10.15, 1.16, 4.5);
      for (const vy of [0.85, 1.15, 1.45]) {
        box(0.6, 0.08, 0.04, mat(vy > 1.3 ? '#ef4444' : vy > 1 ? '#22c55e' : '#f59e0b', 'catatan'), 10.15, vy, 4.54);
      }
      box(0.84, 1.72, 0.66, mat('#cbd5e1', 'logam'), 4.65, 0.86, 4.02);
      box(0.03, 1.66, 0.04, trimM, 4.65, 0.86, 4.35);
      waterDispenser(5.45, 4.0);
      trashBin(5.95, 4.0, mat('#10b981', 'logam'));
      trashBin(9.35, 7.6, mat('#3b82f6', 'logam'));
      box(3.1, 0.07, 0.95, panTopM, 7.2, 0.76, 6.25);
      for (const lx of [5.8, 8.6]) for (const lz of [5.85, 6.65]) box(0.07, 0.72, 0.07, metalM, lx, 0.36, lz);
      add(cyl(0.18, 0.14, 0.08, woodM), 6.5, 0.84, 6.25);
      for (const fx of [6.44, 6.56]) add(ball(0.06, mat('#ef4444', 'catatan')), fx, 0.9, 6.25);
      box(0.24, 0.08, 0.14, acBodyM, 7.3, 0.84, 6.25);
      add(cyl(0.06, 0.07, 0.18, partGlassM), 8.0, 0.88, 6.25);
      for (const ps of PANTRY_SLOTS) guestChair(ps.x, ps.z, 0, mat('#0f766e', 'kursi'));
      plant(3.35, 4.1, 0.95);
      plant(10.35, 7.85, 1.0);
    }

    // Budget PointLight dijaga <= 13 total di scene agar kompatibel semua GPU WebGL.
    const roomLampDefs: { x: number; z: number; distance: number; intensity: number; shade?: string; glow?: string; noLight?: boolean }[] =
      floorNum === 1
        ? [
            { x: -6.0, z: -5.6, distance: 13, intensity: 9.0 }, // Ruang PM
            { x: 5.0, z: -5.5, distance: 13, intensity: 9.0 }, // Ruang Meeting
            { x: -9.1, z: 0.4, distance: 10, intensity: 7.5, shade: '#60a5fa', glow: '#e0f2fe' }, // Ruang Server
            { x: -2.0, z: 0.4, distance: 13, intensity: 8.5 }, // Ruang Kerja (kiri)
            { x: 6.6, z: 0.4, distance: 13, intensity: 8.5 }, // Ruang Kerja (kanan)
            { x: -7.8, z: 6.0, distance: 0, intensity: 0, noLight: true }, // Mushola
            { x: -0.8, z: 6.95, distance: 14, intensity: 8.0 }, // Area Santai + Mushola
            { x: 7.1, z: 5.95, distance: 12, intensity: 8.5 }, // Ruang Dapur / Cafe Bar utama
            { x: 5.9, z: 5.95, distance: 0, intensity: 0, noLight: true }, // Pendant aksen Cafe Bar kiri
            { x: 8.3, z: 5.95, distance: 0, intensity: 0, noLight: true }, // Pendant aksen Cafe Bar kanan
          ]
        : [
            { x: -6.0, z: -5.6, distance: 0, intensity: 0, noLight: true },
            { x: 0.0, z: -5.5, distance: 17, intensity: 10.5 }, // Lantai 2 PM + Meeting (shared key light)
            { x: 8.2, z: -4.9, distance: 0, intensity: 0, noLight: true }, // Pendant Lounge Briefing Rapat Lt.2
            { x: -9.1, z: 0.4, distance: 0, intensity: 0, noLight: true }, // Ruang Arsip & Focus Call
            { x: -2.0, z: 0.4, distance: 0, intensity: 0, noLight: true },
            { x: 2.0, z: 0.4, distance: 17, intensity: 10.5 }, // Lantai 2 Kerja utama
            { x: 6.6, z: 0.4, distance: 0, intensity: 0, noLight: true },
            { x: -0.8, z: 6.4, distance: 16, intensity: 9.5 }, // Lantai 2 Santai + Pantry
            { x: 7.2, z: 6.25, distance: 0, intensity: 0, noLight: true }, // Pendant Meja Bistro Pantry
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
        curParent.add(light);
        disposables.push({ dispose: () => (light!.dispose(), light!.removeFromParent()) });
      }
      (shade.material as MeshLambertMaterial).userData.shadeGlow = shadeColor;
      pendant.push({ shade, bulb, light, glow, intensity: rl.intensity, floor: floorNum });
    }
    };
    buildFloor(1);
    buildFloor(2);
    curParent = kantor;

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
        for (const [cx, cy, cz] of [[-6, 8.2, -10.5], [5, 8.6, -11], [14.5, 7.6, -6]] as const) {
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
      const floor: 1 | 2 = d.desk.floor ?? 1;
      const baseKey = d.desk.key.replace(/_ak$/, '');
      curParent = floor === 2 ? floor2Group : floor1Group;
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
      const screenMatCur = mat('#ffffff', 'layar', '#000000') as MeshLambertMaterial;
      screenMatCur.map = monTex.off;
      screenMatCur.emissiveMap = monTex.off;
      const screen = add(new Mesh(mainScreenGeo, screenMatCur), monX, 1.12, monZ + 0.03 * dir);
      box(0.08, 0.16, 0.08, trimM, monX, 0.9, monZ);
      let sideScreen: Mesh | null = null;
      if (baseKey === 'developer' || baseKey === 'anomali') {
        const sideMon = new Group();
        sideMon.position.set(x + 0.45, 1.02, z + (baseKey === 'developer' ? -0.12 : 0.12));
        sideMon.rotation.set(0, baseKey === 'developer' ? -0.5 : Math.PI + 0.5, 0);
        box(0.36, 0.26, 0.04, trimM, 0, 0, 0, sideMon);
        const sideMat = mat('#ffffff', 'layar', '#000000') as MeshLambertMaterial;
        sideMat.map = monTex.off;
        sideMat.emissiveMap = monTex.off;
        sideScreen = add(new Mesh(sideScreenGeo, sideMat), 0, 0, 0.022, sideMon);
        curParent.add(sideMon);
      }
      box(0.52, 0.02, 0.18, mat('#efe9f6', 'kertas'), x - 0.05, 0.83, z + 0.08 * dir);
      add(cyl(0.06, 0.05, 0.12, mat(d.desk.color, 'pot')), x + (facesSouth ? -0.52 : 0.5), 0.88, z + 0.15 * dir);
      const book = box(0.34, 0.06, 0.26, mat('#f3355b', 'buku'), x + (facesSouth ? -0.32 : 0.32), 0.86, z + 0.12 * dir);
      const lamp = add(ball(0.1, mat('#fff3b0', 'lampu', '#ffcf4d')), x - 0.52, 1.1, z - 0.15 * dir);
      box(0.04, 0.28, 0.04, trimM, x - 0.52, 0.96, z - 0.15 * dir);
      let light: PointLight | null = null;
      if (nightLights && floor === 1 && baseKey !== 'anomali') {
        light = new PointLight('#ffb35c', 0, 4.5, 1.6);
        light.position.set(x - 0.4, 1.5, z + 0.2 * dir);
        curParent.add(light);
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
      const faceMat = new MeshBasicMaterial({ map: faceTex.idle, transparent: true, depthWrite: false });
      disposables.push(faceMat);
      const faceMesh = new Mesh(faceGeo, faceMat);
      faceMesh.position.set(0, -0.015, faceZ);
      faceMesh.rotation.y = Math.PI;
      head.add(faceMesh);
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
      curParent.add(root);
      return {
        key: d.desk.key,
        baseKey,
        floor,
        root,
        body,
        head,
        faceMat,
        armL,
        armR,
        legL,
        legR,
        pad,
        screen,
        sideScreen,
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
        prevBusy: false,
        prevDest: seat.clone(),
        prevPos: seat.clone(),
        walkBack: null,
        walkOut: null,
        deskPhase: 'idle',
        settleUntil: 0,
        bootStartT: -1,
        workStartT: -1,
        doneUntilT: -1,
      };
    });
    curParent = kantor;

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
    const floorCenterY = (fv: 1 | 2 | 'all') => (fv === 2 ? FLOOR2_Y + 1.2 : fv === 'all' ? FLOOR2_Y * 0.52 + 1.0 : 1.2) + naik;
    const home = target.clone();
    const shotAim = (i: number, out: Vector3): number => {
      const fv = live.current.floorView ?? 1;
      if (i < 0 || i % 3 === 0 || !actors.length) {
        out.set(CX, floorCenterY(fv), 0);
        return (fv === 'all' ? 0.78 : 1.02) * (dunia.zoomJauh ?? 1);
      }
      const shown = actors.filter((x) => x.root.visible && (fv === 'all' || x.floor === fv));
      const pick = (shown.length ? shown : actors)[(i * 2 + Math.floor(i / 3)) % (shown.length || actors.length)]!;
      const fy = pick.floor === 2 ? FLOOR2_Y : 0;
      out.set(pick.root.position.x, fy + 1.1 + naik, pick.root.position.z);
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
      const fv = live.current.floorView ?? 1;
      const baseZoom = idleZoom * (fv === 'all' ? 0.78 : 1) * (dunia.zoomJauh ?? 1);
      const cf = !autoCam ? live.current.cameraFocus : null;
      let zoom = baseZoom;
      look.set(CX, floorCenterY(fv), 0);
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
        if (cf) look.set(cf.x, (fv === 2 ? FLOOR2_Y : fv === 'all' ? FLOOR2_Y * 0.5 : 0) + 1.0 + naik, cf.z);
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
    // Jalur antar-ruang: Ruang Kerja langsung berbatasan dengan Ruang PM & Meeting di z = -2.7, poros tengah x = 3.55, sisi bawah z = 4.9,
    // serta pintu Ruang Server (Lt.1) & Ruang Arsip (Lt.2) di x = -7.2, z = 2.2.
    const pathAt = (from: Vector3, to: Vector3, k: number, out: Vector3, _scratch: Vector3) => {
      const zoneOf = (z: number) => (z < -2.7 ? 'top' : z < 3.5 ? 'mid' : 'bot');
      const inWestRoom = (v: { x: number; z: number }) => zoneOf(v.z) === 'mid' && v.x < -7.2;
      const pts: [number, number][] = [[from.x, from.z]];
      if (inWestRoom(from) && inWestRoom(to)) {
        pts.push([from.x, to.z], [to.x, to.z]);
      } else {
        const start = inWestRoom(from) ? { x: -6.5, z: 2.2 } : from;
        const end = inWestRoom(to) ? { x: -6.5, z: 2.2 } : to;
        if (inWestRoom(from)) pts.push([from.x, 2.2], [-7.7, 2.2], [-6.5, 2.2]);

        const zA = zoneOf(start.z);
        const zB = zoneOf(end.z);
        const pushBot = () => {
          pts.push([3.55, 4.9]);
          if (end.x > 4.5 && end.z > 6.3) pts.push([4.6, 4.9], [4.6, 7.45], [end.x, 7.45]);
          else if (end.x >= 1.7 && end.x <= 2.3 && end.z >= 5.9) pts.push([1.35, 4.9], [1.35, end.z]);
          else if (end.x > -1.5 && end.x < 1.0 && end.z > 5.0 && end.z < 6.4) pts.push([0.95, 4.9], [0.95, 6.65]);
          else pts.push([end.x, 4.9]);
        };
        if (zA === 'top') {
          const doorX = start.x < -1.0 ? -3.5 : 4.85;
          if (zB === 'top') {
            const sameRoom = (start.x < -1.0 && end.x < -1.0) || (start.x >= -1.0 && end.x >= -1.0);
            if (sameRoom && start.x < -1.0) {
              pts.push([-3.5, start.z], [-3.5, end.z]);
            } else {
              const toDoorX = end.x < -1.0 ? -3.5 : 4.85;
              pts.push([doorX, start.z], [doorX, -1.7], [toDoorX, -1.7], [toDoorX, end.z]);
            }
          } else if (zB === 'mid') {
            pts.push([doorX, start.z], [doorX, -1.7], [end.x, -1.7]);
          } else {
            pts.push([doorX, start.z], [doorX, -1.7], [3.55, -1.7]);
            pushBot();
          }
        } else if (zA === 'mid') {
          if (zB === 'top') {
            const toDoorX = end.x < -1.0 ? -3.5 : 4.85;
            pts.push([start.x, 2.0], [3.55, 2.0], [3.55, -1.7], [toDoorX, -1.7], [toDoorX, end.z]);
          } else if (zB === 'mid') {
            if (end.z < 0) pts.push([start.x, 2.0], [3.55, 2.0], [3.55, -1.65], [end.x, -1.65]);
            else pts.push([start.x, 2.0], [end.x, 2.0]);
          } else {
            pts.push([start.x, 2.0], [3.55, 2.0]);
            pushBot();
          }
        } else {
          if (start.x > 4.5 && start.z > 6.3) pts.push([4.6, 7.45], [4.6, 4.9]);
          else if (start.x >= 1.7 && start.x <= 2.3 && start.z >= 5.9) pts.push([1.35, start.z], [1.35, 4.9]);
          else if (start.x > -1.5 && start.x < 1.0 && start.z > 5.0 && start.z < 6.4) pts.push([0.95, 6.65], [0.95, 4.9]);
          else pts.push([start.x, 4.9]);
          pts.push([3.55, 4.9]);
          if (zB === 'top') {
            const toDoorX = end.x < -1.0 ? -3.5 : 4.85;
            pts.push([3.55, 2.0], [3.55, -1.7], [toDoorX, -1.7], [toDoorX, end.z]);
          } else if (zB === 'mid') {
            pts.push([3.55, 2.0]);
            if (end.z < 0) pts.push([3.55, -1.65], [end.x, -1.65]);
            else pts.push([end.x, 2.0]);
          } else {
            pushBot();
          }
        }
        pts.push([end.x, end.z]);
        if (inWestRoom(to)) pts.push([-7.7, 2.2], [to.x, 2.2]);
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
      if (to.baseKey === 'pm') return out.set(-3.95, 0, -5.45);
      if (to.baseKey === 'anomali') return out.set(-3.2, 0, -5.45);
      return out.set(to.seat.x - 1.05, 0, to.seat.z - 0.15);
    };
    let lastHoTs = 0;
    let hoStartT = -99;
    let lastHo: { from: string; to: string; color: string; fromOrigin: Vector3 | null } | null = null;
    const visitDest = new Vector3();

    let lastNight: boolean | null = null;
    let lastFloorView: 1 | 2 | 'all' | null = null;
    let lastPhaseSig = '';
    const applyState = (t: number) => {
      const { desks: list, boardCount: count, boardCount2: count2, handoff: ho, floorView: fv = 1, preparingActors: prepList = [], deskPreparation: useDeskPrep = true } = live.current;
      const preparingSet = new Set(prepList);
      const showF2 = fv !== 1;
      if (fv !== lastFloorView) {
        lastFloorView = fv;
        floor2Group.visible = showF2;
        stairsGroup.visible = showF2;
        dunia.lantai2?.(showF2);
      }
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
      if (hoFrom && hoTo && talkPhase && (fv === 'all' || hoTo.floor === fv)) {
        const u = (hoDt - 1.4) / 1.4;
        const fy = hoTo.floor === 2 ? FLOOR2_Y : 0;
        handoffOrb.visible = true;
        orbMat.color.set(lastHo!.color);
        visitPos(hoTo, visitDest);
        handoffOrb.position.set(
          visitDest.x + (hoTo.seat.x - visitDest.x) * u,
          fy + 1.42 + Math.sin(u * Math.PI) * 0.65,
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
        }
        for (const standLamp of standLamps) {
          const slm = standLamp.material as MeshLambertMaterial;
          slm.emissive.set(isNight ? '#ffcf4d' : '#000000');
          slm.emissiveIntensity = isNight ? 0.95 : 0;
        }
        if (scene.fog && K.kabut) (scene.fog as Fog).color.set(isNight ? K.kabut[1] : K.kabut[0]);
        dunia.malam?.(isNight);
      }
      for (const p of pendant) {
        if (p.light) p.light.intensity = isNight && (p.floor === 1 || showF2) ? (K.selaluMalam ? p.intensity * 0.45 : p.intensity) : 0;
      }
      notesByFloor[1].forEach((n, i) => (n.visible = i < count));
      notesByFloor[2].forEach((n, i) => (n.visible = i < (count2 ?? count)));
      wudhuStreamsByFloor[1].forEach((ws) => (ws.visible = false));
      wudhuStreamsByFloor[2].forEach((ws) => (ws.visible = false));
      const ps5ActiveByFloor: Record<1 | 2, boolean> = { 1: false, 2: false };
      const phaseSnapshot: Record<string, ActorDeskPhase> = {};
      for (const a of actors) {
        const slotIdx = a.index % 5;
        const d = list.find((x) => x.desk.key === a.key);
        const rawAct = d?.doing.activity ?? 'pulang';
        const isPrep = preparingSet.has(a.key);
        const act = isPrep && rawAct === 'siaga' ? 'kerja' : rawAct;
        const away = act === 'pulang';
        const wantsDesk = act === 'kerja' || act === 'laporan' || act === 'belajar';
        a.root.visible = !away;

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
        const mSeat = (a.floor === 2 ? MEETING_SEATS_F2 : MEETING_SEATS)[slotIdx % 6]!;
        const wSlot = WUDHU_SLOTS[slotIdx]!;
        const mSlot = MUSHOLA_SLOTS[slotIdx]!;
        const sSlot = SOFA_SLOTS[slotIdx]!;
        const kSlot = KOPI_SLOTS[slotIdx]!;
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
          if (spot === 'papan') dest.set(BOARD.x + (slotIdx - 2) * 0.65, 0, -1.55);
          else if (spot === 'kopi') dest.set(kSlot.x, 0, kSlot.z);
          else if (spot === 'pantry') {
            const pSlot = PANTRY_SLOTS[slotIdx]!;
            dest.set(pSlot.x, 0, pSlot.z);
          } else if (spot === 'sofa' || spot === 'lounge') {
            dest.set(sSlot.x, 0, sSlot.z);
            sofaRotY = sSlot.rotY;
          } else if (spot === 'rooftop') {
            const rSlot = ROOFTOP_SLOTS[slotIdx]!;
            dest.set(rSlot.x, 0, rSlot.z);
            sofaRotY = rSlot.rotY;
          } else if (spot === 'server') {
            const srvSlot = SERVER_SLOTS[slotIdx]!;
            dest.set(srvSlot.x, 0, srvSlot.z);
            sofaRotY = srvSlot.rotY;
          } else if (spot === 'arsip') {
            const arSlot = ARSIP_SLOTS[slotIdx]!;
            dest.set(arSlot.x, 0, arSlot.z);
            sofaRotY = arSlot.rotY;
          } else if (spot === 'rapat') {
            dest.set(mSeat.x, 0, mSeat.z);
            sofaRotY = mSeat.rotY;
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
                dur: Math.max(0.5, Math.min(1.6, a.walkOut.toDest.distanceTo(a.seat) * 0.2 * curK)),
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
              dur: Math.max(0.55, Math.min(1.6, a.prevDest.distanceTo(a.seat) * 0.2)),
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

        // Pastikan tiap actor yang punya tugas/pekerjaan menghampiri mejanya dulu & diam sejenak sebelum bekerja/eksekusi.
        const atOwnDesk = hoFrom !== a && !meeting && !a.walkBack && !a.walkOut && k <= 0.001 && pos.distanceTo(a.seat) <= 0.08;
        if (!wantsDesk || away || meeting) {
          a.deskPhase = 'idle';
          a.settleUntil = 0;
        } else if (reduce || !useDeskPrep) {
          a.deskPhase = atOwnDesk ? 'ready' : 'walking_to_desk';
          a.settleUntil = 0;
        } else if (hoFrom === a || !atOwnDesk) {
          a.deskPhase = 'walking_to_desk';
          a.settleUntil = 0;
        } else if (a.deskPhase === 'idle' || a.deskPhase === 'walking_to_desk') {
          a.deskPhase = 'settling';
          a.settleUntil = t + DESK_SETTLE_SEC;
        } else if (a.deskPhase === 'settling' && t >= a.settleUntil) {
          a.deskPhase = 'ready';
        }
        phaseSnapshot[a.key] = a.deskPhase;

        const deskReady = !useDeskPrep || reduce || a.deskPhase === 'ready';
        const busy = deskReady && hoFrom !== a && (act === 'kerja' || act === 'laporan');

        if (wantsDesk && !away && !meeting && (a.deskPhase === 'settling' || a.deskPhase === 'ready')) {
          if (a.bootStartT < 0) a.bootStartT = t;
        } else {
          a.bootStartT = -1;
        }
        if (busy) {
          if (a.workStartT < 0) a.workStartT = t;
        } else {
          if (a.prevBusy) a.doneUntilT = t + 4.5;
          a.workStartT = -1;
        }
        a.prevBusy = busy;

        const bootProg = a.bootStartT >= 0 ? Math.min(1, Math.max(0, (t - a.bootStartT) / 0.85)) : 0;
        const bootingScreen = wantsDesk && !away && (a.deskPhase === 'settling' || (a.bootStartT >= 0 && bootProg < 1));
        const execId = live.current.executingTicketId;
        const execStart = live.current.executingStartedAt;
        const isLiveExec = Boolean(execId && execStart && d?.doing.label.includes(execId));
        const workSec = isLiveExec && execStart ? Math.max(0, (Date.now() - execStart) / 1000) : a.workStartT >= 0 ? Math.max(0, t - a.workStartT) : 0;
        const struggling = busy && (workSec >= 12 || Boolean(d?.urgent.length) || /revisi|anomali|klarifikasi|error/i.test(d?.doing.label || ''));
        const celebrating = !busy && !walking && a.doneUntilT > t;

        const applyScreenState = (mesh: Mesh | null) => {
          if (!mesh) return;
          const sm = mesh.material as MeshLambertMaterial;
          let targetTex = monTex.off;
          if (away) {
            mesh.scale.y = 1;
            sm.color.set('#1e293b');
            sm.emissive.set('#000000');
            sm.emissiveIntensity = 0;
          } else if (bootingScreen) {
            targetTex = monTex.boot;
            mesh.scale.y = reduce ? 1 : 0.08 + 0.92 * smooth(bootProg);
            sm.color.set('#ffffff');
            sm.emissive.set('#38bdf8');
            sm.emissiveIntensity = 0.55 + (reduce ? 0.35 : 0.75 * Math.sin(bootProg * Math.PI));
          } else if (busy) {
            mesh.scale.y = 1;
            targetTex = struggling ? monTex.alert : act === 'laporan' ? monTex.doc : monTex.work;
            sm.color.set('#ffffff');
            sm.emissive.set(struggling ? '#f59e0b' : act === 'laporan' ? '#7bdff2' : '#66e3a5');
            sm.emissiveIntensity = 0.8 + (reduce ? 0 : 0.22 * Math.sin(t * (struggling ? 12 : 9) + a.phase));
          } else if (act === 'belajar' && deskReady) {
            mesh.scale.y = 1;
            targetTex = monTex.doc;
            sm.color.set('#ffffff');
            sm.emissive.set('#ffd166');
            sm.emissiveIntensity = 0.65;
          } else if (wantsDesk) {
            mesh.scale.y = 1;
            targetTex = monTex.boot;
            sm.color.set('#ffffff');
            sm.emissive.set('#5b4a92');
            sm.emissiveIntensity = 0.45;
          } else {
            mesh.scale.y = 1;
            targetTex = monTex.off;
            sm.color.set('#64748b');
            sm.emissive.set('#2a2144');
            sm.emissiveIntensity = 0.25;
          }
          if (sm.map !== targetTex) {
            sm.map = targetTex;
            sm.emissiveMap = targetTex;
            sm.needsUpdate = true;
          }
        };
        applyScreenState(a.screen);
        applyScreenState(a.sideScreen);

        const nextFaceMap = away
          ? faceTex.idle
          : celebrating
            ? faceTex.happy
            : struggling
              ? faceTex.struggle
              : busy
                ? a.baseKey === 'pm' || a.baseKey === 'tester' || a.baseKey === 'anomali'
                  ? Math.sin(t * 0.9 + a.phase) > 0.15
                    ? faceTex.think
                    : faceTex.focus
                  : faceTex.focus
                : act === 'belajar' || meeting || spot === 'rapat'
                  ? faceTex.think
                  : faceTex.idle;
        if (a.faceMat.map !== nextFaceMap) {
          a.faceMat.map = nextFaceMap;
          a.faceMat.needsUpdate = true;
        }
        a.book.visible = act === 'belajar' && deskReady;
        const lampOn = (act === 'belajar' && deskReady) || (isNight && !away);
        a.lamp.visible = lampOn;
        if (a.light) a.light.intensity = lampOn && isNight ? 2.2 : 0;
        const dm = a.deskTop.material as MeshLambertMaterial;
        if (d?.urgent.length && deskReady) {
          dm.emissive.set('#f3355b');
          dm.emissiveIntensity = reduce ? 0.5 : 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 6));
        } else dm.emissiveIntensity = 0;

        const playingPs5 = spot === 'sofa' && k === 1 && !talking;
        const executiveLounge = (spot === 'lounge' || spot === 'rooftop' || spot === 'pantry') && k === 1 && !talking;
        const arsipSitting = spot === 'arsip' && ARSIP_SLOTS[slotIdx]!.mode === 'sit';
        if (playingPs5 || (spot === 'lounge' && k === 1 && !talking)) ps5ActiveByFloor[a.floor] = true;
        const sitting =
          meeting ||
          !standing ||
          ((spot === 'kopi' || spot === 'sofa' || spot === 'rooftop' || spot === 'lounge' || spot === 'pantry' || spot === 'rapat' || arsipSitting) &&
            k === 1 &&
            !talking);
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
        else if ((spot === 'sofa' || spot === 'rooftop' || spot === 'lounge' || spot === 'server' || spot === 'arsip' || spot === 'rapat') && k === 1)
          a.root.rotation.set(0, sofaRotY, 0);
        else if (spot === 'ibadah' && ibadahSub === 'wudhu') a.root.rotation.set(0, 0, 0);
        else if (spot === 'ibadah' && ibadahSub === 'sholat') a.root.rotation.set(0, Math.PI / 2, 0);
        else if (standing) a.root.rotation.set(0, 0, 0);
        else a.root.rotation.set(0, a.homeRotY, 0);

        a.root.position.y = spot === 'kopi' && k === 1 && !talking ? 0.14 : (spot === 'sofa' || spot === 'lounge') && k === 1 && !talking ? -0.1 : 0;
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
          const stream = wudhuStreamsByFloor[a.floor]?.[slotIdx];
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
          } else if ((spot === 'server' || spot === 'arsip') && k === 1) {
            // Mengecek rak server (Lt.1) atau lemari berkas Compactus di Ruang Arsip (Lt.2).
            a.armL.rotation.set(0.55 + 0.08 * Math.sin(t * 1.8 + a.phase), 0, 0.1);
            a.armR.rotation.set(0.95 + 0.18 * Math.sin(t * 2.4 + a.phase), 0, -0.1);
            a.head.rotation.set(-0.12 + 0.1 * Math.sin(t * 1.5 + a.phase), 0.16 * Math.sin(t * 0.9 + a.phase), 0);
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
            a.head.rotation.set(0.06 * Math.sin(t * 4), a.baseKey === 'anomali' ? -0.5 : 0.5, 0);
          } else if (playingPs5) {
            a.pad.visible = true;
            a.pad.position.set(0, 0.96 + 0.02 * Math.sin(t * 7 + a.phase), -0.35);
            a.pad.rotation.set(0.22 + 0.1 * Math.cos(t * 9 + a.phase), 0, 0.18 * Math.sin(t * 7 + a.phase));
            a.armL.rotation.set(1.16 + 0.14 * Math.sin(t * 14 + a.phase), 0, 0.24);
            a.armR.rotation.set(1.16 + 0.14 * Math.cos(t * 14 + a.phase), 0, -0.24);
            a.body.position.y = 0.92 + 0.022 * Math.abs(Math.sin(t * 5 + a.phase));
            a.head.rotation.set(-0.04 + 0.06 * Math.sin(t * 4.5 + a.phase), 0.14 * Math.sin(t * 3.1 + a.phase), 0.05 * Math.sin(t * 6));
          } else if (executiveLounge) {
            if (spot === 'rooftop') {
              a.armL.rotation.set(0.62 + 0.1 * Math.sin(t * 1.8 + a.phase), 0, 0.15);
              a.armR.rotation.set(0.75 + 0.14 * Math.sin(t * 2.4 + a.phase), 0, -0.15);
              a.head.rotation.set(0.05 * Math.sin(t * 1.5 + a.phase), 0.25 * Math.sin(t * 0.7 + a.phase), 0);
            } else {
              a.armL.rotation.set(0.58 + 0.12 * Math.sin(t * 2.1 + a.phase), 0, 0.14);
              a.armR.rotation.set(0.58 + 0.12 * Math.cos(t * 1.9 + a.phase), 0, -0.14);
              a.body.position.y = 0.92 + 0.01 * Math.sin(t * 1.6 + a.phase);
              a.head.rotation.set(0.04 * Math.sin(t * 1.8 + a.phase), 0.38 * Math.sin(t * 0.6 + a.phase), 0);
            }
          } else if (busy) {
            if (bootingScreen && bootProg < 0.7) {
              // Menyalakan komputer saat baru duduk di meja.
              a.armL.rotation.set(0.65, 0, 0.12);
              a.armR.rotation.set(1.38 * smooth(bootProg / 0.7), 0, -0.16);
              a.body.position.y = 0.92;
              a.head.rotation.set(-0.08, 0, 0);
            } else if (struggling) {
              // Lama / bingung / kesulitan: garuk kepala, geleng bingung, lalu mengetik ragu-ragu.
              const cycle = (t + a.phase) % 4.5;
              if (cycle < 2.3) {
                a.armL.rotation.set(0.95, 0, 0.14);
                a.armR.rotation.set(2.42 + 0.14 * Math.sin(t * 11), 0, -0.52);
                a.body.position.y = 0.92;
                a.head.rotation.set(-0.06, 0.22 * Math.sin(t * 2.4), 0.16 * Math.sin(t * 3.6));
              } else {
                a.armL.rotation.set(1.08 + 0.08 * Math.sin(t * 7 + a.phase), 0, 0.12);
                a.armR.rotation.set(1.08 + 0.08 * Math.cos(t * 6 + a.phase), 0, -0.12);
                a.body.position.y = 0.92;
                a.head.rotation.set(0.02, 0.34 * Math.sin(t * 3.1), 0.08 * Math.cos(t * 2.7));
              }
            } else if (a.baseKey === 'pm') {
              const pmCycle = (t + a.phase) % 5.0;
              if (pmCycle < 2.2) {
                // PM berpikir/menganalisis task.
                a.armL.rotation.set(0.75, 0, 0.16);
                a.armR.rotation.set(1.45 + 0.08 * Math.sin(t * 3), 0, 0.28);
                a.head.rotation.set(-0.06, 0.18 * Math.sin(t * 1.6), 0.06);
              } else {
                a.armL.rotation.set(1.12 + 0.1 * Math.sin(t * 13 + a.phase), 0, 0.1);
                a.armR.rotation.set(1.12 + 0.1 * Math.cos(t * 13 + a.phase), 0, -0.1);
                a.body.position.y = 0.92 + 0.01 * Math.abs(s);
                a.head.rotation.set(-0.06 + 0.04 * Math.sin(t * 3.2), 0.1 * Math.sin(t * 1.4), 0);
              }
            } else if (a.baseKey === 'developer' || a.baseKey === 'anomali') {
              // Mengetik intens & sesekali melirik ke monitor kedua.
              a.armL.rotation.set(1.18 + 0.13 * Math.sin(t * 17 + a.phase), 0, 0.1);
              a.armR.rotation.set(1.18 + 0.13 * Math.cos(t * 17 + a.phase + 2), 0, -0.1);
              a.body.position.y = 0.92 + 0.014 * Math.abs(s);
              const dualGlance = Math.sin(t * 1.1 + a.phase) > 0.55 ? -0.34 : 0.08 * Math.sin(t * 1.5);
              a.head.rotation.set(-0.08 + 0.04 * Math.sin(t * 3.5 + a.phase), dualGlance, 0);
            } else {
              a.armL.rotation.set(1.15 + 0.12 * Math.sin(t * 16 + a.phase), 0, 0.1);
              a.armR.rotation.set(1.15 + 0.12 * Math.sin(t * 16 + a.phase + 2), 0, -0.1);
              a.body.position.y = 0.92 + 0.012 * Math.abs(s);
              a.head.rotation.set(-0.08 + 0.04 * Math.sin(t * 3 + a.phase), 0.08 * Math.sin(t * 1.3 + a.phase), 0);
            }
          } else if (celebrating) {
            const wave = 0.25 * Math.sin(t * 10 + a.phase);
            a.armL.rotation.set(2.15 + wave, 0, 0.32);
            a.armR.rotation.set(2.15 - wave, 0, -0.32);
            a.body.position.y = 0.92 + 0.025 * Math.abs(Math.sin(t * 7));
            a.head.rotation.set(0.08 * Math.sin(t * 8), 0, 0.06 * Math.sin(t * 5));
          } else if (meeting || (spot === 'rapat' && k === 1)) {
            a.armL.rotation.set(0.7 + 0.18 * Math.max(0, Math.sin(t * 2.2 + a.phase)), 0, 0.15);
            a.armR.rotation.set(0.7 + 0.18 * Math.max(0, Math.cos(t * 2.0 + a.phase)), 0, -0.15);
            a.body.position.y = 0.92 + 0.01 * Math.sin(t * 1.8 + a.phase);
            a.head.rotation.set(0.05 * Math.sin(t * 2 + a.phase), 0.35 * Math.sin(t * 0.9 + a.phase), 0);
          } else if (spot === 'arsip' && k === 1) {
            a.armL.rotation.set(0.92, 0, 0.14);
            a.armR.rotation.set(0.92 + 0.15 * Math.sin(t * 4 + a.phase), 0, -0.14);
            a.head.rotation.set(-0.12 + 0.05 * Math.sin(t * 2 + a.phase), 0.12 * Math.sin(t * 1.1 + a.phase), 0);
          } else if (act === 'belajar' && deskReady) {
            a.armL.rotation.set(0.9, 0, 0.2);
            a.armR.rotation.set(0.9 + 0.2 * Math.max(0, Math.sin(t * 0.8 + a.phase)), 0, -0.2);
            a.head.rotation.set(-0.38 + 0.04 * Math.sin(t * 1.2 + a.phase), -0.32, 0);
          } else if (a.deskPhase === 'settling') {
            const reach = smooth(Math.min(1, bootProg / 0.65));
            a.armL.rotation.set(0.55, 0, 0.1);
            a.armR.rotation.set(0.55 + 0.85 * reach, 0, -0.15);
            a.body.position.y = 0.92;
            a.head.rotation.set(-0.08, 0, 0);
          } else {
            a.armL.rotation.set(0.5, 0, 0.12);
            a.armR.rotation.set(0.5, 0, -0.12);
            a.body.position.y = 0.92 + 0.01 * Math.sin(t * 1.6 + a.phase);
            a.head.rotation.set(0, 0.5 * Math.sin(t * 0.4 + a.phase), 0);
          }
        }
      }
      const phaseSig = actors.map((x) => `${x.key}:${phaseSnapshot[x.key] ?? 'idle'}`).join(',');
      if (phaseSig !== lastPhaseSig) {
        lastPhaseSig = phaseSig;
        live.current.onActorDeskPhaseChange?.(phaseSnapshot);
      }
      if (!reduce) {
        for (const hud of ps5Huds) {
          const active = ps5ActiveByFloor[hud.floor];
          hud.a.scale.z = active ? 0.65 + 0.45 * Math.sin(t * 7) : 1;
          hud.b.position.y = active ? 1.1 + 0.12 * Math.sin(t * 5.2) : 1.1;
          hud.c.position.z = active ? 6.58 + 0.14 * Math.cos(t * 6.5) : 6.58;
          (hud.led.material as MeshLambertMaterial).emissiveIntensity = active ? 1.1 + 0.4 * Math.sin(t * 8) : 0.7;
        }
      }
    };

    const draw = (t: number) => {
      placeCamera(t);
      applyState(t);
      renderer.render(scene, camera);
      const fv = live.current.floorView ?? 1;
      for (const a of actors) {
        const node = anchors.current?.get(a.key);
        if (!node) continue;
        const showTag = fv === 'all' || a.floor === fv;
        node.style.display = showTag ? '' : 'none';
        if (showTag) {
          const fy = a.floor === 2 ? FLOOR2_Y : 0;
          place(node, labelAt.set(a.label.x, a.label.y + fy + naik, a.label.z));
        }
      }
      boardAt.set(BOARD.x, (fv === 2 ? FLOOR2_Y : 0) + 2.6 + naik, -2.55);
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
    const raycaster = new Raycaster();
    const pointerNdc = new Vector2();
    const isHitVisibleBoard = (ev: PointerEvent | MouseEvent) => {
      if (!live.current.onOpenKanban) return false;
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(boardHitTargets, false);
      return hits.some((h) => {
        if (!h.object.visible) return false;
        let cur = h.object.parent;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      });
    };
    const onCanvasPointerMove = (ev: PointerEvent) => {
      renderer.domElement.style.cursor = isHitVisibleBoard(ev) ? 'pointer' : '';
    };
    const onCanvasClick = (ev: MouseEvent) => {
      if (isHitVisibleBoard(ev)) {
        live.current.onOpenKanban?.();
      }
    };
    renderer.domElement.addEventListener('pointermove', onCanvasPointerMove);
    renderer.domElement.addEventListener('click', onCanvasClick);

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
      renderer.domElement.removeEventListener('pointermove', onCanvasPointerMove);
      renderer.domElement.removeEventListener('click', onCanvasClick);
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
