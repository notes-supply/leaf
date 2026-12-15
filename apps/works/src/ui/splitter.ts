/**
 * A splitter's own part of its card: its three ways out round its picture, as they lie in the yard,
 * each a button that moves it on a step (`ways.ts`).
 */
import { BACK, type Dir, direction, goal, GOALS, LEFT, RIGHT, sideName, SPLITTER } from "@sequoia-leaf/factory";
import { type Block, link, type Mention, thing } from "@sequoia-leaf/kit/card.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { beltTile, gradedTop, hoodOf, woodOf } from "../art/belts.ts";
import type { Art } from "../art/index.ts";
import { FLAG_AT } from "../art/machines.ts";
import { type Each, ofRound } from "../shares/shares.ts";
import { pic } from "./parts.ts";

/** A splitter's ways out (ahead, left, right) as its card shows them: its picture, and each way shut, turned in, led somewhere, and the way put first. */
export interface WaysPrint {
  readonly tile: number;
  readonly arms: number;
  readonly dir: Dir;
  readonly tint: number;
  readonly shut: readonly boolean[];
  readonly ins: readonly boolean[];
  readonly led: readonly boolean[];
  /** Neighbouring pieces in compass order, starting at east. */
  readonly beside: readonly (Mention | null)[];
  readonly fed: boolean;
  /** The way put first (0 ahead, 1 left, 2 right), or -1. */
  readonly first: number;
  /** Each way's share (ahead, left, right) where it has shares (`shares/shares.ts`); null where it sends in turn. */
  readonly shares: Each | null;
}

/** Where on a card each side of a splitter is, round its picture: east, south, west, north. */
const SIDES = ["2 / 3", "3 / 2", "2 / 1", "1 / 2"] as const;
const TUNNEL_INPUTS = GOALS[goal("widemouths")]?.title ?? "";

/**
 * What a way's button says, and its colour: shut, turned in, put first, open with nothing to take
 * from it, or open: with shares, its share of a round ("1 of 6", slate for none).
 */
function wayLook(ways: WaysPrint, k: number, side: Dir): { readonly state: string; readonly look: string } {
  if (ways.shut[k] === true) return { state: "Shut", look: "coral" };
  if (ways.ins[k] === true) return { state: "In", look: "wood" };
  if (ways.first === k) return { state: "First", look: "" };
  if (ways.led[k] !== true) return { state: ways.beside[side] ? "No exit" : "No belt", look: "slate" };
  if (ways.shares === null) return { state: "Open", look: "green" };
  const share = ways.shares[k] ?? 0;
  return { state: ofRound(share, ways.shares), look: share > 0 ? "green" : "slate" };
}

/**
 * A splitter's three ways out round its picture, at its grade: each says whether it is open (with
 * shares, its share), shut, open with nothing to take from it, first, or taking things in, and a press (`press`, with the way)
 * moves it on: open, first, shut, in, open, each once the yard may have it. The way put first wears
 * its flag in the picture. A visitor (`press` null) is shown the same, with nothing to press.
 */
export function splitterWays(
  art: Art,
  grade: number,
  ways: WaysPrint,
  press: ((way: number) => void) | null,
): HTMLElement {
  const box = el("div", "ways splitter", { role: "group", "aria-label": "Ways in and out" });
  const d = ways.dir;
  // A press on a neighbour follows it without changing the outlet above it.
  const cell = (side: Dir, control: HTMLElement) => {
    const piece = ways.beside[side];
    const slot = el("div", side === 1 || side === 3 ? "way-cell across" : "way-cell", {}, control);
    slot.style.gridArea = SIDES[side];
    if (piece) {
      const name = el("span", "k-named", { text: piece.name, "aria-label": `${sideName(side)} ${piece.name}` });
      link(name, piece.ref);
      slot.append(name);
    }
    box.append(slot);
  };
  // The tile is shared, so draw the arrowheads and flag on a copy.
  const shared = beltTile(ways.arms, d, 5, woodOf(grade), ways.tint);
  const { c: tile, g } = makeCanvas(shared.width, shared.height);
  g.drawImage(shared, 0, 0);
  [d, LEFT[d], RIGHT[d]].forEach((side, k) => {
    const head = gradedTop(art.m.heads[k]?.[d], grade, SPLITTER);
    if (head && ((ways.arms >> (side * 2)) & 3) === 2) g.drawImage(head, 0, 0);
  });
  [d, LEFT[d], RIGHT[d]].forEach((side, k) => {
    const flag = art.m.pennant[side];
    const at = FLAG_AT[side];
    if (ways.first === k && flag && at) g.drawImage(flag.c, at[0] - flag.ax, at[1] - flag.ay);
    const { state, look } = wayLook(ways, k, side);
    // Seen, a button's place says which way it is; read out, its name has to.
    const named = { "aria-label": `${sideName(side)}: ${state}` };
    const way = el(
      press ? "button" : "span",
      `k-btn ${look}`,
      press ? { ...named, type: "button", onclick: () => press(k) } : named,
      state,
    );
    // Open, First, Shut and In are steps on the same outlet of the same piece.
    if (press) way.dataset.toggle = `splitter-${ways.tile}-${side}`;
    cell(side, way);
  });
  const back = BACK[d];
  if (ways.beside[back]) cell(back, el("span", "k-label", { text: ways.fed ? "From" : "No feed" }));
  box.append(pic(tile, 3));
  return box;
}

