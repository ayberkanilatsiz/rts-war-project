import {
  BackSide,
  Color,
  DataTexture,
  GreaterDepth,
  LinearMipmapLinearFilter,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PMREMGenerator,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  SphereGeometry,
  Vector3,
  Vector4,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Discard,
  Fn,
  abs,
  attribute,
  cameraPosition,
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  float,
  fract,
  max,
  mix,
  normalGeometry,
  normalView,
  normalWorld,
  normalize,
  positionGeometry,
  positionView,
  positionWorld,
  pow,
  screenCoordinate,
  select,
  sign,
  smoothstep,
  step,
  texture,
  time,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { instancePosition } from './batch';

/* TSL's TypeScript types lag behind its runtime, so shader graphs are deliberately loosely typed. */
export type N = any;

export interface Biome {
  sun: number;
  sunIntensity: number;
  sunDir: [number, number, number];
  sky: number;
  horizon: number;
  ground: number;
  fog: number;
  dust: number;
  envIntensity: number;
  sand: [number, number, number];
  gravel: [number, number, number];
  cracked: [number, number, number];
  cliff: [number, number, number];
  road: [number, number, number];
  waterDeep: number;
  waterShallow: number;
}

export const DESERT: Biome = {
  sun: 0xffd9a8,
  sunIntensity: 4.6,
  sunDir: [-0.62, 0.74, 0.34],
  sky: 0x5f8fb8,
  horizon: 0xf0b27a,
  ground: 0x8a5a38,
  fog: 0xc88a5c,
  dust: 0xb98454,
  envIntensity: 0.75,
  sand: [1.08, 0.98, 0.84],
  gravel: [1.12, 0.98, 0.86],
  cracked: [1.15, 0.92, 0.78],
  cliff: [1.1, 0.92, 0.82],
  road: [0.74, 0.72, 0.72],
  waterDeep: 0x0c3a40,
  waterShallow: 0x4c9384,
};

export const TEAM_COLORS = [new Color(0x1583ff), new Color(0xe5231b)];
export const NEUTRAL_COLOR = new Color(0x9a8f6d);

// ---------------------------------------------------------------------------------- textures

function tileNoise(size: number, period: number, seed: number): Float32Array {
  const g = new Float32Array(period * period);
  let s = seed;
  for (let i = 0; i < g.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    g[i] = ((s >>> 8) & 0xffff) / 65535;
  }
  const o = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * period,
        fy = (y / size) * period,
        xi = fx | 0,
        yi = fy | 0;
      let tx = fx - xi,
        ty = fy - yi;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const a = g[yi * period + xi],
        b = g[yi * period + ((xi + 1) % period)],
        c = g[((yi + 1) % period) * period + xi],
        d = g[((yi + 1) % period) * period + ((xi + 1) % period)];
      o[y * size + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  return o;
}
export function tileFbm(size: number, period: number, oct: number, seed: number): Float32Array {
  const o = new Float32Array(size * size);
  let a = 0.5,
    n = 0;
  for (let i = 0; i < oct; i++) {
    const t = tileNoise(size, period << i, seed + i * 977);
    for (let k = 0; k < o.length; k++) o[k] += t[k] * a;
    n += a;
    a *= 0.5;
  }
  for (let k = 0; k < o.length; k++) o[k] /= n;
  return o;
}
function dataTex(data: Uint8Array, size: number): DataTexture {
  const t = new DataTexture(data as any, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** R panel seams, G scratches, B grime clouds, A fine grain. Tileable. */
export function makeDetailTexture(size = 512): DataTexture {
  const px = new Uint8Array(size * size * 4);
  const grime = tileFbm(size, 5, 5, 11),
    grain = tileFbm(size, 48, 3, 77);
  let s = 1234;
  const r = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const seam = new Float32Array(size * size),
    scr = new Float32Array(size * size);
  const split = (x: number, y: number, w: number, h: number, d: number) => {
    if (d === 0 || (d < 3 && r() < 0.25)) {
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const e = Math.min(i, j, w - 1 - i, h - 1 - j);
          if (e < 2.2) seam[((y + j) % size) * size + ((x + i) % size)] = 1;
        }
      // corner rivets
      for (const [cx, cy] of [
        [9, 9],
        [w - 10, 9],
        [9, h - 10],
        [w - 10, h - 10],
      ])
        if (w > 50 && h > 50)
          for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 8) seam[(y + cy + j) * size + x + cx + i] = 0.55;
      return;
    }
    const f = 0.32 + r() * 0.36;
    if (w > h) {
      const a = (w * f) | 0;
      split(x, y, a, h, d - 1);
      split(x + a, y, w - a, h, d - 1);
    } else {
      const a = (h * f) | 0;
      split(x, y, w, a, d - 1);
      split(x, y + a, w, h - a, d - 1);
    }
  };
  split(0, 0, size, size, 4);
  for (let i = 0; i < 420; i++) {
    let x = r() * size,
      y = r() * size;
    const a = r() * 6.28,
      l = 6 + r() * r() * 90,
      v = 0.35 + r() * 0.65,
      c = Math.cos(a),
      sn = Math.sin(a);
    for (let t = 0; t < l; t++) {
      x += c;
      y += sn;
      scr[(((y | 0) + size) % size) * size + (((x | 0) + size) % size)] = v * (1 - t / l);
    }
  }
  for (let k = 0; k < size * size; k++) {
    px[k * 4] = seam[k] * 255;
    px[k * 4 + 1] = Math.min(255, scr[k] * 200 + grain[k] * 110);
    px[k * 4 + 2] = Math.min(255, Math.max(0, (grime[k] - 0.2) * 1.65 * 255));
    px[k * 4 + 3] = grain[k] * 255;
  }
  return dataTex(px, size);
}

/** Tileable water ripple normals (RG) and foam noise (B). */
export function makeWaterTexture(size = 256): DataTexture {
  const h = tileFbm(size, 6, 4, 5),
    f = tileFbm(size, 9, 4, 91),
    px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = y * size + x,
        dx = h[y * size + ((x + 1) % size)] - h[y * size + ((x + size - 1) % size)],
        dy = h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x];
      px[k * 4] = 127 + Math.max(-127, Math.min(127, dx * 2200));
      px[k * 4 + 1] = 127 + Math.max(-127, Math.min(127, dy * 2200));
      px[k * 4 + 2] = f[k] * 255;
      px[k * 4 + 3] = 255;
    }
  return dataTex(px, size);
}

