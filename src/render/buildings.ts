/** Building and scenery models. All face +X in model space; the world turns them towards the camera. */
import type { BufferGeometry } from 'three/webgpu';
import type { BuildingKind } from '../data/units';
import { Kit, P, make, type Paint } from './kit';

const WALL: Paint = { c: 0xb0a48c, m: 0.06, r: 0.74 };
const WALL2: Paint = { c: 0x857c6b, m: 0.06, r: 0.74 };
const ROOF: Paint = { c: 0x565a5e, m: 0.55, r: 0.55 };
const WINDOW: Paint = { c: 0xffc873, m: 0, r: 0.3, e: 1.5 };

/** Extra animated pieces are drawn separately by the world. */
export interface BuildingModel {
  body: BufferGeometry;
  /** Spinning / sliding pieces: axis of rotation is local Y unless noted. */
  movers: {
    geo: BufferGeometry;
    at: [number, number, number];
    kind: 'gear' | 'fan' | 'dish' | 'crane' | 'arm' | 'core';
    speed: number;
    phase?: number;
  }[];
  chimneys: [number, number, number][];
  lights: [number, number, number][];
  gunsAt?: [number, number, number][];
  height: number;
  screen: [number, number, number];
}

const plinth = (k: Kit, w: number, d: number) => {
  k.p(P.concreteDark).box(w + 0.7, 0.5, d + 0.7, 0, -0.02, 0, { b: 0.08, tx: 0.97, tz: 0.97 });
  const stripes = Math.floor(d / 0.6);
  for (let i = 0; i < stripes; i++)
    k.p(i % 2 ? P.hazard : P.dark).box(0.06, 0.12, 0.5, w / 2 + 0.33, 0.12, (i - (stripes - 1) / 2) * 0.6, { b: 0.01 });
};
const gate = (k: Kit, x: number, w: number, h: number, dir: 1 | -1) => {
  k.p(P.dark).box(0.3, h + 0.35, w + 0.5, x, h / 2 + 0.2, 0, { b: 0.06 });
  k.p({ c: 0x0c0d0f, m: 0.2, r: 0.8 }).box(0.32, h, w, x + dir * 0.03, h / 2 + 0.18, 0, { b: 0.01 });
  for (let i = 0; i < 4; i++)
    k.p(i % 2 ? P.steel : P.dark).box(0.1, h * 0.12, w - 0.06, x + dir * 0.17, h * 0.98 - i * h * 0.13, 0, { b: 0.015 });
  k.both((s) => {
    k.p(P.lamp).box(0.08, 0.14, 0.14, x + dir * 0.2, h + 0.18, s * (w / 2 + 0.02), { b: 0.02 });
    k.p(P.hazard).box(0.12, h, 0.12, x + dir * 0.14, h / 2 + 0.18, s * (w / 2 + 0.12), { b: 0.02 });
  });
};
const windows = (k: Kit, x: number, y: number, z0: number, n: number, gap: number, face: 'x' | 'z', out = 1) => {
  for (let i = 0; i < n; i++) {
    const o = z0 + (i - (n - 1) / 2) * gap;
    if (face === 'x') {
      k.p(P.dark).box(0.08, 0.42, gap * 0.74, x, y, o, { b: 0.02 });
      k.p(WINDOW).box(0.04, 0.28, gap * 0.52, x + out * 0.045, y, o, { b: 0.01 });
    } else {
      k.p(P.dark).box(gap * 0.74, 0.42, 0.08, o, y, x, { b: 0.02 });
      k.p(WINDOW).box(gap * 0.52, 0.28, 0.04, o, y, x + out * 0.045, { b: 0.01 });
    }
  }
};
const chimney = (k: Kit, x: number, y: number, z: number, h: number, r: number) => {
  k.p(WALL2).cyl(r * 1.25, r, h, x, y + h / 2, z, 'y', 16, 0.05);
  k.p(P.team).cyl(r * 1.16, r * 1.13, h * 0.12, x, y + h * 0.72, z, 'y', 16);
  k.p(P.gun).pipe(r * 1.2, r * 0.8, 0.35, x, y + h, z, 'y', 16);
};
const gear = (r: number, w: number, teeth = 10) =>
  make((k) => {
    k.p(P.steel).cyl(r * 0.84, r * 0.84, w, 0, 0, 0, 'y', 24, 0.04);
    k.p(P.team).cyl(r * 0.55, r * 0.55, w * 1.16, 0, 0, 0, 'y', 20, 0.04);
    k.p(P.brass).cyl(r * 0.2, r * 0.2, w * 1.4, 0, 0, 0, 'y', 14);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      k.p(P.steel).box(r * 0.3, w * 0.94, r * 0.27, Math.cos(a) * r * 0.9, 0, Math.sin(a) * r * 0.9, { ry: -a, tx: 1, b: 0.03 });
    }
  });
