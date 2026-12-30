/** Renders small portraits of every unit once at start-up and hands them to the UI as image URLs. */
import {
  DataUtils,
  DirectionalLight,
  HalfFloatType,
  Mesh,
  Object3D,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Vector4,
  Box3,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import { uniform } from 'three/tsl';
import { UNIT_IDS, type UnitId } from '../data/units';
import { mechMaterial, type Biome } from './materials';
import type { Rig } from './models';

/** Static scene-graph version of a rig, for thumbnails and the model viewer. */
export function assemble(rig: Rig, m: Material): Object3D {
  const o = new Object3D(),
    add = (p: Object3D, g: BufferGeometry, x = 0, y = 0, z = 0) => {
      const q = new Mesh(g, m);
      q.position.set(x, y, z);
      q.castShadow = q.receiveShadow = true;
      p.add(q);
      return q;
    };
  if (rig.kind === 'biped') {
    add(o, rig.parts.pelvis, 0, rig.hip);
    for (const s of [1, -1]) {
      const t = add(o, rig.parts.thigh, 0, rig.hip, s * rig.hipW);
      t.rotation.z = s * 0.35;
      add(t, rig.parts.shin, 0, -rig.thigh).rotation.z = -0.35 + (s < 0 ? -0.2 : 0);
    }
    const t = add(o, rig.parts.torso, 0, rig.hip + 0.06);
    add(t, rig.parts.head, ...rig.head);
    const a = add(t, rig.parts.arm, ...rig.arm);
    if (rig.parts.spin) add(a, rig.parts.spin, ...rig.spin!);
  } else {
    add(o, rig.parts.hull);
    const t = add(o, rig.parts.turret, ...rig.turret);
    t.rotation.y = -0.3;
    const g = add(t, rig.parts.gun, ...rig.gun);
    if (rig.elevate) g.rotation.z = rig.elevate;
    if (rig.parts.spin) add(g, rig.parts.spin, ...rig.spin!);
    if (rig.wheels) for (const w of rig.wheels.at) add(o, rig.parts.wheel!, ...w);
  }
  return o;
}
const aces = (x: number) => {
    x *= 0.75;
    return Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
  },
  srgb = (x: number) => (x < 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

export async function renderThumbs(
  r: WebGPURenderer,
  rigs: Record<UnitId, Rig>,
  detail: Texture,
  env: Texture,
  biome: Biome,
  team: number,
): Promise<Record<UnitId, string>> {
  const S = 160,
    rt = new RenderTarget(S, S, { type: HalfFloatType, samples: 4 }),
    s = new Scene(),
    cam = new PerspectiveCamera(20, 1, 0.1, 60),
    mat = mechMaterial(detail, biome, false, {
      a: uniform(new Vector4(team, 0, 0, 1)) as any,
      b: uniform(new Vector4(0.2, 0, 0, 0)) as any,
    }),
    out = {} as Record<UnitId, string>,
    gl = !(r.backend as any).isWebGPUBackend;
  s.environment = env;
  s.environmentIntensity = 0.7;
  const k = new DirectionalLight(0xffe8c8, 4.5);
  k.position.set(3, 5, 4);
  const b = new DirectionalLight(0x7ab4ff, 2.4);
  b.position.set(-4, 2, -3);
  s.add(k, b);
  const old = r.getRenderTarget(),
    ca = r.getClearAlpha();
  r.setClearAlpha(0);
  for (const id of UNIT_IDS) {
    const o = assemble(rigs[id], mat),
      biped = rigs[id].kind === 'biped';
    o.rotation.y = biped ? -0.75 : -0.7;
    s.add(o);
    o.updateMatrixWorld(true);
    const box = new Box3().setFromObject(o),
      c = box.getCenter(new Vector3()),
      size = box.getSize(new Vector3()).length();
    if (biped) c.y += size * 0.13;
    const d = size * (biped ? 1.75 : 2.45);
    cam.position.set(c.x + 0.05 * d, c.y + (biped ? 0.22 : 0.42) * d, c.z + d);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    r.setRenderTarget(rt);
    r.clear();
    r.render(s, cam);
    s.remove(o);
    const px = (await r.readRenderTargetPixelsAsync(rt, 0, 0, S, S)) as Uint16Array,
      im = new ImageData(S, S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = ((gl ? S - 1 - y : y) * S + x) * 4,
          q = (y * S + x) * 4,
          a = Math.min(1, DataUtils.fromHalfFloat(px[i + 3]));
        for (let j = 0; j < 3; j++) im.data[q + j] = srgb(aces(DataUtils.fromHalfFloat(px[i + j]) / Math.max(a, 0.05))) * 255;
        im.data[q + 3] = a * 255;
      }
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    cv.getContext('2d')!.putImageData(im, 0, 0);
    out[id] = cv.toDataURL();
  }
  r.setRenderTarget(old);
  r.setClearAlpha(ca);
  rt.dispose();
  return out;
}
