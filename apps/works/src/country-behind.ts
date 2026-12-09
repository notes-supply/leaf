/**
 * The country behind the yard, behind a switch kept on this device: `?country` in the address turns it
 * on, `?country=off` off. The world's ground (`view/country.ts`) is drawn through the yard's own camera
 * (`world-camera.ts`), with the sites' and towns' name plates in the yard's hand, the yard on the
 * capital's home site nearest its square until the page asks Leaf for the member's own. Off, nothing of
 * it is fetched or drawn. On, it is fetched and made only once the yard's first frame is drawn, and drawn
 * once the card has made it: it never holds the yard back.
 */
import type { WorldGround } from "@sequoia-leaf/country/world";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import type { Site, World } from "@sequoia-leaf/world";

import { TILE } from "./art/belts.ts";
import { gatePost, gateSign, signPost, signSize } from "./art/gate-sign.ts";
import { gate } from "./art/machines.ts";
import type { Sprite } from "./art/pal.ts";
import { type Box, type Label, type LabelSize, placeLabels } from "./country/card.ts";
import { framing, inWorld, place, signsAt } from "./view/camera.ts";
import { CountryView } from "./view/country.ts";

const KEY = "works.country.v1";
const shown: {
  view: CountryView | null;
  world: World | null;
  ground: WorldGround | null;
  asked: (() => void) | null;
  on: boolean;
} = { view: null, world: null, ground: null, asked: null, on: false };
/** Kept on this device: whether the member's yard was last on its site, the country round it (`yardSited`). */
const SITED = "works.sited.v1";
const sitedHere = { kept: keptText(SITED) === "on" };
/** The world as the country holds it, once it has come; null till then. */
export const countryWorld = (): World | null => shown.world;
/** The world's ground and heights as a site's land is made from them (`worldSiteGround`), once the country has come. */
export const countryGround = (): WorldGround | null => shown.ground;

/** What the country's interface (`country/wired.ts`) asks of the drawing: whether the country is behind the yard, its marks over it, and what a site's plate says. */
export const joined: {
  behind: () => boolean;
  over: (p: Painter, corner: Pt) => void;
  /** Drawn last of the frame, over the yard and the names (the trap). */
  top: (p: Painter, corner: Pt) => void;
  /** The names to draw, best first; and what of the page they keep clear of (the status line, the card, the key). */
  labels: (world: World) => readonly Label[];
  clear: () => readonly DOMRect[];
  /** What a site's signpost says, and whether somebody holds it (its gate is drawn over the yard). */
  sign: (site: Site) => { readonly text: string; readonly held: boolean };
  /** Whether the member holds a home; null until Leaf's claims are read. */
  home: () => boolean | null;
} = {
  behind: () => true,
  over: () => undefined,
  top: () => undefined,
  labels: (world) => [
    ...world.towns.map((t) => ({ text: t.name, x: t.square.x + t.square.w / 2, y: t.square.y })),
    ...(TILE * framing.k >= 1 ? world.sites : [])
      .filter((s) => s.x !== place.x || s.y !== place.y)
      .map((s) => ({ text: s.name, x: s.x + s.w / 2, y: s.y + s.h / 2 })),
  ],
  clear: () => [],
  sign: (site) => ({ text: site.name, held: false }),
  home: () => null,
};

/** Whether the switch is on: as the address asks (kept, where the device keeps anything), else as kept. */
export function countryOn(params: URLSearchParams, must = false): boolean {
  const asked = params.get("country");
  if (asked !== null) keepText(KEY, asked === "off" ? "off" : "on");
  // A member with no yard yet has only the country to open on (`firstHome`).
  shown.on = must || (asked === null ? keptText(KEY) === "on" : asked !== "off");
  return shown.on;
}

/** The country asked for: it opens at the yard's first frame (`drawCountry`), then `opened`, or `failed` with why. */
export function askCountry(p: Painter, opened: (world: World) => unknown, failed: (e: unknown) => void): void {
  shown.asked = (): void =>
    void openCountry(p).then(opened, (e: unknown) => {
      shown.on = false;
      failed(e);
    });
}

/** The world fetched and laid on the painter's card (again whenever the card is restored), the yard placed on its site. */
async function openCountry(p: Painter): Promise<World> {
  const data = await (await import("./country-data.ts")).countryData();
  const { world } = data;
  const capital = world.towns.find((t) => t.kind === "capital") ?? world.towns[0];
  const near = (s: { x: number; y: number }): number =>
    capital ? Math.hypot(s.x - capital.square.x, s.y - capital.square.y) : 0;
  const site = world.sites.filter((s) => s.kind === "home").toSorted((a, b) => near(a) - near(b))[0];
  if (site) Object.assign(place, { x: site.x, y: site.y });
  shown.world = world;
  shown.ground = { size: world.size, ground: data.ground, height: data.height, sites: null };
  const lay = (): void => {
    shown.view = null;
    p.custom((gl) => {
      shown.view = new CountryView(gl, data);
    });
  };
  lay();
  p.restored(lay);
  return world;
}

