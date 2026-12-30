/** In-battle interface. Reads the simulation, never changes it: every action goes out through `act`. */
import { BUILDINGS, POP_CAP, UNITS, productionSpeed, type UnitId } from '../data/units';
import type { World } from '../render/world';
import type { Sim } from '../sim/sim';
import type { Building, Unit } from '../sim/types';
import { Radar } from './radar';

export type OrderMode = 'move' | 'attack' | null;
export interface HudActions {
  mode(m: OrderMode): void;
  order(o: 'hold' | 'retreat' | 'stop' | 'eject'): void;
  quick(k: 'all' | 'infantry' | 'armour' | 'idle' | number): void;
  filter(t: UnitId, only: boolean): void;
  product(b: number, p: UnitId): void;
  goto(x: number, z: number): void;
  rally(b: number): void;
  pause(): void;
  poke(): void;
  boxMode(on: boolean): void;
  radar(x: number, z: number, order: boolean): void;
  hover(): void;
}
const ICON: Record<string, string> = {
  move: '<path d="M4 12h11M11 6l6 6-6 6" />',
  attack: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  hold: '<path d="M12 3l8 3v6c0 5-3.6 8-8 9.5C7.600 20 4 17 4 12V6z"/>',
  retreat: '<path d="M9 5L4 10l5 5M4 10h10a5.500 5.500 0 010 11h-3"/>',
  eject: '<path d="M12 4l7 8H5zM5 17h14v3H5z"/>',
  stop: '<path d="M7 7h10v10H7z"/>',
  box: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>',
  flag: '<path d="M6 21V4h12l-3 4 3 4H6"/>',
};
const svg = (n: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICON[n]}</svg>`;
const el = <T extends HTMLElement = HTMLElement>(tag: string, cls = '', html = ''): T => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e as T;
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const set = (e: HTMLElement, t: string) => {
  if (e.textContent !== t) e.textContent = t;
};

export class Hud {
  readonly root = el('div', 'hud');
  readonly radar: Radar;
  private pips: HTMLElement;
  private cnt: HTMLElement[] = [];
  private hq: HTMLElement[] = [];
  private clockE: HTMLElement;
  private rate: HTMLElement;
  private pop: HTMLElement;
  private bubble: HTMLElement;
  private cmdBox: HTMLElement;
  private sel: HTMLElement;
  private feed: HTMLElement;
  private fac: HTMLElement;
  private labels: HTMLElement;
  private groups: HTMLElement;
  private orders = new Map<string, HTMLButtonElement>();
  private quickN = new Map<string, HTMLElement>();
  private cards = new Map<
    number,
    { e: HTMLElement; img: HTMLImageElement; bar: HTMLElement; t: HTMLElement; name: HTMLElement; p: string }
  >();
  private tags = new Map<number, { e: HTMLElement; ring: HTMLElement; img: HTMLImageElement; key: string }>();
  private picker: { b: number; e: HTMLElement; key: string } | null = null;
  private selKey = '?';
  private tick = 0;
  private banner: HTMLElement;
  private hint: HTMLElement;
  private hintT = 0;
  constructor(
    sim: Sim,
    private portrait: HTMLCanvasElement,
    private act: HudActions,
    private thumbs: Record<UnitId, string>,
    private me = 0,
  ) {
    const r = this.root,
      btn = (parent: HTMLElement, cls: string, html: string, title: string, fn: () => void) => {
        const b = el<HTMLButtonElement>('button', cls, html);
        b.type = 'button';
        b.title = title;
        b.setAttribute('aria-label', title);
        b.onclick = (e) => {
          e.stopPropagation();
          fn();
          b.blur();
        };
        b.onpointerenter = () => act.hover();
        parent.append(b);
        return b;
      };
    // Top: the war at a glance
    const top = el('div', 'top plate'),
      side = (t: number, name: string) => {
        const s = el('div', `side t${t}`),
          n = el('b', 'count', '1'),
          h = el('i', 'hq', '<u></u>');
        s.append(el('span', 'army', name), n, h);
        this.cnt[t] = n;
        this.hq[t] = h.firstChild as HTMLElement;
        return s;
      };
    const mid = el('div', 'mid');
    this.pips = el('div', 'pips');
    sim.zones.forEach(() => this.pips.append(el('i')));
    const sub = el('div', 'sub');
    this.rate = el('span');
    this.clockE = el('span', 'clock');
    this.pop = el('span');
    sub.append(this.rate, this.clockE, this.pop);
    mid.append(this.pips, sub);
    top.append(side(0, 'Cobalt'), mid, side(1, 'Crimson'));
    r.append(top);
    btn(r, 'menu plate', '<i></i><i></i>', 'Pause (Esc)', () => act.pause());
    // Commander
    this.cmdBox = el('div', 'cmd plate');
    const fr = el('div', 'screen');
    fr.append(this.portrait, el('div', 'scan'));
    fr.onclick = () => act.poke();
    this.cmdBox.append(fr, el('div', 'nameplate', 'Col. Piston'));
    this.bubble = el('div', 'bubble');
    this.bubble.setAttribute('role', 'status');
    r.append(this.cmdBox, this.bubble);
    // Selection and orders
    const con = el('div', 'console');
    this.groups = el('div', 'quick');
    for (const [k, n, t] of [
      ['all', 'All', 'Whole army (Q)'],
      ['infantry', 'Robots', 'All robots'],
      ['armour', 'Armour', 'All vehicles'],
      ['idle', 'Idle', 'Next idle unit (Tab)'],
    ] as const) {
      const b = btn(this.groups, 'chip', `<em>${n}</em><b>0</b>`, t, () => act.quick(k));
      this.quickN.set(k, b.lastChild as HTMLElement);
    }
    for (let i = 1; i <= 5; i++) {
      const b = btn(this.groups, 'chip grp', `<em>${i}</em><b></b>`, `Control group ${i}`, () => act.quick(i));
      b.hidden = true;
      this.quickN.set('g' + i, b);
    }
    const pan = el('div', 'panel plate');
    this.sel = el('div', 'sel');
    const ord = el('div', 'orders');
    const O: [string, string, string, () => void][] = [
      ['move', 'Move', 'M', () => act.mode('move')],
      ['attack', 'Attack', 'A', () => act.mode('attack')],
      ['hold', 'Defend', 'D', () => act.order('hold')],
      ['retreat', 'Retreat', 'R', () => act.order('retreat')],
      ['eject', 'Get out', 'G', () => act.order('eject')],
      ['stop', 'Stop', 'S', () => act.order('stop')],
    ];
    for (const [k, n, key, fn] of O) this.orders.set(k, btn(ord, 'ord', `${svg(k)}<em>${n}</em><kbd>${key}</kbd>`, `${n} (${key})`, fn));
    const bx = btn(ord, 'ord boxsel', `${svg('box')}<em>Box</em>`, 'Drag to select', () => {
      bx.classList.toggle('on');
      act.boxMode(bx.classList.contains('on'));
    });
    this.orders.set('box', bx);
    pan.append(this.sel, ord);
    con.append(this.groups, pan);
    r.append(con);
    // Radar, factories, feed
    const rd = el('div', 'radar'),
      cv = el<HTMLCanvasElement>('canvas');
    rd.append(cv, el('div', 'bezel'));
    r.append(rd);
    this.radar = new Radar(cv, sim.map);
    this.fac = el('div', 'factories');
    this.feed = el('div', 'feed');
    this.labels = el('div', 'labels');
    this.banner = el('div', 'banner');
    this.hint = el('div', 'hint');
    r.prepend(this.labels);
    r.append(this.fac, this.feed, this.banner, this.hint);
    let drag = false;
    const at = (e: PointerEvent, order: boolean) => {
      act.radar(e.clientX, e.clientY, order);
    };
    cv.onpointerdown = (e) => {
      e.preventDefault();
      if (e.button === 2) return at(e, true);
      drag = true;
      cv.setPointerCapture(e.pointerId);
      at(e, false);
    };
    cv.onpointermove = (e) => {
      if (drag) at(e, false);
    };
    cv.onpointerup = cv.onpointercancel = () => {
      drag = false;
    };
    cv.oncontextmenu = (e) => e.preventDefault();
  }

  setMode(m: OrderMode) {
    for (const k of ['move', 'attack']) this.orders.get(k)!.classList.toggle('on', m === k);
  }
  resetBox() {
    this.orders.get('box')!.classList.remove('on');
  }
  say(text: string | null, mood: string) {
    this.cmdBox.dataset.mood = mood;
    this.cmdBox.classList.toggle('talking', !!text);
    this.bubble.classList.toggle('show', !!text);
    if (text) set(this.bubble, text);
  }
  toast(text: string, kind: 'good' | 'bad' | 'info', at?: [number, number]) {
    const t = el('button', `toast ${kind}`);
    t.textContent = text;
    if (at) t.onclick = () => this.act.goto(at[0], at[1]);
    else (t as HTMLButtonElement).tabIndex = -1;
    this.feed.prepend(t);
    while (this.feed.children.length > 4) this.feed.lastChild!.remove();
    setTimeout(() => t.classList.add('out'), 4600);
    setTimeout(() => t.remove(), 5100);
  }
  /** Big one-line message in the middle of the screen. */
  shout(text: string, kind = '') {
    this.banner.className = `banner ${kind}`;
    this.banner.textContent = text;
    void this.banner.offsetWidth;
    this.banner.classList.add('show');
  }
  tip(text: string, secs = 7) {
    this.hint.textContent = text;
    this.hint.classList.add('show');
    this.hintT = secs;
  }

  openPicker(sim: Sim, id: number) {
    this.closePicker();
    const b = sim.get<Building>(id);
    if (!b || b.team !== this.me || b.dead || b.type === 'repair') return;
    const e = el('div', 'picker plate');
    e.onpointerdown = (q) => q.stopPropagation();
    this.root.append(e);
    this.picker = { b: id, e, key: '' };
    this.fillPicker(sim);
    this.act.hover();
  }
  closePicker() {
    this.picker?.e.remove();
    this.picker = null;
  }
  private fillPicker(sim: Sim) {
    const p = this.picker!,
      b = sim.get<Building>(p.b)!;
    const key = `${b.product}|${b.level}|${b.team}|${b.dead}`;
    if (b.team !== this.me || b.dead) return this.closePicker();
    if (key === p.key) return;
    p.key = key;
    p.e.innerHTML = '';
    const head = el('header', '', `<b>${BUILDINGS[b.type].name}</b><span>${sim.zones[b.zone].name}</span>`),
      x = el<HTMLButtonElement>('button', 'x', '×');
    x.setAttribute('aria-label', 'Close');
    x.onclick = () => this.closePicker();
    head.append(x);
    const list = el('div', 'list');
    for (const q of sim.products(b)) {
      const d = UNITS[q.id],
        c = el<HTMLButtonElement>(
          'button',
          `prod${q.id === b.product ? ' on' : ''}`,
          `<img alt="" src="${this.thumbs[q.id]}"><span><b>${d.name}${d.squad > 1 ? ` ×${d.squad}` : ''}</b><small>${d.role}</small></span><em>${q.locked ? `Lv ${q.level}` : clock(d.buildTime / Math.max(0.1, sim.buildRate(b)))}</em>`,
        );
      c.disabled = q.locked;
      c.title = d.blurb;
      c.onclick = () => {
        this.act.product(b.id, q.id);
        this.closePicker();
      };
      list.append(c);
    }
    const f = el<HTMLButtonElement>('button', 'rally', `${svg('flag')} Set rally point`);
    f.onclick = () => {
      this.act.rally(b.id);
      this.closePicker();
    };
    p.e.append(head, list, f);
  }

  update(
    dt: number,
    sim: Sim,
    world: World,
    project: (x: number, y: number, z: number) => [number, number, boolean],
    corners: ([number, number] | null)[],
    groups: Map<number, Set<number>>,
  ) {
    this.radar.draw(sim, world.camera, corners, dt);
    this.placeLabels(sim, world, project);
    if (this.hintT > 0 && (this.hintT -= dt) <= 0) this.hint.classList.remove('show');
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 0.1;
    const me = this.me;
    const own = [sim.zonesOf(0), sim.zonesOf(1)],
      n = sim.zones.length;
    [...this.pips.children].forEach((e, i) => {
      e.className = i < own[0] ? 't0' : i >= n - own[1] ? 't1' : '';
    });
    for (const t of [0, 1]) {
      set(this.cnt[t], String(own[t]));
      const f = sim.fort(t);
      this.hq[t].style.transform = `scaleX(${Math.max(0, f.hp / f.maxHp)})`;
      this.hq[t].classList.toggle('low', f.hp < f.maxHp * 0.5);
    }
    set(this.clockE, clock(sim.time));
    set(this.rate, `Output ×${productionSpeed(own[me] / n).toFixed(2)}`);
    set(this.pop, `Units ${sim.pop(me)}/${POP_CAP}`);
    this.pop.classList.toggle('full', sim.pop(me) >= POP_CAP);
    const mine = sim.units.filter((u) => u.team === me),
      q = (k: string, v: number) => set(this.quickN.get(k)!, String(v));
    q('all', mine.filter((u) => UNITS[u.type].cls !== 'turret').length);
    q('infantry', mine.filter((u) => UNITS[u.type].cls === 'infantry').length);
    q('armour', mine.filter((u) => UNITS[u.type].cls === 'vehicle').length);
    q('idle', mine.filter((u) => !u.order && !u.target && UNITS[u.type].speed > 0).length);
    for (let i = 1; i <= 5; i++) {
      const g = groups.get(i),
        c = g ? [...g].filter((id) => sim.unit(id)?.team === me).length : 0,
        b = this.quickN.get('g' + i)!;
      b.hidden = !c;
      if (c) set(b.lastChild as HTMLElement, String(c));
    }
    this.fillSelection(sim, world.overlay.selected);
    this.fillFactories(sim);
    if (this.picker) this.fillPicker(sim);
  }

  private fillSelection(sim: Sim, ids: Set<number>) {
    const us = [...ids].map((i) => sim.unit(i)).filter((u): u is Unit => !!u),
      by = new Map<UnitId, Unit[]>();
    for (const u of us) {
      if (!by.has(u.type)) by.set(u.type, []);
      by.get(u.type)!.push(u);
    }
    const key = us.length === 1 ? `1:${us[0].id}:${us[0].crew}` : [...by].map(([k, v]) => k + v.length).join(),
      S = this.sel;
    const can = { move: us.some((u) => UNITS[u.type].speed > 0), eject: us.some((u) => UNITS[u.type].cls !== 'infantry') };
    for (const k of ['move', 'attack', 'hold', 'retreat', 'stop', 'eject'])
      this.orders.get(k)!.disabled = !us.length || ((k === 'move' || k === 'retreat') && !can.move) || (k === 'eject' && !can.eject);
    this.root.classList.toggle('has-sel', us.length > 0);
    if (key !== this.selKey) {
      this.selKey = key;
      S.innerHTML = '';
      if (!us.length) S.append(el('p', 'empty', 'No units selected. Click a robot, or drag a box around several.'));
      else if (us.length === 1) {
        const u = us[0],
          d = UNITS[u.type],
          w = d.weapon,
          st = (n: string, v: number) => `<div><span>${n}</span><i><u style="width:${Math.round(Math.min(1, v) * 100)}%"></u></i></div>`,
          dps = w ? (w.dmg * w.burst) / (w.cooldown + w.burst * w.burstDelay) : 0;
        S.append(
          el(
            'div',
            'one',
            `<img alt="" src="${this.thumbs[u.type]}"><div class="who"><b>${d.name}</b><small>${d.role}${u.crew ? ` · driven by ${UNITS[u.crew].name}` : ''}</small><i class="hp"><u></u></i><span class="num"></span></div><div class="stats">${st('Damage', dps / 75)}${st('Range', (w?.range ?? 0) / 27)}${st('Speed', d.speed / 9.2)}${st('Armour', (d.armor + d.hp / 100) / 23)}</div>`,
          ),
        );
      } else {
        const g = el('div', 'many');
        for (const [t, l] of [...by].sort((a, b) => UNITS[b[0]].power - UNITS[a[0]].power)) {
          const b = el<HTMLButtonElement>(
            'button',
            'unit',
            `<img alt="" src="${this.thumbs[t]}"><b>${l.length}</b><i class="hp"><u></u></i>`,
          );
          b.dataset.t = t;
          b.title = `${UNITS[t].name}: click to select only these, Shift-click to remove`;
          b.onclick = (e) => this.act.filter(t, !e.shiftKey);
          g.append(b);
        }
        S.append(g);
      }
    }
    const hp = (e: HTMLElement | null, f: number) => {
      if (e) {
        e.style.transform = `scaleX(${f})`;
        e.style.background = f > 0.55 ? 'var(--ok)' : f > 0.28 ? 'var(--amber)' : 'var(--bad)';
      }
    };
    if (us.length === 1) {
      hp(S.querySelector('.hp u'), us[0].hp / us[0].maxHp);
      set(S.querySelector('.num')!, `${Math.ceil(us[0].hp)} / ${us[0].maxHp}`);
    } else
      S.querySelectorAll<HTMLElement>('.unit').forEach((b) => {
        const l = by.get(b.dataset.t as UnitId);
        if (l) hp(b.querySelector('u'), l.reduce((a, u) => a + u.hp / u.maxHp, 0) / l.length);
      });
  }

  private fillFactories(sim: Sim) {
    const list = sim.buildings.filter((b) => b.team === this.me && b.type !== 'repair');
    for (const [id, c] of this.cards)
      if (!list.some((b) => b.id === id)) {
        c.e.remove();
        this.cards.delete(id);
      }
    for (const b of list) {
      let c = this.cards.get(b.id);
      if (!c) {
        const e = el<HTMLButtonElement>(
          'button',
          'card plate',
          `<img alt=""><span><b></b><small>${b.type === 'fort' ? 'Headquarters' : BUILDINGS[b.type].name}</small><i class="bar"><u></u></i></span><em></em>`,
        );
        e.onclick = (q) => {
          q.stopPropagation();
          this.act.goto(b.x, b.z);
          this.openPicker(sim, b.id);
        };
        e.onpointerenter = () => this.act.hover();
        this.fac.append(e);
        c = { e, img: e.querySelector('img')!, bar: e.querySelector('u')!, t: e.querySelector('em')!, name: e.querySelector('b')!, p: '' };
        this.cards.set(b.id, c);
      }
      if (b.product && c.p !== b.product) {
        c.p = b.product;
        c.img.src = this.thumbs[b.product];
        const d = UNITS[b.product];
        set(c.name, d.name + (d.squad > 1 ? ` ×${d.squad}` : ''));
      }
      c.bar.style.transform = `scaleX(${b.dead ? 0 : b.progress})`;
      set(c.t, b.dead ? 'Wrecked' : b.blocked ? 'Full' : clock(Math.ceil(sim.timeLeft(b))));
      c.e.classList.toggle('dead', b.dead);
      c.e.classList.toggle('hit', sim.time - b.lastHit < 3 && sim.time > 3);
    }
  }

  private placeLabels(sim: Sim, world: World, project: (x: number, y: number, z: number) => [number, number, boolean]) {
    for (const b of sim.buildings) {
      if (b.type === 'repair') continue;
      let t = this.tags.get(b.id);
      if (!t) {
        const e = el<HTMLButtonElement>('button', 'tag', '<i class="ring"></i><img alt=""><b></b>');
        e.onpointerdown = (q) => q.stopPropagation();
        e.onclick = (q) => {
          q.stopPropagation();
          this.openPicker(sim, b.id);
        };
        this.labels.append(e);
        t = { e, ring: e.querySelector('.ring')!, img: e.querySelector('img')!, key: '' };
        this.tags.set(b.id, t);
      }
      const [x, y, on] = project(b.x, world.terrain.heightAt(b.x, b.z) + world.assets.buildings[b.type].height + 1.6, b.z),
        show = on && b.team === this.me && !b.dead;
      t.e.style.display = show ? '' : 'none';
      if (!show) continue;
      t.e.style.transform = `translate(-50%,-100%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      const key = `${b.product}`;
      if (key !== t.key && b.product) {
        t.key = key;
        t.img.src = this.thumbs[b.product];
        t.e.setAttribute('aria-label', `${BUILDINGS[b.type].name}: ${UNITS[b.product].name}`);
      }
      t.ring.style.setProperty('--p', String(b.progress));
      set(t.e.querySelector('b')!, b.blocked ? 'Full' : clock(Math.ceil(sim.timeLeft(b))));
    }
  }
}
