/** All unit models, built from the kit. Every robot has its own silhouette so armies stay readable from above. */
import type { BufferGeometry } from 'three/webgpu';
import type { UnitId } from '../data/units';
import { Kit, P, make, type Paint } from './kit';

type V3 = [number, number, number];

export interface BipedRig {
  kind: 'biped';
  hip: number;
  hipW: number;
  thigh: number;
  shin: number;
  head: V3;
  arm: V3;
  muzzle: V3;
  stride: number;
  bob: number;
  recoil: number;
  spin?: V3;
  parts: Record<'pelvis' | 'thigh' | 'shin' | 'torso' | 'head' | 'arm', BufferGeometry> & { spin?: BufferGeometry };
}
export interface TrackPath {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  r: number;
  z: number;
  w: number;
}
export interface VehicleRig {
  kind: 'vehicle';
  turret: V3;
  gun: V3;
  muzzles: V3[];
  recoil: number;
  hatch: V3;
  elevate?: number;
  wheels?: { at: V3[]; r: number };
  tracks?: TrackPath;
  exhaust: V3[];
  spin?: V3;
  height: number;
  parts: Record<'hull' | 'turret' | 'gun', BufferGeometry> & { wheel?: BufferGeometry; spin?: BufferGeometry };
}
export type Rig = BipedRig | VehicleRig;

const boot = (k: Kit, len: number, w: number, body: Paint) => {
  k.p(P.gun).cyl(0.065 * w, 0.065 * w, 0.2 * w, 0, 0, 0, 'z', 10);
  k.p(body).box(0.17 * w, len * 0.62, 0.17 * w, 0.02, -len * 0.42, 0, { tx: 0.8, tz: 0.8 });
  k.p(P.steel).cyl(0.035 * w, 0.035 * w, len * 0.5, -0.08 * w, -len * 0.45, 0, 'y', 6);
  k.p(P.dark).box(0.4 * w, 0.13 * w, 0.23 * w, 0.07 * w, -len + 0.065 * w, 0, { tx: 0.72, tz: 0.8 });
  k.p(P.rubber).box(0.42 * w, 0.045, 0.25 * w, 0.07 * w, -len + 0.022, 0, { b: 0.01 });
};
const thigh = (k: Kit, len: number, w: number) => {
  k.p(P.gun).ball(0.1 * w, 0, 0, 0, 10);
  k.p(P.team).box(0.2 * w, len * 0.7, 0.19 * w, 0.02, -len * 0.48, 0, { tx: 1.18, tz: 1.12 });
  k.p(P.steel).cyl(0.04 * w, 0.04 * w, len, 0, -len * 0.5, 0, 'y', 8);
};
const pelvis = (k: Kit, w: number) => {
  k.p(P.dark).box(0.26 * w, 0.18 * w, 0.42 * w, 0, 0.02, 0);
  k.p(P.hazard).box(0.05, 0.09 * w, 0.14 * w, 0.14 * w, 0.03, 0);
  k.p(P.steel).cyl(0.09 * w, 0.09 * w, 0.14, 0, 0.13 * w, 0, 'y', 10);
};
/** Two-handed weapon pose: shoulders at origin, weapon pointing +X. */
const arms = (k: Kit, reach: number, w: number, side: number) => {
  k.both((s) => {
    k.p(P.team).ball(0.15 * w, 0, 0.02, s * side, 12, { sy: 0.92 });
    k.p(P.steel).tube(
      [
        [0, 0, s * side],
        [0.12, -0.2 * w, s * (side + 0.03)],
        [reach * (s > 0 ? 0.55 : 1), -0.16 * w, s * 0.06],
      ],
      0.045 * w,
      7,
    );
    k.p(P.dark).box(0.12 * w, 0.11 * w, 0.12 * w, reach * (s > 0 ? 0.55 : 1), -0.16 * w, s * 0.06);
  });
};

const flea = (): BipedRig => ({
  kind: 'biped',
  hip: 0.95,
  hipW: 0.15,
  thigh: 0.46,
  shin: 0.5,
  head: [0.08, 0.42, 0],
  arm: [0.05, 0.22, 0],
  muzzle: [0.62, -0.13, 0.05],
  stride: 1.15,
  bob: 0.07,
  recoil: 0.05,
  parts: {
    pelvis: make((k) => pelvis(k, 0.72)),
    thigh: make((k) => thigh(k, 0.46, 0.66)),
    shin: make((k) => boot(k, 0.5, 0.72, P.steel)),
    torso: make((k) => {
      k.p(P.team).box(0.34, 0.32, 0.34, 0, 0.2, 0, { tx: 1.2, tz: 1.15, b: 0.07 });
      k.p(P.dark).box(0.16, 0.26, 0.3, -0.22, 0.22, 0);
      k.p(P.copper).cyl(0.05, 0.05, 0.3, -0.3, 0.26, 0.09, 'y', 8).cyl(0.05, 0.05, 0.3, -0.3, 0.26, -0.09, 'y', 8);
      k.p(P.steel).tube(
        [
          [-0.2, 0.36, 0.12],
          [-0.26, 0.95, 0.16],
        ],
        0.012,
        5,
      );
      k.p(P.glow).ball(0.035, -0.26, 0.97, 0.16, 8);
    }),
    head: make((k) => {
      k.p(P.bone).ball(0.21, 0, 0.1, 0, 16, { sy: 0.88 });
      k.p(P.dark).cyl(0.15, 0.13, 0.12, 0.16, 0.1, 0, 'x', 14);
      k.p(P.eye).cyl(0.1, 0.085, 0.05, 0.23, 0.1, 0, 'x', 12);
      k.both((s) =>
        k.p(P.team).at(-0.02, 0.2, s * 0.17, { rx: s * -0.5, rz: 0.35 }, () => k.box(0.1, 0.26, 0.035, 0, 0.08, 0, { tx: 0.4 })),
      );
    }),
    arm: make((k) => {
      arms(k, 0.32, 0.66, 0.21);
      k.p(P.gun).box(0.34, 0.09, 0.07, 0.3, -0.11, 0.05).cyl(0.025, 0.025, 0.2, 0.54, -0.1, 0.05, 'x', 8);
      k.p(P.dark).box(0.05, 0.14, 0.05, 0.3, -0.2, 0.05);
    }),
  },
});