const fan = (r: number) =>
  make((k) => {
    k.p(P.gun).cyl(r * 0.2, r * 0.16, 0.14, 0, 0, 0, 'y', 12);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      k.p(P.steel).box(r * 0.76, 0.03, r * 0.28, Math.cos(a) * r * 0.55, 0, Math.sin(a) * r * 0.55, { ry: -a, rx: 0.4, b: 0.008 });
    }
  });
const vent = (k: Kit, x: number, y: number, z: number, r: number) => {
  k.p(P.dark).cyl(r * 1.1, r * 1.1, 0.28, x, y + 0.1, z, 'y', 18, 0.04);
  k.p({ c: 0x111214, m: 0.3, r: 0.8 }).cyl(r * 0.94, r * 0.94, 0.05, x, y + 0.24, z, 'y', 18, 0.01);
};

function robot(): BuildingModel {
  const body = make((k) => {
    plinth(k, 6, 6.8);
    k.p(WALL).box(5.6, 2.9, 6.4, 0, 1.65, 0, { b: 0.14 });
    k.p(P.team).box(5.72, 0.42, 6.52, 0, 2.55, 0, { b: 0.05 });
    k.p(ROOF).box(5.2, 0.24, 6, 0, 3.2, 0, { b: 0.06 });
    // Assembly tower shaped like a giant robot head: this is where robots are born, after all.
    k.p(WALL2).box(3.1, 2.0, 3.4, -0.6, 4.2, -0.5, { b: 0.2, tx: 0.9, tz: 0.9 });
    k.p(P.team).box(3.2, 0.5, 3.5, -0.6, 5.15, -0.5, { b: 0.1, tx: 0.86, tz: 0.86 });
    k.p(P.dark).box(0.2, 0.72, 2.6, 0.93, 4.4, -0.5, { b: 0.06 });
    k.both((s) => k.p(P.glow).cyl(0.25, 0.25, 0.1, 1.05, 4.42, -0.5 + s * 0.68, 'x', 16));
    k.both((s) => {
      k.p(P.steel).cyl(0.42, 0.42, 0.34, -0.6, 4.25, -0.5 + s * 1.82, 'z', 18);
      k.p(P.brass).cyl(0.2, 0.2, 0.44, -0.6, 4.25, -0.5 + s * 1.82, 'z', 14);
    });
    k.p(P.steel).tube(
      [
        [-1.2, 5.3, 0.2],
        [-1.2, 6.6, 0.2],
      ],
      0.04,
      6,
    );
    k.p(P.lamp).ball(0.1, -1.2, 6.65, 0.2, 10);
    gate(k, 2.84, 2.4, 2.0, 1);
    gate(k, -2.84, 2.4, 2.0, -1);
    windows(k, 3.22, 1.5, 0, 4, 1.15, 'z', 1);
    windows(k, -3.22, 1.5, 0, 4, 1.15, 'z', -1);
    windows(k, 2.83, 1.7, 2.35, 1, 1, 'x');
    chimney(k, -1.9, 3.1, 2.3, 3.2, 0.42);
    chimney(k, -0.9, 3.1, 2.5, 2.5, 0.34);
    vent(k, 1.6, 3.28, 2.0, 0.62);
    k.p(P.copper)
      .tube(
        [
          [1.6, 3.4, -2.3],
          [2.2, 3.4, -2.7],
          [2.95, 3.2, -2.7],
          [2.95, 0.3, -2.7],
        ],
        0.13,
        10,
      )
      .tube(
        [
          [1.2, 3.4, -2.6],
          [2.0, 3.55, -3.05],
          [2.9, 3.3, -3.05],
          [2.95, 0.3, -3.05],
        ],
        0.1,
        10,
      );
    k.p(P.olive).box(0.9, 0.6, 0.9, 1.9, 3.55, 0.5).box(0.7, 0.42, 0.7, 1.9, 4.05, 0.5);
  });
  return {
    body,
    height: 6.6,
    screen: [3.05, 2.6, 0],
    chimneys: [
      [-1.9, 6.4, 2.3],
      [-0.9, 5.7, 2.5],
    ],
    lights: [[3.4, 1.4, 0]],
    movers: [
      { geo: gear(0.95, 0.24), at: [2.98, 1.55, -2.3], kind: 'gear', speed: 0.9 },
      { geo: gear(0.62, 0.22, 8), at: [2.98, 2.72, -1.55], kind: 'gear', speed: -1.38 },
      { geo: fan(0.58), at: [1.6, 3.5, 2.0], kind: 'fan', speed: 6 },
    ],
  };
}

