/** Colonel Piston: the animated talking portrait. Rendered with the game's own renderer into a second canvas. */
import {
  ACESFilmicToneMapping,
  CanvasTarget,
  Color,
  DirectionalLight,
  HalfFloatType,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  RenderPipeline,
  RenderTarget,
  SRGBColorSpace,
  Scene,
  Vector4,
  type BufferGeometry,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import { abs, float, fract, mix, pass, renderOutput, sin, smoothstep, step, time, uniform, uv, vec2, vec3, vec4, length } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { Fx, PK } from './fx';
import { P, make, type Paint } from './kit';
import { mechMaterial, type Biome, type N } from './materials';

export type Mood = 'neutral' | 'happy' | 'smug' | 'angry' | 'worried' | 'shock' | 'panic';
interface Pose {
  browL: number;
  browR: number;
  tiltL: number;
  tiltR: number;
  lid: number;
  eye: number;
  head: [number, number, number];
  shake: number;
  stache: number;
  steam: number;
}
const POSES: Record<Mood, Pose> = {
  neutral: { browL: 0, browR: 0, tiltL: 0, tiltR: 0, lid: 0.16, eye: 1, head: [0, 0, 0], shake: 0, stache: 0, steam: 0 },
  happy: {
    browL: 0.1,
    browR: 0.1,
    tiltL: -0.12,
    tiltR: -0.12,
    lid: 0.05,
    eye: 1.12,
    head: [0.06, 0, 0.05],
    shake: 0,
    stache: 0.3,
    steam: 0.2,
  },
  smug: {
    browL: 0.15,
    browR: -0.05,
    tiltL: -0.2,
    tiltR: 0.12,
    lid: 0.42,
    eye: 0.95,
    head: [0.08, 0.2, 0.09],
    shake: 0,
    stache: 0.18,
    steam: 0,
  },
  angry: {
    browL: -0.09,
    browR: -0.09,
    tiltL: 0.42,
    tiltR: 0.42,
    lid: 0.28,
    eye: 1.05,
    head: [-0.12, 0, 0],
    shake: 0.35,
    stache: -0.12,
    steam: 1,
  },
  worried: {
    browL: 0.09,
    browR: 0.09,
    tiltL: -0.42,
    tiltR: -0.42,
    lid: 0.1,
    eye: 0.92,
    head: [-0.03, -0.1, -0.06],
    shake: 0.15,
    stache: -0.15,
    steam: 0,
  },
  shock: { browL: 0.2, browR: 0.2, tiltL: -0.1, tiltR: -0.1, lid: -0.1, eye: 1.3, head: [0.1, 0, 0], shake: 0.4, stache: 0.25, steam: 0.3 },
  panic: { browL: 0.2, browR: 0.15, tiltL: -0.5, tiltR: -0.5, lid: -0.1, eye: 1.34, head: [0.04, 0, 0], shake: 1, stache: 0.32, steam: 1 },
};
const enamel: Paint = { c: 0xd8cfb8, m: 0.2, r: 0.38 },
  coat: Paint = { c: 0xffffff, m: 0.06, r: 0.62, t: 1 },
  coatDark: Paint = { c: 0x5a5a5a, m: 0.08, r: 0.6, t: 1 },
  gold: Paint = { c: 0xf0b63c, m: 0.95, r: 0.24 },
  patent: Paint = { c: 0x0c0d10, m: 0.35, r: 0.14 },
  dark: Paint = { c: 0x0a0b0d, m: 0.3, r: 0.7 };

const parts = {
  body: () =>
    make((k) => {
      k.p(coat).box(1.5, 1.6, 2.5, -0.1, -1.75, 0, { tx: 0.72, tz: 0.8, b: 0.2 });
      k.p(coatDark).prism(
        [
          [0.62, -1.0],
          [0.8, -2.4],
          [0.66, -2.4],
          [0.44, -1.0],
        ],
        0.9,
        0,
        0,
        0,
        { b: 0.05 },
      );
      k.both((s) => {
        k.p(coat).ball(0.62, -0.1, -1.18, s * 1.2, 20, { sy: 0.8 });
        k.p(gold).lathe(
          [
            [0.02, 0.1],
            [0.5, 0.06],
            [0.54, 0],
            [0.5, -0.06],
          ],
          20,
          -0.1,
          -0.74,
          s * 1.22,
          { rx: s * 0.28 },
        );
        for (let i = 0; i < 13; i++) {
          const a = (i / 13) * 6.283;
          k.p(gold).cyl(0.045, 0.035, 0.3, -0.1 + Math.cos(a) * 0.48, -0.94, s * 1.22 + Math.sin(a) * 0.48, 'y', 7, 0.01);
        }
        k.p(coatDark).prism(
          [
            [0.3, -0.62],
            [0.68, -1.1],
            [0.84, -1.9],
            [0.6, -1.9],
            [0.2, -0.8],
          ],
          0.34,
          0,
          0,
          s * 0.4,
          { b: 0.06, ry: s * -0.12 },
        );
        for (let i = 0; i < 3; i++) k.p(gold).ball(0.07, 0.78 + i * 0.035, -1.32 - i * 0.34, s * 0.2, 12);
      });
      k.p(gold)
        .tube(
          [
            [0.62, -1.0, 0.9],
            [0.86, -1.28, 0.62],
            [0.9, -1.2, 0.26],
          ],
          0.035,
          8,
        )
        .tube(
          [
            [0.62, -1.0, 0.96],
            [0.84, -1.46, 0.66],
            [0.9, -1.24, 0.24],
          ],
          0.03,
          8,
        );
      const rib = [P.red, { c: 0x2d8f5a, r: 0.7 }, { c: 0x3a62c9, r: 0.7 }, P.hazard];
      for (let i = 0; i < 4; i++) {
        const z = -0.42 - (i % 2) * 0.28,
          y = -1.32 - (i >> 1) * 0.4;
        k.p(rib[i] as Paint).box(0.05, 0.15, 0.2, 0.8, y, z, { b: 0.01, rz: 0.1 });
        k.p(i === 2 ? P.steel : gold).cyl(0.105, 0.105, 0.05, 0.86, y - 0.17, z, 'x', i === 1 ? 6 : 12, 0.015);
      }
      k.p(P.gun).lathe(
        [
          [0.4, -1.05],
          [0.46, -0.98],
          [0.4, -0.9],
          [0.46, -0.82],
          [0.4, -0.74],
          [0.46, -0.66],
          [0.4, -0.58],
          [0.44, -0.5],
        ],
        22,
      );
      k.p(coat).lathe(
        [
          [0.62, -1.1],
          [0.66, -0.78],
          [0.6, -0.76],
          [0.56, -1.1],
        ],
        22,
      );
      k.p(gold).cyl(0.1, 0.1, 0.06, 0.66, -0.92, 0, 'x', 6);
    }),
  head: () =>
    make((k) => {
      k.p(enamel).box(1.02, 1.02, 1.2, 0, 0.14, 0, { b: 0.24, tx: 0.94, tz: 0.94 });
      k.p(P.steel).box(1.06, 0.13, 1.24, 0, -0.16, 0, { b: 0.04 });
      k.p(P.steel).rivets([0.545, -0.16, -0.5], [0.545, -0.16, 0.5], 7, 0.03);
      k.p(dark).box(0.3, 0.3, 0.9, 0.3, -0.42, 0, { b: 0.04 });
      for (let i = -2; i <= 2; i++) k.p({ c: 0xffb45a, r: 0.4, e: 2.2 }).box(0.02, 0.15, 0.05, 0.455, -0.41, i * 0.155, { b: 0.005 });
      k.p(P.copper).cyl(0.09, 0.09, 0.1, 0.56, 0.02, 0, 'x', 6, 0.02);
      k.p(P.brass).ball(0.07, 0.64, 0.02, 0, 12); // nose valve
      k.p(P.gun).cyl(0.245, 0.245, 0.16, 0.5, 0.26, 0.28, 'x', 26);
      k.p(P.steel).pipe(0.27, 0.215, 0.12, 0.57, 0.26, 0.28, 'x', 26);
      k.p(P.gun).cyl(0.26, 0.26, 0.16, 0.5, 0.26, -0.29, 'x', 26);
      k.p(gold).pipe(0.32, 0.245, 0.15, 0.6, 0.26, -0.29, 'x', 30);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.283;
        k.p(gold).box(0.08, 0.06, 0.06, 0.6, 0.26 + Math.cos(a) * 0.325, -0.29 + Math.sin(a) * 0.325, { rx: -a, b: 0.01 });
      }
      k.p(gold).tube(
        [
          [0.62, 0.02, -0.5],
          [0.6, -0.3, -0.62],
          [0.44, -0.7, -0.66],
          [0.3, -1.0, -0.6],
        ],
        0.016,
        6,
      );
      k.both((s) => {
        k.p(P.copper).cyl(0.2, 0.15, 0.2, -0.04, 0.1, s * 0.68, 'z', 18);
        k.p(P.dark).cyl(0.11, 0.11, 0.26, -0.04, 0.1, s * 0.78, 'z', 14);
        k.p(P.brass).pipe(0.25, 0.17, 0.14, -0.04, 0.1, s * 0.93, 'z', 20);
        k.p(P.gun).cyl(0.07, 0.07, 0.4, -0.1, -0.3, s * 0.58, 'y', 10);
      });
      // Officer's cap
      k.p(coatDark).lathe(
        [
          [0.7, 0.56],
          [0.73, 0.6],
          [0.73, 0.78],
          [0.7, 0.82],
        ],
        32,
        -0.02,
        0,
        0,
      );
      k.p(coat).lathe(
        [
          [0.71, 0.8],
          [0.93, 1.06],
          [0.95, 1.13],
          [0.9, 1.18],
          [0.45, 1.27],
          [0, 1.28],
        ],
        32,
        -0.06,
        0.0,
        0,
        { rz: 0.07 },
      );
      k.p(gold).lathe(
        [
          [0.735, 0.62],
          [0.75, 0.65],
          [0.735, 0.68],
        ],
        32,
        -0.02,
        0,
        0,
      );
      k.p(patent).at(0.52, 0.6, 0, { rz: -0.34 }, () => {
        k.prism(
          [
            [-0.12, 0.0],
            [0.42, 0.0],
            [0.45, 0.025],
            [0.42, 0.05],
            [-0.12, 0.06],
          ],
          1.18,
          0,
          0,
          0,
          { b: 0.02 },
        );
      });
      k.p(gold).cyl(0.045, 0.045, 0.05, 0.62, 0.7, 0.56, 'x', 10).cyl(0.045, 0.045, 0.05, 0.62, 0.7, -0.56, 'x', 10);
      k.at(0.83, 0.98, 0, { rz: 0.55 }, () => {
        k.p(gold).cyl(0.2, 0.2, 0.07, 0, 0, 0, 'x', 24);
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * 6.283;
          k.box(0.07, 0.09, 0.075, 0, Math.cos(a) * 0.215, Math.sin(a) * 0.215, { rx: a, b: 0.012 });
        }
        k.p({ c: 0xffffff, r: 0.35, e: 1.6, t: 1 }).cyl(0.1, 0.1, 0.05, 0.035, 0, 0, 'x', 20);
      });
    }),
  jaw: () =>
    make((k) => {
      k.p(enamel).box(0.94, 0.34, 1.06, 0.04, -0.2, 0, { b: 0.12, tx: 1.04, tz: 1.05 });
      k.p(P.steel).box(0.1, 0.15, 0.86, 0.5, -0.06, 0, { b: 0.02 });
      for (let i = -2; i <= 2; i++) k.p({ c: 0xf2ead6, m: 0.1, r: 0.35 }).box(0.07, 0.13, 0.14, 0.52, 0.02, i * 0.165, { b: 0.02 });
      k.p(P.steel).cyl(0.08, 0.08, 0.03, 0.56, -0.24, 0, 'x', 6);
    }),
  stache: () =>
    make((k) => {
      k.p(gold).cyl(0.1, 0.1, 0.3, 0, 0, 0.2, 'z', 18, 0.02);
      k.p(P.gun).cyl(0.115, 0.115, 0.07, 0, 0, 0.36, 'z', 18, 0.015);
    }),
  rod: () =>
    make((k) => {
      k.p({ c: 0xb9c0c8, m: 1, r: 0.16 }).tube(
        [
          [0, 0, 0],
          [0, 0, 0.26],
          [0.0, 0.06, 0.36],
          [-0.02, 0.17, 0.42],
        ],
        0.055,
        12,
      );
      k.p(gold).ball(0.085, -0.02, 0.2, 0.425, 14);
    }),
  brow: () =>
    make((k) => {
      k.p(P.gun).box(0.12, 0.1, 0.46, 0, 0, 0, { b: 0.03 });
      k.p(P.rubber).box(0.16, 0.06, 0.42, 0.02, 0.05, 0, { b: 0.02 });
    }),
  lid: () => make((k) => k.p(enamel).ball(0.232, 0, 0, 0, 22, { from: 0, to: Math.PI / 2 })),
  cigar: () =>
    make((k) => {
      k.p({ c: 0xf3efe6, m: 0, r: 0.2 }).cyl(0.075, 0.06, 0.34, 0.2, 0, 0, 'x', 16, 0.02);
      k.p(P.steel)
        .cyl(0.105, 0.105, 0.12, 0.42, 0, 0, 'x', 6, 0.015)
        .cyl(0.07, 0.07, 0.14, 0.54, 0, 0, 'x', 14, 0.01)
        .tube(
          [
            [0.6, 0.06, 0],
            [0.7, 0.06, 0],
            [0.7, 0, 0],
          ],
          0.014,
          6,
        );
      k.p(P.fire).cyl(0.03, 0.03, 0.05, 0.62, 0, 0, 'x', 8, 0.005);
    }),
};

