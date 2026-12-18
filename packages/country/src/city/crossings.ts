import type { Point } from "@sequoia-leaf/world";

interface Strip {
  y: number;
  left: number;
  right: number;
  parent: Strip | null;
  size: number;
}

function mass(strip: Strip): Strip {
  let top = strip;
  while (top.parent) top = top.parent;
  if (top !== strip) strip.parent = top;
  return top;
}

export type Crossing = {
  land: Point;
  isle: Point;
  rows: Int16Array;
};

const wet = (b: number) => (b & 15) === 4 || (b & 15) === 7;
interface Island {
  rows: number[];
  span?: { land: Point; isle: Point; length: number };
}
export function isCrossing(v: unknown): v is Crossing {
  const point = (p: unknown) =>
    typeof p === "object" && !!p && "x" in p && "y" in p && Number.isFinite(p.x) && Number.isFinite(p.y);
  return (
    !!v &&
    typeof v === "object" &&
    "rows" in v &&
    v.rows instanceof Int16Array &&
    "isle" in v &&
    point(v.isle) &&
    "land" in v &&
    point(v.land)
  );
}

export function crossings(ground: Uint8Array, sites: Uint8Array): Crossing[] {
  const size = Math.sqrt(ground.length);
  const runs: Strip[] = [];
  let previous = 0;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    const start = runs.length;
    let k = previous;
    for (let x = 0; x < size;) {
      while (x < size && wet(ground[row + x] ?? 0)) x++;
      const left = x;
      while (x < size && !wet(ground[row + x] ?? 0)) x++;
      if (x === left) break;
      const strip: Strip = { y, left, right: x, size: x - left, parent: null };
      runs.push(strip);
      while (k < start && (runs[k]?.right ?? 0) <= left) k++;
      for (let j = k; j < start; j++) {
        const last = runs[j];
        if (!last || last.left >= x) break;
        let a = mass(last),
          b = mass(strip);
        if (a === b) continue;
        if (a.size < b.size) [a, b] = [b, a];
        a.size += b.size;
        b.parent = a;
      }
    }
    previous = start;
  }
  const main = runs.reduce<Strip | null>((a, b) => (!a || mass(b).size > a.size ? mass(b) : a), null);
  if (!main) return [];
  const islands = new Map<Strip, Island>();
  for (const [i, strip] of runs.entries()) {
    const top = mass(strip);
    if (top === main || top.size < 100) continue;
    const { left, right, y } = strip;
    const part: Island = islands.get(top) ?? { rows: [] };
    part.rows.push(y, left, right);
    islands.set(top, part);
    const head = 6;
    if (right - left < head * 2 || y < head || y >= size - head) continue;
    for (const dir of [-1, 1]) {
      const bank = runs[i + dir];
      if (!bank || bank.y !== y || bank.right - bank.left < head * 2 || mass(bank) !== main) continue;
      const islandX = dir === 1 ? right - head : left + head;
      const mainlandX = dir === 1 ? bank.left + head : bank.right - head;
      const length = Math.abs(islandX - mainlandX);
      if (length >= (part.span?.length ?? 48)) continue;
      let dry = true;
      for (let dy = -3; dy <= 3 && dry; dy++) {
        for (let x = Math.min(islandX, mainlandX) - 2; x <= Math.max(islandX, mainlandX) + 2; x++) {
          const index = (y + dy) * size + x,
            tile = ground[index] ?? 0;
          if (
            sites[index] ||
            (tile & 15) === 10 ||
            (Math.min(Math.abs(x - islandX), Math.abs(x - mainlandX)) <= 2 && wet(tile))
          ) {
            dry = false;
            break;
          }
        }
      }
      if (dry) part.span = { land: { x: mainlandX + 0.5, y: y + 0.5 }, isle: { x: islandX + 0.5, y: y + 0.5 }, length };
    }
  }
  const links: Crossing[] = [];
  for (const { span, rows } of islands.values())
    if (span) links.push({ land: span.land, isle: span.isle, rows: Int16Array.from(rows) });
  return links;
}

export function islandAt(bridges: readonly Crossing[], at: Point) {
  const x = Math.floor(at.x / 16),
    y = Math.floor(at.y / 16);
  return bridges.find(({ rows }) => {
    if (y < (rows[0] ?? 0) || y > (rows[rows.length - 3] ?? 0)) return false;
    for (let i = 0; i < rows.length; i += 3)
      if (y === rows[i] && x >= (rows[i + 1] ?? 0) && x < (rows[i + 2] ?? 0)) return true;
    return false;
  });
}