const bolt = (): BipedRig => ({
  kind: 'biped',
  hip: 0.86,
  hipW: 0.18,
  thigh: 0.42,
  shin: 0.44,
  head: [0.02, 0.62, 0],
  arm: [0.02, 0.42, 0],
  muzzle: [0.98, -0.12, 0.06],
  stride: 1,
  bob: 0.055,
  recoil: 0.07,
  parts: {
    pelvis: make((k) => pelvis(k, 0.95)),
    thigh: make((k) => thigh(k, 0.42, 0.95)),
    shin: make((k) => boot(k, 0.44, 1, P.steel)),
    torso: make((k) => {
      k.p(P.team).box(0.42, 0.46, 0.52, 0, 0.3, 0, { tx: 1.12, tz: 1.16, b: 0.07 });
      k.p(P.bone).box(0.06, 0.2, 0.32, 0.235, 0.36, 0);
      k.p(P.dark).box(0.05, 0.06, 0.24, 0.27, 0.33, 0).box(0.05, 0.03, 0.24, 0.27, 0.41, 0);
      k.p(P.olive).box(0.24, 0.42, 0.42, -0.32, 0.34, 0, { b: 0.05 });
      k.p(P.steel).cyl(0.06, 0.06, 0.4, -0.32, 0.6, 0, 'z', 10);
      k.p(P.dark).tube(
        [
          [-0.36, 0.5, -0.14],
          [-0.38, 0.78, -0.14],
        ],
        0.035,
        7,
      );
      k.p(P.brass).rivets([0.24, 0.13, -0.2], [0.24, 0.13, 0.2], 4, 0.022);
    }),
    head: make((k) => {
      // Bucket helmet
      k.p(P.team).lathe(
        [
          [0, 0.3],
          [0.1, 0.295],
          [0.19, 0.24],
          [0.215, 0.13],
          [0.215, 0.02],
          [0.24, 0],
        ].reverse() as [number, number][],
        16,
        0,
        0,
        0,
        { edges: [0] },
      );
      k.p(P.dark).box(0.1, 0.13, 0.26, 0.17, 0.08, 0, { b: 0.03 });
      k.p(P.eye).box(0.03, 0.04, 0.19, 0.225, 0.1, 0, { b: 0.01 });
      k.p(P.steel).cyl(0.05, 0.05, 0.5, 0, 0.09, 0, 'z', 10);
      k.p(P.brass).box(0.3, 0.035, 0.045, 0, 0.3, 0, { b: 0.012 });
    }),
    arm: make((k) => {
      arms(k, 0.52, 0.92, 0.33);
      k.p(P.gun)
        .box(0.5, 0.12, 0.08, 0.38, -0.1, 0.06)
        .cyl(0.03, 0.03, 0.34, 0.78, -0.09, 0.06, 'x', 8)
        .pipe(0.042, 0.02, 0.1, 0.94, -0.09, 0.06);
      k.p(P.olive).box(0.17, 0.13, 0.07, 0.06, -0.12, 0.06);
      k.p(P.dark).box(0.07, 0.19, 0.05, 0.36, -0.23, 0.06, { rz: 0.2 }).box(0.16, 0.05, 0.05, 0.34, -0.01, 0.06);
    }),
  },
});

const sledge = (): BipedRig => ({
  kind: 'biped',
  hip: 0.88,
  hipW: 0.27,
  thigh: 0.42,
  shin: 0.47,
  head: [0.24, 0.72, 0],
  arm: [0.02, 0.5, 0],
  muzzle: [1.15, -0.24, 0.36],
  stride: 0.85,
  bob: 0.075,
  recoil: 0.05,
  spin: [0.55, -0.24, 0.36],
  parts: {
    pelvis: make((k) => pelvis(k, 1.35)),
    thigh: make((k) => thigh(k, 0.42, 1.45)),
    shin: make((k) => {
      boot(k, 0.47, 1.55, P.team);
      k.p(P.hazard).box(0.05, 0.1, 0.2, 0.17, -0.12, 0);
    }),
    torso: make((k) => {
      // Riveted boiler
      k.p(P.team).lathe(
        [
          [0, 0.02],
          [0.3, 0.02],
          [0.42, 0.14],
          [0.46, 0.4],
          [0.43, 0.66],
          [0.3, 0.82],
          [0, 0.86],
        ],
        18,
        0,
        0,
        0,
      );
      k.p(P.steel).lathe(
        [
          [0.47, 0.34],
          [0.49, 0.36],
          [0.49, 0.44],
          [0.47, 0.46],
        ],
        18,
        0,
        0,
        0,
        { edges: [0, 2] },
      );
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        k.p(P.brass).ball(0.028, Math.cos(a) * 0.49, 0.4, Math.sin(a) * 0.49, 6);
      }
      k.p(P.dark).cyl(0.17, 0.17, 0.08, 0.42, 0.3, 0, 'x', 14);
      k.p(P.fire).cyl(0.12, 0.12, 0.04, 0.46, 0.3, 0, 'x', 12);
      for (const z of [-0.07, 0, 0.07]) k.p(P.gun).box(0.05, 0.25, 0.025, 0.485, 0.3, z, { b: 0.006 });
      k.both((s) => {
        k.p(P.gun)
          .cyl(0.085, 0.085, 0.62, -0.36, 0.72, s * 0.2, 'y', 10)
          .pipe(0.11, 0.07, 0.14, -0.36, 1.06, s * 0.2, 'y');
      });
      k.p(P.olive).cyl(0.22, 0.22, 0.24, -0.5, 0.36, 0, 'x', 14);
      k.p(P.hazard).cyl(0.225, 0.225, 0.05, -0.5, 0.36, 0, 'x', 14);
    }),
    head: make((k) => {
      k.p(P.bone).ball(0.17, 0, 0.02, 0, 14, { from: 0 });
      k.p(P.dark).cyl(0.18, 0.18, 0.08, 0, 0, 0, 'y', 14);
      k.p(P.gun).box(0.12, 0.09, 0.26, 0.1, 0.05, 0);
      k.both((s) => k.p(P.eye).cyl(0.035, 0.035, 0.05, 0.165, 0.06, s * 0.07, 'x', 8));
    }),
    arm: make((k) => {
      k.both((s) => {
        k.p(P.team).ball(0.24, 0, 0.04, s * 0.52, 14, { sy: 0.9 });
        k.p(P.steel).cyl(0.255, 0.255, 0.05, 0, 0.02, s * 0.52, 'y', 14);
      });
      k.p(P.steel).tube(
        [
          [0, 0, -0.52],
          [0.16, -0.32, -0.5],
          [0.5, -0.24, -0.1],
          [0.55, -0.22, 0.3],
        ],
        0.075,
        8,
      );
      k.p(P.steel).tube(
        [
          [0, 0, 0.5],
          [0.06, -0.24, 0.44],
          [0.3, -0.24, 0.36],
        ],
        0.09,
        8,
      );
      k.p(P.gun).cyl(0.17, 0.17, 0.32, 0.38, -0.24, 0.36, 'x', 14);
      k.p(P.hazard).cyl(0.175, 0.175, 0.05, 0.5, -0.24, 0.36, 'x', 14);
      k.p(P.brass).tube(
        [
          [0.3, -0.36, 0.36],
          [0.05, -0.5, 0.2],
          [-0.3, -0.3, 0.05],
        ],
        0.05,
        7,
      );
    }),
    spin: make((k) => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.p(P.gun).cyl(0.034, 0.034, 0.62, 0.31, Math.cos(a) * 0.095, Math.sin(a) * 0.095, 'x', 7);
      }
      k.p(P.steel).cyl(0.14, 0.14, 0.05, 0.2, 0, 0, 'x', 14).cyl(0.14, 0.14, 0.05, 0.52, 0, 0, 'x', 14);
    }),
  },
});

