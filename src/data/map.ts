/**
 * Map definition and compilation.
 *
 * Maps are authored in (u, v) space: u points screen-right, v points towards the default camera.
 * Everything is point-symmetric around the centre, so only the southern half is authored and mirrored.
 */
import type { BuildingKind, UnitId } from './units';

export const N = 120;
const S2 = Math.SQRT1_2;
export const HALF_DIAG = (N / 2) * Math.SQRT2;

export const uv2xz = (u: number, v: number): [number, number] => [N / 2 + (u + v) * S2, N / 2 + (v - u) * S2];
export const xz2uv = (x: number, z: number): [number, number] => [(x - z) * S2, (x + z - N) * S2];

export const enum Cell {
  Ground = 0,
  Cliff = 1,
  Water = 2,
  Bridge = 3,
  Ford = 4,
}

export interface ZoneDef {
  name: string;
  u: number;
  v: number;
  building?: { kind: BuildingKind; du: number; dv: number; level: number };
  /** HQ team, if this is a home zone. */
  hq?: 0 | 1;
  /** Turret hardpoints relative to the flag. */
  pads: [number, number][];
}

interface Capsule {
  a: [number, number];
  b: [number, number];
  r: number;
}

export interface MapDef {
  id: string;
  name: string;
  planet: string;
  biome: 'desert';
  zones: ZoneDef[];
  cliffs: Capsule[];
  roads: [number, number][][];
  /** Bridges cross the river; angle is in uv space. */
  bridges: { u: number; v: number; len: number; w: number }[];
  barricades: { u: number; v: number; angle: number; len: number }[];
  neutrals: { type: UnitId; u: number; v: number; dir: number }[];
  start: { type: UnitId; du: number; dv: number }[];
  river: { center: (u: number) => number; half: (u: number) => number };
  island: { r: number };
}

const mirrorZone = (z: ZoneDef, name: string): ZoneDef => ({
  ...z,
  name,
  u: -z.u,
  v: -z.v,
  building: z.building ? { ...z.building, du: -z.building.du, dv: -z.building.dv } : undefined,
  hq: z.hq === 0 ? 1 : undefined,
  pads: z.pads.map(([a, b]) => [-a, -b] as [number, number]),
});
const mc = (c: Capsule): Capsule => ({ a: [-c.a[0], -c.a[1]], b: [-c.b[0], -c.b[1]], r: c.r });

