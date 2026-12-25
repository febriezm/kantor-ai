import { CanvasTexture, SRGBColorSpace } from 'three';
import type { AppIconName } from './Icons';
import type { DeskState } from './office';

export type ActorMood = 'idle' | 'booting' | 'focus' | 'think' | 'struggle' | 'happy';

export interface MonitorTextureSet {
  off: CanvasTexture;
  boot: CanvasTexture;
  work: CanvasTexture;
  doc: CanvasTexture;
  alert: CanvasTexture;
}

export interface FaceTextureSet {
  idle: CanvasTexture;
  focus: CanvasTexture;
  think: CanvasTexture;
  struggle: CanvasTexture;
  happy: CanvasTexture;
}

function makeCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, disposables: { dispose(): void }[]): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

/** Tekstur kanvas ringan untuk layar monitor (mati, booting, coding, laporan, & peringatan). */
export function createMonitorTextures(disposables: { dispose(): void }[]): MonitorTextureSet {
  const off = makeCanvas(128, 80, (c, w, h) => {
    c.fillStyle = '#0e0b1a';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#334155';
    c.beginPath();
    c.arc(w - 10, h - 8, 2.5, 0, Math.PI * 2);
    c.fill();
  }, disposables);

  const boot = makeCanvas(128, 80, (c, w, h) => {
    c.fillStyle = '#0b1730';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#38bdf8';
    c.fillRect(26, 20, 76, 8);
    c.fillStyle = '#1e293b';
    c.fillRect(20, 40, 88, 10);
    c.fillStyle = '#4ade80';
    c.fillRect(22, 42, 54, 6);
    c.fillStyle = '#93c5fd';
    c.fillRect(42, 58, 44, 4);
  }, disposables);

  const work = makeCanvas(128, 80, (c, w, h) => {
    c.fillStyle = '#0a1622';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#132a3e';
    c.fillRect(0, 0, 22, h);
    const lines = [
      { y: 12, x: 28, len: 52, col: '#4ade80' },
      { y: 22, x: 34, len: 68, col: '#38bdf8' },
      { y: 32, x: 34, len: 46, col: '#fbbf24' },
      { y: 42, x: 28, len: 74, col: '#a78bfa' },
      { y: 52, x: 36, len: 58, col: '#34d399' },
      { y: 62, x: 28, len: 42, col: '#60a5fa' },
    ];
    for (const l of lines) {
      c.fillStyle = l.col;
      c.fillRect(l.x, l.y, l.len, 5);
    }
  }, disposables);

  const doc = makeCanvas(128, 80, (c, w, h) => {
    c.fillStyle = '#0f2336';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#e0f2fe';
    c.fillRect(14, 10, 100, 60);
    c.fillStyle = '#0284c7';
    c.fillRect(22, 16, 48, 7);
    c.fillStyle = '#64748b';
    for (let y = 30; y <= 58; y += 8) {
      c.fillRect(22, y, y === 54 ? 52 : 82, 4);
    }
  }, disposables);

  const alert = makeCanvas(128, 80, (c, w, h) => {
    c.fillStyle = '#2a0c14';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ef4444';
    c.fillRect(12, 12, 104, 12);
    c.fillStyle = '#fbbf24';
    c.fillRect(16, 32, 68, 7);
    c.fillStyle = '#fda4af';
    c.fillRect(16, 46, 86, 6);
    c.fillRect(16, 58, 54, 6);
  }, disposables);

  return { off, boot, work, doc, alert };
}

