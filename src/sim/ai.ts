/**
 * Strategic computer opponent. Talks to the simulation only through the same commands a player uses,
 * so it cannot cheat with instant reactions or hidden actions.
 */
import { UNITS, type UnitId } from '../data/units';
import { FORT_BREACH, type Sim } from './sim';
import { NEUTRAL, type Building, type Difficulty, type Unit, type Zone } from './types';

export interface Personality {
  think: number;
  /** Max number of zones contested by separate squads at the same time. */
  fronts: number;
  /** Required strength ratio before committing to an attack. */
  commit: number;
  retreat: boolean;
  /** Break off a fight when the local enemy is this many times stronger (0 = never). */
  fallback: number;
  /** Smallest squad strength sent against a defended zone. */
  minSquad: number;
  hijack: boolean;
  raids: boolean;
  counterPick: boolean;
  /** Share of zones / strength ratio needed to go for the throat. */
  finishZones: number;
  finishRatio: number;
  guard: boolean;
  production: number;
  /** Seconds between two new offensives. Gives beginners room to breathe. */
  pace: number;
}

export const PERSONALITIES: Record<Difficulty, Personality> = {
  easy: {
    think: 3.2,
    fronts: 2,
    commit: 1.6,
    retreat: false,
    fallback: 0,
    minSquad: 0,
    hijack: false,
    raids: false,
    counterPick: false,
    finishZones: 0.72,
    finishRatio: 2.4,
    guard: false,
    production: 0.7,
    pace: 13,
  },
  normal: {
    think: 2.4,
    fronts: 3,
    commit: 1.35,
    retreat: true,
    fallback: 0,
    minSquad: 0,
    hijack: true,
    raids: false,
    counterPick: false,
    finishZones: 0.6,
    finishRatio: 1.7,
    guard: true,
    production: 0.82,
    pace: 2.5,
  },
  hard: {
    think: 1.4,
    fronts: 4,
    commit: 1.3,
    retreat: true,
    fallback: 1.8,
    minSquad: 5,
    hijack: true,
    raids: true,
    counterPick: true,
    finishZones: 0.52,
    finishRatio: 1.45,
    guard: true,
    production: 1,
    pace: 0,
  },
};

type Job = { kind: 'capture' | 'attack' | 'defend' | 'retreat' | 'board' | 'siege' | 'guard'; zone: number; until: number };

const power = (u: Unit) => UNITS[u.type].power * (0.35 + 0.65 * (u.hp / u.maxHp));

export class AI {
  private p: Personality;
  private next = 0;
  private jobs = new Map<number, Job>();
  private siegeUntil = 0;
  private nextPush = 0;
  private lastAttack = new Map<number, number>();
  private zoneLostAt = new Map<number, number>();

  constructor(
    private sim: Sim,
    readonly team: number,
    readonly difficulty: Difficulty,
    tweak: Partial<Personality> = {},
  ) {
    this.p = { ...PERSONALITIES[difficulty], ...tweak };
    sim.prodScale[team] = this.p.production;
    this.next = 0.4 + team * 0.13;
  }

  update() {
    const s = this.sim;
    for (const e of s.events) if (e.t === 'captured' && e.from === this.team) this.zoneLostAt.set(e.zone, s.time);
    if (s.time < this.next || s.over) return;
    this.next = s.time + this.p.think * (0.85 + s.rand() * 0.3);
    this.think();
  }

  private strengthAt(x: number, z: number, r: number, team: number): number {
    let n = 0;
    this.sim.near(x, z, r, (u) => {
      if (u.team === team) n += power(u);
    });
    return n;
  }

  private free(u: Unit): boolean {
    const j = this.jobs.get(u.id);
    if (!j) return true;
    if (this.sim.time > j.until || (!u.order && j.kind !== 'guard')) {
      this.jobs.delete(u.id);
      return true;
    }
    return false;
  }

  private give(us: Unit[], kind: Job['kind'], zone: number, secs: number) {
    for (const u of us) this.jobs.set(u.id, { kind, zone, until: this.sim.time + secs });
  }