function vehicle(): BuildingModel {
  const body = make((k) => {
    plinth(k, 6.4, 7.6);
    k.p(WALL).box(6, 2.7, 7.2, 0, 1.55, 0, { b: 0.12 });
    k.p(P.team).box(6.1, 0.36, 7.3, 0, 2.55, 0, { b: 0.05 });
    // Saw-tooth roof
    for (let i = 0; i < 3; i++)
      k.at(-0.3, 2.85, -2.35 + i * 1.75, {}, () => {
        k.p(ROOF).at(0, 0, 0, { ry: Math.PI / 2 }, () =>
          k.prism(
            [
              [-0.85, 0],
              [0.85, 0],
              [0.85, 1.35],
            ],
            4.6,
            0,
            0,
            0,
            { b: 0.05 },
          ),
        );
        k.p(WINDOW).box(3.9, 0.7, 0.05, 0, 0.62, -0.88, { b: 0.01 });
        for (let j = -2; j <= 2; j++) k.p(P.dark).box(0.08, 0.86, 0.08, j * 0.85, 0.62, -0.89, { b: 0.01 });
      });
    gate(k, 3.04, 3.6, 2.15, 1);
    gate(k, -3.04, 3.6, 2.15, -1);
    k.p(P.team).box(0.7, 1.1, 4.4, 2.9, 3.35, 0, { b: 0.1 });
    k.p(P.bone).box(0.1, 0.6, 3.2, 3.28, 3.35, 0, { b: 0.03 });
    k.p(P.dark)
      .cyl(0.26, 0.26, 0.06, 3.35, 3.35, 1.0, 'x', 14)
      .cyl(0.26, 0.26, 0.06, 3.35, 3.35, 0, 'x', 14)
      .cyl(0.26, 0.26, 0.06, 3.35, 3.35, -1.0, 'x', 14);
    chimney(k, -2.2, 2.8, -2.9, 3.6, 0.46);
    windows(k, 3.62, 1.4, 0.2, 4, 1.2, 'z', 1);
    windows(k, -3.62, 1.4, 0.2, 4, 1.2, 'z', -1);
    k.both((s) => k.p(P.steel).box(0.4, 3.0, 0.4, 3.05, 1.65, s * 3.5, { b: 0.06 }));
    k.p(P.rubber)
      .lathe(
        [
          [0.2, -0.13],
          [0.42, -0.13],
          [0.42, 0.13],
          [0.2, 0.13],
        ],
        16,
        3.5,
        0.42,
        2.9,
      )
      .lathe(
        [
          [0.2, -0.13],
          [0.42, -0.13],
          [0.42, 0.13],
          [0.2, 0.13],
        ],
        16,
        3.5,
        0.68,
        2.92,
      );
    vent(k, 1.4, 2.9, 2.9, 0.5);
  });
  const crane = make((k) => {
    k.p(P.hazard).cyl(0.22, 0.22, 1.5, 0, 0.75, 0, 'y', 14).box(0.6, 0.5, 0.6, 0, 1.5, 0);
    k.p(P.hazard).box(3.4, 0.22, 0.26, 1.3, 1.7, 0);
    for (let i = 0; i < 6; i++) k.p(P.dark).box(0.07, 0.24, 0.28, 0.2 + i * 0.5, 1.7, 0, { rz: 0.5, b: 0.01 });
    k.p(P.concreteDark).box(0.6, 0.6, 0.5, -0.75, 1.62, 0);
    k.p(P.gun).cyl(0.025, 0.025, 1.0, 2.7, 1.1, 0, 'y', 6);
    k.p(P.steel).box(0.2, 0.2, 0.2, 2.7, 0.55, 0);
  });
  return {
    body,
    height: 6,
    screen: [3.3, 2.7, 0],
    chimneys: [[-2.2, 6.4, -2.9]],
    lights: [[3.7, 1.4, 0]],
    movers: [
      { geo: crane, at: [-2.1, 2.9, 2.9], kind: 'crane', speed: 0.35 },
      { geo: fan(0.46), at: [1.4, 3.1, 2.9], kind: 'fan', speed: 5 },
    ],
  };
}

