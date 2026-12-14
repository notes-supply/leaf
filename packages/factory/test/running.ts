/**
 * A size study on one owned plot, tier 10 open, Coins unlimited. Each block has 39 pieces as saved (both tunnel
 * mouths, no depot), so 124 blocks match 4,836. Its three waterwheels power four gatherers, four
 * mills and a bench. The closed crates take bricks, glass and tools at 40, 60 and 40 a minute.
 * Even the fastest has room for a full hour after opening. Nothing is put into a holder by hand.
 */
import { Reader } from "../src/bytes.ts";
import * as F from "../src/index.ts";

const BLOCK = 39;
const MINUTE = 60_000 / F.TICK_MS;

/** One running yard, built in batches the wire accepts. Start the gatherers in waves, so the
 * entire yard doesn't gather on the same tick. The aisle through the middle holds the depot. */
async function build(pieces: number, board?: { w: number; h: number }) {
  const blocks = pieces / BLOCK;
  if (!Number.isInteger(blocks) || blocks < 1 || pieces > 48_360) throw new Error("Expected 1 to 1240 blocks of 39");
  const cols = Math.ceil(Math.sqrt(blocks));
  const rows = Math.ceil(blocks / cols);
  const aisle = 6 * Math.floor(rows / 2);
  const w = board?.w ?? 10 * cols;
  const h = board?.h ?? 6 * rows + 4;
  if (w < 10 * cols || h < 6 * rows + 4) throw new Error("Blocks do not fit");
  const deposit = new Uint8Array(w * h).fill(F.NONE);
  const water = new Uint8Array(w * h);
  const fixed: F.Piece[] = [];
  const waves = Array.from({ length: F.TICKS.gather }, (): F.Piece[] => []);
  for (let b = 0; b < blocks; b++) {
    const x = (b % cols) * 10;
    const top = Math.floor(b / cols) * 6;
    const z = top < aisle ? top : top + 4;
    const add = (kind: F.Kind, dx: number, dy: number, grade = 1, dir: F.Dir = 0): void => {
      const row = kind === F.GATHERER ? waves[b % waves.length] : fixed;
      row?.push({
        kind,
        x: x + dx,
        y: z + dy,
        dir,
        grade,
        span: kind === F.TUNNEL ? 1 : 0,
        ...(kind === F.CRATE ? { open: false } : {}),
      });
    };
    water[(z + 2) * w + x + 1] = water[(z + 2) * w + x + 3] = 1;
    for (const dx of [0, 2, 4]) add(F.WHEEL, dx, 2);
    add(F.PYLON, 5, 2);
    for (const [dy, raw] of [
      [0, "stone"],
      [1, "sand"],
      [3, "deadfall"],
      [5, "ore"],
    ] as const) {
      deposit[(z + dy) * w + x] = F.item(raw);
      const grade = dy === 1 ? 2 : 1;
      add(F.GATHERER, 0, dy, grade);
      add(F.BELT, 1, dy);
      add(F.BELT, 2, dy);
      if (dy < 2) {
        add(F.TUNNEL, 3, dy);
        add(F.BELT, 6, dy);
        add(F.MILL, 7, dy, grade);
        add(F.BELT, 8, dy);
        add(F.CRATE, 9, dy);
      } else {
        add(F.MILL, 3, dy);
        add(F.BELT, 4, dy);
        add(F.BELT, 5, dy, 1, dy === 3 ? 1 : 3);
      }
    }
    add(F.BENCH, 5, 4, 2);
    for (const dx of [6, 7, 8]) add(F.BELT, dx, 4);
    add(F.CRATE, 9, 4);
  }
  // Save the terrain once and refer to it by id in each save, just as on a country site.
  const body = F.landText({
    w,
    h,
    deposit,
    water,
    trunk: new Uint8Array(w * h),
    plot: new Uint8Array(w * h),
    plots: [{ id: F.YARD_PLOT, name: "The Yard", why: "", price: 0, ring: 0, step: 0 }],
    depot: [5 * cols, aisle + 1],
  });
  const bytes = new TextEncoder().encode(body);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const id = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  const land = F.landFromRecord(body, id);
  if (!land) throw new Error("Land did not read back");
  let maxCommandBytes = 0;
  const y = F.create({ land, tier: 10 });
  for (const batch of [fixed, ...waves]) {
    for (let k = 0; k < batch.length; k += F.STAND_MOST) {
      const wire = F.writeCommand({
        do: "stand",
        tick: y.tick,
        id: String(y.rev),
        pieces: batch.slice(k, k + F.STAND_MOST),
      });
      maxCommandBytes = Math.max(maxCommandBytes, new TextEncoder().encode(JSON.stringify(wire)).length);
      const command = F.readCommand(wire);
      if (!command) throw new Error("Invalid stand");
      const done = F.play(y, command);
      if ("refused" in done) throw new Error(done.why);
    }
    F.stepTo(y, y.tick + 1);
  }
  F.stepTo(y, MINUTE);
  if ("refused" in F.play(y, { do: "collect", tick: y.tick })) throw new Error("Collect refused");
  return { built: y, id, body, landRecordBytes: bytes.length, maxCommandBytes };
}

