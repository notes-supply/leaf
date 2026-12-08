/**
 * The country behind the yard, behind a switch kept on this device: `?country` in the address turns it
 * on, `?country=off` off. The world's ground (`view/country.ts`) is drawn through the yard's own camera
 * (`world-camera.ts`), with the sites' and towns' name plates in the yard's hand, the yard on the
 * capital's home site nearest its square until the page asks Leaf for the member's own. Off, nothing of
 * it is fetched or drawn. On, it is fetched and made only once the yard's first frame is drawn, and drawn
 * once the card has made it: it never holds the yard back.
 */
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";
import type { World } from "@sequoia-leaf/world";

import { TILE } from "./art/belts.ts";
import { gateSign } from "./art/gate-sign.ts";
import { framing, inWorld, place } from "./view/camera.ts";
import { CountryView } from "./view/country.ts";

const KEY = "works.country.v1";
const shown: { view: CountryView | null; world: World | null; asked: (() => void) | null } = {
  view: null,
  world: null,
  asked: null,
};
/** The world as the country holds it, once it has come; null till then. */
export const countryWorld = (): World | null => shown.world;

/** What the country's interface (`country/wired.ts`) asks of the drawing: whether the country is behind the yard, its marks over it, and what a site's plate says. */
export const joined: {
  behind: () => boolean;
  over: (p: Painter, corner: Pt) => void;
  /** Drawn last of the frame, over the yard and the names (the trap). */
  top: (p: Painter, corner: Pt) => void;
  /** The names to draw, best first; and what of the page they keep clear of (the status line, the card, the key). */
  labels: (world: World) => readonly { readonly text: string; readonly x: number; readonly y: number }[];
  clear: () => readonly DOMRect[];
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
};

/** Whether the switch is on: as the address asks (kept, where the device keeps anything), else as kept. */
export function countryOn(params: URLSearchParams): boolean {
  const asked = params.get("country");
  if (asked === null) return keptText(KEY) === "on";
  keepText(KEY, asked === "off" ? "off" : "on");
  return asked !== "off";
}

/** The country asked for: it opens at the yard's first frame (`drawCountry`), then `opened`, or `failed` with why. */
export function askCountry(p: Painter, opened: (world: World) => unknown, failed: (e: unknown) => void): void {
  shown.asked = (): void => void openCountry(p).then(opened, failed);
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
  if (ready) inWorld(p, corner, (_, cam, w, h) => v.draw(cam, w, h));
  joined.over(p, corner);
}

/** The country's name plates, over the yards on their sites (`drawCountry` lays the country under them). */
/** What is drawn over everything else of the frame (`joined.top`), the picture's corner at `corner`. */
export function drawCountryTop(p: Painter, corner: Pt): void {
  if (shown.view?.ready() === true && joined.behind()) joined.top(p, corner);
}

export function drawCountryNames(p: Painter, corner: Pt): void {
  if (shown.view?.ready() === true && joined.behind()) names(p, corner);
}

/**
 * The names over the country, in the yard's own sign (`gateSign`), in the order `joined.labels` gives them: one
 * that would cover a name already drawn, or what `joined.clear` keeps clear, is not drawn. Close in, a pixel of
 * the sign to the yard's; out where the yard is its plan, a whole number of times enlarged, as large as the page's words.
 */
function names(p: Painter, corner: Pt): void {
  const world = shown.world;
  if (!world) return;
  const k = framing.k < 1 ? Math.max(1, Math.round((window.devicePixelRatio || 1) * 1.5)) : 1;
  // In the painter's own units (the canvas's pixels over its scale), as the signs are placed and drawn.
  const box = p.canvas.getBoundingClientRect();
  const [W, H] = [p.canvas.width / p.scale, p.canvas.height / p.scale];
  const [kx, ky] = [W / (box.width || 1), H / (box.height || 1)];
  const taken = joined
    .clear()
    .map((r) => [(r.left - box.left) * kx, (r.top - box.top) * ky, r.width * kx, r.height * ky]);
  const free = (x: number, y: number, w: number, h: number): boolean =>
    taken.every(([tx = 0, ty = 0, tw = 0, th = 0]) => x + w <= tx || tx + tw <= x || y + h <= ty || ty + th <= y);
  for (const l of joined.labels(world)) {
    const s = gateSign(l.text);
    const [w, h] = [s.c.width * k, s.c.height * k];
    const px = ((l.x - place.x) * TILE - corner.x) * framing.k - s.ax * k;
    const py = ((l.y - place.y) * TILE - corner.y) * framing.k - s.ay * k;
    if (px + w <= 0 || py + h <= 0 || px >= W || py >= H || !free(px, py, w, h)) continue;
    taken.push([px, py, w, h]);
    p.stretch(s.c, px, py, w, h);
  }
}
