import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { N } from '../data/map';

/** Orbiting battlefield camera with smoothing, screen shake and heightfield picking. */
export class CameraRig {
  readonly cam = new PerspectiveCamera(30, 1, 2, 420);
  readonly target = new Vector3(N / 2, 0, N / 2);
  private goal = this.target.clone();
  yaw = Math.PI / 4;
  private goalYaw = this.yaw;
  dist = 46;
  goalDist = 46;
  pitch = 0.93;
  min = 24;
  max = 88;
  shake = 0;
  private t = 0;
  constructor(private height: (x: number, z: number) => number) {}

  resize(w: number, h: number) {
    this.cam.aspect = w / h;
    this.cam.fov = w < h ? 42 : 30;
    this.cam.updateProjectionMatrix();
  }
  look(x: number, z: number, snap = false) {
    this.goal.set(x, 0, z);
    this.clamp();
    if (snap) {
      this.target.copy(this.goal);
      this.dist = this.goalDist;
      this.yaw = this.goalYaw;
    }
  }
  /** Pan in screen space, in world units. */
  pan(right: number, down: number) {
    const c = Math.cos(this.goalYaw),
      s = Math.sin(this.goalYaw);
    this.goal.x += right * s + down * c;
    this.goal.z += -right * c + down * s;
    this.clamp();
  }
  zoom(f: number) {
    this.goalDist = Math.min(this.max, Math.max(this.min, this.goalDist * f));
  }
  rotate(a: number) {
    this.goalYaw += a;
  }
  setYaw(a: number) {
    this.goalYaw = a;
  }
  kick(x: number, z: number, s: number) {
    const d = Math.hypot(x - this.target.x, z - this.target.z);
    this.shake = Math.min(1.4, this.shake + s * Math.max(0, 1 - d / 42));
  }
  private clamp() {
    this.goal.x = Math.min(N - 4, Math.max(4, this.goal.x));
    this.goal.z = Math.min(N - 4, Math.max(4, this.goal.z));
  }

  update(dt: number) {
    this.t += dt;
    const k = 1 - Math.exp(-11 * dt);
    this.target.lerp(this.goal, k);
    this.yaw += (this.goalYaw - this.yaw) * (1 - Math.exp(-8 * dt));
    this.dist += (this.goalDist - this.dist) * (1 - Math.exp(-9 * dt));
    const y = Math.max(0, this.height(this.target.x, this.target.z)) * 0.3,
      zoom = (this.dist - this.min) / (this.max - this.min),
      p = this.pitch - (1 - zoom) * 0.16;
    const h = Math.cos(p) * this.dist,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      q = this.shake * this.shake * 0.55;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sx = Math.sin(this.t * 61) * q,
      sy = Math.sin(this.t * 53 + 1) * q,
      sz = Math.sin(this.t * 47 + 2) * q;
    this.cam.position.set(this.target.x + c * h + sx, y + Math.sin(p) * this.dist + sy, this.target.z + s * h + sz);
    this.cam.lookAt(this.target.x + sx * 0.5, y, this.target.z + sz * 0.5);
    this.cam.updateMatrixWorld();
  }
  private a = new Vector3();
  private b = new Vector3();
  /** Screen (ndc) to ground. */
  ground(nx: number, ny: number, out: Vector3): Vector3 | null {
    const o = this.a.copy(this.cam.position),
      d = this.b.set(nx, ny, 0.5).unproject(this.cam).sub(o).normalize();
    if (d.y > -0.01) return null;
    let t = (12 - o.y) / d.y;
    if (t < 0) t = 0;
    const end = (-3 - o.y) / d.y;
    for (let st = 0.6; t < end; t += st)
      if (o.y + d.y * t < this.height(o.x + d.x * t, o.z + d.z * t)) {
        t -= st;
        for (let i = 0; i < 8; i++) {
          st /= 2;
          if (o.y + d.y * (t + st) > this.height(o.x + d.x * (t + st), o.z + d.z * (t + st))) t += st;
        }
        break;
      }
    return out.set(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
  }
}