  private think() {
    const s = this.sim,
      me = this.team,
      foe = 1 - me,
      p = this.p;
    const mine = s.units.filter((u) => u.team === me);
    for (const id of [...this.jobs.keys()]) if (!s.unit(id) || s.unit(id)!.team !== me) this.jobs.delete(id);
    const mobile = mine.filter((u) => UNITS[u.type].speed > 0);
    const myPow = mobile.reduce((a, u) => a + power(u), 0);
    const foePow = s.units.reduce((a, u) => a + (u.team === foe && UNITS[u.type].speed > 0 ? power(u) : 0), 0);
    const myZones = s.zonesOf(me),
      foeZones = s.zonesOf(foe);

    this.production(mine, foePow);

    // 1. Damaged machines pull back to be patched up.
    if (p.retreat) {
      for (const u of mobile) {
        const j = this.jobs.get(u.id);
        if (j?.kind === 'retreat') {
          if (j.zone < 0 && u.hp > u.maxHp * 0.9) this.jobs.delete(u.id);
          continue;
        }
        const vehicle = UNITS[u.type].cls === 'vehicle';
        if (u.hp < u.maxHp * (vehicle ? 0.36 : 0.22) && (vehicle || UNITS[u.type].hp > 150) && s.time - u.lastHit < 5) {
          s.issue({ c: 'order', team: me, ids: [u.id], order: 'retreat', x: 0, z: 0 });
          this.give([u], 'retreat', -1, 26);
        }
      }
    }

    // 1b. Squads that are being overrun fall back to the nearest friendly flag and regroup.
    if (p.fallback) {
      const done = new Set<number>();
      for (const u of mobile) {
        const j = this.jobs.get(u.id);
        if (done.has(u.id) || !j || (j.kind !== 'attack' && j.kind !== 'capture' && j.kind !== 'guard') || s.time - u.lastHit > 4) continue;
        const bad = this.strengthAt(u.x, u.z, 15, foe),
          good = this.strengthAt(u.x, u.z, 13, me);
        if (bad < 3 || bad < good * p.fallback) continue;
        const squad = mobile.filter((v) => Math.hypot(v.x - u.x, v.z - u.z) < 13 && this.jobs.get(v.id)?.kind !== 'retreat');
        let home = s.zones[s.fort(me).zone],
          bd = 1e9;
        for (const q of s.zones) {
          if (q.owner !== me || Math.hypot(q.x - u.x, q.z - u.z) < 12) continue;
          const d = Math.hypot(q.x - u.x, q.z - u.z) + this.strengthAt(q.x, q.z, 14, foe) * 6 - this.strengthAt(q.x, q.z, 14, me) * 2;
          if (d < bd) {
            bd = d;
            home = q;
          }
        }
        squad.forEach((v) => done.add(v.id));
        s.issue({ c: 'order', team: me, ids: squad.map((v) => v.id), order: 'move', x: home.x, z: home.z });
        this.give(squad, 'retreat', home.id, 9);
      }
    }

    // 2. Home defence overrides everything.
    const fort = s.fort(me);
    const threat = this.strengthAt(fort.x, fort.z, 24, foe);
    if (threat > 1.5) {
      let need = threat * 1.6 - this.strengthAt(fort.x, fort.z, 16, me);
      const near = mobile
        .filter((u) => u.type !== 'spanner' && this.jobs.get(u.id)?.kind !== 'defend' && this.jobs.get(u.id)?.kind !== 'retreat')
        .sort((a, b) => Math.hypot(a.x - fort.x, a.z - fort.z) - Math.hypot(b.x - fort.x, b.z - fort.z));
      const call: Unit[] = [];
      for (const u of near) {
        if (need <= 0) break;
        call.push(u);
        need -= power(u);
      }
      if (call.length) {
        const e = this.closestFoe(fort.x, fort.z, 26);
        s.issue({ c: 'order', team: me, ids: call.map((u) => u.id), order: 'attackMove', x: e?.x ?? fort.exitX, z: e?.z ?? fort.exitZ });
        this.give(call, 'defend', fort.zone, 9);
      }
    }

    const pool = mobile.filter((u) => this.free(u) && u.type !== 'spanner');

    // 3. Grab abandoned vehicles.
    const maxGrab = this.difficulty === 'easy' ? 1 : 4;
    let grabs = 0;
    const taken = new Set(s.units.filter((u) => u.order?.type === 'board').map((u) => u.order!.target));
    const vehicles = s.units
      .filter((u) => u.team === NEUTRAL && !u.crew && UNITS[u.type].cls !== 'infantry' && !taken.has(u.id))
      .sort((a, b) => UNITS[b.type].power - UNITS[a.type].power);
    for (const v of vehicles) {
      if (grabs >= maxGrab) break;
      if (this.strengthAt(v.x, v.z, 13, foe) > this.strengthAt(v.x, v.z, 13, me) + 2.5) continue;
      const reach = p.hijack ? 46 : 18;
      let best: Unit | undefined,
        bd = reach;
      for (const u of pool) {
        if (UNITS[u.type].cls !== 'infantry' || u.type === 'needle' || u.type === 'fuse' || !this.free(u)) continue;
        const d = Math.hypot(u.x - v.x, u.z - v.z) + (u.type === 'sledge' ? 14 : u.type === 'scorch' ? 9 : u.type === 'flea' ? 3 : 0);
        if (d < bd) {
          bd = d;
          best = u;
        }
      }
      if (!best) continue;
      grabs++;
      s.issue({ c: 'order', team: me, ids: [best.id], order: 'board', x: v.x, z: v.z, target: v.id });
      this.give([best], 'board', -1, 22);
    }

    // 4. Finish the war when clearly ahead.
    const share = myZones / s.zones.length;
    if ((share >= p.finishZones && myPow > foePow * 1.1) || (myPow > foePow * p.finishRatio && share > 0.35 && myPow > 14))
      this.siegeUntil = s.time + 45;
    if (myPow < foePow * 0.7) this.siegeUntil = 0;
    if (s.time < this.siegeUntil) {
      const enemyFort = s.fort(foe);
      const army = pool.filter((u) => this.free(u));
      // Gather before the push so units do not trickle in one by one.
      const keep = p.guard ? Math.floor(army.length * 0.2) : 0;
      const strike = army
        .sort((a, b) => Math.hypot(a.x - enemyFort.x, a.z - enemyFort.z) - Math.hypot(b.x - enemyFort.x, b.z - enemyFort.z))
        .slice(0, army.length - keep);
      const sp = strike.reduce((a, u) => a + power(u), 0);
      if (strike.length && sp > 7) {
        const c = this.centroid(strike);
        const far = Math.hypot(c.x - enemyFort.x, c.z - enemyFort.z);
        const spread = Math.max(...strike.map((u) => Math.hypot(u.x - c.x, u.z - c.z)));
        if (spread > 24 && far > 34) {
          s.issue({ c: 'order', team: me, ids: strike.map((u) => u.id), order: 'attackMove', x: c.x, z: c.z });
          this.give(strike, 'siege', enemyFort.zone, 6);
        } else {
          const heavy = strike.filter((u) => ['shell', 'rocket', 'howitzer'].includes(UNITS[u.type].weapon!.kind));
          const rest = strike.filter((u) => !heavy.includes(u));
          const clear = this.strengthAt(enemyFort.x, enemyFort.z, 15, foe) < 3;
          if (heavy.length)
            s.issue({
              c: 'order',
              team: me,
              ids: heavy.map((u) => u.id),
              order: clear ? 'attack' : 'attackMove',
              x: enemyFort.x,
              z: enemyFort.z,
              target: enemyFort.id,
            });
          const breached = enemyFort.hp < enemyFort.maxHp * FORT_BREACH;
          if (rest.length) {
            const ids = rest.map((u) => u.id);
            if (clear && breached) s.issue({ c: 'order', team: me, ids, order: 'move', x: enemyFort.exitX, z: enemyFort.exitZ });
            else
              s.issue({
                c: 'order',
                team: me,
                ids,
                order: clear ? 'attack' : 'attackMove',
                x: enemyFort.x,
                z: enemyFort.z,
                target: enemyFort.id,
              });
          }
          this.give(strike, 'siege', enemyFort.zone, clear ? 14 : 8);
          s.events.push({ t: 'aiAttack', team: me, zone: enemyFort.zone });
        }
      }
    }

    // 5. Territory: score every zone we do not own.
    const targets = s.zones
      .filter((q) => q.hq < 0 && q.owner !== me)
      .map((q) => this.scoreZone(q, pool))
      .sort((a, b) => b.score - a.score);
    let fronts = 0;
    for (const t of targets) {
      if (fronts >= p.fronts) break;
      const q = t.zone;
      const engaged = mobile.filter((u) => {
        const j = this.jobs.get(u.id);
        return j && j.zone === q.id && (j.kind === 'capture' || j.kind === 'attack');
      });
      const engagedPow = engaged.reduce((a, u) => a + power(u), 0);
      const need = t.foe <= 0.1 ? 0.5 : Math.max(p.minSquad, t.foe * p.commit + 1);
      if (engagedPow >= need && engaged.length) {
        fronts++;
        continue;
      }
      if (s.time < this.nextPush) break;
      const avail = pool
        .filter((u) => this.free(u) && u.type !== 'thumper')
        .sort((a, b) => this.cost(a, q, t.foe) - this.cost(b, q, t.foe));
      const squad: Unit[] = [];
      let sp = engagedPow;
      for (const u of avail) {
        if (sp >= need) break;
        if (t.foe <= 0.1 && Math.hypot(u.x - q.x, u.z - q.z) > 95) continue;
        squad.push(u);
        sp += power(u);
      }
      if (sp < need || !squad.length) continue;
      fronts++;
      this.nextPush = s.time + p.pace;
      const ids = squad.map((u) => u.id);
      if (t.foe <= 0.1) {
        s.issue({ c: 'order', team: me, ids, order: 'capture', x: q.x, z: q.z, target: q.id });
        this.give(squad, 'capture', q.id, 30);
      } else {
        s.issue({ c: 'order', team: me, ids, order: 'attackMove', x: q.x, z: q.z });
        s.issue({ c: 'order', team: me, ids: ids.slice(0, 3), order: 'capture', x: q.x, z: q.z, target: q.id, queue: true });
        this.give(squad, 'attack', q.id, 24);
        const la = this.lastAttack.get(q.id) ?? -99;
        if (q.owner === foe && squad.length >= 3 && s.time - la > 30) {
          this.lastAttack.set(q.id, s.time);
          s.events.push({ t: 'aiAttack', team: me, zone: q.id });
        }
      }
    }

    // 6. Hold the line: leftover troops guard the most exposed zones, artillery shells from behind.
    const exposed = s.zones
      .filter((q) => q.owner === me && q.neighbours.some((n) => s.zones[n].owner !== me))
      .map((q) => ({ q, v: this.strengthAt(q.x, q.z, 26, foe) * 1.5 + this.value(q) - this.strengthAt(q.x, q.z, 12, me) }))
      .sort((a, b) => b.v - a.v);
    if (exposed.length && (p.guard || foeZones > myZones)) {
      const idle = pool.filter((u) => this.free(u) && !u.order);
      idle.forEach((u, i) => {
        const q = exposed[i % Math.min(exposed.length, 3)].q;
        const ef = s.fort(foe),
          d = Math.hypot(ef.x - q.x, ef.z - q.z) || 1;
        const fwd = u.type === 'thumper' ? -4 : UNITS[u.type].hp > 200 ? 6 : 3.5;
        const x = q.x + ((ef.x - q.x) / d) * fwd + (s.rand() - 0.5) * 8,
          z = q.z + ((ef.z - q.z) / d) * fwd + (s.rand() - 0.5) * 8;
        if (Math.hypot(u.x - x, u.z - z) < 8) {
          this.jobs.set(u.id, { kind: 'guard', zone: q.id, until: s.time + 5 });
          return;
        }
        s.issue({ c: 'order', team: me, ids: [u.id], order: 'attackMove', x, z });
        this.give([u], 'guard', q.id, 12);
      });
    }

    this.engineers(mine.filter((u) => u.type === 'spanner'));
  }

