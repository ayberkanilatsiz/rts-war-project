import '@fontsource/big-shoulders-stencil-display/latin-800.css';
import '@fontsource/big-shoulders-stencil-display/latin-900.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './ui/style.css';
import { ACESFilmicToneMapping, WebGPURenderer } from 'three/webgpu';
import { AudioEngine } from './audio/audio';
import { MAPS } from './data/map';
import type { UnitId } from './data/units';
import { Barker } from './game/barker';
import { Battle } from './game/battle';
import { Input } from './game/input';
import { Commander } from './render/commander';
import { DESERT } from './render/materials';
import { Post, QUALITY, type Tier } from './render/post';
import { renderThumbs } from './render/thumbs';
import { World, loadAssets } from './render/world';
import type { Difficulty } from './sim/types';

interface Settings {
  quality: Tier | 'auto';
  master: number;
  music: number;
  sfx: number;
  voice: number;
  difficulty: Difficulty;
}
const load = (): Settings => {
  const d: Settings = { quality: 'auto', master: 0.9, music: 0.55, sfx: 0.8, voice: 1, difficulty: 'easy' };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem('rustfront') ?? '{}') };
  } catch {
    return d;
  }
};
const settings = load(),
  save = () => {
    try {
      localStorage.setItem('rustfront', JSON.stringify(settings));
    } catch {
      /* private mode */
    }
  };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!,
  ui = $('#ui'),
  view = $<HTMLCanvasElement>('#view'),
  params = new URLSearchParams(location.search);
const audio = new AudioEngine();
Object.assign(audio.mix, { master: settings.master, music: settings.music, sfx: settings.sfx, voice: settings.voice });

type State = 'menu' | 'play' | 'pause' | 'end';
let state: State = 'menu',
  battle: Battle,
  world: World,
  post: Post,
  renderer: WebGPURenderer,
  commander: Commander,
  thumbs: Record<UnitId, string>,
  tier: Tier,
  dpr = 1,
  shade: HTMLElement | null = null,
  onKeyEsc: () => void = () => {};
const barker = new Barker(audio),
  face = document.createElement('canvas');

const guessTier = (webgpu: boolean): Tier => {
  const mobile = matchMedia('(pointer: coarse)').matches,
    cores = navigator.hardwareConcurrency ?? 4;
  if (!webgpu) return mobile ? 'low' : 'medium';
  return mobile ? 'medium' : cores >= 10 ? 'ultra' : cores >= 6 ? 'high' : 'medium';
};

async function boot() {
  const msg = $('#boot-msg'),
    bar = $('#boot-bar'),
    step = (f: number, t: string) => {
      bar.style.width = `${Math.round(f * 100)}%`;
      if (msg.textContent !== t) msg.textContent = t;
    };
  try {
    renderer = new WebGPURenderer({ canvas: view, antialias: false, powerPreference: 'high-performance', forceWebGL: params.has('gl') });
    await renderer.init();
  } catch (e) {
    console.error(e);
    msg.textContent = 'This browser cannot start WebGPU or WebGL 2. Try a current version of Chrome, Edge, Safari or Firefox.';
    return;
  }
  renderer.toneMapping = ACESFilmicToneMapping;
  const webgpu = !!(renderer.backend as any).isWebGPUBackend;
  tier = (params.get('q') as Tier) || (settings.quality === 'auto' ? guessTier(webgpu) : settings.quality);
  const q = QUALITY[tier];
  void audio.bake();
  const assets = await loadAssets((f, t) => step(f * 0.85, t));
  step(0.8, 'Building the canyon');
  await new Promise((r) => setTimeout(r));
  world = new World(renderer, assets, MAPS[0], q);
  post = new Post(renderer, world.scene, world.camera.cam, q);
  step(0.88, 'Taking mugshots');
  thumbs = await renderThumbs(renderer, assets.rigs, assets.detail, world.scene.environment!, DESERT, 0);
  step(0.94, 'Waking the Colonel');
  commander = new Commander(renderer, face, assets.detail, assets.smoke, world.scene.environment!, DESERT, 0, q.bloom);
  dpr = Math.min(q.dpr, devicePixelRatio || 1);
  resize();
  addEventListener('resize', resize);
  audio.locate = (x, z) => {
    const c = world.camera,
      [sx] = world.project(x, 0, z),
      d = Math.hypot(x - c.target.x, z - c.target.z) / (c.dist * 0.62);
    return [Math.max(-1, Math.min(1, (sx / innerWidth) * 2 - 1)), Math.pow(30 / Math.max(30, c.dist), 0.5) / (1 + d * d * 1.3)];
  };
  input = new Input(view, ui, {
    camera: world.camera,
    enabled: () => state === 'play',
    boxMode: () => battle.boxMode,
    tap: (x, y, o) => battle.tap(x, y, o),
    context: (x, y, s) => battle.context(x, y, s),
    box: (a, b, c, d, s) => battle.box(a, b, c, d, s),
    hover: (x, y) => battle.hover(x, y),
    key: (k, e) => {
      if (battle.key(k, e)) return true;
      if (k === 'Escape' || k === 'p') {
        pause();
        return true;
      }
      return false;
    },
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state !== 'play') onKeyEsc();
  });
  document.addEventListener('visibilitychange', () => {
    audio.suspend(document.hidden);
    if (document.hidden && state === 'play') pause();
  });
  addEventListener('pointerdown', () => void unlock(), { capture: true });
  barker.onLine = (t, m) => {
    commander.setMood(m);
    battle?.hud?.say(t, m);
    const b = document.querySelector('.tv .bubble');
    if (b) {
      b.classList.toggle('show', !!t);
      if (t) b.textContent = t;
    }
  };
  menu();
  step(1, 'Ready');
  let warm = 0;
  renderer.setAnimationLoop(() => {
    frame();
    if (++warm === 12) {
      $('#boot').classList.add('done');
      setTimeout(() => $('#boot').remove(), 700);
      (window as any).__ready = true;
    }
  });
  Object.assign(window as any, {
    __game: {
      world,
      renderer,
      get battle() {
        return battle;
      },
      get state() {
        return state;
      },
      get tier() {
        return tier;
      },
      get dpr() {
        return dpr;
      },
      audio,
      barker,
      start,
      commander,
    },
  });
}
let input: Input | undefined;