/** The country over the whole frame, under everything the yard draws, the picture's corner at `corner`; it opens at the first call (`askCountry`). */
export function drawCountry(p: Painter, corner: Pt): void {
  const go = shown.asked;
  shown.asked = null;
  go?.();
  const v = shown.view;
  const ready = v !== null && v.ready() && joined.behind();
  // Close in, the sites' fences go over the yards on them (`drawCountryNames`); out where a yard is its plan, under it.
  if (ready) inWorld(p, corner, (_, cam, w, h) => v.draw(cam, w, h, framing.k < 1));
  joined.over(p, corner);
}

/** Whether the country is drawn behind the yard this frame (its view made, and behind as the Map or a home asks). */
export const countryShown = (): boolean => shown.view?.ready() === true && joined.behind();

/**
 * Whether the member's yard is on its site with the country round it, so that it ends at its land's edge
 * (`Art.sited`): the country on and the member holding a home. Until Leaf's claims are read, as this device last
 * knew, so that a page opens on the one floor it keeps.
 */
export function yardSited(): boolean {
  if (!shown.on) return false;
  const home = joined.home();
  if (home === null) return sitedHere.kept;
  if (home !== sitedHere.kept) {
    sitedHere.kept = home;
    keepText(SITED, home ? "on" : "off");
  }
  return home;
}

/** What is drawn over everything else of the frame (`joined.top`), the picture's corner at `corner`. */
export function drawCountryTop(p: Painter, corner: Pt): void {
  if (shown.view?.ready() === true && joined.behind()) joined.top(p, corner);
}

/** The country's name plates over the yards on their sites (`drawCountry` lays the country under them); out where the yard is its plan, its signposts too. */
export function drawCountryNames(p: Painter, corner: Pt): void {
  const v = shown.view;
  if (v === null || !v.ready() || !joined.behind()) return;
  // Close in, the sites' fences over the yards on them: a held site's land ends at its fence, as a free one's does.
  // The south sides stand in front of what stands on the land (`drawCountryFronts`); the rest behind it.
  if (framing.k >= 1) inWorld(p, corner, (_, cam, w, h) => v.fences(cam, w, h, [0, 2, 3]));
  // Close in they stand among the yard's things (`standSignposts`).
  if (framing.k < 1)
    signposts(corner, framing.k, { w: p.width, h: p.height }, (s, x, y, by) =>
      p.stretch(s.c, x - s.ax * by, y - s.ay * by, s.c.width * by, s.c.height * by),
    );
  names(p, corner);
}

/** Close in, the sites' fences along their south sides, in front of what stands on the land inside them. */
export function drawCountryFronts(p: Painter, corner: Pt): void {
  const v = shown.view;
  if (v !== null && v.ready() && joined.behind()) inWorld(p, corner, (_, cam, w, h) => v.fences(cam, w, h, [1]));
}

/** A picture of the country's among the yard's: its foot in the frame's pixels from its corner, the frame's pixels to one of its own, and how near it stands (the yard's pixels down; a sign over all). */
type Lay = (s: Sprite, x: number, y: number, by: number, near: number) => void;

/** How near a sign stands: over all that stands, as a name is never under what moves. */
const OVER_ALL = 1e9;

/** Close in, each signpost and held gate in a frame `view` large whose corner is `corner`, the view `z` screen pixels to a yard's pixel: listed among what stands (`lay`). */
export function standSignposts(
  corner: Pt,
  z: number,
  view: { readonly w: number; readonly h: number },
  lay: Lay,
): void {
  if (shown.view?.ready() === true && joined.behind()) signposts(corner, z, view, lay);
}

/** Where a site's signpost stands, in tiles, its board `half` tiles either side of its post: beside its gate, clear of its spur (two tiles across); on a west or east side, inside the fence, the board over the plot, not the lane. */
export function signpostAt(s: Site, half: number): Pt {
  const { x, y } = s.gate;
  if (y === s.y + s.h) return { x: x + 1.2 + half, y: y + 1 };
  if (y === s.y) return { x: x + 1.2 + half, y: y - 0.2 };
  return { x: x === s.x ? x + 0.4 + half : x - 0.4 - half, y: y - 1.3 };
}

const pictures: { arch: Sprite | null; post: Sprite | null } = { arch: null, post: null };