const needle = (): BipedRig => ({
  kind: 'biped',
  hip: 0.98,
  hipW: 0.14,
  thigh: 0.48,
  shin: 0.5,
  head: [0.04, 0.7, 0],
  arm: [0.04, 0.5, 0],
  muzzle: [1.72, -0.06, 0.07],
  stride: 1,
  bob: 0.04,
  recoil: 0.2,
  parts: {
    pelvis: make((k) => pelvis(k, 0.72)),
    thigh: make((k) => thigh(k, 0.48, 0.72)),
    shin: make((k) => boot(k, 0.5, 0.78, P.dark)),
    torso: make((k) => {
      k.p(P.team).box(0.28, 0.55, 0.36, 0, 0.32, 0, { tx: 1.2, tz: 1.25, b: 0.06 });
      k.p(P.dark).box(0.08, 0.3, 0.2, 0.15, 0.32, 0);
      // Stiff metal cape
      k.p(P.olive).at(-0.2, 0.28, 0, { rz: -0.16 }, () => {
        k.box(0.05, 0.86, 0.5, 0, -0.06, 0, { tz: 0.8, b: 0.02 });
        k.p(P.team).box(0.055, 0.16, 0.42, -0.005, 0.22, 0, { b: 0.02 });
      });
      k.p(P.steel).tube(
        [
          [-0.14, 0.5, -0.15],
          [-0.18, 1.25, -0.2],
        ],
        0.012,
        5,
      );
    }),
    head: make((k) => {
      k.p(P.team).prism(
        [
          [-0.2, 0],
          [-0.17, 0.22],
          [0.02, 0.3],
          [0.2, 0.2],
          [0.17, 0.02],
        ],
        0.26,
        0,
        0,
        0,
        { b: 0.05 },
      );
      k.p(P.dark).cyl(0.085, 0.07, 0.18, 0.2, 0.12, 0.03, 'x', 12);
      k.p(P.glow).cyl(0.052, 0.052, 0.05, 0.285, 0.12, 0.03, 'x', 10);
    }),
    arm: make((k) => {
      arms(k, 0.62, 0.7, 0.25);
      k.p(P.gun)
        .box(0.56, 0.1, 0.07, 0.36, -0.07, 0.07)
        .cyl(0.026, 0.022, 0.95, 1.1, -0.06, 0.07, 'x', 8)
        .box(0.16, 0.075, 0.075, 1.6, -0.06, 0.07);
      k.p(P.bone).box(0.26, 0.13, 0.06, 0, -0.1, 0.07);
      k.p(P.dark).cyl(0.045, 0.045, 0.32, 0.38, 0.04, 0.07, 'x', 10);
      k.p(P.glow).cyl(0.036, 0.036, 0.03, 0.55, 0.04, 0.07, 'x', 8);
      k.p(P.steel)
        .tube(
          [
            [1.05, -0.08, 0.07],
            [0.8, -0.14, 0.12],
          ],
          0.014,
          5,
        )
        .tube(
          [
            [1.05, -0.08, 0.07],
            [0.8, -0.14, 0.02],
          ],
          0.014,
          5,
        );
    }),
  },
});

const fuse = (): BipedRig => ({
  kind: 'biped',
  hip: 0.86,
  hipW: 0.2,
  thigh: 0.42,
  shin: 0.44,
  head: [0.06, 0.62, -0.05],
  arm: [0, 0.46, 0],
  muzzle: [0.95, 0.3, 0.32],
  stride: 0.95,
  bob: 0.055,
  recoil: 0.16,
  parts: {
    pelvis: make((k) => pelvis(k, 1.02)),
    thigh: make((k) => thigh(k, 0.42, 1.05)),
    shin: make((k) => boot(k, 0.44, 1.12, P.bone)),
    torso: make((k) => {
      k.p(P.team).box(0.44, 0.48, 0.56, 0, 0.3, 0, { tx: 1.1, tz: 1.1, b: 0.08 });
      k.p(P.hazard).box(0.05, 0.1, 0.4, 0.24, 0.42, 0);
      k.p(P.dark).box(0.06, 0.16, 0.3, 0.24, 0.24, 0);
      k.p(P.dark).box(0.24, 0.5, 0.46, -0.34, 0.36, 0);
      for (const z of [-0.15, 0, 0.15]) {
        k.p(P.bone).cyl(0.062, 0.062, 0.5, -0.38, 0.62, z, 'y', 10);
        k.p(P.red).cyl(0.062, 0.012, 0.16, -0.38, 0.95, z, 'y', 10);
      }
    }),
    head: make((k) => {
      k.p(P.bone).box(0.32, 0.26, 0.32, 0, 0.13, 0, { tx: 0.82, tz: 0.82, b: 0.06 });
      k.p(P.team).box(0.34, 0.07, 0.34, 0, 0.25, 0, { b: 0.03 });
      k.both((s) => {
        k.p(P.gun).cyl(0.075, 0.075, 0.08, 0.17, 0.13, s * 0.078, 'x', 12);
        k.p(P.eye).cyl(0.05, 0.05, 0.03, 0.215, 0.13, s * 0.078, 'x', 10);
      });
      k.p(P.dark).cyl(0.05, 0.05, 0.38, 0, 0.12, 0, 'z', 8);
    }),
    arm: make((k) => {
      k.both((s) => k.p(P.team).ball(0.165, 0, 0.02, s * 0.36, 12));
      k.p(P.steel)
        .tube(
          [
            [0, 0, 0.36],
            [0.16, -0.2, 0.42],
            [0.32, 0.12, 0.34],
          ],
          0.05,
          7,
        )
        .tube(
          [
            [0, 0, -0.36],
            [0.22, -0.18, -0.3],
            [0.5, 0.14, 0.2],
          ],
          0.05,
          7,
        );
      k.p(P.olive).cyl(0.13, 0.13, 1.2, 0.12, 0.3, 0.32, 'x', 14);
      k.p(P.gun).pipe(0.165, 0.115, 0.2, 0.76, 0.3, 0.32).pipe(0.16, 0.1, 0.18, -0.52, 0.3, 0.32, 'x');
      k.p(P.hazard).cyl(0.135, 0.135, 0.07, 0.42, 0.3, 0.32, 'x', 14);
      k.p(P.dark).box(0.16, 0.12, 0.08, 0.3, 0.46, 0.32);
      k.p(P.red).cyl(0.085, 0.01, 0.2, 0.86, 0.3, 0.32, 'x', 12);
    }),
  },
});