function heavy(): BuildingModel {
  const body = make((k) => {
    plinth(k, 6.4, 7.6);
    k.p(WALL2).box(6, 2.4, 7.2, 0, 1.4, 0, { b: 0.2, tx: 0.95, tz: 0.95 });
    k.p(P.team).box(5.9, 0.4, 7.0, 0, 2.3, 0, { b: 0.06 });
    k.p(ROOF).box(5.3, 0.3, 6.4, 0, 2.7, 0, { b: 0.08 });
    // Armoured drum with a proof-firing cannon on top
    k.p(WALL).lathe(
      [
        [2.1, 0],
        [2.0, 1.2],
        [1.6, 1.7],
        [0, 1.8],
      ],
      10,
      -0.7,
      2.8,
      0,
      { flat: true, edges: [1] },
    );
    k.p(P.team).lathe(
      [
        [2.08, 0.5],
        [2.14, 0.55],
        [2.12, 0.85],
        [2.04, 0.9],
      ],
      10,
      -0.7,
      2.8,
      0,
      { flat: true },
    );
    gate(k, 3.04, 3.2, 1.9, 1);
    gate(k, -3.04, 3.2, 1.9, -1);
    k.both((s) => {
      k.p(P.red).cyl(0.75, 0.75, 1.9, 1.9, 1.35 + 1.9, s * 2.45, 'y', 18, 0.12);
      k.p(P.hazard).cyl(0.77, 0.77, 0.24, 1.9, 3.3, s * 2.45, 'y', 18);
      k.p(P.steel).cyl(0.3, 0.3, 0.2, 1.9, 4.25, s * 2.45, 'y', 12);
      for (let i = 0; i < 4; i++) {
        k.p(P.brass).cyl(0.16, 0.16, 0.7, 3.45, 0.62, s * (2.35 + i * 0.36), 'y', 10);
        k.p(P.red).cyl(0.16, 0.03, 0.3, 3.45, 1.1, s * (2.35 + i * 0.36), 'y', 10);
      }
    });
    chimney(k, -2.4, 2.6, -2.8, 2.6, 0.4);
    chimney(k, -2.4, 2.6, 2.8, 2.6, 0.4);
    windows(k, 3.5, 1.3, 0, 3, 1.5, 'z', 1);
    windows(k, -3.5, 1.3, 0, 3, 1.5, 'z', -1);
  });
  const cannon = make((k) => {
    k.p(P.gun).cyl(0.9, 0.9, 0.24, 0, 0.1, 0, 'y', 20);
    k.p(P.team).box(1.4, 0.9, 1.2, 0, 0.6, 0, { b: 0.14, tx: 0.8 });
    k.at(0.4, 0.75, 0, { rz: 0.32 }, () => {
      k.p(P.gun).cyl(0.3, 0.24, 3.0, 1.6, 0, 0, 'x', 18).cyl(0.38, 0.38, 0.8, 0.8, 0, 0, 'x', 18).pipe(0.4, 0.2, 0.5, 3.1, 0, 0, 'x', 18);
      k.p(P.hazard).cyl(0.27, 0.26, 0.2, 2.4, 0, 0, 'x', 18);
    });
  });
  return {
    body,
    height: 6.4,
    screen: [3.2, 2.45, 0],
    chimneys: [
      [-2.4, 5.3, -2.8],
      [-2.4, 5.3, 2.8],
    ],
    lights: [[3.7, 1.4, 0]],
    movers: [{ geo: cannon, at: [-0.7, 4.55, 0], kind: 'dish', speed: 0.18 }],
  };
}

function repair(): BuildingModel {
  const body = make((k) => {
    plinth(k, 4.4, 4.8);
    k.p(WALL).box(4, 2.2, 4.4, 0, 1.3, 0, { b: 0.14 });
    k.p(P.team).box(4.1, 0.34, 4.5, 0, 2.1, 0, { b: 0.05 });
    k.p({ c: 0x3f8f5a, m: 0.2, r: 0.5 }).ball(1.65, 0, 2.3, 0, 20, { from: 0, sy: 0.8 });
    k.p(P.steel).lathe(
      [
        [1.7, 0],
        [1.75, 0.08],
        [1.7, 0.18],
      ],
      20,
      0,
      2.28,
      0,
    );
    // Wrench sign
    k.at(0, 3.95, 0, { ry: Math.PI / 2 }, () => {
      k.p(P.steel).cyl(0.06, 0.06, 0.8, 0, -0.3, 0, 'y', 8);
      k.at(0, 0.6, 0, { rz: -0.6 }, () => {
        k.p(P.lamp).box(0.2, 1.2, 0.12, 0, 0, 0);
        k.prism(
          [
            [-0.32, 0],
            [-0.36, 0.4],
            [-0.14, 0.5],
            [-0.12, 0.22],
            [0.12, 0.22],
            [0.14, 0.5],
            [0.36, 0.4],
            [0.32, 0],
            [0, -0.16],
          ],
          0.14,
          0,
          0.6,
          0,
          { b: 0.02 },
        );
      });
    });
    gate(k, 2.04, 1.8, 1.6, 1);
    gate(k, -2.04, 1.8, 1.6, -1);
    windows(k, 2.22, 1.3, 0, 2, 1.4, 'z', 1);
    windows(k, -2.22, 1.3, 0, 2, 1.4, 'z', -1);
    chimney(k, -1.3, 2.3, -1.6, 1.7, 0.26);
  });
  return { body, height: 4.8, screen: [2.2, 1.95, 0], chimneys: [[-1.3, 4.1, -1.6]], lights: [], movers: [] };
}

