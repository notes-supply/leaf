import { HOME_ROWS, standRow } from "../hex.ts";
import type { Catalog } from "./catalog.ts";
import { type FigureId, figureIn } from "./figures.ts";
import type { FinishedId } from "./items.ts";
import { type CallingId, traitDraw } from "./traits.ts";

export const ROLES: Readonly<Record<CallingId, string>> = {
  bulwark: "Tank",
  fang: "Fighter",
  slinger: "Ranged",
  sage: "Caster",
  mender: "Healer",
  sneak: "Assassin",
  chorus: "Support",
};

const ROW_NAMES = ["front row", "second row", "third row", "back row"] as const;
export function placeOf(cat: Catalog, id: FigureId): string {
  const { calling, range } = figureIn(cat, id);
  return calling === "sneak" ? "leaps to the enemy back row" : (ROW_NAMES[standRow(range)] ?? "");
}

export function zoneOf(cat: Catalog, id: FigureId): readonly number[] {
  const f = cat.figures[id];
  if (!f || f.calling === "sneak") return [];
  return standRow(f.range) < HOME_ROWS / 2 ? [0, 1] : [2, 3];
}

export function drawName(draw: number): string | null {
  if (draw === 0) return null;
  if (draw < 0) return draw === -1 ? "Avoids fire" : `Avoids fire ×${-draw}`;
  return draw === 1 ? "Draws fire" : `Draws fire ×${draw}`;
}
export const drawReach = (draw: number): string =>
  `${Math.abs(draw)} ${Math.abs(draw) === 1 ? "hex" : "hexes"} ${draw > 0 ? "nearer" : "further"}`;
export const drawTip = (draw: number): string =>
  `Enemies pick their target as if this figure stood ${drawReach(draw)}.`;

export function roleLine(cat: Catalog, id: FigureId): string {
  const { calling } = figureIn(cat, id);
  const draw = drawName(traitDraw(calling));
  return [ROLES[calling], placeOf(cat, id), ...(draw ? [draw.toLowerCase()] : [])].join(" · ");
}

export type Three = readonly [FinishedId, FinishedId, FinishedId];

export const GOOD_WITH: Readonly<Record<FigureId, Three>> = {
  barrowgnome: ["hoard", "hollowlog", "lichen"],
  slug: ["hoard", "hollowlog", "hedgehog"],
  glorp: ["hoard", "hollowlog", "lichen"],
  rock: ["hedgehog", "hoard", "hollowlog"],
  crab40: ["hedgehog", "hoard", "hollowlog"],
  greg: ["hoard", "hollowlog", "lichen"],
  clutch: ["hoard", "hollowlog", "lichen"],
  dibs: ["hoard", "hollowlog", "hedgehog"],
  flop: ["hoard", "hollowlog", "hedgehog"],
  emberkit: ["conker", "honeycake", "wasptail"],
  crab7: ["conker", "honeycake", "wasptail"],
  jay: ["wasptail", "honeycake", "conker"],
  badger: ["conker", "honeycake", "wasptail"],
  munch: ["conker", "honeycake", "wasptail"],
  whitefox: ["mothlantern", "honeycake", "glowthorn"],
  leetanns: ["conker", "honeycake", "lichen"],
  worm: ["honeycake", "conker", "wasptail"],
  fogowl: ["honeycake", "wasptail", "conker"],
  bushgnome: ["honeycake", "lichen", "hollowlog"],
  hearthcat: ["honeycake", "conker", "lichen"],
  crab8: ["honeycake", "conker", "wasptail"],
  jet: ["honeycake", "conker", "wasptail"],
  finch: ["wasptail", "honeycake", "hummingbird"],
  chickaree: ["wasptail", "mothlantern", "conker"],
  crab12: ["wasptail", "mothlantern", "conker"],
  drizzlefrog: ["wasptail", "mothlantern", "honeycake"],
  heron: ["wasptail", "mothlantern", "conker"],
  peep: ["wasptail", "mothlantern", "conker"],
  larp: ["wasptail", "hummingbird", "mothlantern"],
  ace: ["wasptail", "mothlantern", "conker"],
  unc: ["wasptail", "honeycake", "mothlantern"],
  moth: ["mothlantern", "glowthorn", "lichen"],
  lanterngnome: ["fairyring", "mothlantern", "glowthorn"],
  leafling: ["stewpot", "lichen", "glowthorn"],
  cindernewt: ["glowthorn", "lichen", "stewpot"],
  flurry: ["mothlantern", "glowthorn", "fairyring"],
  "banner-1": ["fairyring", "mothlantern", "glowthorn"],
  mossmote: ["stewpot", "glowthorn", "mothlantern"],
  kettle: ["stewpot", "glowthorn", "lichen"],
  crab23: ["stewpot", "glowthorn", "lichen"],
  apothecary: ["glowthorn", "stewpot", "mothlantern"],
  yule: ["mothlantern", "stewpot", "fairyring"],
  crab31: ["stewpot", "mothlantern", "lichen"],
  commodore: ["fairyring", "mothlantern", "stewpot"],
  pomp: ["mothlantern", "stewpot", "lichen"],
  bhlue: ["stewpot", "mothlantern", "lichen"],
  vi: ["mothlantern", "stewpot", "lichen"],
  seqwawa: ["fairyring", "stewpot", "lichen"],
  firstlight: ["fairyring", "mothlantern", "glowthorn"],
  caller: ["mothlantern", "stewpot", "fairyring"],
  lunamoth: ["stewpot", "mothlantern", "fairyring"],
  fallenangel: ["honeycake", "conker", "lichen"],
  nightcoat: ["honeycake", "conker", "wasptail"],
  longshot: ["wasptail", "mothlantern", "conker"],
  banker: ["hoard", "hollowlog", "hedgehog"],
  suit: ["hoard", "hollowlog", "hedgehog"],
  flowers: ["mothlantern", "glowthorn", "lichen"],
  suspenders: ["wasptail", "mothlantern", "glowthorn"],
  lastlight: ["honeycake", "conker", "hollowlog"],
  paws: ["conker", "honeycake", "wasptail"],
  oracle: ["stewpot", "mothlantern", "lichen"],
  fieldkit: ["stewpot", "glowthorn", "lichen"],
  sergeant: ["hoard", "hollowlog", "hedgehog"],
  violet: ["honeycake", "conker", "wasptail"],
  redcoat: ["wasptail", "conker", "mothlantern"],
  stripes: ["mothlantern", "stewpot", "lichen"],
  sketch: ["glowthorn", "lichen", "mothlantern"],
  ranger: ["wasptail", "mothlantern", "conker"],
  hamster: ["honeycake", "conker", "lichen"],
  cape: ["hoard", "hollowlog", "lichen"],
  star: ["mothlantern", "glowthorn", "fairyring"],
  ribbon: ["stewpot", "mothlantern", "lichen"],
  knight: ["hedgehog", "hoard", "hollowlog"],
};
