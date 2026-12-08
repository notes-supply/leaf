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

import { inWorld, place } from "./view/camera.ts";
import { CountryView } from "./view/country.ts";

const KEY = "works.country.v1";
const shown: { view: CountryView | null } = { view: null };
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
  return world;
}

/** The country over the whole frame, under everything the yard draws, the picture's corner at `corner`. */
export function drawCountry(p: Painter, corner: Pt): void {
  const view = shown.view;
  if (view && joined.behind()) inWorld(p, corner, (_, cam, w, h) => view.draw(cam, w, h));
  joined.over(p, corner);
}
