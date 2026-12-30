import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataArrayTexture,
  DataTexture,
  FloatType,
  HalfFloatType,
  InstancedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  RedFormat,
  RenderTarget,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  UnsignedByteType,
  Vector4,
  CustomBlending,
  OneFactor,
  AddEquation,
  MaxEquation,
  InstancedBufferGeometry,
  DynamicDrawUsage,
  DataUtils,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  abs,
  attribute,
  clamp,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  min,
  mix,
  normalWorldGeometry,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  texture,
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  transformNormalToView,
  cameraPosition,
} from 'three/tsl';
import { N as MAPN, fbm, smooth, xz2uv, zoneMetric, type CompiledMap } from '../data/map';
import { TEAM_COLORS, NEUTRAL_COLOR, cloudShadow, type Biome, type N } from './materials';
import type { Sim } from '../sim/sim';

export const WATER_Y = -0.62;
const LAYERS = ['sandy_gravel_02', 'rocky_trail_02', 'cracked_red_ground', 'cliff_side', 'concrete_pavers_02'];
const MARGIN = 46;

async function loadImage(url: string): Promise<ImageData> {
  const img = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(img.width, img.height),
    g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  return g.getImageData(0, 0, img.width, img.height);
}

/** Packs per-layer images into texture arrays, to stay far below the sampled-texture limit. */
export async function loadGroundTextures(onProgress: (f: number) => void) {
  const base = import.meta.env.BASE_URL + 'tex/',
    S = 1024;
  const alb = new Uint8Array(S * S * 4 * LAYERS.length),
    nor = new Uint8Array(S * S * 4 * LAYERS.length);
  let done = 0;
  await Promise.all(
    LAYERS.flatMap((n, i) =>
      [
        ['a', alb],
        ['n', nor],
      ].map(async ([k, dst]) => {
        (dst as Uint8Array).set((await loadImage(`${base}${n}_${k}.jpg`)).data, i * S * S * 4);
        onProgress(++done / (LAYERS.length * 2));
      }),
    ),
  );
  const mk = (d: Uint8Array, srgb: boolean) => {
    const t = new DataArrayTexture(d as any, S, S, LAYERS.length);
    t.format = RGBAFormat;
    t.type = UnsignedByteType;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: mk(alb, true), normal: mk(nor, false) };
}

