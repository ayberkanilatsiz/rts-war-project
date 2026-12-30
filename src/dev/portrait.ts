/** Dev-only: all commander moods side by side. */
import { ACESFilmicToneMapping, WebGPURenderer } from 'three/webgpu';
import { Commander, type Mood } from '../render/commander';
import { DESERT, makeDetailTexture, makeEnvironment, makeSmokeTexture } from '../render/materials';
const r = new WebGPURenderer({ forceWebGL: location.search.includes('gl') });
await r.init();
r.toneMapping = ACESFilmicToneMapping;
r.shadowMap.enabled = true;
const d = makeDetailTexture(),
  s = makeSmokeTexture(),
  env = makeEnvironment(r, DESERT);
document.body.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:8px;background:#222';
const only = new URLSearchParams(location.search).get('m'),
  cs = (['neutral', 'happy', 'smug', 'angry', 'worried', 'shock', 'panic', 'neutral'] as Mood[])
    .filter((m) => !only || m === only)
    .map((m, i) => {
      const c = document.createElement('canvas');
      c.style.cssText = only ? 'width:900px;height:900px' : 'width:100%;aspect-ratio:1/1.05';
      document.body.append(c);
      const k = new Commander(r, c, d, s, env, DESERT, i === 7 ? 1 : 0, true);
      k.setMood(m);
      return k;
    });
let n = 0;
r.setAnimationLoop(() => {
  cs.forEach((c, i) => {
    c.update(1 / 60, i % 2 ? Math.max(0, Math.sin(n * 0.3)) * 0.8 : 0);
    c.render();
  });
  if (++n === 160) (window as any).__ready = true;
});
