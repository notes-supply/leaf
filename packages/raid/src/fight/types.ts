import type { BoonId } from "../content/boons.ts";
import type { Catalog } from "../content/catalog.ts";
import type { Shape, Stars, UnitKind } from "../content/figures.ts";
import type { ItemId } from "../content/items.ts";
import type { Era } from "../content/releases.ts";
import type { FightRules } from "../content/rules.ts";
import type { TraitId } from "../content/traits.ts";
import type { RuleId } from "../content/wilds.ts";
import type { Side } from "../hex.ts";
import type { Party } from "../party.ts";
import type { Hooked } from "./hooks.ts";

export type DamageKind = "physical" | "magic" | "true";
export type DamageSource = "attack" | "ability" | "burn" | "thorns" | "item" | "dusk";
export type HealSource = "ability" | "regrow" | "burrow" | "item" | "leech" | "card";
export type StatusId =
  "burn" | "stun" | "slow" | "shield" | "taunt" | "hidden" | "haste" | "braced" | "cracked" | "firewall" | "sundered";
export const SUITS = ["spades", "hearts", "diamonds", "clubs"] as const;
export type Suit = (typeof SUITS)[number];
export const GEAR = ["axe", "pickaxe", "rod", "scythe"] as const;
export type Gear = (typeof GEAR)[number];
export type Deals = "plain" | "aces";
export type FightResult = "win" | "loss" | "draw";
export type LeapWhy = "sneak" | "ability" | "knocked" | "dash" | "pull";
export type ZoneKind = "slime" | "puddle" | "dust" | "ice" | "snow";
export type Form = "plain" | "true";
export const RISE_WHYS = ["wind", "graid", "seqwawa"] as const;
export type RiseWhy = (typeof RISE_WHYS)[number];

export interface FightSetup {
  seed: number;
  // The era it was locked in (`releases.ts`): it is played by that era's catalogue for ever.
  era: Era;
  sides: [Party, Party];
  // It is played by these numbers for ever, and never by which rules set them.
  rules?: Partial<FightRules>;
  // The Wilds' rules in force in its room, for what the page says and draws of the fight; the fight never reads them.
  named?: RuleId[];
}

export interface Unit {
  readonly id: number;
  readonly side: Side;
  readonly kind: UnitKind;
  readonly stars: Stars;
  readonly name: string;
  readonly summoned: boolean;
  readonly owner: number;
  readonly items: readonly ItemId[];
  readonly seat: number;
  cell: number;
  alive: boolean;

  readonly grown: number;
  maxHp: number;
  hp: number;
  shield: number;
  attack: number;
  attack0: number;
  speed: number;
  range: number;
  draw: number;
  armour: number;
  ward: number;
  power: number;
  mana: number;
  manaFull: number;
  crit: number;
  slip: number;

  cool: number;
  busyUntil: number;
  target: number;
  incoming: number;
  waitFrom: number;
  attacks: number;
  rooted: boolean;
  steady: boolean;
  form: Form;
  manaRate: number;
  rises: boolean;
  fellAt: number;
  fallNo: number;
  downs: number;

  stunUntil: number;
  slowUntil: number;
  slowBy: number;
  burnUntil: number;
  burnBy: number;
  burnFrom: number;
  burnDamp: number;
  shields: ShieldGrant[];
  tauntUntil: number;
  tauntBy: number;
  hiddenUntil: number;
  hasteUntil: number;
  hasteBy: number;
  bracedUntil: number;
  bracedBy: number;
  stub: number;
  pool: number;

  leaps: boolean;
  ember: number;
  quicken: number;
  quickMost: number;
  quick: number;
  focusBy: number;
  focusMost: number;
  focusOn: number;
  focus: number;
  manaMore: number;
  mending: number;
  overheal: number;
  overhealFor: number;
  sneakHits: number;
  sneakBy: number;
  digs: boolean;
  digHeal: number;
  digLess: number;
  digFor: number;
  regrow: number;
  crack: number;
  crackMost: number;

  thorns: number;
  called: boolean;
  cracked: number;
  gifts: { at: number; n: number }[];
  calledLast: number;
  deals: Deals;
  turn: number;
  walledUntil: number;
  walledBy: number;
  wallLife: number;
  wallBy: number;
  wallAt: number;
  sunderedUntil: number;
  sundered: number;