/** How many finished goods are in each crate, in tile order. */
function stock(y: F.Yard): number[] {
  const out: number[] = [];
  for (let i = 0; i < y.kind.length; i++) {
    if (y.kind[i] === F.CRATE) out.push(y.holders.count[F.holderOf(y, i)] ?? 0);
  }
  return out;
}

/** Check the same leading varint the size study counted, independent of the layout. */
function count(text: string): number {
  const rec: unknown = JSON.parse(text);
  const cells =
    typeof rec === "object" && rec && "cells" in rec && typeof rec.cells === "string" ? F.fromBase64(rec.cells) : null;
  if (!cells) throw new Error("Missing cells");
  return new Reader(cells).varint();
}

export async function running(pieces: number, board?: { w: number; h: number }) {
  const { built, id, body, landRecordBytes, maxCommandBytes } = await build(pieces, board);
  const text = F.FACTORY.encode(built);
  if (count(text) !== pieces) throw new Error("Wrong saved piece count");
  const { land } = built;
  const records = new Map([[id, land]]);
  const copy = (): F.Yard => {
    const y = F.FACTORY.decode(text, records);
    if (!y) throw new Error("Yard did not read back");
    return y;
  };
  const yard = copy();
  if (F.check(yard) !== F.check(built)) throw new Error("Yard changed on reload");
  const power = F.power(yard);
  const crates = stock(yard);
  if (power.speed !== 100 || crates.length !== 3 * (pieces / BLOCK) || crates.some((n) => n === 0))
    throw new Error("Some lines never started");
  const facts = {
    pieces,
    w: land.w,
    h: land.h,
    power,
    workers: yard.wire?.work.length,
    transportNodes: yard.wire?.nodeHeadroom.length,
    tileIndexBytes: yard.wire?.segTiles.BYTES_PER_ELEMENT,
    crates: crates.length,
    capacity: yard.open.crate,
    maxCommandBytes,
    landRecordBytes,
    storedBytes: new TextEncoder().encode(text).length,
    arrayBytes: F.bytesHeld(yard),
    landBytes: Object.values(land).reduce(
      (sum: number, v: unknown) => sum + (ArrayBuffer.isView(v) ? v.byteLength : 0),
      0,
    ),
  };
  return { yard, facts, copy, body };
}

/** One sample per 120 ticks or per encode of the opening collect. Interleave identical copies,
 * alternating which goes first. A spread of 0.05 is a 5% gap between the two runs. */
function paired(a: F.Yard, b: F.Yard, run: (y: F.Yard) => number) {
  const left: number[] = [];
  const right: number[] = [];
  for (let k = 0; k < 30; k++) {
    if (k % 2 === 0) left.push(run(a));
    right.push(run(b));
    if (k % 2 !== 0) left.push(run(a));
  }
  const percentile = (p: number) => {
    const at = Math.ceil(p * left.length) - 1;
    const first = left[at] ?? 0;
    const second = right[at] ?? 0;
    return { first, second, spread: Math.max(first, second) / Math.min(first, second) - 1 };
  };
  left.sort((x, y) => x - y);
  right.sort((x, y) => x - y);
  return { p50: percentile(0.5), p95: percentile(0.95) };
}

function encode(y: F.Yard): number {
  const start = performance.now();
  F.FACTORY.encode(y);
  return performance.now() - start;
}

/** Rules only, with the caller's catch-up loop (Leaf or the page). Time the whole hour, including
 * rebuilding the plumbing after loading, on its own copy. Prove every line still runs at the end. */
export function cost(copy: () => F.Yard, advance: (y: F.Yard, ticks: number) => void) {
  const a = copy();
  const b = copy();
  for (let k = 0; k < 2; k++) {
    encode(a);
    encode(b);
  }
  const save = paired(a, b, encode);
  advance(a, MINUTE);
  advance(b, MINUTE);
  const tick = paired(a, b, (y) => {
    const start = performance.now();
    advance(y, 120);
    return (performance.now() - start) / 120;
  });
  const hour = copy();
  const from = hour.tick;
  const before = stock(hour);
  const start = performance.now();
  advance(hour, MINUTE * 60);
  const hourSeconds = (performance.now() - start) / 1000;
  const hourTicks = hour.tick - from;
  const after = stock(hour);
  F.stepTo(hour, hour.tick + MINUTE);
  const last = stock(hour);
  if (hourTicks !== MINUTE * 60 || after.some((n, k) => n <= (before[k] ?? 0) || n >= (last[k] ?? 0)))
    throw new Error("A line stopped");
  const hourItems = after.reduce((total, n, k) => total + n - (before[k] ?? 0), 0);
  const lastMinuteItems = last.reduce((total, n, k) => total + n - (after[k] ?? 0), 0);
  return {
    tickMs: tick.p50.first,
    hourSeconds,
    hourTicks,
    hourItems,
    lastMinuteItems,
    encodeMs: save.p50.first,
    tick,
    save,
  };
}
