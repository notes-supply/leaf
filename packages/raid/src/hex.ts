export const COLS = 7;
export const ROWS = 8;
export const HOME_ROWS = 4;
export const CELLS = COLS * ROWS;
export const SEATS = COLS * HOME_ROWS;

export type Side = 0 | 1;

export const cellAt = (col: number, row: number): number => row * COLS + col;
export const colOf = (cell: number): number => cell % COLS;
export const rowOf = (cell: number): number => Math.floor(cell / COLS);
export const onBoard = (col: number, row: number): boolean => col >= 0 && col < COLS && row >= 0 && row < ROWS;
export const mirror = (cell: number): number => CELLS - 1 - cell;
export const seatCell = (side: Side, seat: number): number => (side === 0 ? seat + SEATS : SEATS - 1 - seat);
export const cellSeat = (side: Side, cell: number): number => {
  const seat = side === 0 ? cell - SEATS : SEATS - 1 - cell;
  return seat >= 0 && seat < SEATS ? seat : -1;
};
export const backRow = (side: Side): number => (side === 0 ? ROWS - 1 : 0);
export const standRow = (reach: number): number => Math.min(reach, HOME_ROWS) - 1;

export const centre = (cell: number): { x: number; y: number } => {
  const row = rowOf(cell);
  return { x: colOf(cell) + (row % 2 === 1 ? 0.5 : 0), y: row * 0.8660254037844386 };
};

const AROUND_EVEN = [
  [1, 0],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const;
const AROUND_ODD = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 1],
] as const;

const cube = (cell: number): [number, number, number] => {
  const row = rowOf(cell);
  const x = colOf(cell) - (row - (row % 2)) / 2;
  return [x, -x - row, row];
};

const neighbourTable: number[][] = [];
const distances = new Uint8Array(CELLS * CELLS);
for (let cell = 0; cell < CELLS; cell++) {
  const col = colOf(cell);
  const row = rowOf(cell);
  const list: number[] = [];
  for (const [dc, dr] of row % 2 === 1 ? AROUND_ODD : AROUND_EVEN) {
    if (onBoard(col + dc, row + dr)) list.push(cellAt(col + dc, row + dr));
  }
  neighbourTable.push(list);
  const [ax, ay, az] = cube(cell);
  for (let other = 0; other < CELLS; other++) {
    const [bx, by, bz] = cube(other);
    distances[cell * CELLS + other] = Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
  }
}
const mirroredTable: number[][] = neighbourTable.map((_, cell) =>
  (neighbourTable[mirror(cell)] ?? []).map((n) => mirror(n)),
);
const NONE: readonly number[] = [];

export const neighbours = (cell: number): readonly number[] => neighbourTable[cell] ?? NONE;
export const neighboursFor = (side: Side, cell: number): readonly number[] =>
  (side === 0 ? neighbourTable[cell] : mirroredTable[cell]) ?? NONE;
export const besideOf = (seat: number): number[] =>
  neighbours(seatCell(0, seat))
    .map((cell) => cellSeat(0, cell))
    .filter((s) => s >= 0);
export const distance = (a: number, b: number): number => distances[a * CELLS + b] ?? 0;
export const touching = (a: number, b: number): boolean => distance(a, b) === 1;

export function groupsTouching(cells: readonly number[]): number[][] {
  const group = cells.map(() => -1);
  const out: number[][] = [];
  cells.forEach((_, start) => {
    if (group[start] !== -1) return;
    const members = [start];
    group[start] = out.length;
    for (let i = 0; i < members.length; i++) {
      const at = cells[members[i] ?? 0] ?? -1;
      cells.forEach((cell, j) => {
        if (group[j] === -1 && touching(at, cell)) {
          group[j] = out.length;
          members.push(j);
        }
      });
    }
    out.push(members.toSorted((a, b) => a - b));
  });
  return out;
}

export function within(cell: number, steps: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= steps; d++) {
    for (let other = 0; other < CELLS; other++) if (distance(cell, other) === d) out.push(other);
  }
  return out;
}

