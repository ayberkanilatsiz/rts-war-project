import {
  ACESFilmicToneMapping,
  HalfFloatType,
  Layers,
  RenderPipeline,
  SRGBColorSpace,
  type Camera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  builtinAOContext,
  float,
  fract,
  mix,
  mrt,
  normalView,
  pass,
  renderOutput,
  screenUV,
  sin,
  smoothstep,
  time,
  uniform,
  vec3,
  vec4,
  dot,
  length,
  clamp,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { N } from './materials';

export type Tier = 'ultra' | 'high' | 'medium' | 'low';
export interface Quality {
  tier: Tier;
  dpr: number;
  shadow: number;
  ao: number;
  msaa: number;
  bloom: boolean;
  particles: number;
  density: number;
  lights: number;
  marks: number;
  grass: number;
}
export const QUALITY: Record<Tier, Quality> = {
  ultra: {
    tier: 'ultra',
    dpr: 2,
    shadow: 4096,
    ao: 0.5,
    msaa: 4,
    bloom: true,
    particles: 3600,
    density: 1,
    lights: 8,
    marks: 4096,
    grass: 1,
  },
  high: {
    tier: 'high',
    dpr: 1.5,
    shadow: 3072,
    ao: 0.5,
    msaa: 4,
    bloom: true,
    particles: 2600,
    density: 0.85,
    lights: 6,
    marks: 2048,
    grass: 0.7,
  },
  medium: {
    tier: 'medium',
    dpr: 1.35,
    shadow: 2048,
    ao: 0,
    msaa: 4,
    bloom: true,
    particles: 1500,
    density: 0.6,
    lights: 3,
    marks: 2048,
    grass: 0.4,
  },
  low: { tier: 'low', dpr: 1, shadow: 1024, ao: 0, msaa: 0, bloom: false, particles: 800, density: 0.4, lights: 0, marks: 1024, grass: 0 },
};

/** Scene -> ambient occlusion -> MSAA colour -> bloom -> filmic grade. */
export class Post {
  private pipe: RenderPipeline;
  readonly danger = uniform(0);
  readonly fade = uniform(1);
  readonly gray = uniform(0);
  constructor(renderer: WebGPURenderer, scene: Scene, camera: Camera, q: Quality) {
    this.pipe = new RenderPipeline(renderer);
    const sp: N = pass(scene, camera, { samples: q.msaa, type: HalfFloatType });
    if (q.ao) {
      const pre: N = pass(scene, camera, { samples: 0, type: HalfFloatType });
      pre.transparent = false;
      pre.setLayers(new Layers());
      pre.setMRT(mrt({ output: vec4(normalView, 1) }));
      const g: N = ao(pre.getTextureNode('depth'), pre.getTextureNode(), camera);
      g.resolutionScale = q.ao;
      g.radius.value = 1.1;
      g.thickness.value = 1;
      g.scale.value = 1.25;
      g.samples.value = 12;
      sp.contextNode = builtinAOContext(g.getTextureNode().sample(screenUV).r);
    }
    let c: N = sp.getTextureNode();
    if (q.bloom) c = c.add(bloom(c, 0.42, 0.62, 1.05));
    const o: N = renderOutput(vec4(c.rgb.mul(1.02), 1), ACESFilmicToneMapping, SRGBColorSpace);
    let g: N = o.rgb;
    const l: N = dot(g, vec3(0.299, 0.587, 0.114));
    g = mix(g, g.mul(vec3(0.95, 1.0, 1.08)), smoothstep(0.45, 0, l).mul(0.7));
    g = mix(vec3(l), g, float(1.12).sub(this.gray.mul(1.0)));
    g = g.sub(0.5).mul(1.05).add(0.5);
    const d: N = length(screenUV.sub(0.5).mul(vec3(1.05, 1.15, 0).xy));
    g = g.mul(mix(float(1), float(0.62), smoothstep(0.42, 0.86, d)));
    g = mix(
      g,
      vec3(0.75, 0.06, 0.02),
      smoothstep(0.38, 0.85, d)
        .mul(this.danger as N)
        .mul(sin(time.mul(5)).mul(0.25).add(0.75))
        .mul(0.55),
    );
    const n: N = fract(sin(dot(screenUV.mul(vec3(1.0, 1.0, 0).xy).add(fract(time)), vec3(12.9898, 78.233, 0).xy)).mul(43758.5453));
    g = g.add(n.sub(0.5).mul(0.022));
    this.pipe.outputColorTransform = false;
    this.pipe.outputNode = vec4(clamp(g, 0, 1).mul(this.fade as N), 1);
  }
  render() {
    this.pipe.render();
  }
  dispose() {
    this.pipe.dispose();
  }
}