/** Landing pad with service arms, placed on the repair centre's pad position. */
export const repairPad = () =>
  make((k) => {
    k.p(P.concreteDark).lathe(
      [
        [4.2, 0],
        [4.05, 0.1],
        [0, 0.1],
      ],
      16,
      0,
      0,
      0,
      { flat: true, edges: [0] },
    );
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      k.p(i % 2 ? P.hazard : P.dark).box(0.24, 0.04, 1.2, Math.cos(a) * 3.8, 0.11, Math.sin(a) * 3.8, { ry: -a, b: 0.01 });
      if (i % 4 === 0) k.p(P.glow).cyl(0.13, 0.13, 0.1, Math.cos(a) * 3.35, 0.14, Math.sin(a) * 3.35, 'y', 10);
    }
    k.p(P.glow).box(2.2, 0.03, 0.5, 0, 0.115, 0, { b: 0.01 }).box(0.5, 0.03, 2.2, 0, 0.118, 0, { b: 0.01 });
  });

function fort(): BuildingModel {
  const body = make((k) => {
    k.p(P.concreteDark).box(10.4, 0.7, 12, 0, 0.1, 0, { b: 0.14, tx: 0.97, tz: 0.97 });
    k.p(WALL).box(8.4, 3.4, 9.6, 0, 2.0, 0, { b: 0.2, tx: 0.94, tz: 0.95 });
    k.p(P.team).box(8.2, 0.5, 9.4, 0, 3.2, 0, { b: 0.08 });
    k.p(ROOF).box(7.2, 0.24, 8.4, 0, 3.78, 0, { b: 0.06 });
    // Battlements
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) k.p(WALL).box(0.5, 0.6, 0.8, s * 3.75, 4.05, (i - 3) * 1.12, { b: 0.07 });
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.p(WALL).box(0.8, 0.6, 0.5, (i - 2.5) * 1.15, 4.05, s * 4.35, { b: 0.07 });
    // Corner towers
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        k.p(WALL2).lathe(
          [
            [1.55, 0],
            [1.4, 0.5],
            [1.22, 4.6],
            [1.45, 5.0],
            [1.45, 5.5],
            [0, 5.5],
          ],
          8,
          sx * 3.7,
          0.2,
          sz * 4.4,
          { flat: true, edges: [2, 3] },
        );
        k.p(P.team).lathe(
          [
            [1.33, 3.4],
            [1.38, 3.45],
            [1.34, 4.1],
            [1.27, 4.15],
          ],
          8,
          sx * 3.7,
          0.2,
          sz * 4.4,
          { flat: true },
        );
        k.p(P.steel).cyl(0.12, 0.12, 2.6, sx * 3.7 + 1.3, 2.4, sz * 4.4, 'y', 8);
        k.p(WINDOW).box(0.1, 0.5, 0.18, sx * 3.7 + 1.28, 3.0, sz * 4.4 + 0.35, { b: 0.01 });
      }
    // Main gate shaped like a snarling grille
    for (const d of [1, -1] as const) {
      k.p(P.dark).box(0.7, 3.2, 4.4, d * 4.15, 1.9, 0, { b: 0.12 });
      k.p({ c: 0x08090a, m: 0.2, r: 0.8 }).box(0.72, 2.2, 3.2, d * 4.2, 1.5, 0, { b: 0.03 });
      for (let i = 0; i < 7; i++) k.p(P.steel).box(0.12, 2.1, 0.14, d * 4.55, 1.5, (i - 3) * 0.46, { b: 0.03 });
      for (const y of [0.9, 1.6, 2.3]) k.p(P.steel).box(0.1, 0.12, 3.1, d * 4.58, y, 0, { b: 0.02 });
      k.p(P.hazard).box(0.2, 0.28, 4.2, d * 4.5, 2.85, 0, { b: 0.04 });
      k.both((s) => k.p(P.glow).cyl(0.3, 0.3, 0.14, d * 4.58, 3.3, s * 1.3, 'x', 16));
    }
    // Command keep
    k.p(WALL).box(3.6, 2.2, 4.2, -0.6, 4.9, 0, { b: 0.18, tx: 0.88, tz: 0.88 });
    k.p(P.team).box(3.4, 0.36, 4.0, -0.6, 5.9, 0, { b: 0.06 });
    k.p(P.dark).box(0.2, 0.6, 3.0, 1.1, 5.2, 0, { b: 0.05 });
    k.p(WINDOW).box(0.1, 0.34, 2.7, 1.2, 5.2, 0, { b: 0.02 });
    k.p(P.gun).pipe(0.95, 0.8, 0.7, -0.6, 6.3, 0, 'y', 24);
    k.both((s) =>
      k.p(P.copper).tube(
        [
          [-1.6, 3.9, s * 2.4],
          [-2.4, 4.3, s * 2.4],
          [-2.4, 5.2, s * 1.4],
          [-1.9, 5.6, s * 0.9],
        ],
        0.16,
        10,
      ),
    );
    windows(k, 4.72, 1.9, 0, 4, 1.25, 'z', 1);
    windows(k, -4.72, 1.9, 0, 4, 1.25, 'z', -1);
    k.p(P.olive).box(1.2, 0.7, 1.0, 2.3, 4.25, -2.7).box(0.8, 0.5, 0.8, 2.2, 4.85, -2.7);
    vent(k, 2.3, 3.9, 2.6, 0.6);
  });
  const core = make((k) => {
    k.p(P.glow).ball(0.55, 0, 0, 0, 20);
    k.p(P.steel).lathe(
      [
        [0.7, -0.06],
        [0.78, 0],
        [0.7, 0.06],
      ],
      24,
      0,
      0,
      0,
      { rx: 0.5 },
    );
  });
  const dish = make((k) => {
    k.p(P.steel).cyl(0.1, 0.14, 1.2, 0, 0.6, 0, 'y', 10);
    k.at(0, 1.4, 0, { rz: -0.9 }, () => {
      k.p(P.bone).lathe(
        [
          [0, 0],
          [0.6, 0.12],
          [1.1, 0.45],
          [1.13, 0.5],
          [0.58, 0.2],
          [0, 0.08],
        ],
        20,
        0,
        0,
        0,
        { edges: [2] },
      );
      k.p(P.steel).cyl(0.03, 0.03, 0.8, 0, 0.5, 0, 'y', 6);
      k.p(P.glow).ball(0.08, 0, 0.92, 0, 10);
    });
  });
  return {
    body,
    height: 7.4,
    screen: [4.7, 2.85, 0],
    chimneys: [[-2.6, 4.2, 3.2]],
    lights: [[5.4, 1.6, 0]],
    gunsAt: [
      [-3.7, 5.75, -4.4],
      [3.7, 5.75, -4.4],
      [-3.7, 5.75, 4.4],
      [3.7, 5.75, 4.4],
    ],
    movers: [
      { geo: core, at: [-0.6, 6.9, 0], kind: 'core', speed: 1.2 },
      { geo: dish, at: [-2.4, 3.9, -2.8], kind: 'dish', speed: 0.5 },
      { geo: fan(0.56), at: [2.3, 4.1, 2.6], kind: 'fan', speed: 6 },
    ],
  };
}