/** A tunnel's way-in mouth's four intake sides (once wide mouths are unlocked), as its card shows them. */
export interface MouthInPrint {
  readonly tile: number;
  readonly arms: number;
  readonly dir: Dir;
  readonly tint: number;
  /** Whether each side (0 ahead, 1 left, 2 right, 3 behind) takes items in. */
  readonly open: readonly [boolean, boolean, boolean, boolean];
}

/** A tunnel's far mouth's output and intake sides (once wide mouths are unlocked), as its card shows them. */
export interface FarOutPrint {
  readonly tile: number;
  readonly arms: number;
  readonly dir: Dir;
  readonly out: Dir;
  readonly tint: number;
  /** Whether each non-hood side (0 ahead, 1 left, 2 right) is shut for intake. */
  readonly shut: readonly [boolean, boolean, boolean];
}

/** Draws a tunnel mouth sprite (belt + stone hood) for a card's `.ways` diagram. */
function mouthTile(art: Art, grade: number, arms: number, beltDir: Dir, hoodDir: Dir, tint: number): HTMLCanvasElement {
  const shared = beltTile(arms, beltDir, 5, woodOf(grade), tint);
  const hood = art.m.hood[hoodOf(grade)]?.[hoodDir];
  const { c: tile, g } = makeCanvas(18, 20);
  g.drawImage(shared, 1, 3);
  if (hood) g.drawImage(hood.c, 0, 0);
  return tile;
}

/**
 * A tunnel's way-in mouth's four sides round its picture, at its grade: each side says "In" (wood)
 * or "Shut" (coral), and pressing flips it. A visitor (`press` null) sees the same with nothing to press.
 */
export function mouthInWays(
  art: Art,
  grade: number,
  mouthIn: MouthInPrint,
  press: ((dir: Dir, open: boolean) => void) | null,
): HTMLElement {
  const box = el("div", "ways mouth-in");
  const d = mouthIn.dir;
  const tile = mouthTile(art, grade, mouthIn.arms, d, d, mouthIn.tint);
  ([d, LEFT[d], RIGHT[d], BACK[d]] as const).forEach((side, k) => {
    const isOpen = mouthIn.open[k] === true;
    const state = isOpen ? "In" : "Shut";
    const look = isOpen ? "wood" : "coral";
    const named = { "aria-label": `${sideName(side)}: ${state}` };
    const way = el(
      press ? "button" : "span",
      `k-btn ${look}`,
      press
        ? {
            ...named,
            type: "button",
            "data-focus": `in-${side}`,
            "data-toggle": `mouth-${mouthIn.tile}-${side}`,
            onclick: () => press(side, !isOpen),
          }
        : named,
      state,
    );
    way.style.gridArea = SIDES[side] ?? "";
    box.append(way);
  });
  box.append(pic(tile, 3));
  return box;
}

/**
 * A tunnel's far mouth's three open sides round its picture, at its grade: the active way out
 * says "Out" (gold), and each other open side shows an "In"/"Shut" toggle alongside a quiet "Out"
 * button to redirect the exit there. A visitor sees read-only "Out", "In" or "Shut" badges.
 */
