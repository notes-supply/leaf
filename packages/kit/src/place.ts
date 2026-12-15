export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly keep?: Keep;
}

export interface Cover extends Box {
  /** Keep space for a message if the card can also clear the controls. */
  readonly reserve?: boolean;
}

export interface Keep {
  /** A separate part of the thing. If both cannot stay visible, leave this part clear first. */
  readonly partner?: Box;
  /** Try the ordinary card position first, moving only when it would cover something. */
  readonly preferBeside?: boolean;
  readonly clear?: () => readonly Cover[];
  readonly foot?: boolean;
  readonly placed?: (at: Box, sheet: boolean) => void;
}

export interface Room {
  readonly w: number;
  readonly h: number;
  readonly floor?: number;
  readonly ceiling?: number;
}

export type Side = "above" | "below" | "right" | "left";

export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly side: Side;
  readonly most: number;
}

export interface Sheeted {
  readonly edge: "top" | "bottom";
  readonly most: number;
}

export const EDGE = 4;
export const GAP = 8;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi));

function within(at: Box, room: Room): { x0: number; y0: number; x1: number; y1: number } {
  const x0 = clamp(at.x, 0, room.w);
  const y0 = clamp(at.y, 0, room.h);
  return { x0, y0, x1: clamp(at.x + at.w, x0, room.w), y1: clamp(at.y + at.h, y0, room.h) };
}

function rooms(t: ReturnType<typeof within>, room: Room): Record<Side, { w: number; h: number }> {
  const across = room.w - 2 * EDGE;
  const down = room.h - 2 * EDGE;
  return {
    above: { w: across, h: t.y0 - GAP - EDGE },
    below: { w: across, h: room.h - EDGE - (t.y1 + GAP) },
    right: { w: room.w - EDGE - (t.x1 + GAP), h: down },
    left: { w: t.x0 - GAP - EDGE, h: down },
  };
}

function order(side: boolean, was: Side | undefined): Side[] {
  const sides: Side[] = side ? ["right", "left", "above", "below"] : ["above", "below", "right", "left"];
  return was ? [was, ...sides.filter((s) => s !== was)] : sides;
}

function put(s: Side, size: { w: number; h: number }, t: ReturnType<typeof within>, room: Room, top: boolean): Placed {
  const space = rooms(t, room)[s].h;
  const h = Math.min(size.h, space);
  const xMid = clamp((t.x0 + t.x1) / 2 - size.w / 2, EDGE, room.w - EDGE - size.w);
  const ySide = clamp(top ? t.y0 : (t.y0 + t.y1) / 2 - h / 2, EDGE, room.h - EDGE - h);
  const corner: Record<Side, { x: number; y: number }> = {
    above: { x: xMid, y: t.y0 - GAP - h },
    below: { x: xMid, y: t.y1 + GAP },
    right: { x: t.x1 + GAP, y: ySide },
    left: { x: t.x0 - GAP - size.w, y: ySide },
  };
  return { x: Math.round(corner[s].x), y: Math.round(corner[s].y), side: s, most: Math.floor(space) };
}

export function beside(
  size: { readonly w: number; readonly h: number },
  thing: Box,
  room: Room,
  opts: { readonly side?: boolean; readonly was?: Side } = {},
): Placed {
  const t = within(thing, room);
  const space = rooms(t, room);
  const tried = order(opts.side ?? false, opts.was);
  const top = opts.side ?? false;
  const whole = tried.find((s) => space[s].w >= size.w && space[s].h >= size.h);
  if (whole) return put(whole, size, t, room, top);
  const wide = tried.filter((s) => space[s].w >= size.w && space[s].h > 0);
  const most = wide.toSorted((a, b) => space[b].h - space[a].h)[0];
  if (most) return put(most, size, t, room, top);
  return {
    x: Math.round(clamp(t.x0, EDGE, room.w - EDGE - size.w)),
    y: EDGE,
    side: "below",
    most: Math.floor(room.h - 2 * EDGE),
  };
}

export const footed = (at: object): boolean =>
  "keep" in at && typeof at.keep === "object" && at.keep !== null && "foot" in at.keep && at.keep.foot === true;

export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Stay on this side of the piece, moving as little as possible. The nearest free position
 * on each axis is either the starting coordinate or flush with an obstacle's edge. */
function slide(p: Placed, size: { w: number; h: number }, room: Room, off: readonly Box[]): Placed | null {
  const free = (x: number, y: number): boolean => {
    const box = { x, y, w: size.w, h: size.h };
    return !off.some((b) => overlaps(b, box));
  };
  if (free(p.x, p.y)) return p;
  const xs = [p.x];
  const ys = [p.y];
  for (const b of off) {
    xs.push(Math.floor(b.x - size.w), Math.ceil(b.x + b.w));
    ys.push(Math.floor(b.y - size.h), Math.ceil(b.y + b.h));
  }
  let best: Placed | null = null;
  let distance = Infinity;
  for (const x of xs) {
    if (x < EDGE || x + size.w > room.w - EDGE || (p.side === "left" && x > p.x) || (p.side === "right" && x < p.x))
      continue;
    for (const y of ys) {
      if (y < EDGE || y + size.h > room.h - EDGE || (p.side === "above" && y > p.y) || (p.side === "below" && y < p.y))
        continue;
      const d = (x - p.x) ** 2 + (y - p.y) ** 2;
      if (d >= distance || !free(x, y)) continue;
      best = { ...p, x, y };
      distance = d;
    }
  }
  return best;
}

