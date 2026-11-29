/** A floating card follows a moving anchor from its last measured size. */
import { beside, type Box, clear, type Side } from "./place.ts";

/** Puts a box at a corner, no taller than `most` (it scrolls, or shows what fits): its place is written only where it moves. */
export function putAt(box: HTMLElement, x: number, y: number, most: number, tall: number): void {
  const limit = most < tall ? `${most}px` : "";
  if (box.style.maxHeight !== limit) box.style.maxHeight = limit;
  const at = `translate(${x}px, ${y}px)`;
  if (box.style.transform !== at) box.style.transform = at;
}

export function placeFloating(
  page: { corner: { x: number; y: number } | null; side: Side | null },
  card: HTMLElement,
  o: { side: boolean },
  how: "keep" | "follow" | "new",
  spot: Box | null,
  size: { w: number; h: number },
  r0: { w: number; h: number },
): boolean {
  const c = page.corner;
  if (c && ((how === "keep" && spot && clear(c, size, spot, r0)) || !spot)) {
    const x = Math.round(Math.max(4, Math.min(c.x, r0.w - size.w - 4)));
    const y = Math.round(Math.max(4, Math.min(c.y, r0.h - size.h - 4)));
    page.corner = { x, y };
    putAt(card, x, y, r0.h - 4 - y, size.h);
    return true;
  }
  if (!spot) return false;
  const p = beside(size, spot, r0, how === "new" || !page.side ? { side: o.side } : { side: o.side, was: page.side });
  page.corner = { x: p.x, y: p.y };
  page.side = p.side;
  putAt(card, p.x, p.y, p.most, size.h);
  return true;
}
