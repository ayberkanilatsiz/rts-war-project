/**
 * Procedural hard-surface modelling kit.
 *
 * Every primitive is bevelled and tags its bevels as "edge", which the shader turns into worn bare metal.
 * Model space: +X forward, +Y up, +Z right.
 *
 * Vertex layout: position, normal, aCol (rgb, team mask), aMat (metalness, roughness, emissive, edge).
 */
import { BufferAttribute, BufferGeometry, Color, Matrix4, ShapeUtils, Vector2, Vector3, Euler, Quaternion } from 'three/webgpu';

type V3 = [number, number, number];
export interface Paint {
  c: number;
  m?: number;
  r?: number;
  e?: number;
  t?: number;
}
export interface Place {
  rx?: number;
  ry?: number;
  rz?: number;
  b?: number;
  tx?: number;
  tz?: number;
  sx?: number;
}

export const P = {
  team: { c: 0xffffff, m: 0.25, r: 0.42, t: 1 } as Paint,
  teamDark: { c: 0x8c8c8c, m: 0.3, r: 0.5, t: 1 } as Paint,
  steel: { c: 0x8a8f96, m: 0.9, r: 0.42 } as Paint,
  dark: { c: 0x2c3036, m: 0.75, r: 0.5 } as Paint,
  gun: { c: 0x3a3e45, m: 0.95, r: 0.32 } as Paint,
  rubber: { c: 0x17181a, m: 0, r: 0.88 } as Paint,
  bone: { c: 0xc9c0ab, m: 0.15, r: 0.55 } as Paint,
  olive: { c: 0x6d6a50, m: 0.3, r: 0.6 } as Paint,
  brass: { c: 0xc8923c, m: 0.95, r: 0.3 } as Paint,
  copper: { c: 0xb0613a, m: 0.95, r: 0.36 } as Paint,
  hazard: { c: 0xe8a81c, m: 0.2, r: 0.5 } as Paint,
  red: { c: 0xb5271c, m: 0.2, r: 0.45 } as Paint,
  concrete: { c: 0x8d867b, m: 0, r: 0.9 } as Paint,
  concreteDark: { c: 0x5c5750, m: 0, r: 0.92 } as Paint,
  glow: { c: 0xffffff, m: 0, r: 0.4, e: 3.2, t: 1 } as Paint,
  lamp: { c: 0xffdf9a, m: 0, r: 0.4, e: 4 } as Paint,
  eye: { c: 0xfff1c4, m: 0, r: 0.3, e: 5 } as Paint,
  fire: { c: 0xff7a22, m: 0, r: 0.5, e: 4 } as Paint,
  glass: { c: 0x16323c, m: 0.4, r: 0.08 } as Paint,
};

const _v = new Vector3(),
  _n = new Vector3(),
  _m = new Matrix4(),
  _q = new Quaternion(),
  _e = new Euler(),
  _s = new Vector3(),
  _c = new Color();

export class Kit {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private mat: number[] = [];
  private stack: Matrix4[] = [new Matrix4()];
  private cur: { col: V3; t: number; m: number; r: number; e: number } = { col: [1, 1, 1], t: 0, m: 0, r: 0.5, e: 0 };

  p(paint: Paint): this {
    _c.set(paint.c);
    this.cur = { col: [_c.r, _c.g, _c.b], t: paint.t ?? 0, m: paint.m ?? 0, r: paint.r ?? 0.5, e: paint.e ?? 0 };
    return this;
  }
  at(x: number, y: number, z: number, o: Place, fn: () => void): this {
    this.stack.push(
      this.top()
        .clone()
        .multiply(this.local(x, y, z, o)),
    );
    fn();
    this.stack.pop();
    return this;
  }
  /** Runs fn twice, for the right (+1) and left (-1) side. */
  both(fn: (s: 1 | -1) => void): this {
    fn(1);
    fn(-1);
    return this;
  }