const scorch = (): BipedRig => ({
  kind: 'biped',
  hip: 0.84,
  hipW: 0.21,
  thigh: 0.4,
  shin: 0.44,
  head: [0.08, 0.64, 0],
  arm: [0.02, 0.42, 0],
  muzzle: [1.1, -0.16, 0.1],
  stride: 0.95,
  bob: 0.06,
  recoil: 0.02,
  parts: {
    pelvis: make((k) => pelvis(k, 1.1)),
    thigh: make((k) => thigh(k, 0.4, 1.15)),
    shin: make((k) => boot(k, 0.44, 1.22, P.dark)),
    torso: make((k) => {
      k.p(P.team).box(0.46, 0.52, 0.6, 0, 0.3, 0, { tx: 1.06, tz: 1.1, b: 0.1 });
      k.p(P.dark).prism(
        [
          [-0.05, 0],
          [0.05, 0.04],
          [0.07, 0.4],
          [-0.05, 0.42],
        ],
        0.46,
        0.24,
        0.1,
        0,
        { b: 0.03 },
      );
      k.both((s) => {
        k.p(P.red)
          .cyl(0.155, 0.155, 0.56, -0.38, 0.4, s * 0.17, 'y', 14)
          .ball(0.155, -0.38, 0.68, s * 0.17, 14, { from: 0 });
        k.p(P.hazard).cyl(0.16, 0.16, 0.07, -0.38, 0.42, s * 0.17, 'y', 14);
        k.p(P.brass).cyl(0.04, 0.04, 0.12, -0.38, 0.86, s * 0.17, 'y', 8);
      });
    }),
    head: make((k) => {
      // Welding mask
      k.p(P.dark).ball(0.2, 0, 0.12, 0, 14);
      k.p(P.team).prism(
        [
          [-0.06, -0.08],
          [0.2, -0.12],
          [0.27, 0.1],
          [0.18, 0.32],
          [-0.06, 0.34],
        ],
        0.36,
        0,
        0,
        0,
        { b: 0.06 },
      );
      k.p(P.gun).box(0.06, 0.12, 0.26, 0.24, 0.13, 0);
      k.p(P.fire).box(0.03, 0.06, 0.2, 0.275, 0.13, 0, { b: 0.01 });
    }),
    arm: make((k) => {
      arms(k, 0.56, 1.05, 0.38);
      k.p(P.gun)
        .cyl(0.075, 0.075, 0.5, 0.42, -0.16, 0.1, 'x', 12)
        .cyl(0.035, 0.035, 0.36, 0.82, -0.16, 0.1, 'x', 8)
        .pipe(0.1, 0.07, 0.16, 1.02, -0.16, 0.1);
      k.p(P.red).cyl(0.065, 0.065, 0.28, 0.4, -0.31, 0.1, 'x', 10);
      k.p(P.brass).tube(
        [
          [0.2, -0.2, 0.12],
          [0, -0.42, 0.3],
          [-0.32, -0.1, 0.22],
        ],
        0.035,
        6,
      );
      k.p(P.fire).ball(0.035, 1.12, -0.08, 0.1, 8);
    }),
  },
});

const spanner = (): BipedRig => ({
  kind: 'biped',
  hip: 0.82,
  hipW: 0.19,
  thigh: 0.4,
  shin: 0.42,
  head: [0.05, 0.58, 0],
  arm: [0.02, 0.4, 0],
  muzzle: [0.75, -0.1, 0.36],
  stride: 1,
  bob: 0.06,
  recoil: 0.03,
  parts: {
    pelvis: make((k) => pelvis(k, 1)),
    thigh: make((k) => thigh(k, 0.4, 0.98)),
    shin: make((k) => boot(k, 0.42, 1.05, P.bone)),
    torso: make((k) => {
      k.p(P.hazard).box(0.44, 0.46, 0.54, 0, 0.28, 0, { tx: 1.05, tz: 1.05, b: 0.1 });
      k.p(P.team).box(0.46, 0.14, 0.56, 0, 0.44, 0, { b: 0.04 });
      k.p(P.dark).box(0.05, 0.12, 0.3, 0.24, 0.22, 0);
      k.p(P.red).box(0.26, 0.28, 0.56, -0.36, 0.3, 0);
      k.p(P.steel).tube(
        [
          [-0.36, 0.44, -0.12],
          [-0.36, 0.54, -0.12],
          [-0.36, 0.54, 0.12],
          [-0.36, 0.44, 0.12],
        ],
        0.025,
        6,
      );
      k.p(P.steel).tube(
        [
          [-0.36, 0.5, 0.3],
          [-0.36, 0.95, 0.3],
        ],
        0.03,
        6,
      );
      k.p(P.lamp).ball(0.06, -0.36, 1, 0.3, 10);
    }),
    head: make((k) => {
      k.p(P.bone).box(0.3, 0.22, 0.3, 0, 0.1, 0, { b: 0.06 });
      k.p(P.hazard).ball(0.2, 0, 0.18, 0, 16, { from: 0, sy: 0.85 }).cyl(0.255, 0.255, 0.035, 0.03, 0.185, 0, 'y', 16);
      k.both((s) => k.p(P.eye).cyl(0.045, 0.045, 0.04, 0.155, 0.1, s * 0.075, 'x', 10));
      k.p(P.lamp).cyl(0.045, 0.045, 0.06, 0.2, 0.27, 0, 'x', 10);
    }),
    arm: make((k) => {
      k.both((s) => k.p(P.team).ball(0.15, 0, 0.02, s * 0.36, 12));
      k.p(P.steel).tube(
        [
          [0, 0, 0.36],
          [0.1, -0.24, 0.4],
          [0.42, -0.12, 0.38],
        ],
        0.05,
        7,
      );
      k.p(P.gun).cyl(0.045, 0.03, 0.26, 0.55, -0.1, 0.36, 'x', 8);
      k.p(P.glow).ball(0.03, 0.7, -0.1, 0.36, 8);
      // Oversized spanner
      k.p(P.steel).tube(
        [
          [0, 0, -0.36],
          [0.16, -0.22, -0.42],
          [0.4, -0.1, -0.38],
        ],
        0.05,
        7,
      );
      k.at(0.42, 0.02, -0.38, { rz: 0.5 }, () => {
        k.p(P.steel).box(0.09, 0.78, 0.05, 0, 0.12, 0);
        k.prism(
          [
            [-0.15, 0],
            [-0.17, 0.2],
            [-0.06, 0.24],
            [-0.05, 0.12],
            [0.05, 0.12],
            [0.06, 0.24],
            [0.17, 0.2],
            [0.15, 0],
            [0, -0.08],
          ],
          0.07,
          0,
          0.5,
          0,
          { b: 0.015 },
        );
      });
    }),
  },
});

// -------------------------------------------------------------------------------------- vehicles