export function farOutWays(
  art: Art,
  grade: number,
  farOut: FarOutPrint,
  pressOut: ((dir: Dir) => void) | null,
  pressIn: ((dir: Dir, open: boolean) => void) | null,
): HTMLElement {
  const box = el("div", "ways mouth-out");
  const d = farOut.dir;
  const tile = mouthTile(art, grade, farOut.arms, farOut.out, BACK[d], farOut.tint);
  ([d, LEFT[d], RIGHT[d]] as const).forEach((side, k) => {
    const name = sideName(side);
    // The chosen outlet and the choice that sets it send the same command.
    const outlet = { "data-focus": `out-${side}`, "data-toggle": `out-${farOut.tile}-${side}` };
    if (side === farOut.out) {
      const named = { "aria-label": `${name}: Out` };
      const out = el(
        pressOut ? "button" : "span",
        "k-btn",
        pressOut ? { ...named, ...outlet, type: "button", onclick: () => pressOut(side) } : named,
        "Out",
      );
      out.style.gridArea = SIDES[side] ?? "";
      box.append(out);
      return;
    }
    const isShut = farOut.shut[k] === true;
    const state = isShut ? "Shut" : "In";
    const look = isShut ? "coral" : "wood";
    if (!pressOut || !pressIn) {
      const badge = el("span", `k-btn ${look}`, { "aria-label": `${name}: ${state}` }, state);
      badge.style.gridArea = SIDES[side] ?? "";
      box.append(badge);
      return;
    }
    const toggle = el(
      "button",
      `k-btn sm ${look}`,
      {
        "aria-label": `${name}: ${state}`,
        type: "button",
        "data-focus": `in-${side}`,
        "data-toggle": `mouth-${farOut.tile}-${side}`,
        onclick: () => pressIn(side, isShut),
      },
      state,
    );
    const send = el(
      "button",
      "k-btn sm slate",
      {
        "aria-label": `Send ${direction(side)}`,
        type: "button",
        ...outlet,
        onclick: () => pressOut(side),
      },
      "Out",
    );
    const cell = el("div", "way-cell", {}, toggle, send);
    cell.style.gridArea = SIDES[side] ?? "";
    box.append(cell);
  });
  box.append(pic(tile, 3));
  return box;
}

/** Ways blocks for a splitter or either mouth of a tunnel (wide mouths). */
export function wayBlocks(
  art: Art,
  grade: number,
  p: {
    readonly x: number;
    readonly y: number;
    readonly visiting: boolean;
    readonly ways: WaysPrint | null;
    readonly mouthIn: MouthInPrint | null;
    readonly farOut: FarOutPrint | null;
    readonly sharesLocked: string | null;
  },
  hands: {
    way(x: number, y: number, way: number): void;
    turnTo(x: number, y: number, dir: Dir): void;
    mouth(x: number, y: number, dir: Dir, open: boolean): void;
  },
): Block[] {
  const out: Block[] = [];
  const onWay = p.visiting ? null : (way: number) => hands.way(p.x, p.y, way);
  const onOut = p.visiting ? null : (dir: Dir) => hands.turnTo(p.x, p.y, dir);
  const onMouth = p.visiting ? null : (dir: Dir, open: boolean) => hands.mouth(p.x, p.y, dir, open);
  if (p.ways) {
    const ways = splitterWays(art, grade, p.ways, onWay);
    // Shares while they are locked: a row under the ways, with what opens them by its name behind a lock.
    const locked =
      p.sharesLocked === null
        ? null
        : el(
            "div",
            "shr-locked",
            {},
            el("span", "shr-what", { text: "Shares" }),
            el("b", "shr-opens", {}, icon("lock"), thing(p.sharesLocked)),
          );
    out.push({ together: "from-top", body: locked ? el("div", "ways-under", {}, ways, locked) : ways });
  }
  if (p.mouthIn)
    out.push({ together: "from-top", title: TUNNEL_INPUTS, body: mouthInWays(art, grade, p.mouthIn, onMouth) });
  if (p.farOut)
    out.push({ together: "from-top", title: "Ways", body: farOutWays(art, grade, p.farOut, onOut, onMouth) });
  return out;
}