async function unlock() {
  const first = !audio.ctx;
  await audio.start();
  if (first) {
    audio.music?.set(state === 'menu' ? 'menu' : 'battle');
    audio.preload([
      'commander/captured-0',
      'commander/attacked-0',
      'commander/enemyAttack-0',
      'commander/hq-0',
      'bolt/select-0',
      'bolt/move-0',
      'bolt/attack-0',
    ]);
  }
}
function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  world.camera.resize(w, h);
}

// ------------------------------------------------------------------------------------ frame loop
let last = performance.now(),
  slowT = 0,
  avg = 16,
  drift = 0;
function frame() {
  const now = performance.now(),
    raw = now - last;
  last = now;
  const dt = Math.min(0.1, raw / 1000);
  avg += (Math.min(100, raw) - avg) * 0.04;
  // Drop resolution, never the frame rate, when the GPU cannot keep up
  if (!document.hidden && avg > 24 && dpr > 0.7) {
    slowT += dt;
    if (slowT > 2.5) {
      dpr = Math.max(0.7, dpr * 0.85);
      resize();
      slowT = 0;
      avg = 17;
    }
  } else slowT = 0;
  if (state === 'menu') {
    drift += dt;
    const a = drift * 0.045;
    world.camera.setYaw(Math.PI / 4 + Math.sin(a) * 0.5);
    world.camera.goalDist = 50;
    const s = battle.sim;
    if (((drift * 10) | 0) % 40 === 0) {
      let bx = 60,
        bz = 60,
        best = -1;
      for (const u of s.units) {
        if (u.team < 0) continue;
        const n = s.time - u.lastFire < 2 ? 1 : 0;
        let c = 0;
        if (n)
          s.near(u.x, u.z, 14, (o) => {
            if (s.time - o.lastFire < 2) c++;
          });
        if (c > best) {
          best = c;
          bx = u.x;
          bz = u.z;
        }
      }
      if (best > 0) world.camera.look(bx - 8 * Math.sin(world.camera.yaw), bz + 8 * Math.cos(world.camera.yaw));
    }
    if (s.over) newBackdrop();
  }
  input?.update(dt);
  battle.update(dt, state === 'pause');
  const me = battle.sim.fort(0),
    hud = !!battle.hud;
  barker.update(state === 'pause' ? 0 : dt, hud && state === 'play' ? battle.sim : null, 0);
  if (audio.music) audio.music.intensity = Math.min(1, 0.12 + battle.heat / 26);
  post.danger.value += ((hud && !battle.sim.over && me.hp / me.maxHp < 0.35 ? 1 : 0) - (post.danger.value as number)) * 0.03;
  post.gray.value += ((state === 'pause' ? 0.75 : 0) - (post.gray.value as number)) * 0.15;
  commander.update(dt, barker.level());
  commander.render();
  post.render();
}

