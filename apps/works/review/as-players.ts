/**
 * Whether a page being measured is as a player's is (`real-firefox.ts`), judged in one place: every
 * scene asks here before it records, and of its frames after, and is refused with words for each thing
 * that is not, so that no table rests on a page in a state no player's is in. Three tables once did:
 * a page without the window's focus (resting at 20 frames a second), a recording begun after the press
 * it was for, and a page built without its land's workers (drawing the far rungs' pictures itself).
 *
 * A player's page has the window's focus and is not resting; draws with WebGL on a graphics card (not
 * the 2D painter, nor a software renderer); draws its picture at the screen's own resolution (not one
 * lowered for frames that ran short, now or kept from before); fills the window asked for, a CSS pixel
 * to the screen pixels asked; was built by the image's own build (`build-pages.ts`: its guard's tag in
 * its head); and has its land's workers, answering. A scene that means to measure a resting page, or a
 * lowered picture, asks for it by name.
 *
 * A fresh profile's picture is drawn with at most `PIXEL_CAP` backing pixels, so at 4K close in it is
 * below the screen's resolution (6 of 12 pixels to an art pixel). That is a player's page, and passes;
 * the state says the picture's real resolution and why, so a table at 4K says what it measured.
 */
import { type Below, PIXEL_CAP } from "../src/resolution.ts";

/** What the page says of itself (`handles.ts`, `works.player()`). */
export interface PlayerFacts {
  readonly focus: boolean;
  readonly resting: boolean;
  /** Its painter: on a graphics card (WebGL) or the 2D painter, the card's renderer, and whether the card draws fine (hardware, not software); null before it opened. */
  readonly painter: { readonly webgl: boolean; readonly renderer: string; readonly fine: boolean } | null;
  /**
   * The picture: whether its budget was lowered for frames that ran short (now or kept from before);
   * its pixels to an art pixel (`scale`) of the screen's (`z`); and why fewer, if fewer (`resolution.ts`).
   */
  readonly resolution: {
    readonly lowered: boolean;
    readonly scale: number;
    readonly z: number;
    readonly below: Below | null;
  };
  readonly screen: { readonly w: number; readonly h: number; readonly dpr: number };
  /** Whether the pages' guard's tag is in its head: a page the image's build made. */
  readonly guard: boolean;
  /** The land's workers: how many run, and whether they answered a block asked of them; null with no country here. */
  readonly workers: { readonly live: number; readonly answered: boolean } | null;
}

/** What a scene asks: the window (its CSS pixels and screen pixels to one), and a resting page or a lowered picture where it means to measure one. */
export interface Asked {
  readonly screen: { readonly w: number; readonly h: number; readonly dpr: number };
  readonly resting?: boolean;
  readonly lowered?: boolean;
  /** False: a page given no land workers (`?workers=0`, a browser that starts none), measured as such. */
  readonly workers?: boolean;
}

/** Each thing about a page that is not as a player's, in words; none: it is. */
export function notAsPlayers(f: PlayerFacts, asked: Asked): string[] {
  const wrong: string[] = [];
  if (!f.focus) wrong.push("it does not have the window's focus, so it rests at 20 frames a second");
  else if (f.resting && asked.resting !== true)
    wrong.push("it is resting (nobody at it for two minutes): 20 frames a second");
  if (f.painter === null) wrong.push("its painter has not opened");
  else if (!f.painter.webgl) wrong.push("it draws with the 2D painter, not WebGL on a graphics card");
  else if (!f.painter.fine) wrong.push(`its graphics card is a software renderer (${f.painter.renderer || "unnamed"})`);
  if (f.resolution.lowered && asked.lowered !== true)
    wrong.push(
      "its picture's resolution is lowered (for frames that ran short, now or kept in its profile from before)",
    );
  const s = asked.screen;
  if (f.screen.w !== s.w || f.screen.h !== s.h || f.screen.dpr !== s.dpr)
    wrong.push(`its window is ${f.screen.w}x${f.screen.h}@${f.screen.dpr}, not the ${s.w}x${s.h}@${s.dpr} asked`);
  if (!f.guard)
    wrong.push(
      "it was not built by the image's build (no guard in its head): build it with `bun apps/works/review/build-tour.ts <site>`",
    );
  if (f.workers === null) wrong.push("it has no country, so no land workers to judge");
  else if (asked.workers === false) {
    if (f.workers.live > 0) wrong.push(`it has ${f.workers.live} land workers, where none were asked for`);
  } else if (!f.workers.answered)
    wrong.push(
      f.workers.live === 0
        ? "its land workers did not start (is `land.worker.js` beside it?), so it draws the far rungs itself"
        : `its land workers (${f.workers.live}) did not answer`,
    );
  return wrong;
}

/** A recorded frame, as far as this judges it (`record.ts`). */
export interface Framed {
  readonly resting: boolean;
  readonly lowered: boolean;
}

/** What of a recording's frames is not as a player's: frames resting, or with the picture lowered, that the scene did not ask for. */
export function framesNotAsPlayers(rows: readonly Framed[], asked: Asked): string[] {
  const wrong: string[] = [];
  const resting = rows.filter((r) => r.resting).length;
  if (resting > 0 && asked.resting !== true) wrong.push(`${resting} of its ${rows.length} frames rested`);
  const lowered = rows.filter((r) => r.lowered).length;
  if (lowered > 0 && asked.lowered !== true)
    wrong.push(`${lowered} of its ${rows.length} frames were drawn at a lowered resolution`);
  return wrong;
}

const BELOW: Record<Below, string> = {
  cap: `the ${PIXEL_CAP.toLocaleString("en")}-pixel cap`,
  lowered: "lowered for frames that ran short",
  resting: "resting",
  art: "art pixels only on this device",
};

/** The picture's resolution in words: the screen's, or so many of the screen's pixels to an art pixel and why. */
function pictureOf(r: PlayerFacts["resolution"]): string {
  if (r.below === null) return "the picture at the screen's resolution";
  return `the picture at ${r.scale} of ${r.z} pixels to an art pixel (${BELOW[r.below]})`;
}

/** The state of a page in words, as a table of its frames says it: what it was measured as. */
export function stateOf(f: PlayerFacts): string {
  const painter =
    f.painter === null
      ? "no painter"
      : f.painter.webgl
        ? `WebGL on ${f.painter.renderer || "a card"}`
        : "the 2D painter";
  const workers =
    f.workers === null
      ? "no land workers"
      : `${f.workers.live} land workers${f.workers.answered ? ", answering" : ", not answering"}`;
  return [
    f.focus ? "focused" : "without the focus",
    f.resting ? "resting" : "awake",
    painter,
    pictureOf(f.resolution),
    `${f.screen.w}x${f.screen.h}@${f.screen.dpr}`,
    f.guard ? "built by the image's build" : "not built by the image's build",
    workers,
  ].join(", ");
}