  private value(q: Zone): number {
    const b = this.sim.get<Building>(q.building);
    const base = !b ? 2 : b.type === 'repair' ? 2.5 : b.type === 'robot' ? 4 + b.level * 0.5 : 4.5 + b.level * 0.6;
    return base;
  }

  private scoreZone(q: Zone, pool: Unit[]) {
    const s = this.sim,
      me = this.team,
      foe = 1 - me;
    const foePow = this.strengthAt(q.x, q.z, 13, foe);
    let near = 1e9;
    for (const u of pool) near = Math.min(near, Math.hypot(u.x - q.x, u.z - q.z) / Math.max(3, UNITS[u.type].speed));
    let score = this.value(q) * 2;
    score += q.owner === foe ? 2.5 : 3.5;
    score -= near * 0.35;
    score -= foePow * (this.difficulty === 'hard' ? 0.7 : 0.9);
    if (q.neighbours.some((n) => s.zones[n].owner === me)) score += 3;
    // Counter-attack zones that were just taken from us.
    if (s.time - (this.zoneLostAt.get(q.id) ?? -99) < 20) score += this.difficulty === 'easy' ? 0 : 3;
    // Raids: undefended factories behind the lines are irresistible.
    if (this.p.raids && q.owner === foe && foePow < 0.6) score += 5;
    if (this.difficulty === 'easy') score += (s.rand() - 0.5) * 6;
    return { zone: q, score, foe: foePow };
  }

