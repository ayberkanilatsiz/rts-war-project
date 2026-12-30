import type { BuildingKind, UnitId, Weapon } from '../data/units';

export type Team = 0 | 1;
export const NEUTRAL = -1;

export type OrderType = 'move' | 'attackMove' | 'attack' | 'board' | 'repair' | 'hold' | 'retreat' | 'capture';

export interface Order {
  type: OrderType;
  x: number;
  z: number;
  /** Entity id for attack / board / repair, zone index for capture. */
  target?: number;
  group?: number;
}

export interface Unit {
  kind: 'unit';
  id: number;
  type: UnitId;
  team: number;
  x: number;
  z: number;
  px: number;
  pz: number;
  dir: number;
  pdir: number;
  aim: number;
  paim: number;
  hp: number;
  maxHp: number;
  /** Robot type driving this vehicle / turret, or null when abandoned. */
  crew: UnitId | null;
  order: Order | null;
  queue: Order[];
  path: [number, number][] | null;
  pathI: number;
  pathWait: boolean;
  target: number;
  cooldown: number;
  burstLeft: number;
  burstT: number;
  scanT: number;
  /** Position to return to after chasing. */
  homeX: number;
  homeZ: number;
  speedNow: number;
  stuckT: number;
  stuckN: number;
  lastX: number;
  lastZ: number;
  lastHit: number;
  lastFire: number;
  healT: number;
  burning: number;
  repairing: number;
  dead: boolean;
  zone: number;
  bornT: number;
  /** Until this time the unit takes no initiative of its own; an empty vehicle is not boarded unasked. */
  calm: number;
  kills: number;
}

export interface Building {
  kind: 'building';
  id: number;
  type: BuildingKind;
  zone: number;
  team: number;
  x: number;
  z: number;
  dir: number;
  hp: number;
  maxHp: number;
  level: number;
  product: UnitId | null;
  progress: number;
  blocked: boolean;
  exitX: number;
  exitZ: number;
  /** Repair pad centre (repair centres only). */ padX: number;
  padZ: number;
  rallyX: number;
  rallyZ: number;
  customRally: boolean;
  dead: boolean;
  lastHit: number;
  /** Fort guns. */
  guns: { x: number; z: number; aim: number; cooldown: number; target: number }[];
  occupy: number;
  occupyTeam: number;
}

/** Bridges and rubble walls. */
export interface Structure {
  kind: 'structure';
  id: number;
  type: 'bridge' | 'barricade';
  x: number;
  z: number;
  dir: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  team: number;
  cells: number[];
  index: number;
  lastHit: number;
}

export type Entity = Unit | Building | Structure;

export interface Zone {
  id: number;
  name: string;
  owner: number;
  hq: number;
  x: number;
  z: number;
  progress: number;
  capTeam: number;
  contested: boolean;
  building: number;
  pads: { x: number; z: number; unit: number }[];
  neighbours: number[];
}

export interface Projectile {
  id: number;
  kind: 'rocket' | 'shell' | 'howitzer';
  team: number;
  weapon: Weapon;
  owner: number;
  x: number;
  z: number;
  y: number;
  px: number;
  pz: number;
  py: number;
  sx: number;
  sz: number;
  sy: number;
  tx: number;
  tz: number;
  target: number;
  t: number;
  dur: number;
  dead: boolean;
}

export type SimEvent =
  | {
      t: 'fire';
      id: number;
      weapon: Weapon['kind'];
      x: number;
      z: number;
      tx: number;
      tz: number;
      hit: boolean;
      gun?: number;
      barrel: number;
    }
  | { t: 'impact'; weapon: Weapon['kind']; x: number; z: number; splash: number; surface: 'ground' | 'metal' | 'water' }
  | { t: 'death'; id: number; utype: UnitId; team: number; x: number; z: number; dir: number; by: number }
  | { t: 'driverKilled'; id: number; x: number; z: number; by: number; team: number }
  | { t: 'boarded'; id: number; team: number; utype: UnitId; x: number; z: number }
  | { t: 'ejected'; id: number; team: number; x: number; z: number }
  | { t: 'captured'; zone: number; team: number; from: number }
  | { t: 'produced'; building: number; team: number; utype: UnitId; id: number }
  | { t: 'attacked'; id: number; team: number; x: number; z: number; what: 'unit' | 'building' | 'fort' }
  | { t: 'buildingDown'; id: number; btype: BuildingKind; team: number; x: number; z: number }
  | { t: 'buildingUp'; id: number; team: number }
  | { t: 'structureDown'; id: number; stype: 'bridge' | 'barricade'; x: number; z: number }
  | { t: 'structureUp'; id: number; stype: 'bridge' | 'barricade'; x: number; z: number }
  | { t: 'repair'; id: number; target: number; x: number; z: number }
  | { t: 'popcap'; team: number }
  | { t: 'badOrder'; team: number; reason: string }
  | { t: 'aiAttack'; team: number; zone: number }
  | { t: 'fortOccupied'; team: number; by: number }
  | { t: 'over'; winner: number; reason: 'destroyed' | 'captured' };

export type Command =
  | { c: 'order'; team: number; ids: number[]; order: OrderType; x: number; z: number; target?: number; queue?: boolean }
  | { c: 'stop'; team: number; ids: number[] }
  | { c: 'eject'; team: number; ids: number[] }
  | { c: 'product'; team: number; building: number; product: UnitId }
  | { c: 'rally'; team: number; building: number; x: number; z: number };

export type Difficulty = 'easy' | 'normal' | 'hard';
