/** Static unit, weapon and factory data. Pure data: imported by both the simulation and the renderer. */

export type ArmorClass = 'inf' | 'veh' | 'bld';
export type Projectile = 'bullet' | 'sniper' | 'rocket' | 'flame' | 'shell' | 'howitzer';

export interface Weapon {
  kind: Projectile;
  dmg: number;
  range: number;
  minRange?: number;
  /** Seconds between bursts. */
  cooldown: number;
  burst: number;
  burstDelay: number;
  /** Projectile speed (world units / s). 0 = instant hit. */
  speed: number;
  splash: number;
  accuracy: number;
  mult: Record<ArmorClass, number>;
  /** Chance per hit to kill the driver of a manned vehicle, scaled by the vehicle's exposure. */
  driverKill: number;
}

export type UnitId =
  'flea' | 'bolt' | 'sledge' | 'needle' | 'fuse' | 'scorch' | 'spanner' | 'hopper' | 'bruiser' | 'anvil' | 'thumper' | 'stinger' | 'howler';

export type UnitClass = 'infantry' | 'vehicle' | 'turret';

export interface UnitDef {
  id: UnitId;
  name: string;
  role: string;
  blurb: string;
  cls: UnitClass;
  hp: number;
  /** Flat damage removed from every hit. */
  armor: number;
  speed: number;
  /** Radians per second. */
  turn: number;
  radius: number;
  sight: number;
  weapon: Weapon | null;
  /** Seconds at 1x production speed. */
  buildTime: number;
  /** Units delivered per production cycle. */
  squad: number;
  /** AI strength estimate. */
  power: number;
  hasTurret: boolean;
  /** 0..1: how exposed the driver is. */
  exposure: number;
}

const inf = { cls: 'infantry' as const, hasTurret: false, exposure: 0, turn: 11 };
const veh = { cls: 'vehicle' as const, hasTurret: true };

