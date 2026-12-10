import { el } from "@sequoia-leaf/kit/dom.ts";
import { acornPicture } from "@sequoia-leaf/kit/mark.ts";
import { BARK, CREAM, GOLD, INK, LEAF, SKY, WATER } from "@sequoia-leaf/kit/palette.ts";
import { R } from "@sequoia-leaf/kit/pix.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, hash, makeCanvas } from "@sequoia-leaf/kit/util.ts";
import { RARITIES } from "@sequoia-leaf/pulls";
import type { Catalog } from "@sequoia-leaf/raid/content/catalog.ts";
import { LEVELS } from "@sequoia-leaf/raid/content/rooms.ts";
import { traitIn } from "@sequoia-leaf/raid/content/traits.ts";

import type { Entry, Tally } from "./collect.ts";
import { drawCard, type Geo, geoOf, mix } from "./collectart.ts";
import { button } from "./hud.ts";

// A picture is 550 by 350 of the interface's pixels, each two of the picture's own: Discord shows it whole at half its size, pixel for pixel, and sharp on a dense screen.
const W = 550;
const H = 350;
const EACH = 2;
const PLUM = "#171025";

function stage(): { c: HTMLCanvasElement; g: Ctx } {
  const { c, g } = makeCanvas(W * EACH, H * EACH);
  g.scale(EACH, EACH);
  for (let y = 0; y < H; y++) R(g, 0, y, W, 1, mix(SKY[0], PLUM, Math.min(1, y / 200)));
  for (let n = 0; n < 70; n++)
    R(g, Math.floor(hash(n, 1, 5) * W), Math.floor(hash(n, 2, 5) * 190), 1, 1, n % 4 === 0 ? CREAM : WATER[2]);
  return { c, g };
}
// The board the cards stand on.
function board(g: Ctx, y: number): void {
  R(g, 0, y, W, 2, BARK[4]);
  R(g, 0, y + 2, W, 7, BARK[2]);
  R(g, 0, y + 9, W, 2, BARK[0]);
  for (let x = 9; x < W; x += 34) R(g, x + Math.floor(hash(x, y, 2) * 9), y + 3, 1, 5, BARK[1]);
  R(g, 0, y + 11, W, H - y - 11, INK);
}
function foot(g: Ctx): void {
  const acorn = acornPicture();
  g.drawImage(acorn, W - 110, H - 26);
  write(g, "Guild Town", W - 92, H - 25, { px: 1, colour: GOLD[2] });
}
function named(g: Ctx, geo: Geo, name: string, x: number, y: number): void {
  const px = [geo.nameH >= 19 ? 2 : 1, 1].find((p) => widthOf(g, name, p, true) <= geo.fw - 2) ?? 1;
  write(g, name, x + geo.w / 2, y + geo.nameY + Math.round((geo.nameH - px * 8) / 2) - 2, {
    px,
    bold: true,
    align: "center",
  });
}
function chip(g: Ctx, text: string, x: number, y: number, back: string, ink: string): number {
  const w = widthOf(g, text, 2, true) + 12;
  R(g, x - 1, y - 1, w + 2, 22, INK);
  R(g, x, y, w, 20, back);
  write(g, text, x + 6, y + 2, { px: 2, bold: true, colour: ink, shadow: false });
  return w;
}

export function cardPicture(cat: Catalog, entry: Entry, who: string, zone?: string): HTMLCanvasElement {
  const { c, g } = stage();
  const geo = geoOf(7);
  const top = 300 - geo.h;
  board(g, 300);
  drawCard(g, geo, entry, entry.figure, 30, top);
  named(g, geo, entry.name, 30, top);
  const x = 30 + geo.w + 28;
  const colour = RARITIES[entry.rarity].colour;
  chip(g, entry.rarity, x, 70, colour, INK);
  const px = [4, 3, 2].find((p) => widthOf(g, entry.name, p, true) <= W - x - 20) ?? 2;
  write(g, entry.name, x, 104, { px, bold: true });
  write(g, `Level ${entry.level} of ${LEVELS.most}`, x, 110 + px * 11, { px: 2, colour: LEAF });
  let tx = x;
  for (const id of entry.traits)
    tx += chip(g, traitIn(cat, id).name, tx, 144 + px * 11, mix(colour, INK, 0.6), CREAM) + 8;
  write(g, `Collected by ${who}`, x, 232, { px: 2, bold: true });
  const got = entry.first
    ? new Date(entry.first.at).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: zone,
      })
    : null;
  if (got) write(g, `First got ${got}`, x, 258, { px: 2, colour: mix(CREAM, PLUM, 0.3) });
  foot(g);
  return c;
}

export function showcasePicture(shown: readonly Entry[], tally: Tally, who: string): HTMLCanvasElement {
  const { c, g } = stage();
  const geo = geoOf(3);
  const gap = 8;
  const left = Math.round((W - (shown.length * (geo.w + gap) - gap)) / 2);
  const top = 290 - geo.h;
  board(g, 290);
  write(g, `${who}'s showcase`, 24, 26, { px: 3, bold: true });
  write(g, `${tally.owned} of ${tally.of} figures`, 24, 66, { px: 2, colour: GOLD[2] });
  shown.forEach((entry, n) => {
    const x = left + n * (geo.w + gap);
    drawCard(g, geo, entry, entry.figure, x, top);
    named(g, geo, entry.name, x, top);
  });
  foot(g);
  return c;
}

const blobOf = (c: HTMLCanvasElement): Promise<Blob> =>
  new Promise((done, failed) => c.toBlob((b) => (b ? done(b) : failed(new Error("no picture"))), "image/png"));

// The picture with what can be done with it: copied, saved, or on a phone handed to another app.
export function sharePanel(picture: HTMLCanvasElement, file: string, life: Scope, close: () => void): HTMLElement {
  const told = el("span", "k-dim", { role: "status" });
  const say = (text: string): void => void (told.textContent = text);
  const copy = button("sm", ["Copy"], () => {
    void (async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blobOf(picture) })]);
        sfx.pop();
        say("Copied. Paste it anywhere.");
      } catch {
        say("This browser would not copy it. Save it instead.");
      }
    })();
  });
  const save = button("blue sm", ["Save"], () => {
    void (async () => {
      const url = URL.createObjectURL(await blobOf(picture));
      el("a", "", { href: url, download: file }).click();
      life.after(4000, () => URL.revokeObjectURL(url));
      say("Saved.");
    })();
  });
  const send = button("green sm", ["Send"], () => {
    void (async () => {
      try {
        await navigator.share({ files: [new File([await blobOf(picture)], file, { type: "image/png" })] });
      } catch {}
    })();
  });
  const probe = new File([], file, { type: "image/png" });
  const sends = typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
  const shown = el("canvas", "k-px", { width: picture.width, height: picture.height });
  shown.getContext("2d")?.drawImage(picture, 0, 0);
  // Never a size between: whole, or half where the window is too narrow for it whole.
  shown.style.width = `min(100%, ${picture.width / EACH}px)`;
  const root = el(
    "div",
    "co",
    { role: "dialog", "aria-label": "Share" },
    el(
      "div",
      "co-share",
      {},
      shown,
      el("div", "k-row", {}, ...(sends ? [send] : []), copy, save, button("wood sm", ["Back"], close)),
      told,
    ),
  );
  life.on(root, "click", (e) => {
    if (e.target === root) close();
  });
  sfx.open();
  return root;
}
