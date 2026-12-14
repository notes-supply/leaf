/**
 * Finding an outpost on the map (the calls of 12-13: taken on the map, never by walking to a sign). "Find an outpost"
 * (the notice, the tier's screen, the cat's Show me) opens the map's picker (`country/pick.ts`) on every gate nobody
 * holds, nearest your home by road first, each marked by what its seams hold: a cart's time there and back from your
 * home and the pictures of its two things. A gate's card says, a row each, what the take gives and costs
 * (`gates.ts`) and what stops it if anything does; only "Take for N Coins" commits. A gate somebody took meanwhile says
 * so and offers the next free gate of the same two things. Taken, the map shows the gate with Build here and Home.
 */
import { item, OUTPOST_FLAT, roundTrip } from "@sequoia-leaf/factory";
import { timeText, whole } from "@sequoia-leaf/kit/say.ts";
import type { Site, World } from "@sequoia-leaf/world";

import { factWords } from "../country/card.ts";
import { closePick, openPick, pickKey, type PickPlace, redraw } from "../country/pick.ts";
import { S } from "../state.ts";
import { feed } from "../ui/notes.ts";
import { again, coins } from "../yard.ts";
import { gateHolder, outpostCalls, UNASKED } from "./calls.ts";
import { gateCard, gateFacts, gateLine, holds } from "./gate-card.ts";
import { freeGates, type Gate, gateOf } from "./gates.ts";
import { MORE_GATES } from "./open.ts";

/** The words over the map while a gate is picked. */
export const FIND_WORDS = "Pick a gate for your outpost";

/** What the finder asks of the map (`wired.ts` sets it once the world is open). */
export const findHooks: {
  world: () => World | null;
  home: () => Site | undefined;
  /** The map's card on a site, the view on it: where a gate taken is shown. */
  show: (site: number) => void;
} = { world: () => null, home: () => undefined, show: () => undefined };

const at: { taking: number | null } = { taking: null };

/** The gates as the picker's places: each its site's box, marked over its middle with a cart's time from home and its two things. */
function placesOf(gates: readonly Gate[]): PickPlace[] {
  // Each kind's nearest gate keeps its mark however crowded the map; the rest give way where there is no room.
  const kinds = new Set<string>();
  const named = new Map<string, number>();
  for (const g of gates) named.set(g.site.name, (named.get(g.site.name) ?? 0) + 1);
  return gates.map((g) => {
    const s = g.site;
    // A name more than one free gate has is told apart by its town.
    const name = (named.get(s.name) ?? 0) > 1 ? `${s.name}, ${g.town}` : s.name;
    const kind = g.things.join();
    const first = !kinds.has(kind);
    kinds.add(kind);
    const take = g.stops === null ? `Enter takes it for ${whole(g.price)} Coins.` : "";
    return {
      key: s.id,
      name,
      box: { x: s.x, y: s.y, w: s.w, h: s.h },
      at: { x: s.x + s.w / 2, y: s.y },
      node: s.node,
      end: s.gate,
      mark: { name, time: g.road === null ? "" : timeText(roundTrip(g.road)), wants: g.things.map((d) => item(d)) },
      aria: `${name}, ${g.town}. Outpost ${whole(g.next)}. ${gateLine(g) ?? ""} ${factWords(gateFacts(g))} ${take}`,
      keep: first,
    };
  });
}

/** Every gate held: the public list's and your own; null where Leaf could not say. */
async function heldNow(): Promise<Set<number> | null> {
  const held = await outpostCalls.now.held();
  if (held === null) return null;
  const set = new Set(held.map((h) => h.site));
  for (const o of S.home.outposts) if (o.site !== null) set.add(o.site);
  return set;
}

/** A gate as you see it now. */
const gateNow = (w: World, site: Site): Gate => gateOf(w, site, findHooks.home(), S.home, coins());

/**
 * Opens the picker on the free gates: null once it is open, else why not (no map here, no home, Leaf could not say
 * which gates are held, none free).
 */