  private cost(u: Unit, q: Zone, foe: number): number {
    const d = UNITS[u.type];
    const eta = Math.hypot(u.x - q.x, u.z - q.z) / Math.max(2, d.speed);
    // Do not waste a heavy tank on an empty flag.
    return eta + (foe <= 0.1 ? d.power * 1.6 : -Math.min(3, d.power * 0.4)) + (u.type === 'needle' && foe <= 0.1 ? 6 : 0);
  }

  private centroid(us: Unit[]) {
    let x = 0,
      z = 0;
    for (const u of us) {
      x += u.x;
      z += u.z;
    }
    return { x: x / us.length, z: z / us.length };
  }

  private closestFoe(x: number, z: number, r: number): Unit | undefined {
    let b: Unit | undefined,
      bd = r;
    this.sim.near(x, z, r, (u, d) => {
      if (u.team === 1 - this.team && d < bd) {
        bd = d;
        b = u;
      }
    });
    return b;
  }

  private engineers(es: Unit[]) {
    const s = this.sim,
      me = this.team;
    for (const e of es) {
      if (e.order) continue;
      let best = 0,
        bs = 0,
        bx = 0,
        bz = 0;
      const see = (id: number, x: number, z: number, missing: number, w: number) => {
        const d = Math.hypot(x - e.x, z - e.z);
        if (this.strengthAt(x, z, 11, 1 - me) > 0.5) return;
        const sc = missing * w - d * 0.05;
        if (sc > bs) {
          bs = sc;
          best = id;
          bx = x;
          bz = z;
        }
      };
      for (const b of s.buildings) if (b.team === me) see(b.id, b.x, b.z, 1 - b.hp / b.maxHp, b.type === 'fort' ? 9 : b.dead ? 10 : 5);
      for (const u of s.units)
        if (u.team === me && u !== e && UNITS[u.type].cls !== 'infantry') see(u.id, u.x, u.z, 1 - u.hp / u.maxHp, UNITS[u.type].power);
      for (const t of s.structures) if (t.type === 'bridge' && t.dead) see(t.id, t.x, t.z, 1, 4);
      if (best) s.issue({ c: 'order', team: me, ids: [e.id], order: 'repair', x: bx, z: bz, target: best });
    }
  }