export const buildBuildings = (): Record<BuildingKind, BuildingModel> => ({
  fort: fort(),
  robot: robot(),
  vehicle: vehicle(),
  heavy: heavy(),
  repair: repair(),
});

/** Steel truss bridge along X with length len and deck width w. */
export const bridgeModel = (len: number, w: number) =>
  make((k) => {
    const n = Math.round(len / 1.25),
      seg = len / n;
    for (let i = 0; i < n; i++)
      k.p(i % 2 ? P.dark : { c: 0x4a4e54, m: 0.7, r: 0.55 }).box(seg * 0.94, 0.16, w, (i - (n - 1) / 2) * seg, 0.14, 0, { b: 0.03 });
    k.p(P.gun)
      .box(len, 0.34, 0.3, 0, -0.12, w * 0.32)
      .box(len, 0.34, 0.3, 0, -0.12, -w * 0.32);
    k.both((s) => {
      const z = s * (w / 2 + 0.12);
      k.p(P.hazard).box(len, 0.14, 0.18, 0, 0.3, z, { b: 0.03 });
      k.p(P.steel).box(len * 0.86, 0.14, 0.14, 0, 1.35, z, { b: 0.03 });
      const m = 6;
      for (let i = 0; i <= m; i++) {
        const x = (i / m - 0.5) * len * 0.86;
        k.p(P.steel).box(0.13, 1.1, 0.13, x, 0.8, z, { b: 0.02 });
        if (i < m)
          k.p(P.copper).tube(
            [
              [x, i % 2 ? 0.3 : 1.3, z],
              [x + (len * 0.86) / m, i % 2 ? 1.3 : 0.3, z],
            ],
            0.045,
            6,
          );
      }
      for (const e of [-1, 1]) {
        k.p(P.concrete).box(1.3, 2.6, 0.9, e * (len / 2 - 0.3), -0.4, s * (w / 2 + 0.3), { b: 0.1, tx: 0.86, tz: 0.86 });
        k.p(P.lamp).ball(0.13, e * (len / 2 - 0.3), 1.02, s * (w / 2 + 0.3), 10);
      }
    });
    for (const x of [-len * 0.17, len * 0.17]) k.both((s) => k.p(P.concreteDark).cyl(0.4, 0.34, 3, x, -1.6, s * w * 0.32, 'y', 12));
  });
