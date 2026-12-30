/** Particles, beams, ground sprites, health bars and flying debris. All instanced, simulated on the CPU. */
import {
  AddEquation,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Vector3,
  Color,
  type Camera,
  type Scene,
  type Texture,
} from 'three/webgpu';
import {
  Fn,
  If,
  abs,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  normalize,
  positionGeometry,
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
  atan,
  PI,
} from 'three/tsl';
import type { Biome, N } from './materials';

class Batch {
  readonly geo: InstancedBufferGeometry;
  readonly attrs: InstancedBufferAttribute[];
  readonly mesh: Mesh;
  n = 0;
  constructor(
    readonly cap: number,
    names: string[],
    mat: MeshBasicNodeMaterial,
    order: number,
  ) {
    const g = new InstancedBufferGeometry(),
      q = new PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    this.attrs = names.map((n) => {
      const a = new InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(n, a);
      return a;
    });
    this.geo = g;
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
  }
  put(...vals: number[][]) {
    if (this.n >= this.cap) return;
    for (let i = 0; i < vals.length; i++) this.attrs[i].array.set(vals[i], this.n * 4);
    this.n++;
  }
  flush() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n)
      for (const a of this.attrs) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.n * 4);
        a.needsUpdate = true;
      }
    this.n = 0;
  }
}
const premult = (m: MeshBasicNodeMaterial) => {
  m.transparent = true;
  m.side = DoubleSide;
  m.depthWrite = false;
  m.blending = CustomBlending;
  m.blendEquation = AddEquation;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  m.toneMapped = true;
  return m;
};

export const enum PK {
  Smoke = 0,
  Fire = 1,
  Spark = 2,
  Glow = 3,
  Dust = 4,
  Steam = 5,
}
interface Particle {
  k: PK;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  t: number;
  life: number;
  s0: number;
  s1: number;
  r: number;
  vr: number;
  g: number;
  drag: number;
  a: number;
  col: number;
  frame: number;
}

export class Fx {
  private ps: Particle[] = [];
  private sprites: Batch;
  private beams: Batch;
  private ground: Batch;
  private bars: Batch;
  private beamList: { a: Vector3; b: Vector3; w: number; c: [number, number, number]; t: number; life: number; travel: number }[] = [];
  private rings: {
    x: number;
    y: number;
    z: number;
    r0: number;
    r1: number;
    t: number;
    life: number;
    kind: number;
    c: [number, number, number];
    rot: number;
  }[] = [];
  private lights: { l: PointLight; t: number; life: number; i: number }[] = [];
  private lightI = 0;
  private order: Float32Array;
  private wind = new Vector3(0.8, 0, -0.5);
  /** 0..1, scales particle counts on weaker machines. */
  density = 1;

  constructor(
    scene: Scene,
    smoke: Texture,
    private biome: Biome,
    maxParticles: number,
    lights: number,
  ) {
    this.order = new Float32Array(maxParticles);
    this.sprites = new Batch(maxParticles, ['p0', 'p1', 'p2'], this.spriteMat(smoke), 5);
    this.beams = new Batch(700, ['b0', 'b1', 'b2'], this.beamMat(), 6);
    this.ground = new Batch(500, ['g0', 'g1', 'g2'], this.groundMat(), 3);
    this.bars = new Batch(260, ['h0', 'h1'], this.barMat(), 9);
    for (const b of [this.sprites, this.beams, this.ground, this.bars]) scene.add(b.mesh);
    for (let i = 0; i < lights; i++) {
      const l = new PointLight(0xffa050, 0, 14, 1.6);
      scene.add(l);
      this.lights.push({ l, t: 1, life: 1, i: 0 });
    }
  }

  // ------------------------------------------------------------------------------ materials
  private billboard(center: N, off: N): N {
    const v: N = cameraViewMatrix.mul(vec4(center, 1));
    return cameraProjectionMatrix.mul(v.add(vec4(off, 0, 0) as N));
  }

