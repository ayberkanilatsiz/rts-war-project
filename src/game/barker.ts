/** Decides what Colonel Piston says, when, and how he feels about it. */
import lines from '../data/voice-lines.json';
import { BUILDINGS, POP_CAP, UNITS } from '../data/units';
import type { AudioEngine } from '../audio/audio';
import type { Mood } from '../render/commander';
import { FORT_BREACH, type Sim } from '../sim/sim';
import type { SimEvent } from '../sim/types';

type Cat = keyof typeof lines.commander;
/** priority, seconds before the same category may be used again */
const RULES: Record<Cat, [number, number]> = {
  welcome: [5, 0],
  captured: [2, 16],
  factory: [3, 14],
  lost: [3, 16],
  factoryLost: [4, 16],
  attacked: [2, 40],
  building: [3, 40],
  produced: [1, 34],
  heavy: [2, 40],
  enemyAttack: [3, 45],
  hq: [6, 26],
  hqCritical: [7, 30],
  breach: [6, 60],
  bad: [3, 5],
  badBoard: [3, 5],
  badMove: [3, 5],
  badRepair: [3, 5],
  hijack: [2, 24],
  stolen: [3, 26],
  driverLost: [3, 26],
  snipe: [2, 30],
  bridgeDown: [3, 20],
  popcap: [1, 70],
  idle: [0, 50],
  winning: [2, 90],
  losing: [2, 90],
  losses: [2, 60],
  kills: [1, 45],
  poke: [4, 2.5],
  win: [9, 0],
  lose: [9, 0],
};
export class Barker {
  mood: Mood = 'neutral';
  private until = 0;
  private prio = -1;
  private used = new Map<string, number>();
  private lastIdx = new Map<string, number>();
  private now = 0;
  private fake = 0;
  private token = 0;
  private quiet = 0;
  private lostT: number[] = [];
  private killT: number[] = [];
  private restMood: Mood = 'neutral';
  private later: { cat: Cat; at: number } | null = null;
  private lostRides = new Set<number>();
  onLine: (text: string | null, mood: Mood) => void = () => {};
  constructor(private audio: AudioEngine) {}
  reset() {
    this.used.clear();
    this.until = 0;
    this.prio = -1;
    this.quiet = 0;
    this.lostT = [];
    this.killT = [];
    this.later = null;
    this.lostRides.clear();
    this.restMood = this.mood = 'neutral';
    this.token++;
    this.audio.hush();
    this.onLine(null, 'neutral');
  }

  say(cat: Cat, force = false): boolean {
    const [prio, cool] = RULES[cat],
      last = this.used.get(cat) ?? -1e9;
    if (!force && (this.now - last < cool || (this.now < this.until && prio < this.prio + 2) || (this.now < this.until + 1.2 && prio < 2)))
      return false;
    const set = lines.commander[cat];
    let i = (Math.random() * set.length) | 0;
    if (set.length > 1 && i === this.lastIdx.get(cat)) i = (i + 1) % set.length;
    this.lastIdx.set(cat, i);
    this.used.set(cat, this.now);
    const [text, mood] = set[i],
      tk = ++this.token;
    this.mood = mood as Mood;
    this.prio = prio;
    this.quiet = 0;
    this.until = this.now + 1 + text.length * 0.062;
    this.fake = 1;
    this.onLine(text, this.mood);
    void this.audio.say(`commander/${cat}-${i}`).then((d) => {
      if (tk !== this.token) return;
      if (d !== null) {
        this.fake = 0;
        this.until = this.now + d + 0.35;
      }
    });
    return true;
  }
  /** Says a line after a pause, whatever else is going on. */
  sayIn(cat: Cat, secs: number) {
    this.later = { cat, at: this.now + secs };
  }
  /** Mouth opening. Falls back to text-timed flapping when sound is off. */
  level(): number {
    if (this.now > this.until) return 0;
    return this.fake ? Math.max(0, Math.sin(this.now * 19) * 0.5 + Math.sin(this.now * 31) * 0.4) * 0.8 : this.audio.level();
  }