export const UNITS: Record<UnitId, UnitDef> = {
  flea: {
    ...inf,
    id: 'flea',
    name: 'Flea',
    role: 'Scout',
    blurb: 'Fast, nosy, made of tin foil. Grabs flags before anyone notices.',
    hp: 55,
    armor: 0,
    speed: 7.4,
    radius: 0.5,
    sight: 18,
    buildTime: 20,
    squad: 2,
    power: 0.6,
    weapon: {
      kind: 'bullet',
      dmg: 6,
      range: 8.5,
      cooldown: 0.75,
      burst: 2,
      burstDelay: 0.1,
      speed: 0,
      splash: 0,
      accuracy: 0.8,
      mult: { inf: 1, veh: 0.35, bld: 0.2 },
      driverKill: 0.02,
    },
  },
  bolt: {
    ...inf,
    id: 'bolt',
    name: 'Bolt',
    role: 'Light infantry',
    blurb: 'Cheap, cheerful and delivered in threes.',
    hp: 95,
    armor: 1,
    speed: 4.9,
    radius: 0.55,
    sight: 15,
    buildTime: 25,
    squad: 3,
    power: 1,
    weapon: {
      kind: 'bullet',
      dmg: 9,
      range: 10,
      cooldown: 0.95,
      burst: 3,
      burstDelay: 0.09,
      speed: 0,
      splash: 0,
      accuracy: 0.78,
      mult: { inf: 1, veh: 0.4, bld: 0.25 },
      driverKill: 0.025,
    },
  },
  sledge: {
    ...inf,
    id: 'sledge',
    name: 'Sledge',
    role: 'Heavy assault',
    blurb: 'Walking boiler with a rotary gun. Does not do stairs.',
    hp: 260,
    armor: 4,
    speed: 3.3,
    radius: 0.72,
    sight: 14,
    buildTime: 42,
    squad: 2,
    power: 2.4,
    weapon: {
      kind: 'bullet',
      dmg: 10,
      range: 9.5,
      cooldown: 1.15,
      burst: 8,
      burstDelay: 0.07,
      speed: 0,
      splash: 0,
      accuracy: 0.66,
      mult: { inf: 1.1, veh: 0.5, bld: 0.35 },
      driverKill: 0.012,
    },
  },
  needle: {
    ...inf,
    id: 'needle',
    name: 'Needle',
    role: 'Sniper',
    blurb: 'Evicts drivers from their vehicles. Very politely.',
    hp: 75,
    armor: 0,
    speed: 4.4,
    radius: 0.55,
    sight: 22,
    buildTime: 36,
    squad: 1,
    power: 1.8,
    weapon: {
      kind: 'sniper',
      dmg: 78,
      range: 19,
      cooldown: 2.5,
      burst: 1,
      burstDelay: 0,
      speed: 0,
      splash: 0,
      accuracy: 0.95,
      mult: { inf: 1.15, veh: 0.18, bld: 0.05 },
      driverKill: 0.55,
    },
  },
  fuse: {
    ...inf,
    id: 'fuse',
    name: 'Fuse',
    role: 'Rocketeer',
    blurb: 'Tank problem? Fuse solution. Stand back.',
    hp: 110,
    armor: 1,
    speed: 4.0,
    radius: 0.6,
    sight: 16,
    buildTime: 40,
    squad: 2,
    power: 2,
    weapon: {
      kind: 'rocket',
      dmg: 58,
      range: 13.5,
      cooldown: 2.7,
      burst: 1,
      burstDelay: 0,
      speed: 17,
      splash: 1.6,
      accuracy: 1,
      mult: { inf: 0.45, veh: 1.35, bld: 1.2 },
      driverKill: 0.03,
    },
  },
  scorch: {
    ...inf,
    id: 'scorch',
    name: 'Scorch',
    role: 'Flamethrower',
    blurb: 'Everyone invited to the barbecue. Nobody leaves.',
    hp: 190,
    armor: 3,
    speed: 4.2,
    radius: 0.62,
    sight: 12,
    buildTime: 38,
    squad: 2,
    power: 2,
    weapon: {
      kind: 'flame',
      dmg: 9,
      range: 5.6,
      cooldown: 0.12,
      burst: 1,
      burstDelay: 0,
      speed: 0,
      splash: 1.5,
      accuracy: 1,
      mult: { inf: 1.05, veh: 0.55, bld: 0.8 },
      driverKill: 0.006,
    },
  },
  spanner: {
    ...inf,
    id: 'spanner',
    name: 'Spanner',
    role: 'Engineer',
    blurb: "Fixes tanks, bridges and other people's mistakes.",
    hp: 110,
    armor: 1,
    speed: 4.6,
    radius: 0.58,
    sight: 14,
    buildTime: 28,
    squad: 1,
    power: 0.4,
    weapon: {
      kind: 'bullet',
      dmg: 7,
      range: 7,
      cooldown: 1.1,
      burst: 1,
      burstDelay: 0,
      speed: 0,
      splash: 0,
      accuracy: 0.8,
      mult: { inf: 1, veh: 0.3, bld: 0.2 },
      driverKill: 0.01,
    },
  },
  hopper: {
    ...veh,
    id: 'hopper',
    name: 'Hopper',
    role: 'Light armour',
    blurb: 'Four wheels, one gun, zero brakes.',
    hp: 240,
    armor: 3,
    speed: 9.2,
    turn: 3.6,
    radius: 1.15,
    sight: 18,
    buildTime: 36,
    squad: 1,
    power: 2,
    exposure: 1,
    weapon: {
      kind: 'bullet',
      dmg: 11,
      range: 11,
      cooldown: 0.7,
      burst: 5,
      burstDelay: 0.07,
      speed: 0,
      splash: 0,
      accuracy: 0.72,
      mult: { inf: 1.1, veh: 0.55, bld: 0.3 },
      driverKill: 0.015,
    },
  },
  bruiser: {
    ...veh,
    id: 'bruiser',
    name: 'Bruiser',
    role: 'Battle tank',
    blurb: 'The answer to most questions, at 90 millimetres.',
    hp: 560,
    armor: 7,
    speed: 5.2,
    turn: 2.1,
    radius: 1.5,
    sight: 16,
    buildTime: 60,
    squad: 1,
    power: 4.4,
    exposure: 0.55,
    weapon: {
      kind: 'shell',
      dmg: 72,
      range: 13,
      cooldown: 2.2,
      burst: 1,
      burstDelay: 0,
      speed: 42,
      splash: 1.7,
      accuracy: 1,
      mult: { inf: 0.6, veh: 1, bld: 1 },
      driverKill: 0.02,
    },
  },
  anvil: {
    ...veh,
    id: 'anvil',
    name: 'Anvil',
    role: 'Heavy tank',
    blurb: 'Twin cannons. Handles like a building, hits like one too.',
    hp: 1150,
    armor: 12,
    speed: 3.3,
    turn: 1.35,
    radius: 1.85,
    sight: 16,
    buildTime: 95,
    squad: 1,
    power: 8,
    exposure: 0.3,
    weapon: {
      kind: 'shell',
      dmg: 82,
      range: 13.5,
      cooldown: 2.6,
      burst: 2,
      burstDelay: 0.22,
      speed: 42,
      splash: 2,
      accuracy: 1,
      mult: { inf: 0.65, veh: 1.05, bld: 1.1 },
      driverKill: 0.02,
    },
  },
  thumper: {
    ...veh,
    id: 'thumper',
    name: 'Thumper',
    role: 'Artillery',
    blurb: 'Redecorates the next valley over.',
    hp: 330,
    armor: 4,
    speed: 3.9,
    turn: 1.7,
    radius: 1.5,
    sight: 14,
    buildTime: 75,
    squad: 1,
    power: 5,
    exposure: 0.5,
    weapon: {
      kind: 'howitzer',
      dmg: 125,
      range: 27,
      minRange: 9,
      cooldown: 5.2,
      burst: 1,
      burstDelay: 0,
      speed: 17,
      splash: 3.6,
      accuracy: 0.8,
      mult: { inf: 1, veh: 0.85, bld: 1.35 },
      driverKill: 0.03,
    },
  },
  stinger: {
    id: 'stinger',
    name: 'Stinger',
    role: 'Gatling turret',
    blurb: 'Bolted down and furious about it.',
    cls: 'turret',
    hasTurret: true,
    hp: 420,
    armor: 5,
    speed: 0,
    turn: 5,
    radius: 1.2,
    sight: 17,
    buildTime: 42,
    squad: 1,
    power: 3,
    exposure: 0.7,
    weapon: {
      kind: 'bullet',
      dmg: 11,
      range: 13.5,
      cooldown: 0.85,
      burst: 8,
      burstDelay: 0.055,
      speed: 0,
      splash: 0,
      accuracy: 0.74,
      mult: { inf: 1.1, veh: 0.5, bld: 0.3 },
      driverKill: 0.012,
    },
  },
  howler: {
    id: 'howler',
    name: 'Howler',
    role: 'Cannon turret',
    blurb: 'Says one word. It is a loud word.',
    cls: 'turret',
    hasTurret: true,
    hp: 620,
    armor: 8,
    speed: 0,
    turn: 2.6,
    radius: 1.35,
    sight: 18,
    buildTime: 56,
    squad: 1,
    power: 4.5,
    exposure: 0.5,
    weapon: {
      kind: 'shell',
      dmg: 85,
      range: 16,
      cooldown: 2.4,
      burst: 1,
      burstDelay: 0,
      speed: 46,
      splash: 1.8,
      accuracy: 1,
      mult: { inf: 0.6, veh: 1.1, bld: 1 },
      driverKill: 0.02,
    },
  },
};

