/**
 * Headless, fixed-step battle simulation. No rendering or browser APIs in here:
 * the same class runs in the game, in the menu's background battle and in the Node tests.
 */
import { Cell, N, compileMap, uv2xz, type CompiledMap, type MapDef } from '../data/map';
import {
  BUILDINGS,
  DEFAULT_PRODUCT,
  FORT_GUN,
  POP_CAP,
  UNITS,
  productionSpeed,
  type ArmorClass,
  type UnitId,
  type Weapon,
} from '../data/units';
import { Nav } from './nav';
import {
  NEUTRAL,
  type Building,
  type Command,
  type Entity,
  type Order,
  type Projectile,
  type SimEvent,
  type Structure,
  type Unit,
  type Zone,
} from './types';

export const TICK = 1 / 20;
const FLAG_R = 3;
const CAPTURE_TIME = 2;
const FORT_CAPTURE_TIME = 7;
const FORT_CAPTURE_R = 9.5;
/** The gates only give way once the fort is this damaged. */
export const FORT_BREACH = 0.5;
/** Minimum production speed of a fort, so a cornered army can still fight back. */
const FORT_MIN_RATE = 1.7;
const REPAIR_PAD_R = 7;
const TAU = Math.PI * 2;

const angDiff = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return d;
};
const turnTo = (a: number, b: number, max: number) => {
  const d = angDiff(a, b);
  return a + Math.max(-max, Math.min(max, d));
};

export class Sim {
  readonly map: CompiledMap;
  readonly nav: Nav;
  time = 0;
  tick = 0;
  units: Unit[] = [];
  buildings: Building[] = [];
  structures: Structure[] = [];
  zones: Zone[] = [];
  projectiles: Projectile[] = [];
  events: SimEvent[] = [];
  over: { winner: number; reason: 'destroyed' | 'captured' } | null = null;
  /** Production multiplier per team, used by the easy difficulty. */
  prodScale = [1, 1];
  stats = [0, 1].map(() => ({ built: 0, lost: 0, kills: 0, captured: 0, hijacked: 0 }));
  private byId = new Map<number, Entity>();
  private nextId = 1;
  private rngState: number;
  private grid: Unit[][] = Array.from({ length: 24 * 24 }, () => []);
  private pathQ: Unit[] = [];
  private lastPop = [-99, -99];
  private groupSeq = 1;

  constructor(def: MapDef, seed = 1) {
    this.rngState = (seed * 2654435761) >>> 0 || 1;
    this.map = compileMap(def);
    this.nav = new Nav(this.map);
    this.setup(def);
  }