  private top() {
    return this.stack[this.stack.length - 1];
  }
  private local(x: number, y: number, z: number, o: Place): Matrix4 {
    _q.setFromEuler(_e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ'));
    return new Matrix4().compose(new Vector3(x, y, z), _q, _s.set(o.sx ?? 1, o.sx ?? 1, o.sx ?? 1));
  }

  private vert(p: V3, n: V3, edge: number, M: Matrix4) {
    _v.set(p[0], p[1], p[2]).applyMatrix4(M);
    _n.set(n[0], n[1], n[2]).transformDirection(M);
    this.pos.push(_v.x, _v.y, _v.z);
    this.nor.push(_n.x, _n.y, _n.z);
    const c = this.cur;
    this.col.push(c.col[0], c.col[1], c.col[2], c.t);
    this.mat.push(c.m, c.r, c.e, edge);
  }

  /** Flat polygon (fan), auto-oriented away from `o`. */
  private poly(pts: V3[], o: V3, edge: number, M: Matrix4) {
    const [a, b, c] = pts;
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let cx = 0,
      cy = 0,
      cz = 0;
    for (const p of pts) {
      cx += p[0];
      cy += p[1];
      cz += p[2];
    }
    const k = pts.length;
    const flip = (cx / k - o[0]) * nx + (cy / k - o[1]) * ny + (cz / k - o[2]) * nz < 0;
    const n: V3 = flip ? [-nx, -ny, -nz] : [nx, ny, nz];
    for (let i = 1; i < k - 1; i++) {
      this.vert(pts[0], n, edge, M);
      this.vert(pts[flip ? i + 1 : i], n, edge, M);
      this.vert(pts[flip ? i : i + 1], n, edge, M);
    }
  }

  /** Bevelled box. tx/tz scale the top face for tapered blocks. */
  box(w: number, h: number, d: number, x = 0, y = 0, z = 0, o: Place = {}): this {
    const M = this.top()
      .clone()
      .multiply(this.local(x, y, z, o));
    const b = Math.min(o.b ?? 0.045, w * 0.3, h * 0.3, d * 0.3),
      H = [w / 2, h / 2, d / 2];
    const T = (p: V3): V3 => {
      const t = p[1] / h + 0.5;
      return [p[0] * (1 + ((o.tx ?? 1) - 1) * t), p[1], p[2] * (1 + ((o.tz ?? 1) - 1) * t)];
    };
    const K = (s: V3, a: number): V3 =>
      T([s[0] * (H[0] - (a === 0 ? 0 : b)), s[1] * (H[1] - (a === 1 ? 0 : b)), s[2] * (H[2] - (a === 2 ? 0 : b))]);
    const O: V3 = [0, 0, 0];
    for (let a = 0; a < 3; a++)
      for (const s of [-1, 1]) {
        const u = (a + 1) % 3,
          v = (a + 2) % 3;
        const c = (su: number, sv: number) => {
          const q: V3 = [0, 0, 0];
          q[a] = s;
          q[u] = su;
          q[v] = sv;
          return K(q, a);
        };
        this.poly([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], O, 0, M);
      }
    if (b > 0.004) {
      for (let c = 0; c < 3; c++) {
        const a = (c + 1) % 3,
          e = (c + 2) % 3;
        for (const sa of [-1, 1])
          for (const se of [-1, 1]) {
            const q = (sc: number, ax: number) => {
              const r: V3 = [0, 0, 0];
              r[a] = sa;
              r[e] = se;
              r[c] = sc;
              return K(r, ax);
            };
            this.poly([q(-1, a), q(-1, e), q(1, e), q(1, a)], O, 1, M);
          }
      }
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          for (const sz of [-1, 1]) this.poly([K([sx, sy, sz], 0), K([sx, sy, sz], 1), K([sx, sy, sz], 2)], O, 1, M);
    }
    return this;
  }

  /** Surface of revolution around local Y. Profile runs bottom to top as [radius, y]. */
  lathe(profile: [number, number][], seg: number, x = 0, y = 0, z = 0, o: Place & { edges?: number[]; flat?: boolean } = {}): this {
    const M = this.top()
      .clone()
      .multiply(this.local(x, y, z, o));
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i],
        [r1, y1] = profile[i + 1];
      const dr = r1 - r0,
        dy = y1 - y0,
        l = Math.hypot(dr, dy) || 1,
        nr = dy / l,
        ny = -dr / l;
      const e = o.edges?.includes(i) ? 1 : 0;
      for (let s = 0; s < seg; s++) {
        const a0 = (s / seg) * Math.PI * 2,
          a1 = ((s + 1) / seg) * Math.PI * 2,
          am = (a0 + a1) / 2;
        const A = (a: number, r: number, yy: number): V3 => [Math.cos(a) * r, yy, Math.sin(a) * r];
        const n = (a: number): V3 => (o.flat ? [Math.cos(am) * nr, ny, Math.sin(am) * nr] : [Math.cos(a) * nr, ny, Math.sin(a) * nr]);
        const q = [A(a0, r0, y0), A(a0, r1, y1), A(a1, r1, y1), A(a1, r0, y0)],
          nn = [n(a0), n(a0), n(a1), n(a1)];
        if (r0 > 1e-5) {
          this.vert(q[0], nn[0], e, M);
          this.vert(q[1], nn[1], e, M);
          this.vert(q[3], nn[3], e, M);
        }
        if (r1 > 1e-5) {
          this.vert(q[1], nn[1], e, M);
          this.vert(q[2], nn[2], e, M);
          this.vert(q[3], nn[3], e, M);
        }
      }
    }
    return this;
  }

  /** Bevelled cylinder / cone along an axis. */
  cyl(r0: number, r1: number, h: number, x = 0, y = 0, z = 0, axis: 'x' | 'y' | 'z' = 'y', seg = 14, bevel = 0.03, flat = false): this {
    const b = Math.min(bevel, r0 * 0.4, Math.max(r1, 0.01) * 0.4, h * 0.3);
    const o = axis === 'x' ? { rz: -Math.PI / 2 } : axis === 'z' ? { rx: Math.PI / 2 } : {};
    return this.lathe(
      [
        [0, -h / 2],
        [r0 - b, -h / 2],
        [r0, -h / 2 + b],
        [r1, h / 2 - b],
        [r1 - b, h / 2],
        [0, h / 2],
      ],
      seg,
      x,
      y,
      z,
      { ...o, edges: [1, 3], flat },
    );
  }

  /** Hollow pipe end, for muzzles and exhausts. */
  pipe(r: number, inner: number, h: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'x', seg = 12): this {
    const o = axis === 'x' ? { rz: -Math.PI / 2 } : axis === 'z' ? { rx: Math.PI / 2 } : {};
    const b = Math.min(0.02, (r - inner) * 0.4);
    return this.lathe(
      [
        [r - b, -h / 2],
        [r, -h / 2 + b],
        [r, h / 2 - b],
        [r - b, h / 2],
        [inner, h / 2],
        [inner, h / 2 - Math.min(h * 0.6, 0.3)],
        [0, h / 2 - Math.min(h * 0.6, 0.3)],
      ],
      seg,
      x,
      y,
      z,
      { ...o, edges: [0, 2, 3] },
    );
  }

  ball(r: number, x = 0, y = 0, z = 0, seg = 14, o: Place & { from?: number; to?: number; sy?: number } = {}): this {
    const n = Math.max(5, seg >> 1),
      f = o.from ?? -Math.PI / 2,
      t = o.to ?? Math.PI / 2,
      sy = o.sy ?? 1;
    const pr: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const a = f + ((t - f) * i) / n;
      pr.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]);
    }
    // Smooth normals across the profile
    const M = this.top()
      .clone()
      .multiply(this.local(x, y, z, o));
    for (let i = 0; i < n; i++)
      for (let s = 0; s < seg; s++) {
        const a0 = (s / seg) * Math.PI * 2,
          a1 = ((s + 1) / seg) * Math.PI * 2;
        const A = (a: number, p: [number, number]): V3 => [Math.cos(a) * p[0], p[1], Math.sin(a) * p[0]];
        const Nn = (v: V3): V3 => {
          const l = Math.hypot(v[0], v[1] / sy / sy, v[2]) || 1;
          return [v[0] / l, v[1] / sy / sy / l, v[2] / l];
        };
        const q = [A(a0, pr[i]), A(a0, pr[i + 1]), A(a1, pr[i + 1]), A(a1, pr[i])];
        for (const k of [0, 1, 3, 1, 2, 3]) this.vert(q[k], Nn(q[k]), 0, M);
      }
    return this;
  }

  /** Extruded side profile ([x, y] points) with width d along Z and bevelled rims. */
  prism(pts: [number, number][], d: number, x = 0, y = 0, z = 0, o: Place & { inset?: number } = {}): this {
    const M = this.top()
      .clone()
      .multiply(this.local(x, y, z, o));
    let poly = pts.map(([a, b]) => new Vector2(a, b));
    if (ShapeUtils.area(poly) < 0) poly = poly.reverse();
    const b = o.b ?? 0.05,
      ins = o.inset ?? b,
      n = poly.length;
    const inner = poly.map((p, i) => {
      const a = poly[(i + n - 1) % n],
        c = poly[(i + 1) % n];
      const e1 = new Vector2(p.x - a.x, p.y - a.y).normalize(),
        e2 = new Vector2(c.x - p.x, c.y - p.y).normalize();
      const n1 = new Vector2(-e1.y, e1.x),
        n2 = new Vector2(-e2.y, e2.x);
      const k = Math.min(3, 1 / Math.max(0.3, 1 + n1.dot(n2)));
      return new Vector2(p.x + (n1.x + n2.x) * ins * k, p.y + (n1.y + n2.y) * ins * k);
    });
    const tris = ShapeUtils.triangulateShape(inner, []);
    for (const s of [-1, 1]) {
      const zc = (s * d) / 2,
        ze = s * (d / 2 - b);
      for (const t of tris) {
        const [i, j, k] = s > 0 ? t : [t[0], t[2], t[1]];
        for (const q of [i, j, k]) this.vert([inner[q].x, inner[q].y, zc], [0, 0, s], 0, M);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          ex = poly[j].x - poly[i].x,
          ey = poly[j].y - poly[i].y,
          l = Math.hypot(ex, ey) || 1;
        const nn: V3 = [(ey / l) * 0.707, (-ex / l) * 0.707, s * 0.707];
        const q: V3[] = [
          [poly[i].x, poly[i].y, ze],
          [poly[j].x, poly[j].y, ze],
          [inner[j].x, inner[j].y, zc],
          [inner[i].x, inner[i].y, zc],
        ];
        for (const w of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) this.vert(q[w], nn, 1, M);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        ex = poly[j].x - poly[i].x,
        ey = poly[j].y - poly[i].y,
        l = Math.hypot(ex, ey) || 1;
      const nn: V3 = [ey / l, -ex / l, 0],
        h = d / 2 - b;
      const q: V3[] = [
        [poly[i].x, poly[i].y, -h],
        [poly[j].x, poly[j].y, -h],
        [poly[j].x, poly[j].y, h],
        [poly[i].x, poly[i].y, h],
      ];
      for (const w of [0, 1, 2, 0, 2, 3]) this.vert(q[w], nn, 0, M);
    }
    return this;
  }

  /** Round tube through points. */
  tube(pts: V3[], r: number, seg = 8): this {
    for (let i = 1; i < pts.length; i++) {
      const a = new Vector3(...pts[i - 1]),
        b = new Vector3(...pts[i]),
        d = b.clone().sub(a),
        l = d.length();
      _q.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
      const M = new Matrix4().compose(a.add(b).multiplyScalar(0.5), _q, new Vector3(1, 1, 1));
      this.stack.push(this.top().clone().multiply(M));
      this.lathe(
        [
          [r, -l / 2],
          [r, l / 2],
        ],
        seg,
      );
      this.stack.pop();
      if (i < pts.length - 1) this.ball(r, ...pts[i], seg);
    }
    return this;
  }

  /** Row of rivets / bolts between two points. */
  rivets(a: V3, b: V3, n: number, r = 0.035): this {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      this.ball(r, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 6);
    }
    return this;
  }

  get triangles() {
    return this.pos.length / 9;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('aCol', new BufferAttribute(new Float32Array(this.col), 4));
    g.setAttribute('aMat', new BufferAttribute(new Float32Array(this.mat), 4));
    g.computeBoundingSphere();
    return g;
  }
}

void _m;
export const make = (fn: (k: Kit) => void): BufferGeometry => {
  const k = new Kit();
  fn(k);
  return k.build();
};
