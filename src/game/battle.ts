/** One running battle: simulation, AI, player orders, sounds and HUD wiring. */
import { Vector3 } from 'three/webgpu';
import type { AudioEngine } from '../audio/audio';
import type { MapDef } from '../data/map';
import { BUILDINGS, UNITS, type UnitId } from '../data/units';
import type { World } from '../render/world';
import { AI } from '../sim/ai';
import { Sim, TICK } from '../sim/sim';
import type { Building, Command, Difficulty, Entity, OrderType, SimEvent, Unit } from '../sim/types';
import { Hud, type OrderMode } from '../ui/hud';
import type { Barker } from './barker';

const touchUI = matchMedia('(pointer: coarse)').matches;
export class Battle {
  readonly sim: Sim;
  readonly hud: Hud | null = null;
  private ais: AI[];
  private acc = 0;
  private mode: OrderMode = null;
  private rallyFor = 0;
  boxMode = false;
  private groups = new Map<number, Set<number>>();
  private lastGroup = { n: 0, t: 0 };
  private idleI = 0;
  private lastEvent: [number, number] | null = null;
  heat = 0;
  private tips = 0;
  private lastVoice = 0;
  private slow = 1;
  private over = 0;
  private tmp = new Vector3();
  private hoverT = 0;
  onOver: (win: boolean, reason: string) => void = () => {};

  constructor(
    private world: World,
    private audio: AudioEngine,
    private barker: Barker | null,
    def: MapDef,
    difficulty: Difficulty,
    readonly me: number,
    ui: { root: HTMLElement; portrait: HTMLCanvasElement; thumbs: Record<UnitId, string>; pause(): void; view: HTMLElement } | null,
    seed = (Math.random() * 1e9) | 0,
    auto = false,
  ) {
    this.sim = new Sim(def, seed);
    world.setSim(this.sim);
    world.viewer = me;
    world.overlay.showBars = !!ui;
    this.ais = ui && !auto ? [new AI(this.sim, 1 - me, difficulty)] : [new AI(this.sim, 0, 'hard'), new AI(this.sim, 1, 'hard')];
    if (!ui) return;
    const sim = this.sim,
      w = world;
    this.view = ui.view;
    this.hud = new Hud(
      sim,
      ui.portrait,
      {
        mode: (m) => this.setMode(m),
        order: (o) => this.quickOrder(o),
        quick: (k) => this.quick(k),
        filter: (t, only) => {
          for (const id of [...w.overlay.selected]) if ((sim.unit(id)?.type === t) !== only) w.overlay.selected.delete(id);
          audio.play('click', 0.5);
        },
        product: (b, p) => {
          this.issue({ c: 'product', team: me, building: b, product: p });
          audio.play('toggle', 0.7);
        },
        goto: (x, z) => w.camera.look(x, z),
        rally: (b) => {
          this.setMode(null);
          this.rallyFor = b;
          this.hud!.tip(touchUI ? 'Tap the ground where new units should gather.' : 'Click the ground where new units should gather.');
        },
        pause: ui.pause,
        poke: () => this.barker?.say('poke'),
        boxMode: (on) => {
          this.boxMode = on;
        },
        radar: (x, y, order) => {
          const [a, b] = this.hud!.radar.world(x, y, w.camera);
          if (order) this.context(null, a, b, false);
          else w.camera.look(a, b);
        },
        hover: () => audio.play('hover', 0.35, { every: 0.05 }),
      },
      ui.thumbs,
      me,
    );
    ui.root.append(this.hud.root);
    const f = sim.fort(me);
    w.camera.setYaw(me === 0 ? Math.PI / 4 : (Math.PI * 5) / 4);
    w.camera.goalDist = innerWidth < innerHeight ? 58 : 46;
    w.camera.look(f.x - 6.5, f.z - 6.5, true);
    this.tip(0);
  }
  private view!: HTMLElement;
  /** Fast-forward without drawing. */
  skip(seconds: number) {
    for (let i = 0; i < seconds / TICK && !this.sim.over; i++) {
      this.sim.step();
      for (const a of this.ais) a.update();
      this.sim.events.length = 0;
    }
  }
  dispose() {
    this.hud?.root.remove();
    this.world.overlay.selected.clear();
  }
  private issue(c: Command) {
    this.sim.issue(c);
  }