function buildRustCanyon(): MapDef {
  const south: [ZoneDef, string][] = [
    [
      {
        name: 'Cobalt Yard',
        u: 0,
        v: 60,
        hq: 0,
        building: { kind: 'fort', du: 0, dv: 0, level: 2 },
        pads: [
          [-9.5, -6],
          [10, -7],
        ],
      },
      'Crimson Yard',
    ],
    [
      {
        name: "Scrapper's Row",
        u: -23,
        v: 37,
        building: { kind: 'robot', du: -5.5, dv: 3, level: 2 },
        pads: [
          [3, -6],
          [-4, -6],
        ],
      },
      'Tinker Row',
    ],
    [
      {
        name: 'Motor Pool',
        u: 23,
        v: 38,
        building: { kind: 'vehicle', du: 5.5, dv: 3, level: 2 },
        pads: [
          [-3, -6],
          [5, -6],
        ],
      },
      'Piston Alley',
    ],
    [
      {
        name: 'Oil Rest',
        u: 0,
        v: 29,
        building: { kind: 'repair', du: 0, dv: 6.5, level: 1 },
        pads: [
          [-5.5, -4.5],
          [6, -4],
        ],
      },
      'Grease Stop',
    ],
    [
      {
        name: 'West Smelter',
        u: -48,
        v: 20,
        building: { kind: 'robot', du: -1, dv: 6.5, level: 3 },
        pads: [
          [5, -5],
          [-5, -4],
        ],
      },
      'East Smelter',
    ],
    [
      {
        name: 'Gun Hill',
        u: 48,
        v: 19,
        building: { kind: 'heavy', du: 0, dv: 6.5, level: 2 },
        pads: [
          [-6, -4],
          [5, -5],
        ],
      },
      'Gun Ridge',
    ],
  ];
  const zones: ZoneDef[] = [];
  for (const [z, n] of south) zones.push(z, mirrorZone(z, n));
  zones.push({ name: 'The Crucible', u: 5.2, v: 0, building: { kind: 'vehicle', du: -7.4, dv: 0, level: 3 }, pads: [] });

  const cs: Capsule[] = [
    { a: [-22, 55], b: [-11, 48.5], r: 3.1 },
    { a: [11.5, 48], b: [21, 54.5], r: 3.1 },
    { a: [-12.5, 38], b: [-10, 27], r: 2.7 },
    { a: [12, 37], b: [10.5, 24], r: 2.7 },
    { a: [-37, 38], b: [-34.5, 24], r: 3 },
    { a: [36, 37], b: [34, 26], r: 3.2 },
    { a: [-29, 15.5], b: [-21, 14], r: 2.6 },
    { a: [20, 14], b: [28, 16.5], r: 2.6 },
    { a: [-62, 12], b: [-57, 14], r: 2.8 },
    { a: [58, 11], b: [62, 15], r: 2.8 },
  ];
  const roadsS: [number, number][][] = [
    [
      [0, 53],
      [0, 44],
      [0, 34],
      [-1, 22],
      [0, 10],
      [0, 4],
    ],
    [
      [0, 45],
      [-10, 43],
      [-20, 40.5],
      [-28, 34],
      [-31, 24],
      [-37, 14],
      [-38, 0],
    ],
    [
      [0, 45],
      [10, 43],
      [20, 41],
      [28, 34],
      [31, 24],
      [37, 15],
      [38, 0],
    ],
    [
      [-37, 14],
      [-43, 16],
      [-48, 18],
    ],
    [
      [37, 15],
      [43, 16],
      [48, 17],
    ],
  ];
  const mirR = roadsS.map((r) => r.map(([u, v]) => [-u, -v] as [number, number]));
  const neutralsS: MapDef['neutrals'] = [
    { type: 'hopper', u: 6, v: 40, dir: 0 },
    { type: 'bruiser', u: -43, v: 11.5, dir: 0.4 },
    { type: 'stinger', u: -9, v: 18, dir: 0 },
    { type: 'howler', u: 32.5, v: 9.5, dir: 0 },
    { type: 'hopper', u: -30, v: 41, dir: 0.8 },
  ];
  return {
    id: 'rust-canyon',
    name: 'Rust Canyon',
    planet: 'Ferrox IV',
    biome: 'desert',
    zones,
    cliffs: [...cs, ...cs.map(mc)],
    roads: [...roadsS, ...mirR],
    bridges: [
      { u: -38, v: 0, len: 15, w: 4.6 },
      { u: 38, v: 0, len: 15, w: 4.6 },
    ],
    barricades: [
      { u: -15.2, v: 20.8, angle: 0.9, len: 7.5 },
      { u: 15.2, v: -20.8, angle: 0.9, len: 7.5 },
      { u: 15.4, v: 19.6, angle: -0.75, len: 6.5 },
      { u: -15.4, v: -19.6, angle: -0.75, len: 6.5 },
    ],
    neutrals: [
      ...neutralsS,
      ...neutralsS.map((n) => ({ ...n, u: -n.u, v: -n.v, dir: n.dir + Math.PI })),
      { type: 'anvil', u: 9, v: 0, dir: 0 },
    ],
    start: [
      { type: 'bolt', du: -4, dv: -10 },
      { type: 'bolt', du: -2.5, dv: -11 },
      { type: 'bolt', du: -1, dv: -10 },
      { type: 'bolt', du: 4, dv: -10 },
      { type: 'bolt', du: 2.5, dv: -11 },
      { type: 'bolt', du: 1, dv: -10 },
      { type: 'flea', du: -7, dv: -11 },
      { type: 'flea', du: 7, dv: -11 },
      { type: 'spanner', du: 0, dv: -8.6 },
      { type: 'hopper', du: 9.5, dv: -3 },
    ],
    river: {
      center: (u) => 4.5 * Math.sin(u * 0.0785),
      half: (u) => 4.3 + 0.7 * Math.sin(u * 0.21) * Math.sin(u * 0.05),
    },
    island: { r: 11.5 },
  };
}