  rand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.rngState = x;
    return x / 4294967296;
  }

  get<T extends Entity = Entity>(id: number): T | undefined {
    return this.byId.get(id) as T | undefined;
  }
  unit(id: number): Unit | undefined {
    const e = this.byId.get(id);
    return e?.kind === 'unit' ? e : undefined;
  }

  // ------------------------------------------------------------------------------------ setup

  private setup(def: MapDef) {
    def.zones.forEach((zd, i) => {
      const [x, z] = uv2xz(zd.u, zd.v);
      const zone: Zone = {
        id: i,
        name: zd.name,
        owner: zd.hq ?? NEUTRAL,
        hq: zd.hq ?? -1,
        x,
        z,
        progress: 0,
        capTeam: NEUTRAL,
        contested: false,
        building: 0,
        neighbours: [],
        pads: zd.pads.map(([du, dv]) => {
          const [px, pz] = uv2xz(zd.u + du, zd.v + dv);
          return { x: px, z: pz, unit: 0 };
        }),
      };
      this.zones.push(zone);
      if (zd.building) {
        const b = zd.building,
          bd = BUILDINGS[b.kind];
        const [bx, bz] = uv2xz(zd.u + b.du, zd.v + b.dv);
        // All buildings face the default camera (+v).
        const dir = Math.PI / 4;
        const [padX, padZ] = uv2xz(zd.u + b.du, zd.v + b.dv - Math.sign(b.dv || 1) * (bd.hd + 1.8));
        const e: Building = {
          kind: 'building',
          id: this.nextId++,
          type: b.kind,
          zone: i,
          team: zone.owner,
          x: bx,
          z: bz,
          dir,
          hp: bd.hp,
          maxHp: bd.hp,
          level: b.level,
          product: DEFAULT_PRODUCT[b.kind] ?? null,
          progress: 0,
          blocked: false,
          exitX: bx,
          exitZ: bz,
          padX,
          padZ,
          rallyX: bx,
          rallyZ: bz,
          customRally: false,
          dead: false,
          lastHit: -99,
          guns: [],
          occupy: 0,
          occupyTeam: NEUTRAL,
        };
        if (b.kind === 'fort') {
          for (const [gu, gv] of [
            [-4.4, -3.7],
            [4.4, -3.7],
            [-4.4, 3.7],
            [4.4, 3.7],
          ]) {
            const [gx, gz] = uv2xz(zd.u + gu, zd.v + gv);
            e.guns.push({ x: gx, z: gz, aim: dir, cooldown: this.rand(), target: 0 });
          }
        }
        this.buildings.push(e);
        this.byId.set(e.id, e);
        zone.building = e.id;
      }
    });
    def.bridges.forEach((b, index) => {
      const [x, z] = uv2xz(b.u, b.v);
      const cells: number[] = [];
      for (let k = 0; k < N * N; k++) {
        if (this.map.cells[k] !== Cell.Bridge) continue;
        if (Math.hypot((k % N) + 0.5 - x, ((k / N) | 0) + 0.5 - z) < b.len * 0.75) cells.push(k);
      }
      this.addStructure('bridge', index, x, z, Math.PI / 4, 1500, cells);
    });
    def.barricades.forEach((b, index) => {
      const [x, z] = uv2xz(b.u, b.v);
      const cells: number[] = [];
      const cu = Math.cos(b.angle),
        cv = Math.sin(b.angle);
      for (let k = 0; k < N * N; k++) {
        const dx = (k % N) + 0.5 - x,
          dz = ((k / N) | 0) + 0.5 - z;
        const u = (dx - dz) * Math.SQRT1_2,
          v = (dx + dz) * Math.SQRT1_2;
        if (Math.abs(u * cu + v * cv) < b.len / 2 && Math.abs(-u * cv + v * cu) < 1.25 && this.map.cells[k] === Cell.Ground) cells.push(k);
      }
      this.addStructure('barricade', index, x, z, Math.PI / 4 - b.angle, 620, cells);
    });
    this.rebuildNav();
    for (const b of this.buildings) if (b.team >= 0) this.placeExit(b, b.team);

    // Zone adjacency from the cell map.
    const adj = this.zones.map(() => new Set<number>());
    for (let j = 1; j < N; j++)
      for (let i = 1; i < N; i++) {
        const a = this.map.zone[j * N + i],
          b = this.map.zone[j * N + i - 1],
          c = this.map.zone[(j - 1) * N + i];
        if (a !== b) {
          adj[a].add(b);
          adj[b].add(a);
        }
        if (a !== c) {
          adj[a].add(c);
          adj[c].add(a);
        }
      }
    this.zones.forEach((q, i) => {
      q.neighbours = [...adj[i]];
    });

    for (const n of def.neutrals) {
      const [x, z] = uv2xz(n.u, n.v);
      this.spawn(n.type, NEUTRAL, x, z, Math.PI / 4 + Math.PI + n.dir, false);
    }
    for (const team of [0, 1]) {
      const s = team === 0 ? 1 : -1;
      const hq = def.zones.find((q) => q.hq === team)!;
      for (const u of def.start) {
        const [x, z] = uv2xz(hq.u + u.du * s, hq.v + u.dv * s);
        this.spawn(u.type, team, x, z, team === 0 ? Math.PI * 1.25 : Math.PI / 4);
      }
    }
    this.events = [];
  }

  private addStructure(type: Structure['type'], index: number, x: number, z: number, dir: number, hp: number, cells: number[]) {
    const e: Structure = {
      kind: 'structure',
      id: this.nextId++,
      type,
      index,
      x,
      z,
      dir,
      hp,
      maxHp: hp,
      dead: false,
      team: NEUTRAL,
      cells,
      lastHit: -99,
    };
    this.structures.push(e);
    this.byId.set(e.id, e);
  }

  private rebuildNav() {
    const extra = new Uint8Array(N * N);
    for (const s of this.structures) {
      if (s.type === 'barricade' ? !s.dead : s.dead) for (const k of s.cells) extra[k] = 1;
    }
    for (const b of this.buildings) {
      const d = BUILDINGS[b.type];
      for (let j = Math.floor(b.z - 9); j < b.z + 9; j++)
        for (let i = Math.floor(b.x - 9); i < b.x + 9; i++) {
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const dx = i + 0.5 - b.x,
            dz = j + 0.5 - b.z;
          const u = (dx - dz) * Math.SQRT1_2,
            v = (dx + dz) * Math.SQRT1_2;
          if (Math.abs(u) < d.hw + 0.1 && Math.abs(v) < d.hd + 0.1) extra[j * N + i] = 1;
        }
    }
    this.nav.rebuild((k) => extra[k] === 1);
  }

  spawn(type: UnitId, team: number, x: number, z: number, dir: number, manned = true): Unit {
    const d = UNITS[type];
    const u: Unit = {
      kind: 'unit',
      id: this.nextId++,
      type,
      team,
      x,
      z,
      px: x,
      pz: z,
      dir,
      pdir: dir,
      aim: dir,
      paim: dir,
      hp: d.hp,
      maxHp: d.hp,
      crew: d.cls !== 'infantry' && manned ? 'bolt' : null,
      order: null,
      queue: [],
      path: null,
      pathI: 0,
      pathWait: false,
      target: 0,
      cooldown: this.rand() * 0.6,
      burstLeft: 0,
      burstT: 0,
      scanT: this.rand() * 0.3,
      homeX: x,
      homeZ: z,
      speedNow: 0,
      stuckT: 0,
      stuckN: 0,
      lastX: x,
      lastZ: z,
      lastHit: -99,
      lastFire: -99,
      healT: -99,
      burning: 0,
      repairing: 0,
      dead: false,
      zone: this.map.zone[this.nav.idx(x, z)],
      bornT: this.time,
      calm: 0,
      kills: 0,
    };
    this.units.push(u);
    this.byId.set(u.id, u);
    if (d.cls === 'turret') for (const q of this.zones) for (const p of q.pads) if (Math.hypot(p.x - x, p.z - z) < 1) p.unit = u.id;
    return u;
  }

  // --------------------------------------------------------------------------------- queries

  pop(team: number): number {
    let n = 0;
    for (const u of this.units) if (u.team === team) n++;
    return n;
  }
  zonesOf(team: number): number {
    let n = 0;
    for (const q of this.zones) if (q.owner === team) n++;
    return n;
  }
  speedOf(team: number): number {
    return productionSpeed(this.zonesOf(team) / this.zones.length) * this.prodScale[team];
  }
  fort(team: number): Building {
    return this.buildings.find((b) => b.type === 'fort' && this.zones[b.zone].hq === team)!;
  }
  /** Seconds until the current product rolls out. */
  timeLeft(b: Building): number {
    if (!b.product || b.team < 0) return 0;
    return ((1 - b.progress) * UNITS[b.product].buildTime) / Math.max(0.05, this.buildRate(b));
  }
  buildRate(b: Building): number {
    if (b.dead) return 0;
    const sp = b.type === 'fort' ? Math.max(FORT_MIN_RATE * this.prodScale[b.team], this.speedOf(b.team)) : this.speedOf(b.team);
    return sp * (0.5 + 0.5 * (b.hp / b.maxHp));
  }
  products(b: Building): { id: UnitId; level: number; locked: boolean }[] {
    return Object.entries(BUILDINGS[b.type].products).map(([id, level]) => ({ id: id as UnitId, level: level!, locked: level! > b.level }));
  }

  // -------------------------------------------------------------------------------- commands

  issue(cmd: Command) {
    if (this.over) return;
    switch (cmd.c) {
      case 'stop':
        for (const u of this.owned(cmd.ids, cmd.team)) {
          u.order = null;
          u.queue = [];
          u.path = null;
          u.target = 0;
          u.homeX = u.x;
          u.homeZ = u.z;
          u.calm = this.time + 12;
        }
        break;
      case 'eject':
        for (const u of this.owned(cmd.ids, cmd.team)) if (UNITS[u.type].cls !== 'infantry') this.eject(u);
        break;
      case 'product': {
        const b = this.get<Building>(cmd.building);
        if (!b || b.team !== cmd.team || b.product === cmd.product) return;
        if (this.products(b).some((p) => p.id === cmd.product && !p.locked)) {
          b.product = cmd.product;
          b.progress *= 0.35;
          b.blocked = false;
        }
        break;
      }
      case 'rally': {
        const b = this.get<Building>(cmd.building);
        if (!b || b.team !== cmd.team) return;
        const p = this.nav.nearest(cmd.x, cmd.z, 1, this.nav.idx(b.exitX, b.exitZ));
        if (p) {
          [b.rallyX, b.rallyZ] = p;
          b.customRally = true;
        }
        break;
      }
      case 'order':
        this.order(cmd);
        break;
    }
  }

  private owned(ids: number[], team: number): Unit[] {
    return ids.map((i) => this.unit(i)).filter((u): u is Unit => !!u && !u.dead && u.team === team);
  }

  private order(cmd: Extract<Command, { c: 'order' }>) {
    let us = this.owned(cmd.ids, cmd.team);
    if (!us.length) return;
    const type = cmd.order;
    const target = cmd.target !== undefined && type !== 'capture' ? this.get(cmd.target) : undefined;
    if (type === 'board') {
      const v = target as Unit | undefined;
      const inf = us.filter((u) => UNITS[u.type].cls === 'infantry');
      if (!v || v.crew || !inf.length) {
        this.events.push({ t: 'badOrder', team: cmd.team, reason: 'board' });
        return;
      }
      inf.sort(
        (a, b) =>
          UNITS[a.type].power + Math.hypot(a.x - v.x, a.z - v.z) * 0.1 - (UNITS[b.type].power + Math.hypot(b.x - v.x, b.z - v.z) * 0.1),
      );
      this.assign(inf[0], { type: 'board', x: v.x, z: v.z, target: v.id }, cmd.queue);
      return;
    }
    if (type === 'repair') {
      us = us.filter((u) => u.type === 'spanner');
      if (!us.length || !target) {
        this.events.push({ t: 'badOrder', team: cmd.team, reason: 'repair' });
        return;
      }
      for (const u of us) this.assign(u, { type, x: target.x, z: target.z, target: target.id }, cmd.queue);
      return;
    }
    const movers = us.filter((u) => UNITS[u.type].speed > 0);
    if (type === 'attack') {
      if (!target) return;
      for (const u of us) this.assign(u, { type, x: target.x, z: target.z, target: target.id }, cmd.queue);
      return;
    }
    if (type === 'hold') {
      for (const u of us) this.assign(u, { type, x: u.x, z: u.z }, cmd.queue);
      return;
    }
    if (!movers.length) {
      this.events.push({ t: 'badOrder', team: cmd.team, reason: 'immobile' });
      return;
    }
    let { x, z } = cmd;
    if (type === 'retreat') {
      // Head for the closest friendly repair centre, or home.
      for (const u of movers) {
        let best = this.fort(cmd.team),
          bd = Math.hypot(best.x - u.x, best.z - u.z) + 12;
        for (const b of this.buildings)
          if (b.type === 'repair' && b.team === cmd.team && !b.dead) {
            const d = Math.hypot(b.x - u.x, b.z - u.z);
            if (d < bd) {
              bd = d;
              best = b;
            }
          }
        const a = this.rand() * TAU,
          r = best.type === 'fort' ? 9 : 5;
        const side =
          best.type === 'fort'
            ? [best.x + Math.cos(a) * r, best.z + Math.sin(a) * r]
            : [best.padX + Math.cos(a) * 2, best.padZ + Math.sin(a) * 2];
        this.assign(u, { type, x: side[0], z: side[1] }, cmd.queue);
      }
      return;
    }
    if (type === 'capture') {
      const q = this.zones[cmd.target!];
      x = q.x;
      z = q.z;
    } else {
      const probe = this.nav.nearest(x, z, 1, this.nav.idx(movers[0].x, movers[0].z));
      if (!probe) {
        this.events.push({ t: 'badOrder', team: cmd.team, reason: 'unreachable' });
        return;
      }
      if (Math.hypot(probe[0] - x, probe[1] - z) > 6) this.events.push({ t: 'badOrder', team: cmd.team, reason: 'unreachable' });
      [x, z] = probe;
    }
    // Formation: rings of slots, big units in the middle rows, keeping relative left/right order.
    const group = this.groupSeq++;
    let cx = 0,
      cz = 0;
    for (const u of movers) {
      cx += u.x;
      cz += u.z;
    }
    cx /= movers.length;
    cz /= movers.length;
    const face = Math.atan2(z - cz, x - cx),
      fx = Math.cos(face),
      fz = Math.sin(face);
    const maxR = Math.max(...movers.map((u) => UNITS[u.type].radius));
    const gap = maxR * 2 + 0.55;
    const cols = Math.max(1, Math.ceil(Math.sqrt(movers.length * 1.6)));
    const sorted = [...movers].sort(
      (a, b) => UNITS[b.type].hp / (UNITS[b.type].weapon?.range ?? 9) - UNITS[a.type].hp / (UNITS[a.type].weapon?.range ?? 9),
    );
    for (let r = 0; r * cols < sorted.length; r++) {
      const row = sorted.slice(r * cols, (r + 1) * cols);
      row.sort((a, b) => (a.x - cx) * -fz + (a.z - cz) * fx - ((b.x - cx) * -fz + (b.z - cz) * fx));
      row.forEach((u, i) => {
        const side = (i - (row.length - 1) / 2) * gap,
          back = -r * gap;
        let tx = x + fx * back - fz * side,
          tz = z + fz * back + fx * side;
        if (movers.length === 1) {
          tx = x;
          tz = z;
        }
        const need = this.nav.need(UNITS[u.type].radius);
        const p =
          this.nav.ok(tx, tz, need) && this.nav.los(x, z, tx, tz, 1)
            ? [tx, tz]
            : (this.nav.nearest(x + (tx - x) * 0.3, z + (tz - z) * 0.3, need, this.nav.idx(u.x, u.z)) ?? [x, z]);
        this.assign(u, { type, x: p[0], z: p[1], target: type === 'capture' ? cmd.target : undefined, group }, cmd.queue);
      });
    }
  }

  private assign(u: Unit, o: Order, queue?: boolean) {
    if (queue && u.order) {
      u.queue.push(o);
      return;
    }
    u.queue = [];
    this.begin(u, o);
  }

  private begin(u: Unit, o: Order | null) {
    u.order = o;
    u.path = null;
    u.pathI = 0;
    u.stuckT = 0;
    u.stuckN = 0;
    u.target = 0;
    u.repairing = 0;
    if (!o) {
      u.homeX = u.x;
      u.homeZ = u.z;
      return;
    }
    if (o.type === 'attack') u.target = o.target!;
    if (o.type !== 'hold' && UNITS[u.type].speed > 0) this.requestPath(u);
  }

  private requestPath(u: Unit) {
    if (!u.pathWait) {
      u.pathWait = true;
      this.pathQ.push(u);
    }
  }

  private finish(u: Unit) {
    const n = u.queue.shift() ?? null;
    this.begin(u, n);
  }

  private eject(v: Unit) {
    if (!v.crew) return;
    const r = UNITS[v.type].radius + 0.9;
    const a = v.dir + Math.PI * 0.5;
    const p = this.nav.nearest(v.x + Math.cos(a) * r, v.z + Math.sin(a) * r, 1) ?? [v.x, v.z];
    const team = v.team;
    const u = this.spawn(v.crew, team, p[0], p[1], a);
    v.crew = null;
    v.team = NEUTRAL;
    v.order = null;
    v.queue = [];
    v.path = null;
    v.target = 0;
    v.speedNow = 0;
    v.calm = this.time + 30;
    u.order = { type: 'hold', x: u.x, z: u.z }; // do not hop straight back in
    this.events.push({ t: 'ejected', id: v.id, team, x: p[0], z: p[1] });
  }

  // ------------------------------------------------------------------------------------ step

  step() {
    this.time += TICK;
    this.tick++;
    for (let i = 0; i < 14 && this.pathQ.length; i++) {
      const u = this.pathQ.shift()!;
      u.pathWait = false;
      if (u.dead || !u.order) continue;
      const d = UNITS[u.type];
      u.path = this.nav.path(u.x, u.z, u.order.x, u.order.z, d.radius, d.cls === 'vehicle');
      u.pathI = 0;
      if (!u.path) this.finish(u);
    }
    for (const c of this.grid) c.length = 0;
    for (const u of this.units) {
      u.px = u.x;
      u.pz = u.z;
      u.pdir = u.dir;
      u.paim = u.aim;
      this.grid[Math.min(23, (u.z / 5) | 0) * 24 + Math.min(23, (u.x / 5) | 0)].push(u);
    }
    if (!this.over) {
      for (const u of this.units) if (!u.dead) this.updateUnit(u);
      this.collide();
      this.updateZones();
      for (const b of this.buildings) this.updateBuilding(b);
    }
    this.updateProjectiles();
    if (this.units.some((u) => u.dead))
      this.units = this.units.filter((u) => {
        if (u.dead) this.byId.delete(u.id);
        return !u.dead;
      });
  }

  near(x: number, z: number, r: number, fn: (u: Unit, d: number) => void) {
    const i0 = Math.max(0, ((x - r) / 5) | 0),
      i1 = Math.min(23, ((x + r) / 5) | 0);
    const j0 = Math.max(0, ((z - r) / 5) | 0),
      j1 = Math.min(23, ((z + r) / 5) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        for (const u of this.grid[j * 24 + i]) {
          if (u.dead) continue;
          const d = Math.hypot(u.x - x, u.z - z);
          if (d <= r) fn(u, d);
        }
  }

  private updateUnit(u: Unit) {
    const d = UNITS[u.type];
    u.zone = this.map.zone[this.nav.idx(u.x, u.z)];
    if (u.burning > 0) {
      u.burning -= TICK;
      u.hp -= 7 * TICK;
      if (u.hp <= 0) {
        this.kill(u, 0);
        return;
      }
    }
    if (d.cls !== 'infantry' && !u.crew) {
      u.speedNow = 0;
      return;
    }
    const o = u.order;

    // --- target selection
    u.scanT -= TICK;
    let tgt = u.target ? this.get(u.target) : undefined;
    if (
      tgt &&
      (tgt.dead ||
        (tgt.kind === 'unit' && tgt.team === NEUTRAL && o?.type !== 'attack') ||
        (tgt.kind !== 'structure' && tgt.team === u.team))
    ) {
      tgt = undefined;
      u.target = 0;
      if (o?.type === 'attack') {
        this.finish(u);
        return;
      }
    }
    const w = d.weapon;
    const passive = o && (o.type === 'retreat' || o.type === 'board' || o.type === 'repair');
    if (w && u.scanT <= 0 && o?.type !== 'attack') {
      u.scanT = 0.25 + this.rand() * 0.1;
      const chase = !o || o.type === 'attackMove' || o.type === 'capture';
      const r = d.speed > 0 && chase && u.type !== 'spanner' ? Math.max(w.range + 3, Math.min(d.sight, w.range + 5)) : w.range;
      const t = this.acquire(u.x, u.z, u.team, w, r);
      u.target = t;
      tgt = t ? this.get(t) : undefined;
    }

    // --- engagement
    let hold = false,
      faceTarget = false;
    if (w && tgt) {
      const reach = w.range + this.radiusOf(tgt) * 0.8;
      const dist = Math.hypot(tgt.x - u.x, tgt.z - u.z);
      const inRange = dist <= reach && dist >= (w.minRange ?? 0) && (w.kind === 'howitzer' || this.nav.canShoot(u.x, u.z, tgt.x, tgt.z));
      if (inRange) {
        faceTarget = true;
        this.tryFire(u, tgt, w);
        // Stop to shoot, except when explicitly told to move.
        if (o?.type === 'attack' || o?.type === 'attackMove' || !o) hold = true;
        if (o?.type === 'capture' && dist < w.range * 0.75) hold = tgt.kind === 'unit' && UNITS[tgt.type].cls !== 'turret';
      } else if (o?.type === 'attack') {
        if ((!u.path && !u.pathWait) || (tgt.kind === 'unit' && Math.hypot(o.x - tgt.x, o.z - tgt.z) > 3)) {
          o.x = tgt.x;
          o.z = tgt.z;
          if (tgt.kind !== 'unit' && dist < reach + 1) {
            /* walls and forts: accept being close */
          }
          this.requestPath(u);
        }
      } else if (
        !o &&
        d.speed > 0 &&
        u.type !== 'spanner' &&
        u.type !== 'needle' &&
        w.kind !== 'howitzer' &&
        Math.hypot(u.homeX - u.x, u.homeZ - u.z) < 9
      ) {
        // Idle robots step forward a little to join a fight.
        this.steer(u, tgt.x, tgt.z, d.speed * 0.85);
        this.aimAt(u, tgt.x, tgt.z);
        return;
      }
    } else if (o?.type === 'attack' && !tgt) {
      this.finish(u);
      return;
    }
    if (!w && o?.type === 'attack') {
      this.finish(u);
      return;
    }

    if (faceTarget && tgt) this.aimAt(u, tgt.x, tgt.z);
    else if (d.hasTurret && d.speed > 0) u.aim = turnTo(u.aim, u.dir, 2.2 * TICK);

    // --- engineers
    if (u.type === 'spanner') {
      if (this.updateEngineer(u)) return;
    }

    // --- semi-autonomous idle behaviour: hop into nearby free vehicles and grab loose flags
    if (
      !o &&
      !tgt &&
      this.time >= u.calm &&
      d.cls === 'infantry' &&
      this.tick % 10 === u.id % 10 &&
      u.type !== 'needle' &&
      u.type !== 'spanner'
    ) {
      let v: Unit | undefined,
        bd = 7;
      this.near(u.x, u.z, 7, (c, dd) => {
        if (
          UNITS[c.type].cls !== 'infantry' &&
          !c.crew &&
          this.time >= c.calm &&
          dd < bd &&
          !this.units.some((q) => q.order?.type === 'board' && q.order.target === c.id && q.team === u.team)
        ) {
          bd = dd;
          v = c;
        }
      });
      if (v) {
        this.assign(u, { type: 'board', x: v.x, z: v.z, target: v.id });
        return;
      }
      const q = this.zones[u.zone];
      if (q.owner !== u.team && q.hq < 0 && Math.hypot(q.x - u.x, q.z - u.z) < 10) {
        this.assign(u, { type: 'capture', x: q.x, z: q.z, target: q.id });
        return;
      }
    }

    // --- boarding
    if (o?.type === 'board') {
      const v = this.unit(o.target!);
      if (!v || v.dead || v.crew) {
        this.finish(u);
        return;
      }
      // Vehicles parked against a wall cannot always be touched, so the end of the path counts as arriving.
      const gap = Math.hypot(v.x - u.x, v.z - u.z) - UNITS[v.type].radius - d.radius,
        end = u.path?.[u.path.length - 1];
      if (gap < 0.55 || (gap < 2.4 && (u.stuckN > 0 || (!!end && Math.hypot(end[0] - u.x, end[1] - u.z) < 0.6 + d.radius * 0.25)))) {
        v.crew = u.type;
        v.team = u.team;
        v.order = null;
        v.queue = [];
        v.homeX = v.x;
        v.homeZ = v.z;
        v.aim = v.dir;
        this.stats[u.team].hijacked++;
        const next = u.queue;
        u.dead = true; // the robot now lives inside the vehicle
        if (next.length) {
          v.queue = next;
          this.finish(v);
        }
        this.events.push({ t: 'boarded', id: v.id, team: u.team, utype: v.type, x: v.x, z: v.z });
        return;
      }
    }

    // --- movement
    if (d.speed <= 0 || hold || o?.type === 'hold' || !o) {
      this.brake(u);
      return;
    }
    if (!u.path) {
      this.brake(u);
      return;
    }
    const wp = u.path[u.pathI];
    const last = u.pathI === u.path.length - 1;
    const dw = Math.hypot(wp[0] - u.x, wp[1] - u.z);
    if (dw < (last ? 0.35 + d.radius * 0.25 : 0.9 + d.radius * 0.6)) {
      if (!last) u.pathI++;
      else if (o.type === 'capture') {
        const q = this.zones[o.target!];
        if (q.owner === u.team || q.hq >= 0) this.finish(u);
        else this.brake(u);
        return;
      } else if (o.type === 'attack') {
        u.path = null;
        this.brake(u);
        return;
      } else {
        this.finish(u);
        return;
      }
    }
    let sp = d.speed;
    const k = this.nav.idx(u.x, u.z);
    if (this.map.cells[k] === Cell.Ford) sp *= 0.6;
    else if (d.cls === 'vehicle' && this.map.road[k] < 0.2) sp *= 1.22;
    if (o.type === 'retreat') sp *= 1.12;
    if (u.hp < u.maxHp * 0.3 && d.cls === 'vehicle') sp *= 0.75;
    this.steer(u, u.path[u.pathI][0], u.path[u.pathI][1], last ? Math.min(sp, Math.max(1.2, dw * 3.2)) : sp);

    // --- unstick
    u.stuckT += TICK;
    if (u.stuckT > 0.9) {
      const moved = Math.hypot(u.x - u.lastX, u.z - u.lastZ);
      u.lastX = u.x;
      u.lastZ = u.z;
      u.stuckT = 0;
      if (moved < d.speed * 0.18) {
        u.stuckN++;
        const togo = Math.hypot(o.x - u.x, o.z - u.z);
        if ((togo < 3.4 + d.radius && u.stuckN >= 1 && o.type !== 'capture' && o.type !== 'board') || u.stuckN > 9) {
          this.finish(u);
          return;
        }
        this.requestPath(u);
      } else if (moved > d.speed * 0.5) u.stuckN = 0;
    }
    void passive;
  }

  private aimAt(u: Unit, x: number, z: number) {
    const d = UNITS[u.type],
      a = Math.atan2(z - u.z, x - u.x);
    if (d.hasTurret) u.aim = turnTo(u.aim, a, (d.cls === 'turret' ? d.turn : 3.6) * TICK);
    else {
      u.aim = a;
      if (u.speedNow < 0.5) u.dir = turnTo(u.dir, a, d.turn * TICK);
    }
  }

  private brake(u: Unit) {
    u.speedNow *= 0.6;
    if (u.speedNow < 0.05) u.speedNow = 0;
  }

  private steer(u: Unit, tx: number, tz: number, speed: number) {
    const d = UNITS[u.type];
    let ax = tx - u.x,
      az = tz - u.z;
    const l = Math.hypot(ax, az) || 1;
    ax /= l;
    az /= l;
    // Sidestep units that are in the way.
    let sx = 0,
      sz = 0;
    this.near(u.x, u.z, d.radius + 2.6, (o, dist) => {
      if (o === u || dist < 1e-3) return;
      const ox = (o.x - u.x) / dist,
        oz = (o.z - u.z) / dist;
      const ahead = ox * ax + oz * az;
      if (ahead < 0.35) return;
      const gap = dist - d.radius - UNITS[o.type].radius;
      if (gap > 1.3) return;
      const side = ax * oz - az * ox >= 0 ? -1 : 1;
      const k = (1 - Math.max(0, gap) / 1.3) * (o.speedNow > 0.5 && Math.cos(o.dir) * ax + Math.sin(o.dir) * az > 0.3 ? 0.25 : 1);
      sx += -az * side * k;
      sz += ax * side * k;
    });
    ax += sx * 0.9;
    az += sz * 0.9;
    const want = Math.atan2(az, ax);
    let v: number;
    if (d.cls === 'infantry') {
      u.dir = turnTo(u.dir, want, d.turn * TICK);
      v = speed * Math.max(0.25, Math.cos(angDiff(u.dir, want)));
    } else {
      u.dir = turnTo(u.dir, want, d.turn * TICK);
      const c = Math.cos(angDiff(u.dir, want));
      v = speed * (c > 0.75 ? c : Math.max(0, c) * 0.35);
    }
    u.speedNow += (v - u.speedNow) * (d.cls === 'infantry' ? 0.4 : 0.14);
    this.move(u, Math.cos(u.dir) * u.speedNow * TICK, Math.sin(u.dir) * u.speedNow * TICK);
  }

  private move(u: Unit, dx: number, dz: number) {
    const need = Math.min(this.nav.need(UNITS[u.type].radius), Math.max(1, this.nav.clear[this.nav.idx(u.x, u.z)]));
    if (this.nav.ok(u.x + dx, u.z + dz, need)) {
      u.x += dx;
      u.z += dz;
    } else if (this.nav.ok(u.x + dx, u.z, need)) u.x += dx;
    else if (this.nav.ok(u.x, u.z + dz, need)) u.z += dz;
    else u.speedNow *= 0.5;
  }

  private collide() {
    for (const u of this.units) {
      if (u.dead) continue;
      const d = UNITS[u.type];
      this.near(u.x, u.z, d.radius + 2, (o, dist) => {
        if (o.id <= u.id) return;
        const e = UNITS[o.type],
          min = d.radius + e.radius;
        if (dist >= min) return;
        let nx = u.x - o.x,
          nz = u.z - o.z;
        if (dist < 1e-3) {
          const a = (u.id * 2.4) % TAU;
          nx = Math.cos(a);
          nz = Math.sin(a);
        } else {
          nx /= dist;
          nz /= dist;
        }
        const weight = (q: Unit) => {
          const qd = UNITS[q.type];
          if (qd.speed === 0 || (qd.cls === 'vehicle' && !q.crew)) return 1e4;
          return qd.radius ** 3 * (q.order?.type === 'hold' ? 6 : 1);
        };
        const mu = weight(u),
          mo = weight(o),
          push = (min - dist) * 0.45;
        if (mu < 1e4) this.move(u, nx * push * (mo / (mu + mo)), nz * push * (mo / (mu + mo)));
        if (mo < 1e4) this.move(o, -nx * push * (mu / (mu + mo)), -nz * push * (mu / (mu + mo)));
      });
    }
  }

  // ---------------------------------------------------------------------------------- combat

  radiusOf(e: Entity): number {
    if (e.kind === 'unit') return UNITS[e.type].radius;
    if (e.kind === 'building') return Math.min(BUILDINGS[e.type].hw, BUILDINGS[e.type].hd);
    return 1.8;
  }

  private armorOf(e: Entity): [ArmorClass, number] {
    if (e.kind === 'unit') return [UNITS[e.type].cls === 'infantry' ? 'inf' : 'veh', UNITS[e.type].armor];
    if (e.kind === 'building') return ['bld', BUILDINGS[e.type].armor];
    return ['bld', 3];
  }

  private acquire(x: number, z: number, team: number, w: Weapon, r: number): number {
    let best = 0,
      bs = -1e9;
    this.near(x, z, r, (e, dist) => {
      if (e.team === team || e.team === NEUTRAL) return;
      if (dist < (w.minRange ?? 0)) return;
      const cls: ArmorClass = UNITS[e.type].cls === 'infantry' ? 'inf' : 'veh';
      let s = w.mult[cls] * 10 - dist * 0.55 + (1 - e.hp / e.maxHp) * 3;
      if (w.kind === 'sniper' && cls === 'veh') s += 6 * UNITS[e.type].exposure;
      if (dist > w.range) s -= 6;
      if (s > bs && (w.kind === 'howitzer' || this.nav.canShoot(x, z, e.x, e.z))) {
        bs = s;
        best = e.id;
      }
    });
    if (!best) {
      for (const b of this.buildings) {
        if (b.type !== 'fort' || b.team === team || b.dead) continue;
        if (Math.hypot(b.x - x, b.z - z) < r + 3) best = b.id;
      }
    }
    return best;
  }

  private tryFire(u: Unit, t: Entity, w: Weapon) {
    u.cooldown -= TICK;
    if (u.burstLeft > 0) {
      u.burstT -= TICK;
      while (u.burstLeft > 0 && u.burstT <= 0) {
        u.burstT += w.burstDelay;
        this.shoot(u, u.id, t, w, w.burst - u.burstLeft);
        u.burstLeft--;
      }
      return;
    }
    if (u.cooldown > 0) return;
    const a = Math.atan2(t.z - u.z, t.x - u.x);
    if (Math.abs(angDiff(UNITS[u.type].hasTurret ? u.aim : u.dir, a)) > 0.22) return;
    u.cooldown = w.cooldown * (0.92 + this.rand() * 0.16);
    u.burstLeft = w.burst;
    u.burstT = 0;
  }

  private shoot(
    u: { x: number; z: number; team: number; lastFire?: number },
    owner: number,
    t: Entity,
    w: Weapon,
    barrel: number,
    gun?: number,
  ) {
    if (u.lastFire !== undefined) u.lastFire = this.time;
    const dist = Math.hypot(t.x - u.x, t.z - u.z);
    if (w.kind === 'bullet' || w.kind === 'sniper') {
      const moving = t.kind === 'unit' && t.speedNow > 2 ? 0.88 : 1;
      const hit = this.rand() < w.accuracy * moving * (1 - 0.25 * (dist / w.range));
      const s = hit ? 0.35 : 1.5;
      const tx = t.x + (this.rand() - 0.5) * 2 * s,
        tz = t.z + (this.rand() - 0.5) * 2 * s;
      this.events.push({ t: 'fire', id: owner, weapon: w.kind, x: u.x, z: u.z, tx, tz, hit, gun, barrel });
      if (hit) this.damage(t, w.dmg, w, owner, u.team);
    } else if (w.kind === 'flame') {
      const a = Math.atan2(t.z - u.z, t.x - u.x);
      this.events.push({ t: 'fire', id: owner, weapon: 'flame', x: u.x, z: u.z, tx: t.x, tz: t.z, hit: true, barrel });
      this.near(u.x, u.z, w.range + 1, (e, dd) => {
        if (e.team === u.team || e.team === NEUTRAL) return;
        const da = Math.abs(angDiff(a, Math.atan2(e.z - u.z, e.x - u.x)));
        if (da < 0.38 || dd < 1.2) {
          this.damage(e, w.dmg, w, owner, u.team);
          if (!e.dead) e.burning = Math.max(e.burning, 2);
        }
      });
      if (t.kind !== 'unit') this.damage(t, w.dmg, w, owner, u.team);
    } else {
      const spread = (1 - w.accuracy) * dist * 0.35;
      let tx = t.x + (this.rand() - 0.5) * spread,
        tz = t.z + (this.rand() - 0.5) * spread;
      let dur = Math.max(0.05, dist / w.speed);
      if (w.kind !== 'rocket' && t.kind === 'unit' && t.speedNow > 0.5) {
        // Lead the target a little.
        tx += Math.cos(t.dir) * t.speedNow * dur * 0.7;
        tz += Math.sin(t.dir) * t.speedNow * dur * 0.7;
      }
      if (w.kind === 'howitzer') dur = 0.9 + dist / w.speed;
      const y = gun !== undefined ? 6.2 : 1.5;
      this.events.push({ t: 'fire', id: owner, weapon: w.kind, x: u.x, z: u.z, tx, tz, hit: true, gun, barrel });
      this.projectiles.push({
        id: this.nextId++,
        kind: w.kind,
        team: u.team,
        weapon: w,
        owner,
        x: u.x,
        z: u.z,
        y,
        px: u.x,
        pz: u.z,
        py: y,
        sx: u.x,
        sz: u.z,
        sy: y,
        tx,
        tz,
        target: w.kind === 'rocket' ? t.id : 0,
        t: 0,
        dur,
        dead: false,
      });
    }
  }

  private updateProjectiles() {
    for (const p of this.projectiles) {
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.t += TICK;
      if (p.target) {
        const t = this.get(p.target);
        if (t && !t.dead) {
          p.tx += (t.x - p.tx) * 0.5;
          p.tz += (t.z - p.tz) * 0.5;
        } else p.target = 0;
      }
      const k = Math.min(1, p.t / p.dur);
      p.x = p.sx + (p.tx - p.sx) * k;
      p.z = p.sz + (p.tz - p.sz) * k;
      const arc = p.kind === 'howitzer' ? 11 : p.kind === 'rocket' ? 0.9 : 0.25;
      p.y = p.sy + (0.6 - p.sy) * k + Math.sin(k * Math.PI) * arc;
      if (k >= 1) {
        p.dead = true;
        const c = this.map.cells[this.nav.idx(p.x, p.z)];
        this.events.push({
          t: 'impact',
          weapon: p.kind,
          x: p.x,
          z: p.z,
          splash: p.weapon.splash,
          surface: c === Cell.Water || c === Cell.Ford ? 'water' : 'ground',
        });
        this.explode(p.x, p.z, p.weapon, p.owner, p.team);
      }
    }
    if (this.projectiles.some((p) => p.dead)) this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  private explode(x: number, z: number, w: Weapon, owner: number, team: number) {
    this.near(x, z, w.splash + 2, (e, dist) => {
      if (e.team === team) return;
      const gap = Math.max(0, dist - UNITS[e.type].radius);
      if (gap < w.splash) this.damage(e, w.dmg * (1 - 0.7 * (gap / w.splash)), w, owner, team);
    });
    const hit = (e: Building | Structure) => {
      if (e.dead || (e.kind === 'building' && e.team === team)) return;
      const dx = x - e.x,
        dz = z - e.z,
        u = (dx - dz) * Math.SQRT1_2,
        v = (dx + dz) * Math.SQRT1_2;
      const near =
        e.kind === 'building'
          ? Math.abs(u) < BUILDINGS[e.type].hw + 0.8 && Math.abs(v) < BUILDINGS[e.type].hd + 0.8
          : e.cells.some((k) => Math.hypot((k % N) + 0.5 - x, ((k / N) | 0) + 0.5 - z) < 1.2);
      if (near) this.damage(e, w.dmg, w, owner, team);
    };
    // Stray shells never flatten neutral factories; only aimed shots do.
    const shooter = this.get(owner);
    const aimed = shooter?.kind === 'unit' ? shooter.target : 0;
    for (const b of this.buildings) if (b.team !== NEUTRAL || b.id === aimed) hit(b);
    for (const s of this.structures) if (s.type === 'barricade' || s.id === aimed) hit(s);
  }

  damage(e: Entity, amount: number, w: Weapon, owner: number, team: number) {
    if (e.dead || this.over) return;
    const [cls, armor] = this.armorOf(e);
    const dmg = Math.max(amount * 0.2, amount * w.mult[cls] - armor * (w.kind === 'flame' ? 0.3 : w.kind === 'bullet' ? 0.45 : 1));
    e.hp -= dmg;
    const first = this.time - e.lastHit > 6;
    e.lastHit = this.time;
    if (e.kind === 'unit') {
      if (first && e.team >= 0) this.events.push({ t: 'attacked', id: e.id, team: e.team, x: e.x, z: e.z, what: 'unit' });
      const d = UNITS[e.type];
      if (e.hp <= 0) {
        this.kill(e, owner);
        return;
      }
      if (e.crew && this.rand() < w.driverKill * d.exposure) {
        const was = e.team;
        e.crew = null;
        e.team = NEUTRAL;
        e.order = null;
        e.queue = [];
        e.path = null;
        e.target = 0;
        e.speedNow = 0;
        this.stats[was].lost++;
        if (team >= 0) this.stats[team].kills++;
        this.events.push({ t: 'driverKilled', id: e.id, x: e.x, z: e.z, by: owner, team: was });
        return;
      }
      // Idle units under fire from outside their reach respond.
      if (!e.order && !e.target && UNITS[e.type].speed > 0) {
        const s = this.get(owner);
        if (s && !s.dead && s.kind === 'unit' && s.team !== e.team && d.weapon && Math.hypot(s.x - e.x, s.z - e.z) < d.sight + 6)
          this.assign(e, { type: 'attackMove', x: e.x + (s.x - e.x) * 0.6, z: e.z + (s.z - e.z) * 0.6 });
      }
    } else if (e.kind === 'building') {
      if (first && e.team >= 0)
        this.events.push({ t: 'attacked', id: e.id, team: e.team, x: e.x, z: e.z, what: e.type === 'fort' ? 'fort' : 'building' });
      if (e.hp <= 0) {
        e.hp = 0;
        e.dead = true;
        e.progress = 0;
        this.events.push({ t: 'buildingDown', id: e.id, btype: e.type, team: e.team, x: e.x, z: e.z });
        if (e.type === 'fort') this.finishGame(1 - this.zones[e.zone].hq, 'destroyed');
      }
    } else if (e.hp <= 0) {
      e.hp = 0;
      e.dead = true;
      this.events.push({ t: 'structureDown', id: e.id, stype: e.type, x: e.x, z: e.z });
      this.rebuildNav();
      if (e.type === 'bridge') for (const u of this.units) if (!u.dead && e.cells.includes(this.nav.idx(u.x, u.z))) this.kill(u, owner);
      for (const u of this.units) if (u.path && u.order) this.requestPath(u);
    }
  }

  private kill(u: Unit, by: number) {
    if (u.dead) return;
    u.dead = true;
    for (const q of this.zones) for (const p of q.pads) if (p.unit === u.id) p.unit = 0;
    if (u.team >= 0) this.stats[u.team].lost++;
    const k = by ? this.get(by) : undefined;
    if (k && k.team >= 0 && k.team !== u.team) {
      this.stats[k.team].kills++;
      if (k.kind === 'unit') k.kills++;
    }
    this.events.push({ t: 'death', id: u.id, utype: u.type, team: u.team, x: u.x, z: u.z, dir: u.dir, by });
    // Lucky drivers crawl out of the wreck, slightly on fire.
    if (u.crew && UNITS[u.type].cls !== 'infantry' && this.rand() < 0.3 && this.nav.ok(u.x, u.z, 1)) {
      const r = this.spawn(u.crew, u.team, u.x, u.z, this.rand() * TAU);
      r.hp = r.maxHp * 0.45;
      r.burning = 1.5;
    }
  }

  private finishGame(winner: number, reason: 'destroyed' | 'captured') {
    if (this.over) return;
    this.over = { winner, reason };
    this.events.push({ t: 'over', winner, reason });
  }

  // --------------------------------------------------------------------------------- engineers

  /** Returns true when the engineer is busy and should not move this tick. */
  private updateEngineer(u: Unit): boolean {
    const o = u.order;
    let t: Entity | undefined;
    if (o?.type === 'repair') {
      t = this.get(o.target!);
      const enemy = t && t.kind !== 'structure' && t.team !== u.team && t.team !== NEUTRAL;
      if (!t || (t.dead && t.kind === 'unit') || enemy || t.hp >= t.maxHp) {
        this.finish(u);
        return false;
      }
    } else if (!o) {
      if (this.tick % 12 === u.id % 12 || !u.repairing) {
        u.repairing = 0;
        let bd = 10;
        const consider = (e: Entity, dist: number) => {
          if (e.hp < e.maxHp * 0.98 && dist < bd && e !== u) {
            bd = dist;
            u.repairing = e.id;
          }
        };
        if (this.tick % 12 === u.id % 12) {
          this.near(u.x, u.z, 10, (e, dd) => {
            if (UNITS[e.type].cls !== 'infantry' && (e.team === u.team || e.team === NEUTRAL)) consider(e, dd);
          });
          for (const b of this.buildings) if (b.team === u.team) consider(b, Math.hypot(b.x - u.x, b.z - u.z) - 3);
          for (const s of this.structures) if (s.type === 'bridge') consider(s, Math.hypot(s.x - u.x, s.z - u.z) - 5);
          if (u.repairing)
            this.assign(u, { type: 'repair', x: this.get(u.repairing)!.x, z: this.get(u.repairing)!.z, target: u.repairing });
        }
      }
      return false;
    } else return false;
    const reach =
      t.kind === 'unit'
        ? UNITS[t.type].radius + 1.7
        : t.kind === 'building'
          ? Math.max(BUILDINGS[t.type].hw, BUILDINGS[t.type].hd) + 2.4
          : 9.5;
    if (Math.hypot(t.x - u.x, t.z - u.z) > reach) {
      if (t.kind === 'unit' && Math.hypot(o!.x - t.x, o!.z - t.z) > 2) {
        o!.x = t.x;
        o!.z = t.z;
        this.requestPath(u);
      }
      if (!u.path && !u.pathWait) this.requestPath(u);
      return false;
    }
    this.brake(u);
    u.path = null;
    u.dir = turnTo(u.dir, Math.atan2(t.z - u.z, t.x - u.x), 10 * TICK);
    u.aim = u.dir;
    const rate = t.kind === 'unit' ? 26 : t.kind === 'building' ? 38 : 70;
    t.hp = Math.min(t.maxHp, t.hp + rate * TICK);
    u.lastFire = this.time;
    if (this.tick % 5 === 0) this.events.push({ t: 'repair', id: u.id, target: t.id, x: t.x, z: t.z });
    if (t.dead && t.hp >= t.maxHp * (t.kind === 'structure' ? 0.6 : 0.4)) {
      t.dead = false;
      if (t.kind === 'structure') {
        this.events.push({ t: 'structureUp', id: t.id, stype: t.type, x: t.x, z: t.z });
        this.rebuildNav();
      } else if (t.kind === 'building') this.events.push({ t: 'buildingUp', id: t.id, team: t.team });
    }
    return true;
  }

  // --------------------------------------------------------------------------- zones & factories

  private updateZones() {
    for (const q of this.zones) {
      if (q.hq >= 0) continue;
      const count = [0, 0];
      this.near(q.x, q.z, FLAG_R, (u) => {
        if (u.team >= 0) count[u.team]++;
      });
      q.contested = count[0] > 0 && count[1] > 0;
      if (q.contested) continue;
      const t = count[0] ? 0 : count[1] ? 1 : NEUTRAL;
      if (t === NEUTRAL || t === q.owner) {
        q.progress = Math.max(0, q.progress - TICK * 0.6);
        continue;
      }
      if (q.capTeam !== t) {
        q.capTeam = t;
        q.progress = 0;
      }
      q.progress += (TICK / CAPTURE_TIME) * (1 + Math.min(3, count[t] - 1) * 0.2);
      if (q.progress >= 1) {
        const from = q.owner;
        q.owner = t;
        q.progress = 0;
        this.stats[t].captured++;
        const b = this.get<Building>(q.building);
        if (b) {
          b.team = t;
          b.progress = 0;
          b.blocked = false;
          b.product = DEFAULT_PRODUCT[b.type] ?? null;
          b.customRally = false;
          this.placeExit(b, t);
        }
        this.events.push({ t: 'captured', zone: q.id, team: t, from });
      }
    }
  }

  /**
   * Robots leave through the gate facing the enemy headquarters. Factories are drive-through:
   * with a fixed gate one army would always deploy away from the front line.
   */
  private placeExit(b: Building, team: number) {
    const f = this.fort(1 - team),
      q = this.zones[b.zone],
      hd = BUILDINGS[b.type].hd + 1.6;
    const side = f.x - b.x + (f.z - b.z) > 0 ? 1 : -1;
    const e = this.nav.nearest(b.x + side * hd * Math.SQRT1_2, b.z + side * hd * Math.SQRT1_2, 1.4) ?? [b.x, b.z];
    [b.exitX, b.exitZ] = e;
    const d = Math.hypot(f.x - q.x, f.z - q.z) || 1,
      ahead = b.type === 'fort' ? 10 : 3.4;
    const p = this.nav.nearest(q.x + ((f.x - q.x) / d) * ahead, q.z + ((f.z - q.z) / d) * ahead, 1.4) ?? e;
    [b.rallyX, b.rallyZ] = p;
  }

  private updateBuilding(b: Building) {
    if (b.type === 'repair' && b.team >= 0 && !b.dead) {
      let slots = 5;
      this.near(b.padX, b.padZ, REPAIR_PAD_R, (u) => {
        if (slots <= 0 || u.team !== b.team || u.hp >= u.maxHp) return;
        slots--;
        u.hp = Math.min(u.maxHp, u.hp + (12 + u.maxHp * 0.035) * TICK);
        u.healT = this.time;
        u.burning = 0;
      });
    }
    if (b.type === 'fort') this.updateFort(b);
    if (b.team < 0 || b.dead || !b.product) return;
    const d = UNITS[b.product];
    if (b.progress < 1) b.progress = Math.min(1, b.progress + (TICK * this.buildRate(b)) / d.buildTime);
    if (b.progress < 1) return;
    if (this.pop(b.team) + d.squad > POP_CAP) {
      b.blocked = true;
      if (this.time - this.lastPop[b.team] > 25) {
        this.lastPop[b.team] = this.time;
        this.events.push({ t: 'popcap', team: b.team });
      }
      return;
    }
    if (d.cls === 'turret') {
      const pad = this.freePad(b);
      if (!pad) {
        b.blocked = true;
        return;
      }
      const f = this.fort(1 - b.team);
      const u = this.spawn(b.product, b.team, pad.x, pad.z, Math.atan2(f.z - pad.z, f.x - pad.x));
      pad.unit = u.id;
      this.produced(b, u);
    } else {
      for (let i = 0; i < d.squad; i++) {
        const o = (i - (d.squad - 1) / 2) * 1.2;
        const u = this.spawn(
          b.product,
          b.team,
          b.exitX + o * Math.SQRT1_2,
          b.exitZ - o * Math.SQRT1_2,
          Math.atan2(b.exitZ - b.z, b.exitX - b.x),
        );
        const [rx, rz] = [b.rallyX + (this.rand() - 0.5) * 3, b.rallyZ + (this.rand() - 0.5) * 3];
        const p = this.nav.nearest(rx, rz, this.nav.need(d.radius), this.nav.idx(u.x, u.z));
        if (p) this.assign(u, { type: 'attackMove', x: p[0], z: p[1] });
        this.produced(b, u);
      }
    }
    b.progress = 0;
    b.blocked = false;
  }

  private produced(b: Building, u: Unit) {
    this.stats[b.team].built++;
    this.events.push({ t: 'produced', building: b.id, team: b.team, utype: u.type, id: u.id });
  }

  /** Closest empty turret hardpoint in the factory's zone, then in neighbouring friendly zones. */
  private freePad(b: Building) {
    const zs = [b.zone, ...this.zones[b.zone].neighbours, ...this.zones.map((_, i) => i)];
    for (const zi of zs) {
      if (this.zones[zi].owner !== b.team) continue;
      for (const p of this.zones[zi].pads) if (!p.unit) return p;
    }
    return null;
  }

  private updateFort(b: Building) {
    if (b.dead) return;
    if (this.time - b.lastHit > 12) b.hp = Math.min(b.maxHp, b.hp + 14 * TICK);
    b.guns.forEach((g, i) => {
      g.cooldown -= TICK;
      let t = g.target ? this.get(g.target) : undefined;
      if (
        !t ||
        t.dead ||
        t.kind !== 'unit' ||
        t.team === b.team ||
        t.team === NEUTRAL ||
        Math.hypot(t.x - g.x, t.z - g.z) > FORT_GUN.range + 1
      ) {
        g.target = 0;
        t = undefined;
        if (this.tick % 6 === i) {
          g.target = this.acquire(g.x, g.z, b.team, FORT_GUN, FORT_GUN.range);
          t = this.get(g.target);
          if (t?.kind !== 'unit') {
            g.target = 0;
            t = undefined;
          }
        }
      }
      if (!t) return;
      const a = Math.atan2(t.z - g.z, t.x - g.x);
      g.aim = turnTo(g.aim, a, 2.6 * TICK);
      if (g.cooldown <= 0 && Math.abs(angDiff(g.aim, a)) < 0.12) {
        g.cooldown = FORT_GUN.cooldown;
        this.shoot({ x: g.x, z: g.z, team: b.team }, b.id, t, FORT_GUN, 0, i);
      }
    });
    // Storming the fort: enemy robots inside the courtyard with no defenders left.
    const foes = 1 - b.team;
    let att = 0,
      def = 0;
    this.near(b.x, b.z, FORT_CAPTURE_R, (u) => {
      if (u.team === foes && UNITS[u.type].cls === 'infantry') att++;
      else if (u.team === b.team) def++;
    });
    if (att >= 2 && def === 0 && b.hp < b.maxHp * FORT_BREACH) {
      if (b.occupy === 0) this.events.push({ t: 'fortOccupied', team: b.team, by: foes });
      b.occupyTeam = foes;
      b.occupy += (TICK / FORT_CAPTURE_TIME) * Math.min(2, 0.6 + att * 0.15);
      if (b.occupy >= 1) this.finishGame(foes, 'captured');
    } else b.occupy = Math.max(0, b.occupy - TICK * 0.3);
  }
}
