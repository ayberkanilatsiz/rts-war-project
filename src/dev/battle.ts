/** Dev-only: AI versus AI without the UI. /battle.html?t=60&x=60&z=60&d=50&q=ultra */
import { WebGPURenderer } from 'three/webgpu';
import { MAPS } from '../data/map';
import { AI } from '../sim/ai';
import { Sim, TICK } from '../sim/sim';
import { Post, QUALITY, type Tier } from '../render/post';
import { World, loadAssets } from '../render/world';
const p = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(p.get(k) ?? d);
const r = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance', forceWebGL: p.has('gl') });
await r.init();
document.body.append(r.domElement);
document.body.style.margin = '0';
const q = QUALITY[(p.get('q') ?? 'ultra') as Tier];
r.setPixelRatio(num('dpr', 1));
r.setSize(innerWidth, innerHeight);
const w = new World(r, await loadAssets(() => {}), MAPS[0], q),
  post = new Post(r, w.scene, w.camera.cam, q);
w.camera.resize(innerWidth, innerHeight);
const sim = new Sim(MAPS[0], num('seed', 3)),
  ais = [new AI(sim, 0, 'normal'), new AI(sim, 1, 'normal')];
w.setSim(sim);
const tick = (fx: boolean) => {
  sim.step();
  if (fx) for (const e of sim.events) w.event(e);
  for (const a of ais) a.update();
  sim.events.length = 0;
};
for (let i = 0; i < num('t', 20) / TICK - 100; i++) tick(false);
w.camera.goalDist = num('d', 52);
w.camera.setYaw(num('yaw', Math.PI / 4));
w.camera.look(num('x', 60), num('z', 60), true);
if (p.has('hot')) {
  let b = [60, 60],
    n = 0;
  for (const u of sim.units) {
    let c = 0;
    sim.near(u.x, u.z, 11, (o) => {
      if (o.team >= 0 && u.team >= 0 && o.team !== u.team) c++;
    });
    if (c > n) {
      n = c;
      b = [u.x, u.z];
    }
  }
  w.camera.look(b[0], b[1], true);
}
let last = performance.now(),
  acc = 0,
  n = 0,
  ft = 0;
const warm = num('warm', 120);
Object.assign(window as any, {
  sim,
  world: w,
  stats: () => ({
    frames: n,
    ms: ft / Math.max(1, n - 30),
    calls: r.info.render.calls,
    tris: r.info.render.triangles,
    units: sim.units.length,
  }),
});
r.setAnimationLoop(() => {
  const now = performance.now(),
    raw = now - last,
    dt = Math.min(0.1, raw / 1000);
  last = now;
  if (n > 30) ft += raw;
  acc += dt;
  while (acc >= TICK) {
    tick(true);
    acc -= TICK;
  }
  w.update(dt, acc / TICK);
  post.render();
  if (++n === warm) (window as any).__ready = true;
});
