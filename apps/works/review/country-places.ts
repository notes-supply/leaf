/**
 * The country's review page's places to jump to, as `country-serve.ts` found them on the land and
 * gives them out (`/places.json`); where nothing gives them (the page opened against the play
 * server), the capital's square alone, and the pan's path out along the capital's first road. And
 * `?sheet`: every picture of what stands on the land, each list on a row with its name.
 */
import { must } from "@sequoia-leaf/kit/util.ts";
import type { Region } from "@sequoia-leaf/land";

import { cartLook } from "../src/art/cart.ts";
import { countryPictures } from "../src/art/country/sprites.ts";
import { trapLook } from "../src/art/trap.ts";

export type Pt = { x: number; y: number };
const isPt = (v: unknown): v is Pt =>
  typeof v === "object" && v !== null && "x" in v && "y" in v && typeof v.x === "number" && typeof v.y === "number";

/** A tile's middle, in the country's pixels. */
const middle = (t: { x: number; y: number }): Pt => ({ x: t.x * 16 + 8, y: t.y * 16 + 8 });

/** The square and the capital's first road out, from the region itself. */
function fromRegion(r: Region): { places: Record<string, Pt>; path: Pt[] } {
  const t0 = r.layout.towns[0] ?? r.layout.town;
  const road = r.layout.roads.find((x) => x.from === 0 || x.to === 0);
  const out = (road?.from === 0 ? road.points : [...(road?.points ?? [])].toReversed()).map(middle);
  const sq = middle(t0);
  return { places: { square: sq }, path: [{ x: sq.x - 600, y: sq.y }, sq, ...out] };
}

/** The places to jump to and the pan's path: as the server found them, else from the region. */
export async function placesOf(r: Region): Promise<{ places: Record<string, Pt>; path: Pt[] }> {
  const answer = await fetch("/places.json").catch(() => null);
  const said: unknown = answer?.ok === true ? await answer.json().catch(() => null) : null;
  if (typeof said !== "object" || said === null || !("places" in said) || !("path" in said)) return fromRegion(r);
  const found = typeof said.places === "object" && said.places !== null ? Object.entries(said.places) : [];
  return {
    places: Object.fromEntries(found.filter((e): e is [string, Pt] => isPt(e[1]))),
    path: Array.isArray(said.path) ? said.path.filter(isPt) : [],
  };
}

/** Every picture of what stands on the land, each list on a row with its name, on a canvas of its own; with `?sheet=trap`, the pony trap's eight ways instead, and with `?sheet=cart` a cart's. */
export function sheet(): void {
  const which = new URLSearchParams(location.search).get("sheet");
  if (which === "trap" || which === "cart") {
    if (which === "trap") trapSheet();
    else cartSheet();
    return;
  }
  const lists = Object.entries(countryPictures());
  const c = document.createElement("canvas");
  const rowH = 80;
  [c.width, c.height] = [420, lists.length * rowH];
  c.id = "sheet";
  c.style.cssText =
    "position:fixed;left:0;top:0;image-rendering:pixelated;transform-origin:0 0;transform:scale(2);background:#3b7340";
  const g = must(c.getContext("2d"), "a canvas");
  g.font = "8px monospace";
  lists.forEach(([name, pics], row) => {
    g.fillStyle = "#fff3cf";
    g.fillText(name, 2, row * rowH + 10);
    let x = 60;
    for (const s of pics) {
      g.drawImage(s.c, x, row * rowH + rowH - 6 - s.ay);
      g.fillStyle = "#b84d84";
      g.fillRect(x + s.ax, row * rowH + rowH - 6, 1, 1);
      x += s.c.width + 6;
    }
  });
  document.body.append(c);
}

/** The pony trap's eight ways (down, left, right, up, then the four between), at rest and in the two halves of its trot, its two layers one on the other, on the land's grass. */
function trapSheet(): void {
  const look = trapLook();
  const c = document.createElement("canvas");
  [c.width, c.height] = [8 * 44 + 8, 3 * 40 + 8];
  c.id = "sheet";
  c.style.cssText =
    "position:fixed;left:0;top:0;image-rendering:pixelated;transform-origin:0 0;transform:scale(4);background:#3b7340";
  const g = must(c.getContext("2d"), "a canvas");
  for (const moment of [0, 1, 2])
    look.frames.forEach((ways, face) => {
      const layers = ways[moment];
      if (!layers) return;
      const [x, y] = [8 + face * 44 + 18, 4 + moment * 40 + 34];
      g.drawImage(layers.under.c, x - layers.under.ax, y - layers.under.ay);
      g.drawImage(layers.over.c, x - layers.over.ax, y - layers.over.ay);
    });
  document.body.append(c);
}

/** A cart's eight ways (as the trap's), at rest and in the two halves of its trot: empty on the left of each pair, loaded on the right, on the land's grass and on a road's earth. */
function cartSheet(): void {
  const look = cartLook();
  const c = document.createElement("canvas");
  [c.width, c.height] = [8 * 96 + 8, 3 * 40 + 8];
  c.id = "sheet";
  c.style.cssText =
    "position:fixed;left:0;top:0;image-rendering:pixelated;transform-origin:0 0;transform:scale(3);background:#3b7340";
  const g = must(c.getContext("2d"), "a canvas");
  g.fillStyle = "#7a5a3c";
  g.fillRect(0, c.height / 2, c.width, c.height / 2);
  for (const moment of [0, 1, 2])
    look.frames.forEach((ways, face) => {
      const pair = ways[moment];
      if (!pair) return;
      pair.forEach((s, loaded) => {
        const [x, y] = [8 + face * 96 + 22 + loaded * 46, 4 + moment * 40 + 34];
        g.drawImage(s.c, x - s.ax, y - s.ay);
      });
    });
  document.body.append(c);
}
