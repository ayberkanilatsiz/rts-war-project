/** Instanced drawing with one interleaved instance buffer: a 3x4 matrix plus the two data vectors used by the machine shader. */
import {
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  type BufferGeometry,
  type Material,
  type Matrix4,
} from 'three/webgpu';
import { Fn, attribute, dot, normalGeometry, normalLocal, normalize, positionGeometry, vec3, vec4 } from 'three/tsl';
import type { N } from './materials';

const STRIDE = 20;
export const GHOST_LAYER = 1;
export class PartBatch {
  readonly mesh: Mesh;
  /** Silhouette seen through whatever hides the model. */ readonly ghost: Mesh | null = null;
  n = 0;
  private geo: InstancedBufferGeometry;
  private buf: InstancedInterleavedBuffer;
  private d: Float32Array;
  constructor(
    src: BufferGeometry,
    mat: Material,
    readonly cap: number,
    shadow = true,
    ghost?: Material,
  ) {
    const g = new InstancedBufferGeometry();
    g.index = src.index;
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    this.d = new Float32Array(cap * STRIDE);
    this.buf = new InstancedInterleavedBuffer(this.d, STRIDE, 1);
    this.buf.setUsage(DynamicDrawUsage);
    ['iM0', 'iM1', 'iM2', 'iA', 'iB'].forEach((n, i) => g.setAttribute(n, new InterleavedBufferAttribute(this.buf as any, 4, i * 4)));
    g.instanceCount = 0;
    this.geo = g;
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    if (ghost) {
      const x = (this.ghost = new Mesh(g, ghost));
      x.frustumCulled = false;
      x.visible = false;
      x.renderOrder = 1;
      x.layers.set(GHOST_LAYER);
      this.mesh.renderOrder = 2;
    }
  }
  add(m: Matrix4, a: ArrayLike<number>, b: ArrayLike<number>) {
    if (this.n >= this.cap) return;
    const d = this.d,
      e = m.elements,
      o = this.n++ * STRIDE;
    d[o] = e[0];
    d[o + 1] = e[4];
    d[o + 2] = e[8];
    d[o + 3] = e[12];
    d[o + 4] = e[1];
    d[o + 5] = e[5];
    d[o + 6] = e[9];
    d[o + 7] = e[13];
    d[o + 8] = e[2];
    d[o + 9] = e[6];
    d[o + 10] = e[10];
    d[o + 11] = e[14];
    d[o + 12] = a[0];
    d[o + 13] = a[1];
    d[o + 14] = a[2];
    d[o + 15] = a[3];
    d[o + 16] = b[0];
    d[o + 17] = b[1];
    d[o + 18] = b[2];
    d[o + 19] = b[3];
  }
  /** Uploads everything added since the last flush. With `keep` the instances stay for the following frames. */
  flush(keep = false) {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.ghost) this.ghost.visible = this.n > 0;
    if (this.n) {
      this.buf.clearUpdateRanges();
      this.buf.addUpdateRange(0, this.n * STRIDE);
      this.buf.needsUpdate = true;
    }
    if (!keep) this.n = 0;
  }
}

/** positionNode for materials used with PartBatch. `local` lets a material deform the model first. */
export const instancePosition = (local: N = positionGeometry, nrm: N = normalGeometry): N =>
  Fn(() => {
    const r0: N = attribute('iM0', 'vec4'),
      r1: N = attribute('iM1', 'vec4'),
      r2: N = attribute('iM2', 'vec4'),
      p: N = vec4(local, 1),
      n: N = nrm;
    (normalLocal as N).assign(normalize(vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n))));
    return vec3(dot(r0, p), dot(r1, p), dot(r2, p));
  })();
