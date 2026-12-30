/** How fast each difficulty overruns a player who does nothing: npx vite-node tools/pressure.ts [seeds] */
import { MAPS } from '../src/data/map';
import { AI } from '../src/sim/ai';
import { Sim } from '../src/sim/sim';
import type { Difficulty } from '../src/sim/types';

const seeds = +(process.argv[2] ?? 4);
for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
  for (let g = 0; g < seeds; g++) {
    const s = new Sim(MAPS[0], 50 + g);
    const ai = new AI(s, 1, d);
    const at: number[] = [];
    while (!s.over && s.time < 1200) {
      s.step();
      ai.update();
      s.events = [];
      if (at.length < 6 && s.time >= (at.length + 1) * 30) at.push(s.zonesOf(1));
    }
    console.log(
      d.padEnd(7),
      `enemy zones every 30 s: ${at.join(' ')}`.padEnd(48),
      s.over ? `player loses after ${(s.time / 60).toFixed(1)} min` : 'survives',
    );
  }
}
