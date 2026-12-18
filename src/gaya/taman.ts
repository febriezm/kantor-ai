/** Paduan: low-poly + paviliun taman (tanah segi sembilan bertebing, kolam, jembatan, pergola, cemara, batu). */
import { CapsuleGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Group, MeshLambertMaterial, SphereGeometry } from 'three';
import { acak, buatKit, pelacak } from './alat';
import type { PembangunGaya } from './tipe';

export const taman: PembangunGaya = {
  buat: () => {
    const s = pelacak();
    return buatKit(s, {
      bahan: (c, p) =>
        new MeshLambertMaterial({
          color: c,
          flatShading: true,
          transparent: p === 'kaca',
          opacity: p === 'kaca' ? 0.48 : 1,
        }),
      bola: (r, _p, kubah) => (kubah ? new SphereGeometry(r, 7, 4, 0, Math.PI * 2, 0, Math.PI / 1.8) : new SphereGeometry(r, 7, 5)),
      tabung: (rt, rb, h) => new CylinderGeometry(rt, rb, h, 6),
      kerucut: (r, h, _p, t) => new ConeGeometry(r, h, 6, 1, !!t),
      kapsul: (r, len) => new CapsuleGeometry(r, len, 2, 6),
      cahaya: { langit: '#fffbe8', bumi: '#8aa070', kuat: 1.4, matahari: '#fff0d0', mKuat: 1.8 },
      kabut: ['#cfe8e4', '#0e1a2a'],
      dunia: ({ K, pasang, kantor }) => {
        const r = acak(29);
        const Y = -0.65;
        const tanah = new CircleGeometry(24, 9);
        tanah.rotateX(-Math.PI / 2);
        pasang(s.simpan(tanah), K.bahan('#9cc96b', 'tanah'), 0, Y, 0);
        pasang(s.simpan(new CylinderGeometry(24, 21, 2.5, 9)), K.bahan('#b98a5a', 'tanah'), 0, Y - 1.26, 0);
        pasang(s.simpan(new CylinderGeometry(3.4, 3.4, 0.12, 7)), K.bahan('#5fb6d6', 'air'), 15.2, Y + 0.03, -8.8);
        pasang(s.simpan(new CylinderGeometry(3.7, 3.7, 0.08, 7)), K.bahan('#c9b78a', 'batu'), 15.2, Y, -8.8);
        for (let k = 0; k < 6; k++) {
          const t = (k - 2.5) / 2.5;
          pasang(K.kotak(1.4, 0.15, 0.7, 'kayu'), K.bahan('#b0704a', 'kayu'), 15.4, Y + 0.3 + (1 - t * t) * 0.6, -11.4 + k * 0.85);
        }
        // pilar & pergola paviliun (ikut naik saat Lantai 2 ditampilkan)
        const kayu = K.bahan('#9a6a44', 'kayu');
        const atap = new Group();
        const ext = new Group();
        ext.visible = false;
        kantor.add(atap, ext);
        for (const [x, z] of [[-11.6, -8.9], [11.6, -8.9], [-11.6, 8.9], [11.6, 8.9]]) {
          pasang(K.tabung(0.18, 0.22, 4.6, 'kayu'), kayu, x!, Y + 2.3 + 0.4, z!);
          pasang(K.tabung(0.18, 0.18, 3.65, 'kayu'), kayu, x!, 4.2 + 1.825, z!, ext);
        }
        pasang(K.kotak(23.6, 0.25, 0.3, 'kayu'), kayu, 0, 4.2, -8.9, atap);
        pasang(K.kotak(23.6, 0.25, 0.3, 'kayu'), kayu, 0, 4.2, 8.9, atap);
        for (let k = 0; k < 16; k++) pasang(K.kotak(0.18, 0.2, 18.4, 'kayu'), K.bahan('#b88050', 'kayu'), -10.5 + k * 1.4, 4.42, 0, atap);
        const cemara = (x: number, z: number, sk: number, c: string) => {
          pasang(K.tabung(0.15 * sk, 0.2 * sk, 0.8 * sk, 'batang'), K.bahan('#7a5232', 'batang'), x, Y + 0.4 * sk, z);
          for (const [rr, h, y] of [[1.1, 1.4, 1.1], [0.85, 1.2, 1.8], [0.6, 1, 2.4]]) pasang(K.kerucut(rr! * sk, h! * sk, 'daun'), K.bahan(c, 'daun'), x, Y + y! * sk, z);
        };
        [[-13.0, -5], [-12.6, 4.5], [-13.4, 0], [3, -11.2], [-4, -11.6], [-8, -10.8], [14.1, 4.6], [0, -12.6]].forEach(([x, z], k) => cemara(x!, z!, 1 + r() * 0.5, ['#3f8a4e', '#4f9a58', '#2f7a44'][k % 3]!));
        for (const [x, z, sk] of [[14.1, -1.5, 0.85], [5, -10.6, 0.7], [-12.2, -2.5, 0.8], [-6, 10.6, 0.6]]) {
          const b = pasang(s.simpan(new DodecahedronGeometry(sk!, 0)), K.bahan('#a7a9a4', 'batu'), x!, Y + sk! * 0.4, z!);
          b.scale.y = 0.7;
        }
        for (let k = 0; k < 5; k++) pasang(K.tabung(0.45, 0.45, 0.06, 'batu'), K.bahan('#e2d8c4', 'batu'), 3 + k * 0.4, Y + 0.03, 9.5 + k * 0.9);
        return {
          gantiLuar: true,
          lebar: 1.3,
          zoomJauh: 0.75,
          lantai2: (aktif) => {
            atap.position.y = aktif ? 3.65 : 0;
            ext.visible = aktif;
          },
        };
      },
    });
  },
};
