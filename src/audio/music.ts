/** Generative industrial march. Layers fade in with battle intensity; harmony follows an eight bar loop in D minor. */
const CH = [
    [0, 3, 7],
    [0, 3, 7],
    [-4, 0, 3],
    [-2, 2, 5],
    [0, 3, 7],
    [3, 7, 10],
    [5, 8, 12],
    [7, 11, 14],
  ],
  ROOT = [0, 0, -4, -2, 0, 3, 5, 7];
const TUNE: ([number, number] | null)[][] = [
  [[0, 3], null, null, [0, 1], [7, 4], null, null, null, [5, 2], null, [3, 2], null, [2, 2], null, [3, 2], null],
  [[0, 6], null, null, null, null, null, null, null, [-5, 2], null, [-2, 2], null, [0, 3], null, null, null],
  [[3, 3], null, null, [3, 1], [8, 4], null, null, null, [7, 2], null, [5, 2], null, [3, 2], null, [5, 2], null],
  [[2, 6], null, null, null, null, null, null, null, [5, 2], null, [2, 2], null, [-2, 3], null, null, null],
  [[7, 3], null, null, [7, 1], [12, 4], null, null, null, [10, 2], null, [8, 2], null, [7, 2], null, [5, 2], null],
  [[10, 6], null, null, null, null, null, null, null, [7, 2], null, [3, 2], null, [7, 3], null, null, null],
  [[8, 3], null, null, [7, 1], [5, 4], null, null, null, [8, 2], null, [12, 2], null, [8, 2], null, [5, 2], null],
  [[7, 4], null, null, null, [11, 4], null, null, null, [7, 4], null, null, null, [14, 3], null, null, null],
];
export class Music {
  intensity = 0;
  private lvl = 0;
  private step = 0;
  private next = 0;
  private timer = 0;
  private out: GainNode;
  private echo: DelayNode;
  mode: 'menu' | 'battle' | 'off' = 'off';
  private bpm = 104;
  constructor(
    private c: AudioContext,
    bus: GainNode,
    private b: Map<string, AudioBuffer>,
  ) {
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(bus);
    this.echo = c.createDelay(1);
    this.echo.delayTime.value = (60 / this.bpm) * 0.75;
    const fb = c.createGain(),
      lp = c.createBiquadFilter();
    fb.gain.value = 0.34;
    lp.frequency.value = 1900;
    this.echo.connect(lp).connect(fb).connect(this.echo);
    lp.connect(this.out);
    this.timer = window.setInterval(() => this.pump(), 40);
  }
  set(mode: 'menu' | 'battle' | 'off') {
    if (mode === this.mode) return;
    if (this.mode === 'off') {
      this.step = 0;
      this.next = this.c.currentTime + 0.1;
    }
    this.mode = mode;
    this.out.gain.setTargetAtTime(mode === 'off' ? 0 : 1, this.c.currentTime, mode === 'off' ? 0.6 : 0.25);
  }
  dispose() {
    clearInterval(this.timer);
  }
  private n(name: string, t: number, g: number, semi = 0, pan = 0, send = 0) {
    const s = this.c.createBufferSource(),
      v = this.c.createGain(),
      p = this.c.createStereoPanner();
    s.buffer = this.b.get(name)!;
    s.playbackRate.value = Math.pow(2, semi / 12);
    v.gain.value = g;
    p.pan.value = pan;
    s.connect(v).connect(p).connect(this.out);
    if (send) {
      const e = this.c.createGain();
      e.gain.value = send;
      v.connect(e).connect(this.echo);
    }
    s.start(t);
    s.onended = () => p.disconnect();
  }
  private pump() {
    if (this.mode === 'off' || this.c.state !== 'running') return;
    const now = this.c.currentTime;
    if (this.next < now - 0.3) this.next = now + 0.05;
    while (this.next < now + 0.18) {
      this.lvl += ((this.mode === 'menu' ? 0.42 : this.intensity) - this.lvl) * 0.045;
      this.tick(this.step, this.next, this.lvl);
      this.next += (60 / this.bpm / 4) * (this.step % 2 ? 0.94 : 1.06);
      this.step++;
    }
  }
  private tick(s: number, t: number, L: number) {
    const i = s % 16,
      bar = (s >> 4) % 8,
      sec = (s >> 7) % 4,
      r = ROOT[bar],
      ch = CH[bar],
      menu = this.mode === 'menu',
      hum = () => 0.88 + Math.random() * 0.2;
    if (i === 0 && bar % 2 === 0) this.n('pad', t, 0.2 + 0.06 * (1 - L), r, 0);
    if (i % 8 === 0) this.n('tuba', t, 0.5 * hum(), r);
    else if (i % 8 === 4) this.n('tuba', t, 0.42 * hum(), r - 5 + (ch[1] - ch[0] === 4 ? 0 : 0));
    else if (i === 14 && bar % 2) this.n('tuba', t, 0.36, r + 2);
    if (i % 4 === 0) this.n('kick', t, (0.34 + L * 0.42) * (i === 0 ? 1.1 : 0.9));
    if (i === 4 || i === 12) this.n(L > 0.3 ? 'snare' : 'hat', t, 0.2 + L * 0.3);
    if (L > 0.22 && i % 2 === 0) this.n('hat', t, (0.1 + L * 0.12) * hum(), 0, i % 4 ? 0.3 : -0.3);
    if ((i === 6 || i === 14) && (bar % 2 || L > 0.5)) this.n('anvil', t, 0.12 + L * 0.13, i === 6 ? 0 : -5, i === 6 ? -0.5 : 0.5, 0.25);
    if (L > 0.4) {
      if ([0, 3, 6, 8, 10, 11, 14].includes(i))
        this.n('bass', t, 0.34 * Math.min(1, (L - 0.3) * 2.2), r + (i === 10 ? 12 : i === 11 ? 7 : 0));
      if (i % 16 === 15 || (bar === 7 && i > 9)) this.n('snare', t, 0.14 + L * 0.16);
    }
    if (L > 0.66) {
      if (i % 4 === 2) this.n('tom', t, 0.36 * L, i === 10 ? 5 : 0, i === 10 ? 0.4 : -0.4);
      if (i % 8 === 0) for (const k of ch) this.n('brass', t, 0.1 * L, k, (k - 4) * 0.05);
    }
    if (menu || (L > 0.18 && sec % 2 === 1) || L > 0.75) {
      const e = TUNE[bar][i];
      if (e) this.n('brass', t, 0.24 * hum(), e[0], 0.12, 0.3);
    }
    if ((sec === 2 || menu) && L < 0.7)
      this.n('pluck', t, 0.07 * hum(), ch[(s * 5) % 3] + ((s >> 1) % 2 ? 0 : -12), Math.sin(s * 0.8) * 0.6, 0.35);
  }
}
