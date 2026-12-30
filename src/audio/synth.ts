/** All sound effects and instruments are synthesised at start-up, so the game ships no sample libraries. */
export const SR = 32000;
const TAU = Math.PI * 2;
/** State-variable filter. */
class Svf {
  l = 0;
  b = 0;
  constructor(public q = 0.7) {}
  run(x: number, f: number, m: 'l' | 'b' | 'h') {
    const g = 2 * Math.sin(Math.PI * Math.min(0.16, f / SR));
    this.l += g * this.b;
    const h = x - this.l - this.b / this.q;
    this.b += g * h;
    return m === 'l' ? this.l : m === 'b' ? this.b : h;
  }
}
const nz = () => Math.random() * 2 - 1,
  ex = (t: number, d: number) => Math.exp(-t / d),
  sat = (x: number, k = 1) => Math.tanh(x * k);
type Gen = (t: number, i: number) => number;
const render = (dur: number, mk: () => Gen, peak = 0.9): Float32Array => {
  const n = Math.floor(dur * SR),
    o = new Float32Array(n),
    g = mk();
  let m = 1e-6;
  for (let i = 0; i < n; i++) {
    o[i] = g(i / SR, i);
    m = Math.max(m, Math.abs(o[i]));
  }
  const f = Math.min(400, n >> 2);
  for (let i = 0; i < n; i++) o[i] *= (peak / m) * (i > n - f ? (n - i) / f : 1);
  return o;
};
const shot = (crack: number, body: number, len: number, low: number) => () => {
  const a = new Svf(0.8),
    b = new Svf(1.2);
  let p = 0;
  return (t: number) => {
    p += (low * (1 + 3 * ex(t, 0.012))) / SR;
    return sat(
      a.run(nz(), crack * (0.25 + ex(t, len * 0.35)), 'l') * ex(t, len) * 1.6 +
        b.run(nz(), 900, 'b') * ex(t, len * 1.8) * 0.4 +
        Math.sin(p * TAU) * ex(t, len * 1.5) * body +
        nz() * ex(t, 0.0025),
      1.7,
    );
  };
};
const boom = (len: number, low: number, bright: number) => () => {
  const a = new Svf(0.6),
    c = new Svf(0.7),
    r = new Svf(1.5);
  let p = 0,
    cr = 0;
  return (t: number) => {
    p += (low * (0.7 + 2.6 * ex(t, 0.05))) / SR;
    if (Math.random() < 0.0011 * ex(t, len)) cr = nz() * 1.4;
    cr *= 0.985;
    return sat(
      a.run(nz(), bright * (0.06 + ex(t, len * 0.22)), 'l') * ex(t, len * 0.75) * 2.2 +
        Math.sin(p * TAU) * ex(t, len * 0.6) * 1.5 +
        c.run(cr, 1800, 'l') * 0.5 +
        r.run(nz(), 160, 'b') * ex(t, len) * 0.9 +
        nz() * ex(t, 0.004),
      1.5,
    );
  };
};
const metal =
  (fs: number[], d: number, hit = 0.4) =>
  (): Gen => {
    const ph = fs.map(() => Math.random() * 6);
    return (t: number) => {
      let s = nz() * ex(t, 0.003) * hit;
      fs.forEach((f, i) => {
        s += (Math.sin(t * f * TAU + ph[i]) * ex(t, d / (1 + i * 0.5))) / (i + 1.4);
      });
      return s;
    };
  };
const saw = (p: number) => (p % 1) * 2 - 1,
  sq = (p: number, w = 0.5) => (p % 1 < w ? 1 : -1);