/** 2x2 atlas of smoke puffs: RG = fake normal, B = heat core, A = density. */
export function makeSmokeTexture(size = 512): DataTexture {
  const px = new Uint8Array(size * size * 4),
    half = size / 2;
  for (let q = 0; q < 4; q++) {
    const n = tileFbm(half, 4, 5, 300 + q * 31),
      d = new Float32Array(half * half);
    for (let y = 0; y < half; y++)
      for (let x = 0; x < half; x++) {
        const u = (x / half) * 2 - 1,
          v = (y / half) * 2 - 1,
          r = Math.hypot(u, v) + (n[y * half + x] - 0.5) * 0.85;
        const edge = Math.max(0, 1 - Math.hypot(u, v));
        const t = Math.min(1, Math.max(0, (0.86 - r) / 0.62));
        d[y * half + x] = t * t * (3 - 2 * t) * Math.min(1, edge * 6) * (0.62 + n[y * half + x] * 0.6);
      }
    for (let y = 0; y < half; y++)
      for (let x = 0; x < half; x++) {
        const at = (i: number, j: number) => d[Math.min(half - 1, Math.max(0, j)) * half + Math.min(half - 1, Math.max(0, i))];
        const u = (x / half) * 2 - 1,
          v = (y / half) * 2 - 1,
          dx = (at(x + 2, y) - at(x - 2, y)) * 5 - u * 0.55,
          dy = (at(x, y + 2) - at(x, y - 2)) * 5 - v * 0.55;
        const k = ((y + (q >> 1) * half) * size + x + (q & 1) * half) * 4;
        px[k] = 127 - Math.max(-1, Math.min(1, dx)) * 127;
        px[k + 1] = 127 - Math.max(-1, Math.min(1, dy)) * 127;
        px[k + 2] = Math.min(255, Math.max(0, at(x, y) * 1.5 - 0.3) * 255);
        px[k + 3] = Math.min(255, at(x, y) * 255);
      }
  }
  const t = dataTex(px, size);
  t.wrapS = t.wrapT = 1001;
  return t;
}

// ------------------------------------------------------------------------------------- shaders