export async function findOutpost(): Promise<string | null> {
  const [w, home] = [findHooks.world(), findHooks.home()];
  if (w === null) return "Outposts are taken on the map, which is not open here.";
  if (home === undefined) return "Take a home on the map first: an outpost's carts come to its gate.";
  const held = await heldNow();
  if (held === null) return UNASKED;
  const gates = freeGates(w, held, home).map((s) => gateNow(w, s));
  if (gates.length === 0) return "All gates are taken. Open the map again when the new land arrives.";
  const of = new Map(gates.map((g) => [g.site.id, g.site]));
  const open = openPick({
    words: FIND_WORDS,
    idle: {
      title: "Find an outpost",
      under: "",
      lines: ["Point at a gate to see its seams and price. Press Take on its card to claim it.", MORE_GATES],
      said: null,
      question: null,
      buttons: [],
    },
    places: placesOf(gates),
    card: (p, said) => {
      const site = of.get(p.key);
      return site === undefined
        ? { title: p.name, under: "", lines: [], said, question: null, buttons: [] }
        : gateCard(gateNow(w, site), said, { taking: at.taking, holder: gateHolder(site.id) ?? undefined });
    },
    act: (p) => takeGate(p.key),
  });
  return open ? null : "Outposts are taken on the map, which is not open here.";
}

/**
 * Takes a gate at the price its card shows (its card's "Take for N Coins", or Enter on it): why not now, or what its card
 * says while Leaf is asked. Leaf's answer comes to its card: taken, your yard is read again and the map shows the gate
 * with Build here and Home; gone to somebody else, its card says so and offers the next free one of its kind.
 */
export function takeGate(site: number): string | null {
  const w = findHooks.world();
  const s = w?.sites.find((x) => x.id === site);
  if (w === null || s === undefined || s.kind !== "outpost") return "That is not an outpost gate.";
  if (at.taking !== null) return "Another gate is being taken. One is taken at a time.";
  if (gateHolder(site) !== null) return "This gate is held.";
  const g = gateNow(w, s);
  if (g.stops !== null) return `${g.stops.why}.`;
  at.taking = site;
  void outpostCalls.now.take(site, g.price).then(async (answer) => {
    // A lost reply can still have bought the gate. The yard read runs behind
    // the purchase in Leaf's lane and brings its purse too. Never repeat the POST.
    if (answer.is === "taken" || answer.is === "failed") {
      const read = await again();
      at.taking = null;
      if (!read) return false;
      if (!S.home.outposts.some((o) => o.site === site)) {
        pickKey(site, UNASKED);
        return false;
      }
      // Straight on to the gate's card on the map, not back to the yard first (`closePick`).
      closePick("stay");
      const taken = `${s.name} is yours.`;
      const more = g.next === OUTPOST_FLAT ? ` You have ${whole(g.next)} outposts. The price stops rising here.` : "";
      feed(taken + more, "gold");
      findHooks.show(site);
      return true;
    }
    at.taking = null;
    const said = answer.is === "refused" ? answer.why : answer.is === "closed" ? "Outposts are not open yet." : null;
    pickKey(site, said);
    return false;
  });
  redraw();
  return "Taking it…";
}

/** The next free gate of the same two things as `site`'s, nearest your home: its card shown; or why there is none. */
export async function nextGate(site: number): Promise<void> {
  const [w, home] = [findHooks.world(), findHooks.home()];
  const s = w?.sites.find((x) => x.id === site);
  if (w === null || s === undefined) return;
  const held = await heldNow();
  const kind = gateNow(w, s);
  if (held === null) return pickKey(site, UNASKED);
  const next = freeGates(w, held, home).find((x) => {
    const g = gateNow(w, x);
    return g.things.join() === kind.things.join();
  });
  if (next === undefined) {
    pickKey(site, `No other gate of ${holds(kind)} is free now.`);
    return;
  }
  pickKey(next.id);
}