export const SOUNDS: Record<string, () => Float32Array> = {
  rifle: () => render(0.28, shot(5200, 0.8, 0.045, 130)),
  rifle2: () => render(0.28, shot(6400, 0.6, 0.04, 155)),
  gatling: () => render(0.22, shot(4200, 1.0, 0.035, 105)),
  sniper: () => render(1.0, shot(7600, 1.1, 0.12, 95)),
  cannon: () => render(1.2, boom(0.4, 62, 5200)),
  howitzer: () => render(1.9, boom(0.75, 42, 3600)),
  rocket: () =>
    render(0.95, () => {
      const a = new Svf(1.1),
        b = new Svf(0.7);
      return (t) =>
        a.run(nz(), 500 + 2600 * ex(t, 0.3), 'b') * Math.min(1, t * 30) * ex(t, 0.36) * 1.4 + b.run(nz(), 5000, 'h') * ex(t, 0.05) * 0.6;
    }),
  boomS: () => render(0.9, boom(0.28, 78, 5200)),
  boomM: () => render(1.6, boom(0.55, 55, 4400)),
  boomL: () => render(3.0, boom(1.15, 36, 3600)),
  hit: () => render(0.22, metal([1720, 2890, 4210], 0.05, 0.8), 0.7),
  ric: () =>
    render(
      0.4,
      () => {
        let p = 0;
        return (t) => {
          p += (3400 * (1 - t * 1.3) + 240 * Math.sin(t * 150)) / SR;
          return Math.sin(p * TAU) * ex(t, 0.09) + nz() * ex(t, 0.004);
        };
      },
      0.5,
    ),
  splash: () =>
    render(
      0.9,
      () => {
        const a = new Svf(0.9);
        return (t) => a.run(nz(), 900 + 2600 * ex(t, 0.12), 'b') * Math.min(1, t * 60) * ex(t, 0.22);
      },
      0.8,
    ),
  flame: () =>
    render(
      0.5,
      () => {
        const a = new Svf(0.6),
          b = new Svf(0.8);
        return (t) =>
          (a.run(nz(), 700, 'l') * 1.2 + b.run(nz(), 2400, 'b') * 0.35) *
          Math.sin(Math.min(1, t / 0.5) * Math.PI) *
          (0.8 + 0.2 * Math.sin(t * 90));
      },
      0.7,
    ),
  weld: () =>
    render(
      0.4,
      () => {
        const a = new Svf(2);
        return (t) => a.run(nz() * (Math.sin(t * 377) > 0.2 ? 1 : 0.1), 5200, 'b') * ex(t, 0.2);
      },
      0.45,
    ),
  clank: () => render(0.5, metal([420, 690, 1130, 1870], 0.14, 1), 0.7),
  scrap: () =>
    render(
      0.8,
      () => {
        const a = metal([310, 540, 980, 2210], 0.09, 1)(),
          b = metal([390, 820, 1500], 0.1, 1)(),
          c = metal([260, 700, 1900], 0.12, 1)();
        return (t, i) => a(t, i) + (t > 0.09 ? b(t - 0.09, i) : 0) + (t > 0.2 ? c(t - 0.2, i) * 0.8 : 0);
      },
      0.8,
    ),
  hiss: () =>
    render(
      1.2,
      () => {
        const a = new Svf(0.7);
        return (t) => a.run(nz(), 4200, 'h') * Math.min(1, t * 20) * ex(t, 0.35);
      },
      0.5,
    ),
  door: () =>
    render(
      1.1,
      () => {
        const a = new Svf(0.9),
          m = metal([110, 190, 330], 0.3, 1)();
        return (t, i) =>
          a.run(nz() * (0.5 + 0.5 * sq(t * 22)), 700, 'b') * Math.min(1, t * 9) * (t < 0.7 ? 1 : ex(t - 0.7, 0.03)) +
          (t > 0.72 ? m(t - 0.72, i) * 1.6 : 0);
      },
      0.7,
    ),
  engine: () =>
    render(
      1.1,
      () => {
        let p = 0;
        const a = new Svf(1.4);
        return (t) => {
          p += (46 + 40 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.9)) / SR;
          return a.run(saw(p) + 0.5 * sq(p * 2.02, 0.3) + nz() * 0.25, 620, 'l') * Math.min(1, t * 12) * ex(Math.max(0, t - 0.5), 0.22);
        };
      },
      0.75,
    ),
  capture: () =>
    render(
      1.5,
      () => {
        const a = new Svf(0.8);
        return (t) => {
          let s = 0;
          [
            [0, 293.7],
            [0.12, 440],
            [0.24, 587.3],
          ].forEach(([o, f]) => {
            if (t > o) {
              const q = t - o;
              s += (saw(q * f) + saw(q * f * 1.006) + sq(q * f * 0.5) * 0.5) * Math.min(1, q * 60) * ex(q, 0.42);
            }
          });
          return a.run(s, 1500 + 2200 * ex(t, 0.3), 'l');
        };
      },
      0.7,
    ),
  lost: () =>
    render(
      1.4,
      () => {
        const a = new Svf(0.8);
        return (t) => {
          let s = 0;
          [
            [0, 311.1],
            [0.17, 233.1],
            [0.36, 155.6],
          ].forEach(([o, f]) => {
            if (t > o) {
              const q = t - o;
              s += (saw(q * f) + saw(q * f * 1.009)) * Math.min(1, q * 60) * ex(q, 0.4);
            }
          });
          return a.run(s, 1300, 'l');
        };
      },
      0.65,
    ),
  alarm: () =>
    render(
      1.5,
      () => {
        let p = 0;
        const a = new Svf(1);
        return (t) => {
          p += (t % 0.5 < 0.25 ? 620 : 470) / SR;
          return a.run(sq(p, 0.4), 1700, 'l') * Math.min(1, (1.5 - t) * 8);
        };
      },
      0.5,
    ),
  click: () => render(0.09, metal([1500, 2350], 0.014, 0.7), 0.5),
  hover: () => render(0.05, metal([2600], 0.008, 0.3), 0.22),
  toggle: () =>
    render(
      0.16,
      () => {
        const a = metal([900, 1700], 0.02, 1)(),
          b = metal([1300, 2500], 0.025, 0.8)();
        return (t, i) => a(t, i) + (t > 0.05 ? b(t - 0.05, i) : 0);
      },
      0.5,
    ),
  order: () =>
    render(
      0.2,
      () => (t) =>
        (sq(t * (t < 0.06 ? 660 : 990), 0.3) * 0.5 + Math.sin(t * TAU * (t < 0.06 ? 660 : 990))) * ex(t % 0.06, 0.07) * ex(t, 0.12),
      0.3,
    ),
  error: () => render(0.32, () => (t) => sq(t * (t < 0.14 ? 180 : 140), 0.35) * (t % 0.16 < 0.12 ? 1 : 0) * ex(t, 0.3), 0.4),
  radioIn: () =>
    render(
      0.2,
      () => {
        const a = new Svf(1.6);
        return (t) =>
          a.run(nz(), 2300, 'b') * (t < 0.05 || t > 0.08 ? 1 : 0.2) * ex(t, 0.08) + Math.sin(t * TAU * 1250) * ex(t, 0.03) * 0.5;
      },
      0.4,
    ),
  radioOut: () =>
    render(
      0.24,
      () => {
        const a = new Svf(1.4);
        return (t) => a.run(nz(), 1700, 'b') * ex(t, 0.06) + (t > 0.05 ? Math.sin(t * TAU * 820) * ex(t - 0.05, 0.03) * 0.5 : 0);
      },
      0.35,
    ),
  board: () =>
    render(
      0.7,
      () => {
        const a = metal([240, 410, 760], 0.1, 1)();
        let p = 0;
        const f = new Svf(1.2);
        return (t, i) => {
          p += (38 + 60 * Math.max(0, t - 0.2)) / SR;
          return (
            a(t, i) + (t > 0.18 ? f.run(saw(p) + nz() * 0.2, 700, 'l') * Math.min(1, (t - 0.18) * 14) * ex(Math.max(0, t - 0.5), 0.1) : 0)
          );
        };
      },
      0.8,
    ),
  // Instruments, tuned to D
  kick: () =>
    render(0.45, () => {
      let p = 0;
      return (t) => {
        p += (44 + 130 * ex(t, 0.028)) / SR;
        return sat(Math.sin(p * TAU) * ex(t, 0.16) * 1.6 + nz() * ex(t, 0.003) * 0.4, 1.4);
      };
    }),
  snare: () =>
    render(
      0.3,
      () => {
        const a = new Svf(0.7);
        return (t) => a.run(nz(), 2600, 'h') * ex(t, 0.075) * 0.8 + Math.sin(t * TAU * 185) * ex(t, 0.05);
      },
      0.8,
    ),
  hat: () =>
    render(
      0.09,
      () => {
        const a = new Svf(0.8);
        return (t) => a.run(nz(), 4900, 'h') * ex(t, 0.02);
      },
      0.5,
    ),
  anvil: () => render(0.9, metal([880, 1327, 2104, 3380, 4710], 0.24, 0.8), 0.7),
  tom: () =>
    render(0.6, () => {
      let p = 0;
      return (t) => {
        p += (74 + 60 * ex(t, 0.05)) / SR;
        return Math.sin(p * TAU) * ex(t, 0.2) + nz() * ex(t, 0.006) * 0.3;
      };
    }),
  tuba: () =>
    render(0.7, () => {
      const a = new Svf(0.9);
      let p = 0;
      return (t) => {
        p += 73.42 / SR;
        return (
          a.run(saw(p) * 0.7 + sq(p, 0.42) * 0.4 + Math.sin(p * TAU) * 0.9, 190 + 620 * Math.min(1, t * 22) * ex(t, 0.22), 'l') *
          Math.min(1, t * 55) *
          ex(Math.max(0, t - 0.16), 0.12)
        );
      };
    }),
  bass: () =>
    render(0.5, () => {
      const a = new Svf(2.2);
      let p = 0;
      return (t) => {
        p += 73.42 / SR;
        return sat(a.run(saw(p) + saw(p * 1.007), 160 + 1500 * ex(t, 0.07), 'l'), 1.3) * Math.min(1, t * 200) * ex(t, 0.17);
      };
    }),
  brass: () =>
    render(1.5, () => {
      const a = new Svf(0.8);
      return (t) =>
        a.run(
          saw(t * 293.66) + saw(t * 295.4) + saw(t * 291.9) + 0.4 * sq(t * 146.83),
          380 + 2300 * Math.min(1, t * 11) * ex(t, 0.75),
          'l',
        ) *
        Math.min(1, t * 28) *
        ex(Math.max(0, t - 0.35), 0.35);
    }),
  pluck: () =>
    render(
      0.4,
      () => {
        const a = new Svf(3);
        return (t) => a.run(sq(t * 587.33, 0.3), 700 + 3600 * ex(t, 0.05), 'l') * ex(t, 0.1);
      },
      0.7,
    ),
  pad: () =>
    render(
      4.4,
      () => {
        const a = new Svf(0.7);
        return (t) =>
          a.run(
            saw(t * 146.83) + saw(t * 147.4) + saw(t * 220.6) * 0.8 + saw(t * 146.2) + Math.sin(t * TAU * 73.4) * 1.4,
            480 + 260 * Math.sin(t * 1.1),
            'l',
          ) *
          Math.min(1, t * 1.6) *
          Math.min(1, (4.4 - t) * 1.1);
      },
      0.7,
    ),
};