export class Commander {
  readonly scene = new Scene();
  private cam = new PerspectiveCamera(24, 0.9, 0.1, 40);
  private head = new Object3D();
  private jaw!: Mesh;
  private staches: Mesh[] = [];
  private rods: Mesh[] = [];
  private brows: Mesh[] = [];
  private lids: Mesh[] = [];
  private eyes: Mesh[] = [];
  private cigar!: Mesh;
  private eyeU = [uniform(new Color(1, 0.52, 0.1)), uniform(new Color(1, 0.07, 0.03))];
  private eyeP = [uniform(new Vector4(0, 0, 1, 0)), uniform(new Vector4(0, 0, 1, 0))];
  private alert = uniform(0);
  private body!: Mesh;
  private fx: Fx;
  private target: CanvasTarget | null = null;
  private pipe: RenderPipeline;
  private rt: RenderTarget | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private busy = false;
  private pose: Pose = structuredClone(POSES.neutral);
  mood: Mood = 'neutral';
  private t = 0;
  private blink = 2;
  private blinkT = 0;
  private look = [0, 0];
  private lookT = 0;
  private level = 0;
  private steamT = 0;
  private lamp: PointLight;
  private W = 0;
  private H = 0;
  private acc = 0;

  constructor(
    private renderer: WebGPURenderer,
    private canvas: HTMLCanvasElement,
    detail: Texture,
    smoke: Texture,
    env: Texture,
    biome: Biome,
    team: number,
    fancy: boolean,
  ) {
    const s = this.scene,
      mat = mechMaterial(
        detail,
        biome,
        false,
        { a: uniform(new Vector4(team, 0, 0, 1)) as any, b: uniform(new Vector4(0.35, 0, 0, 0)) as any },
        0.8,
      );
    const add = (g: BufferGeometry, p: Object3D, x = 0, y = 0, z = 0) => {
      const m = new Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      p.add(m);
      return m;
    };
    s.environment = env;
    s.environmentIntensity = 0.42;
    this.body = add(parts.body(), s);
    s.add(this.head);
    add(parts.head(), this.head);
    this.jaw = add(parts.jaw(), this.head, 0, -0.42, 0);
    const st = parts.stache(),
      rod = parts.rod(),
      brow = parts.brow(),
      lid = parts.lid();
    for (const q of [1, -1]) {
      const m = add(st, this.head, 0.62, -0.17, 0);
      m.rotation.y = q > 0 ? 0 : Math.PI;
      const r = add(rod, this.head, 0.62, -0.17, q * 0.34);
      if (q < 0) r.scale.z = -1;
      this.staches.push(m);
      this.rods.push(r);
      this.brows.push(add(brow, this.head, 0.62, 0.55, q * 0.285));
    }
    mat.side = 2;
    this.cigar = add(parts.cigar(), this.head, 0.5, -0.44, 0.3);
    this.cigar.rotation.y = -0.5;
    for (let i = 0; i < 2; i++) {
      // Eyes: emissive lens with an iris that looks around
      const em = new MeshBasicNodeMaterial(),
        p: N = uv().sub(0.5).mul(2),
        pu: N = this.eyeP[i],
        r: N = length(p),
        ir: N = length(p.sub(pu.xy)).div(pu.z),
        c: N = this.eyeU[i],
        ring: N = smoothstep(0.62, 0.56, ir).mul(smoothstep(0.3, 0.36, ir)),
        scan: N = step(0.35, fract(p.y.mul(7).add(time.mul(1.3))))
          .mul(0.15)
          .add(0.85);
      em.colorNode = mix(vec3(0.01, 0.012, 0.015), c.mul(2.6).add(0.12), smoothstep(0.2, 0.14, ir))
        .add(c.mul(ring).mul(1.15).mul(scan))
        .add(c.mul(0.07))
        .mul(smoothstep(1, 0.9, r))
        .mul(float(1).sub(pu.w))
        .add(smoothstep(0.17, 0.1, length(p.sub(vec2(-0.35, 0.4)))).mul(0.7));
      em.opacityNode = step(r, 1);
      em.alphaTest = 0.5;
      const e = new Mesh(new PlaneGeometry(0.44, 0.44), em);
      e.rotation.y = Math.PI / 2;
      e.position.set(0.615, 0.26, i ? -0.29 : 0.28);
      this.head.add(e);
      this.eyes.push(e);
      const l = add(lid, this.head, 0.5, 0.26, i ? -0.29 : 0.28);
      this.lids.push(l);
    }
    // Bunker backdrop
    const bm = new MeshBasicNodeMaterial(),
      u: N = uv(),
      pan: N = vec2(fract(u.x.mul(5)), fract(u.y.mul(4))),
      seam: N = smoothstep(0.03, 0, abs(pan.x.sub(0.5)).sub(0.47).negate())
        .add(smoothstep(0.03, 0, abs(pan.y.sub(0.5)).sub(0.47).negate()))
        .clamp(0, 1),
      cell: N = u.mul(vec2(26, 22)).floor(),
      led: N = step(0.94, fract(sin(cell.x.mul(12.98).add(cell.y.mul(78.2))).mul(43758.5))),
      lp: N = u.mul(vec2(26, 22)).fract().sub(0.5),
      on: N = step(
        0.35,
        fract(
          sin(cell.x.mul(3.1).add(cell.y.mul(7.7)))
            .mul(91)
            .add(time.mul(0.6)),
        ),
      );
    bm.colorNode = mix(vec3(0.035, 0.05, 0.062), vec3(0.012, 0.016, 0.02), seam)
      .mul(smoothstep(1.0, 0.1, length(u.sub(vec2(0.5, 0.55)))))
      .mul(1.6)
      .add(
        vec3(1, 0.55, 0.15)
          .mul(led)
          .mul(on)
          .mul(smoothstep(0.26, 0.14, length(lp)))
          .mul(0.9),
      )
      .add(
        vec3(0.9, 0.05, 0.01)
          .mul(this.alert as N)
          .mul(sin(time.mul(7)).mul(0.5).add(0.5))
          .mul(0.22),
      );
    const bg = new Mesh(new PlaneGeometry(10, 8), bm);
    bg.rotation.y = Math.PI / 2;
    bg.position.set(-3.2, 0, 0);
    s.add(bg);
    const key = new DirectionalLight(0xffe2bd, 3.6);
    key.position.set(4, 4.6, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 14 });
    key.shadow.bias = -0.0012;
    key.shadow.normalBias = 0.02;
    s.add(key);
    const rim = new DirectionalLight(team ? 0xff6a50 : 0x5aa8ff, 5);
    rim.position.set(-3, 2.4, -3.4);
    s.add(rim);
    const fill = new DirectionalLight(0x86b4ff, 0.8);
    fill.position.set(2, -1, -3);
    s.add(fill);
    this.lamp = new PointLight(0xff3010, 0, 9, 1.4);
    this.lamp.position.set(1.6, 1.9, -1.6);
    s.add(this.lamp);
    this.fx = new Fx(s, smoke, biome, 160, 0);
    this.cam.position.set(6.6, 0.15, 0.3);
    this.cam.lookAt(0, 0.12, 0);
    this.pipe = new RenderPipeline(renderer);
    const sp: N = pass(s, this.cam, { samples: 4, type: HalfFloatType }),
      c0: N = sp.getTextureNode(),
      c1: N = fancy ? c0.add(bloom(c0, 0.35, 0.5, 1)) : c0;
    this.pipe.outputColorTransform = false;
    this.pipe.outputNode = vec4((renderOutput(vec4(c1.rgb, 1), ACESFilmicToneMapping, SRGBColorSpace) as N).rgb, 1);
    if ((renderer.backend as any).isWebGPUBackend) this.target = new CanvasTarget(canvas);
    else this.ctx = canvas.getContext('2d');
  }
  setMood(m: Mood) {
    if (m !== this.mood && (m === 'angry' || m === 'panic')) this.steamT = 0.7;
    this.mood = m;
  }

  /** level: 0..1 loudness of the current voice line. */
  update(dt: number, level: number) {
    this.t += dt;
    const t = this.t,
      g = POSES[this.mood],
      p = this.pose,
      k = 1 - Math.exp(-9 * dt);
    this.level += (level - this.level) * (1 - Math.exp(-28 * dt));
    const L = this.level;
    for (const q of ['browL', 'browR', 'tiltL', 'tiltR', 'lid', 'eye', 'shake', 'stache', 'steam'] as const) p[q] += (g[q] - p[q]) * k;
    for (let i = 0; i < 3; i++) p.head[i] += (g.head[i] - p.head[i]) * k * 0.6;
    this.blink -= dt;
    if (this.blink < 0) {
      this.blink = 1.6 + Math.random() * 3.6;
      this.blinkT = 0.16;
    }
    this.blinkT = Math.max(0, this.blinkT - dt);
    this.lookT -= dt;
    if (this.lookT < 0) {
      this.lookT = 0.5 + Math.random() * 2.2;
      const a = this.mood === 'panic' ? 0.42 : L > 0.05 ? 0.08 : 0.3;
      this.look = [(Math.random() - 0.5) * 2 * a, (Math.random() - 0.5) * a];
    }
    const j = p.shake * 0.02,
      n = (f: number, o: number) => Math.sin(t * f + o);
    this.head.position.set(0, n(1.4, 0) * 0.012 + L * 0.045 + n(43, 1) * j, n(37, 2) * j);
    this.head.rotation.set(
      p.head[1] * 0.5 + n(0.7, 1) * 0.02 + n(5.3, 0) * L * 0.05,
      p.head[1] + n(0.5, 0) * 0.07 + n(3.1, 2) * L * 0.09,
      p.head[0] + n(0.9, 3) * 0.015 + L * 0.09 + n(47, 0) * j,
    );
    this.jaw.position.y = -0.42 - L * 0.17;
    this.jaw.rotation.z = -L * 0.2;
    const chug = L * Math.sin(t * 31) * 0.045;
    this.rods.forEach((r, i) => {
      const q = i ? -1 : 1;
      r.position.set(0.62, -0.17 + L * 0.03, q * (0.34 + p.stache * 0.22 + chug * (i ? 1 : -1) + L * 0.05));
      r.rotation.x = -q * (p.stache * 0.5 + L * 0.14);
    });
    this.staches.forEach((m) => (m.position.y = -0.17 + L * 0.03));
    [
      [p.browL, p.tiltL],
      [p.browR, p.tiltR],
    ].forEach(([y, a], i) => {
      const b = this.brows[i],
        q = i ? -1 : 1;
      b.position.y = 0.55 + y * 0.8 + L * 0.02;
      b.rotation.x = -a * q;
    });
    const bl = Math.sin((this.blinkT / 0.16) * Math.PI);
    this.lids.forEach((l, i) => {
      const v = Math.min(1, Math.max(p.lid, bl));
      l.rotation.z = 0.96 - v * 2.26 - (i ? 0.06 : 0);
    });
    this.eyeP.forEach((u) => {
      const v = u.value;
      v.x += (this.look[0] - v.x) * k * 1.4;
      v.y += (this.look[1] - v.y) * k * 1.4;
      v.z = p.eye * (1 + L * 0.06);
      v.w = Math.random() < 0.006 + (this.mood === 'panic' ? 0.05 : 0) ? 0.75 : v.w * 0.7;
    });
    this.cigar.rotation.z = 0.1 + n(1.1, 0) * 0.05 - L * 0.3 + n(9, 0) * L * 0.12;
    this.cigar.position.y = -0.44 - L * 0.07;
    this.body.rotation.z = n(1.4, 0.5) * 0.008;
    this.body.position.y = n(1.4, 0.4) * 0.012;
    const al = this.mood === 'panic' ? 1 : 0;
    this.alert.value += (al - this.alert.value) * k;
    this.lamp.intensity = this.alert.value * (Math.sin(t * 7) * 0.5 + 0.5) * 26;
    this.steamT = Math.max(0, this.steamT - dt);
    const st = Math.max(p.steam * (0.25 + L), this.steamT * 1.5);
    this.head.updateMatrixWorld();
    for (const q of [1, -1])
      if (Math.random() < st * dt * 46)
        this.fx.p(
          PK.Steam,
          -0.04,
          0.1 + this.head.position.y,
          q * 1.05,
          0,
          0.5 + Math.random() * 0.3,
          q * (1.9 + Math.random()),
          0.7,
          0.1,
          0.75,
          0.5,
          0xe8ecef,
          -0.6,
          2.4,
        );
    if (Math.random() < dt * 5) {
      const v = this.cigar.localToWorld(this.fxP.set(0.66, 0, 0));
      this.fx.p(PK.Smoke, v.x, v.y, v.z, 0.05, 0.42, 0.05, 1.8, 0.04, 0.36, 0.22, 0xaeb4ba, -0.05, 0.4);
      if (Math.random() < 0.3)
        this.fx.p(PK.Spark, v.x, v.y, v.z, Math.random() - 0.5, 0.6, Math.random() - 0.5, 0.35, 0.03, 0.01, 1, 0xffb050, 3);
    }
    this.acc += dt;
  }
  private fxP = new Object3D().position;

  /** Rendered at up to 30 Hz; `force` for the first frame. */
  render(force = false) {
    if (!force && this.acc < 1 / 31) return;
    if (!this.canvas.clientWidth) return;
    const w = 340,
      h = 360;
    /* fixed buffer, scaled by CSS */ const dt = Math.min(0.1, this.acc);
    this.acc = 0;
    const r = this.renderer,
      dpr = Math.min(2, devicePixelRatio);
    if (w !== this.W || h !== this.H) {
      this.W = w;
      this.H = h;
      this.cam.aspect = w / h;
      this.cam.fov = w / h < 0.8 ? 27 : 24;
      this.cam.updateProjectionMatrix();
      if (this.target) {
        this.target.setPixelRatio(dpr);
        this.target.setSize(w, h, false);
      } else {
        this.canvas.width = w * dpr;
        this.canvas.height = h * dpr;
        this.rt?.dispose();
        this.rt = new RenderTarget(w * dpr, h * dpr);
      }
    }
    this.cam.updateMatrixWorld();
    this.fx.update(dt, this.cam);
    if (this.target) {
      const old = r.getCanvasTarget();
      r.setCanvasTarget(this.target);
      this.pipe.render();
      r.setCanvasTarget(old);
    } else if (this.rt && !this.busy) {
      const rt = this.rt,
        W = rt.width,
        H = rt.height;
      r.setRenderTarget(rt);
      this.pipe.render();
      r.setRenderTarget(null);
      this.busy = true;
      void r.readRenderTargetPixelsAsync(rt, 0, 0, W, H).then((px: any) => {
        this.busy = false;
        if (rt !== this.rt) return;
        const im = new ImageData(W, H),
          src = new Uint8Array(px.buffer, px.byteOffset, W * H * 4);
        for (let y = 0; y < H; y++) im.data.set(src.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
        this.ctx!.putImageData(im, 0, 0);
      });
    }
  }
}