export const bridgeStub = (len: number, w: number) =>
  make((k) => {
    for (const e of [-1, 1]) {
      k.p(P.dark).at(e * (len / 2 - 0.9), 0.1, 0, { rz: e * 0.12 }, () => {
        k.box(1.6, 0.16, w * 0.9, 0, 0, 0, { b: 0.03 });
        k.p(P.gun)
          .box(2.0, 0.3, 0.26, -e * 0.4, -0.2, w * 0.3)
          .box(1.5, 0.3, 0.26, -e * 0.2, -0.2, -w * 0.3);
      });
      k.both((s) => k.p(P.concrete).box(1.3, 2.4, 0.9, e * (len / 2 - 0.3), -0.5, s * (w / 2 + 0.3), { b: 0.1, tx: 0.86, tz: 0.86 }));
    }
    for (const x of [-len * 0.17, len * 0.17]) k.both((s) => k.p(P.concreteDark).cyl(0.4, 0.3, 1.8, x, -2.1, s * w * 0.32, 'y', 12));
    k.p(P.steel).box(4.2, 0.14, w * 0.7, 0.6, -1.0, 0.3, { rz: 0.22, rx: 0.25, b: 0.03 });
  });

/** Rubble wall made of scrap, along X. */
export const barricadeModel = (len: number, seed: number) =>
  make((k) => {
    let s = seed * 9301 + 49297;
    const r = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
    const n = Math.round(len * 4.2);
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * len,
        y = r() * 1.2,
        z = (r() - 0.5) * 1.3 * (1.3 - y * 0.5),
        a = r();
      if (a < 0.45)
        k.p(r() < 0.5 ? P.concrete : P.concreteDark).box(0.7 + r() * 0.9, 0.5 + r() * 0.6, 0.6 + r() * 0.6, x, y + 0.2, z, {
          rx: r(),
          ry: r() * 6,
          rz: r(),
          b: 0.09,
          tx: 0.8,
        });
      else if (a < 0.7)
        k.p([P.olive, P.red, P.copper, P.steel][(r() * 4) | 0]).box(1.0 + r(), 0.07, 0.8 + r() * 0.5, x, y + 0.4, z, {
          rx: r() * 2 - 1,
          ry: r() * 6,
          rz: r() * 2 - 1,
          b: 0.02,
        });
      else if (a < 0.85)
        k.p(P.rubber).lathe(
          [
            [0.22, -0.13],
            [0.45, -0.13],
            [0.45, 0.13],
            [0.22, 0.13],
          ],
          14,
          x,
          y + 0.35,
          z,
          { rx: r() * 3, rz: r() * 3 },
        );
      else
        k.p(P.steel)
          .cyl(0.06, 0.06, 1.8, x, y + 0.7, z, 'y', 6)
          .box(0.02, 0.02, 0.02, x, y, z);
    }
    for (let i = 0; i < 3; i++) {
      const x = (i / 2 - 0.5) * len * 0.8;
      k.at(x, 0.9, 0.95 * (i % 2 ? 1 : -1), { ry: i, rz: 0.15 }, () => {
        k.p(P.gun).box(0.13, 1.9, 0.13, 0, 0, 0, { rx: 0.7 }).box(0.13, 1.9, 0.13, 0, 0, 0, { rx: -0.7 }).box(1.9, 0.13, 0.13, 0, 0, 0);
      });
    }
  });

