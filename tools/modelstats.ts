import { buildRigs, buildCommon } from '../src/render/models';
import { buildBuildings, bridgeModel, props } from '../src/render/buildings';
const tri = (g: any) => g.attributes.position.count / 3;
const nan = (g: any) =>
  Array.from(g.attributes.position.array as Float32Array).some((v) => !Number.isFinite(v)) ||
  Array.from(g.attributes.normal.array as Float32Array).some((v) => !Number.isFinite(v));
for (const [k, r] of Object.entries(buildRigs())) {
  let t = 0,
    bad = false;
  for (const [n, g] of Object.entries(r.parts)) {
    if (!g) continue;
    t += tri(g) * (n === 'wheel' ? 4 : n === 'thigh' || n === 'shin' ? 2 : 1);
    bad ||= nan(g);
  }
  console.log(k, t, bad ? 'NaN!' : '');
}
for (const [k, b] of Object.entries(buildBuildings())) console.log(k, tri(b.body), nan(b.body) ? 'NaN!' : '');
console.log(
  'bridge',
  tri(bridgeModel(15, 4.6)),
  'common',
  Object.values(buildCommon()).map(tri).join(','),
  'props',
  props().map(tri).join(','),
);
