import { Cell, N, fbm } from '../data/map';
import { UNITS } from '../data/units';
import type { Sim } from '../sim/sim';
import type { CameraRig } from '../render/camera';

export const TEAM_CSS = ['#3f9bff', '#ff4b38'],
  NEUTRAL_CSS = '#b9a878';
/** Round radar that turns with the camera. */
export class Radar {
  private g: CanvasRenderingContext2D;
  private base: HTMLCanvasElement;
  private tint = document.createElement('canvas');
  private key = '';
  private pings: { x: number; z: number; t: number; c: string }[] = [];
  private sweep = 0;
  readonly range = 78;
  constructor(
    readonly el: HTMLCanvasElement,
    private map: Sim['map'],
  ) {
    this.g = el.getContext('2d')!;
    const b = (this.base = document.createElement('canvas'));
    b.width = b.height = N * 2;
    const c = b.getContext('2d')!,
      im = c.createImageData(N * 2, N * 2);
    for (let j = 0; j < N * 2; j++)
      for (let i = 0; i < N * 2; i++) {
        const x = i / 2,
          z = j / 2,
          k = (z | 0) * N + (x | 0),
          t = map.cells[k],
          n = fbm(x * 0.3, z * 0.3, 3) * 0.35 + 0.8,
          col =
            t === Cell.Cliff
              ? [58, 36, 26]
              : t === Cell.Water
                ? [22, 66, 74]
                : t === Cell.Ford
                  ? [70, 112, 104]
                  : t === Cell.Bridge
                    ? [120, 112, 98]
                    : map.road[k] < 0
                      ? [112, 92, 74]
                      : [134, 98, 62],
          o = (j * N * 2 + i) * 4;
        for (let q = 0; q < 3; q++) im.data[o + q] = col[q] * n;
        im.data[o + 3] = 255;
      }
    c.putImageData(im, 0, 0);
    this.tint.width = this.tint.height = N;
  }
  ping(x: number, z: number, c: string) {
    this.pings.push({ x, z, t: 0, c });
  }
  /** Pointer position on the element to world coordinates. */
  world(px: number, py: number, cam: CameraRig): [number, number] {
    const r = this.el.getBoundingClientRect(),
      k = (this.range * 2) / r.width,
      sx = (px - r.left - r.width / 2) * k,
      sy = (py - r.top - r.height / 2) * k,
      s = Math.sin(cam.yaw),
      c = Math.cos(cam.yaw);
    return [N / 2 + sx * s + sy * c, N / 2 - sx * c + sy * s];
  }

  draw(sim: Sim, cam: CameraRig, corners: ([number, number] | null)[], dt: number) {
    const css = this.el.clientWidth;
    if (!css) return;
    const dpr = Math.min(2, devicePixelRatio),
      W = Math.round(css * dpr);
    if (this.el.width !== W) this.el.width = this.el.height = W;
    const g = this.g,
      k = W / (this.range * 2),
      s = Math.sin(cam.yaw),
      c = Math.cos(cam.yaw),
      P = (x: number, z: number): [number, number] => {
        const dx = x - N / 2,
          dz = z - N / 2;
        return [W / 2 + (dx * s - dz * c) * k, W / 2 + (dx * c + dz * s) * k];
      };
    const key = sim.zones.map((z) => z.owner).join();
    if (key !== this.key) {
      this.key = key;
      const t = this.tint.getContext('2d')!,
        im = t.createImageData(N, N),
        rgb = [
          [40, 130, 255],
          [255, 50, 30],
        ];
      for (let i = 0; i < N * N; i++) {
        const z = this.map.zone[i],
          o = sim.zones[z].owner,
          x = i % N,
          edge = (x < N - 1 && this.map.zone[i + 1] !== z) || (i < N * N - N && this.map.zone[i + N] !== z);
        if (edge) im.data.set([245, 232, 200, 120], i * 4);
        else if (o >= 0 && this.map.cells[i] !== Cell.Cliff) im.data.set([...rgb[o], 118], i * 4);
      }
      t.putImageData(im, 0, 0);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2, 0, 7);
    g.clip();
    g.fillStyle = '#160f0b';
    g.fillRect(0, 0, W, W);
    g.transform(k * s, k * c, -k * c, k * s, W / 2, W / 2);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, -N / 2, -N / 2, N, N);
    g.drawImage(this.tint, -N / 2, -N / 2, N, N);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const u = W / 220;
    for (const b of sim.buildings) {
      const [x, y] = P(b.x, b.z),
        q = (b.type === 'fort' ? 6.5 : 4) * u;
      g.fillStyle = '#100c0a';
      g.fillRect(x - q - u, y - q - u, q * 2 + 2 * u, q * 2 + 2 * u);
      g.fillStyle = b.dead ? '#554b42' : b.team < 0 ? NEUTRAL_CSS : TEAM_CSS[b.team];
      g.fillRect(x - q, y - q, q * 2, q * 2);
      if (b.type === 'fort') {
        g.fillStyle = '#fff3d6';
        g.fillRect(x - 2 * u, y - 2 * u, 4 * u, 4 * u);
      }
    }
    for (const z of sim.zones) {
      const [x, y] = P(z.x, z.z);
      g.strokeStyle = '#120c08';
      g.lineWidth = 3.4 * u;
      g.beginPath();
      g.arc(x, y, 3 * u, 0, 7);
      g.stroke();
      g.strokeStyle = z.owner < 0 ? '#f3e6c4' : z.progress > 0 && (sim.time * 4) % 1 < 0.5 ? '#fff' : TEAM_CSS[z.owner];
      g.lineWidth = 1.6 * u;
      g.stroke();
    }
    for (const q of sim.units) {
      const [x, y] = P(q.x, q.z),
        v = UNITS[q.type].cls !== 'infantry',
        r = (v ? 2.9 : 1.9) * u;
      g.fillStyle = '#0b0807';
      g.beginPath();
      g.arc(x, y, r + u * 0.9, 0, 7);
      g.fill();
      g.fillStyle = q.team < 0 ? '#ffd86b' : q.team ? '#ff8d7c' : '#9fd0ff';
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
    if (corners.every(Boolean)) {
      g.beginPath();
      corners.forEach((q, i) => {
        const [x, y] = P(q![0], q![1]);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.closePath();
      g.strokeStyle = 'rgba(255,244,214,.9)';
      g.lineWidth = 1.4 * u;
      g.stroke();
    }
    this.pings = this.pings.filter((p) => (p.t += dt) < 1.6);
    for (const p of this.pings) {
      const [x, y] = P(p.x, p.z),
        f = (p.t % 0.8) / 0.8;
      g.strokeStyle = p.c;
      g.globalAlpha = 1 - f;
      g.lineWidth = 2 * u;
      g.beginPath();
      g.arc(x, y, (3 + f * 18) * u, 0, 7);
      g.stroke();
      g.globalAlpha = 1;
    }
    this.sweep += dt * 1.5;
    const cg = g.createConicGradient(this.sweep, W / 2, W / 2);
    cg.addColorStop(0, 'rgba(255,214,140,0)');
    cg.addColorStop(0.86, 'rgba(255,214,140,0)');
    cg.addColorStop(1, 'rgba(255,214,140,.2)');
    g.fillStyle = cg;
    g.fillRect(0, 0, W, W);
    const vg = g.createRadialGradient(W / 2, W / 2, W * 0.34, W / 2, W / 2, W / 2);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, W);
    g.restore();
  }
}