const hopper = (): VehicleRig => ({
  kind: 'vehicle',
  height: 2,
  turret: [-0.55, 1.28, 0],
  gun: [0.1, 0.2, 0],
  muzzles: [[1.05, 0.03, 0]],
  recoil: 0.06,
  hatch: [0.2, 0.86, 0],
  wheels: {
    at: [
      [1.05, 0.46, 0.84],
      [1.05, 0.46, -0.84],
      [-1.0, 0.46, 0.84],
      [-1.0, 0.46, -0.84],
    ],
    r: 0.46,
  },
  exhaust: [[-1.6, 0.75, 0.3]],
  parts: {
    hull: make((k) => {
      k.p(P.dark).box(2.9, 0.16, 0.95, 0, 0.5, 0);
      k.p(P.team).prism(
        [
          [1.62, 0.56],
          [1.55, 0.78],
          [0.75, 1.02],
          [0.5, 0.94],
          [-0.3, 0.9],
          [-0.3, 0.52],
          [1.4, 0.5],
        ],
        1.12,
        0,
        0,
        0,
        { b: 0.08 },
      );
      k.p(P.team).prism(
        [
          [-0.3, 0.52],
          [-0.3, 0.98],
          [-1.35, 1.02],
          [-1.6, 0.8],
          [-1.5, 0.52],
        ],
        1.2,
        0,
        0,
        0,
        { b: 0.08 },
      );
      k.p(P.hazard).box(0.1, 0.12, 1.3, 1.66, 0.52, 0);
      k.both((s) => {
        k.p(P.lamp).cyl(0.11, 0.11, 0.06, 1.56, 0.74, s * 0.34, 'x', 12);
        k.p(P.steel).tube(
          [
            [0.68, 0.98, s * 0.5],
            [0.3, 1.62, s * 0.46],
            [-0.42, 1.62, s * 0.46],
            [-0.62, 1.0, s * 0.54],
          ],
          0.045,
          8,
        );
        k.p(P.teamDark)
          .box(0.95, 0.07, 0.34, 1.05, 0.98, s * 0.78, { rz: -0.08 })
          .box(0.95, 0.07, 0.34, -1.0, 0.98, s * 0.78, { rz: 0.06 });
        k.p(P.steel)
          .tube(
            [
              [1.05, 0.5, s * 0.4],
              [1.05, 0.46, s * 0.8],
            ],
            0.06,
            8,
          )
          .tube(
            [
              [-1.0, 0.5, s * 0.4],
              [-1.0, 0.46, s * 0.8],
            ],
            0.06,
            8,
          );
      });
      k.p(P.steel)
        .tube(
          [
            [0.3, 1.62, -0.46],
            [0.3, 1.62, 0.46],
          ],
          0.045,
          8,
        )
        .tube(
          [
            [-0.42, 1.62, -0.46],
            [-0.42, 1.62, 0.46],
          ],
          0.045,
          8,
        );
      k.p(P.olive).box(0.42, 0.34, 0.5, -1.55, 1.05, -0.28).box(0.3, 0.4, 0.3, -1.55, 1.06, 0.3);
      k.p(P.glass).box(0.05, 0.3, 0.86, 0.62, 1.14, 0, { rz: 0.5, b: 0.01 });
      k.p(P.gun).tube(
        [
          [-1.3, 0.6, 0.3],
          [-1.62, 0.62, 0.3],
          [-1.66, 0.86, 0.3],
        ],
        0.05,
        7,
      );
    }),
    turret: make((k) => {
      k.p(P.steel).cyl(0.09, 0.09, 0.4, 0, 0.0, 0, 'y', 10).cyl(0.3, 0.3, 0.07, 0, -0.2, 0, 'y', 16);
      k.p(P.team).box(0.07, 0.42, 0.72, 0.22, 0.28, 0, { rz: -0.14, tz: 0.8 });
      k.p(P.dark).box(0.08, 0.14, 0.12, 0.235, 0.28, 0);
    }),
    gun: make((k) => {
      k.p(P.gun).box(0.55, 0.16, 0.13, 0.05, 0, 0).cyl(0.045, 0.045, 0.62, 0.62, 0.03, 0, 'x', 10).pipe(0.065, 0.035, 0.16, 0.95, 0.03, 0);
      k.p(P.brass).box(0.2, 0.2, 0.18, 0.02, -0.02, 0.17);
    }),
    wheel: make((k) => {
      k.p(P.rubber).lathe(
        [
          [0.24, -0.17],
          [0.42, -0.17],
          [0.46, -0.1],
          [0.46, 0.1],
          [0.42, 0.17],
          [0.24, 0.17],
        ],
        20,
        0,
        0,
        0,
        { rx: Math.PI / 2 },
      );
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        k.p(P.rubber).box(0.07, 0.05, 0.36, Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0, { rz: a + Math.PI / 2, b: 0.01 });
      }
      k.p(P.bone).cyl(0.26, 0.26, 0.24, 0, 0, 0, 'z', 14);
      k.p(P.dark).cyl(0.13, 0.13, 0.32, 0, 0, 0, 'z', 10);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        k.p(P.steel).cyl(0.03, 0.03, 0.28, Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0, 'z', 6);
      }
    }),
  },
});

const trackBody = (k: Kit, t: TrackPath, wheels: number, skirt: Paint, skirtLen = 0.86) => {
  k.both((s) => {
    for (let i = 0; i < wheels; i++) {
      const x = t.x0 + ((t.x1 - t.x0) * i) / (wheels - 1);
      k.p(P.dark).cyl(t.r * 0.82, t.r * 0.82, t.w * 0.82, x, t.y0 + t.r, s * t.z, 'z', 14);
      k.p(P.steel).cyl(t.r * 0.4, t.r * 0.4, t.w * 0.95, x, t.y0 + t.r, s * t.z, 'z', 10);
    }
    const len = (t.x1 - t.x0) * skirtLen,
      cx = (t.x0 + t.x1) / 2;
    k.p(skirt).prism(
      [
        [cx - len / 2 - 0.35, t.y1 + 0.02],
        [cx + len / 2 + 0.42, t.y1 + 0.02],
        [cx + len / 2 + 0.3, t.y1 - 0.24],
        [cx - len / 2 - 0.2, t.y1 - 0.24],
      ],
      0.09,
      0,
      0,
      s * (t.z + t.w / 2 + 0.03),
      { b: 0.025 },
    );
    k.p(skirt).box(len + 0.8, 0.07, t.w + 0.12, cx + 0.03, t.y1 + 0.08, s * t.z, { b: 0.025 });
    k.p(P.steel).rivets(
      [cx - len / 2, t.y1 - 0.1, s * (t.z + t.w / 2 + 0.08)],
      [cx + len / 2, t.y1 - 0.1, s * (t.z + t.w / 2 + 0.08)],
      6,
      0.03,
    );
  });
};

const bruiser = (): VehicleRig => {
  const tracks: TrackPath = { x0: -1.42, x1: 1.42, y0: 0.05, y1: 0.86, r: 0.38, z: 1.02, w: 0.5 };
  return {
    kind: 'vehicle',
    height: 2.2,
    turret: [-0.12, 1.22, 0],
    gun: [0.72, 0.26, 0],
    muzzles: [[1.95, 0, 0]],
    recoil: 0.34,
    hatch: [-0.25, 0.62, 0.3],
    tracks,
    exhaust: [
      [-1.95, 0.95, 0.4],
      [-1.95, 0.95, -0.4],
    ],
    parts: {
      hull: make((k) => {
        trackBody(k, tracks, 5, P.team);
        k.p(P.team).prism(
          [
            [1.95, 0.66],
            [1.6, 0.98],
            [0.9, 1.16],
            [-1.55, 1.16],
            [-1.95, 0.9],
            [-1.8, 0.4],
            [1.6, 0.32],
          ],
          1.56,
          0,
          0,
          0,
          { b: 0.08 },
        );
        k.p(P.dark).box(0.5, 0.1, 1.1, -1.35, 1.18, 0);
        for (let i = 0; i < 5; i++) k.p(P.gun).box(0.04, 0.06, 1.0, -1.53 + i * 0.09, 1.24, 0, { b: 0.01 });
        k.p(P.glass).box(0.06, 0.12, 0.42, 1.42, 1.06, 0.3, { rz: 0.8 });
        k.both((s) => {
          k.p(P.lamp).cyl(0.09, 0.09, 0.08, 1.78, 0.86, s * 0.55, 'x', 12);
          k.p(P.steel).tube(
            [
              [1.82, 0.5, s * 0.5],
              [2.02, 0.5, s * 0.5],
            ],
            0.07,
            8,
          );
          k.p(P.gun).tube(
            [
              [-1.7, 1.0, s * 0.4],
              [-1.98, 1.02, s * 0.4],
              [-2.02, 1.2, s * 0.4],
            ],
            0.075,
            8,
          );
        });
        k.p(P.olive).box(0.5, 0.2, 0.34, 0.95, 1.2, -0.54).box(0.4, 0.26, 0.3, -0.9, 1.3, 0.6);
        k.p(P.hazard).box(0.06, 0.16, 0.9, 1.86, 0.66, 0, { rz: 0.75 });
      }),
      turret: make((k) => {
        k.p(P.gun).cyl(0.72, 0.72, 0.12, 0, -0.04, 0, 'y', 22);
        k.p(P.team).prism(
          [
            [0.86, 0.02],
            [0.94, 0.24],
            [0.62, 0.54],
            [-0.62, 0.58],
            [-0.98, 0.36],
            [-0.9, 0.02],
          ],
          1.24,
          0,
          0,
          0,
          { b: 0.14, inset: 0.1 },
        );
        k.p(P.teamDark).box(0.44, 0.34, 1.02, -1.04, 0.28, 0, { tx: 0.9 });
        k.p(P.steel).cyl(0.26, 0.26, 0.08, -0.25, 0.6, 0.3, 'y', 16);
        k.p(P.dark).cyl(0.17, 0.17, 0.16, 0.2, 0.62, -0.32, 'y', 12);
        k.p(P.eye).box(0.05, 0.05, 0.16, 0.36, 0.65, -0.32, { b: 0.01 });
        k.p(P.steel).tube(
          [
            [-0.9, 0.5, -0.42],
            [-1.0, 1.35, -0.46],
          ],
          0.015,
          5,
        );
        k.both((s) => {
          for (let i = 0; i < 3; i++) k.p(P.dark).cyl(0.055, 0.055, 0.16, 0.4 - i * 0.14, 0.42, s * 0.66, 'x', 8);
        });
      }),
      gun: make((k) => {
        k.p(P.steel).box(0.34, 0.36, 0.5, 0.1, 0, 0, { b: 0.07 });
        k.p(P.gun).cyl(0.115, 0.1, 1.5, 0.95, 0, 0, 'x', 14).cyl(0.15, 0.15, 0.36, 1.05, 0, 0, 'x', 14).pipe(0.155, 0.08, 0.3, 1.8, 0, 0);
        k.p(P.hazard).cyl(0.108, 0.106, 0.09, 1.5, 0, 0, 'x', 14);
      }),
    },
  };
};

