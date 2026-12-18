/**
 * The words over the yard, in the guild's font, on a canvas of their own over the picture (`scene.ts`
 * draws the picture): the plots' names and prices, people's name plates, what the gnomes say, why the
 * thing in hand cannot go where it is pointed, a nudge, and what floats up from a piece.
 */
import { INK, SKY } from "@sequoia-leaf/kit/palette.ts";
import { bubble, bubbleSize, wrap } from "@sequoia-leaf/kit/signs.ts";
import { widthOf, write } from "@sequoia-leaf/kit/text.ts";
import { clamp, type Ctx } from "@sequoia-leaf/kit/util.ts";

import { walkers } from "./actors.ts";
import { TILE } from "./art/belts.ts";
import { plotWords } from "./borders.ts";
import { inView } from "./camera.ts";
import { floaters } from "./fx.ts";
import { walkerOrigin } from "./gate-walk.ts";
import { otherNameplates } from "./people.ts";
import { wipes } from "./scene.ts";
import { signpostTip } from "./square-press.ts";
import { builds, eyeX, eyeY, S, tileTip } from "./state.ts";
import { yardOnly } from "./ui/rungs.ts";

/** A dark plate with a line on it, centred over a point of the canvas. */
function plate(ctx: Ctx, text: string, x: number, y: number, px: number, colour: string): void {
  const wide = ctx.canvas.width;
  const lines = wrap(ctx, text, Math.min(wide - 12 * px, 150 * px), px);
  const w = lines.reduce((m, l) => Math.max(m, widthOf(ctx, l, px)), 0) + 8 * px;
  const h = (lines.length * 11 + 5) * px;
  const left = clamp(Math.round(x - w / 2), 2 * px, Math.max(2 * px, wide - w - 2 * px));
  const top = Math.max(2 * px, Math.round(y - h));
  ctx.fillStyle = INK;
  ctx.fillRect(left - px, top, w + 2 * px, h);
  ctx.fillRect(left, top - px, w, h + 2 * px);
  ctx.fillStyle = "#1f1226";
  ctx.fillRect(left, top, w, h);
  ctx.fillStyle = SKY[2];
  ctx.fillRect(left, top, w, px);
  lines.forEach((line, n) => write(ctx, line, left + 4 * px, top + (3 + n * 11) * px, { px, colour, shadow: false }));
}

/** What the words' canvas shows, as a line that changes when any of it does; and each thing on it, to be written. */
const shown: { written: string | null } = { written: null };
/** A street prompt uses this same canvas. Even an empty yard must repaint after it. */
export function forgetWords() {
  shown.written = null;
}
const todo: (() => void)[] = [];

/**
 * The words over the yard, on a canvas of their own as big as the screen: written again only when
 * what they say, or where, has changed. `clear` is how far down the interface covers the top of
 * the screen, in the canvas's pixels.
 */
export function drawWords(ctx: Ctx, px: number, clear: number): void {
  const z = S.view.z;
  const cx = eyeX();
  const cy = eyeY();
  const wide = ctx.canvas.width;
  todo.length = 0;
  const at: Words = { ctx, px, z, cx, cy, wide };
  let key = `${wipes()}${plotWords(ctx, S.world, cx, cy, z, px, S.borders, todo)}${otherNameplates(ctx, cx, cy, z, px, wide, todo)}`;
  key += sayings(at);
  const why = whyNot(at);
  key += why.key + nudgeWords(at, why.said, clear) + floating(at);
  if (key !== "") key = `${wide},${ctx.canvas.height},${px}${key}`;
  if (key === shown.written) return;
  shown.written = key;
  ctx.clearRect(0, 0, wide, ctx.canvas.height);
  for (const say of todo) say();
}

/** What every line of words is written for: the canvas, its pixels to a letter's, the view's zoom and corner, and its width. */
interface Words {
  readonly ctx: Ctx;
  readonly px: number;
  readonly z: number;
  readonly cx: number;
  readonly cy: number;
  readonly wide: number;
}

/** What the gnomes say, each in a bubble over its head; gives back what they show, for the key. */
function sayings({ ctx, px, z, cx, cy, wide }: Words): string {
  let key = "";
  const o = walkers.length ? walkerOrigin() : null;
  if (!o) return key;
  for (const a of walkers) {
    if (!a.say || a.hidden?.(a)) continue;
    const hx = Math.round((o.x + a.x - cx) * z);
    const hy = Math.round((o.y + a.y - cy - 18 - (a.carrying ? 7 : 0)) * z);
    if (hx < 0 || hx >= wide || hy < 0 || hy >= ctx.canvas.height) continue;
    const alpha = clamp(a.sayFor / 0.25, 0, 1);
    key += `|${a.say}|${hx},${hy},${alpha}`;
    todo.push(() => {
      const lines = wrap(ctx, a.say, 100 * px, px);
      const size = bubbleSize(ctx, lines, px);
      ctx.globalAlpha = alpha;
      bubble(
        ctx,
        lines,
        clamp(hx - Math.round(size.w / 2), 2 * px, Math.max(2 * px, wide - size.w - 2 * px)),
        Math.max(2 * px, hy - size.h - 3 * px),
        px,
        hx,
      );
      ctx.globalAlpha = 1;
    });
  }
  return key;
}