  private spriteMat(tex: Texture) {
    const m = premult(new MeshBasicNodeMaterial());
    const p0: N = attribute('p0', 'vec4'),
      p1: N = attribute('p1', 'vec4'),
      p2: N = attribute('p2', 'vec4');
    // p0 pos,size  p1 rgb,alpha  p2 rot,kind,frame,age
    m.vertexNode = Fn(() => {
      const q: N = positionGeometry.xy,
        c: N = cos(p2.x),
        s: N = sin(p2.x);
      return this.billboard(p0.xyz, vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).mul(p0.w));
    })();
    const sunV: N = cameraViewMatrix.mul(vec4(normalize(uniform(new Vector3(...this.biome.sunDir))) as N, 0)).xyz;
    m.fragmentNode = Fn(() => {
      const c1: N = varying(p1),
        c2: N = varying(p2),
        k: N = c2.y,
        u: N = uv();
      const f: N = vec2(c2.z.mod(2), floor(c2.z.div(2))),
        t: N = texture(tex, u.add(f).mul(0.5)),
        r: N = length(u.sub(0.5)).mul(2);
      const out: N = vec4(0).toVar();
      const nx: N = t.r.mul(2).sub(1),
        ny: N = t.g.mul(2).sub(1),
        ca: N = cos(c2.x),
        sa: N = sin(c2.x),
        n2: N = vec2(nx.mul(ca).sub(ny.mul(sa)), nx.mul(sa).add(ny.mul(ca)));
      const lit: N = clamp(n2.x.mul(sunV.x).add(n2.y.mul(sunV.y)).mul(0.75).add(0.62), 0.22, 1.5);
      If(k.equal(1), () => {
        // fire: temperature ramp burning out into soot
        const heat: N = clamp(t.b.mul(1.35).add(t.a.mul(0.35)).sub(c2.w.mul(1.15)), 0, 1.2),
          al: N = t.a.mul(c1.a);
        const hot: N = mix(vec3(0.75, 0.07, 0.005), vec3(1, 0.33, 0.03), smoothstep(0.05, 0.5, heat)),
          col: N = mix(hot, vec3(1, 0.68, 0.25), smoothstep(0.55, 1.1, heat));
        out.assign(
          vec4(
            col
              .mul(heat)
              .mul(3.1)
              .mul(al)
              .add(vec3(0.03, 0.025, 0.022).mul(lit).mul(al)),
            al.mul(mix(float(0.55), float(0.9), c2.w)),
          ),
        );
      })
        .ElseIf(k.equal(2), () => {
          const a: N = smoothstep(1, 0, r);
          out.assign(vec4(c1.rgb.mul(a.mul(a)).mul(c1.a).mul(7), 0));
        })
        .ElseIf(k.equal(3), () => {
          const a: N = smoothstep(1, 0, r);
          out.assign(vec4(c1.rgb.mul(a.mul(a).mul(a)).mul(c1.a).mul(2.6), 0));
        })
        .Else(() => {
          const al: N = t.a.mul(c1.a);
          out.assign(vec4(c1.rgb.mul(lit).mul(al), al));
        });
      return out;
    })();
    return m;
  }

  private beamMat() {
    const m = premult(new MeshBasicNodeMaterial());
    const b0: N = attribute('b0', 'vec4'),
      b1: N = attribute('b1', 'vec4'),
      b2: N = attribute('b2', 'vec4');
    m.vertexNode = Fn(() => {
      const a: N = b0.xyz,
        d: N = b1.xyz.sub(a),
        t: N = positionGeometry.x.add(0.5),
        p: N = a.add(d.mul(t)),
        side: N = normalize(cross(d, cameraPosition.sub(p)));
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p.add(side.mul(positionGeometry.y.mul(b0.w))), 1)));
    })();
    m.fragmentNode = Fn(() => {
      const c: N = varying(b2),
        u: N = uv(),
        e: N = smoothstep(0, 1, float(1).sub(abs(u.y.sub(0.5)).mul(2))),
        al: N = e
          .mul(e)
          .mul(smoothstep(0, 0.7, u.x))
          .mul(smoothstep(1, 0.96, u.x));
      return vec4(mix(c.rgb, vec3(1), e.pow(6).mul(0.6)).mul(al).mul(c.a), 0);
    })();
    return m;
  }

  private groundMat() {
    const m = premult(new MeshBasicNodeMaterial());
    m.depthTest = true;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -4;
    m.polygonOffsetUnits = -40;
    const g0: N = attribute('g0', 'vec4'),
      g1: N = attribute('g1', 'vec4'),
      g2: N = attribute('g2', 'vec4');
    // g0 pos,radius  g1 rgb,alpha  g2 rot,kind,progress,-
    m.positionNode = Fn(() => {
      const p: N = positionGeometry.xy.mul(2).mul(g0.w),
        c: N = cos(g2.x),
        s: N = sin(g2.x);
      return g0.xyz.add(vec3(p.x.mul(c).sub(p.y.mul(s)), 0, p.x.mul(s).add(p.y.mul(c))));
    })();
    m.fragmentNode = Fn(() => {
      const c: N = varying(g1),
        q: N = varying(g2),
        R: N = varying(g0.w),
        p: N = uv().sub(0.5).mul(2),
        r: N = length(p),
        an: N = atan(p.y, p.x).div(PI.mul(2)).add(0.5),
        k: N = q.y,
        w: N = float(0.09).div(R),
        a: N = float(0).toVar();
      const ring = (at: N, hw: N): N => smoothstep(hw, hw.mul(0.45), abs(r.sub(at)));
      If(k.equal(0), () => {
        a.assign(
          ring(float(0.9), w.mul(1.1))
            .mul(smoothstep(0.08, 0.13, abs(fract(an.mul(4)).sub(0.5))))
            .add(
              smoothstep(1, 0.4, r)
                .mul(smoothstep(0.2, 0.9, r))
                .mul(0.14),
            ),
        );
      }) // selection
        .ElseIf(k.equal(1), () => {
          const t: N = q.z,
            rr: N = float(1).sub(t).mul(0.8).add(0.12),
            cr: N = max(
              smoothstep(0.1, 0.05, abs(p.x.abs().sub(p.y.abs())))
                .mul(step(r, rr))
                .mul(step(rr.mul(0.45), r)),
              ring(rr, float(0.05)),
            );
          a.assign(cr.mul(float(1).sub(t)));
        }) // order marker
        .ElseIf(k.equal(2), () => {
          a.assign(
            smoothstep(0.55, 0.97, r)
              .mul(smoothstep(1, 0.97, r))
              .mul(float(1).sub(q.z))
              .mul(float(1).sub(q.z)),
          );
        }) // shockwave
        .ElseIf(k.equal(3), () => {
          a.assign(
            ring(float(0.985), w.mul(0.8))
              .mul(smoothstep(0.2, 0.26, abs(fract(an.mul(R.mul(3).floor()).add(time.mul(0.25))).sub(0.5))))
              .add(smoothstep(0.75, 1, r).mul(step(r, 0.985)).mul(0.07)),
          );
        }) // range
        .ElseIf(k.equal(4), () => {
          a.assign(
            ring(float(0.86), w.mul(2.2))
              .mul(step(an, q.z))
              .add(ring(float(0.86), w.mul(2.6)).mul(0.22))
              .add(ring(float(0.97), w.mul(0.7)).mul(0.6)),
          );
        }) // capture progress
        .Else(() => {
          a.assign(
            smoothstep(0.98, 0.95, abs(p.x))
              .mul(smoothstep(0.98, 0.95, abs(p.y)))
              .mul(max(smoothstep(0.9, 0.93, max(abs(p.x), abs(p.y))), 0.1)),
          );
        });
      return vec4(c.rgb.mul(a).mul(c.a).mul(1.7), a.mul(c.a).mul(0.25));
    })();
    return m;
  }

  private barMat() {
    const m = premult(new MeshBasicNodeMaterial());
    m.depthTest = false;
    const h0: N = attribute('h0', 'vec4'),
      h1: N = attribute('h1', 'vec4');
    // h0 pos,width  h1 fraction, team, kind, alpha
    m.vertexNode = Fn(() => this.billboard(h0.xyz, vec2((positionGeometry as N).x.mul(h0.w), (positionGeometry as N).y.mul(0.26))))();
    m.fragmentNode = Fn(() => {
      const d: N = varying(h1),
        W: N = varying(h0.w),
        u: N = uv(),
        px: N = u.x.mul(W),
        inside: N = smoothstep(0.02, 0.04, px)
          .mul(smoothstep(0.02, 0.04, W.sub(px)))
          .mul(smoothstep(0.1, 0.18, u.y))
          .mul(smoothstep(0.1, 0.18, float(1).sub(u.y)));
      const segs: N = max(floor(W.mul(4)), 3),
        gap: N = smoothstep(0.04, 0.09, float(0.5).sub(abs(fract(u.x.mul(segs)).sub(0.5))));
      const hp: N = d.x,
        col: N = mix(
          mix(vec3(1, 0.12, 0.05), vec3(1, 0.72, 0.1), smoothstep(0.15, 0.5, hp)),
          vec3(0.25, 0.95, 0.35),
          smoothstep(0.5, 0.8, hp),
        ),
        c2: N = mix(col, vec3(0.3, 0.8, 1), d.z);
      const fill: N = step(u.x, hp).mul(inside).mul(gap);
      return vec4(c2.mul(c2).mul(fill).mul(d.w).mul(0.85), max(fill, 0.72).mul(d.w));
    })();
    return m;
  }

  // -------------------------------------------------------------------------------- spawning
  p(
    k: PK,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    s0: number,
    s1: number,
    a: number,
    col = 0xffffff,
    g = 0,
    drag = 1,
  ) {
    if (this.ps.length >= this.sprites.cap) return;
    this.ps.push({
      k,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      t: 0,
      life,
      s0,
      s1,
      r: Math.random() * 6.28,
      vr: (Math.random() - 0.5) * 1.2,
      g,
      drag,
      a,
      col,
      frame: (Math.random() * 4) | 0,
    });
  }
  tracer(a: Vector3, b: Vector3, w: number, c: [number, number, number], life: number, travel = 0.35) {
    if (this.beamList.length < 600) this.beamList.push({ a: a.clone(), b: b.clone(), w, c, t: 0, life, travel });
  }
  ring(kind: number, x: number, y: number, z: number, r0: number, r1: number, life: number, c: [number, number, number]) {
    this.rings.push({ x, y, z, r0, r1, t: 0, life, kind, c, rot: Math.random() * 6 });
  }
  light(x: number, y: number, z: number, color: number, i: number, life: number, dist = 14) {
    if (!this.lights.length) return;
    const e = this.lights[this.lightI++ % this.lights.length];
    e.l.position.set(x, y, z);
    e.l.color.set(color);
    e.l.distance = dist;
    e.i = i;
    e.t = 0;
    e.life = life;
  }
  /** Immediate-mode ground sprite, valid for this frame. */
  mark(kind: number, x: number, y: number, z: number, r: number, c: Color, alpha: number, progress = 0, rot = 0) {
    this.ground.put([x, y, z, r], [c.r, c.g, c.b, alpha], [rot, kind, progress, 0]);
  }
  bar(x: number, y: number, z: number, w: number, frac: number, kind: number, alpha: number) {
    this.bars.put([x, y, z, w], [frac, 0, kind, alpha]);
  }
  glow(x: number, y: number, z: number, s: number, col: number, a: number) {
    this.instant.push([x, y, z, s, col, a]);
  }
  private instant: number[][] = [];

  muzzle(x: number, y: number, z: number, dx: number, dz: number, s: number, lit = true) {
    this.p(PK.Glow, x + dx * 0.2 * s, y, z + dz * 0.2 * s, 0, 0, 0, 0.07, 1.5 * s, 0.7 * s, 1, 0xffc070);
    for (let i = 0; i < 2 + s * 2; i++)
      this.p(
        PK.Fire,
        x + dx * i * 0.14 * s,
        y,
        z + dz * i * 0.14 * s,
        dx * 5 * s,
        0.3,
        dz * 5 * s,
        0.09 + Math.random() * 0.06,
        0.45 * s,
        0.75 * s,
        1,
        0xffffff,
        0,
        6,
      );
    if (s > 1) {
      for (let i = 0; i < 5 * this.density; i++)
        this.p(
          PK.Smoke,
          x,
          y,
          z,
          dx * (2 + i) + (Math.random() - 0.5) * 2,
          0.6 + Math.random(),
          dz * (2 + i) + (Math.random() - 0.5) * 2,
          0.8 + Math.random() * 0.6,
          0.5 * s,
          1.7 * s,
          0.35,
          0xb9aa98,
          -0.3,
          3,
        );
    }
    if (lit) this.light(x, y + 0.4, z, 0xffa040, 26 * s, 0.09, 9 + s * 3);
  }
  sparks(x: number, y: number, z: number, n: number, sp = 6, col = 0xffb050) {
    for (let i = 0; i < n * this.density; i++) {
      const a = Math.random() * 6.28,
        v = sp * (0.3 + Math.random());
      this.p(
        PK.Spark,
        x,
        y,
        z,
        Math.cos(a) * v,
        1 + Math.random() * sp * 0.8,
        Math.sin(a) * v,
        0.25 + Math.random() * 0.4,
        0.16,
        0.05,
        1,
        col,
        14,
        0.8,
      );
    }
  }
  dirt(x: number, y: number, z: number, n: number, s = 1) {
    for (let i = 0; i < n * this.density; i++) {
      const a = Math.random() * 6.28,
        v = Math.random() * 1.6 * s;
      this.p(
        PK.Dust,
        x,
        y + 0.1,
        z,
        Math.cos(a) * v,
        0.8 + Math.random() * 1.8 * s,
        Math.sin(a) * v,
        0.5 + Math.random() * 0.6,
        0.3 * s,
        1.2 * s,
        0.4,
        this.biome.dust,
        2.5,
        2,
      );
    }
  }
  explosion(x: number, y: number, z: number, s: number) {
    const d = this.density;
    this.p(PK.Glow, x, y + 0.5 * s, z, 0, 0, 0, 0.2, 6.5 * s, 3 * s, 0.8, 0xff9040);
    for (let i = 0; i < 12 * s * d; i++) {
      const a = Math.random() * 6.28,
        v = (0.6 + Math.random() * 2.6) * s;
      this.p(
        PK.Fire,
        x,
        y + 0.3 * s,
        z,
        Math.cos(a) * v,
        1 + Math.random() * 3.4 * s,
        Math.sin(a) * v,
        0.35 + Math.random() * 0.45,
        0.8 * s,
        2.2 * s,
        1,
        0xffffff,
        -1,
        3,
      );
    }
    for (let i = 0; i < 9 * s * d; i++) {
      const a = Math.random() * 6.28,
        v = (0.4 + Math.random() * 1.5) * s;
      this.p(
        PK.Smoke,
        x,
        y + 0.6 * s,
        z,
        Math.cos(a) * v,
        1 + Math.random() * 1.6,
        Math.sin(a) * v,
        1.5 + Math.random() * 1.8,
        1.1 * s,
        3.4 * s,
        0.6,
        0x35302c,
        -0.7,
        1.4,
      );
    }
    for (let i = 0; i < 12 * d; i++) {
      const a = (i / 12) * 6.28 + Math.random() * 0.4;
      this.p(
        PK.Dust,
        x,
        y + 0.2,
        z,
        Math.cos(a) * 7 * s,
        0.4,
        Math.sin(a) * 7 * s,
        0.6 + Math.random() * 0.4,
        0.7 * s,
        2 * s,
        0.4,
        this.biome.dust,
        0,
        4,
      );
    }
    this.sparks(x, y + 0.4, z, 16 * s, 8 * Math.sqrt(s));
    this.ring(2, x, y + 0.15, z, 0.6 * s, 4.6 * s, 0.38, [1, 0.72, 0.42]);
    this.light(x, y + 1.4, z, 0xff8830, 120 * s, 0.42, 12 + 8 * s);
  }
  flame(x: number, y: number, z: number, dx: number, dz: number, reach: number) {
    for (let i = 0; i < 3 * this.density; i++) {
      const v = reach * (1.9 + Math.random() * 0.6),
        sx = (Math.random() - 0.5) * 0.3,
        sz = (Math.random() - 0.5) * 0.3;
      this.p(
        PK.Fire,
        x,
        y,
        z,
        (dx + sx) * v,
        0.15 + Math.random() * 0.8,
        (dz + sz) * v,
        0.42 + Math.random() * 0.2,
        0.25,
        1.9,
        0.9,
        0xffffff,
        -2,
        1.4,
      );
    }
    if (Math.random() < 0.35) this.light(x + dx * reach * 0.6, y + 0.8, z + dz * reach * 0.6, 0xff7020, 34, 0.2, 10);
  }

  // ---------------------------------------------------------------------------------- update
  update(dt: number, cam: Camera) {
    const c = new Color(),
      ps = this.ps;
    let w = 0;
    for (const p of ps) {
      p.t += dt;
      if (p.t >= p.life) continue;
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr;
      p.vz *= dr;
      p.vy = p.vy * dr - p.g * dt;
      const wi = p.k === PK.Smoke || p.k === PK.Dust || p.k === PK.Steam ? Math.min(1, p.t) : 0;
      p.x += (p.vx + this.wind.x * wi) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + this.wind.z * wi) * dt;
      p.r += p.vr * dt;
      ps[w++] = p;
    }
    ps.length = w;
    const e = cam.matrixWorldInverse.elements;
    const idx = ps.map((_, i) => i);
    for (let i = 0; i < w; i++) this.order[i] = e[2] * ps[i].x + e[6] * ps[i].y + e[10] * ps[i].z;
    idx.sort((a, b) => this.order[a] - this.order[b]);
    for (const i of idx) {
      const p = ps[i],
        k = p.t / p.life,
        sz = p.s0 + (p.s1 - p.s0) * Math.sqrt(k);
      c.set(p.col);
      const al =
        p.a *
        (p.k === PK.Smoke || p.k === PK.Dust || p.k === PK.Steam
          ? Math.min(1, k * 8) * (1 - k)
          : p.k === PK.Fire
            ? Math.min(1, (1 - k) * 2.2)
            : 1 - k * k);
      this.sprites.put([p.x, p.y, p.z, sz], [c.r, c.g, c.b, al], [p.r, p.k, p.frame, k]);
    }
    for (const g of this.instant) {
      c.set(g[4]);
      this.sprites.put([g[0], g[1], g[2], g[3]], [c.r, c.g, c.b, g[5]], [0, PK.Glow, 0, 0]);
    }
    this.instant.length = 0;
    this.beamList = this.beamList.filter((b) => (b.t += dt) < b.life);
    for (const b of this.beamList) {
      const k = b.t / b.life,
        h = Math.min(1, k * (1 + b.travel)),
        t = Math.max(0, h - b.travel);
      if (b.travel >= 1) {
        this.beams.put([b.a.x, b.a.y, b.a.z, b.w * (1 - k * 0.5)], [b.b.x, b.b.y, b.b.z, 0], [...b.c, (1 - k) * 3]);
        continue;
      }
      this.beams.put(
        [b.a.x + (b.b.x - b.a.x) * t, b.a.y + (b.b.y - b.a.y) * t, b.a.z + (b.b.z - b.a.z) * t, b.w],
        [b.a.x + (b.b.x - b.a.x) * h, b.a.y + (b.b.y - b.a.y) * h, b.a.z + (b.b.z - b.a.z) * h, 0],
        [...b.c, 5],
      );
    }
    this.rings = this.rings.filter((r) => (r.t += dt) < r.life);
    for (const r of this.rings) {
      const k = r.t / r.life;
      this.ground.put([r.x, r.y, r.z, r.r0 + (r.r1 - r.r0) * Math.sqrt(k)], [...r.c, 1], [r.rot, r.kind, k, 0]);
    }
    for (const l of this.lights) {
      l.t += dt;
      l.l.intensity = l.t < l.life ? l.i * (1 - l.t / l.life) ** 1.5 : 0;
    }
    this.sprites.flush();
    this.beams.flush();
    this.ground.flush();
    this.bars.flush();
  }
}

