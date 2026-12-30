import { Cell, N, type CompiledMap } from '../data/map';

/** Grid navigation: clearance field, A* with string pulling, and line-of-fire tests. */
export class Nav {
  /** 1 = blocked */
  readonly blocked = new Uint8Array(N * N);
  /** Approximate distance (world units) to the nearest blocked cell. */
  readonly clear = new Float32Array(N * N);
  /** Connected component id per cell for quick reachability tests. */
  readonly comp = new Int32Array(N * N);
  private g = new Float32Array(N * N);
  private came = new Int32Array(N * N);
  private stamp = new Uint32Array(N * N);
  private closed = new Uint32Array(N * N);
  private run = 0;
  private heap = new Int32Array(N * N * 4);
  private hf = new Float32Array(N * N * 4);
  private hn = 0;

  constructor(readonly map: CompiledMap) {}

  /** Recompute after the walkable area changed. `dynamic(k)` returns true for extra blocked cells. */
  rebuild(dynamic: (k: number) => boolean) {
    const { cells } = this.map;
    for (let k = 0; k < N * N; k++) {
      const c = cells[k];
      this.blocked[k] = c === Cell.Cliff || c === Cell.Water || dynamic(k) ? 1 : 0;
    }
    // Two-pass chamfer distance transform.
    const D = this.clear,
      D1 = 1,
      D2 = Math.SQRT2;
    for (let k = 0; k < N * N; k++) D[k] = this.blocked[k] ? 0 : 1e6;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        let d = D[k];
        if (i === 0 || j === 0 || i === N - 1 || j === N - 1) d = Math.min(d, 1);
        if (i > 0) d = Math.min(d, D[k - 1] + D1);
        if (j > 0) d = Math.min(d, D[k - N] + D1);
        if (i > 0 && j > 0) d = Math.min(d, D[k - N - 1] + D2);
        if (i < N - 1 && j > 0) d = Math.min(d, D[k - N + 1] + D2);
        D[k] = d;
      }
    for (let j = N - 1; j >= 0; j--)
      for (let i = N - 1; i >= 0; i--) {
        const k = j * N + i;
        let d = D[k];
        if (i < N - 1) d = Math.min(d, D[k + 1] + D1);
        if (j < N - 1) d = Math.min(d, D[k + N] + D1);
        if (i < N - 1 && j < N - 1) d = Math.min(d, D[k + N + 1] + D2);
        if (i > 0 && j < N - 1) d = Math.min(d, D[k + N - 1] + D2);
        D[k] = d;
      }
    this.comp.fill(-1);
    const stack: number[] = [];
    let id = 0;
    for (let s = 0; s < N * N; s++) {
      if (this.blocked[s] || this.comp[s] >= 0) continue;
      stack.push(s);
      this.comp[s] = id;
      while (stack.length) {
        const k = stack.pop()!,
          i = k % N,
          j = (k / N) | 0;
        if (i > 0 && !this.blocked[k - 1] && this.comp[k - 1] < 0) {
          this.comp[k - 1] = id;
          stack.push(k - 1);
        }
        if (i < N - 1 && !this.blocked[k + 1] && this.comp[k + 1] < 0) {
          this.comp[k + 1] = id;
          stack.push(k + 1);
        }
        if (j > 0 && !this.blocked[k - N] && this.comp[k - N] < 0) {
          this.comp[k - N] = id;
          stack.push(k - N);
        }
        if (j < N - 1 && !this.blocked[k + N] && this.comp[k + N] < 0) {
          this.comp[k + N] = id;
          stack.push(k + N);
        }
      }
      id++;
    }
  }

  idx(x: number, z: number): number {
    const i = Math.min(N - 1, Math.max(0, Math.floor(x))),
      j = Math.min(N - 1, Math.max(0, Math.floor(z)));
    return j * N + i;
  }

  /** Clearance in cells a unit of radius r needs. */
  need(r: number): number {
    return r <= 0.8 ? 1 : r <= 1.3 ? 1.4 : 2;
  }

  ok(x: number, z: number, need: number): boolean {
    if (x < 1 || z < 1 || x > N - 1 || z > N - 1) return false;
    return this.clear[this.idx(x, z)] >= need;
  }

  /** Nearest passable point to (x, z), optionally in the same connected component as `from`. */
  nearest(x: number, z: number, need: number, fromK = -1): [number, number] | null {
    const want = fromK >= 0 ? this.comp[fromK] : -1;
    const good = (k: number) => this.clear[k] >= need && (want < 0 || this.comp[k] === want);
    const ci = Math.min(N - 1, Math.max(0, Math.floor(x))),
      cj = Math.min(N - 1, Math.max(0, Math.floor(z)));
    if (good(cj * N + ci)) return [x, z];
    let best: [number, number] | null = null,
      bd = 1e9;
    for (let r = 1; r < 26; r++) {
      for (let j = cj - r; j <= cj + r; j++)
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= N || j >= N) continue;
          if (!good(j * N + i)) continue;
          const d = (i + 0.5 - x) ** 2 + (j + 0.5 - z) ** 2;
          if (d < bd) {
            bd = d;
            best = [i + 0.5, j + 0.5];
          }
        }
      if (best) return best;
    }
    return null;
  }

  private push(k: number, f: number) {
    let i = this.hn++;
    const { heap, hf } = this;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hf[p] <= f) break;
      heap[i] = heap[p];
      hf[i] = hf[p];
      i = p;
    }
    heap[i] = k;
    hf[i] = f;
  }
  private pop(): number {
    const { heap, hf } = this;
    const top = heap[0],
      k = heap[--this.hn],
      f = hf[this.hn];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= this.hn) break;
      if (c + 1 < this.hn && hf[c + 1] < hf[c]) c++;
      if (hf[c] >= f) break;
      heap[i] = heap[c];
      hf[i] = hf[c];
      i = c;
    }
    heap[i] = k;
    hf[i] = f;
    return top;
  }

  /** Returns waypoints from start (exclusive) to goal (inclusive), or null when unreachable. */
  path(sx: number, sz: number, gx: number, gz: number, radius: number, likesRoads: boolean): [number, number][] | null {
    const need = this.need(radius);
    let startK = this.idx(sx, sz);
    // A unit pushed into a tight spot may start below its own clearance.
    const s = this.clear[startK] >= need ? null : this.nearest(sx, sz, need);
    if (s) startK = this.idx(s[0], s[1]);
    const g = this.nearest(gx, gz, need, startK);
    if (!g) return null;
    const goalK = this.idx(g[0], g[1]);
    const gi = goalK % N,
      gj = (goalK / N) | 0;
    if (this.los(sx, sz, g[0], g[1], need)) return [g];

    const run = ++this.run,
      { g: G, came, stamp, closed, clear, blocked, map } = this;
    const H = (k: number) => {
      const dx = Math.abs((k % N) - gi),
        dz = Math.abs(((k / N) | 0) - gj);
      return (dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz)) * (likesRoads ? 0.8 : 1);
    };
    this.hn = 0;
    G[startK] = 0;
    came[startK] = -1;
    stamp[startK] = run;
    this.push(startK, H(startK));
    let found = false,
      guard = 0;
    while (this.hn > 0 && guard++ < 60000) {
      const k = this.pop();
      if (closed[k] === run) continue;
      closed[k] = run;
      if (k === goalK) {
        found = true;
        break;
      }
      const i = k % N,
        j = (k / N) | 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di,
            nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const nk = nj * N + ni;
          if (blocked[nk] || closed[nk] === run || (clear[nk] < need && clear[nk] <= clear[k])) continue;
          if (di && dj && (blocked[j * N + ni] || blocked[nj * N + i])) continue;
          let cost = di && dj ? Math.SQRT2 : 1;
          if (clear[nk] < need + 1) cost *= 1.35;
          if (map.cells[nk] === Cell.Ford) cost *= 1.5;
          else if (likesRoads && map.road[nk] < 0.3) cost *= 0.8;
          const ng = G[k] + cost;
          if (stamp[nk] === run && ng >= G[nk]) continue;
          stamp[nk] = run;
          G[nk] = ng;
          came[nk] = k;
          this.push(nk, ng + H(nk));
        }
    }
    if (!found) return null;
    const cells: number[] = [];
    for (let k = goalK; k !== -1; k = came[k]) cells.push(k);
    cells.reverse();
    // String pulling
    const pts: [number, number][] = [];
    let ax = sx,
      az = sz,
      i = 0;
    while (i < cells.length - 1) {
      let far = i + 1;
      for (let step = Math.min(cells.length - 1, i + 28); step > i + 1; step -= step > i + 8 ? 3 : 1) {
        const k = cells[step];
        if (this.los(ax, az, (k % N) + 0.5, ((k / N) | 0) + 0.5, need)) {
          far = step;
          break;
        }
      }
      i = far;
      ax = (cells[i] % N) + 0.5;
      az = ((cells[i] / N) | 0) + 0.5;
      pts.push([ax, az]);
    }
    if (pts.length) pts[pts.length - 1] = g;
    else pts.push(g);
    return pts;
  }

  /** Straight-line walkability. */
  los(ax: number, az: number, bx: number, bz: number, need: number): boolean {
    const d = Math.hypot(bx - ax, bz - az),
      n = Math.ceil(d * 2);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (this.clear[this.idx(ax + (bx - ax) * t, az + (bz - az) * t)] < need) return false;
    }
    return true;
  }

  /** Direct-fire line test: only cliffs stop projectiles. */
  canShoot(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az),
      n = Math.ceil(d * 1.4);
    let hit = 0;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.map.cells[this.idx(ax + (bx - ax) * t, az + (bz - az) * t)] === Cell.Cliff && ++hit > 1) return false;
    }
    return true;
  }
}
