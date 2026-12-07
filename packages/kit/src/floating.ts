/** A floating card follows a moving anchor from its last measured size. */
import {
  beside,
  type Box,
  clear,
  EDGE,
  overlaps,
  type Placed,
  type Room,
  roomiest,
  sheet,
  type Side,
} from "./place.ts";
import { scope } from "./scope.ts";

/** Puts a box at a corner, no taller than `most` (it scrolls, or shows what fits): its place is written only where it moves. */
function writePlace(box: HTMLElement, at: string, most: number, tall: number): void {
  const limit = most < tall ? `${most}px` : "";
  if (box.style.maxHeight !== limit) box.style.maxHeight = limit;
  if (box.style.transform !== at) box.style.transform = at;
}

export const sameBox = (a: Box | null, x: number, y: number, w: number, h: number): boolean =>
  a !== null && a.x === x && a.y === y && a.w === w && a.h === h;

const isBox = (v: unknown): v is Box =>
  typeof v === "object" && v !== null && "x" in v && "y" in v && "w" in v && "h" in v;
export const spotOf = (at: Box | object): Box | null => {
  if (at instanceof Element) {
    if (!at.isConnected) return null;
    const r = at.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }
  return isBox(at) ? at : null;
};

export function putAt(box: HTMLElement, x: number, y: number, most: number, tall: number): void {
  writePlace(box, `translate(${x}px, ${y}px)`, most, tall);
}

const middle = (v: number, extent: number) => `calc(${v + extent / 2}px - 50%)`;
const end = (v: number, extent: number) => `calc(${v + extent}px - 100%)`;

/** A font can settle between a frame and paint. Express the free, centred edges from the node's
 * own size, so it is already beside the anchor before its size observation is delivered. */
function anchored(
  card: HTMLElement,
  p: Placed,
  size: { w: number; h: number },
  room: { w: number; h: number },
  side: boolean,
): void {
  const wide = p.side === "above" || p.side === "below";
  const h = Math.min(size.h, p.most);
  let x = `${p.x}px`;
  let y = `${p.y}px`;
  if (p.side === "left") x = end(p.x, size.w);
  else if (wide && p.x > EDGE && p.x + size.w < room.w - EDGE) x = middle(p.x, size.w);
  if (p.side === "above") y = end(p.y, h);
  else if (!wide && !side && p.y > EDGE && p.y + h < room.h - EDGE) y = middle(p.y, h);
  writePlace(card, `translate(${x}, ${y})`, p.most, size.h);
}

/** The thing a kept card (`Keep`) was last placed beside, where it was then. */
const keptBeside: { spot: Box | null } = { spot: null };

/**
 * Where a card for a thing that asks for it (`Keep`) stands: as its thing moves (`moved`), where it
 * stood, carried as far as its thing went, on the side it took, while that is in the window and clear
 * of the thing and of what it keeps clear of; else, and when first placed, on the side with the most
 * room (`roomiest`).
 */
function keptPlace(
  page: { corner: { x: number; y: number } | null; side: Side | null },
  moved: boolean,
  spot: Box,
  size: { w: number; h: number },
  r0: { w: number; h: number },
): Placed {
  const [c, side, was, off] = [page.corner, page.side, keptBeside.spot, spot.keep?.clear?.() ?? []];
  keptBeside.spot = spot;
  if (!moved || c === null || side === null || was === null) return roomiest(size, spot, r0, off);
  const at = { x: c.x + spot.x - was.x, y: c.y + spot.y - was.y, w: size.w, h: size.h };
  const inside = at.x >= EDGE && at.y >= EDGE && at.x + at.w <= r0.w - EDGE && at.y + at.h <= r0.h - EDGE;
  const fits = inside && !overlaps(at, spot) && !off.some((b) => overlaps(b, at));
  return fits ? { x: at.x, y: at.y, side, most: size.h } : roomiest(size, spot, r0, off);
}

/** Tells a thing's game where its card stands, where it asked (`Keep.placed`). */
const told = (spot: Box | null, at: Box, asSheet: boolean): void => spot?.keep?.placed?.(at, asSheet);

export function placeFloating(
  page: { corner: { x: number; y: number } | null; side: Side | null },
  card: HTMLElement,
  o: { side: boolean },
  how: "keep" | "follow" | "new",
  spot: Box | null,
  size: { w: number; h: number },
  r0: { w: number; h: number },
  moving = false,
): boolean {
  const c = page.corner;
  if (c && ((how === "keep" && spot && clear(c, size, spot, r0)) || !spot)) {
    const x = Math.round(Math.max(4, Math.min(c.x, r0.w - size.w - 4)));
    const y = Math.round(Math.max(4, Math.min(c.y, r0.h - size.h - 4)));
    page.corner = { x, y };
    putAt(card, x, y, r0.h - 4 - y, size.h);
    told(spot, { x, y, w: size.w, h: Math.min(size.h, r0.h - 4 - y) }, false);
    return true;
  }
  if (!spot) return false;
  // A thing that asks for the most room, clear of what stands over its canvas (`Keep`), gets it; else the rule.
  const p =
    spot.keep === undefined
      ? beside(size, spot, r0, how === "new" || !page.side ? { side: o.side } : { side: o.side, was: page.side })
      : keptPlace(page, how === "follow", spot, size, r0);
  page.corner = { x: p.x, y: p.y };
  page.side = p.side;
  if (moving) anchored(card, p, size, r0, o.side);
  else putAt(card, p.x, p.y, p.most, size.h);
  told(spot, { x: p.x, y: p.y, w: size.w, h: Math.min(size.h, p.most) }, false);
  return true;
}

/** One size observer for the active canvas card. The intrinsic size may change as its font loads. */
export function followSize(size: () => { w: number; h: number }, move: (card: HTMLElement) => void) {
  const watch = scope().turns();
  let observed: HTMLElement | null = null;
  return (card: HTMLElement | null): void => {
    if (card === observed) return;
    observed = card;
    const sc = watch(card);
    if (!card) return;
    sc.observe(card, "size", () => {
      if (card.classList.contains("sheet")) return;
      const r = card.getBoundingClientRect();
      const last = size();
      if (last.w !== r.width || (!card.style.maxHeight && last.h !== r.height)) move(card);
    });
  };
}

export function placeSheet(card: HTMLElement, height: number, spot: Box | null, area: Room): void {
  const s = sheet(height, spot, area);
  card.classList.toggle("top", s.edge === "top");
  // A sheet stands where its edge's rule puts it: not where it stood as a floating card drawn into the same node.
  card.style.transform = "";
  // As tall as that edge's own rule lets it be, measured there, and no taller than its room: the stricter wins.
  const there = card.getBoundingClientRect().height;
  card.style.maxHeight = s.most < there ? `${s.most}px` : "";
  const h = Math.min(there, s.most);
  const y = s.edge === "top" ? (area.ceiling ?? 0) : area.h - (area.floor ?? 0) - h;
  told(spot, { x: 0, y, w: area.w, h }, true);
}