  update(dt: number, sim: Sim | null, me: number) {
    this.now += dt;
    if (this.later && this.now >= this.later.at) {
      const c = this.later.cat;
      this.later = null;
      this.say(c, true);
    }
    if (this.prio >= 0 && this.now > this.until) {
      this.prio = -1;
      this.mood = this.restMood;
      this.onLine(null, this.mood);
    }
    if (!sim || sim.over) return;
    this.quiet += dt;
    const mine = sim.zonesOf(me),
      his = sim.zonesOf(1 - me),
      n = sim.zones.length,
      fort = sim.fort(me),
      hp = fort.hp / fort.maxHp;
    this.restMood = hp < 0.35 ? 'panic' : hp < 0.6 || his > n * 0.6 ? 'worried' : mine > n * 0.6 ? 'smug' : 'neutral';
    if (sim.time > 60) {
      if (mine >= n * 0.66) this.say('winning');
      else if (his >= n * 0.66) this.say('losing');
    }
    if (this.quiet > 32) this.say('idle');
  }
  event(e: SimEvent, sim: Sim, me: number) {
    const type = (z: number) => sim.get<any>(sim.zones[z].building)?.type as keyof typeof BUILDINGS | undefined,
      factory = (z: number) => {
        const t = type(z);
        return t !== undefined && t !== 'repair' && t !== 'fort';
      };
    switch (e.t) {
      case 'captured':
        if (e.team === me) this.say(factory(e.zone) && Math.random() < 0.75 ? 'factory' : 'captured');
        else if (e.from === me) this.say(factory(e.zone) ? 'factoryLost' : 'lost');
        break;
      case 'produced':
        if (e.team === me) {
          if (UNITS[e.utype].power >= 4) this.say('heavy');
          else if (sim.time > 15) this.say('produced');
          if (sim.pop(me) >= POP_CAP - 1) this.say('popcap');
        }
        break;
      case 'attacked':
        if (e.team === me) {
          if (e.what === 'fort') {
            const f = sim.fort(me);
            this.say(f.hp / f.maxHp < FORT_BREACH ? 'hqCritical' : 'hq');
          } else this.say(e.what === 'building' ? 'building' : 'attacked');
        } else if (e.what === 'fort') {
          const f = sim.fort(1 - me);
          if (f.hp / f.maxHp < FORT_BREACH) this.say('breach');
        }
        break;
      case 'aiAttack':
        if (e.team !== me && sim.zones[e.zone].owner === me) this.say('enemyAttack');
        break;
      case 'boarded':
        if (e.team === me) this.say('hijack');
        else if (this.lostRides.has(e.id)) this.say('stolen');
        this.lostRides.delete(e.id);
        break;
      case 'driverKilled':
        if (e.team === me) this.lostRides.add(e.id);
        this.say(e.team === me ? 'driverLost' : 'snipe');
        break;
      case 'structureDown':
        if (e.stype === 'bridge') this.say('bridgeDown');
        break;
      case 'badOrder':
        if (e.team === me) this.say(e.reason === 'board' ? 'badBoard' : e.reason === 'repair' ? 'badRepair' : 'badMove');
        break;
      case 'death': {
        const L = e.team === me ? this.lostT : this.killT;
        L.push(sim.time);
        while (L.length && L[0] < sim.time - 9) L.shift();
        if (L.length >= 5) {
          this.say(e.team === me ? 'losses' : 'kills');
          L.length = 0;
        }
        break;
      }
      case 'fortOccupied':
        if (e.team === me) this.say('hqCritical');
        break;
      case 'over':
        this.audio.hush();
        this.sayIn(e.winner === me ? 'win' : 'lose', 2.6);
        break;
      default:
        break;
    }
  }
}