export const UNIT_IDS = Object.keys(UNITS) as UnitId[];

/** Guns mounted on the fort towers. */
export const FORT_GUN: Weapon = {
  kind: 'shell',
  dmg: 58,
  range: 17.5,
  cooldown: 1.45,
  burst: 1,
  burstDelay: 0,
  speed: 40,
  splash: 1.6,
  accuracy: 1,
  mult: { inf: 0.8, veh: 1, bld: 1 },
  driverKill: 0.02,
};

export type BuildingKind = 'fort' | 'robot' | 'vehicle' | 'heavy' | 'repair';

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  hp: number;
  armor: number;
  /** Half extents of the footprint in the building's local frame (width, depth). */
  hw: number;
  hd: number;
  /** product -> required factory level */
  products: Partial<Record<UnitId, number>>;
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  fort: {
    kind: 'fort',
    name: 'Headquarters',
    hp: 5200,
    armor: 10,
    hw: 5.6,
    hd: 4.8,
    products: { flea: 1, bolt: 1, sledge: 2, spanner: 1 },
  },
  robot: {
    kind: 'robot',
    name: 'Robot Factory',
    hp: 1500,
    armor: 7,
    hw: 3.4,
    hd: 3,
    products: { flea: 1, bolt: 1, scorch: 1, spanner: 1, sledge: 2, fuse: 2, needle: 3 },
  },
  vehicle: {
    kind: 'vehicle',
    name: 'Vehicle Factory',
    hp: 1700,
    armor: 8,
    hw: 3.8,
    hd: 3.2,
    products: { hopper: 1, bruiser: 2, anvil: 3 },
  },
  heavy: {
    kind: 'heavy',
    name: 'Heavy Weapons Plant',
    hp: 1800,
    armor: 8,
    hw: 3.8,
    hd: 3.2,
    products: { stinger: 1, howler: 1, thumper: 2, anvil: 3 },
  },
  repair: { kind: 'repair', name: 'Repair Centre', hp: 1300, armor: 6, hw: 2.4, hd: 2.2, products: {} },
};

export const DEFAULT_PRODUCT: Partial<Record<BuildingKind, UnitId>> = { fort: 'bolt', robot: 'bolt', vehicle: 'hopper', heavy: 'stinger' };

export const POP_CAP = 50;
/** Production speed multiplier for a given share (0..1) of all territories. */
export const productionSpeed = (share: number) => 0.65 + share * 1.25;
