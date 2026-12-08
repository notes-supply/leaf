/**
 * Under the page's picture while the view moves between the yard's near steps and the country's
 * driving rung (`camera.ts`, `glide.ts`): the rung, drawn as it is and live, at the screen's own
 * pixels, the point the move goes about (where you are drawn) on the same place of the country as in
 * the near view over it. The near view shrinks to it or grows from it, never larger than its own
 * pixels, and the rung shows round it; once the move ends, it goes.
 *
 * The rung is laid from the far map's tiles (`map/ahead.ts`, made ahead from the trap's call) on a
 * canvas a little larger than the screen, moved under it as the point does, so a move's frames draw no
 * land; the yard's plan as the rung lays it on a canvas of its own over that. The canvas is laid ahead
 * too, a few tiles a frame (`rungAhead`), so the move's first frame lays next to nothing.
 */
import { screenFrameMs } from "@sequoia-leaf/kit/pace.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";

import { planAt, plansAhead, rungAheadPx } from "./far.ts";
import { youAt } from "./figure/you.ts";
import { layout } from "./layout.ts";
import { countryFar } from "./map/country.ts";
import type { Scale } from "./map/draw.ts";
import { toCountry } from "./origin.ts";
import { picture, stage } from "./picture.ts";
import { lap } from "./spent.ts";
import { S, toPage, toYard } from "./state.ts";

type Canvas = ReturnType<typeof makeCanvas>;
/**
 * The canvases under the picture, and whether they show (a move between the near steps and the rungs is
 * on); the screen at the driving rung its first picture is made ahead for (`rungAhead`), and since when
 * the move out has waited for it (`rungWaits`).
 */
const under: { land: Canvas | null; plan: Canvas | null; shown: boolean; view: Scale | null; since: number | null } = {
  land: null,
  plan: null,
  shown: false,
  view: null,
  since: null,
};
/** The most milliseconds of a frame the driving rung is made ahead in, from the trap's call (`rungAhead`), and the share of the screen's frame time it takes below that: its own, never less beside the far map's (`farAheadUntil`). */
const RUNG_MS = 2;
const RUNG_SHARE = 1 / 4;
/** The same while the move out waits for it: the near view has little else to do. */
const WAITING_MS = 8;
const WAITING_SHARE = 0.6;
/** The longest the move out waits for the rung's first picture, in milliseconds: past it, it goes, what is not drawn drawn as it shows. */
const RUNG_MOST = 1000;
/** The most tiles of the rung laid ahead a frame on the canvas under the move out. */
const LAY_AHEAD = 6;

/** A canvas under the picture, the screen's pixels to its own, taking no press. */
function underCanvas(id: string): Canvas {
  const made = makeCanvas(1, 1, true);
  made.c.id = id;
  Object.assign(made.c.style, {
    position: "fixed",
    left: "0",
    top: "0",
    pointerEvents: "none",
    imageRendering: "pixelated",
    transformOrigin: "0 0",
  });
  return made;
}

/** A canvas laid with its corner `x`, `y` screen pixels from the screen's, each of its pixels one of the screen's. */
function lay(c: HTMLCanvasElement, x: number, y: number, dpr: number): void {
  Object.assign(c.style, {
    width: `${c.width / dpr}px`,
    height: `${c.height / dpr}px`,
    transform: `translate(${x / dpr}px, ${y / dpr}px)`,
  });
  c.hidden = false;
}

/** The screen at the rung of `px` screen pixels a tile: the point `about` (CSS pixels) on the same place of the country as the near view has it. */
function underView(px: number, about: Pt): Scale {
  const dpr = window.devicePixelRatio || 1;
  const [w, h] = [Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr)];
  // The country's tile under the point, at the rung's scale on the same pixel of the screen.
  const yard = toYard(about.x, about.y);
  const at = toCountry(yard.x, yard.y);
  return {
    s: px,
    c: { x: Math.round((at.x / 16) * px - about.x * dpr), y: Math.round((at.y / 16) * px - about.y * dpr) },
    w,
    h,
  };
}

