/**
 * The country behind the yard, behind a switch kept on this device: `?country` in the address turns it
 * on, `?country=off` off. The world's ground (`view/country.ts`) is drawn through the yard's own camera
 * (`world-camera.ts`), the yard on the capital's home site nearest its square until the page asks Leaf
 * for the member's own. Off, nothing of it is fetched or drawn.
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
const shown: { view: CountryView | null; world: World | null } = { view: null, world: null };
/** What the country's interface (`country/wired.ts`) asks of the drawing: whether the country is behind the yard, and its marks over it. */
export const joined: { behind: () => boolean; over: (p: Painter, corner: Pt) => void } = {
  behind: () => true,
  over: () => undefined,
};

/** Whether the switch is on: as the address asks (kept, where the device keeps anything), else as kept. */
export function countryOn(params: URLSearchParams): boolean {
  const asked = params.get("country");
  if (asked === null) return keptText(KEY) === "on";
  keepText(KEY, asked === "off" ? "off" : "on");
  return asked !== "off";
}

/** The world fetched and laid on the painter's card (again whenever the card is restored), the yard placed on its site. */
export async function openCountry(p: Painter): Promise<World> {
  const data = await (await import("./country-data.ts")).countryData();
  const { world } = data;
  const capital = world.towns.find((t) => t.kind === "capital") ?? world.towns[0];
  const near = (s: { x: number; y: number }): number =>
    capital ? Math.hypot(s.x - capital.square.x, s.y - capital.square.y) : 0;
  const site = world.sites.filter((s) => s.kind === "home").toSorted((a, b) => near(a) - near(b))[0];
  if (site) Object.assign(place, { x: site.x, y: site.y });
  const lay = (): void => {
    shown.view = null;
    p.custom((gl) => {
      shown.view = new CountryView(gl, data);
    });
  };
  lay();
  p.restored(lay);
  shown.world = world;
  return world;
}

/** The country over the whole frame, under everything the yard draws, the picture's corner at `corner`. */
export function drawCountry(p: Painter, corner: Pt): void {
  const view = shown.view;
  if (view && joined.behind()) inWorld(p, corner, (_, cam, w, h) => view.draw(cam, w, h));
  joined.over(p, corner);
  if (view && joined.behind() && framing.k < 1) farNames(p, corner);
}

/**
 * Out where the yard is its plan, the names over the country, as large as the page's words: each town's
 * over its square, and each site's in its middle once a site is wide enough on the screen to carry one
 * (not the yard's own). The yard's own sign (`gateSign`), a whole number of times enlarged.
 */
function farNames(p: Painter, corner: Pt): void {
  const world = shown.world;
  if (!world) return;
  const k = Math.max(1, Math.round((window.devicePixelRatio || 1) * 1.5));
  const perTile = TILE * framing.k;
  const plate = (name: string, x: number, y: number): void => {
    const s = gateSign(name);
    const [w, h] = [s.c.width * k, s.c.height * k];
    const px = ((x - place.x) * TILE - corner.x) * framing.k - s.ax * k;
    const py = ((y - place.y) * TILE - corner.y) * framing.k - s.ay * k;
    if (px + w > 0 && py + h > 0 && px < p.canvas.width && py < p.canvas.height) p.stretch(s.c, px, py, w, h);
  };
  if (perTile >= 1)
    for (const s of world.sites) if (s.x !== place.x || s.y !== place.y) plate(s.name, s.x + s.w / 2, s.y + s.h / 2);
  for (const t of world.towns) plate(t.name, t.square.x + t.square.w / 2, t.square.y);
}