/** Slow cloud shadows drifting over the battlefield; shared by terrain and machines. */
export const cloudShadow = (detail: Texture): N => {
  const p = positionWorld.xz.mul(0.0075).add(vec2(time.mul(0.0035), time.mul(0.0018)));
  const n = texture(detail, p)
    .b.mul(0.65)
    .add(texture(detail, p.mul(2.3).add(0.37)).b.mul(0.35));
  return mix(float(0.62), float(1.06), smoothstep(0.3, 0.58, n));
};

/** Perturb the view normal from a scalar height using screen derivatives. */
export const bump = (h: N, k: N): N =>
  Fn(() => {
    const dpdx = dFdx(positionView),
      dpdy = dFdy(positionView),
      n = normalView;
    const r1 = cross(dpdy, n),
      r2 = cross(n, dpdx),
      det = dot(dpdx, r1);
    const grad = sign(det).mul(dFdx(h).mul(r1).add(dFdy(h).mul(r2)));
    return normalize(abs(det).mul(n).sub(grad.mul(k)));
  })();

export interface MechUniforms {
  a: { value: Vector4 };
  b: { value: Vector4 };
}

/**
 * One material for every machine and building.
 * Instance data iA = (team, damage, hit flash, power) and iB = (seed, highlight, heat, char).
 */
export function mechMaterial(
  detail: Texture,
  biome: Biome,
  instanced: boolean,
  own?: MechUniforms,
  scale = 0.38,
): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  if (instanced) m.positionNode = instancePosition();
  const aCol: N = attribute('aCol', 'vec4'),
    aMat: N = attribute('aMat', 'vec4');
  const iA: N = instanced ? attribute('iA', 'vec4') : own!.a,
    iB: N = instanced ? attribute('iB', 'vec4') : own!.b;
  const team: N = select(
    iA.x.lessThan(-0.5),
    uniform(NEUTRAL_COLOR),
    select(iA.x.lessThan(0.5), uniform(TEAM_COLORS[0]), uniform(TEAM_COLORS[1])),
  );
  const base: N = mix(aCol.rgb, aCol.rgb.mul(team), aCol.a);

  const p: N = positionGeometry.mul(scale).add(iB.x.mul(0.37)),
    w0: N = pow(abs(normalGeometry), vec3(4)),
    w: N = w0.div(w0.x.add(w0.y).add(w0.z));
  const d: N = texture(detail, p.zy).mul(w.x).add(texture(detail, p.xz).mul(w.y)).add(texture(detail, p.xy).mul(w.z)).toVar();

  const solid = float(1).sub(clamp(aMat.z, 0, 1));
  const paintable = smoothstep(0.05, 0.15, aMat.x).mul(solid);
  const wear: N = clamp(smoothstep(0.42, 0.8, aMat.w.mul(0.62).add(d.g.mul(0.62))).add(smoothstep(0.6, 0.85, d.g).mul(0.5)), 0, 1).mul(
    paintable,
  );
  const seam: N = d.r.mul(solid).mul(float(1).sub(aMat.w));
  const grime: N = smoothstep(0.42, 0.95, d.b).mul(solid);
  const dust: N = clamp(normalWorld.y.mul(0.5).add(d.b.mul(0.5)).sub(0.42), 0, 1)
    .mul(0.55)
    .mul(solid);

  const dmg: N = iA.y;
  const burnN: N = d.b.mul(0.7).add(d.a.mul(0.45));
  const soot: N = max(
    smoothstep(float(1.12).sub(dmg.mul(0.85)), float(1.3).sub(dmg.mul(0.85)), burnN.add(aMat.w.mul(0.1)).add(0.18)),
    iB.w,
  ).mul(solid);
  const ember: N = smoothstep(0.12, 0.45, soot)
    .mul(smoothstep(0.85, 0.5, soot))
    .mul(smoothstep(0.45, 0.9, dmg))
    .mul(d.a);

  let c: N = mix(base, vec3(0.56, 0.55, 0.53), wear.mul(0.75));
  c = c.mul(float(1).sub(seam.mul(0.5)));
  c = mix(c, vec3(0.055, 0.04, 0.03), grime.mul(0.42));
  c = mix(c, uniform(new Color(biome.dust)), dust);
  c = mix(c, vec3(0.018, 0.016, 0.015), soot.mul(0.93));
  m.colorNode = instanced ? c.mul(cloudShadow(detail)) : c;
  m.metalnessNode = mix(mix(aMat.x, float(1), wear.mul(0.85)), float(0.05), max(max(dust, grime.mul(0.35)), soot));
  m.roughnessNode = clamp(
    mix(aMat.y, float(0.3), wear.mul(0.7)).add(d.b.sub(0.5).mul(0.3)).add(dust.mul(0.3)).add(soot.mul(0.45)),
    0.08,
    1,
  );
  m.normalNode = bump(instanced ? d.r.mul(-0.03).add(d.a.mul(0.012)) : d.r.mul(-0.008).add(d.a.mul(0.0016)), solid);

  const glow: N = base
    .mul(aMat.z)
    .mul(iA.w)
    .mul(float(1).sub(aCol.a.mul(0.5)));
  const view: N = normalize(cameraPosition.sub(positionWorld)),
    rim: N = pow(float(1).sub(clamp(dot(normalWorld, view), 0, 1)), 2.5);
  m.emissiveNode = glow
    .add(vec3(1, 0.32, 0.05).mul(ember).mul(1.7))
    .add(vec3(1, 0.86, 0.62).mul(iA.z).mul(1.6))
    .add(mix(team, vec3(1), 0.35).mul(rim).mul(iB.y).mul(1.6))
    .add(vec3(1, 0.28, 0.04).mul(iB.z).mul(aMat.x).mul(2.5));
  return m;
}

