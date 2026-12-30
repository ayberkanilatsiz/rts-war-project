/** AI vs AI balance report: npx vite-node tools/arena.ts [games] [diffA] [diffB] [seed0] */
import { MAPS } from '../src/data/map';
import { UNITS } from '../src/data/units';
import { AI } from '../src/sim/ai';
import { Sim } from '../src/sim/sim';
import type { Difficulty } from '../src/sim/types';

const wins = [0, 0, 0];
const mins: number[] = [];
const quiet = process.argv.includes('-q');
const [games = '4', a = 'normal', b = 'normal', seed0 = '1'] = process.argv.slice(2);
for (let g = 0; g < +games; g++) {
  const s = new Sim(MAPS[0], +seed0 + g);
  const ai = [new AI(s, 0, a as Difficulty), new AI(s, 1, b as Difficulty)];
  const t0 = performance.now();
  let worst = 0,
    lead = 0,
    last = 0,
    bad = 0;
  const curve: string[] = [];
  const kinds: Record<string, number> = {};
  while (!s.over && s.time < 1500) {
    const t = performance.now();
    s.step();
    ai.forEach((x) => x.update());
    for (const e of s.events) {
      if (e.t === 'produced') kinds[e.utype] = (kinds[e.utype] ?? 0) + 1;
      if (e.t === 'badOrder') bad++;
    }
    s.events = [];
    worst = Math.max(worst, performance.now() - t);
    if (s.tick % 1200 === 0) curve.push(`${s.zonesOf(0)}-${s.zonesOf(1)}/${s.pop(0)}-${s.pop(1)}`);
    const l = Math.sign(s.zonesOf(0) - s.zonesOf(1));
    if (l && l !== last) {
      lead++;
      last = l;
    }
    for (const u of s.units) if (!Number.isFinite(u.x + u.z + u.hp)) throw new Error('NaN ' + u.type);
  }
  wins[s.over?.winner ?? 2]++;
  mins.push(s.time / 60);
  if (!quiet)
    console.log(
      `seed ${+seed0 + g} ${a} vs ${b}: winner ${s.over?.winner ?? '-'} (${s.over?.reason ?? 'timeout'}) at ${(s.time / 60).toFixed(1)} min, lead changes ${lead}, avg tick ${((performance.now() - t0) / s.tick).toFixed(2)} ms, worst ${worst.toFixed(1)} ms, bad orders ${bad}`,
    );
  if (!quiet) console.log('   ', curve.join(' '), '\n   ', JSON.stringify(kinds), JSON.stringify(s.stats));
}
console.log(`== ${a} vs ${b}: team0 ${wins[0]}, team1 ${wins[1]}, timeout ${wins[2]}; minutes ${mins.map((m) => m.toFixed(1)).join(' ')}`);