  // ------------------------------------------------------------------------------- frame
  update(dt: number, paused: boolean) {
    const sim = this.sim,
      w = this.world;
    let d = paused ? 0 : dt;
    if (this.over) {
      this.over += dt;
      this.slow = this.over < 2.6 ? 0.35 : 1;
      d *= this.slow;
    }
    if (!paused) {
      this.acc += d;
      let n = 0;
      while (this.acc >= TICK && n++ < 5) {
        this.acc -= TICK;
        sim.step();
        for (const e of sim.events) {
          w.event(e);
          this.sound(e);
          if (this.hud) this.notify(e);
          this.barker?.event(e, sim, this.me);
        }
        for (const a of this.ais) a.update();
        sim.events.length = 0;
      }
      if (n >= 5) this.acc = 0;
    }
    for (const id of w.overlay.selected) if (sim.unit(id)?.team !== this.me) w.overlay.selected.delete(id);
    this.heat = Math.max(0, this.heat - dt * 5);
    w.update(d, Math.min(1, this.acc / TICK));
    if (this.hud) {
      const c = w.camera,
        q = this.corners,
        P: [number, number][] = [
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
        ];
      P.forEach(([x, y], i) => {
        const g = c.ground(x, y, this.tmp);
        q[i] = g ? [g.x, g.z] : null;
      });
      this.hud.update(dt, sim, w, (x, y, z) => w.project(x, y, z, this.pj), q, this.groups);
    }
  }
  private corners: ([number, number] | null)[] = [null, null, null, null];
  private pj: [number, number, boolean] = [0, 0, false];

