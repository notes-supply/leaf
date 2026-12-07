/**
 * Guild Town's gate on the capital's square (`docs/COUNTRY.md` 1): the capital's hall (the town's
 * `hall`, `packages/land`'s `TOWN`), its door open and the light of the place coming out. It is the way
 * between the country and Guild Town both ways: somebody who leaves the town by its gate arrives
 * on the square just in front of it, and walking on into its doorway takes them back to the town,
 * inside the gate. The hall itself is solid, as every town thing's foot is.
 *
 * The hall is drawn as the Works' building (`art/country/sprites.ts`), and a press on it is the Works
 * (the owner's call, 12-07); a press on the signpost beside it says where the homes are
 * (`square-press.ts`). Every other thing of the square is scenery: a press there is on the ground.
 */
import type { Place } from "@sequoia-leaf/factory";
import { type Region, TOWN } from "@sequoia-leaf/land";

import { fromCountry } from "../origin.ts";

/** Pixels of the art to a tile. */
const PX = 16;
/** How far in front of the door somebody come out of the town stands, in pixels: a tile and a half. */
const STAND = 24;
/** The doorway: as wide each way of the door's middle, and as deep in front of it, in pixels. */
const DOORWAY = { half: 8, deep: 6 } as const;
/** How near the door you are at the gate, in pixels: two tiles and a half. */
const AT_GATE = 40;

/** Guild Town's gate, in the page's places: the middle of the hall's door at its foot, and where somebody come out of the town stands. */
export interface TownGate {
  readonly door: Place;
  readonly stand: Place;
}

/** Guild Town's gate on the square, in the page's places; null where the plan has no capital. */
export function townGate(region: Region): TownGate | null {
  const capital = region.layout.towns.find((t) => t.id === 0);
  const hall = TOWN.props.find((p) => p.is === "hall");
  if (capital === undefined || hall === undefined) return null;
  const door = fromCountry(Math.round((capital.x + hall.x) * PX), Math.round((capital.y + hall.y) * PX));
  return { door, stand: { x: door.x, y: door.y + STAND } };
}

/** Whether a place is in the doorway: right in front of the door, where walking on goes in. */
export const inDoorway = (g: TownGate, p: Place): boolean =>
  Math.abs(p.x - g.door.x) <= DOORWAY.half && p.y >= g.door.y && p.y < g.door.y + DOORWAY.deep;

/** What a press on the square may open: the Works (the hall) or the signpost. */
export type SquareThing = "works" | "signpost";

/** Each thing's picture round its foot, in pixels (`art/country/sprites.ts`, outlined): the hall the Works' depot, 54 by 66; the signpost, 22 by 28. */
const PICTURES: readonly {
  readonly is: "hall" | "sign";
  readonly thing: SquareThing;
  readonly half: number;
  readonly up: number;
}[] = [
  { is: "hall", thing: "works", half: 27, up: 65 },
  { is: "sign", thing: "signpost", half: 11, up: 27 },
];

/** A box in the page's places. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A thing of the capital's square's picture, as a box in the page's places; null where the plan has no capital. */
export function squareThingBox(region: Region, thing: SquareThing): Box | null {
  const capital = region.layout.towns.find((t) => t.id === 0);
  const pic = PICTURES.find((p) => p.thing === thing);
  const prop = pic === undefined ? undefined : TOWN.props.find((q) => q.is === pic.is);
  if (capital === undefined || pic === undefined || prop === undefined) return null;
  const foot = fromCountry(Math.round((capital.x + prop.x) * PX), Math.round((capital.y + prop.y) * PX));
  return { x: foot.x - pic.half, y: foot.y - pic.up, w: pic.half * 2 + 1, h: pic.up };
}

/** The thing of the capital's square whose picture a place (the page's) is on, or null: on its picture, never below its foot. */
export function squareThingAt(region: Region, p: Place): SquareThing | null {
  for (const { thing } of PICTURES) {
    const b = squareThingBox(region, thing);
    if (b !== null && p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h) return thing;
  }
  return null;
}

/** Whether a place is at the gate: in front of the door, within a couple of tiles. */
export const atTownGate = (g: TownGate, p: Place): boolean =>
  p.y >= g.door.y && Math.hypot(p.x - g.door.x, p.y - g.door.y) <= AT_GATE;