/** Persistent ground marks (tread trails, scorch, craters) accumulated in a texture covering the map. */
export class GroundMarks {
  readonly rt: RenderTarget;
  private scene = new Scene();
  private cam = new OrthographicCamera(0, MAPN, 0, -MAPN, -10, 10);
  private a: InstancedBufferAttribute;
  private b: InstancedBufferAttribute;
  private geo: InstancedBufferGeometry;
  private n = 0;
  private first = true;
  constructor(size: number, noise: Texture) {
    this.rt = new RenderTarget(size, size, { depthBuffer: false, type: UnsignedByteType, format: RGBAFormat });
    this.rt.texture.generateMipmaps = false;
    this.rt.texture.minFilter = LinearFilter;
    this.cam.up.set(0, 0, -1);
    this.cam.position.set(0, 5, 0);
    this.cam.lookAt(0, 0, 0);
    const g = new InstancedBufferGeometry(),
      q = new PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    this.a = new InstancedBufferAttribute(new Float32Array(512 * 4), 4);
    this.b = new InstancedBufferAttribute(new Float32Array(512 * 4), 4);
    this.a.setUsage(DynamicDrawUsage);
    this.b.setUsage(DynamicDrawUsage);
    g.setAttribute('ma', this.a);
    g.setAttribute('mb', this.b);
    g.instanceCount = 0;
    this.geo = g;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
    m.blending = CustomBlending;
    m.blendEquation = MaxEquation;
    m.blendSrc = OneFactor;
    m.blendDst = OneFactor;
    m.blendEquationAlpha = AddEquation;
    const ma: N = attribute('ma', 'vec4'),
      mb: N = attribute('mb', 'vec4');
    // ma: x, z, half length, half width. mb: angle, strength, kind (0 scorch, 1 track), seed
    m.positionNode = Fn(() => {
      const p: N = positionGeometry.xy.mul(2).mul(ma.zw),
        c = mb.x.cos(),
        s = mb.x.sin();
      return vec3(ma.x.add(p.x.mul(c)).sub(p.y.mul(s)), 0, ma.y.add(p.x.mul(s)).add(p.y.mul(c)));
    })();
    m.fragmentNode = Fn(() => {
      const u: N = uv().mul(2).sub(1),
        sd: N = varying(mb.w),
        k: N = varying(mb.z),
        st: N = varying(mb.y);
      const n: N = texture(noise, uv().mul(0.35).add(sd)).b;
      const r: N = length(u).add(n.sub(0.5).mul(0.9));
      const scorch: N = smoothstep(0.95, 0.1, r),
        crater: N = smoothstep(0.45, 0.2, r);
      const bar: N = smoothstep(0.35, 0.6, abs(fract(u.x.mul(2).add(sd.mul(7))).sub(0.5)).mul(2));
      const track: N = smoothstep(1, 0.75, abs(u.y))
        .mul(bar.mul(0.6).add(0.4))
        .mul(smoothstep(1, 0.8, abs(u.x)));
      return vec4(scorch.mul(st).mul(float(1).sub(k)), track.mul(st).mul(k), crater.mul(st).mul(float(1).sub(k)), 1);
    })();
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  add(x: number, z: number, hl: number, hw: number, angle: number, strength: number, kind: 0 | 1) {
    if (this.n >= 512 || x < 0 || z < 0 || x > MAPN || z > MAPN) return;
    this.a.setXYZW(this.n, x, z, hl, hw);
    this.b.setXYZW(this.n, angle, strength, kind, Math.random());
    this.n++;
  }
  flush(r: WebGPURenderer) {
    if (!this.n && !this.first) return;
    this.geo.instanceCount = this.n;
    this.a.needsUpdate = this.b.needsUpdate = true;
    this.n = 0;
    const prev = r.getRenderTarget(),
      ac = r.autoClear,
      cc = new Color();
    r.getClearColor(cc as any);
    const ca = r.getClearAlpha();
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 1);
    r.autoClear = this.first;
    r.render(this.scene, this.cam);
    r.autoClear = ac;
    r.setRenderTarget(prev);
    r.setClearColor(cc, ca);
    this.first = false;
  }
}

export class Terrain {
  readonly mesh: Mesh;
  readonly water: Mesh;
  readonly marks: GroundMarks;
  /** x: capture pulse colour intensity; one texel per zone. */
  private zoneTex: DataTexture;
  private hs = 241;
  private hgrid: Float32Array;

  constructor(
    readonly map: CompiledMap,
    tex: { albedo: DataArrayTexture; normal: DataArrayTexture },
    detail: Texture,
    waterTex: Texture,
    private biome: Biome,
    markSize: number,
  ) {
    // Height cache for fast unit placement.
    const hs = this.hs;
    this.hgrid = new Float32Array(hs * hs);
    for (let j = 0; j < hs; j++)
      for (let i = 0; i < hs; i++) this.hgrid[j * hs + i] = map.height((i / (hs - 1)) * MAPN, (j / (hs - 1)) * MAPN);
    this.marks = new GroundMarks(markSize, detail);
    this.zoneTex = new DataTexture(new Uint8Array(16 * 4) as any, 16, 1, RGBAFormat);
    this.zoneTex.minFilter = this.zoneTex.magFilter = NearestFilter;
    this.zoneTex.needsUpdate = true;
    const zmap = this.zoneMaps();
    this.mesh = new Mesh(this.geometry(), this.material(tex, detail, zmap));
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.water = this.makeWater(waterTex, detail);
  }