// ---------------------------------------------------------------------------------------- screens
const h = (html: string, cls: string) => {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  return d;
};
function show(e: HTMLElement | null, esc: () => void = () => {}) {
  shade?.remove();
  shade = e;
  onKeyEsc = esc;
  if (e) {
    ui.append(e);
    e.querySelectorAll('button').forEach((b) => {
      b.addEventListener('pointerenter', () => audio.play('hover', 0.35, { every: 0.05 }));
      b.addEventListener('click', () => audio.play('toggle', 0.6));
    });
  }
}
function newBackdrop() {
  battle?.dispose();
  battle = new Battle(world, audio, null, MAPS[0], 'hard', 0, null);
  battle.skip(35);
}
const DIFF: [Difficulty, string, string][] = [
  ['easy', 'Tin Cadet', 'The enemy is slow, distracted and slightly rusty.'],
  ['normal', 'Iron Sergeant', 'A fair fight. It will find your empty zones.'],
  ['hard', 'Steel General', 'Raids, counters and hijacks. Bring a spare fort.'],
];
function menu() {
  state = 'menu';
  newBackdrop();
  barker.reset();
  audio.music?.set('menu');
  const e = h(
    `<div class="home"><div><h1>Rustfront</h1><p class="lead">Take the flags. Run the factories. Storm the fort. Try to keep the robots in one piece.</p><fieldset class="diffs"><legend>Choose your opponent</legend>${DIFF.map(([k, n, t]) => `<label class="diff"><input type="radio" name="d" value="${k}"${settings.difficulty === k ? ' checked' : ''}><span><b>${n}</b><small>${t}</small></span></label>`).join('')}</fieldset><div class="row"><button class="go" type="button">To battle</button><button class="alt how" type="button">How to play</button><button class="alt opt" type="button">Settings</button></div><p class="fine">Rust Canyon, planet Ferrox IV. An open source tribute to the real-time strategy of 1996.</p></div><div class="tv"><div class="bubble"></div><div class="cmd plate"><div class="screen"><div class="scan"></div></div><div class="nameplate">Col. Piston</div></div></div></div>`,
    'shade menu-bg',
  );
  e.querySelector('.screen')!.prepend(face);
  (e.querySelector('.screen') as HTMLElement).onclick = () => barker.say('poke');
  e.querySelectorAll<HTMLInputElement>('input').forEach(
    (i) =>
      (i.onchange = () => {
        settings.difficulty = i.value as Difficulty;
        save();
      }),
  );
  show(e);
  (e.querySelector('.go') as HTMLElement).onclick = () => {
    void unlock();
    start(settings.difficulty);
  };
  (e.querySelector('.opt') as HTMLElement).onclick = () => options(menuBack);
  (e.querySelector('.how') as HTMLElement).onclick = () => howto(menuBack);
}
const menuBack = () => menu();
function start(d: Difficulty, seed?: number) {
  battle?.dispose();
  barker.reset();
  battle = new Battle(world, audio, barker, MAPS[0], d, 0, { root: ui, portrait: face, thumbs, pause, view }, seed, params.has('auto'));
  const mine = battle;
  battle.onOver = (win, why) => {
    if (battle === mine) ended(win, why);
  };
  const scr = battle.hud!.root.querySelector('.screen')!;
  if (!scr.contains(face)) scr.prepend(face);
  show(null);
  state = 'play';
  view.focus();
  audio.music?.set('battle');
  setTimeout(() => void audio.announce('start'), 350);
  barker.sayIn('welcome', 2);
}
function pause() {
  if (state !== 'play') return;
  state = 'pause';
  audio.hush();
  audio.play('toggle', 0.6);
  const e = h(
    `<div class="sheet plate" role="dialog" aria-label="Paused"><h2>Paused</h2><p>The Colonel has gone for an oil change.</p><div class="row"><button class="go" type="button">Resume</button><button class="alt opt" type="button">Settings</button><button class="alt how" type="button">Controls</button><button class="alt re" type="button">Restart</button><button class="alt quit" type="button">Leave battle</button></div></div>`,
    'shade dim',
  );
  const back = () => {
    show(null);
    state = 'play';
    view.focus();
  };
  show(e, back);
  (e.querySelector('.go') as HTMLElement).onclick = back;
  const again = () => {
    state = 'play';
    pause();
  };
  (e.querySelector('.opt') as HTMLElement).onclick = () => options(again);
  (e.querySelector('.how') as HTMLElement).onclick = () => howto(again);
  (e.querySelector('.re') as HTMLElement).onclick = () => start(settings.difficulty);
  (e.querySelector('.quit') as HTMLElement).onclick = () => menu();
  (e.querySelector('.go') as HTMLElement).focus();
}
function ended(win: boolean, why: string) {
  state = 'end';
  audio.music?.set('menu');
  const s = battle.sim,
    a = s.stats[0],
    b = s.stats[1],
    r = (n: string, x: number, y: number) => `<tr><th>${n}</th><td class="a">${x}</td><td class="b">${y}</td></tr>`,
    t = `${Math.floor(s.time / 60)} min ${Math.floor(s.time % 60)} s`;
  const text = win
    ? why === 'captured'
      ? `Your robots walked into the enemy fort and refused to leave. It took ${t}.`
      : `The enemy fort is now a car park. It took ${t}.`
    : why === 'captured'
      ? `They stormed your headquarters after ${t}. The Colonel is hiding under a desk.`
      : `Your headquarters is a smoking hole. You held out for ${t}.`;
  const e = h(
    `<div class="sheet plate" role="dialog" aria-label="Battle report"><h2 class="${win ? 'good' : 'bad'}">${win ? 'Victory' : 'Defeat'}</h2><p>${text}</p><table class="tbl"><thead><tr><th></th><th class="a">Cobalt</th><th class="b">Crimson</th></tr></thead><tbody>${r('Zones captured', a.captured, b.captured)}${r('Units built', a.built, b.built)}${r('Units lost', a.lost, b.lost)}${r('Enemies destroyed', a.kills, b.kills)}${r('Vehicles hijacked', a.hijacked, b.hijacked)}</tbody></table><div class="row"><button class="go" type="button">Fight again</button><button class="alt quit" type="button">Main menu</button></div></div>`,
    'shade dim',
  );
  show(e, menu);
  (e.querySelector('.go') as HTMLElement).onclick = () => start(settings.difficulty);
  (e.querySelector('.quit') as HTMLElement).onclick = () => menu();
}
function options(back: () => void) {
  const sl = (k: 'master' | 'music' | 'sfx' | 'voice', n: string) =>
    `<label class="set"><span>${n}</span><input type="range" min="0" max="100" value="${Math.round(settings[k] * 100)}" data-k="${k}"><output>${Math.round(settings[k] * 100)}</output></label>`;
  const e = h(
    `<div class="sheet plate" role="dialog" aria-label="Settings"><h2>Settings</h2>${sl('master', 'Volume')}${sl('music', 'Music')}${sl('sfx', 'Effects')}${sl('voice', 'Voices')}<label class="set"><span>Graphics</span><select>${(['auto', 'ultra', 'high', 'medium', 'low'] as const).map((t) => `<option value="${t}"${settings.quality === t ? ' selected' : ''}>${t === 'auto' ? `Automatic (${tier})` : t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></label><p class="fine q" style="margin:4px 0 18px" hidden>Graphics changes apply after a reload. Reloading ends the current battle.</p><div class="row"><button class="go" type="button">Done</button><button class="alt rl" type="button" hidden>Reload now</button></div></div>`,
    'shade dim',
  );
  e.querySelectorAll<HTMLInputElement>('input').forEach(
    (i) =>
      (i.oninput = () => {
        const k = i.dataset.k as 'master';
        settings[k] = audio.mix[k] = +i.value / 100;
        i.nextElementSibling!.textContent = i.value;
        audio.applyMix();
        save();
      }),
  );
  const s = e.querySelector('select')!;
  s.onchange = () => {
    settings.quality = s.value as Tier;
    save();
    (e.querySelector('.q') as HTMLElement).hidden = false;
    (e.querySelector('.rl') as HTMLElement).hidden = false;
  };
  show(e, back);
  (e.querySelector('.rl') as HTMLElement).onclick = () => location.reload();
  (e.querySelector('.go') as HTMLElement).onclick = back;
}
function howto(back: () => void) {
  const touch = matchMedia('(pointer: coarse)').matches,
    K: [string, string][] = touch
      ? [
          ['Tap a robot', 'Select it. Double tap selects all of its kind.'],
          ['Hold and drag', 'Select a group. The Box button does the same.'],
          ['Tap the ground', 'Move, attack, capture or board, depending on what you tap.'],
          ['Drag', 'Move the camera'],
          ['Pinch and twist', 'Zoom and rotate'],
        ]
      : [
          ['Drag', 'Select a group. Double-click selects all of a kind.'],
          ['Right-click', 'Move, attack, capture, board or repair'],
          ['A, M', 'Attack-move, move'],
          ['D, R, S', 'Defend, retreat to repairs, stop'],
          ['G', 'Get out of the vehicle'],
          ['Q, Tab', 'Whole army, next idle unit'],
          ['Ctrl + 1 to 5', 'Save a control group. The number recalls it.'],
          ['Arrows, screen edge', 'Move the camera. Right-drag works too.'],
          ['Wheel, [ and ]', 'Zoom, rotate'],
          ['Space, H', 'Jump to the last event, jump home'],
        ];
  const e = h(
    `<div class="sheet plate" role="dialog" aria-label="How to play"><h2>How to play</h2><p>Send a robot to a flag and the whole territory is yours, factory included. More territory makes every factory work faster. Win by wrecking the enemy fort, or batter it below half and walk infantry in.</p><dl class="keys">${K.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl><div class="row"><button class="go" type="button">Got it</button></div></div>`,
    'shade dim',
  );
  show(e, back);
  (e.querySelector('.go') as HTMLElement).onclick = back;
}
void boot();