/** Chunks of blown-up machinery with simple bouncing physics. */
export interface Chunk {
  geo: number;
  p: Vector3;
  v: Vector3;
  q: Quaternion;
  w: Vector3;
  s: number;
  t: number;
  life: number;
  team: number;
  smoke: number;
}
export class Debris {
  list: Chunk[] = [];
  private dq = new Quaternion();
  private m = new Matrix4();
  private sc = new Vector3();
  constructor(
    private height: (x: number, z: number) => number,
    private cap: number,
  ) {}
  burst(x: number, y: number, z: number, n: number, power: number, team: number, geos: number[], size = 1) {
    for (let i = 0; i < n; i++) {
      if (this.list.length >= this.cap) this.list.shift();
      const a = Math.random() * 6.28,
        v = power * (0.3 + Math.random() * 0.8);
      this.list.push({
        geo: geos[(Math.random() * geos.length) | 0],
        p: new Vector3(x, y + 0.3, z),
        v: new Vector3(Math.cos(a) * v, power * (0.7 + Math.random()), Math.sin(a) * v),
        q: new Quaternion().random(),
        w: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18),
        s: size * (0.6 + Math.random() * 0.8),
        t: 0,
        life: 7 + Math.random() * 6,
        team,
        smoke: Math.random() < 0.25 ? 1.2 : 0,
      });
    }
  }
  update(dt: number, fx: Fx, draw: (geo: number, m: Matrix4, team: number) => void) {
    this.list = this.list.filter((c) => (c.t += dt) < c.life);
    for (const c of this.list) {
      const g = this.height(c.p.x, c.p.z) + 0.08 * c.s;
      if (c.p.y > g + 0.01 || c.v.lengthSq() > 0.05) {
        c.v.y -= 17 * dt;
        c.p.addScaledVector(c.v, dt);
        const l = c.w.length();
        if (l > 0.01) {
          this.dq.setFromAxisAngle(this.sc.copy(c.w).divideScalar(l), l * dt);
          c.q.premultiply(this.dq);
        }
        if (c.p.y < g) {
          c.p.y = g;
          if (c.v.y < 0) c.v.y *= -0.36;
          c.v.x *= 0.62;
          c.v.z *= 0.62;
          c.w.multiplyScalar(0.55);
          if (Math.abs(c.v.y) < 0.8) c.v.y = 0;
        }
        if (c.smoke > c.t && Math.random() < dt * 22) fx.p(PK.Smoke, c.p.x, c.p.y, c.p.z, 0, 0.5, 0, 0.8, 0.25, 0.9, 0.45, 0x3a3430);
      }
      const sink = Math.max(0, c.t - c.life + 1.5) * 0.35;
      this.sc.setScalar(c.s);
      this.m.compose(new Vector3(c.p.x, c.p.y - sink, c.p.z), c.q, this.sc);
      draw(c.geo, this.m, c.team);
    }
  }
}
void dot;