  heightAt(x: number, z: number): number {
    const s = (this.hs - 1) / MAPN,
      fx = Math.min(this.hs - 1.001, Math.max(0, x * s)),
      fz = Math.min(this.hs - 1.001, Math.max(0, z * s)),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      h = this.hgrid,
      w = this.hs;
    const a = h[j * w + i],
      b = h[j * w + i + 1],
      c = h[(j + 1) * w + i],
      d = h[(j + 1) * w + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  private geometry(): BufferGeometry {
    const cs: number[] = [];
    for (let k = 0; k < 16; k++) cs.push(-MARGIN * Math.pow(1 - k / 16, 1.6));
    const step = 0.4;
    for (let x = 0; x <= MAPN + 1e-6; x += step) cs.push(x);
    for (let k = 1; k <= 16; k++) cs.push(MAPN + MARGIN * Math.pow(k / 16, 1.6));
    const n = cs.length,
      pos = new Float32Array(n * n * 3),
      spl = new Float32Array(n * n * 4),
      ex = new Float32Array(n * n * 2);
    const { map } = this;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = cs[i],
          z = cs[j],
          k = j * n + i;
        const cd = map.cliffDist(x, z),
          wd = map.waterDist(x, z),
          h = map.height(x, z);
        // Push cliff faces sideways a little for overhangs and broken silhouettes.
        const face = smooth(-0.1, 0.7, -cd) * (1 - smooth(1.6, 3.4, -cd));
        const jx = (fbm(x * 0.7 + 3, z * 0.7, 3) - 0.5) * 1.5 * face,
          jz = (fbm(x * 0.7, z * 0.7 + 31, 3) - 0.5) * 1.5 * face;
        pos[k * 3] = x + jx;
        pos[k * 3 + 1] = h;
        pos[k * 3 + 2] = z + jz;
        const g = fbm(x * 0.09 + 40, z * 0.09, 4);
        spl[k * 4] = smooth(0.75, -0.25, cd); // rock
        spl[k * 4 + 1] = 1 - smooth(-0.6, 0.6, map.roadDist(x, z)); // road
        spl[k * 4 + 2] = Math.max(smooth(0.5, 0.72, g), smooth(3.4, 0.3, cd) * 0.9, smooth(3.2, 0.8, wd) * 0.75); // gravel
        spl[k * 4 + 3] = smooth(1.7, -0.3, wd); // wet
        ex[k * 2] = smooth(0.52, 0.68, fbm(x * 0.06 - 20, z * 0.06 + 13, 3)); // cracked earth
        let apron = 0;
        for (const q of map.def.zones)
          if (q.building) {
            const [u, v] = xz2uv(x, z),
              du = Math.abs(u - q.u - q.building.du),
              dv = Math.abs(v - q.v - q.building.dv),
              e = q.building.kind === 'fort' ? 2.4 : 1.7,
              hw = q.building.kind === 'fort' ? 5.6 : 3.8,
              hd = q.building.kind === 'fort' ? 4.8 : 3.2;
            apron = Math.max(apron, (1 - smooth(hw + e - 0.4, hw + e + 0.4, du)) * (1 - smooth(hd + e - 0.4, hd + e + 0.4, dv)));
          }
        ex[k * 2 + 1] = apron;
      }
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    let o = 0;
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i,
          b = a + 1,
          c = a + n,
          d = c + 1;
        if ((i + j) & 1) {
          idx[o++] = a;
          idx[o++] = c;
          idx[o++] = b;
          idx[o++] = b;
          idx[o++] = c;
          idx[o++] = d;
        } else {
          idx[o++] = a;
          idx[o++] = c;
          idx[o++] = d;
          idx[o++] = a;
          idx[o++] = d;
          idx[o++] = b;
        }
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSplat', new BufferAttribute(spl, 4));
    g.setAttribute('aExtra', new BufferAttribute(ex, 2));
    g.setIndex(new BufferAttribute(idx, 1));
    g.computeVertexNormals();
    return g;
  }

  /** Distance to the closest zone border (linear) and zone id (nearest). */
  private zoneMaps() {
    const S = 480,
      id = new Uint8Array(S * S * 4),
      D = new Float32Array(S * S),
      half = new Uint16Array(S * S);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) id[(j * S + i) * 4] = this.map.zoneAt(((i + 0.5) / S) * MAPN, ((j + 0.5) / S) * MAPN);
    // Analytic distance: difference of the two best zone metrics divided by its gradient. Smooth, unlike a cell-based field.
    const def = this.map.def,
      nz = def.zones.length,
      F = (a: number, b: number, x: number, z: number) => {
        const [u, v] = xz2uv(x, z);
        return zoneMetric(def, b, u, v) - zoneMetric(def, a, u, v);
      };
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const x = ((i + 0.5) / S) * MAPN,
          z = ((j + 0.5) / S) * MAPN,
          [u, v] = xz2uv(x, z);
        let a = 0,
          b = 0,
          da = 1e9,
          db = 1e9;
        for (let q = 0; q < nz; q++) {
          const d = zoneMetric(def, q, u, v);
          if (d < da) {
            b = a;
            db = da;
            a = q;
            da = d;
          } else if (d < db) {
            b = q;
            db = d;
          }
        }
        const e = 0.05,
          g = Math.hypot(F(a, b, x + e, z) - F(a, b, x - e, z), F(a, b, x, z + e) - F(a, b, x, z - e)) / (2 * e);
        D[j * S + i] = (db - da) / Math.max(0.2, g);
      }
    for (let k = 0; k < S * S; k++) half[k] = DataUtils.toHalfFloat(Math.min(60, D[k]));
    const t1 = new DataTexture(half as any, S, S, RedFormat, HalfFloatType);
    t1.minFilter = t1.magFilter = LinearFilter;
    t1.needsUpdate = true;
    const t2 = new DataTexture(id as any, S, S, RGBAFormat);
    t2.minFilter = t2.magFilter = NearestFilter;
    t2.needsUpdate = true;
    return { dist: t1, id: t2 };
  }

  private material(
    tex: { albedo: DataArrayTexture; normal: DataArrayTexture },
    detail: Texture,
    zm: { dist: Texture; id: Texture },
  ): MeshStandardNodeMaterial {
    const m = new MeshStandardNodeMaterial(),
      b = this.biome;
    const sp: N = varying(attribute('aSplat', 'vec4')),
      ex: N = varying(attribute('aExtra', 'vec2'));
    const P: N = positionWorld,
      xz: N = P.xz,
      ng: N = normalWorldGeometry;
    const A = (u: N, l: number): N => (texture(tex.albedo, u) as N).depth(l).rgb;
    const NN = (u: N, l: number): N => (texture(tex.normal, u) as N).depth(l); // r,g = normal, b = height
    const tint = (c: number[]) => vec3(c[0], c[1], c[2]);

    const macro: N = texture(detail, xz.mul(0.013)).b,
      macro2: N = texture(detail, xz.mul(0.041).add(0.3)).b;
    // Rotate the second sample to hide tiling.
    const rot = (u: N, s: number): N => vec2(u.x.mul(0.8).sub(u.y.mul(0.6)), u.x.mul(0.6).add(u.y.mul(0.8))).mul(s);
    const uS: N = xz.mul(0.11),
      uS2: N = rot(xz, 0.043),
      uG: N = rot(xz, 0.13),
      uC: N = xz.mul(0.1),
      uR: N = rot(xz, 0.0).add(vec2(xz.x.sub(xz.y), xz.x.add(xz.y)).mul(0.7071 * 0.16));

    const sand: N = mix(A(uS, 0), A(uS2, 0), 0.45).mul(tint(b.sand)),
      nS: N = NN(uS, 0);
    const grav: N = A(uG, 1).mul(tint(b.gravel)),
      nG: N = NN(uG, 1);
    const crk: N = A(uC, 2).mul(tint(b.cracked)),
      nC: N = NN(uC, 2);
    const road: N = A(uR, 4).mul(tint(b.road)),
      nR: N = NN(uR, 4);
    // Cliffs: two vertical projections
    const wx: N = pow(abs(ng.x), 3),
      wz: N = pow(abs(ng.z), 3),
      ws: N = wx.add(wz).add(0.0001),
      kx: N = wx.div(ws);
    const uX: N = vec2(P.z, P.y.negate()).mul(0.135),
      uZ: N = vec2(P.x, P.y.negate()).mul(0.135);
    const cl: N = mix(A(uZ, 3), A(uX, 3), kx).mul(tint(b.cliff)),
      nX: N = NN(uX, 3),
      nZ: N = NN(uZ, 3);

    // Height-aware blending keeps transitions crisp instead of foggy.
    const hb = (w: N, h: N, base: N): N => smoothstep(0.32, 0.68, w.add(h.sub(base).mul(0.55)).sub(0.0));
    const steep: N = smoothstep(0.86, 0.62, ng.y);
    const wC: N = hb(ex.x.mul(0.85), nC.b, nS.b),
      wG: N = hb(sp.z, nG.b, nS.b),
      road0: N = max(sp.y.mul(macro2.mul(1.15).add(0.32)), ex.y.mul(macro2.mul(0.5).add(0.78)));
    const wR: N = smoothstep(0.35, 0.6, clamp(road0, 0, 1).add(nR.b.sub(0.5).mul(0.35)).sub(nS.b.mul(0.12))).mul(float(1).sub(sp.w));
    const wK: N = max(steep.mul(smoothstep(0.02, 0.3, sp.x.add(steep.mul(0.3)))), 0);

    let c: N = mix(sand, crk, wC);
    c = mix(c, grav, wG);
    c = c.mul(mix(float(0.72), float(1.24), macro)).mul(mix(float(0.88), float(1.1), macro2));
    c = mix(c, road.mul(mix(float(0.75), float(1.1), macro2)), wR);
    c = mix(c, cl.mul(mix(float(0.78), float(1.15), macro2)).mul(mix(float(0.55), float(1), smoothstep(-1.5, 2.5, P.y))), wK);
    // Plateau tops catch bleached dust
    c = mix(c, c.mul(1.16), smoothstep(1.5, 3, P.y).mul(float(1).sub(wK)));
    const wet: N = sp.w.mul(smoothstep(0.55, -0.35, P.y));
    c = c.mul(mix(float(1), float(0.42), wet));

    // Persistent battle marks
    const mk: N = texture(this.marks.rt.texture, xz.div(MAPN)),
      inMap: N = step(0, xz.x).mul(step(0, xz.y)).mul(step(xz.x, MAPN)).mul(step(xz.y, MAPN));
    c = c.mul(float(1).sub(mk.g.mul(0.36).mul(inMap)));
    c = mix(c, vec3(0.028, 0.023, 0.02), clamp(mk.r.mul(0.86).add(mk.b.mul(0.1)), 0, 0.92).mul(inMap));

    // Territory: glowing dashed borders in the owner's colour, exactly like survey lines on a war map.
    const zuv: N = xz.div(MAPN),
      dist: N = texture(zm.dist, zuv).r,
      zid: N = texture(zm.id, zuv).r.mul(255).add(0.5).floor();
    const own: N = texture(this.zoneTex, vec2(zid.add(0.5).div(16), 0.5));
    const line: N = smoothstep(0.34, 0.27, dist).mul(smoothstep(0.1, 0.16, dist));
    const flat: N = float(1)
      .sub(wK)
      .mul(inMap)
      .mul(smoothstep(0.75, 0.2, sp.x))
      .mul(float(1).sub(wet));
    const wash: N = exp(dist.mul(-0.75))
      .mul(0.2)
      .add(own.a.mul(0.22).mul(sin(time.mul(9)).mul(0.5).add(0.5)))
      .mul(flat);
    c = mix(c, own.rgb.mul(dot(c, vec3(0.6))).mul(2.2), clamp(wash, 0, 0.6));
    m.emissiveNode = own.rgb.mul(line.mul(0.85).add(exp(dist.mul(-2.2)).mul(0.09))).mul(flat);

    m.colorNode = c.mul(cloudShadow(detail));
    m.roughnessNode = clamp(
      mix(mix(float(0.93), float(0.72), wR), float(0.88), wK)
        .sub(wet.mul(0.62))
        .add(nS.b.sub(0.5).mul(0.12)),
      0.12,
      1,
    );
    m.metalnessNode = float(0);
    // Tangent-space normals for planar projections, whiteout-blended in world space.
    const un = (t: N, s: number): N => t.rg.mul(2).sub(1).mul(s);
    let xy: N = mix(un(nS, 0.8), un(nC, 1.15), wC);
    xy = mix(xy, un(nG, 1.2), wG);
    xy = mix(xy, un(nR, 0.9), wR);
    const nFlat: N = normalize(vec3(ng.x.add(xy.x), ng.y, ng.z.sub(xy.y)));
    const cx: N = un(nX, 1.5),
      cz: N = un(nZ, 1.5);
    const nCl: N = normalize(ng.add(mix(vec3(cz.x, cz.y, 0), vec3(0, cx.y, cx.x), kx)));
    m.normalNode = transformNormalToView(normalize(mix(nFlat, nCl, wK) as N));
    return m;
  }

  private makeWater(wt: Texture, detail: Texture): Mesh {
    const S = 512,
      h = new Uint16Array(S * S);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) h[j * S + i] = DataUtils.toHalfFloat(this.heightAt(((i + 0.5) / S) * MAPN, ((j + 0.5) / S) * MAPN));
    const ht = new DataTexture(h as any, S, S, RedFormat, HalfFloatType);
    ht.minFilter = ht.magFilter = LinearFilter;
    ht.needsUpdate = true;
    const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false }),
      b = this.biome;
    const xz: N = positionWorld.xz,
      wob: N = texture(detail, xz.mul(0.09))
        .b.sub(0.5)
        .mul(0.5)
        .add(texture(detail, xz.mul(0.31)).b.sub(0.5).mul(0.22)),
      depth: N = max(
        float(WATER_Y)
          .sub(texture(ht, xz.div(MAPN)).r)
          .add(wob.mul(smoothstep(1.2, 0, float(WATER_Y).sub(texture(ht, xz.div(MAPN)).r)))),
        0,
      );
    const flow: N = (vec2(0.7071, -0.7071) as N).mul(time);
    const a: N = texture(wt, xz.mul(0.11).add(flow.mul(0.05))),
      a2: N = texture(wt, vec2(xz.y, xz.x).mul(0.23).sub(flow.yx.mul(0.075))),
      n2: N = a.rg.add(a2.rg).sub(1);
    const foamN: N = texture(wt, xz.mul(0.19).add(flow.mul(0.07)))
      .b.mul(0.6)
      .add(a2.b.mul(0.5));
    const edge: N = exp(depth.mul(-4.2)),
      waves: N = sin(depth.mul(13).sub(time.mul(1.7)).add(foamN.mul(5)))
        .mul(0.5)
        .add(0.5);
    const foam: N = clamp(smoothstep(0.7, 0.98, edge.mul(0.42).add(foamN.mul(0.55)).add(waves.mul(edge).mul(0.24))), 0, 1);
    const body: N = mix(uniform(new Color(b.waterShallow)), uniform(new Color(b.waterDeep)), float(1).sub(exp(depth.mul(-1.15))));
    m.colorNode = mix(body, vec3(0.93, 0.88, 0.78), foam.mul(0.85)).mul(cloudShadow(detail));
    m.roughnessNode = mix(float(0.09), float(0.7), foam);
    m.metalnessNode = float(0);
    m.normalNode = transformNormalToView(normalize(vec3(n2.x.mul(0.55), 1, n2.y.mul(0.55))));
    m.opacityNode = clamp(
      float(1)
        .sub(exp(depth.mul(-2.6)))
        .mul(0.9)
        .add(foam.mul(0.6)),
      0,
      0.96,
    ).mul(smoothstep(0, 0.06, depth));
    const g = new PlaneGeometry(MAPN, MAPN, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(MAPN / 2, WATER_Y, MAPN / 2);
    const mesh = new Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    return mesh;
  }

  /** Push zone ownership to the shader; `flash` fades out after a capture. */
  updateZones(sim: Sim, flash: Float32Array) {
    const d = this.zoneTex.image.data as Uint8Array,
      c = new Color();
    sim.zones.forEach((z, i) => {
      c.copy(z.owner < 0 ? NEUTRAL_COLOR : TEAM_COLORS[z.owner]);
      if (z.owner < 0) c.multiplyScalar(0.55);
      if (z.progress > 0 && Math.sin(sim.time * 14) > 0 && z.capTeam >= 0) c.copy(TEAM_COLORS[z.capTeam]);
      d[i * 4] = c.r * 255;
      d[i * 4 + 1] = c.g * 255;
      d[i * 4 + 2] = c.b * 255;
      d[i * 4 + 3] = Math.min(1, flash[i]) * 255;
    });
    this.zoneTex.needsUpdate = true;
  }
}
void FloatType;
void Vector4;
void min;
void cameraPosition;
