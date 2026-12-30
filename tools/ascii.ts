import { MAPS, N, compileMap, uv2xz } from '../src/data/map';
const m = compileMap(MAPS[0]);
for (let v = -84; v <= 84; v += 3) {
  let r = '';
  for (let u = -84; u <= 84; u += 1.5) {
    const [x, z] = uv2xz(u, v);
    if (x < 0 || z < 0 || x >= N || z >= N) {
      r += ' ';
      continue;
    }
    const c = m.cells[(z | 0) * N + (x | 0)];
    const q = m.def.zones.findIndex((q) => Math.hypot(q.u - u, q.v - v) < 1.6);
    r +=
      q >= 0
        ? 'F'
        : m.def.zones.some((q) => q.building && Math.abs(q.u + q.building.du - u) < 3.5 && Math.abs(q.v + q.building.dv - v) < 3)
          ? 'B'
          : m.def.neutrals.some((n) => Math.hypot(n.u - u, n.v - v) < 1.6)
            ? 'v'
            : '.#~=:'[c];
  }
  console.log(r);
}
