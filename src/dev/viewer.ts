/** Dev-only turntable for checking models: /viewer.html?set=infantry|vehicles|buildings|common */
import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardNodeMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector4,
  WebGPURenderer,
  type BufferGeometry,
} from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { BuildingKind, UnitId } from '../data/units';
import { buildBuildings, props } from '../render/buildings';
import { DESERT, makeDetailTexture, makeEnvironment, mechMaterial } from '../render/materials';
import { buildCommon, buildRigs, type Rig } from '../render/models';

const q = new URLSearchParams(location.search),
  set = q.get('set') ?? 'infantry';
const r = new WebGPURenderer({ antialias: true });
await r.init();
document.body.append(r.domElement);
r.setSize(innerWidth, innerHeight);
r.setPixelRatio(devicePixelRatio);
r.toneMapping = ACESFilmicToneMapping;
r.shadowMap.enabled = true;
r.shadowMap.type = PCFSoftShadowMap;
const scene = new Scene();
scene.background = new Color(0x6b4f3a);
scene.environment = makeEnvironment(r, DESERT);
scene.environmentIntensity = DESERT.envIntensity;
const cam = new PerspectiveCamera(28, innerWidth / innerHeight, 0.1, 200);
const sun = new DirectionalLight(DESERT.sun, DESERT.sunIntensity);
sun.position.set(8, 14, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, far: 60 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(sun);
const g = new Mesh(new PlaneGeometry(200, 200), new MeshStandardNodeMaterial({ color: 0x9a6c48, roughness: 1 }));
g.rotation.x = -Math.PI / 2;
g.receiveShadow = true;
scene.add(g);
const detail = makeDetailTexture();
const mat = (team: number, dmg = 0) =>
  mechMaterial(detail, DESERT, false, { a: uniform(new Vector4(team, dmg, 0, 1)) as any, b: uniform(new Vector4(1, 0, 0, 0)) as any });
const mats = [mat(0), mat(1), mat(-1), mat(0, 0.85)];
const add = (p: Object3D, geo: BufferGeometry, m: any, x = 0, y = 0, z = 0) => {
  const o = new Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  p.add(o);
  return o;
};
function assemble(rig: Rig, m: any): Object3D {
  const o = new Object3D();
  if (rig.kind === 'biped') {
    add(o, rig.parts.pelvis, m, 0, rig.hip, 0);
    for (const s of [1, -1]) {
      const t = add(o, rig.parts.thigh, m, 0, rig.hip, s * rig.hipW);
      t.rotation.z = s * 0.35;
      add(t, rig.parts.shin, m, 0, -rig.thigh, 0).rotation.z = -0.35 + (s < 0 ? -0.2 : 0);
    }
    const t = add(o, rig.parts.torso, m, 0, rig.hip + 0.06, 0);
    add(t, rig.parts.head, m, ...rig.head);
    const a = add(t, rig.parts.arm, m, ...rig.arm);
    if (rig.parts.spin) add(a, rig.parts.spin, m, ...rig.spin!);
  } else {
    add(o, rig.parts.hull, m);
    const t = add(o, rig.parts.turret, m, ...rig.turret);
    t.rotation.y = -0.4;
    const gu = add(t, rig.parts.gun, m, ...rig.gun);
    if (rig.elevate) gu.rotation.z = rig.elevate;
    if (rig.parts.spin) add(gu, rig.parts.spin, m, ...rig.spin!);
    if (rig.wheels) for (const w of rig.wheels.at) add(o, rig.parts.wheel!, m, ...w);
  }
  return o;
}
const rigs = buildRigs();
const place = (o: Object3D, x: number, z: number, ry: number) => {
  o.position.set(x, 0, z);
  o.rotation.y = ry;
  scene.add(o);
};
if (set === 'infantry') {
  (['flea', 'bolt', 'sledge', 'needle', 'fuse', 'scorch', 'spanner'] as UnitId[]).forEach((id, i) => {
    place(assemble(rigs[id], mats[i % 2]), (i - 3) * 2.1, 0, -0.9);
  });
  cam.position.set(0, 5.4, 15);
  cam.lookAt(0, 1.1, 0);
} else if (set === 'vehicles') {
  (['hopper', 'bruiser', 'anvil', 'thumper', 'stinger', 'howler'] as UnitId[]).forEach((id, i) => {
    place(assemble(rigs[id], mats[[0, 1, 0, 3, 1, 2][i]]), ((i % 3) - 1) * 6.4, i < 3 ? -2.5 : 3.5, -0.75);
  });
  cam.position.set(0, 12, 21);
  cam.lookAt(0, 0.8, 0.4);
} else if (set === 'buildings') {
  const b = buildBuildings();
  (Object.keys(b) as BuildingKind[]).forEach((id, i) => {
    const o = new Object3D();
    add(o, b[id].body, mats[i % 2]);
    for (const mv of b[id].movers) {
      const e = add(o, mv.geo, mats[i % 2], ...mv.at);
      if (mv.kind === 'gear') e.rotation.z = -Math.PI / 2;
    }
    place(o, [0, -11, 11, -9, 9][i], [-6, -5, -5, 7, 7][i], -Math.PI / 2 + 0.5);
  });
  cam.position.set(0, 26, 40);
  cam.lookAt(0, 1.5, 0);
} else {
  props().forEach((p, i) => {
    const o = new Object3D();
    add(o, p, mats[2]);
    place(o, (i - 3) * 3.6, 0, 0.5);
  });
  Object.values(buildCommon()).forEach((p, i) => {
    const o = new Object3D();
    add(o, p, mats[0]);
    place(o, (i - 7) * 1.9, 5, 0.5);
  });
  cam.position.set(0, 10, 24);
  cam.lookAt(0, 0.8, 1);
}
let n = 0;
r.setAnimationLoop(() => {
  r.render(scene, cam);
  if (++n === 12) (window as any).__ready = true;
});
