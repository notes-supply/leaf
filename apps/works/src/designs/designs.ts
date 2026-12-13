/**
 * A member's designs as the page says them (the rules' `designs.ts`, `boxes.ts`): a block of their yard
 * saved and measured once, which a Factory (the rules' box, 3 by 3 tiles) then does. No design has a
 * typed name: it is named by what it makes and how fast, from its measurement, with its number only to
 * tell two alike apart. Worked out from the yard alone; `ui/designs.ts` draws the list, `tools.ts` saves,
 * forgets and places.
 *
 * Dark until the rules unlock the Factory in the dock (`open.kinds`): `?designs` lights it for review
 * meanwhile, on the page's own address or the Town's, where the rules already let the yard keep designs
 * (`open.designs`).
 */
import {
  BOX,
  boxDesignAt,
  boxesOf,
  boxWhy,
  clockAt,
  type Design,
  designOf,
  designPrice,
  designReading,
  drawAt,
  holderOf,
  isMeasuring,
  type Item,
  ITEM_INFO,
  POWER,
  type Yard,
} from "@sequoia-leaf/factory";
import { aMinute, num } from "@sequoia-leaf/kit/say.ts";
import { reviewed } from "@sequoia-leaf/kit/shell.ts";

/** Whether designs and Factories are offered on this page: the rules let this yard keep designs, and its dock has the Factory or the page is lit for review. */
export const designsLit = (y: Yard): boolean =>
  y.open.designs !== null && ((y.open.kinds[BOX] ?? 0) > 0 || reviewed("designs"));

/** A member's designs: their home's, wherever they build. */
export const designsOf = (y: Yard): readonly Design[] => (y.home ?? y).designs;

const many = (item: Item): string => ITEM_INFO[item]?.many ?? "";
/** Things in words, the first with a capital: "Coils and bulbs". */
function listed(items: readonly Item[]): string {
  const words = items.map(many);
  const last = words.pop() ?? "";
  const all = words.length === 0 ? last : `${words.join(", ")} and ${last}`;
  return all.charAt(0).toUpperCase() + all.slice(1);
}

/** A design's name by what it makes a minute alone: "Gears, 30 a minute"; "Coils and bulbs, 2,700 a minute each"; each with its own number where they differ. */
function madeName(d: Design): string {
  const { outs } = designReading(d);
  const [first] = outs;
  if (!first) return "Nothing";
  if (outs.every((o) => o.a === first.a))
    return `${listed(outs.map((o) => o.item))}, ${aMinute(first.a)}${outs.length > 1 ? " each" : ""}`;
  // Each at its own pace: "Coils 2,700 a minute, bulbs 1,350 a minute".
  const said = outs.map((o) => `${many(o.item)} ${aMinute(o.a)}`).join(", ");
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
}

/** A design's name: what it makes and how fast, and its number where another of the member's designs is named alike. */
export function designName(d: Design, all: readonly Design[]): string {
  const name = madeName(d);
  return all.some((o) => o.id !== d.id && madeName(o) === name) ? `${name}, design ${d.id}` : name;
}

/**
 * A design as its row says it: its name, what it makes and takes a minute, its block's size, its draw in
 * power, its price, and how many Factories of it stand. One still being measured (it has no counts yet,
 * and no Factory of it can be set down) is `measuring`: its row says so in place of its numbers. One Leaf's
 * measure refused is `refused`, with why (`Measured.why`): it does nothing, and may only be forgotten.
 */
export interface DesignRow {
  readonly id: number;
  readonly state: "ready" | "measuring" | "refused";
  readonly why: string | null;
  readonly name: string;
  readonly makes: readonly { readonly item: Item; readonly a: number }[];
  readonly takes: readonly { readonly item: Item; readonly a: number }[];
  readonly w: number;
  readonly h: number;
  readonly draw: number;
  readonly price: number;
  readonly stand: number;
  /** Where it runs unevenly, how many an hour each thing it makes was rounded down (the rules' `cut`); none for an exact one. */
  readonly cut: readonly { readonly item: Item; readonly a: number }[];
}

/** How far a design that runs unevenly was rounded down, as the rules say it: "Rounded down by 1 an hour: it runs unevenly". Nothing for an exact one. */
export function cutSaid(cut: DesignRow["cut"]): string | null {
  const [first] = cut;
  if (!first) return null;
  const by = cut.every((c) => c.a === first.a)
    ? `Rounded down by ${num(first.a)} an hour${cut.length > 1 ? " each" : ""}`
    : `Rounded down an hour: ${cut.map((c) => `${many(c.item)} by ${num(c.a)}`).join(", ")}`;
  return `${by}: it runs unevenly`;
}

/** Every design of the member's, newest first, as rows. */
export function designRows(y: Yard): DesignRow[] {
  const all = designsOf(y);
  return all
    .map((d): DesignRow => {
      const r = designReading(d);
      const why = isMeasuring(d) ? null : boxWhy(d);
      const state = isMeasuring(d) ? "measuring" : why === null ? "ready" : "refused";
      return {
        id: d.id,
        state,
        why,
        name: state === "ready" ? designName(d, all) : `Design ${d.id}`,
        makes: r.outs,
        takes: r.ins,
        w: d.w,
        h: d.h,
        draw: r.draw,
        price: designPrice(d),
        stand: boxesOf(y, d.id),
        cut: r.cut,
      };
    })
    .toReversed();
}

/**
 * A standing Factory as its card says it: its design by name, and how far it was rounded down where it runs unevenly
 * (or why it does nothing, for one whose design Leaf's measure refused); what it makes and takes a minute at its clock;
 * and what it draws at it, in power.
 */
export interface FactoryPrint {
  readonly inside: number | null;
  readonly said: string;
  readonly makes: DesignRow["makes"];
  readonly takes: DesignRow["takes"];
  readonly draws: number;
}
/** The Factory standing on a piece's own tile, for its card; nothing where none stands or its design is not kept. */
export function factoryPrint(y: Yard, i: number): FactoryPrint | null {
  const d = designOf(y, boxDesignAt(y, i));
  if (!d) return null;
  const c = clockAt(y.holders, holderOf(y, i));
  const share = c ? c.n / c.d : 1;
  const r = designReading(d);
  const paced = (list: DesignRow["makes"]): DesignRow["makes"] => list.map((t) => ({ item: t.item, a: t.a * share }));
  const cut = cutSaid(r.cut);
  return {
    inside: designsLit(y) ? d.id : null,
    said: d.made.why ?? `${designName(d, designsOf(y))}${cut === null ? "" : `. ${cut}`}`,
    makes: paced(r.outs),
    takes: paced(r.ins),
    draws: (c ? drawAt(d.made.draw, c) : d.made.draw) / POWER,
  };
}

/** The designs this page saved and has not yet heard measured: their measure is said as news when it lands (`events.ts`). */
const awaited = new Set<number>();
/** A design saved here waits for its measure. */
export const awaitMeasure = (id: number): void => void awaited.add(id);
/** Whether a design's measure landing is one this page waited for: asked once, as it lands. */
export const wasAwaited = (id: number): boolean => awaited.delete(id);

/** Why Forget would be refused, said before the press: Factories of it stand. Nothing where it may be forgotten. */
export const standsSaid = (stand: number): string | null =>
  stand === 0
    ? null
    : `${num(stand)} ${stand === 1 ? "Factory stands" : "Factories stand"}: take ${stand === 1 ? "it" : "them"} up first`;
