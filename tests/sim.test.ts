import { describe, expect, it } from 'vitest';
import { Cell, MAPS, N, compileMap, uv2xz } from '../src/data/map';
import { UNITS, productionSpeed } from '../src/data/units';
import { AI } from '../src/sim/ai';
import { Sim } from '../src/sim/sim';

const run = (s: Sim, secs: number, each?: () => void) => {
  for (let i = 0; i < secs * 20 && !s.over; i++) {
    s.events = [];
    s.step();
    each?.();
  }
};

describe('map', () => {
  it('is point-symmetric so both armies get the same battlefield', () => {
    const m = compileMap(MAPS[0]);
    let diff = 0;
    for (let k = 0; k < N * N; k++) if (m.cells[k] !== m.cells[N * N - 1 - k]) diff++;
    expect(diff).toBe(0);
  });
  it('connects every flag, factory exit and fort for infantry and heavy tanks', () => {
    const s = new Sim(MAPS[0]);
    const f = s.fort(0);
    for (const q of s.zones.filter((q) => q.hq < 0)) {
      expect(s.nav.path(f.exitX, f.exitZ, q.x, q.z, 0.5, false), q.name).not.toBeNull();
      const p = s.nav.path(f.exitX, f.exitZ, q.x, q.z, 1.85, true);
      expect(p, q.name).not.toBeNull();
      const end = p![p!.length - 1];
      expect(Math.hypot(end[0] - q.x, end[1] - q.z), q.name + ' reachable by Anvil').toBeLessThan(3);
    }
  });
  it('stays connected when both bridges are gone', () => {
    const s = new Sim(MAPS[0]);
    for (const b of s.structures.filter((b) => b.type === 'bridge')) s.damage(b, 1e6, UNITS.bruiser.weapon!, 0, 0);
    const a = s.fort(0),
      b = s.fort(1);
    expect(s.nav.path(a.exitX, a.exitZ, b.exitX, b.exitZ, 1.85, true)).not.toBeNull();
  });
});

describe('rules', () => {
  it('captures a zone and its factory when a robot reaches the flag', () => {
    const s = new Sim(MAPS[0]);
    const q = s.zones.find((q) => q.name === "Scrapper's Row")!;
    const u = s.units.find((u) => u.team === 0 && u.type === 'flea')!;
    const before = s.speedOf(0);
    s.issue({ c: 'order', team: 0, ids: [u.id], order: 'capture', x: q.x, z: q.z, target: q.id });
    run(s, 15);
    expect(q.owner).toBe(0);
    expect(s.buildings.find((b) => b.id === q.building)!.team).toBe(0);
    expect(s.speedOf(0)).toBeGreaterThan(before);
  });
  it('produces faster with more territory', () => {
    expect(productionSpeed(0.75)).toBeGreaterThan(productionSpeed(0.1) * 1.5);
  });
  it('lets robots board, drive and leave abandoned vehicles', () => {
    const s = new Sim(MAPS[0]);
    const v = s.units.find((u) => u.team === -1 && u.type === 'hopper')!;
    const u = s.units.find((u) => u.team === 0 && u.type === 'bolt')!;
    s.issue({ c: 'order', team: 0, ids: [u.id], order: 'board', x: v.x, z: v.z, target: v.id });
    run(s, 25);
    expect(v.team).toBe(0);
    expect(v.crew).toBe('bolt');
    expect(s.unit(u.id)).toBeUndefined();
    s.issue({ c: 'eject', team: 0, ids: [v.id] });
    s.step();
    expect(v.team).toBe(-1);
    expect(v.crew).toBeNull();
  });
  it('snipers can evict drivers, leaving the vehicle up for grabs', () => {
    const s = new Sim(MAPS[0]);
    const [x, z] = uv2xz(0, 44);
    const v = s.spawn('hopper', 1, x, z, 0);
    const w = UNITS.needle.weapon!;
    for (let i = 0; i < 40 && v.crew && !v.dead; i++) {
      v.hp = v.maxHp;
      s.damage(v, w.dmg, w, 0, 0);
    }
    expect(v.crew).toBeNull();
    expect(v.team).toBe(-1);
  });
  it('puts flags, turret pads and empty vehicles on dry open ground', () => {
    const s = new Sim(MAPS[0], 5),
      spots = [...s.zones.flatMap((z) => [z, ...z.pads]), ...s.units.filter((u) => u.team < 0)];
    for (const p of spots) {
      const at = `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
      expect(s.map.waterDist(p.x, p.z), at).toBeGreaterThan(1);
      expect(s.map.cliffDist(p.x, p.z), at).toBeGreaterThan(1);
    }
  });
  it('robots can reach and board every empty vehicle on the map', () => {
    const ids = new Sim(MAPS[0], 5).units.filter((u) => u.team < 0).map((u) => u.id);
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) {
      const s = new Sim(MAPS[0], 5),
        v = s.unit(id)!,
        u = s.units.find((q) => q.team === 0 && q.type === 'bolt')!;
      s.issue({ c: 'order', team: 0, ids: [u.id], order: 'board', x: v.x, z: v.z, target: id });
      run(s, 45);
      expect(v.team, `${v.type} at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`).toBe(0);
    }
  });
  it('stop and get out are not undone by robots acting on their own', () => {
    const s = new Sim(MAPS[0], 5);
    const v = s.units.find((u) => u.team < 0 && u.type === 'hopper')!;
    const a = s.spawn('bolt', 0, v.x + 3.5, v.z, 0),
      b = s.spawn('bolt', 0, v.x, v.z + 3.5, 0);
    s.issue({ c: 'stop', team: 0, ids: [a.id, b.id] });
    run(s, 5);
    expect([a.order, b.order, v.crew]).toEqual([null, null, null]);
    s.issue({ c: 'order', team: 0, ids: [a.id], order: 'board', x: v.x, z: v.z, target: v.id });
    run(s, 9);
    expect(v.team).toBe(0);
    s.issue({ c: 'eject', team: 0, ids: [v.id] });
    run(s, 15);
    expect(v.crew).toBeNull();
  });
  it('engineers rebuild destroyed bridges', () => {
    const s = new Sim(MAPS[0]);
    const b = s.structures.find((b) => b.type === 'bridge')!;
    s.damage(b, 1e6, UNITS.bruiser.weapon!, 0, 0);
    expect(b.dead).toBe(true);
    const [x, z] = uv2xz(-38, 12);
    const e = s.spawn('spanner', 0, x, z, 0);
    s.issue({ c: 'order', team: 0, ids: [e.id], order: 'repair', x: b.x, z: b.z, target: b.id });
    run(s, 40);
    expect(b.dead).toBe(false);
  });
  it('ends when a fort falls', () => {
    const s = new Sim(MAPS[0]);
    s.damage(s.fort(1), 1e6, UNITS.bruiser.weapon!, 0, 0);
    expect(s.over).toEqual({ winner: 0, reason: 'destroyed' });
  });
});

describe('determinism', () => {
  it('replays identically from the same seed', () => {
    const play = () => {
      const s = new Sim(MAPS[0], 7),
        a = new AI(s, 0, 'normal'),
        b = new AI(s, 1, 'hard');
      run(s, 90, () => {
        a.update();
        b.update();
      });
      return s.units.map((u) => [u.id, u.type, u.x, u.z, u.hp].join()).join('|');
    };
    expect(play()).toBe(play());
  }, 30000);
});