/** Purely decorative wreckage and industrial scrap. */
export const props = (): BufferGeometry[] => [
  make((k) => {
    k.p(P.copper).pipe(0.7, 0.58, 3.4, 0, 0.45, 0, 'x', 18);
    k.p(P.steel).lathe(
      [
        [0.72, -0.1],
        [0.86, -0.08],
        [0.86, 0.08],
        [0.72, 0.1],
      ],
      18,
      0.9,
      0.45,
      0,
      { rz: Math.PI / 2 },
    );
  }),
  make((k) => {
    k.p(P.rubber)
      .lathe(
        [
          [0.25, -0.15],
          [0.5, -0.15],
          [0.5, 0.15],
          [0.25, 0.15],
        ],
        18,
        0,
        0.12,
        0,
      )
      .lathe(
        [
          [0.25, -0.15],
          [0.5, -0.15],
          [0.5, 0.15],
          [0.25, 0.15],
        ],
        18,
        0.12,
        0.4,
        0.05,
      )
      .lathe(
        [
          [0.25, -0.15],
          [0.5, -0.15],
          [0.5, 0.15],
          [0.25, 0.15],
        ],
        18,
        0.95,
        0.4,
        0.2,
        { rz: 1.3 },
      );
  }),
  make((k) => {
    for (const [x, z, c] of [
      [0, 0, P.red],
      [0.85, 0.15, P.olive],
      [0.35, 0.8, P.hazard],
    ] as const) {
      k.p(c).cyl(0.36, 0.36, 1.05, x, 0.5, z, 'y', 16, 0.03);
      k.p(P.steel)
        .lathe(
          [
            [0.37, 0],
            [0.385, 0.03],
            [0.37, 0.06],
          ],
          16,
          x,
          0.32,
          z,
        )
        .lathe(
          [
            [0.37, 0],
            [0.385, 0.03],
            [0.37, 0.06],
          ],
          16,
          x,
          0.68,
          z,
        );
    }
  }),
  make((k) => {
    k.p(P.olive)
      .box(1.1, 0.8, 1.1, 0, 0.36, 0)
      .box(0.8, 0.6, 0.8, 1.05, 0.26, 0.3, { ry: 0.4 })
      .box(0.7, 0.5, 0.7, 0.1, 1.0, 0.1, { ry: 0.3 });
    k.p(P.bone).box(1.14, 0.1, 0.2, 0, 0.36, 0, { b: 0.02 });
  }),
  // Half-buried giant robot head from some older war
  make((k) => {
    k.at(0, 0.6, 0, { rz: 0.35, rx: 0.25 }, () => {
      k.p(P.copper).box(2.6, 2.4, 2.4, 0, 0, 0, { b: 0.35, tx: 0.84, tz: 0.84 });
      k.p(P.dark).box(0.3, 0.7, 1.9, 1.2, 0.35, 0, { b: 0.08 });
      k.both((s) => k.p(P.gun).cyl(0.28, 0.28, 0.2, 1.38, 0.35, s * 0.5, 'x', 16));
      for (let i = 0; i < 6; i++) k.p(P.steel).box(0.16, 0.5, 0.2, 1.32, -0.55, (i - 2.5) * 0.3, { b: 0.03 });
      k.both((s) => k.p(P.steel).cyl(0.5, 0.5, 0.4, 0, 0.1, s * 1.25, 'z', 18));
    });
  }),
  make((k) => {
    k.p(P.steel).tube(
      [
        [0, 0, 0],
        [0.2, 3.4, 0.1],
      ],
      0.09,
      8,
    );
    k.p(P.dark).box(0.2, 0.12, 1.6, 0.2, 3.3, 0.1, { rx: 0.1 });
    k.p(P.gun).tube(
      [
        [0.2, 3.3, 0.8],
        [0.6, 1.4, 1.6],
        [1.0, 0.05, 1.9],
      ],
      0.025,
      5,
    );
    k.p(P.concrete).box(0.6, 0.3, 0.6, 0, 0.08, 0, { b: 0.06 });
  }),
  make((k) => {
    k.at(0, 0.3, 0, { rx: 0.22, rz: -0.12 }, () => {
      k.p(P.copper).prism(
        [
          [1.7, 0.2],
          [1.3, 0.7],
          [-1.5, 0.75],
          [-1.8, 0.4],
          [-1.6, 0],
          [1.4, -0.05],
        ],
        1.6,
        0,
        0,
        0,
        { b: 0.08 },
      );
      k.p(P.dark).cyl(0.6, 0.6, 0.3, -0.2, 0.85, 0, 'y', 16);
      k.p(P.gun).cyl(0.1, 0.09, 1.6, 0.9, 1.1, 0.2, 'x', 12);
      k.both((s) => {
        for (let i = 0; i < 4; i++) k.p(P.dark).cyl(0.34, 0.34, 0.3, -1.2 + i * 0.8, 0, s * 0.95, 'z', 14);
      });
    });
  }),
];