export function ring(cell: number, steps: number): number[] {
  const out: number[] = [];
  for (let other = 0; other < CELLS; other++) if (distance(cell, other) === steps) out.push(other);
  return out;
}

export function line(from: number, toward: number, length: number): number[] {
  const n = distance(from, toward);
  if (n === 0) return [];
  const [ax, ay, az] = cube(from);
  const [bx, by, bz] = cube(toward);
  const dx = (bx - ax + 1e-6) / n;
  const dy = (by - ay + 2e-6) / n;
  const dz = (bz - az - 3e-6) / n;
  const out: number[] = [];
  for (let k = 1; k <= length; k++) {
    const x = ax + dx * k;
    const y = ay + dy * k;
    const z = az + dz * k;
    let rx = Math.round(x);
    let ry = Math.round(y);
    let rz = Math.round(z);
    const ex = Math.abs(rx - x);
    const ey = Math.abs(ry - y);
    const ez = Math.abs(rz - z);
    if (ex > ey && ex > ez) rx = -ry - rz;
    else if (ey > ez) ry = -rx - rz;
    else rz = -rx - ry;
    const col = rx + (rz - (((rz % 2) + 2) % 2)) / 2;
    if (!onBoard(col, rz)) break;
    out.push(cellAt(col, rz));
  }
  return out;
}

const CONE = 0.72;
export function cone(from: number, toward: number, depth: number): number[] {
  if (from === toward) return [];
  const a = centre(from);
  const b = centre(toward);
  const tx = b.x - a.x;
  const ty = b.y - a.y;
  const tt = tx * tx + ty * ty;
  const out: number[] = [];
  for (let d = 1; d <= depth; d++) {
    for (let other = 0; other < CELLS; other++) {
      if (distance(from, other) !== d) continue;
      const c = centre(other);
      const ox = c.x - a.x;
      const oy = c.y - a.y;
      const dot = ox * tx + oy * ty;
      if (dot > 0 && dot * dot >= CONE * tt * (ox * ox + oy * oy)) out.push(other);
    }
  }
  return out;
}

function clearOf(cell: number, hexes: readonly number[]): number {
  let least = CELLS;
  for (const other of hexes) least = Math.min(least, distance(cell, other));
  return least;
}

const seen = new Int32Array(CELLS);
const queue = new Uint8Array(CELLS);
const first = new Uint8Array(CELLS);
let stamp = 0;
export function stepToward(
  side: Side,
  taken: readonly number[],
  from: number,
  goal: number,
  reach: number,
  foes: readonly number[] = NONE,
): number {
  stamp++;
  seen[from] = stamp;
  queue[0] = from;
  let head = 0;
  let tail = 1;
  let edge = 0;
  let found = -1;
  let clearest = -1;
  while (head < tail) {
    if (head === edge) {
      if (found >= 0) break;
      edge = tail;
    }
    const here = queue[head++] ?? 0;
    for (const next of neighboursFor(side, here)) {
      if (seen[next] === stamp || taken[next] !== -1) continue;
      seen[next] = stamp;
      const step = here === from ? next : (first[here] ?? next);
      first[next] = step;
      const clear = distance(next, goal) <= reach ? clearOf(next, foes) : -1;
      if (clear > clearest) {
        clearest = clear;
        found = step;
      }
      queue[tail++] = next;
    }
  }
  return found;
}

export function walkLength(taken: readonly number[], from: number, to: number): number {
  if (from === to) return 0;
  stamp++;
  seen[from] = stamp;
  queue[0] = from;
  first[from] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const here = queue[head++] ?? 0;
    for (const next of neighbours(here)) {
      if (seen[next] === stamp) continue;
      seen[next] = stamp;
      first[next] = (first[here] ?? 0) + 1;
      if (next === to) return first[next] ?? -1;
      if (taken[next] !== -1) continue;
      queue[tail++] = next;
    }
  }
  return -1;
}