const anvil = (): VehicleRig => {
  const tracks: TrackPath = { x0: -1.95, x1: 1.95, y0: 0.05, y1: 1.1, r: 0.46, z: 1.36, w: 0.72 };
  return {
    kind: 'vehicle',
    height: 3,
    turret: [-0.25, 1.62, 0],
    gun: [1.0, 0.36, 0],
    muzzles: [
      [2.3, 0, 0.36],
      [2.3, 0, -0.36],
    ],
    recoil: 0.42,
    hatch: [-0.35, 0.92, 0.42],
    tracks,
    exhaust: [
      [-2.0, 2.3, 0.75],
      [-2.0, 2.3, -0.75],
    ],
    parts: {
      hull: make((k) => {
        trackBody(k, tracks, 6, P.team, 0.92);
        k.p(P.team).prism(
          [
            [2.55, 0.8],
            [2.2, 1.26],
            [1.2, 1.55],
            [-2.2, 1.55],
            [-2.6, 1.2],
            [-2.4, 0.5],
            [2.1, 0.42],
          ],
          2.1,
          0,
          0,
          0,
          { b: 0.1 },
        );
        k.p(P.dark).prism(
          [
            [2.62, 0.52],
            [2.9, 0.7],
            [2.62, 1.02],
            [2.45, 0.9],
          ],
          2.3,
          0,
          0,
          0,
          { b: 0.05 },
        );
        for (let i = -3; i <= 3; i++)
          k.p(P.hazard).prism(
            [
              [2.66, 0.55],
              [2.93, 0.71],
              [2.66, 1.0],
            ],
            0.13,
            0,
            0,
            i * 0.31,
            { b: 0.015 },
          );
        k.both((s) => {
          k.p(P.gun)
            .cyl(0.16, 0.16, 1.1, -2.0, 1.75, s * 0.75, 'y', 12)
            .pipe(0.21, 0.14, 0.24, -2.0, 2.3, s * 0.75, 'y');
          k.p(P.brass).cyl(0.17, 0.17, 0.06, -2.0, 1.95, s * 0.75, 'y', 12);
          k.p(P.lamp).cyl(0.12, 0.12, 0.08, 2.28, 1.14, s * 0.75, 'x', 12);
          k.p(P.olive).box(0.7, 0.3, 0.4, -0.9, 1.4, s * 1.36);
          for (let i = 0; i < 3; i++) k.p(P.teamDark).box(0.7, 0.56, 0.1, -1.0 + i * 0.95, 0.9, s * 1.78, { b: 0.04 });
        });
        k.p(P.dark).box(0.9, 0.12, 1.3, -1.35, 1.58, 0);
        for (let i = 0; i < 7; i++) k.p(P.gun).box(0.05, 0.08, 1.2, -1.7 + i * 0.12, 1.66, 0, { b: 0.01 });
      }),
      turret: make((k) => {
        k.p(P.gun).cyl(1.0, 1.0, 0.16, 0, -0.04, 0, 'y', 26);
        k.p(P.team).prism(
          [
            [1.2, 0.04],
            [1.3, 0.36],
            [0.85, 0.8],
            [-0.95, 0.86],
            [-1.5, 0.52],
            [-1.4, 0.04],
          ],
          1.9,
          0,
          0,
          0,
          { b: 0.2, inset: 0.13 },
        );
        k.p(P.bone).prism(
          [
            [1.0, 0.2],
            [1.36, 0.36],
            [0.95, 0.74],
          ],
          1.3,
          0,
          0,
          0,
          { b: 0.05 },
        );
        k.p(P.steel).cyl(0.34, 0.34, 0.1, -0.35, 0.89, 0.42, 'y', 18);
        k.p(P.dark).cyl(0.24, 0.24, 0.24, 0.05, 0.94, -0.46, 'y', 14);
        k.p(P.glow).box(0.05, 0.07, 0.24, 0.28, 0.97, -0.46, { b: 0.01 });
        k.both((s) => {
          k.p(P.teamDark).box(1.1, 0.46, 0.14, -0.1, 0.4, s * 1.02, { b: 0.05 });
          k.p(P.steel).rivets([-0.5, 0.52, s * 1.1], [0.3, 0.52, s * 1.1], 5, 0.04);
        });
        k.p(P.steel).tube(
          [
            [-1.2, 0.7, 0.6],
            [-1.35, 1.9, 0.65],
          ],
          0.02,
          5,
        );
      }),
      gun: make((k) => {
        k.p(P.steel).box(0.46, 0.5, 1.24, 0.05, 0, 0, { b: 0.1 });
        k.both((s) => {
          k.p(P.gun)
            .cyl(0.15, 0.125, 1.8, 1.1, 0, s * 0.36, 'x', 14)
            .cyl(0.19, 0.19, 0.5, 0.95, 0, s * 0.36, 'x', 14)
            .pipe(0.2, 0.1, 0.36, 2.12, 0, s * 0.36);
          k.p(P.hazard).cyl(0.14, 0.135, 0.1, 1.72, 0, s * 0.36, 'x', 14);
        });
      }),
    },
  };
};