  private sound(e: SimEvent) {
    const A = this.audio;
    switch (e.t) {
      case 'fire': {
        this.heat = Math.min(60, this.heat + (e.weapon === 'bullet' ? 0.22 : e.weapon === 'flame' ? 0.08 : 0.9));
        const o = { x: e.x, z: e.z },
          u = this.sim.unit(e.id)?.type;
        if (e.weapon === 'bullet')
          A.play(u === 'sledge' || u === 'stinger' || u === 'hopper' ? 'gatling' : Math.random() < 0.5 ? 'rifle' : 'rifle2', 0.26, {
            ...o,
            every: 0.035,
            rate: u === 'flea' ? 1.25 : 1,
          });
        else if (e.weapon === 'flame') A.play('flame', 0.3, { ...o, every: 0.16 });
        else
          A.play(
            { sniper: 'sniper', rocket: 'rocket', shell: 'cannon', howitzer: 'howitzer' }[e.weapon],
            { sniper: 0.5, rocket: 0.5, shell: 0.55, howitzer: 0.8 }[e.weapon],
            o,
          );
        if (e.weapon === 'bullet' && !e.hit && Math.random() < 0.05) A.play('ric', 0.16, { x: e.tx, z: e.tz, every: 0.4 });
        break;
      }
      case 'impact':
        if (e.surface === 'water') A.play('splash', 0.6, e);
        A.play(e.weapon === 'howitzer' ? 'boomM' : 'boomS', e.weapon === 'howitzer' ? 0.8 : 0.45, e);
        break;
      case 'attacked':
        A.play('hit', 0.16, { ...e, every: 0.07 });
        break;
      case 'death':
        this.heat = Math.min(60, this.heat + 4);
        if (UNITS[e.utype].cls === 'infantry') {
          A.play('boomS', 0.35, e);
          A.play('scrap', 0.5, { ...e, every: 0.08 });
        } else {
          A.play('boomL', 0.85, e);
          A.play('scrap', 0.6, e);
        }
        break;
      case 'driverKilled':
        A.play('scrap', 0.6, e);
        break;
      case 'boarded':
        A.play('board', 0.7, e);
        break;
      case 'ejected':
        A.play('clank', 0.5, e);
        break;
      case 'captured': {
        const z = this.sim.zones[e.zone];
        if (this.hud) {
          if (e.team === this.me) A.play('capture', 0.5, { every: 0.6 });
          else if (e.from === this.me) A.play('lost', 0.5, { every: 0.6 });
          else A.play('clank', 0.4, z);
        }
        break;
      }
      case 'produced': {
        const b = this.sim.get<Building>(e.building)!;
        A.play('door', 0.45, b);
        A.play('hiss', 0.3, b);
        if (UNITS[e.utype].cls === 'vehicle') A.play('engine', 0.5, b);
        break;
      }
      case 'buildingDown':
      case 'structureDown':
        A.play('boomL', 1, e);
        break;
      case 'repair':
        A.play('weld', 0.22, { ...e, every: 0.22 });
        break;
      case 'aiAttack':
        if (this.hud && e.team !== this.me && this.sim.zones[e.zone].owner === this.me) A.play('alarm', 0.32, { every: 25 });
        break;
      default:
        break;
    }
  }
  private lastPing = -9;
  private shift = false;
  private notify(e: SimEvent) {
    const h = this.hud!,
      sim = this.sim,
      me = this.me,
      R = '#ff6a50',
      B = '#8fd0ff';
    switch (e.t) {
      case 'captured': {
        const z = sim.zones[e.zone],
          b = sim.get<Building>(z.building),
          extra = b && b.type !== 'fort' ? `, with its ${BUILDINGS[b.type].name.toLowerCase()}` : '';
        if (e.team === me) {
          h.toast(`${z.name} captured${extra}`, 'good', [z.x, z.z]);
          h.radar.ping(z.x, z.z, B);
          if (this.tips < 3) this.tip(3);
          if (!this.shift && sim.zonesOf(me) > sim.zones.length / 2) {
            this.shift = true;
            setTimeout(() => void this.audio.announce('two'), 3800);
          }
        } else if (e.from === me) {
          h.toast(`${z.name} lost${extra}`, 'bad', [z.x, z.z]);
          h.radar.ping(z.x, z.z, R);
        }
        this.lastEvent = [z.x, z.z];
        break;
      }
      case 'produced':
        if (e.team === me) {
          const d = UNITS[e.utype];
          if (d.power >= 1.8) h.toast(`${d.name} ready`, 'info', [sim.get<Building>(e.building)!.x, sim.get<Building>(e.building)!.z]);
        }
        break;
      case 'attacked':
        if (e.team === me && sim.time - this.lastPing > 4) {
          this.lastPing = sim.time;
          h.radar.ping(e.x, e.z, R);
          this.lastEvent = [e.x, e.z];
          if (e.what === 'fort') h.toast('Headquarters under attack', 'bad', [e.x, e.z]);
        }
        break;
      case 'driverKilled': {
        const u = sim.unit(e.id);
        if (u) {
          h.toast(
            e.team === me ? `${UNITS[u.type].name} lost its driver` : `Enemy ${UNITS[u.type].name} is empty. Grab it!`,
            e.team === me ? 'bad' : 'good',
            [e.x, e.z],
          );
          h.radar.ping(e.x, e.z, '#ffd86b');
        }
        break;
      }
      case 'boarded':
        if (e.team === me) h.toast(`${UNITS[e.utype].name} is ours`, 'good', [e.x, e.z]);
        break;
      case 'structureDown':
        h.toast(e.stype === 'bridge' ? 'Bridge destroyed. Spanners can rebuild it.' : 'Barricade cleared', 'info', [e.x, e.z]);
        break;
      case 'structureUp':
        h.toast('Bridge rebuilt', 'info', [e.x, e.z]);
        break;
      case 'buildingDown': {
        const b = BUILDINGS[e.btype];
        if (e.btype !== 'fort') h.toast(`${b.name} destroyed`, e.team === me ? 'bad' : 'info', [e.x, e.z]);
        break;
      }
      case 'badOrder':
        if (e.team === me) this.audio.play('error', 0.5);
        break;
      case 'aiAttack':
        if (e.team !== me && sim.zones[e.zone].owner === me) h.radar.ping(sim.zones[e.zone].x, sim.zones[e.zone].z, R);
        break;
      case 'over': {
        const win = e.winner === me;
        this.over = 0.001;
        void this.audio.announce(win ? 'win' : 'lose');
        h.shout(win ? 'Victory' : 'Defeat', win ? 'good' : 'bad');
        h.closePicker();
        h.tip('', 0.01);
        this.setMode(null);
        const f = sim.fort(1 - e.winner);
        this.world.camera.look(f.x, f.z);
        this.world.camera.goalDist = 56;
        setTimeout(() => this.onOver(win, e.reason), 5200);
        break;
      }
      default:
        break;
    }
  }
  /** First-battle guidance, one step at a time. */
  private tip(n: number) {
    const T = touchUI
      ? [
          'Tap a robot to select it, or hold and drag to select several.',
          'Now tap a flag. Robots that reach it capture the whole territory.',
          'Tap an empty vehicle to climb in and drive it.',
          'More territory makes every factory faster. Tap a factory to change what it builds.',
        ]
      : [
          'Drag a box around your robots to select them.',
          'Now right-click a flag. Robots that reach it capture the whole territory.',
          'Right-click an empty vehicle to climb in and drive it.',
          'More territory makes every factory faster. Click a factory to change what it builds.',
        ];
    this.tips = Math.max(this.tips, n + (n === 3 ? 1 : 0));
    this.hud?.tip(T[n], n === 0 ? 14 : 9);
  }

