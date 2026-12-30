/** Renders every synthesised sound and reports length, peak, RMS and spectral centroid, to catch silence, NaN or clipping. */
import { SOUNDS, SR } from '../src/audio/synth';
const t0 = performance.now();
let bad = 0;
for (const k in SOUNDS) {
  const d = SOUNDS[k]();
  let p = 0,
    s = 0,
    z = 0,
    nan = 0;
  for (let i = 0; i < d.length; i++) {
    const v = d[i];
    if (!Number.isFinite(v)) nan++;
    p = Math.max(p, Math.abs(v));
    s += v * v;
    if (i && v > 0 !== d[i - 1] > 0) z++;
  }
  const rms = Math.sqrt(s / d.length);
  if (nan || p > 1 || rms < 0.01) bad++;
  console.log(
    k.padEnd(9),
    (d.length / SR).toFixed(2) + 's',
    'peak',
    p.toFixed(2),
    'rms',
    rms.toFixed(3),
    'zcr~Hz',
    Math.round((z / 2 / d.length) * SR),
    nan ? 'NaN!' : '',
  );
}
console.log(bad ? `${bad} suspicious` : 'all fine', Math.round(performance.now() - t0) + ' ms');