const thumper = (): VehicleRig => {
  const tracks: TrackPath = { x0: -1.45, x1: 1.35, y0: 0.05, y1: 0.82, r: 0.36, z: 0.98, w: 0.46 };
  return {
    kind: 'vehicle',
    height: 2.8,
    turret: [-0.5, 1.2, 0],
    gun: [0.1, 0.55, 0],
    muzzles: [[2.7, 0, 0]],
    recoil: 0.6,
    hatch: [1.0, 0.95, 0.34],
    elevate: 0.62,
    tracks,
    exhaust: [[0.6, 1.3, -0.6]],
    parts: {
      hull: make((k) => {
        trackBody(k, tracks, 5, P.team);
        k.p(P.team).prism(
          [
            [1.85, 0.6],
            [1.6, 1.05],
            [0.75, 1.3],
            [0.55, 1.06],
            [-1.75, 1.06],
            [-1.9, 0.5],
            [1.55, 0.32],
          ],
          1.5,
          0,
          0,
          0,
          { b: 0.07 },
        );
        k.p(P.glass).box(0.06, 0.2, 0.9, 1.3, 1.17, 0, { rz: 0.95 });
        k.both((s) => {
          k.p(P.lamp).cyl(0.09, 0.09, 0.07, 1.72, 0.82, s * 0.5, 'x', 12);
          k.p(P.steel).tube(
            [
              [-1.7, 0.9, s * 0.62],
              [-2.2, 0.45, s * 0.7],
              [-2.35, 0.1, s * 0.7],
            ],
            0.075,
            8,
          );
          k.p(P.dark).box(0.1, 0.42, 0.5, -2.4, 0.22, s * 0.7, { rz: -0.35 });
        });
        k.p(P.olive).box(0.55, 0.3, 0.42, 0.2, 1.2, 0.5);
        for (let i = 0; i < 3; i++) {
          k.p(P.brass).cyl(0.1, 0.1, 0.34, -1.6, 1.28, -0.35 + i * 0.24, 'y', 10);
          k.p(P.red).cyl(0.1, 0.02, 0.16, -1.6, 1.53, -0.35 + i * 0.24, 'y', 10);
        }
      }),
      turret: make((k) => {
        k.p(P.gun).cyl(0.62, 0.62, 0.14, 0, -0.04, 0, 'y', 20);
        k.both((s) =>
          k.p(P.team).prism(
            [
              [-0.6, 0],
              [0.45, 0],
              [0.5, 0.35],
              [0.12, 0.85],
              [-0.12, 0.85],
              [-0.62, 0.35],
            ],
            0.2,
            0,
            0,
            s * 0.46,
            { b: 0.05 },
          ),
        );
        k.p(P.steel).cyl(0.17, 0.17, 1.2, 0.1, 0.55, 0, 'z', 14);
        k.p(P.teamDark).box(0.3, 0.36, 0.7, -0.45, 0.2, 0);
      }),
      gun: make((k) => {
        k.p(P.steel).box(0.95, 0.5, 0.52, -0.2, 0, 0, { b: 0.08 });
        k.p(P.gun).cyl(0.2, 0.17, 2.1, 1.35, 0, 0, 'x', 16).cyl(0.25, 0.25, 0.6, 0.72, 0, 0, 'x', 16).pipe(0.27, 0.13, 0.42, 2.5, 0, 0);
        k.p(P.hazard).cyl(0.182, 0.18, 0.12, 2.0, 0, 0, 'x', 16).cyl(0.186, 0.184, 0.12, 1.7, 0, 0, 'x', 16);
        k.both((s) => k.p(P.brass).cyl(0.06, 0.06, 1.2, 0.72, 0.27, s * 0.13, 'x', 10));
        k.p(P.dark).cyl(0.28, 0.28, 0.18, -0.72, 0, 0, 'x', 14);
      }),
    },
  };
};

const turretBase = (k: Kit, r: number) => {
  k.p(P.concrete).lathe(
    [
      [r + 0.25, 0],
      [r + 0.18, 0.28],
      [r, 0.4],
      [0, 0.4],
    ],
    8,
    0,
    0,
    0,
    { flat: true, edges: [1] },
  );
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    k.p(i % 2 ? P.hazard : P.dark).box(0.1, 0.12, r * 0.5, Math.cos(a) * (r + 0.13), 0.2, Math.sin(a) * (r + 0.13), { ry: -a, b: 0.02 });
  }
  k.p(P.team).cyl(r * 0.72, r * 0.62, 0.36, 0, 0.56, 0, 'y', 18);
  k.p(P.steel).cyl(r * 0.66, r * 0.66, 0.08, 0, 0.76, 0, 'y', 18);
};

const stinger = (): VehicleRig => ({
  kind: 'vehicle',
  height: 2.2,
  turret: [0, 0.82, 0],
  gun: [0.35, 0.5, 0],
  muzzles: [[1.15, 0, 0]],
  recoil: 0.05,
  hatch: [-0.3, 0.55, 0],
  exhaust: [],
  spin: [0.4, 0, 0],
  parts: {
    hull: make((k) => turretBase(k, 0.95)),
    turret: make((k) => {
      k.both((s) => {
        k.p(P.team).prism(
          [
            [-0.75, 0],
            [0.4, 0],
            [0.62, 0.3],
            [0.5, 0.95],
            [0.1, 1.02],
            [-0.7, 0.6],
          ],
          0.16,
          0,
          0,
          s * 0.46,
          { b: 0.04 },
        );
        k.p(P.olive).cyl(0.26, 0.26, 0.2, -0.3, 0.42, s * 0.66, 'z', 14);
      });
      k.p(P.dark).box(0.8, 0.16, 0.8, -0.2, 0.1, 0);
      k.p(P.steel).box(0.1, 0.5, 0.8, -0.66, 0.35, 0);
    }),
    gun: make((k) => {
      k.p(P.gun).cyl(0.2, 0.2, 0.6, 0.05, 0, 0, 'x', 16);
      k.p(P.hazard).cyl(0.21, 0.21, 0.08, 0.26, 0, 0, 'x', 16);
      k.p(P.steel).cyl(0.09, 0.09, 0.84, 0.05, 0, 0, 'z', 10);
      k.p(P.glow).box(0.06, 0.06, 0.1, 0.2, 0.24, 0);
    }),
    spin: make((k) => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        k.p(P.gun).cyl(0.04, 0.04, 0.82, 0.38, Math.cos(a) * 0.115, Math.sin(a) * 0.115, 'x', 7);
      }
      k.p(P.steel).cyl(0.17, 0.17, 0.06, 0.3, 0, 0, 'x', 14).cyl(0.17, 0.17, 0.06, 0.68, 0, 0, 'x', 14);
    }),
  },
});

