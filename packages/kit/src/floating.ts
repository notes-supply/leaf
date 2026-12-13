import { beside, type Box, clear, EDGE, type Placed, type Room, roomiest, sheet, type Side } from "./place.ts";
import { scope } from "./scope.ts";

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

const keptBeside: { spot: Box | null } = { spot: null };

function keptPlace(
  page: { corner: { x: number; y: number } | null; side: Side | null },
  moved: boolean,
  spot: Box,
  size: { w: number; h: number },
  r0: { w: number; h: number },
): Placed {
  const [c, side, was] = [page.corner, page.side, keptBeside.spot];
  keptBeside.spot = spot;
  if (moved && c && side && was) {
    const at = { x: c.x + spot.x - was.x, y: c.y + spot.y - was.y };
    if (clear(at, size, spot, r0)) return { ...at, side, most: size.h };
    // A small camera step can push the depot card into the project panel. Keep its buttons
    // on this side while the card can still face the piece along that edge.
    if (spot.keep?.preferBeside) {
      const across = side === "left" || side === "right";
      const faces = across
        ? c.y < spot.y + spot.h && spot.y < c.y + size.h
        : c.x < spot.x + spot.w && spot.x < c.x + size.w;
      const along = across ? { x: at.x, y: c.y } : { x: c.x, y: at.y };
      if (faces && clear(along, size, spot, r0)) return { ...along, side, most: size.h };
    }
  }
  return roomiest(size, spot, r0, spot.keep?.clear?.() ?? []);
}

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
  card.style.transform = "";
  const there = card.getBoundingClientRect().height;
  card.style.maxHeight = s.most < there ? `${s.most}px` : "";
  const h = Math.min(there, s.most);
  const y = s.edge === "top" ? (area.ceiling ?? 0) : area.h - (area.floor ?? 0) - h;
  told(spot, { x: 0, y, w: area.w, h }, true);
}
