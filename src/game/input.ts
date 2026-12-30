/** Mouse, keyboard and touch. Emits intentions; knows nothing about rules. */
import { Vector3 } from 'three/webgpu';
import type { CameraRig } from '../render/camera';

export interface InputTarget {
  camera: CameraRig;
  enabled(): boolean;
  boxMode(): boolean;
  tap(x: number, y: number, o: { add: boolean; touch: boolean; double: boolean }): void;
  context(x: number, y: number, queue: boolean): void;
  box(x0: number, y0: number, x1: number, y1: number, add: boolean): void;
  hover(x: number, y: number): void;
  key(k: string, e: KeyboardEvent): boolean;
}
export class Input {
  private keys = new Set<string>();
  private mouse = { x: 0, y: 0, in: false };
  private down: { x: number; y: number; t: number; button: number; id: number; moved: boolean } | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; a: number; x: number; y: number } | null = null;
  private box: HTMLElement;
  private lastTap = { t: 0, x: 0, y: 0 };
  private hold = 0;
  private boxing = false;
  private vel = { x: 0, y: 0 };
  constructor(
    private el: HTMLElement,
    overlay: HTMLElement,
    private t: InputTarget,
  ) {
    this.box = document.createElement('div');
    this.box.className = 'selbox';
    overlay.append(this.box);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this.pd(e));
    addEventListener('pointermove', (e) => this.pm(e));
    addEventListener('pointerup', (e) => this.pu(e));
    addEventListener('pointercancel', (e) => this.pu(e, true));
    document.addEventListener('pointerleave', () => {
      this.mouse.in = false;
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!t.enabled()) return;
        if (e.shiftKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        t.camera.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0028)));
      },
      { passive: false },
    );
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || !t.enabled()) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k.startsWith('Arrow') || k === ' ' || k === 'Tab') e.preventDefault();
      if (!e.repeat && t.key(k, e)) return;
      this.keys.add(k);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
    addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.in = false;
    });
  }
  private showBox(x: number, y: number) {
    const d = this.down!;
    Object.assign(this.box.style, {
      display: 'block',
      left: Math.min(d.x, x) + 'px',
      top: Math.min(d.y, y) + 'px',
      width: Math.abs(x - d.x) + 'px',
      height: Math.abs(y - d.y) + 'px',
    });
  }
  private worldPerPx() {
    const c = this.t.camera;
    return (2 * c.dist * Math.tan((c.cam.fov * Math.PI) / 360)) / innerHeight;
  }

  private pd(e: PointerEvent) {
    if (!this.t.enabled()) return;
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) {
        this.down = null;
        this.boxing = false;
        this.box.style.display = 'none';
        clearTimeout(this.hold);
        const [a, b] = [...this.touches.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        return;
      }
      if (this.touches.size > 2) return;
    }
    this.vel.x = this.vel.y = 0;
    this.down = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button, id: e.pointerId, moved: false };
    this.boxing = e.pointerType !== 'touch' ? e.button === 0 : this.t.boxMode();
    if (e.pointerType === 'touch' && !this.boxing)
      this.hold = window.setTimeout(() => {
        if (this.down && !this.down.moved) {
          this.boxing = true;
          navigator.vibrate?.(12);
          this.showBox(this.down.x + 1, this.down.y + 1);
        }
      }, 380);
  }
  private pm(e: PointerEvent) {
    if (e.pointerType !== 'touch') {
      this.mouse = { x: e.clientX, y: e.clientY, in: true };
      if (!this.down && e.target === this.el) this.t.hover(e.clientX, e.clientY);
    }
    const tp = this.touches.get(e.pointerId),
      px = tp ? e.clientX - tp.x : e.movementX,
      py = tp ? e.clientY - tp.y : e.movementY;
    if (tp) {
      tp.x = e.clientX;
      tp.y = e.clientY;
    }
    if (this.pinch && this.touches.size >= 2) {
      const [a, b] = [...this.touches.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y),
        an = Math.atan2(b.y - a.y, b.x - a.x),
        x = (a.x + b.x) / 2,
        y = (a.y + b.y) / 2,
        k = this.worldPerPx(),
        da = Math.atan2(Math.sin(an - this.pinch.a), Math.cos(an - this.pinch.a));
      this.t.camera.zoom(this.pinch.d / Math.max(20, d));
      if (Math.abs(da) < 0.5) this.t.camera.rotate(-da);
      this.t.camera.pan(-(x - this.pinch.x) * k, (-(y - this.pinch.y) * k) / 0.8);
      this.pinch = { d, a: an, x, y };
      return;
    }
    const d = this.down;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'touch' ? 11 : 5)) {
      d.moved = true;
      clearTimeout(this.hold);
    }
    if (!d.moved) return;
    if (this.boxing) this.showBox(e.clientX, e.clientY);
    else if (e.pointerType === 'touch' || d.button === 1 || d.button === 2) {
      const k = this.worldPerPx();
      this.t.camera.pan(-px * k, (-py * k) / 0.8);
      if (tp) {
        this.vel.x = this.vel.x * 0.6 + -px * k * 24;
        this.vel.y = this.vel.y * 0.6 + ((-py * k) / 0.8) * 24;
      }
    }
  }
  private pu(e: PointerEvent, cancel = false) {
    clearTimeout(this.hold);
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinch = null;
    const d = this.down;
    if (!d || d.id !== e.pointerId) return;
    this.down = null;
    this.box.style.display = 'none';
    const touch = e.pointerType === 'touch',
      add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (cancel || !this.t.enabled()) return;
    if (this.boxing && d.moved) {
      this.vel.x = this.vel.y = 0;
      this.t.box(Math.min(d.x, e.clientX), Math.min(d.y, e.clientY), Math.max(d.x, e.clientX), Math.max(d.y, e.clientY), add);
      return;
    }
    if (d.moved) return;
    this.vel.x = this.vel.y = 0;
    if (d.button === 2) this.t.context(e.clientX, e.clientY, e.shiftKey);
    else if (d.button === 0) {
      const n = performance.now(),
        dbl = n - this.lastTap.t < 330 && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 26;
      this.lastTap = { t: dbl ? 0 : n, x: e.clientX, y: e.clientY };
      this.t.tap(e.clientX, e.clientY, { add, touch, double: dbl });
    }
  }
  update(dt: number) {
    if (!this.t.enabled()) return;
    const c = this.t.camera,
      v = c.dist * 0.95 * dt,
      K = this.keys;
    let x = 0,
      y = 0;
    if (K.has('ArrowLeft')) x--;
    if (K.has('ArrowRight')) x++;
    if (K.has('ArrowUp')) y--;
    if (K.has('ArrowDown')) y++;
    if (this.mouse.in && !this.down && document.hasFocus() && matchMedia('(pointer: fine)').matches) {
      const m = 7;
      if (this.mouse.x < m) x--;
      else if (this.mouse.x > innerWidth - m) x++;
      if (this.mouse.y < m) y--;
      else if (this.mouse.y > innerHeight - m) y++;
    }
    if (x || y) c.pan(x * v, y * v * 1.2);
    if (K.has('[')) c.rotate(dt * 1.7);
    if (K.has(']')) c.rotate(-dt * 1.7);
    if (Math.abs(this.vel.x) + Math.abs(this.vel.y) > 0.4 && !this.down) {
      c.pan(this.vel.x * dt, this.vel.y * dt);
      const f = Math.exp(-5 * dt);
      this.vel.x *= f;
      this.vel.y *= f;
    }
  }
}
export const v3 = new Vector3();