/**
 * From `SIGNPOSTS_FROM` in, each site's signpost by its gate, saying whose it is (`joined.sign`); and at a held
 * site's gate, over its yard, the Works' gate (`gate`), or on its west or east side its two posts. A free
 * site's gate is in its fence (`view/country.ts`). A gate is a pixel to a yard's pixel; a sign's words are no
 * smaller than the page's (`signSize`), as large as them out where the yard is its plan, as a label's.
 */
function signposts(corner: Pt, z: number, view: { readonly w: number; readonly h: number }, lay: Lay): void {
  const world = shown.world;
  if (!world || !signsAt(z)) return;
  const words = Math.max(1, Math.round((window.devicePixelRatio || 1) * 1.5));
  // The frame's pixels to a yard's: one close in, the zoom out at the plan's steps.
  const fk = framing.k;
  const by = fk < 1 ? words : signSize(words, z);
  const put = (s: Sprite, x: number, y: number, k: number, near: number): void => {
    const [fx, fy] = [((x - place.x) * TILE - corner.x) * fk, ((y - place.y) * TILE - corner.y) * fk];
    const [l, t] = [fx - s.ax * k, fy - s.ay * k];
    if (l + s.c.width * k > 0 && t + s.c.height * k > 0 && l < view.w && t < view.h) lay(s, fx, fy, k, near);
  };
  for (const site of world.sites) {
    const g = site.gate;
    // Nothing of a site far from the frame is asked for: its sign's words are a picture of their own.
    const [gx, gy] = [((g.x - place.x) * TILE - corner.x) * fk, ((g.y - place.y) * TILE - corner.y) * fk];
    if (gx < -view.w || gy < -view.h || gx > 2 * view.w || gy > 2 * view.h) continue;
    const { text, held } = joined.sign(site);
    if (held && (g.y === site.y || g.y === site.y + site.h))
      put((pictures.arch ??= gate()), g.x, g.y, fk, (g.y - place.y) * TILE);
    else if (held)
      for (const dy of [-1.05, 1.3])
        put((pictures.post ??= gatePost()), g.x, g.y + dy, fk, (g.y + dy - place.y) * TILE);
    const s = gateSign(text);
    const at = signpostAt(site, (s.ax * by) / fk / TILE);
    put(s, at.x, at.y, by, OVER_ALL + (at.y - place.y) * TILE);
  }
}

/**
 * The names over the country, in the yard's own sign (`gateSign`), placed by `placeLabels` in the order
 * `joined.labels` gives them, clear of what `joined.clear` keeps clear. Close in, a pixel of the sign to the yard's;
 * out where the yard is its plan, a whole number of times enlarged, as large as the page's words.
 */
function names(p: Painter, corner: Pt): void {
  const world = shown.world;
  if (!world) return;
  const k = framing.k < 1 ? Math.max(1, Math.round((window.devicePixelRatio || 1) * 1.5)) : 1;
  // In the painter's own units (the canvas's pixels over its scale), as the signs are placed and drawn: the picture
  // is the canvas's bottom-left corner, `above` the canvas's rows over it.
  const box = p.canvas.getBoundingClientRect();
  const [W, H, above] = [p.canvas.width / p.scale, p.canvas.height / p.scale, (p.canvas.height - p.height) / p.scale];
  const [kx, ky] = [W / (box.width || 1), H / (box.height || 1)];
  const clear = joined
    .clear()
    .map((r): Box => [(r.left - box.left) * kx, (r.top - box.top) * ky - above, r.width * kx, r.height * ky]);
  const pole = signPost();
  // As the whole sign stands (`gateSign`): its board, then its post down to the foot.
  const sizeOf = (text: string): LabelSize => {
    const [board, whole] = [gateSign(text, false).c, gateSign(text)];
    const post = (whole.ay - board.height) * k;
    return {
      w: board.width * k,
      h: board.height * k,
      ax: whole.ax * k,
      post,
      postW: pole.c.width * k,
      postX: -pole.ax * k,
    };
  };
  const toScreen = (x: number, y: number): Pt => ({
    x: Math.round(((x - place.x) * TILE - corner.x) * framing.k),
    y: Math.round(((y - place.y) * TILE - corner.y) * framing.k),
  });
  const screen = { w: W, h: H, clear, pxPerTile: TILE * framing.k };
  for (const l of placeLabels(joined.labels(world), screen, sizeOf, toScreen)) {
    p.stretch(gateSign(l.text, false).c, ...l.board);
    // Over the board's edge, as the whole sign's post runs, and to its own edge past the foot.
    if (l.post) p.stretch(pole.c, l.post[0], l.post[1] - k, l.post[2], l.post[3] + 2 * k);
  }
}
