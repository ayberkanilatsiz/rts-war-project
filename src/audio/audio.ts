import lines from '../data/voice-lines.json';
import { SOUNDS, SR } from './synth';
import { Music } from './music';

type Mix = { master: number; music: number; sfx: number; voice: number };
/** Web Audio front end: spatial effects, speech with loudness tracking, music. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private bus!: Record<'music' | 'sfx' | 'voice', GainNode>;
  private master!: GainNode;
  private duck!: GainNode;
  private buf = new Map<string, AudioBuffer>();
  private last = new Map<string, number>();
  private live = 0;
  private voiceBuf = new Map<string, Promise<AudioBuffer | null>>();
  private cmd: AudioBufferSourceNode | null = null;
  private ana!: AnalyserNode;
  private anaData = new Float32Array(1024);
  private unitV: AudioBufferSourceNode | null = null;
  private unitT = 0;
  music: Music | null = null;
  mix: Mix = { master: 0.9, music: 0.55, sfx: 0.8, voice: 1 };
  private bakeP: Promise<void> | null = null;
  private pcm = new Map<string, Float32Array>();
  /** Listener: screen projection callback returning [pan -1..1, gain 0..1]. */
  locate: (x: number, z: number) => [number, number] = () => [0, 1];

  /** CPU-side synthesis, spread over several tasks. Safe before any user gesture. */
  bake(): Promise<void> {
    return (this.bakeP ??= (async () => {
      let t = performance.now();
      for (const k in SOUNDS) {
        this.pcm.set(k, SOUNDS[k]());
        if (performance.now() - t > 24) {
          await new Promise((r) => setTimeout(r));
          t = performance.now();
        }
      }
    })());
  }

  /** Must run inside a user gesture. */
  async start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' })),
      cp = c.createDynamicsCompressor();
    cp.threshold.value = -15;
    cp.ratio.value = 5;
    cp.attack.value = 0.004;
    cp.release.value = 0.18;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -2;
    lim.ratio.value = 20;
    lim.attack.value = 0.001;
    lim.release.value = 0.06;
    this.master = c.createGain();
    cp.connect(this.master).connect(lim).connect(c.destination);
    const g = () => c.createGain();
    this.bus = { music: g(), sfx: g(), voice: g() };
    this.duck = g();
    this.bus.music.connect(this.duck).connect(cp);
    this.bus.sfx.connect(cp);
    this.bus.voice.connect(cp);
    this.ana = c.createAnalyser();
    this.ana.fftSize = 1024;
    this.applyMix();
    void c.resume();
    await this.bake();
    for (const [k, d] of this.pcm) {
      const b = c.createBuffer(1, d.length, SR);
      b.copyToChannel(d as any, 0);
      this.buf.set(k, b);
    }
    this.pcm.clear();
    this.music = new Music(c, this.bus.music, this.buf);
  }
  applyMix() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.mix.master, t, 0.05);
    for (const k of ['music', 'sfx', 'voice'] as const) this.bus[k].gain.setTargetAtTime(this.mix[k] * (k === 'music' ? 0.6 : 1), t, 0.05);
  }
  suspend(on: boolean) {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }

  /** `every`: minimum seconds between two of the same sound. */
  play(name: string, gain = 1, o: { x?: number; z?: number; rate?: number; every?: number; pan?: number } = {}) {
    const c = this.ctx,
      b = this.buf.get(name);
    if (!c || !b || c.state !== 'running') return;
    const now = c.currentTime;
    if (now - (this.last.get(name) ?? -9) < (o.every ?? 0.03)) return;
    let pan = o.pan ?? 0;
    if (o.x !== undefined) {
      const [p, g] = this.locate(o.x, o.z!);
      pan = p;
      gain *= g;
    }
    if (gain < 0.015 || (this.live > 34 && gain < 0.5) || this.live > 48) return;
    this.last.set(name, now);
    const s = c.createBufferSource(),
      g = c.createGain(),
      p = c.createStereoPanner();
    s.buffer = b;
    s.playbackRate.value = (o.rate ?? 1) * (o.x !== undefined ? 0.93 + Math.random() * 0.14 : 1);
    g.gain.value = gain;
    p.pan.value = pan * 0.75;
    s.connect(g).connect(p).connect(this.bus.sfx);
    this.live++;
    s.onended = () => {
      this.live--;
      p.disconnect();
    };
    s.start();
  }

  // --------------------------------------------------------------------------------- speech
  private load(path: string): Promise<AudioBuffer | null> {
    let p = this.voiceBuf.get(path);
    if (!p) {
      p = fetch(`${import.meta.env.BASE_URL}voice/${path}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((a) => this.ctx!.decodeAudioData(a))
        .catch(() => null);
      this.voiceBuf.set(path, p);
      if (this.voiceBuf.size > 70) this.voiceBuf.delete(this.voiceBuf.keys().next().value!);
    }
    return p;
  }
  preload(paths: string[]) {
    if (this.ctx) for (const p of paths) void this.load(p);
  }
  /** Plays a commander line and resolves with its duration once it starts (null if unavailable). */
  async say(path: string): Promise<number | null> {
    const c = this.ctx;
    if (!c || c.state !== 'running') return null;
    const b = await this.load(path);
    if (!b) return null;
    this.hush();
    const s = c.createBufferSource(),
      hp = c.createBiquadFilter();
    s.buffer = b;
    hp.type = 'highshelf';
    hp.frequency.value = 3200;
    hp.gain.value = 2.5;
    s.connect(hp).connect(this.bus.voice);
    hp.connect(this.ana);
    this.play('radioIn', 0.5);
    s.start(c.currentTime + 0.12);
    this.cmd = s;
    this.duck.gain.setTargetAtTime(0.42, c.currentTime, 0.08);
    s.onended = () => {
      if (this.cmd === s) {
        this.cmd = null;
        this.duck.gain.setTargetAtTime(1, c.currentTime, 0.35);
        this.play('radioOut', 0.4);
      }
    };
    return b.duration + 0.12;
  }
  /** Factory-floor announcer: no portrait, no lip sync, never talks over the commander. */
  async announce(name: string) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const b = await this.load(`announcer/${name}-0`);
    if (!b || this.cmd) return;
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = b;
    g.gain.value = 0.7;
    s.connect(g).connect(this.bus.voice);
    s.start();
  }
  hush() {
    if (this.cmd) {
      const s = this.cmd;
      this.cmd = null;
      try {
        s.stop();
      } catch {
        /* already ended */
      }
    }
  }
  get talking() {
    return this.cmd !== null;
  }
  /** Current loudness of the commander, 0..1. */
  level(): number {
    if (!this.cmd) return 0;
    this.ana.getFloatTimeDomainData(this.anaData);
    let s = 0;
    for (const v of this.anaData) s += v * v;
    return Math.min(1, Math.sqrt(s / this.anaData.length) * 3.6);
  }
  /** Short unit acknowledgement; skipped while another unit is speaking. */
  async unitSay(who: string, cat: string) {
    const c = this.ctx,
      u = (lines.units as Record<string, Record<string, string[][]>>)[who]?.[cat];
    if (!c || !u || c.state !== 'running' || c.currentTime < this.unitT) return;
    this.unitT = c.currentTime + 0.5;
    const b = await this.load(`${who}/${cat}-${(Math.random() * u.length) | 0}`);
    if (!b || this.unitV) return;
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = b;
    s.playbackRate.value = 0.97 + Math.random() * 0.06;
    g.gain.value = this.cmd ? 0.35 : 0.72;
    s.connect(g).connect(this.bus.voice);
    this.unitV = s;
    this.unitT = c.currentTime + b.duration + 0.35;
    s.onended = () => {
      this.unitV = null;
    };
    s.start();
  }
}
