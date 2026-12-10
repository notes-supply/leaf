/**
 * The critters' pictures on the town's ground, for judging them together (`dev.ts`):
 * `?sheet=critters` every species in every form, plain and moonlit, at its own size and four times it;
 * `?sheet=critters-habitats` each habitat's cast together, in its first form;
 * `?sheet=critters-starters` the three a new player chooses between, growing up;
 * `?sheet=critters-moonlit` each form plain beside moonlit, at its own size and four times it, on the town's ground at
 * dusk and on a dark card;
 * `?sheet=critters-rig` every picture the rig makes of each: standing, a breath later, casting, fallen, hit, dark;
 * `?sheet=critters-rows` every picture typed in `critters.txt`, kept or not, at 1, 2 and 4 times.
 */
import { HABITATS } from "@sequoia-leaf/critters/shapes.ts";
import { SPECIES, type Told } from "@sequoia-leaf/critters/species.ts";
import { critterFrames } from "@sequoia-leaf/figures/critterpics.ts";
import { CRITTER_PICTURES, MOONLIT_PAL } from "@sequoia-leaf/figures/critters.ts";
import { FIGURE_PAL } from "@sequoia-leaf/figures/pal.ts";
import { CREAM, GREEN, INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined } from "@sequoia-leaf/kit/pix.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import { type Ctx, makeCanvas, must } from "@sequoia-leaf/kit/util.ts";

/** The town's ground. */
const GROUND = GREEN[2];
const SAID = { colour: CREAM, shadow: INK } as const;

const pic = (rows: readonly string[], moonlit = false): HTMLCanvasElement =>
  outlined(bitmap(rows, moonlit ? MOONLIT_PAL : FIGURE_PAL), INK);
/** A form of a species as the rig bakes it, standing. */
const formPic = (s: Told, form: number, moonlit = false): HTMLCanvasElement =>
  critterFrames(s.id, form, moonlit).idle[0];

/** A picture `k` times its size, its feet on `foot` and its middle at `x`. */
function stand(g: Ctx, c: HTMLCanvasElement, x: number, foot: number, k: number): void {
  g.drawImage(c, Math.round(x - (c.width * k) / 2), foot - c.height * k, c.width * k, c.height * k);
}

function sheet(w: number, h: number): { c: HTMLCanvasElement; g: Ctx } {
  const made = makeCanvas(w, h);
  made.g.fillStyle = GROUND;
  made.g.fillRect(0, 0, w, h);
  return made;
}

function show(c: HTMLCanvasElement): void {
  c.id = "sheet";
  c.style.cssText = `position:absolute;left:0;top:0;width:${c.width}px;height:${c.height}px;image-rendering:pixelated;z-index:99`;
  must(document.body, "body").append(c);
  document.body.style.overflow = "auto";
  document.documentElement.style.overflow = "auto";
  // The page hands its own picture over, whole, whatever the window's size.
  Object.assign(window, { grove: { snap: () => c.toDataURL("image/png") } });
}

/** Every species a row: each form at its own size and four times it, plain, then the same moonlit. */
function showAll(): void {
  const FORM_W = 150;
  const HALF = 3 * FORM_W;
  const NAMES = 118;
  const rows = SPECIES.map((s) => {
    const tall = Math.max(...s.forms.map((_, i) => formPic(s, i + 1).height));
    return { s, h: tall * 4 + 30 };
  });
  const { c, g } = sheet(
    NAMES + HALF * 2,
    rows.reduce((sum, r) => sum + r.h, 22),
  );
  write(g, "plain", NAMES + 4, 4, SAID);
  write(g, "moonlit", NAMES + HALF + 4, 4, SAID);
  let y = 22;
  for (const { s, h } of rows) {
    const foot = y + h - 14;
    write(g, s.name, 6, y + 6, SAID);
    write(g, s.rarity, 6, y + 20, SAID);
    s.forms.forEach((form, i) => {
      for (const moon of [false, true]) {
        const x = NAMES + (moon ? HALF : 0) + i * FORM_W;
        const p = formPic(s, i + 1, moon);
        stand(g, p, x + 16, foot, 1);
        stand(g, p, x + 88, foot, 4);
        if (!moon) write(g, `${form.name} ${form.from}`, x + 4, foot + 3, SAID);
      }
    });
    y += h;
  }
  show(c);
}

/** Each habitat's cast in a line, three times its size, in its first form. */
function showHabitats(): void {
  const BAND = 128;
  const { c, g } = sheet(460, HABITATS.length * BAND);
  HABITATS.forEach((habitat, row) => {
    const foot = (row + 1) * BAND - 26;
    write(g, habitat, 6, row * BAND + 4, SAID);
    let x = 20;
    for (const s of SPECIES.filter((sp) => sp.lives.includes(habitat))) {
      const p = formPic(s, 1);
      stand(g, p, x + (p.width * 3) / 2, foot, 3);
      write(g, s.name, x, foot + 4, SAID);
      x += Math.max(p.width * 3, 70) + 22;
    }
  });
  show(c);
}