export const MAPS: MapDef[] = [buildRustCanyon()];

// ---------------------------------------------------------------------------------------------
// Noise (deterministic value noise, shared by terrain shape and collision)

const hash = (x: number, y: number) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function vnoise(x: number, y: number): number {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const fx = x - xi,
    fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx),
    sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi),
    b = hash(xi + 1, yi),
    c = hash(xi, yi + 1),
    d = hash(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export function fbm(x: number, y: number, oct = 4): number {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x, y);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 17.1;
    y = y * 2.03 - 9.7;
  }
  return s / n;
}
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax,
    dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

export interface CompiledMap {
  def: MapDef;
  cells: Uint8Array;
  /** Zone index per cell. */
  zone: Uint8Array;
  road: Float32Array;
  /** Negative inside cliffs, positive outside; in world units. */
  cliffDist: (x: number, z: number) => number;
  /** Negative inside deep water. */
  waterDist: (x: number, z: number) => number;
  fordMask: (x: number, z: number) => number;
  roadDist: (x: number, z: number) => number;
  zoneAt: (x: number, z: number) => number;
  /** World-space height of the ground surface. */
  height: (x: number, z: number) => number;
}

/** Symmetric noise so both armies get the exact same obstacles. */
const symNoise = (u: number, v: number, f: number, o = 3) => {
  const s = v > 0 || (v === 0 && u > 0) ? 1 : -1;
  return fbm(u * s * f + 50, v * s * f + 50, o);
};

/** Weighted distance used for the territory layout. The central zone is centred on the island, not on its flag. */
export function zoneMetric(def: MapDef, i: number, u: number, v: number): number {
  const q = def.zones[i],
    center = i === def.zones.length - 1;
  return Math.hypot(u - (center ? 0 : q.u), (v - q.v) * 1.12) + (q.hq !== undefined ? -3 : center ? -2 : 0);
}