  private production(mine: Unit[], foePow: number) {
    const s = this.sim,
      me = this.team;
    const count = (t: UnitId) => mine.reduce((a, u) => a + (u.type === t ? 1 : 0), 0);
    let foeVeh = 0,
      foeInf = 0;
    for (const u of s.units)
      if (u.team === 1 - me) {
        if (UNITS[u.type].cls === 'infantry') foeInf += power(u);
        else foeVeh += power(u);
      }
    const total = Math.max(1, foeVeh + foeInf);
    const early = s.time < 60;
    for (const b of s.buildings) {
      if (b.team !== me || b.dead || !b.product) continue;
      // Re-plan only at the start of a cycle.
      if (b.progress > 0.06 && !b.blocked) continue;
      const opts = s
        .products(b)
        .filter((o) => !o.locked)
        .map((o) => o.id);
      let pick: UnitId = b.product,
        bs = -1e9;
      for (const o of opts) {
        const n = count(o);
        let v = 3 + s.rand() * (this.difficulty === 'easy' ? 6 : 2) - n * 0.55;
        if (this.p.counterPick) {
          const m = UNITS[o].weapon!.mult;
          v += (m.veh * (foeVeh / total) + m.inf * (foeInf / total)) * 3;
        } else if (this.difficulty === 'normal') v += UNITS[o].power * 0.3;
        if (o === 'spanner') v = n >= 2 ? -20 : n === 0 ? 4 : 1;
        if (o === 'flea') v = early && n < 5 ? 6 : n < 2 ? 2 : -3;
        if (o === 'bolt' && early) v += 2.5;
        if (o === 'needle') v += foeVeh / total > 0.35 ? 2 : 0;
        if (o === 'anvil' && foePow > 0) v += s.time > 150 ? 2.5 : -2;
        if ((o === 'stinger' || o === 'howler') && !this.hasPad(b)) v = -50;
        if (o === 'thumper') v += n < 2 && s.time > 120 ? 2.5 : -2;
        if (v > bs) {
          bs = v;
          pick = o;
        }
      }
      if (pick !== b.product) s.issue({ c: 'product', team: me, building: b.id, product: pick });
    }
  }

  private hasPad(b: Building): boolean {
    return this.sim.zones.some((q) => q.owner === b.team && q.pads.some((p) => !p.unit));
  }
}