/** Tekstur ekspresi wajah chibi ringan (normal, fokus, berpikir, bingung/kesulitan, senang). */
export function createFaceTextures(disposables: { dispose(): void }[], ink = '#1e1b2e'): FaceTextureSet {
  const eyeGlint = ink === '#ffffff' || ink === '#67e8f9' ? '#0f172a' : '#ffffff';
  const drawBase = (draw: (c: CanvasRenderingContext2D) => void) =>
    makeCanvas(96, 64, (c) => {
      c.clearRect(0, 0, 96, 64);
      draw(c);
    }, disposables);

  const idle = drawBase((c) => {
    c.fillStyle = ink;
    c.beginPath();
    c.arc(28, 28, 4.5, 0, Math.PI * 2);
    c.arc(68, 28, 4.5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(48, 40, 8, 0.2, Math.PI - 0.2);
    c.stroke();
  });

  const focus = drawBase((c) => {
    c.strokeStyle = ink;
    c.lineWidth = 3.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(20, 19);
    c.lineTo(35, 22);
    c.moveTo(76, 19);
    c.lineTo(61, 22);
    c.stroke();
    c.fillStyle = ink;
    c.beginPath();
    c.arc(28, 30, 4.5, 0, Math.PI * 2);
    c.arc(68, 30, 4.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = eyeGlint;
    c.beginPath();
    c.arc(29.5, 28.5, 1.4, 0, Math.PI * 2);
    c.arc(69.5, 28.5, 1.4, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(41, 45);
    c.lineTo(55, 45);
    c.stroke();
  });

  const think = drawBase((c) => {
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(20, 18);
    c.lineTo(34, 15);
    c.moveTo(62, 20);
    c.lineTo(76, 20);
    c.stroke();
    c.fillStyle = ink;
    c.beginPath();
    c.arc(30, 29, 4.2, 0, Math.PI * 2);
    c.arc(70, 29, 4.2, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(49, 46, 4.2, 0, Math.PI * 2);
    c.stroke();
  });

  const struggle = drawBase((c) => {
    c.strokeStyle = ink;
    c.lineWidth = 3.5;
    c.lineCap = 'round';
    // Alis berkerut bingung + mata menyipit > <
    c.beginPath();
    c.moveTo(20, 16);
    c.lineTo(34, 21);
    c.moveTo(76, 16);
    c.lineTo(62, 21);
    c.moveTo(21, 27);
    c.lineTo(32, 32);
    c.lineTo(21, 37);
    c.moveTo(75, 27);
    c.lineTo(64, 32);
    c.lineTo(75, 37);
    c.stroke();
    // Mulut tegang bergelombang
    c.beginPath();
    c.moveTo(35, 48);
    c.quadraticCurveTo(41, 43, 48, 48);
    c.quadraticCurveTo(55, 53, 61, 48);
    c.stroke();
    // Tetesan keringat biru di pipi kanan
    c.fillStyle = '#38bdf8';
    c.beginPath();
    c.moveTo(83, 24);
    c.quadraticCurveTo(89, 34, 83, 38);
    c.quadraticCurveTo(77, 34, 83, 24);
    c.fill();
  });

  const happy = drawBase((c) => {
    c.strokeStyle = ink;
    c.lineWidth = 3.5;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(28, 30, 6.5, Math.PI + 0.3, -0.3);
    c.stroke();
    c.beginPath();
    c.arc(68, 30, 6.5, Math.PI + 0.3, -0.3);
    c.stroke();
    c.fillStyle = '#f43f5e';
    c.beginPath();
    c.arc(48, 42, 8.5, 0, Math.PI);
    c.fill();
  });

  return { idle, focus, think, struggle, happy };
}

/** Tentukan ikon SVG & teks ekspresi ringkas untuk pill di atas kepala actor. */
export function resolveActorThinkLabel(
  d: DeskState,
  opts: {
    baseRole: string;
    isExecutingThisActor: boolean;
    elapsedSec: number;
    phase?: string;
    tickSec: number;
  },
): { icon: AppIconName; label: string; text: string; mood: ActorMood } | null {
  const a = d.doing.activity;
  if (a === 'pulang' || a === 'siaga') return null;

  if (opts.phase === 'settling' || d.doing.label.includes('bersiap di meja')) {
    return { icon: 'monitor', label: 'Menyalakan PC…', text: 'Menyalakan PC…', mood: 'booting' };
  }
  if (opts.phase === 'walking_to_desk' || d.doing.label.includes('menuju meja')) {
    return { icon: 'user', label: 'Ke meja', text: 'Ke meja', mood: 'idle' };
  }

  const isHardTask =
    (opts.isExecutingThisActor && opts.elapsedSec >= 12) ||
    d.urgent.length > 0 ||
    /revisi|anomali|klarifikasi/i.test(d.doing.label);

  if (isHardTask) {
    const slot = Math.floor(opts.tickSec / 3) % 3;
    const labels = ['Bingung…', 'Mikir keras', 'Agak sulit'];
    return { icon: 'alert', label: labels[slot]!, text: labels[slot]!, mood: 'struggle' };
  }

  if (a === 'laporan') return { icon: 'file', label: 'Menulis…', text: 'Menulis…', mood: 'focus' };
  if (a === 'belajar') return { icon: 'book', label: 'Belajar', text: 'Belajar', mood: 'think' };
  if (a === 'meeting') return { icon: 'users', label: 'Rapat', text: 'Rapat', mood: 'think' };

  if (opts.baseRole === 'pm') return { icon: 'kanban', label: 'Analisis', text: 'Analisis', mood: 'think' };
  if (opts.baseRole === 'tester') return { icon: 'check-circle', label: 'Uji QA', text: 'Uji QA', mood: 'think' };
  if (opts.baseRole === 'anomali') return { icon: 'search', label: 'Audit DB', text: 'Audit DB', mood: 'think' };
  return { icon: 'zap', label: 'Ngoding', text: 'Ngoding', mood: 'focus' };
}