const howler = (): VehicleRig => ({
  kind: 'vehicle',
  height: 2.4,
  turret: [0, 0.82, 0],
  gun: [0.75, 0.48, 0],
  muzzles: [[1.9, 0, 0]],
  recoil: 0.4,
  hatch: [-0.35, 0.85, 0.25],
  exhaust: [],
  parts: {
    hull: make((k) => turretBase(k, 1.12)),
    turret: make((k) => {
      k.p(P.team).lathe(
        [
          [1.0, 0],
          [1.02, 0.22],
          [0.86, 0.62],
          [0.5, 0.86],
          [0, 0.92],
        ],
        10,
        0,
        0,
        0,
        { flat: true, edges: [0] },
      );
      k.p(P.dark).box(0.5, 0.6, 0.62, 0.7, 0.42, 0, { b: 0.08 });
      k.p(P.steel).cyl(0.26, 0.26, 0.08, -0.35, 0.86, 0.25, 'y', 14);
      k.p(P.eye).box(0.08, 0.07, 0.2, 0.72, 0.78, -0.42, { b: 0.01 });
      k.p(P.steel).tube(
        [
          [-0.6, 0.6, -0.4],
          [-0.7, 1.4, -0.42],
        ],
        0.018,
        5,
      );
    }),
    gun: make((k) => {
      k.p(P.gun).cyl(0.2, 0.15, 1.6, 0.85, 0, 0, 'x', 16).cyl(0.24, 0.24, 0.4, 0.55, 0, 0, 'x', 16).pipe(0.23, 0.11, 0.36, 1.72, 0, 0);
      k.p(P.hazard).cyl(0.165, 0.16, 0.12, 1.3, 0, 0, 'x', 16);
    }),
  },
});

const BUILD: Record<UnitId, () => Rig> = {
  flea,
  bolt,
  sledge,
  needle,
  fuse,
  scorch,
  spanner,
  hopper,
  bruiser,
  anvil,
  thumper,
  stinger,
  howler,
};
export const buildRigs = (): Record<UnitId, Rig> =>
  Object.fromEntries(Object.entries(BUILD).map(([k, f]) => [k, f()])) as Record<UnitId, Rig>;

/** Shared small parts. */
export const buildCommon = () => ({
  link: make((k) => {
    k.p(P.gun).box(0.17, 0.06, 1, 0, 0, 0, { b: 0.012 });
    k.p(P.dark).box(0.05, 0.075, 0.92, 0, 0.055, 0, { b: 0.01 });
  }),
  driver: make((k) => {
    k.p(P.team).box(0.3, 0.34, 0.42, 0, 0, 0, { tx: 1.1, b: 0.07 });
    k.p(P.bone).ball(0.17, 0.02, 0.34, 0, 14, { sy: 0.95 });
    k.p(P.gun).cyl(0.18, 0.18, 0.09, 0.0, 0.42, 0, 'y', 14);
    k.both((s) => {
      k.p(P.dark).cyl(0.07, 0.07, 0.06, 0.15, 0.34, s * 0.065, 'x', 10);
      k.p(P.eye).cyl(0.045, 0.045, 0.03, 0.185, 0.34, s * 0.065, 'x', 8);
      k.p(P.steel).ball(0.075, 0, 0.34, s * 0.18, 8);
    });
  }),
  chunkA: make((k) => k.p(P.team).box(0.3, 0.1, 0.24, 0, 0, 0, { b: 0.03 })),
  chunkB: make((k) => {
    k.p(P.steel).cyl(0.07, 0.07, 0.36, 0, 0, 0, 'x', 8);
    k.p(P.dark).cyl(0.12, 0.12, 0.08, 0.1, 0, 0, 'x', 10);
  }),
  chunkC: make((k) => {
    k.p(P.bone).ball(0.15, 0, 0, 0, 10);
    k.p(P.dark).box(0.1, 0.1, 0.2, 0.1, 0, 0);
    k.p(P.eye).box(0.03, 0.03, 0.12, 0.155, 0, 0, { b: 0.005 });
  }),
  chunkR: make((k) => k.p(P.concreteDark).box(0.4, 0.3, 0.34, 0, 0, 0, { tx: 0.7, tz: 0.8, b: 0.06 })),
  rocket: make((k) => {
    k.p(P.bone).cyl(0.07, 0.07, 0.5, 0, 0, 0, 'x', 10);
    k.p(P.red).cyl(0.07, 0.01, 0.18, 0.33, 0, 0, 'x', 10);
    k.both((s) => k.p(P.dark).box(0.14, 0.02, 0.12, -0.2, 0, s * 0.09));
    k.p(P.fire).ball(0.07, -0.28, 0, 0, 8);
  }),
  shell: make((k) => {
    k.p({ c: 0xffc46a, m: 0, r: 0.4, e: 6 }).ball(0.12, 0, 0, 0, 8, { sy: 1 });
  }),
  bomb: make((k) => {
    k.p(P.gun).cyl(0.13, 0.13, 0.34, 0, 0, 0, 'x', 12);
    k.p(P.red).cyl(0.13, 0.02, 0.24, 0.29, 0, 0, 'x', 12);
    k.p(P.fire).ball(0.1, -0.2, 0, 0, 8);
  }),
  borderPost: make((k) => {
    k.p(P.dark).cyl(0.13, 0.1, 0.16, 0, 0.08, 0, 'y', 8);
    k.p(P.steel).cyl(0.045, 0.045, 0.4, 0, 0.3, 0, 'y', 8);
    k.p(P.glow).cyl(0.085, 0.085, 0.13, 0, 0.55, 0, 'y', 10);
    k.p(P.dark).cyl(0.1, 0.06, 0.05, 0, 0.64, 0, 'y', 8);
  }),
  flagPole: make((k) => {
    k.p(P.concrete).lathe(
      [
        [1.0, 0],
        [0.92, 0.16],
        [0.6, 0.24],
        [0, 0.24],
      ],
      8,
      0,
      0,
      0,
      { flat: true, edges: [1] },
    );
    k.p(P.team).lathe(
      [
        [0.5, 0.24],
        [0.44, 0.5],
        [0.2, 0.62],
        [0, 0.62],
      ],
      8,
      0,
      0,
      0,
      { flat: true, edges: [1] },
    );
    k.p(P.steel).cyl(0.07, 0.05, 4.4, 0, 2.7, 0, 'y', 10);
    k.p(P.brass).ball(0.12, 0, 4.95, 0, 12);
    k.p(P.glow).cyl(0.1, 0.1, 0.12, 0, 0.72, 0, 'y', 12);
  }),
  pad: make((k) => {
    k.p(P.concrete).lathe(
      [
        [1.5, 0],
        [1.4, 0.07],
        [0, 0.07],
      ],
      8,
      0,
      0,
      0,
      { flat: true, edges: [0] },
    );
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.39;
      k.p(P.hazard).box(0.5, 0.03, 0.12, Math.cos(a) * 1.1, 0.08, Math.sin(a) * 1.1, { ry: -a + Math.PI / 2, b: 0.008 });
      k.p(P.steel).ball(0.07, Math.cos(a + 0.39) * 1.15, 0.08, Math.sin(a + 0.39) * 1.15, 8);
    }
  }),
  fortGunBase: make((k) => {
    k.p(P.gun).cyl(0.62, 0.62, 0.14, 0, 0, 0, 'y', 18);
    k.p(P.team).prism(
      [
        [0.6, 0.05],
        [0.66, 0.4],
        [0.3, 0.72],
        [-0.6, 0.72],
        [-0.75, 0.05],
      ],
      0.95,
      0,
      0,
      0,
      { b: 0.12 },
    );
    k.p(P.eye).box(0.06, 0.06, 0.24, 0.5, 0.6, 0, { b: 0.01, rz: 0.7 });
  }),
  fortGunBarrel: make((k) =>
    k.both((s) => {
      k.p(P.gun)
        .cyl(0.1, 0.085, 1.2, 0.7, 0, s * 0.22, 'x', 12)
        .pipe(0.13, 0.07, 0.22, 1.3, 0, s * 0.22);
    }),
  ),
});
