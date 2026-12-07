/**
 * What is drawn of the country round you out of your gate (`out.ts`), among what stands and over it:
 * the sign at each claimed gate (a held site whose yard is not drawn says it is coming, `stills/awaited.ts`) and at each free outpost site's (`outposts/offer.ts`), the country's people (`crowd.ts`), the carts on the roads
 * (`carts/`), the lanterns of whoever drives, and the people's name plates.
 */
import type { Place } from "@sequoia-leaf/factory";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";

import { gateSign } from "../art/gate-sign.ts";
import type { Light } from "../lamplight.ts";
import { outpostSigns, SIGN_WORDS } from "../outposts/offer.ts";
import { awaitedAt, heldWords } from "../stills/awaited.ts";
import type { View } from "./crowd.ts";
import { out } from "./out.ts";
import { writePlate } from "./plate.ts";
import { clearOfHouses, housesDrawn } from "./sign-clear.ts";
import type { Put } from "./you.ts";

/** How far beside a claimed site's gate its sign stands, in pixels. */
const SIGN_BESIDE = 14;

/** Lists the sign at each claimed gate in view among what stands (`put`, the frame's corner at the view's): whose yard it is, clear of an outpost's house (`sign-clear.ts`); and each free outpost site's. */
export function drawSigns(put: Put, view: View): void {
  const houses = housesDrawn();
  const signs = [
    ...(out()?.claims() ?? []).flatMap((c) => {
      // A held site whose yard is not drawn says so (`stills/awaited.ts`): coming, or its holder's name alone.
      const held = awaitedAt(c.site);
      const words = held === undefined ? c.name : heldWords(c.name, held.coming);
      if (words === null) return [];
      const s = gateSign(words);
      const at = clearOfHouses(
        { x: c.gate.x + SIGN_BESIDE, y: c.gate.y + 4 },
        { w: s.c.width, h: s.c.height, ax: s.ax },
        houses,
      );
      return [{ ...at, words }];
    }),
    ...outpostSigns().map((g) => ({ x: g.foot.x, y: g.foot.y, words: SIGN_WORDS })),
  ];
  for (const g of signs) {
    const [x, y] = [Math.round(g.x) - view.x, Math.round(g.y) - view.y];
    if (x < -120 || x > view.w + 120 || y < -8 || y > view.h + 30) continue;
    const s = gateSign(g.words);
    put(s.c, x - s.ax, y - s.ay, g.y);
  }
}

/** Lists the people of the country in view among what stands, and the carts on the roads (`put`, the picture's corner at the view's). */
export function drawCrowd(put: Put, view: View, seen: (v: number) => number): void {
  const o = out();
  o?.crowd.draw(put, view, seen);
  o?.carts.draw(put, view, seen);
}

/** The trap's lantern and those of the people driving in view, in the page's places. */
export function outLights(view: View, emit: (l: Light) => void): void {
  const o = out();
  if (o === null) return;
  for (const l of o.lights()) emit(l);
  for (const l of o.crowd.lights(view)) emit({ ...l, x: l.x + view.x, y: l.y + view.y });
}

/**
 * Queues the name plates of the nearest of the country's people in view (`crowd.ts`), as the yard's
 * visitors' are queued (`otherNameplates`), and gives back what they show, for the words' key.
 */
export function crowdNameplates(
  ctx: Ctx,
  view: View,
  z: number,
  px: number,
  pointer: Place | null,
  todo: (() => void)[],
): string {
  const o = out();
  if (o === null) return "";
  let key = "";
  for (const pl of o.crowd.plates(view, pointer)) {
    const lift = pl.mode === "trap" ? 32 : 24;
    const [hx, hy] = [Math.round((pl.x - view.x) * z), Math.round((pl.y - view.y - lift) * z) - 2 * px];
    const alpha = Math.round(pl.alpha * 20) / 20;
    key += `|c:${pl.name}|${hx},${hy},${alpha}`;
    todo.push(() => writePlate(ctx, pl.name, hx, hy, alpha, px));
  }
  return key;
}
