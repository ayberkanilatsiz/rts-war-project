/** Personality tuning: npx vite-node tools/tune.ts '<json tweak for hard>' <seed0> <games>. Sides alternate every game. */
import { MAPS } from '../src/data/map';
import { AI } from '../src/sim/ai';
import { Sim } from '../src/sim/sim';
const [tw, seed0, games, dA = 'hard', dB = 'normal'] = process.argv.slice(2);
let w = 0,
  l = 0,
  side = 0,
  mins = 0;
for (let g = 0; g < +games; g++) {
  const s = new Sim(MAPS[0], +seed0 + g),
    t = g % 2;
  const ai = [new AI(s, t, dA as any, JSON.parse(tw)), new AI(s, 1 - t, dB as any)];
  while (!s.over && s.time < 1200) {
    s.step();
    ai.forEach((x) => x.update());
    s.events = [];
  }
  if (s.over?.winner === t) w++;
  else if (s.over) l++;
  if (s.over?.winner === 0) side++;
  mins += s.time / 60;
}
console.log(`${dA} ${tw}`.padEnd(70), `${w}-${l}  south wins ${side}/${games}  avg ${(mins / +games).toFixed(1)} min`);
