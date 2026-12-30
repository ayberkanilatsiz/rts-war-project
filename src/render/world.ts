/** Draws a Sim: owns the scene, animates every machine and turns simulation events into effects. */
import {
  Color,
  DirectionalLight,
  Euler,
  FogExp2,
  HemisphereLight,
  Matrix4,
  PCFShadowMap,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type DataArrayTexture,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import { Cell, N as MAPN, compileMap, type MapDef } from '../data/map';
import { UNITS, UNIT_IDS, BUILDINGS, type BuildingKind, type UnitId } from '../data/units';
import { TICK, type Sim } from '../sim/sim';
import type { Building, SimEvent, Structure, Unit } from '../sim/types';
import { GHOST_LAYER, PartBatch } from './batch';
import { barricadeModel, bridgeModel, bridgeStub, buildBuildings, props, repairPad, type BuildingModel } from './buildings';
import { CameraRig } from './camera';
import { Debris, Fx, PK } from './fx';
import {
  DESERT,
  ghostMaterial,
  TEAM_COLORS,
  NEUTRAL_COLOR,
  makeDetailTexture,
  makeEnvironment,
  makeSmokeTexture,
  makeWaterTexture,
  mechMaterial,
  type Biome,
} from './materials';
import { buildCommon, buildRigs, type BipedRig, type Rig, type TrackPath, type VehicleRig } from './models';
import type { Quality } from './post';
import { Scenery } from './scenery';
import { Terrain, WATER_Y, loadGroundTextures } from './terrain';

export interface Assets {
  rigs: Record<UnitId, Rig>;
  buildings: Record<BuildingKind, BuildingModel>;
  common: ReturnType<typeof buildCommon>;
  tex: { albedo: DataArrayTexture; normal: DataArrayTexture };
  detail: Texture;
  water: Texture;
  smoke: Texture;
}
const breathe = () => new Promise((r) => setTimeout(r));
export async function loadAssets(progress: (f: number, what: string) => void): Promise<Assets> {
  progress(0.02, 'Surveying the canyon');
  const tex = await loadGroundTextures((f) => progress(0.02 + f * 0.4, 'Surveying the canyon'));
  progress(0.45, 'Pouring oil');
  await breathe();
  const detail = makeDetailTexture(),
    water = makeWaterTexture(),
    smoke = makeSmokeTexture();
  progress(0.55, 'Assembling robots');
  await breathe();
  const rigs = buildRigs();
  progress(0.7, 'Raising factories');
  await breathe();
  const buildings = buildBuildings(),
    common = buildCommon();
  return { rigs, buildings, common, tex, detail, water, smoke };
}

const TAU = Math.PI * 2,
  wrap = (a: number) => {
    a %= TAU;
    return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
  };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k,
  clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

interface View {
  id: number;
  type: UnitId;
  x: number;
  z: number;
  y: number;
  phase: number;
  move: number;
  recoil: number;
  barrel: number;
  spin: number;
  spinV: number;
  wheel: number;
  trackL: number;
  trackR: number;
  flash: number;
  tilt: Quaternion;
  muzzle: Vector3[];
  markX: number;
  markZ: number;
  side: number;
  head: number;
  headT: number;
  headGoal: number;
  seen: number;
  born: number;
  heat: number;
  smokeT: number;
  hpShow: number;
  kick: number;
}
interface Wreck {
  type: UnitId;
  team: number;
  base: Matrix4;
  aim: number;
  t: number;
  life: number;
  tp: Vector3 | null;
  tv: Vector3;
  tq: Quaternion;
  tw: Vector3;
  seed: number;
  x: number;
  y: number;
  z: number;
}
export interface Overlay {
  selected: Set<number>;
  hover: number;
  hoverKind: 'own' | 'enemy' | 'neutral' | null;
  showBars: boolean;
}

export class World {
  readonly scene = new Scene();
  readonly camera: CameraRig;
  readonly fx: Fx;
  readonly debris: Debris;
  readonly terrain: Terrain;
  readonly scenery: Scenery;
  sim!: Sim;
  viewer = 0;
  readonly overlay: Overlay = { selected: new Set(), hover: 0, hoverKind: null, showBars: true };
  private batches: PartBatch[] = [];
  private parts = new Map<BufferGeometry, PartBatch>();
  private views = new Map<number, View>();
  private wrecks: Wreck[] = [];
  private sun: DirectionalLight;
  private zoneFlash = new Float32Array(32);
  private flagY: number[] = [];
  private flagTeam: number[] = [];
  private bridges: { geo: BufferGeometry; stub: BufferGeometry; y: number; len: number; w: number; x: number; z: number }[] = [];
  private walls: BufferGeometry[] = [];
  private padGeo: BufferGeometry;
  private time = 0;
  private bhit = new Map<number, number>();
  private gunRecoil = new Map<number, number[]>();
  private bsmoke = 0;
  private down = new Set<number>();
  private treadPts = new Map<UnitId, { x: number; y: number; a: number }[]>();
  private frame = 0;

  constructor(
    private renderer: WebGPURenderer,
    readonly assets: Assets,
    def: MapDef,
    private q: Quality,
    readonly biome: Biome = DESERT,
  ) {
    const map = compileMap(def),
      s = this.scene,
      { common: C, buildings: B, rigs } = assets;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    s.environment = makeEnvironment(renderer, biome);
    s.environmentIntensity = biome.envIntensity;
    s.background = new Color(biome.fog).multiplyScalar(0.7);
    s.fog = new FogExp2(new Color(biome.fog).multiplyScalar(0.72), 0.0036);
    this.sun = new DirectionalLight(biome.sun, biome.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(q.shadow, q.shadow);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 1.6;
    s.add(this.sun, this.sun.target);
    s.add(new HemisphereLight(biome.sky, biome.ground, 0.35));
    this.terrain = new Terrain(map, assets.tex, assets.detail, assets.water, biome, q.marks);
    s.add(this.terrain.mesh, this.terrain.water);
    this.camera = new CameraRig((x, z) => this.terrain.heightAt(x, z));
    this.fx = new Fx(s, assets.smoke, biome, q.particles, q.lights);
    this.fx.density = q.density;
    this.debris = new Debris((x, z) => Math.max(this.terrain.heightAt(x, z), WATER_Y - 0.4), Math.round(260 * q.density));

    const mat = mechMaterial(assets.detail, biome, true),
      gm = ghostMaterial(),
      reg = (g: BufferGeometry | undefined, cap: number, shadow = true, ghost = false) => {
        if (!g || this.parts.has(g)) return;
        const b = new PartBatch(g, mat, cap, shadow, ghost ? gm : undefined);
        this.parts.set(g, b);
        this.batches.push(b);
        s.add(b.mesh);
        if (b.ghost) s.add(b.ghost);
      };
    const unit = (g: BufferGeometry | undefined, cap: number) => reg(g, cap, true, true);
    this.camera.cam.layers.enable(GHOST_LAYER);
    for (const id of UNIT_IDS) {
      const r = rigs[id];
      if (r.kind === 'biped') {
        const c = 104;
        unit(r.parts.pelvis, c);
        unit(r.parts.thigh, c * 2);
        unit(r.parts.shin, c * 2);
        unit(r.parts.torso, c);
        unit(r.parts.head, c);
        unit(r.parts.arm, c);
        unit(r.parts.spin, c);
      } else {
        const c = 70;
        unit(r.parts.hull, c);
        unit(r.parts.turret, c);
        unit(r.parts.gun, c);
        unit(r.parts.spin, c);
        unit(r.parts.wheel, c * 6);
        if (r.tracks) this.treadPts.set(id, treadLoop(r.tracks));
      }
    }
    for (const k in B) {
      const b = B[k as BuildingKind];
      reg(b.body, 14);
      for (const mv of b.movers) reg(mv.geo, 14);
    }
    reg(C.link, 5200, false);
    unit(C.driver, 110);
    for (const g of [C.chunkA, C.chunkB, C.chunkC, C.chunkR]) reg(g, 260);
    reg(C.rocket, 60, false);
    reg(C.shell, 60, false);
    reg(C.bomb, 40);
    // Small loose parts do not count as cover for the silhouettes
    for (const g of [C.link, C.chunkA, C.chunkB, C.chunkC, C.chunkR, C.rocket, C.shell, C.bomb]) this.parts.get(g)!.mesh.renderOrder = 2;
    reg(C.borderPost, 420);
    reg(C.flagPole, 20);
    reg(C.pad, 60);
    reg(C.fortGunBase, 12);
    reg(C.fortGunBarrel, 12);
    reg((this.padGeo = repairPad()), 8);
    for (const b of def.bridges) {
      const x = MAPN / 2 + (b.u + b.v) * Math.SQRT1_2,
        z = MAPN / 2 + (b.v - b.u) * Math.SQRT1_2,
        e = b.len / 2 + 0.4,
        o = Math.SQRT1_2 * e,
        y = Math.max(this.terrain.heightAt(x + o, z + o), this.terrain.heightAt(x - o, z - o)) - 0.12;
      const geo = bridgeModel(b.len + 1, b.w),
        stub = bridgeStub(b.len + 1, b.w);
      reg(geo, 2);
      reg(stub, 2);
      this.bridges.push({ geo, stub, y, len: b.len + 1, w: b.w, x, z });
    }
    def.barricades.forEach((b, i) => {
      const g = barricadeModel(b.len, i + 3);
      reg(g, 2);
      this.walls.push(g);
    });
    this.scenery = new Scenery(
      s,
      map,
      this.terrain,
      assets.tex,
      assets.detail,
      biome,
      q.grass,
      props().map((geo) => ({ geo, mat })),
    );
  }

  setSim(sim: Sim) {
    this.sim = sim;
    this.views.clear();
    this.wrecks.length = 0;
    this.debris.list.length = 0;
    this.down.clear();
    this.flagY = sim.zones.map(() => 1);
    this.flagTeam = sim.zones.map((z) => z.owner);
    this.zoneFlash.fill(0);
    this.overlay.selected.clear();
  }
  private add(g: BufferGeometry | undefined, m: Matrix4, a: number[], b: number[]) {
    if (g) this.parts.get(g)!.add(m, a, b);
  }

  /** Walkable surface height including bridge decks. */
  surface(x: number, z: number): number {
    let h = this.terrain.heightAt(x, z);
    this.bridges.forEach((b, i) => {
      const dx = (x - b.x) * Math.SQRT1_2,
        dz = (z - b.z) * Math.SQRT1_2,
        v = Math.abs(dx + dz),
        u = Math.abs(dx - dz);
      if (v < b.len / 2 + 1 && u < b.w / 2 + 0.6 && !this.sim?.structures.find((s) => s.type === 'bridge' && s.index === i)?.dead)
        h = Math.max(h, lerp(h, b.y + 0.22, clamp(b.len / 2 + 1 - v)));
    });
    return h;
  }

  // ----------------------------------------------------------------------------- unit posing
  private m0 = new Matrix4();
  private m1 = new Matrix4();
  private m2 = new Matrix4();
  private m3 = new Matrix4();
  private m4 = new Matrix4();
  private q0 = new Quaternion();
  private q1 = new Quaternion();
  private e = new Euler();
  private p = new Vector3();
  private one = new Vector3(1, 1, 1);
  private up = new Vector3(0, 1, 0);
  private tv = new Vector3();
  /** out = parent * T(x,y,z) * R(rx,ry,rz) */
  private local(out: Matrix4, parent: Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.q1.setFromEuler(this.e.set(rx, ry, rz, 'YZX'));
    out.compose(this.p.set(x, y, z), this.q1, this.tv.set(sx, sy, sz));
    return out.premultiply(parent);
  }

  private view(u: Unit): View {
    let v = this.views.get(u.id);
    if (!v) {
      v = {
        id: u.id,
        type: u.type,
        x: u.x,
        z: u.z,
        y: this.surface(u.x, u.z),
        phase: Math.random() * TAU,
        move: 0,
        recoil: 0,
        barrel: 0,
        spin: 0,
        spinV: 0,
        wheel: 0,
        trackL: 0,
        trackR: 0,
        flash: 0,
        tilt: new Quaternion(),
        muzzle: [new Vector3(), new Vector3()],
        markX: u.x,
        markZ: u.z,
        side: 1,
        head: 0,
        headT: Math.random() * 4,
        headGoal: 0,
        seen: 0,
        born: this.time,
        heat: 0,
        smokeT: 0,
        hpShow: 0,
        kick: 0,
      };
      this.views.set(u.id, v);
    }
    return v;
  }

  private drawUnit(u: Unit, alpha: number, dt: number) {
    const v = this.view(u),
      d = UNITS[u.type],
      rig = this.assets.rigs[u.type],
      x = lerp(u.px, u.x, alpha),
      z = lerp(u.pz, u.z, alpha),
      dir = u.pdir + wrap(u.dir - u.pdir) * alpha,
      aim = u.paim + wrap(u.aim - u.paim) * alpha;
    const step = Math.hypot(x - v.x, z - v.z),
      y = this.surface(x, z);
    v.x = x;
    v.z = z;
    v.y = d.cls === 'infantry' ? lerp(v.y, y, 1 - Math.exp(-18 * dt)) : lerp(v.y, y, 1 - Math.exp(-14 * dt));
    v.seen = this.frame;
    v.flash = Math.max(0, v.flash - dt * 7);
    v.recoil = Math.max(0, v.recoil - dt * (d.weapon && d.weapon.cooldown > 1.4 && d.weapon.burst < 3 ? 2.6 : 9));
    v.heat = Math.max(0, v.heat - dt * 0.35);
    v.kick = Math.max(0, v.kick - dt * 3.2);
    v.hpShow = Math.max(0, v.hpShow - dt);
    const dmg = 1 - u.hp / u.maxHp,
      sel = this.overlay.selected.has(u.id) ? 0.3 : this.overlay.hover === u.id ? 0.45 : 0,
      manned = d.cls === 'infantry' || u.crew !== null,
      a = [manned ? u.team : -1, d.cls === 'infantry' ? dmg * 0.8 : dmg, v.flash, manned ? 1 : 0],
      b = [(u.id * 0.618) % 1, sel, v.heat, 0],
      ab = d.cls === 'infantry' ? 0 : 1;
    void ab;
    // Fresh from the factory: rise out of the ground like a jack-in-the-box
    if (rig.kind === 'biped') this.drawBiped(u, v, rig, dir, aim, step, dt, a, b);
    else this.drawVehicle(u, v, rig, dir, aim, step, dt, a, b, manned);
    if (u.burning > 0 && Math.random() < dt * 24 * this.fx.density)
      this.fx.p(
        PK.Fire,
        x + (Math.random() - 0.5) * d.radius,
        v.y + 0.4 + Math.random() * 0.8,
        z + (Math.random() - 0.5) * d.radius,
        0,
        1.2,
        0,
        0.45,
        0.3,
        0.8,
        0.8,
      );
  }

  private drawBiped(u: Unit, v: View, r: BipedRig, dir: number, aim: number, step: number, dt: number, a: number[], b: number[]) {
    const moving = clamp(step / Math.max(dt, 1e-4) / (UNITS[u.type].speed * 0.55)),
      P = r.parts;
    v.move = lerp(v.move, moving, 1 - Math.exp(-10 * dt));
    const oldPhase = v.phase;
    v.phase += (step / r.stride) * Math.PI + dt * 0.9 * (1 - v.move);
    const s = Math.sin(v.phase),
      c = Math.cos(v.phase),
      k = v.move;
    if (k > 0.5 && Math.floor(oldPhase / Math.PI) !== Math.floor(v.phase / Math.PI) && Math.random() < 0.7)
      this.fx.p(PK.Dust, v.x, v.y + 0.08, v.z, 0, 0.5, 0, 0.6, 0.2, 0.75, 0.24, this.biome.dust, 0.6, 1.5);
    const inWater = v.y < WATER_Y;
    if (inWater && k > 0.4 && Math.random() < dt * 14) {
      this.fx.p(
        PK.Steam,
        v.x,
        WATER_Y + 0.1,
        v.z,
        (Math.random() - 0.5) * 2,
        1.6,
        (Math.random() - 0.5) * 2,
        0.45,
        0.12,
        0.5,
        0.5,
        0xdfe9e4,
        6,
      );
      if (Math.random() < 0.3) this.fx.ring(2, v.x, WATER_Y + 0.04, v.z, 0.2, 1.3, 0.8, [0.4, 0.5, 0.5]);
    }
    const bob = Math.abs(c) * r.bob * k + Math.sin(v.phase * 0.9) * 0.012 * (1 - k),
      born = clamp((this.time - v.born) * 3),
      repairing = u.repairing > 0;
    this.q0.setFromAxisAngle(this.up, -dir);
    const root = this.m0.compose(this.p.set(v.x, v.y + (this.time < 1 ? 0 : (1 - born) * 0.35), v.z), this.q0, this.one);
    const A = 0.62 * k,
      lean = -0.13 * k;
    this.add(P.pelvis, this.local(this.m1, root, 0, r.hip + bob, 0, s * 0.05 * k, 0, lean * 0.4), a, b);
    for (const sd of [1, -1]) {
      const ph = sd * s,
        lift = Math.max(0, sd * c),
        th = ph * A + 0.12 * (1 - k) * sd + lift * 0.22 * k,
        kn = -(0.1 * (1 - k) + lift * 1.05 * k + 0.12 * k);
      this.add(P.thigh, this.local(this.m1, root, 0, r.hip + bob, sd * r.hipW, sd * 0.05, 0, th), a, b);
      this.add(P.shin, this.local(this.m2, this.m1, 0, -r.thigh, 0, 0, 0, kn - Math.min(0, th * 0.25)), a, b);
    }
    const tw = clamp(wrap(aim - dir), -2.4, 2.4),
      torso = this.local(this.m1, root, -v.kick * 0.05, r.hip + 0.06 + bob, 0, s * 0.045 * k, -tw + s * 0.09 * k, lean + v.kick * 0.1);
    this.add(P.torso, torso, a, b);
    v.headT -= dt;
    if (v.headT < 0) {
      v.headT = 1 + Math.random() * 3.5;
      v.headGoal = u.target || k > 0.4 ? 0 : (Math.random() - 0.5) * 1.8;
    }
    v.head = lerp(v.head, v.headGoal, 1 - Math.exp(-9 * dt));
    this.add(
      P.head,
      this.local(
        this.m2,
        torso,
        r.head[0],
        r.head[1],
        r.head[2],
        Math.sin(v.phase * 0.5) * 0.05 * (1 - k),
        -v.head - s * 0.06 * k,
        0.03 * Math.sin(v.phase * 2) * k,
      ),
      a,
      b,
    );
    const swing = repairing ? Math.sin(this.time * 14) * 0.28 : 0,
      relaxed = u.target || this.sim.time - u.lastFire < 1.6 || repairing ? 0 : 1;
    v.side = lerp(v.side, relaxed, 1 - Math.exp(-8 * dt)); // side doubles as weapon-down blend for infantry
    const arm = this.local(
      this.m2,
      torso,
      r.arm[0] - v.recoil * r.recoil,
      r.arm[1],
      r.arm[2],
      0,
      0,
      -0.34 * v.side + v.recoil * 0.05 + swing + s * 0.04 * k,
    );
    this.add(P.arm, arm, a, b);
    if (P.spin && r.spin) {
      v.spinV = lerp(v.spinV, this.sim.time - u.lastFire < 0.35 ? 34 : 0, 1 - Math.exp(-5 * dt));
      v.spin += v.spinV * dt;
      this.add(P.spin, this.local(this.m3, arm, ...r.spin, v.spin), a, b);
    }
    v.muzzle[0].set(...r.muzzle).applyMatrix4(arm);
    v.muzzle[1].copy(v.muzzle[0]);
    if (repairing && Math.random() < dt * 20) {
      this.fx.sparks(v.muzzle[0].x, v.muzzle[0].y, v.muzzle[0].z, 2, 3, 0x9fd8ff);
      if (Math.random() < 0.3) this.fx.light(v.muzzle[0].x, v.muzzle[0].y + 0.3, v.muzzle[0].z, 0x80c8ff, 14, 0.1, 6);
    }
    if (u.hp < u.maxHp * 0.45 && Math.random() < dt * 5 * this.fx.density)
      this.fx.p(PK.Smoke, v.x, v.y + r.hip + 0.5, v.z, 0, 0.9, 0, 1, 0.16, 0.7, 0.4, 0x3a3532, -0.2);
    if (u.type === 'scorch' && Math.random() < dt * 9)
      this.fx.p(PK.Fire, v.muzzle[0].x, v.muzzle[0].y, v.muzzle[0].z, 0, 0.6, 0, 0.18, 0.12, 0.2, 0.7);
  }

  private drawVehicle(
    u: Unit,
    v: View,
    r: VehicleRig,
    dir: number,
    aim: number,
    step: number,
    dt: number,
    a: number[],
    b: number[],
    manned: boolean,
  ) {
    const c = Math.cos(dir),
      s = Math.sin(dir),
      P = r.parts,
      mobile = UNITS[u.type].speed > 0,
      L = r.tracks ? r.tracks.x1 : 1.1,
      W = r.tracks ? r.tracks.z : 0.8;
    if (mobile) {
      const f = this.surface(v.x + c * L, v.z + s * L),
        k = this.surface(v.x - c * L, v.z - s * L),
        rt = this.surface(v.x - s * W, v.z + c * W),
        lf = this.surface(v.x + s * W, v.z - c * W);
      v.y = lerp(v.y, Math.max((f + k + rt + lf) / 4, this.surface(v.x, v.z) - 0.05), 1 - Math.exp(-14 * dt));
      this.q1.setFromEuler(this.e.set(Math.atan2(lf - rt, 2 * W), 0, Math.atan2(f - k, 2 * L), 'YZX'));
      v.tilt.slerp(this.q1, 1 - Math.exp(-9 * dt));
    }
    const fwd = Math.sign(u.speedNow || 1) * step,
      turn = wrap(dir - (v as any).ld || 0) || 0;
    (v as any).ld = dir;
    const speed = step / Math.max(dt, 1e-4),
      rumble = manned && mobile ? Math.sin(this.time * 38 + u.id) * 0.006 + Math.sin(this.time * 9 + u.id) * speed * 0.0022 : 0;
    this.q0.setFromAxisAngle(this.up, -dir).multiply(v.tilt);
    const ka = wrap(aim - dir),
      root = this.m0.compose(this.p.set(v.x, v.y + rumble, v.z), this.q0, this.one);
    const hull = this.local(this.m1, root, 0, 0, 0, Math.sin(ka) * v.kick * -0.05, 0, Math.cos(ka) * v.kick * 0.06);
    this.add(P.hull, hull, a, b);
    if (r.wheels) {
      v.wheel += fwd / r.wheels.r;
      r.wheels.at.forEach((w) =>
        this.add(
          P.wheel,
          this.local(
            this.m2,
            root,
            w[0],
            w[1],
            w[2],
            0,
            w[0] > 0 ? -clamp((turn / Math.max(dt, 1e-3)) * 0.16, -0.45, 0.45) : 0,
            0,
          ).multiply(this.m3.makeRotationZ(-v.wheel)),
          a,
          b,
        ),
      );
    }
    if (r.tracks) {
      const t = r.tracks,
        pts = this.treadPts.get(u.type)!;
      v.trackL += fwd - turn * t.z;
      v.trackR += fwd + turn * t.z;
      this.drawTreads(root, t, pts, v.trackR, 1, a, b);
      this.drawTreads(root, t, pts, v.trackL, -1, a, b);
    }
    const idle = manned && !u.target && speed < 0.3 ? Math.sin(this.time * 0.5 + u.id) * 0.18 : 0,
      tur = this.local(this.m2, hull, ...r.turret, 0, -ka - idle, manned ? 0 : -0.02);
    this.add(P.turret, tur, a, b);
    const elev = manned ? (r.elevate ?? 0) + (r.elevate ? Math.sin(this.time * 0.4 + u.id) * 0.02 : 0) : -0.12,
      gun = this.local(this.m3, tur, r.gun[0], r.gun[1], r.gun[2], 0, 0, elev).multiply(
        this.m4.makeTranslation(-r.recoil * v.recoil * v.recoil, 0, 0),
      );
    this.add(P.gun, gun, a, b);
    if (P.spin && r.spin) {
      v.spinV = lerp(v.spinV, this.sim.time - u.lastFire < 0.35 ? 40 : 0, 1 - Math.exp(-4 * dt));
      v.spin += v.spinV * dt;
      this.add(P.spin, this.local(this.m4, gun, ...r.spin, v.spin), a, b);
    }
    v.muzzle[0].set(...r.muzzles[0]).applyMatrix4(gun);
    v.muzzle[1].set(...(r.muzzles[1] ?? r.muzzles[0])).applyMatrix4(gun);
    const hx = u.type === 'thumper' ? hull : tur;
    if (manned)
      this.add(
        this.assets.common.driver,
        this.local(
          this.m4,
          hx,
          r.hatch[0],
          r.hatch[1] + (speed > 1 ? Math.sin(this.time * 11 + u.id) * 0.02 : 0),
          r.hatch[2],
          0,
          Math.sin(this.time * 0.7 + u.id * 2) * 0.5,
          0,
          0.95,
          0.95,
          0.95,
        ),
        a,
        b,
      );

    const hp = u.hp / u.maxHp,
      F = this.fx,
      dn = F.density;
    if (manned && mobile && Math.random() < dt * (speed > 0.5 ? 13 : 3) * dn) {
      const e = r.exhaust[(Math.random() * r.exhaust.length) | 0];
      this.p.set(...e).applyMatrix4(hull);
      F.p(PK.Smoke, this.p.x, this.p.y, this.p.z, -c * 0.6, 0.9, -s * 0.6, 0.9, 0.16, 0.75, 0.3, 0x5a5048, -0.4);
    }
    if (hp < 0.6 && Math.random() < dt * (hp < 0.3 ? 16 : 6) * dn)
      F.p(
        PK.Smoke,
        v.x - c * 0.7 + (Math.random() - 0.5) * 0.6,
        v.y + r.height * 0.6,
        v.z - s * 0.7 + (Math.random() - 0.5) * 0.6,
        0,
        1.7,
        0,
        1.7,
        0.4,
        1.9,
        0.55,
        hp < 0.3 ? 0x1c1917 : 0x4c4641,
        -0.3,
      );
    if (hp < 0.28 && Math.random() < dt * 22 * dn)
      F.p(
        PK.Fire,
        v.x - c * 0.7 + (Math.random() - 0.5) * 0.7,
        v.y + r.height * 0.55,
        v.z - s * 0.7 + (Math.random() - 0.5) * 0.7,
        0,
        1.5,
        0,
        0.5,
        0.45,
        0.9,
        0.9,
      );
    if (mobile && speed > 0.6) {
      const gap = r.tracks ? 0.62 : 0.8;
      if (Math.hypot(v.x - v.markX, v.z - v.markZ) > gap) {
        const ox = -s * (r.tracks?.z ?? 0.82),
          oz = c * (r.tracks?.z ?? 0.82),
          w = r.tracks ? r.tracks.w * 0.5 : 0.14;
        if (this.cellAt(v.x, v.z) === Cell.Ground)
          for (const q of [1, -1]) this.terrain.marks.add(v.x + ox * q, v.z + oz * q, gap * 0.56, w, dir, r.tracks ? 0.5 : 0.3, 1);
        v.markX = v.x;
        v.markZ = v.z;
      }
      if (Math.random() < dt * speed * 4.5 * dn) {
        const q = Math.random() < 0.5 ? 1 : -1,
          wet = v.y < WATER_Y + 0.1;
        F.p(
          wet ? PK.Steam : PK.Dust,
          v.x - c * L - s * W * q,
          (wet ? WATER_Y : v.y) + 0.15,
          v.z - s * L + c * W * q,
          -c * 1.2,
          wet ? 1.8 : 0.7,
          -s * 1.2,
          wet ? 0.6 : 1.3,
          0.35,
          wet ? 0.9 : 1.9,
          0.34,
          wet ? 0xdfe9e4 : this.biome.dust,
          wet ? 5 : 0,
          1.4,
        );
      }
    }
  }
  private drawTreads(
    root: Matrix4,
    t: TrackPath,
    pts: { x: number; y: number; a: number }[],
    off: number,
    side: number,
    a: number[],
    b: number[],
  ) {
    const n = pts.length,
      g = this.assets.common.link,
      f = (((off / 0.19) % n) + n) % n,
      i0 = Math.floor(f),
      k = f - i0,
      bb = [b[0], 0, 0, 0],
      aa = [a[0], a[1], 0, 0];
    for (let i = 0; i < n; i++) {
      const p = pts[(i + i0) % n],
        q = pts[(i + i0 + 1) % n];
      this.add(
        g,
        this.local(this.m2, root, lerp(p.x, q.x, k), lerp(p.y, q.y, k), t.z * side, 0, 0, p.a + wrap(q.a - p.a) * k, 1, 1, t.w),
        aa,
        bb,
      );
    }
  }
  private cellAt(x: number, z: number) {
    return this.sim.map.cells[clamp(z | 0, 0, MAPN - 1) * MAPN + clamp(x | 0, 0, MAPN - 1)];
  }

  // ------------------------------------------------------------------- buildings and structures
  private drawBuilding(b: Building, dt: number, puff: boolean) {
    const M = this.assets.buildings[b.type],
      C = this.assets.common,
      y = this.terrain.heightAt(b.x, b.z),
      flash = Math.max(0, (this.bhit.get(b.id) ?? 0) - dt * 6);
    this.bhit.set(b.id, flash);
    const dmg = 1 - b.hp / b.maxHp,
      a = [b.team, b.dead ? 1 : dmg * 0.85, flash * 0.5, b.dead || b.team < 0 ? 0.12 : 1],
      d = [(b.id * 0.37) % 1, this.overlay.hover === b.id ? 0.35 : 0, 0, b.dead ? 0.8 : 0],
      F = this.fx;
    this.q0.setFromAxisAngle(this.up, -b.dir);
    const root = this.m0.compose(this.p.set(b.x, y - (b.dead ? 0.35 : 0), b.z), this.q0, this.one);
    if (b.dead) root.multiply(this.m4.makeRotationX(0.035));
    this.add(M.body, root, a, d);
    const run = b.dead || b.team < 0 ? 0 : b.product || b.type === 'fort' ? 1 : 0.25,
      T = this.time;
    for (const mv of M.movers) {
      const [px, py, pz] = mv.at;
      let rx = 0,
        ry = 0,
        rz = 0;
      if (mv.kind === 'gear') {
        rz = -Math.PI / 2;
        rx = T * mv.speed * run;
      } else if (mv.kind === 'fan') ry = T * mv.speed * run;
      else if (mv.kind === 'core') ry = T * mv.speed * run;
      else if (mv.kind === 'dish') ry = Math.sin(T * mv.speed) * 1.6 * run;
      else if (mv.kind === 'crane') ry = Math.sin(T * mv.speed) * 0.7 * run;
      if (mv.kind === 'gear') {
        this.m2.makeRotationZ(rz);
        this.m3.makeRotationY(rx);
        this.local(this.m1, root, px, py, pz).multiply(this.m2).multiply(this.m3);
      } else this.local(this.m1, root, px, py, pz, rx, ry, rz);
      this.add(mv.geo, this.m1, a, d);
    }
    if (b.type === 'fort') {
      let rec = this.gunRecoil.get(b.id);
      if (!rec) this.gunRecoil.set(b.id, (rec = [0, 0, 0, 0]));
      b.guns.forEach((g, i) => {
        rec![i] = Math.max(0, rec![i] - dt * 3);
        this.q0.setFromAxisAngle(this.up, -g.aim);
        const gb = this.m1.compose(this.p.set(g.x, y + 5.75, g.z), this.q0, this.one);
        this.add(C.fortGunBase, gb, a, d);
        this.add(C.fortGunBarrel, this.local(this.m2, gb, 0.35 - rec![i] * 0.3, 0.42, 0, 0, 0, -0.14), a, d);
      });
    }
    if (b.type === 'repair') {
      this.q0.setFromAxisAngle(this.up, -b.dir);
      this.add(this.padGeo, this.m1.compose(this.p.set(b.padX, this.terrain.heightAt(b.padX, b.padZ), b.padZ), this.q0, this.one), a, d);
    }
    if (puff && !b.dead && run === 1)
      for (const c of M.chimneys) {
        this.p.set(...c).applyMatrix4(root);
        F.p(PK.Smoke, this.p.x, this.p.y + 0.2, this.p.z, 0, 1.5, 0, 2.6 + Math.random(), 0.5, 2.3, 0.34, 0x6a625a, -0.15, 0.5);
      }
    const burn = b.dead ? 0.8 : clamp((dmg - 0.35) * 1.4);
    if (burn > 0 && Math.random() < dt * burn * 26 * F.density) {
      const r = BUILDINGS[b.type];
      this.p
        .set((Math.random() - 0.5) * r.hd * 1.6, M.height * (b.dead ? 0.35 : 0.6) * Math.random() + 0.8, (Math.random() - 0.5) * r.hw * 1.6)
        .applyMatrix4(root);
      F.p(PK.Smoke, this.p.x, this.p.y, this.p.z, 0, 2, 0, 2.6, 0.8, 3.4, 0.6, 0x211d1a, -0.3);
      if (burn > 0.3) F.p(PK.Fire, this.p.x, this.p.y - 0.2, this.p.z, 0, 1.6, 0, 0.6, 0.7, 1.4, 0.9);
    }
  }
  private drawStructure(s: Structure) {
    const flash = this.bhit.get(s.id) ?? 0;
    if (flash > 0) this.bhit.set(s.id, flash - 0.08);
    const a = [-1, (1 - s.hp / s.maxHp) * 0.8, Math.max(0, flash) * 0.4, 1],
      b = [(s.id * 0.31) % 1, this.overlay.hover === s.id ? 0.4 : 0, 0, 0];
    this.q0.setFromAxisAngle(this.up, -s.dir);
    if (s.type === 'bridge') {
      const g = this.bridges[s.index];
      this.add(s.dead ? g.stub : g.geo, this.m0.compose(this.p.set(s.x, g.y, s.z), this.q0, this.one), s.dead ? [-1, 0.9, 0, 0] : a, b);
    } else if (!s.dead)
      this.add(this.walls[s.index], this.m0.compose(this.p.set(s.x, this.terrain.heightAt(s.x, s.z) - 0.05, s.z), this.q0, this.one), a, b);
  }

  // --------------------------------------------------------------------------------- events
  event(ev: SimEvent) {
    const F = this.fx,
      T = this.terrain,
      C = this.assets.common,
      sim = this.sim,
      G = (x: number, z: number) => Math.max(this.surface(x, z), WATER_Y);
    switch (ev.t) {
      case 'fire': {
        const v = this.views.get(ev.id),
          u = sim.unit(ev.id),
          from = this.tmp;
        let dx = ev.tx - ev.x,
          dz = ev.tz - ev.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl;
        dz /= dl;
        if (ev.gun !== undefined) {
          const b = sim.get<Building>(ev.id);
          from.set(ev.x + dx * 1.7, this.terrain.heightAt(ev.x, ev.z) + 6.1, ev.z + dz * 1.7);
          if (b) {
            const r = this.gunRecoil.get(b.id);
            if (r) r[ev.gun] = 1;
          }
        } else if (v) from.copy(v.muzzle[ev.barrel % 2]);
        else from.set(ev.x, G(ev.x, ev.z) + 1.1, ev.z);
        if (v) {
          v.recoil = 1;
          if (ev.weapon === 'shell' || ev.weapon === 'howitzer' || ev.weapon === 'sniper' || ev.weapon === 'rocket') v.kick = 1;
          v.heat = Math.min(0.5, v.heat + (ev.weapon === 'bullet' ? 0.03 : 0.0));
        }
        const team = u?.team ?? sim.get<Building>(ev.id)?.team ?? 0,
          col: [number, number, number] = team === 0 ? [0.35, 0.72, 1] : [1, 0.42, 0.22],
          to = this.tmp2.set(ev.tx, G(ev.tx, ev.tz) + (ev.hit ? 0.85 : 0.1), ev.tz);
        if (ev.weapon === 'bullet') {
          F.muzzle(from.x, from.y, from.z, dx, dz, UNITS[u?.type ?? 'bolt'].cls === 'infantry' ? 0.55 : 0.8, Math.random() < 0.4);
          F.tracer(from, to, 0.11, col, 0.05 + dl * 0.007, 0.4);
          if (ev.hit) F.sparks(to.x, to.y, to.z, 3, 4);
          else F.dirt(to.x, to.y, to.z, 2, 0.6);
          if (Math.random() < 0.5)
            F.p(PK.Spark, from.x - dx * 0.3, from.y, from.z - dz * 0.3, -dz * 2, 2.4, dx * 2, 0.5, 0.07, 0.06, 0.6, 0xd8a040, 12, 0.5);
        } else if (ev.weapon === 'sniper') {
          F.muzzle(from.x, from.y, from.z, dx, dz, 1.05);
          F.tracer(from, to, 0.2, col, 0.34, 1);
          if (ev.hit) F.sparks(to.x, to.y, to.z, 14, 8);
          else F.dirt(to.x, to.y, to.z, 6);
        } else if (ev.weapon === 'flame') F.flame(from.x, from.y, from.z, dx, dz, Math.min(6, dl + 0.5));
        else if (ev.weapon === 'rocket') {
          F.muzzle(from.x, from.y, from.z, dx, dz, 0.7);
          for (let i = 0; i < 6 * F.density; i++)
            F.p(
              PK.Smoke,
              from.x - dx * 1.2,
              from.y,
              from.z - dz * 1.2,
              -dx * (3 + i),
              0.4,
              -dz * (3 + i),
              0.9,
              0.35,
              1.5,
              0.45,
              0xcfc6ba,
              0,
              3,
            );
        } else {
          F.muzzle(from.x, from.y, from.z, dx, dz, ev.weapon === 'howitzer' ? 2.2 : 1.6);
          F.ring(2, ev.x + dx * 2, G(ev.x, ev.z) + 0.12, ev.z + dz * 2, 0.4, 2.6, 0.3, [0.7, 0.5, 0.35]);
          this.camera.kick(ev.x, ev.z, ev.weapon === 'howitzer' ? 0.32 : 0.14);
        }
        break;
      }
      case 'impact': {
        const y = G(ev.x, ev.z),
          s = ev.weapon === 'howitzer' ? 1.55 : ev.weapon === 'rocket' ? 0.85 : 0.75;
        if (ev.surface === 'water') {
          for (let i = 0; i < 26 * F.density; i++) {
            const q = Math.random() * TAU,
              w = Math.random() * 2 * s;
            F.p(
              PK.Steam,
              ev.x,
              WATER_Y,
              ev.z,
              Math.cos(q) * w,
              4 + Math.random() * 5 * s,
              Math.sin(q) * w,
              0.9,
              0.3,
              1.2 * s,
              0.6,
              0xe2ece8,
              11,
              0.4,
            );
          }
          F.ring(2, ev.x, WATER_Y + 0.05, ev.z, 0.5, 4 * s, 0.9, [0.5, 0.65, 0.65]);
          F.p(PK.Glow, ev.x, y, ev.z, 0, 0, 0, 0.15, 3 * s, 2 * s, 0.6, 0xffc080);
        } else {
          F.explosion(ev.x, y, ev.z, s);
          T.marks.add(ev.x, ev.z, 1.5 * s + 0.5, 1.5 * s + 0.5, Math.random() * TAU, 0.75, 0);
          this.debris.burst(ev.x, y, ev.z, Math.round(4 * s), 5 * s, -1, [3], 0.4 * s);
        }
        this.camera.kick(ev.x, ev.z, s * 0.24);
        break;
      }
      case 'attacked': {
        const v = this.views.get(ev.id);
        if (v) v.flash = 1;
        else this.bhit.set(ev.id, 1);
        break;
      }
      case 'death': {
        const v = this.views.get(ev.id),
          d = UNITS[ev.utype],
          y = G(ev.x, ev.z),
          rig = this.assets.rigs[ev.utype];
        if (d.cls === 'infantry') {
          const big = d.hp > 180 ? 1.35 : 1;
          F.explosion(ev.x, y + 0.5, ev.z, 0.4 * big);
          F.sparks(ev.x, y + 1, ev.z, 14, 7);
          this.debris.burst(ev.x, y + 0.8, ev.z, 5, 5.5, ev.team, [0, 1, 1], 0.85 * big);
          this.debris.burst(ev.x, y + 1.2, ev.z, 1, 8, ev.team, [2], 1.15 * big);
          T.marks.add(ev.x, ev.z, 0.8 * big, 0.8 * big, Math.random() * 6, 0.5, 0);
        } else {
          const s = 1.0 + d.radius * 0.45;
          F.explosion(ev.x, y + 0.6, ev.z, s);
          setTimeout(() => F.explosion(ev.x + Math.random() - 0.5, y + 1.1, ev.z + Math.random() - 0.5, s * 0.6), 180);
          this.debris.burst(ev.x, y + 1, ev.z, 11, 8, ev.team, [0, 0, 1, 1, 3], 1.3);
          T.marks.add(ev.x, ev.z, 2.1 * s, 2.1 * s, Math.random() * 6, 0.95, 0);
          this.camera.kick(ev.x, ev.z, 0.7);
          if (rig.kind === 'vehicle') {
            const base = new Matrix4().compose(
                new Vector3(ev.x, v?.y ?? y, ev.z),
                new Quaternion().setFromAxisAngle(this.up, -ev.dir).multiply(v?.tilt ?? new Quaternion()),
                this.one,
              ),
              at = new Vector3(...rig.turret).applyMatrix4(base);
            this.wrecks.push({
              type: ev.utype,
              team: ev.team,
              base,
              aim: Math.random() * 0.8 - 0.4,
              t: 0,
              life: 24,
              tp: at,
              tv: new Vector3((Math.random() - 0.5) * 4, 7 + Math.random() * 3, (Math.random() - 0.5) * 4),
              tq: new Quaternion().setFromAxisAngle(this.up, -ev.dir),
              tw: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9),
              seed: Math.random(),
              x: ev.x,
              y,
              z: ev.z,
            });
          }
        }
        this.views.delete(ev.id);
        break;
      }
      case 'driverKilled': {
        const y = G(ev.x, ev.z) + 1.6;
        F.sparks(ev.x, y, ev.z, 16, 7);
        this.debris.burst(ev.x, y, ev.z, 3, 6, ev.team, [2, 0, 1], 0.9);
        const v = this.views.get(ev.id);
        if (v) v.flash = 1;
        break;
      }
      case 'boarded': {
        const y = G(ev.x, ev.z);
        F.ring(2, ev.x, y + 0.15, ev.z, 0.6, 3.2, 0.5, TEAM_COLORS[ev.team].toArray() as [number, number, number]);
        const v = this.views.get(ev.id);
        if (v) v.flash = 0.7;
        for (let i = 0; i < 6; i++)
          F.p(PK.Smoke, ev.x, y + 1, ev.z, Math.random() - 0.5, 1.6, Math.random() - 0.5, 1, 0.25, 1.1, 0.5, 0x2a2624);
        break;
      }
      case 'captured': {
        const z = sim.zones[ev.zone];
        this.zoneFlash[ev.zone] = 1;
        if (ev.team >= 0) {
          F.ring(2, z.x, T.heightAt(z.x, z.z) + 0.2, z.z, 1, 13, 0.9, TEAM_COLORS[ev.team].toArray() as [number, number, number]);
          for (let i = 0; i < 26 * F.density; i++) {
            const q = Math.random() * TAU;
            F.p(
              PK.Spark,
              z.x,
              T.heightAt(z.x, z.z) + 4.6,
              z.z,
              Math.cos(q) * 5,
              2 + Math.random() * 5,
              Math.sin(q) * 5,
              0.9,
              0.2,
              0.05,
              1,
              ev.team ? 0xff5030 : 0x50a8ff,
              9,
              0.8,
            );
          }
        }
        break;
      }
      case 'produced': {
        const b = sim.get<Building>(ev.building);
        if (b) {
          const y = G(b.exitX, b.exitZ);
          for (let i = 0; i < 10 * F.density; i++)
            F.p(
              PK.Steam,
              b.exitX + (Math.random() - 0.5) * 2.4,
              y + 0.3,
              b.exitZ + (Math.random() - 0.5) * 2.4,
              (Math.random() - 0.5) * 2,
              1 + Math.random(),
              (Math.random() - 0.5) * 2,
              1.2,
              0.5,
              2,
              0.4,
              0xe6e0d6,
              -0.3,
              1,
            );
          F.light(b.exitX, y + 2, b.exitZ, 0xffd9a0, 30, 0.5, 12);
        }
        break;
      }
      case 'buildingDown': {
        const y = G(ev.x, ev.z),
          big = ev.btype === 'fort' ? 2.4 : 1.7,
          r = BUILDINGS[ev.btype];
        for (let i = 0; i < (ev.btype === 'fort' ? 14 : 7); i++)
          setTimeout(() => {
            const x = ev.x + (Math.random() - 0.5) * r.hw * 1.8,
              z = ev.z + (Math.random() - 0.5) * r.hw * 1.8;
            F.explosion(x, y + Math.random() * 4, z, big * (0.5 + Math.random() * 0.6));
            this.debris.burst(x, y + 2, z, 8, 10, ev.team, [0, 1, 3, 3], 1.7);
            this.camera.kick(ev.x, ev.z, 0.6);
          }, i * 170);
        T.marks.add(ev.x, ev.z, r.hw * 1.7, r.hw * 1.7, 0, 0.9, 0);
        this.camera.kick(ev.x, ev.z, 1.2);
        break;
      }
      case 'structureDown': {
        const y = ev.stype === 'bridge' ? 0 : G(ev.x, ev.z);
        for (let i = 0; i < 5; i++)
          setTimeout(() => {
            const x = ev.x + (Math.random() - 0.5) * 8,
              z = ev.z + (Math.random() - 0.5) * 8;
            F.explosion(x, y, z, 1);
            this.debris.burst(x, y + 0.5, z, 7, 8, -1, [1, 3, 3], 1.4);
          }, i * 110);
        this.camera.kick(ev.x, ev.z, 0.9);
        break;
      }
      case 'repair': {
        const t = this.views.get(ev.target);
        if (t && Math.random() < 0.5)
          F.p(PK.Spark, t.x, t.y + 1.2, t.z, (Math.random() - 0.5) * 3, 2.5, (Math.random() - 0.5) * 3, 0.5, 0.14, 0.04, 1, 0x7dffa0, 5);
        break;
      }
      default:
        break;
    }
  }
  private tmp = new Vector3();
  private tmp2 = new Vector3();
  private pc = new Color();

  // --------------------------------------------------------------------------------- update
  update(dt: number, alpha: number) {
    const sim = this.sim,
      F = this.fx,
      C = this.assets.common,
      T = this.terrain;
    this.time += dt;
    this.frame++;
    for (const u of sim.units) this.drawUnit(u, alpha, dt);
    if (this.frame % 60 === 0) for (const [id, v] of this.views) if (v.seen < this.frame - 5) this.views.delete(id);
    this.bsmoke += dt;
    const puff = this.bsmoke > 0.24 / F.density;
    if (puff) this.bsmoke = 0;
    for (const b of sim.buildings) this.drawBuilding(b, dt, puff);
    for (const s of sim.structures) this.drawStructure(s);

    // Projectiles
    for (const p of sim.projectiles) {
      const x = lerp(p.px, p.x, alpha),
        z = lerp(p.pz, p.z, alpha),
        g0 = this.terrain.heightAt(p.sx, p.sz),
        y = lerp(p.py, p.y, alpha) + g0 * (1 - p.t / p.dur) + 0.1,
        dx = p.x - p.px,
        dy = p.y - p.py,
        dz = p.z - p.pz,
        l = Math.hypot(dx, dz) || 1e-3;
      this.q0.setFromEuler(this.e.set(0, -Math.atan2(dz, dx), Math.atan2(dy, l), 'YZX'));
      const m = this.m0.compose(this.p.set(x, y, z), this.q0, this.one);
      this.add(p.kind === 'rocket' ? C.rocket : p.kind === 'shell' ? C.shell : C.bomb, m, [p.team, 0, 0, 1], [0, 0, 0, 0]);
      F.glow(x, y, z, p.kind === 'howitzer' ? 0.9 : 1.3, 0xffa040, 0.7);
      if (p.kind !== 'shell') {
        const n = p.kind === 'rocket' ? 2 : 1;
        for (let i = 0; i < n; i++)
          if (Math.random() < F.density)
            F.p(
              PK.Smoke,
              x - (dx / l) * i * 0.25,
              y,
              z - (dz / l) * i * 0.25,
              0,
              0.25,
              0,
              0.8 + Math.random() * 0.4,
              0.2,
              p.kind === 'rocket' ? 0.95 : 0.6,
              0.42,
              0xb8b0a6,
              -0.1,
            );
      }
    }

    // Wrecks
    this.wrecks = this.wrecks.filter((w) => (w.t += dt) < w.life);
    for (const w of this.wrecks) {
      const r = this.assets.rigs[w.type] as VehicleRig,
        sink = Math.max(0, w.t - w.life + 4) * 0.4,
        a = [w.team, 1, 0, 0],
        ember = Math.max(0, 1 - w.t / 9),
        b = [w.seed, 0, ember * 0.16, 0.45 + 0.4 * Math.min(1, w.t)],
        base = this.m0.copy(w.base);
      base.elements[13] -= sink;
      this.add(r.parts.hull, base, a, b);
      if (r.wheels)
        r.wheels.at.forEach((q, i) => {
          if (i !== 1) this.add(r.parts.wheel, this.local(this.m1, base, ...q), a, b);
        });
      if (r.tracks) {
        const pts = this.treadPts.get(w.type)!;
        for (const s of [1, -1]) this.drawTreads(base, r.tracks, pts, 0, s, a, b);
      }
      if (w.tp) {
        const g = this.terrain.heightAt(w.tp.x, w.tp.z) + 0.25;
        w.tv.y -= 15 * dt;
        w.tp.addScaledVector(w.tv, dt);
        const l = w.tw.length();
        if (l > 0.01) w.tq.premultiply(this.q1.setFromAxisAngle(this.tv.copy(w.tw).divideScalar(l), l * dt));
        if (w.tp.y < g) {
          w.tp.y = g;
          w.tv.multiplyScalar(0.35);
          w.tv.y = Math.abs(w.tv.y) > 0.7 ? Math.abs(w.tv.y) : 0;
          w.tw.multiplyScalar(0.4);
          if (l > 2) F.dirt(w.tp.x, g, w.tp.z, 5);
        }
        const tm = this.m1.compose(this.p.set(w.tp.x, w.tp.y - sink, w.tp.z), w.tq, this.one);
        this.add(r.parts.turret, tm, a, b);
        this.add(r.parts.gun, this.local(this.m2, tm, ...r.gun, 0, 0, -0.1), a, b);
      }
      const k = 1 - w.t / w.life;
      if (Math.random() < dt * 15 * k * F.density)
        F.p(PK.Smoke, w.x + (Math.random() - 0.5), w.y + 0.9, w.z + (Math.random() - 0.5), 0, 2, 0, 2.4, 0.6, 2.8, 0.55, 0x1d1a18, -0.3);
      if (w.t < 11 && Math.random() < dt * 16 * F.density)
        F.p(PK.Fire, w.x + (Math.random() - 0.5) * 1.4, w.y + 0.7, w.z + (Math.random() - 0.5) * 1.4, 0, 1.5, 0, 0.55, 0.6, 1.1, 0.9);
    }
    const geos = [C.chunkA, C.chunkB, C.chunkC, C.chunkR];
    this.debris.update(dt, F, (g, m, team) => this.add(geos[g], m, [team, 0.6, 0, 0], [0.4, 0, 0, 0.25]));

    // Zones: flags, borders, capture rings
    sim.zones.forEach((z, i) => {
      this.zoneFlash[i] = Math.max(0, this.zoneFlash[i] - dt * 0.55);
      const y = T.heightAt(z.x, z.z),
        goal = z.progress > 0 ? 1 - Math.min(1, z.progress) * 0.92 : 1;
      if (this.flagTeam[i] !== z.owner) {
        this.flagTeam[i] = z.owner;
        this.flagY[i] = 0.08;
      }
      this.flagY[i] = lerp(this.flagY[i], goal, 1 - Math.exp(-5 * dt));
      const a = [z.owner, 0.1, 0, 1],
        m = this.m0.makeTranslation(z.x, y, z.z);
      this.add(C.flagPole, m, a, [i / 13, 0, 0, 0]);
      this.q0.setFromAxisAngle(this.up, 0.55 + Math.sin(this.time * 0.3 + i) * 0.12);
      this.scenery.flags.add(this.m1.compose(this.p.set(z.x, y + 1.1 + this.flagY[i] * 3.05, z.z), this.q0, this.one), a, [
        i * 0.37,
        0,
        0,
        0,
      ]);
      for (const p of z.pads)
        this.add(C.pad, this.m1.makeTranslation(p.x, T.heightAt(p.x, p.z) - 0.02, p.z), [z.owner, 0.2, 0, 1], [i * 0.2, 0, 0, 0]);
      const c = z.owner < 0 ? NEUTRAL_COLOR : TEAM_COLORS[z.owner];
      F.mark(
        4,
        z.x,
        y + 0.14,
        z.z,
        3,
        z.progress > 0 && z.capTeam >= 0 ? TEAM_COLORS[z.capTeam] : c,
        z.contested ? 0.55 + 0.45 * Math.sin(this.time * 12) : 0.55,
        z.progress > 0 ? z.progress : z.owner < 0 ? 0 : 1,
      );
    });
    for (const p of this.scenery.borderPosts)
      this.add(C.borderPost, p.m, [sim.zones[p.zone].owner, 0.1, 0, sim.zones[p.zone].owner < 0 ? 0.25 : 1], [0.5, 0, 0, 0]);
    T.updateZones(sim, this.zoneFlash);

    // Overlays
    const sel = this.overlay.selected;
    for (const u of sim.units) {
      const v = this.views.get(u.id)!,
        on = sel.has(u.id),
        hov = this.overlay.hover === u.id,
        d = UNITS[u.type];
      if (u.lastHit > sim.time - 0.1) v.hpShow = 2.4;
      if (on) F.mark(0, v.x, v.y + 0.16, v.z, d.radius * 1.35 + 0.25, this.pc.set(0x8dffb0), 1, 0, this.time * 0.6);
      else if (hov)
        F.mark(
          0,
          v.x,
          v.y + 0.16,
          v.z,
          d.radius * 1.35 + 0.25,
          this.pc.set(u.team === this.viewer ? 0x8dffb0 : u.team < 0 ? 0xffd45a : 0xff5038),
          0.8,
          0,
          this.time,
        );
      if (this.overlay.showBars && (on || hov || v.hpShow > 0))
        F.bar(
          v.x,
          v.y + (d.cls === 'infantry' ? 2.35 : (this.assets.rigs[u.type] as VehicleRig).height + 0.7),
          v.z,
          d.cls === 'infantry' ? 1.15 : 1.2 + d.radius * 0.6,
          u.hp / u.maxHp,
          0,
          on || hov ? 1 : Math.min(1, v.hpShow),
        );
    }
    if (this.overlay.showBars)
      for (const b of sim.buildings)
        if (!b.dead && (this.overlay.hover === b.id || sim.time - b.lastHit < 4))
          F.bar(
            b.x,
            T.heightAt(b.x, b.z) + this.assets.buildings[b.type].height + 1,
            b.z,
            b.type === 'fort' ? 5 : 3.4,
            b.hp / b.maxHp,
            0,
            1,
          );

    for (const b of this.batches) b.flush();
    this.scenery.flags.flush();
    this.camera.update(dt);
    F.update(dt, this.camera.cam);
    T.marks.flush(this.renderer);
    this.updateSun();
  }

  private updateSun() {
    const c = this.camera,
      d = this.tmp.set(...this.biome.sunDir).normalize(),
      half = clamp(c.dist * 0.72, 24, 58),
      cam = this.sun.shadow.camera,
      k = (half * 2) / this.sun.shadow.mapSize.x;
    if (Math.abs(cam.right - half) > 1.5) {
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.near = 1;
      cam.far = 170;
      cam.updateProjectionMatrix();
    }
    // Snap to whole shadow texels so edges do not crawl while panning
    const f = this.tmp2
        .set(-Math.cos(c.yaw), 0, -Math.sin(c.yaw))
        .multiplyScalar(half * 0.12)
        .add(c.target),
      r = this.p.crossVectors(this.up, d).normalize(),
      up = this.tv.crossVectors(d, r);
    const a = Math.round(f.dot(r) / k) * k,
      b = Math.round(f.dot(up) / k) * k,
      e = f.dot(d);
    f.set(0, 0, 0).addScaledVector(r, a).addScaledVector(up, b).addScaledVector(d, e);
    this.sun.target.position.copy(f);
    this.sun.position.copy(f).addScaledVector(d, 85);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
  }
  /** World position to CSS pixels; the flag tells whether it is on screen. */
  project(x: number, y: number, z: number, out: [number, number, boolean] = [0, 0, false]): [number, number, boolean] {
    const v = this.proj.set(x, y, z).project(this.camera.cam);
    out[0] = (v.x * 0.5 + 0.5) * innerWidth;
    out[1] = (0.5 - v.y * 0.5) * innerHeight;
    out[2] = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.2;
    return out;
  }
  private proj = new Vector3();
  unitPos(id: number): View | undefined {
    return this.views.get(id);
  }
}

/** Evenly spaced points along a tank track. */
function treadLoop(t: TrackPath): { x: number; y: number; a: number }[] {
  const out: { x: number; y: number; a: number }[] = [],
    r = (t.y1 - t.y0) / 2,
    cy = (t.y0 + t.y1) / 2,
    L = t.x1 - t.x0 - 0,
    straight = Math.max(0.1, L),
    arc = Math.PI * r,
    len = straight * 2 + arc * 2,
    n = Math.round(len / 0.19);
  for (let i = 0; i < n; i++) {
    let s = (i / n) * len;
    if (s < straight) out.push({ x: t.x1 - s, y: t.y0, a: Math.PI });
    else if ((s -= straight) < arc) {
      const q = s / r;
      out.push({ x: t.x0 - Math.sin(q) * r, y: cy - Math.cos(q) * r, a: Math.PI - q });
    } else if ((s -= arc) < straight) out.push({ x: t.x0 + s, y: t.y1, a: 0 });
    else {
      const q = (s - straight) / r;
      out.push({ x: t.x1 + Math.sin(q) * r, y: cy + Math.cos(q) * r, a: -q });
    }
  }
  return out;
}
void TICK;
