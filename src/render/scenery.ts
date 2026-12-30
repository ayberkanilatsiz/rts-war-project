/** Everything that decorates the map: rocks, dry grass, flags, border posts, scrap. */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  IcosahedronGeometry,
  Matrix4,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  Euler,
  type DataArrayTexture,
  type Scene,
  type Texture,
} from 'three/webgpu';
import {
  Fn,
  abs,
  attribute,
  atan,
  cos,
  float,
  fract,
  length,
  max,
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
  transformNormalToView,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  select,
  dot,
} from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Cell, N as MAPN, fbm, type CompiledMap } from '../data/map';
import { PartBatch, instancePosition } from './batch';
import { NEUTRAL_COLOR, TEAM_COLORS, cloudShadow, type Biome, type N } from './materials';
import type { Terrain } from './terrain';

const rng = (s: number) => () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function rockGeo(seed: number, detail: number): BufferGeometry {
  const g0 = new IcosahedronGeometry(1, detail);
  g0.deleteAttribute('uv');
  g0.deleteAttribute('normal');
  const g = mergeVertices(g0, 1e-3);
  const p = g.attributes.position as BufferAttribute,
    v = new Vector3(),
    r = rng(seed),
    planes = Array.from({ length: 9 }, () => ({ n: new Vector3(r() - 0.5, r() - 0.4, r() - 0.5).normalize(), d: 0.55 + r() * 0.3 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const q of planes) {
      const e = v.dot(q.n) - q.d;
      if (e > 0) v.addScaledVector(q.n, -e * 0.92);
    }
    const f = 1 + (fbm(v.x * 2.4 + seed * 9, v.y * 2.4 + v.z * 1.7, 3) - 0.5) * 0.35;
    p.setXYZ(i, v.x * f * 1.15, v.y * f * 0.82, v.z * f);
  }
  g.computeVertexNormals();
  return g;
}
function tuftGeo(seed: number): BufferGeometry {
  const r = rng(seed),
    pos: number[] = [],
    nor: number[] = [];
  for (let i = 0; i < 15; i++) {
    const a = r() * 6.28,
      l = 0.16 + r() * r() * 0.5,
      b = 0.08 + r() * 0.26,
      w = 0.012 + r() * 0.01,
      c = Math.cos(a),
      s = Math.sin(a),
      x = c * r() * 0.16,
      z = s * r() * 0.16,
      px = -s * w,
      pz = c * w,
      mx = x + c * b * 0.4,
      mz = z + s * b * 0.4,
      tx = x + c * b,
      tz = z + s * b;
    pos.push(
      x - px,
      0,
      z - pz,
      x + px,
      0,
      z + pz,
      mx + px * 0.7,
      l * 0.6,
      mz + pz * 0.7,
      x - px,
      0,
      z - pz,
      mx + px * 0.7,
      l * 0.6,
      mz + pz * 0.7,
      mx - px * 0.7,
      l * 0.6,
      mz - pz * 0.7,
      mx - px * 0.7,
      l * 0.6,
      mz - pz * 0.7,
      mx + px * 0.7,
      l * 0.6,
      mz + pz * 0.7,
      tx,
      l,
      tz,
    );
    for (let k = 0; k < 9; k++) nor.push(c * 0.35, 0.93, s * 0.35);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  return g;
}

export class Scenery {
  readonly flags: PartBatch;
  private posts: { m: Matrix4; zone: number }[] = [];
  private statics: PartBatch[] = [];
  constructor(
    scene: Scene,
    map: CompiledMap,
    terrain: Terrain,
    tex: { albedo: DataArrayTexture; normal: DataArrayTexture },
    detail: Texture,
    b: Biome,
    grass: number,
    props: { geo: BufferGeometry; mat: any }[],
  ) {
    const r = rng(77),
      m = new Matrix4(),
      q = new Quaternion(),
      e = new Euler(),
      P = new Vector3(),
      S = new Vector3(),
      cell = (x: number, z: number) => map.cells[Math.min(MAPN - 1, Math.max(0, z | 0)) * MAPN + Math.min(MAPN - 1, Math.max(0, x | 0))];
    const H = (x: number, z: number) => (x >= 0 && z >= 0 && x <= MAPN && z <= MAPN ? terrain.heightAt(x, z) : map.height(x, z));
    const nearBuilding = (x: number, z: number, d: number) =>
      map.def.zones.some((zd) => {
        const u = zd.u + (zd.building?.du ?? 0),
          v = zd.v + (zd.building?.dv ?? 0),
          bx = MAPN / 2 + (u + v) * Math.SQRT1_2,
          bz = MAPN / 2 + (v - u) * Math.SQRT1_2,
          fx = MAPN / 2 + (zd.u + zd.v) * Math.SQRT1_2,
          fz = MAPN / 2 + (zd.v - zd.u) * Math.SQRT1_2;
        return Math.hypot(x - bx, z - bz) < d || Math.hypot(x - fx, z - fz) < 3;
      });

    // Rocks
    const rm = new MeshStandardNodeMaterial();
    rm.positionNode = instancePosition();
    {
      const ng: N = normalWorldGeometry,
        W: N = positionWorld,
        w0: N = pow(abs(ng), vec3(3)),
        w: N = w0.div(dot(w0, vec3(1))),
        s = 0.2,
        A = (u: N): N => (texture(tex.albedo, u) as N).depth(3).rgb,
        NN = (u: N): N => (texture(tex.normal, u) as N).depth(3).rg.mul(2).sub(1).mul(1.2),
        sd: N = (varying(attribute('iB', 'vec4') as N) as N).x;
      let c: N = A(W.zy.mul(s))
        .mul(w.x)
        .add(A(W.xz.mul(s)).mul(w.y))
        .add(A(W.xy.mul(s)).mul(w.z))
        .mul(vec3(...b.cliff))
        .mul(sd.mul(0.35).add(0.75));
      c = mix(c, uniform(new Color(b.dust)), smoothstep(0.55, 1, ng.y).mul(0.45));
      rm.colorNode = c.mul(cloudShadow(detail));
      rm.roughnessNode = float(0.92);
      rm.metalnessNode = float(0);
      const nx: N = NN(W.zy.mul(s)),
        ny: N = NN(W.xz.mul(s)),
        nz: N = NN(W.xy.mul(s));
      rm.normalNode = transformNormalToView(
        normalize(
          ng
            .add(vec3(0, nx.y, nx.x).mul(w.x))
            .add(vec3(ny.x, 0, ny.y).mul(w.y))
            .add(vec3(nz.x, nz.y, 0).mul(w.z)),
        ) as N,
      );
    }
    const rocks = [1, 2, 3, 4].map((s) => new PartBatch(rockGeo(s, 3), rm, 500)),
      peb = [5, 6].map((s) => new PartBatch(rockGeo(s, 1), rm, 1600, false));
    const put = (batch: PartBatch, x: number, z: number, s: number, sink: number) => {
      q.setFromEuler(e.set((r() - 0.5) * 0.7, r() * 6.28, (r() - 0.5) * 0.7));
      m.compose(P.set(x, H(x, z) - sink * s, z), q, S.set(s * (0.8 + r() * 0.5), s * (0.7 + r() * 0.5), s * (0.8 + r() * 0.5)));
      batch.add(m, [0, 0, 0, 0], [r(), 0, 0, 0]);
    };
    for (let i = 0; i < 9000; i++) {
      const x = r() * 150 - 15,
        z = r() * 150 - 15,
        inside = x > 0 && z > 0 && x < MAPN && z < MAPN,
        cd = map.cliffDist(x, z),
        wd = inside ? map.waterDist(x, z) : 9;
      if (nearBuilding(x, z, 8)) continue;
      if (cd > -0.5 && cd < 0.25 && r() < 0.5) put(rocks[(r() * 4) | 0], x, z, 0.35 + r() * r() * 1.25, 0.25);
      else if (cd < -2.4 && r() < 0.1) put(rocks[(r() * 4) | 0], x, z, 0.6 + r() * r() * 2.2, 0.3);
      else if (inside && wd < 0.1 && wd > -1.4 && map.fordMask(x, z) < 0.1 && cell(x, z) === Cell.Water && r() < 0.6)
        put(rocks[(r() * 4) | 0], x, z, 0.25 + r() * r() * 0.8, 0.3);
      else if (inside && cd > 0.3 && wd > 0.3 && r() < 0.34) {
        const g = fbm(x * 0.09 + 40, z * 0.09, 4);
        if (g > 0.5 || cd < 2.5 || r() < 0.2) put(peb[(r() * 2) | 0], x, z, 0.05 + r() * r() * 0.2, 0.2);
      }
    }
    // Grass
    if (grass > 0) {
      const gm = new MeshStandardNodeMaterial({ side: DoubleSide }),
        h: N = (positionGeometry as N).y,
        ph: N = (attribute('iB', 'vec4') as N).x.mul(6.28),
        o: N = vec3(attribute('iM0', 'vec4').w, 0, attribute('iM2', 'vec4').w);
      const sway: N = sin(
        time
          .mul(1.9)
          .add(ph)
          .add((o as N).x.mul(0.35)),
      )
        .mul(0.6)
        .add(sin(time.mul(4.7).add(ph.mul(2))))
        .mul(0.055)
        .mul(h.mul(h).mul(3));
      gm.positionNode = instancePosition((positionGeometry as N).add(vec3(sway, 0, sway.mul(-0.6))));
      const vh: N = varying(h),
        sd: N = varying(attribute('iB', 'vec4') as N);
      gm.colorNode = mix(
        vec3(0.24, 0.15, 0.07),
        mix(mix(vec3(0.5, 0.35, 0.16), vec3(0.62, 0.48, 0.26), sd.x), vec3(0.3, 0.33, 0.13), sd.y),
        smoothstep(0, 0.45, vh),
      ).mul(cloudShadow(detail));
      gm.roughnessNode = float(0.85);
      gm.metalnessNode = float(0);
      const ts = [1, 2, 3].map((s) => new PartBatch(tuftGeo(s), gm, 3200, false));
      let n = Math.round(9000 * grass);
      for (let i = 0; i < 60000 && n > 0; i++) {
        const x = r() * MAPN,
          z = r() * MAPN,
          k = fbm(x * 0.11 + 7, z * 0.11 - 3, 3),
          wd = map.waterDist(x, z),
          cd = map.cliffDist(x, z);
        if (cd < 0.6 && cd > -2.6) continue;
        if (wd < 0.5 || map.roadDist(x, z) < 0.5 || nearBuilding(x, z, 7.5)) continue;
        const near = Math.max(0, 1 - Math.abs(wd - 2) / 3),
          p = Math.max(0, (k - 0.5) * 4) + near * 0.8;
        if (r() > p) continue;
        if (
          map.def.zones.some((zd) =>
            zd.pads.some(([a, c]) => {
              const u = zd.u + a,
                v = zd.v + c;
              return Math.hypot(x - MAPN / 2 - (u + v) * Math.SQRT1_2, z - MAPN / 2 - (v - u) * Math.SQRT1_2) < 1.8;
            }),
          )
        )
          continue;
        const s = 0.7 + r() * 0.8;
        q.setFromEuler(e.set(0, r() * 6.28, 0));
        m.compose(P.set(x, H(x, z) - 0.03, z), q, S.set(s, s, s));
        ts[(r() * 3) | 0].add(m, [0, 0, 0, 0], [r(), Math.min(1, near * 1.2) * (0.5 + r() * 0.5), 0, 0]);
        n--;
      }
      for (const t of ts) t.mesh.renderOrder = 3;
      this.statics.push(...ts);
    }
    this.statics.push(...rocks, ...peb);

    // Scrap props sit on blocked cells only, so nothing walks through them
    const pb = props.map((p) => new PartBatch(p.geo, p.mat, 24));
    let k = 0;
    for (let i = 0; i < 9000 && k < 64; i++) {
      const x = 5 + r() * (MAPN - 10),
        z = 5 + r() * (MAPN - 10),
        cd = map.cliffDist(x, z);
      if (cell(x, z) !== Cell.Cliff || cd < -0.15 || nearBuilding(x, z, 9) || map.waterDist(x, z) < 0.6) continue;
      const t = k % props.length;
      if (t === 4 && k > 14) {
        k++;
        continue;
      }
      q.setFromEuler(e.set((r() - 0.5) * 0.15, r() * 6.28, (r() - 0.5) * 0.15));
      m.compose(P.set(x, H(x, z) - 0.08, z), q, S.setScalar(t === 4 ? 0.85 : 0.75 + r() * 0.3));
      pb[t].add(m, [-1, 0.12, 0, 0], [r(), 0, 0, 0.12 + r() * 0.2]);
      k++;
    }
    this.statics.push(...pb);
    for (const s of this.statics) {
      s.flush(true);
      scene.add(s.mesh);
    }

    // Territory markers along the borders
    const taken: [number, number, number][] = [];
    for (let j = 3; j < MAPN - 3; j++)
      for (let i = 3; i < MAPN - 3; i++) {
        const c = j * MAPN + i,
          a = map.zone[c];
        if (
          map.cells[c] !== Cell.Ground ||
          map.cliffDist(i + 0.5, j + 0.5) < 0.9 ||
          map.waterDist(i + 0.5, j + 0.5) < 0.9 ||
          map.roadDist(i + 0.5, j + 0.5) < 0.2
        )
          continue;
        if (map.zone[c + 2] === a && map.zone[c - 2] === a && map.zone[c + MAPN * 2] === a && map.zone[c - MAPN * 2] === a) continue;
        if (map.zone[c + 1] !== a || map.zone[c - 1] !== a || map.zone[c + MAPN] !== a || map.zone[c - MAPN] !== a) continue;
        const x = i + 0.5,
          z = j + 0.5;
        if (taken.some((t) => t[2] === a && Math.hypot(t[0] - x, t[1] - z) < 5.5)) continue;
        taken.push([x, z, a]);
        this.posts.push({ m: new Matrix4().makeTranslation(x, terrain.heightAt(x, z), z), zone: a });
      }

    // Flags
    const fm = new MeshStandardNodeMaterial({ side: DoubleSide }),
      iA: N = attribute('iA', 'vec4'),
      iB: N = attribute('iB', 'vec4'),
      pg: N = positionGeometry,
      ph: N = iB.x.mul(6.28);
    const along: N = pg.x,
      w1: N = along.mul(2.6).sub(time.mul(5.2)).add(ph),
      amp: N = along.mul(0.16),
      wz: N = sin(w1)
        .mul(amp)
        .add(
          sin(w1.mul(1.9).add(pg.y.mul(2)))
            .mul(amp)
            .mul(0.35),
        ),
      dz: N = cos(w1).mul(2.6).mul(amp);
    fm.positionNode = instancePosition(
      vec3(along.mul(0.96), pg.y.sub(along.mul(along).mul(0.035)), wz),
      normalize(vec3(dz.negate(), 0, 1)) as N,
    );
    const vA: N = varying(iA),
      U: N = uv(),
      p: N = vec2(U.x.sub(0.42).mul(1.55), U.y.sub(0.5)),
      rr: N = length(p),
      an: N = atan(p.y, p.x);
    const teeth: N = smoothstep(0.02, 0, rr.sub(float(0.27).add(smoothstep(-0.2, 0.2, sin(an.mul(8))).mul(0.055)))).mul(
        smoothstep(0.1, 0.12, rr),
      ),
      bolt: N = max(
        smoothstep(0.02, 0, abs(rr.sub(0.27)).sub(0.035)),
        smoothstep(0.02, 0, abs(p.x.add(p.y)).sub(0.045))
          .add(smoothstep(0.02, 0, abs(p.x.sub(p.y)).sub(0.045)))
          .mul(step(rr, 0.27)),
      );
    const team: N = select(
      vA.x.lessThan(-0.5),
      uniform(NEUTRAL_COLOR),
      select(vA.x.lessThan(0.5), uniform(TEAM_COLORS[0]), uniform(TEAM_COLORS[1])),
    );
    const mark: N = select(vA.x.lessThan(-0.5), float(0), select(vA.x.lessThan(0.5), teeth, bolt)),
      hem: N = max(step(U.y, 0.06), step(0.94, U.y)).mul(0.35),
      dirt: N = texture(detail, U.mul(0.6)).b;
    fm.colorNode = mix(team.mul(float(1).sub(hem)), vec3(0.95, 0.9, 0.78), mark).mul(dirt.mul(0.5).add(0.68));
    fm.roughnessNode = float(0.8);
    fm.metalnessNode = float(0);
    fm.emissiveNode = team.mul(0.16).mul(step(-0.5, vA.x));
    void fract;
    const cloth = new PlaneGeometry(2.3, 1.45, 18, 8);
    cloth.translate(1.15, 0, 0);
    this.flags = new PartBatch(cloth, fm, 40);
    this.flags.mesh.renderOrder = 3;
    scene.add(this.flags.mesh);
    void Fn;
  }
  get borderPosts() {
    return this.posts;
  }
}