/**
 * From the trap's call until the move out, in the frame's time after the far map's own (`until`, and
 * never less than its own; more while the move waits for it, `rungWaits`): the driving
 * rung's first picture made ahead (`CountryFar.prepare`) where the move will show it, about where you
 * are drawn (the point it goes about); and the canvas under the move laid ahead from what is drawn of
 * it, a few tiles a frame, while no move shows it. So neither the move's first frame nor the rung's
 * draws or lays more than what came since.
 */
export function rungAhead(g: Painter, until: number): void {
  // Your yard's plan at the rungs that draw it, made ahead too, in what is left (`far.ts`).
  plansAhead(g, S.world, layout(S.world), until);
  const px = rungAheadPx();
  const far = countryFar.now;
  if (px === null || far === null) {
    Object.assign(under, { view: null, since: null });
    return;
  }
  const [ms, share] = under.since === null ? [RUNG_MS, RUNG_SHARE] : [WAITING_MS, WAITING_SHARE];
  const end = Math.max(until, performance.now() + Math.min(ms, screenFrameMs() * share));
  const c = youAt();
  const view = underView(px, c === null ? { x: window.innerWidth / 2, y: window.innerHeight / 2 } : toPage(c.x, c.y));
  under.view = view;
  far.prepare(g, view, performance.now(), end);
  if (!under.shown) far.layUnder((under.land ??= underCanvas("under")), view, LAY_AHEAD, end);
}

/**
 * Whether the move out to the driving rung waits a frame for its first picture (`camera.ts`, as the way
 * back in waits for the near floor): until every tile of the screen there, about you, is drawn
 * (`rungAhead`), and no longer than `RUNG_MOST`. Never where nothing is made ahead.
 */
export function rungWaits(now = performance.now()): boolean {
  const view = under.view;
  if (view === null || countryFar.now?.drawn(view) !== false) {
    under.since = null;
    return false;
  }
  under.since ??= now;
  return now - under.since < RUNG_MOST;
}

/** Draws the rung of `px` screen pixels a tile under the picture, the point `about` (CSS pixels) where the near view has it. */
export function drawUnder(px: number, about: Pt): void {
  const far = countryFar.now;
  const g = stage.on?.p;
  if (far === null || g === undefined) return;
  lap("page");
  under.shown = true;
  const land = (under.land ??= underCanvas("under"));
  const plan = (under.plan ??= underCanvas("under-plan"));
  if (plan.c.nextElementSibling !== picture.canvas || land.c.nextElementSibling !== plan.c)
    picture.canvas.before(land.c, plan.c);
  const dpr = window.devicePixelRatio || 1;
  const view = underView(px, about);
  const corner = view.c;
  far.ownLand(S.world.land, layout(S.world).owned);
  const laid = far.under(g, land, view, performance.now());
  lay(land.c, laid.x - corner.x, laid.y - corner.y, dpr);
  lap("under land");
  // The yard's plan over it as the rung lays it, from 2 pixels a tile: so nothing changes as the rung is taken.
  if (px < 2) {
    plan.c.hidden = true;
    lap("under plan");
    return;
  }
  const pic = planAt(S.world, layout(S.world), px);
  if (plan.c.width !== pic.width || plan.c.height !== pic.height)
    [plan.c.width, plan.c.height] = [pic.width, pic.height];
  plan.g.clearRect(0, 0, pic.width, pic.height);
  plan.g.drawImage(pic, 0, 0);
  // The yard's corner, in the country's pixels.
  const at0 = toCountry(0, 0);
  lay(plan.c, Math.round((at0.x / 16) * px) - corner.x, Math.round((at0.y / 16) * px) - corner.y, dpr);
  lap("under plan");
}

/** The move has ended: nothing is under the picture. */
export function hideUnder(): void {
  under.shown = false;
  for (const c of [under.land, under.plan]) if (c !== null) c.c.hidden = true;
}