export function compileMap(def: MapDef): CompiledMap {
  const R = def.island.r;

  const cliffDist = (x: number, z: number) => {
    const [u, v] = xz2uv(x, z);
    let d = 1e9;
    for (const c of def.cliffs) d = Math.min(d, segDist(u, v, c.a[0], c.a[1], c.b[0], c.b[1]) - c.r);
    d += (symNoise(u, v, 0.22) - 0.5) * 3.2;
    // Map rim
    const edge = Math.min(x, z, N - x, N - z);
    d = Math.min(d, edge - 2.6 + (symNoise(u, v, 0.16, 2) - 0.5) * 3);
    return d;
  };

  const waterDist = (x: number, z: number) => {
    const [u, v] = xz2uv(x, z);
    const n = (symNoise(u, v, 0.3, 2) - 0.5) * 1.5;
    const rc = Math.hypot(u, v);
    // Main channel, bent around the island in the middle.
    let d = Math.abs(v - def.river.center(u)) - def.river.half(u);
    const ring = Math.abs(rc - (R + 3.4)) - 3.1;
    if (rc < R + 3.4) d = ring;
    else d = Math.min(d, ring);
    return d + n;
  };

  const fordMask = (x: number, z: number) => {
    const [u, v] = xz2uv(x, z);
    const rc = Math.hypot(u, v);
    if (rc < R - 2 || rc > R + 11) return 0;
    return 1 - smooth(4.2, 6.2, Math.abs(u + (symNoise(u, v, 0.4, 1) - 0.5) * 1.5));
  };

  const roadDist = (x: number, z: number) => {
    const [u, v] = xz2uv(x, z);
    let d = 1e9;
    for (const r of def.roads)
      for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(u, v, r[i - 1][0], r[i - 1][1], r[i][0], r[i][1]));
    return d - 1.9;
  };

  const zoneAt = (x: number, z: number) => {
    const [u, v] = xz2uv(x, z);
    let best = 0,
      bd = 1e9;
    for (let i = 0; i < def.zones.length; i++) {
      const d = zoneMetric(def, i, u, v);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  };

  // Flat plateaus around buildings and flags keep models grounded.
  const flats: [number, number, number][] = [];
  for (const q of def.zones) {
    if (q.building) flats.push([...uv2xz(q.u + q.building.du, q.v + q.building.dv), q.building.kind === 'fort' ? 9 : 6.5]);
    flats.push([...uv2xz(q.u, q.v), 3.5]);
  }

  const height = (x: number, z: number) => {
    const [u, v] = xz2uv(x, z);
    let flat = 0;
    for (const [fx, fz, r] of flats) flat = Math.max(flat, 1 - smooth(r, r + 4, Math.hypot(x - fx, z - fz)));
    const rd = roadDist(x, z);
    const soft = 1 - Math.max(flat, 1 - smooth(-0.5, 2.5, rd) * 0.9);
    let h = ((fbm(x * 0.07, z * 0.07, 3) - 0.5) * 1.1 + (fbm(x * 0.33, z * 0.33, 2) - 0.5) * 0.22) * (0.15 + 0.85 * soft);

    const wd = waterDist(x, z);
    if (wd < 3) {
      const ford = fordMask(x, z);
      const bed = -2.9 + (fbm(x * 0.3, z * 0.3, 2) - 0.5) * 0.7;
      const k = 1 - smooth(-2.1, 1.1, wd);
      const target = bed + (-0.86 + (fbm(x * 0.6, z * 0.6, 2) - 0.5) * 0.18 - bed) * ford;
      h = h + (target - h) * k;
    }
    const cd = cliffDist(x, z);
    if (cd < 1.2) {
      const [cu, cv] = [u, v];
      const n1 = fbm(x * 0.16 + 9, z * 0.16, 4),
        n2 = fbm(x * 0.55, z * 0.55 + 4, 3);
      const edge = Math.min(x, z, N - x, N - z);
      const outside = Math.max(0, -edge);
      const inner = -cd;
      // Two-step mesa profile: steep face, ledge, second face.
      const step1 = smooth(-0.35, 0.75, inner) * (2.3 + n1 * 1.8);
      const step2 = smooth(1.3 + n2 * 0.7, 2.2 + n2 * 0.7, inner) * (1.0 + n1 * 2.6);
      const top = smooth(0.6, 3, inner) * ((n2 - 0.4) * 1.2);
      const rim = edge < 4 ? smooth(1, 14, outside + 2) * (6 + 16 * fbm(cu * 0.05, cv * 0.05, 3)) : 0;
      h = h * (1 - smooth(-0.2, 1, inner)) + step1 + step2 + top + rim;
    }
    return h;
  };

  const cells = new Uint8Array(N * N),
    zone = new Uint8Array(N * N),
    road = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i + 0.5,
        z = j + 0.5,
        k = j * N + i;
      let c = Cell.Ground;
      if (waterDist(x, z) < 0.1) c = fordMask(x, z) > 0.5 ? Cell.Ford : Cell.Water;
      if (cliffDist(x, z) < 0.35) c = Cell.Cliff;
      // Mirror instead of recomputing, so float rounding on the centre line cannot favour one side.
      cells[k] = k < (N * N) / 2 ? c : cells[N * N - 1 - k];
      zone[k] = zoneAt(x, z);
      road[k] = roadDist(x, z);
    }
  for (const b of def.bridges)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const [u, v] = xz2uv(i + 0.5, j + 0.5);
        const inU = Math.abs(u - b.u),
          inV = Math.abs(v - b.v);
        if (inU <= b.w / 2 + 0.35 && inV <= b.len / 2) {
          const k = j * N + i;
          if (cells[k] === Cell.Water) cells[k] = Cell.Bridge;
          else if (cells[k] === Cell.Cliff) cells[k] = Cell.Ground;
        }
      }
  return { def, cells, zone, road, cliffDist, waterDist, fordMask, roadDist, zoneAt, height };
}