function fitsBeside(
  size: { readonly w: number; readonly h: number },
  thing: Box,
  room: Room,
  off: readonly Box[],
  first?: Side,
): Placed | null {
  const t = within(thing, room);
  const space = rooms(t, room);
  const area = (s: Side): number => space[s].w * space[s].h;
  const sides = (["above", "below", "right", "left"] as const)
    .filter((s) => space[s].w >= size.w && space[s].h >= size.h)
    .toSorted((a, b) => Number(b === first) - Number(a === first) || area(b) - area(a));
  for (const s of sides) {
    const p = slide(put(s, size, t, room, false), size, room, off);
    if (p !== null) return p;
  }
  return null;
}

/** Leave a gap for the frame and the brackets. */
const around = (b: Box): Box => ({ x: b.x - GAP, y: b.y - GAP, w: b.w + 2 * GAP, h: b.h + 2 * GAP });

/** A linked card can be taller than the gap between the top bar and tools. Keep Back
 * off both. Try half a screen, then use the whole free interval for the scrolling card. */
function scrollingPlace(
  size: { w: number; h: number },
  thing: Box,
  room: Room,
  off: Box[],
  side?: Side,
): Placed | null {
  const h = Math.ceil(room.h / 2);
  if (size.h <= h) return null;
  const p = fitsBeside({ w: size.w, h }, thing, room, off, side);
  if (!p) return null;
  let top = EDGE;
  let bottom = room.h - EDGE;
  for (const b of [around(thing), ...off]) {
    if (b.x + b.w <= p.x || p.x + size.w <= b.x) continue;
    if (b.y + b.h <= p.y) top = Math.max(top, Math.ceil(b.y + b.h));
    if (b.y >= p.y + h) bottom = Math.min(bottom, Math.floor(b.y));
  }
  const most = Math.min(size.h, bottom - top);
  return { ...p, y: clamp(Math.round(p.y - (most - h) / 2), top, bottom - most), most };
}

export function roomiest(
  size: { readonly w: number; readonly h: number },
  thing: Box,
  room: Room,
  off: readonly Cover[],
): Placed {
  const other = thing.keep?.partner;
  const ends = other ? [around(other)] : [];
  if (thing.keep?.preferBeside) {
    const p = beside(size, thing, room);
    if (p.most >= size.h && clear(p, size, thing, room, off)) return p;
  }
  // Give up the gutter, then the message space, before covering a control.
  const fit = (areas: readonly Box[]) =>
    (areas.length ? fitsBeside(size, thing, room, [...ends, ...areas.map(around)]) : null) ??
    fitsBeside(size, thing, room, [...ends, ...areas]);
  const found = fit(off) ?? (off.some((b) => b.reserve) ? fit(off.filter((b) => !b.reserve)) : null);
  if (found) return found;
  if (!other) {
    const p = beside(size, thing, room);
    // When the card has to cover the top row, leave no strip of a button
    // above it. Moving up keeps the piece and its second press clear.
    if (p.side === "above" && size.w >= room.w - 2 * EDGE && off.some((b) => b.y < p.y && p.y < b.y + b.h))
      return { ...p, y: EDGE };
    return p;
  }
  const both = off.length ? fitsBeside(size, thing, room, ends) : null;
  if (off.length) {
    // Keep the side a full card took clear of the press, even when it needs to scroll.
    const controls = off.filter((b) => !b.reserve).map(around);
    const scroll = scrollingPlace(size, thing, room, [...ends, ...controls], both?.side);
    if (scroll) return scroll;
    // The full footprint can leave no side wide enough. A linked card can
    // use that space and still leave Back clear of the controls.
    if (!both)
      return (
        fitsBeside(size, other, room, off) ?? scrollingPlace(size, other, room, controls) ?? beside(size, other, room)
      );
  }
  return both ?? beside(size, other, room);
}

export function clear(
  corner: { x: number; y: number },
  size: { w: number; h: number },
  thing: Box,
  room: Room,
  off = thing.keep?.clear?.() ?? [],
): boolean {
  const t = within(thing, room);
  const inside =
    corner.x >= EDGE - 0.5 &&
    corner.y >= EDGE - 0.5 &&
    corner.x + size.w <= room.w - EDGE + 0.5 &&
    corner.y + size.h <= room.h - EDGE + 0.5;
  const apart = corner.x >= t.x1 || corner.x + size.w <= t.x0 || corner.y >= t.y1 || corner.y + size.h <= t.y0;
  const other = thing.keep?.partner;
  if (!inside || !apart) return false;
  const card = { ...corner, ...size };
  return (!other || !overlaps(card, around(other))) && !off.some((b) => overlaps(b, card));
}

/** A long sheet can scroll its middle to expose both ends. Leave it the third of the screen
 * reserved for sheets above the Works' tools before giving up the nearer end. */
export const sheetMinimum = (h: number, screen: number): number => Math.min(h, screen / 3);

export function sheet(h: number, thing: Box | null, room: Room): Sheeted {
  const floor = room.floor ?? 0;
  const ceiling = room.ceiling ?? 0;
  const full = room.h - floor - EDGE;
  if (!thing || thing.keep?.foot === true) return { edge: "bottom", most: Math.floor(full) };
  const t = within(thing, room);
  const partner = thing.keep?.partner;
  const other = partner ? within(partner, room) : t;
  const under = room.h - floor - (Math.max(t.y1, other.y1) + GAP);
  const over = Math.min(t.y0, other.y0) - GAP - ceiling;
  if (h <= under) return { edge: "bottom", most: Math.floor(Math.min(full, under)) };
  if (h <= over) return { edge: "top", most: Math.floor(Math.min(full, over)) };
  if (partner && Math.max(under, over) < sheetMinimum(h, room.h)) return sheet(h, partner, room);
  return under >= over
    ? { edge: "bottom", most: Math.floor(Math.max(0, under)) }
    : { edge: "top", most: Math.floor(over) };
}