/**
 * Hatched team-colour silhouette for units standing behind buildings and cliffs. Drawn before the units
 * themselves with an inverted depth test, so a machine never shows through its own hull.
 */
export function ghostMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ depthFunc: GreaterDepth, depthWrite: false }),
    iA: N = attribute('iA', 'vec4'),
    iB: N = attribute('iB', 'vec4'),
    p: N = instancePosition();
  m.positionNode = p.add(normalize((cameraPosition as N).sub(p)).mul(1.3)); // small bumps in the ground do not count as cover
  const team: N = select(iA.x.lessThan(-0.5), vec3(0.75, 0.68, 0.5), select(iA.x.lessThan(0.5), vec3(0.16, 0.5, 1), vec3(1, 0.16, 0.1))),
    hatch: N = fract(screenCoordinate.x.add(screenCoordinate.y).div(6));
  m.colorNode = Fn(() => {
    Discard(iB.w.greaterThan(0.5));
    return mix(team.mul(0.28), team.mul(0.95), step(0.5, hatch));
  })();
  m.fog = false;
  return m;
}

/** Image-based light from a small procedural sky, so metal has something to reflect. */
export function makeEnvironment(renderer: WebGPURenderer, b: Biome): Texture {
  const scene = new Scene(),
    sm = new MeshBasicNodeMaterial({ side: BackSide });
  const dir: N = normalize(positionWorld),
    y: N = dir.y,
    sun = uniform(new Vector3(...b.sunDir).normalize());
  const sky: N = mix(uniform(new Color(b.horizon)).mul(1.5), uniform(new Color(b.sky)), smoothstep(0.0, 0.5, y));
  const gr: N = mix(uniform(new Color(b.ground)).mul(0.75), uniform(new Color(b.ground)).mul(0.35), smoothstep(0, -0.8, y));
  const s: N = max(dot(dir, sun), 0);
  const clouds: N = smoothstep(
    0.35,
    0.8,
    dir.x
      .mul(5)
      .add(dir.z.mul(3))
      .sin()
      .mul(0.5)
      .add(0.5)
      .mul(dir.z.mul(7).sub(dir.y.mul(9)).sin().mul(0.5).add(0.5)),
  )
    .mul(smoothstep(0.05, 0.3, y))
    .mul(0.8);
  sm.colorNode = mix(gr, sky.add(clouds), smoothstep(-0.03, 0.03, y)).add(
    uniform(new Color(b.sun)).mul(pow(s, 900).mul(24).add(pow(s, 24).mul(1.4)).add(pow(s, 5).mul(0.5))),
  );
  scene.add(new Mesh(new SphereGeometry(10, 48, 32), sm));
  const pm = new PMREMGenerator(renderer),
    rt = pm.fromScene(scene, 0.015);
  return rt.texture;
}

export const v4 = (x: N, y: N, z: N, w: N): N => vec4(x, y, z, w);