  // ------------------------------------------------------------------------------ picking
  private pick(px: number, py: number, touch = false): Entity | null {
    const w = this.world,
      s = this.sim;
    let best: Entity | null = null,
      bd = 1;
    const pr = innerHeight / 2 / Math.tan((w.camera.cam.fov * Math.PI) / 360) / w.camera.dist;
    for (const u of s.units) {
      const v = w.unitPos(u.id);
      if (!v) continue;
      const inf = UNITS[u.type].cls === 'infantry',
        [x, y] = w.project(v.x, v.y + (inf ? 0.95 : 0.8), v.z, this.pj),
        r = Math.max(touch ? 24 : 13, (UNITS[u.type].radius + (inf ? 0.45 : 0.25)) * pr),
        d = Math.hypot(px - x, (py - y) * (inf ? 0.72 : 1.1)) / r;
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    if (best) return best;
    const g = w.camera.ground((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, this.tmp);
    for (const b of s.buildings) {
      const h = w.assets.buildings[b.type].height,
        d = BUILDINGS[b.type],
        [x, y] = w.project(b.x, w.terrain.heightAt(b.x, b.z) + h * 0.45, b.z, this.pj);
      if (Math.abs(px - x) < d.hw * 0.92 * pr && Math.abs(py - y) < (h * 0.42 + d.hd * 0.6) * pr) return b;
    }
    if (g) for (const t of s.structures) if (Math.hypot(g.x - t.x, g.z - t.z) < (t.type === 'bridge' ? 2.6 : 3.4)) return t;
    return null;
  }
  private ground(px: number, py: number): [number, number] | null {
    const g = this.world.camera.ground((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2, this.tmp);
    return g ? [g.x, g.z] : null;
  }
  private get selected() {
    return this.world.overlay.selected;
  }
  private selUnits(): Unit[] {
    return [...this.selected].map((i) => this.sim.unit(i)).filter((u): u is Unit => !!u);
  }

  hover(x: number, y: number) {
    const n = performance.now();
    if (n - this.hoverT < 40) return;
    this.hoverT = n;
    const e = this.pick(x, y),
      o = this.world.overlay;
    o.hover = e?.id ?? 0;
    const has = this.selected.size > 0;
    let c = '';
    if (this.mode) c = this.mode;
    else if (this.rallyFor) c = 'move';
    else if (has && e) {
      if (e.kind === 'structure') c = e.type === 'barricade' && !e.dead ? 'attack' : '';
      else if (e.team === 1 - this.me) c = 'attack';
      else if (e.kind === 'unit' && e.team < 0) c = 'board';
      else if (e.team === this.me && e.hp < e.maxHp && this.selUnits().some((u) => u.type === 'spanner')) c = 'repair';
      else c = 'select';
    } else if (e && e.kind !== 'structure' && e.team === this.me) c = 'select';
    if (this.view.dataset.cursor !== c) this.view.dataset.cursor = c;
  }

  // --------------------------------------------------------------------------- selections
  private voice(cat: 'select' | 'move' | 'attack' | 'repair', us = this.selUnits()) {
    if (!us.length) return;
    const t = performance.now();
    if (t - this.lastVoice < 500) return;
    this.lastVoice = t;
    const u = us[(Math.random() * us.length) | 0],
      who = UNITS[u.type].cls === 'infantry' ? u.type : 'vehicle';
    void this.audio.unitSay(who, cat === 'repair' && who !== 'spanner' ? 'move' : cat);
  }
  private select(ids: number[], add: boolean) {
    if (!add) this.selected.clear();
    for (const i of ids) this.selected.add(i);
    if (ids.length) {
      this.audio.play('click', 0.45);
      this.voice('select');
      if (this.tips < 1) this.tip(1);
    }
  }
  tap(x: number, y: number, o: { add: boolean; touch: boolean; double: boolean }) {
    this.hud!.closePicker();
    if (this.rallyFor) {
      const g = this.ground(x, y);
      if (g) {
        this.issue({ c: 'rally', team: this.me, building: this.rallyFor, x: g[0], z: g[1] });
        this.marker(g[0], g[1], [0.5, 0.8, 1]);
        this.audio.play('order', 0.6);
      }
      this.rallyFor = 0;
      return;
    }
    const e = this.pick(x, y, o.touch);
    if (this.mode) {
      const g = this.ground(x, y);
      if (g) {
        const m = this.mode;
        this.setMode(null);
        if (m === 'attack') {
          if (e && e.team !== this.me && (e.kind !== 'unit' || e.team >= 0)) this.order('attack', e.x, e.z, e.id, o.add);
          else this.order('attackMove', g[0], g[1], undefined, o.add);
        } else this.order('move', g[0], g[1], undefined, o.add);
      }
      return;
    }
    if (e?.kind === 'unit' && e.team === this.me) {
      const spanners = o.touch && e.hp < e.maxHp * 0.98 && this.selUnits().some((u) => u.type === 'spanner' && u.id !== e.id);
      if (spanners) return this.context(e, e.x, e.z, false);
      if (o.double) {
        const ids = this.sim.units.filter((u) => u.team === this.me && u.type === e.type && this.onScreen(u)).map((u) => u.id);
        return this.select(ids, o.add);
      }
      if (o.add && this.selected.has(e.id)) {
        this.selected.delete(e.id);
        return;
      }
      return this.select([e.id], o.add);
    }
    if (e?.kind === 'building' && e.team === this.me && !e.dead && !(o.touch && this.selected.size && e.type === 'repair')) {
      if (e.type !== 'repair') {
        this.audio.play('click', 0.5);
        this.hud!.openPicker(this.sim, e.id);
      }
      return;
    }
    if (o.touch && this.selected.size) {
      const g = this.ground(x, y);
      if (g) this.context(e, g[0], g[1], false);
      return;
    }
    if (!o.add) this.selected.clear();
  }
  private onScreen(u: Unit) {
    const v = this.world.unitPos(u.id);
    if (!v) return false;
    const [x, y] = this.world.project(v.x, v.y, v.z, this.pj);
    return x > 0 && y > 0 && x < innerWidth && y < innerHeight;
  }
  box(x0: number, y0: number, x1: number, y1: number, add: boolean) {
    const hit = this.sim.units.filter((u) => {
        if (u.team !== this.me) return false;
        const v = this.world.unitPos(u.id);
        if (!v) return false;
        const [x, y] = this.world.project(v.x, v.y + 0.8, v.z, this.pj);
        return x > x0 - 8 && x < x1 + 8 && y > y0 - 8 && y < y1 + 8;
      }),
      mob = hit.filter((u) => UNITS[u.type].speed > 0);
    this.select(
      (mob.length ? mob : hit).map((u) => u.id),
      add,
    );
    if (this.boxMode) {
      this.boxMode = false;
      this.hud!.resetBox();
    }
  }
  context(x: number, y: number, queue: boolean): void;
  context(e: Entity | null, x: number, z: number, queue: boolean): void;
  context(a: number | Entity | null, b: number, c: number | boolean, d?: boolean) {
    let e: Entity | null, x: number, z: number, q: boolean;
    if (typeof a === 'number') {
      const g = this.ground(a, b);
      if (!g) return;
      e = this.pick(a, b);
      [x, z] = g;
      q = c as boolean;
    } else {
      e = a;
      x = b;
      z = c as number;
      q = d!;
    }
    if (this.mode || this.rallyFor) {
      this.setMode(null);
      this.rallyFor = 0;
      return;
    }
    if (!this.selected.size) return;
    const us = this.selUnits(),
      inf = us.some((u) => UNITS[u.type].cls === 'infantry'),
      eng = us.some((u) => u.type === 'spanner');
    if (e) {
      if (e.kind === 'unit' && e.team < 0) return this.order(inf ? 'board' : 'board', e.x, e.z, e.id, q);
      if (e.kind === 'structure') {
        if (e.type === 'barricade' && !e.dead) return this.order('attack', e.x, e.z, e.id, q);
        if (eng && (e.dead || e.hp < e.maxHp * 0.95)) return this.order('repair', e.x, e.z, e.id, q);
      } else if (e.team === 1 - this.me && !(e as Building).dead) return this.order('attack', e.x, e.z, e.id, q);
      else if (e.team === this.me && eng && e.hp < e.maxHp && (e.kind === 'building' || UNITS[e.type].cls !== 'infantry'))
        return this.order('repair', e.x, e.z, e.id, q);
    }
    const zone = this.sim.zones.findIndex(
      (v) => Math.hypot(v.x - x, v.z - z) < 3.6 || (e?.kind === 'building' && e.zone === v.id && e.team < 0),
    );
    if (zone >= 0 && this.sim.zones[zone].owner !== this.me)
      return this.order('capture', this.sim.zones[zone].x, this.sim.zones[zone].z, zone, q);
    this.order('move', x, z, undefined, q);
  }

  // ------------------------------------------------------------------------------- orders
  private setMode(m: OrderMode) {
    if (m && !this.selected.size) {
      this.audio.play('error', 0.4);
      return;
    }
    this.mode = m;
    if (m) this.rallyFor = 0;
    this.hud!.setMode(m);
    this.view.dataset.cursor = m ?? '';
  }
  private marker(x: number, z: number, c: [number, number, number]) {
    this.world.fx.ring(1, x, this.world.surface(x, z) + 0.2, z, 1.7, 1.7, 0.6, c);
  }
  private order(order: OrderType, x: number, z: number, target?: number, queue = false) {
    this.issue({ c: 'order', team: this.me, ids: [...this.selected], order, x, z, target, queue });
    const bad = this.sim.events.some((e) => e.t === 'badOrder' && e.team === this.me);
    const hostile = order === 'attack' || order === 'attackMove';
    this.marker(x, z, hostile ? [1, 0.25, 0.12] : order === 'capture' || order === 'board' ? [1, 0.82, 0.3] : [0.35, 1, 0.55]);
    this.audio.play('order', 0.5, { rate: hostile ? 0.8 : 1 });
    if (!bad) this.voice(hostile ? 'attack' : order === 'repair' ? 'repair' : 'move');
    if (this.tips < 2) {
      this.tips = 2;
      setTimeout(() => {
        if (this.tips === 2)
          this.hud?.tip(
            touchUI ? 'Tap an empty vehicle to climb in and drive it.' : 'Right-click an empty vehicle to climb in and drive it.',
            9,
          );
      }, 9000);
    }
  }
  quickOrder(o: 'hold' | 'retreat' | 'stop' | 'eject') {
    if (!this.selected.size) {
      this.audio.play('error', 0.4);
      return;
    }
    this.setMode(null);
    const ids = [...this.selected],
      team = this.me;
    if (o === 'stop' || o === 'eject') this.issue({ c: o, team, ids });
    else this.issue({ c: 'order', team, ids, order: o, x: 0, z: 0 });
    this.audio.play('order', 0.5, { rate: 0.9 });
    if (o !== 'stop') this.voice('move');
  }
  quick(k: 'all' | 'infantry' | 'armour' | 'idle' | number) {
    const mine = this.sim.units.filter((u) => u.team === this.me),
      cls = (u: Unit) => UNITS[u.type].cls;
    if (typeof k === 'number') {
      const g = this.groups.get(k),
        now = performance.now();
      if (!g?.size) return;
      const us = [...g].map((i) => this.sim.unit(i)).filter((u): u is Unit => !!u && u.team === this.me);
      if (!us.length) return;
      if (this.lastGroup.n === k && now - this.lastGroup.t < 400) this.world.camera.look(us[0].x, us[0].z);
      this.lastGroup = { n: k, t: now };
      return this.select(
        us.map((u) => u.id),
        false,
      );
    }
    if (k === 'idle') {
      const l = mine.filter((u) => !u.order && !u.target && UNITS[u.type].speed > 0);
      if (!l.length) return this.audio.play('error', 0.35);
      const u = l[this.idleI++ % l.length];
      this.world.camera.look(u.x, u.z);
      return this.select([u.id], false);
    }
    this.select(
      mine
        .filter((u) => (k === 'all' ? cls(u) !== 'turret' : k === 'infantry' ? cls(u) === 'infantry' : cls(u) === 'vehicle'))
        .map((u) => u.id),
      false,
    );
  }
  key(k: string, e: KeyboardEvent): boolean {
    const n = '123456789'.indexOf(k);
    if (n >= 0 && k.length === 1) {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault();
        this.groups.set(n + 1, new Set(this.selected));
        this.audio.play('toggle', 0.5);
      } else this.quick(n + 1);
      return true;
    }
    if (e.metaKey || e.ctrlKey) return false;
    switch (k) {
      case 'm':
        this.setMode('move');
        return true;
      case 'a':
        this.setMode('attack');
        return true;
      case 'd':
        this.quickOrder('hold');
        return true;
      case 'r':
        this.quickOrder('retreat');
        return true;
      case 'g':
        this.quickOrder('eject');
        return true;
      case 's':
        this.quickOrder('stop');
        return true;
      case 'q':
        this.quick('all');
        return true;
      case 'Tab':
        this.quick('idle');
        return true;
      case ' ':
        if (this.lastEvent) this.world.camera.look(...this.lastEvent);
        return true;
      case 'h': {
        const f = this.sim.fort(this.me);
        this.world.camera.look(f.x, f.z);
        return true;
      }
      case 'Escape':
        if (this.mode || this.rallyFor || this.selected.size) {
          this.setMode(null);
          this.rallyFor = 0;
          this.selected.clear();
          this.hud!.closePicker();
          return true;
        }
        return false;
      default:
        return false;
    }
  }
}