/** Why the thing in hand cannot go where it is pointed: over the first of the pieces in hand that cannot go. */
function whyNot({ ctx, px, z, cx, cy }: Words): { key: string; said: boolean } {
  const why = S.run?.why ?? (S.run ? null : S.aim?.why);
  const stuck = S.group?.at[S.group.why.findIndex((r) => r !== null)];
  const where = S.run ? (S.run.legs.at(-1) ?? S.run.turns.at(-1) ?? S.aim) : (stuck ?? S.aim);
  if (!why || !where || !(builds(S.tool) || S.group)) return { key: "", said: Boolean(why) && S.tool !== null };
  const x = (where.x * TILE + 8 - cx) * z;
  const y = (where.y * TILE - 4 - cy) * z;
  todo.push(() => plate(ctx, why, x, y, px, "#f4a08c"));
  return { key: `|${why}|${x},${y}`, said: S.tool !== null };
}

/** The lesson's card at the top left (`#track`), in the words' pixels: a lesson's bubble never goes under it. */
function trackBox(): { x0: number; y0: number; x1: number; y1: number } | null {
  const r = document.getElementById("track")?.getBoundingClientRect();
  if (!r || r.width === 0) return null;
  const k = S.view.dpr;
  return {
    x0: Math.floor(r.left * k),
    y0: Math.floor(r.top * k),
    x1: Math.ceil(r.right * k),
    y1: Math.ceil(r.bottom * k),
  };
}

/** Whether a point of the page is in view, with nothing to spare: where a tip may stand over what it points at. */
const seen = (x: number, y: number): boolean => inView(x, y, 0);

/**
 * A lesson's tip over its tile, or the square's signpost's for a member with no home (`square-press.ts`),
 * unless the member is being told why something cannot go where they pointed (`quiet`), or the page is a
 * map (`yardOnly`).
 */
function nudgeWords({ ctx, px, z, cx, cy, wide }: Words, quiet: boolean, clear: number): string {
  const tip = yardOnly(tileTip() ?? signpostTip(seen));
  if (!tip || quiet) return "";
  const { text } = tip;
  const hx = Math.round((tip.x - cx) * z);
  const hy = Math.round((tip.y - cy) * z);
  const below = Math.round((tip.under - cy) * z);
  const bob = Math.round(Math.sin(S.t * 3)) * px;
  const card = trackBox();
  todo.push(() => {
    const lines = wrap(ctx, text, Math.min(130 * px, wide - 16 * px), px);
    const size = bubbleSize(ctx, lines, px);
    const over = hy - size.h - 4 * px + bob;
    // Under the thing it points at, if there is no room over it; and clear of the interface even
    // then, when the thing itself is under it.
    const left = clamp(hx - Math.round(size.w / 2), 2 * px, Math.max(2 * px, wide - size.w - 2 * px));
    const top = over < clear + 2 * px ? Math.max(below + bob, clear + 2 * px) : over;
    const under = card && left < card.x1 && left + size.w > card.x0 && top < card.y1 && top + size.h > card.y0;
    bubble(ctx, lines, left, under ? card.y1 + 2 * px : top, px, hx);
  });
  return `|${text}|${hx},${hy},${bob},${clear},${card?.y1 ?? 0}`;
}

/** What floats up from a piece: a refund, a plot's name, a blueprint saved. */
function floating({ ctx, px, z, cx, cy, wide }: Words): string {
  let key = "";
  for (const f of floaters) {
    const at = Math.round((f.x - cx) * z);
    const y = Math.round((f.y - cy) * z);
    const alpha = clamp((f.ttl - f.life) / 0.4, 0, 1);
    key += `|${f.text}|${f.col},${at},${y},${alpha}`;
    todo.push(() => {
      const lines = wrap(ctx, f.text, wide - 12 * px, px, true);
      ctx.globalAlpha = alpha;
      lines.forEach((line, i) => {
        const half = Math.round(widthOf(ctx, line, px, true) / 2) + 2 * px;
        write(ctx, line, clamp(at, half, Math.max(half, wide - half)), y + (i - lines.length) * 11 * px, {
          px,
          bold: true,
          colour: f.col,
          align: "center",
          edge: INK,
        });
      });
      ctx.globalAlpha = 1;
    });
  }
  return key;
}