  pierce: number;
  twice: number;
  prickle: number;
  clip: number;
  leech: number;
  powerGrow: number;
  castShield: number;
  castShieldFor: number;
  serveEvery: number;
  serveHeal: number;
  noHard: boolean;
  stunCut: number;
  logUnder: number;
  logShield: number;
  logFor: number;

  dealt: number;
  taken: number;
  healed: number;
  casts: number;
  castAt: number;
}

export interface Zone {
  readonly id: number;
  readonly side: Side;
  readonly kind: ZoneKind;
  readonly slow: number;
  readonly damage: number;
}

export interface Pool {
  left: number;
  readonly ids: readonly number[];
  back: number;
  readonly wait: number;
}

export interface Pending {
  at: number;
  land: () => void;
}

export interface Fight {
  readonly seed: number;
  readonly cat: Catalog;
  rng: number;
  tick: number;
  units: Unit[];
  taken: number[];
  zones: (Zone | null)[];
  standing: [number, number];
  falls: number;
  over: boolean;
  result: FightResult | null;
  opening: FightEvent[];
  traits: [Partial<Record<TraitId, number>>, Partial<Record<TraitId, number>>];
  dusk: number;
  readonly wilds: FightRules;

  out: FightEvent[];
  pending: Pending[];
  boons: [readonly BoonId[], readonly BoonId[]];
  might: [number, number];
  pools: Pool[];
  wind: [boolean, boolean];
  readonly burning: { readonly lasts: number; readonly damp: number };
  readonly hooks: Hooked;
}

export interface ShieldGrant {
  left: number;
  readonly until: number;
}

export type FightEvent =
  | { t: "move"; id: number; from: number; to: number; ticks: number }
  | { t: "leap"; id: number; from: number; to: number; why: LeapWhy }
  | { t: "swing"; id: number; target: number }
  | {
      t: "shot";
      id: number;
      target: number;
      from: number;
      to: number;
      ticks: number;
      what: "attack" | "ability";
      card?: Suit;
    }
  | {
      t: "hit";
      id: number;
      by: number;
      amount: number;
      soaked: number;
      lost: number;
      before: number;
      kind: DamageKind;
      source: DamageSource;
      hard: boolean;
      hp: number;
      shield: number;
    }
  | { t: "block"; id: number; by: number }
  | { t: "drain"; id: number; by: number; amount: number }
  | { t: "slip"; id: number; by: number }
  | {
      t: "cast";
      id: number;
      kind: UnitKind;
      name: string;
      shape: Shape;
      cells: number[];
      targets: number[];
      ticks: number;
      pulses?: number;
      every?: number;
      tool?: Gear;
    }
  | { t: "heal"; id: number; by: number; amount: number; source: HealSource; hp: number }
  | { t: "shield"; id: number; by: number; amount: number; shield: number; ticks: number }
  | { t: "status"; id: number; status: StatusId; on: boolean; ticks: number; amount: number; by: number }
  | { t: "zone"; id: number; side: Side; kind: ZoneKind; cells: number[]; ticks: number; on: boolean }
  | { t: "telegraph"; id: number; cells: number[]; ticks: number }
  | { t: "boost"; id: number; by: number; stat: "attack"; amount: number }
  | { t: "fall"; id: number; by: number; cell: number; back?: number }
  | { t: "rise"; id: number; hp: number; why: RiseWhy; form: Form; cell: number }
  | { t: "summon"; id: number; by: number; kind: UnitKind; cell: number; side: Side }
  | { t: "trait"; side: Side; trait: TraitId; step: number; ids: number[] }
  | { t: "pool"; group: number; ids: number[]; left: number; on: boolean }
  | { t: "item"; id: number; item: ItemId }
  | { t: "dusk"; n: number }
  | { t: "wane"; by: number; rises: number; most: number }
  | { t: "end"; result: FightResult; tick: number; standing: [number, number] };

export interface Tally {
  id: number;
  side: Side;
  kind: UnitKind;
  stars: Stars;
  summoned: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  dealt: number;
  taken: number;
  healed: number;
  casts: number;
}
export interface FightSummary {
  result: FightResult;
  ticks: number;
  seconds: number;
  standing: [number, number];
  dusk: boolean;
  units: Tally[];
}