/** The three starters side by side, each growing up, four times their size with their own size beside. */
function showStarters(): void {
  const starters = SPECIES.filter((s) => s.starter === true);
  const COL = 330;
  const { c, g } = sheet(starters.length * COL, 330);
  starters.forEach((s, col) => {
    const x0 = col * COL;
    write(g, s.name, x0 + 10, 8, { ...SAID, px: 2 });
    write(g, s.quip, x0 + 10, 34, SAID);
    let x = x0 + 14;
    s.forms.forEach((form, i) => {
      const p = formPic(s, i + 1);
      stand(g, p, x + (p.width * 4) / 2, 290, 4);
      stand(g, p, x + (p.width * 4) / 2, 290 - p.height * 4 - 10, 1);
      write(g, `${form.name} ${form.from}`, x, 296, SAID);
      x += p.width * 4 + 12;
    });
  });
  show(c);
}

/** The town's ground under its dusk (`apps/town/src/draw.ts`), and a card's dark (`--k-plum`). */
const DUSK = "rgba(20,10,28,0.34)";
const CARD = "#171025";

/** Two forms a row, each plain then moonlit, at its own size and four times it: on the ground at dusk, then on a dark card. */
function showMoonlit(): void {
  const forms = SPECIES.flatMap((s) => s.forms.map((form, i) => ({ s, form, n: i + 1 })));
  const HALF = 250;
  const CELL = HALF * 2;
  const ROW = 104;
  const { c, g } = sheet(CELL * 2, Math.ceil(forms.length / 2) * ROW);
  g.fillStyle = DUSK;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = CARD;
  for (const x of [HALF, CELL + HALF]) g.fillRect(x, 0, HALF, c.height);
  forms.forEach(({ s, form, n }, i) => {
    const x0 = (i % 2) * CELL;
    const foot = (Math.floor(i / 2) + 1) * ROW - 8;
    write(g, form.name, x0 + 4, foot - ROW + 12, SAID);
    for (const x of [x0, x0 + HALF]) {
      const [plain, moon] = [formPic(s, n), formPic(s, n, true)];
      stand(g, plain, x + 14, foot, 1);
      stand(g, moon, x + 40, foot, 1);
      stand(g, plain, x + 104, foot, 4);
      stand(g, moon, x + 198, foot, 4);
    }
  });
  show(c);
}

/** Every form a row, three times its size: standing, a breath later, casting, fallen, hit, sore, dark, and facing left. */
function showRig(): void {
  const forms = SPECIES.flatMap((s) => s.forms.map((form, i) => ({ s, form, n: i + 1 })));
  const COL = 96;
  const { c, g } = sheet(110 + 8 * COL, forms.length * 76 + 20);
  ["stands", "breathes", "casts", "fallen", "hit", "sore", "not met", "faces left"].forEach((said, i) => {
    write(g, said, 110 + i * COL, 4, SAID);
  });
  forms.forEach(({ s, form, n }, row) => {
    const foot = 20 + (row + 1) * 76 - 6;
    const f = critterFrames(s.id, n);
    write(g, form.name, 6, foot - 30, SAID);
    const pics = [...f.idle, f.cast, f.fallen, f.flash, f.hurt, f.dark, critterFrames(s.id, n, false, true).idle[0]];
    pics.forEach((p, i) => {
      stand(g, p, 110 + i * COL + 40, foot, 3);
    });
  });
  show(c);
}

/** Every picture in the file, by name: plain at 1, 2 and 4 times, and moonlit at 4. */
function showRows(): void {
  const CELL_W = 300;
  const CELL_H = 110;
  const COLS = 4;
  const names = [...CRITTER_PICTURES.keys()];
  const { c, g } = sheet(COLS * CELL_W, Math.ceil(names.length / COLS) * CELL_H);
  names.forEach((name, i) => {
    const x = (i % COLS) * CELL_W;
    const y = Math.floor(i / COLS) * CELL_H;
    const foot = y + CELL_H - 8;
    const rows = CRITTER_PICTURES.get(name) ?? [];
    const plain = pic(rows);
    stand(g, plain, x + 18, foot, 1);
    stand(g, plain, x + 62, foot, 2);
    stand(g, plain, x + 142, foot, 4);
    stand(g, pic(rows, true), x + 244, foot, 4);
    write(g, `${name}  ${plain.width - 2}x${plain.height - 2}`, x + 4, y + 2, SAID);
  });
  show(c);
}

export function showCritters(part: string): void {
  if (part === "critters-rows") showRows();
  else if (part === "critters-rig") showRig();
  else if (part === "critters-moonlit") showMoonlit();
  else if (part === "critters-habitats") showHabitats();
  else if (part === "critters-starters") showStarters();
  else showAll();
}
