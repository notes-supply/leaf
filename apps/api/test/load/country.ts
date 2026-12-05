/**
 * Loads the country's room of a Leaf started with `leaf.ts` (which opens the country), from a
 * process of its own, and says how it held up, as JSON:
 *
 *   bun apps/api/test/load/country.ts <port> <spread|square> [walkers] [seconds] [from] [lead]
 *
 * Its walkers are `w<from>` on (`w0` by default): 2,000 for `spread` and 400 for `square` by
 * default. Each comes into the country over the first five seconds and walks at the pace of one on
 * foot (`PACE.foot`), sending its move at the game's pace (`CLIENT_HZ` a second), straight on for
 * two to six seconds at a time in a direction of its own, turning back at the edges of its ground:
 *
 * - `spread`: anywhere on a square of 4,000 by 4,000 tiles at the country's middle, as people spread
 *   over the land round a town;
 * - `square`: on one square of 60 by 60 tiles, as a crowd on a town's square.
 *
 * Then it goes through two phases, each measured on its own: `join` (the five seconds of coming in,
 * and three more) and the phase named for the ground (`seconds`, 20 by default). Each move is timed
 * from its sending to each other walker of this process who is told it; what the walkers were sent
 * is counted in bytes a walker a second, motion (binary) and text, and of the text the words of who
 * is about; and the meetings and partings, a walker a second. Leaf's own measures (its CPU, the event loop's delay, what Live's ticks took) come from
 * its `/load/report`, as `drive.ts` reads them. Several drivers can share the walkers (`from`) when
 * one is too slow to time them all; all but one say `lead` 0, so that only one begins Leaf's phases
 * and reads its report. Started together, their phases line up within a few milliseconds.
 */
import { monitorEventLoopDelay } from "node:perf_hooks";

import {
  CLIENT_HZ,
  COUNTRY_ROOM,
  COUNTRY_TILES,
  type CountryFrame,
  encodeCountryMove,
  Flag,
  PACE,
  TILE_UNITS,
} from "@sequoia-leaf/core";

import { LiveClient } from "../live-client.ts";
import { spread } from "./shared.ts";

const GROUNDS = { spread: 4000, square: 60 } as const;
const [port, ground, many, seconds, from, lead] = [
  Number(process.argv[2]),
  process.argv[3],
  Number(process.argv[4] ?? (process.argv[3] === "square" ? 400 : 2000)),
  Number(process.argv[5] ?? 20),
  Number(process.argv[6] ?? 0),
  Number(process.argv[7] ?? 1),
];
if (
  (ground !== "spread" && ground !== "square") ||
  ![port, many, seconds, from, lead].every((n) => Number.isInteger(n) && n >= 0)
) {
  console.error("Usage: bun apps/api/test/load/country.ts <port> <spread|square> [walkers] [seconds] [from] [lead]");
  process.exit(2);
}
const origin = `http://127.0.0.1:${port}`;
/** The walkers' ground: its west and north edge, and its size, in units. */
const side = GROUNDS[ground] * TILE_UNITS;
const corner = (COUNTRY_TILES / 2) * TILE_UNITS - side / 2;
const step = PACE.foot / CLIENT_HZ;

interface Walker {
  readonly n: number;
  client: LiveClient | null;
  you: number;
  readonly sent: Map<number, number>;
  seq: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  turnAt: number;
}

const all: Walker[] = Array.from({ length: many }, (_, n) => ({
  n,
  client: null,
  you: -1,
  sent: new Map(),
  seq: 0,
  x: corner + Math.random() * side,
  y: corner + Math.random() * side,
  dx: 0,
  dy: 0,
  turnAt: 0,
}));
/** This process's walkers by their number in the room. */
const byId = new Map<number, Walker>();

let moves: number[] = [];
let metAndParted = 0;
/** The words of who is about the walkers were told (`about`, `aboutChanged`), in bytes. */
let aboutBytes = 0;
let began = 0;
let before = { binary: 0, text: 0 };
const lag = monitorEventLoopDelay({ resolution: 5 });
lag.enable();
const phases: Record<string, unknown>[] = [];
const ms = (ns: number) => Number((ns / 1e6).toFixed(1));
const received = () => {
  const sum = { binary: 0, text: 0 };
  for (const w of all) {
    sum.binary += w.client?.received.binary ?? 0;
    sum.text += w.client?.received.text ?? 0;
  }
  return sum;
};

const begin = async (name: string) => {
  if (lead === 1) await fetch(`${origin}/load/phase?name=${name}`, { method: "POST" });
  moves = [];
  metAndParted = 0;
  aboutBytes = 0;
  before = received();
  began = performance.now();
  lag.reset();
};
const end = (name: string) => {
  const now = received();
  const perWalkerS = (bytes: number) => Math.round(bytes / many / ((performance.now() - began) / 1000));
  phases.push({
    name,
    walkers_connected: all.filter((w) => w.client !== null).length,
    moves_seen_ms: spread(moves),
    driver_event_loop_ms: { p50: ms(lag.percentile(50)), p99: ms(lag.percentile(99)), max: ms(lag.max) },
    received_bytes_per_walker_s: {
      motion: perWalkerS(now.binary - before.binary),
      text: perWalkerS(now.text - before.text),
      about: perWalkerS(aboutBytes),
    },
    met_and_parted_per_walker_s: Number((metAndParted / many / ((performance.now() - began) / 1000)).toFixed(2)),
  });
};

/** Each mover in a frame of the room's tick, timed from when its walker sent that move, if it was one of these. */
const heard = (w: Walker) => (frame: CountryFrame, at: number) => {
  if (frame.tick === 0) return;
  for (const e of frame.entries) {
    if (e.id === w.you) continue;
    const sent = byId.get(e.id)?.sent.get(e.seq);
    if (sent !== undefined) moves.push(at - sent);
  }
  // Only the timings are wanted: what arrives is let go.
  metAndParted += w.client?.country.length ?? 0;
  for (const m of w.client?.texts ?? [])
    if (m.t === "about" || m.t === "aboutChanged") aboutBytes += JSON.stringify(m).length;
  if (w.client) {
    w.client.frames.length = 0;
    w.client.country.length = 0;
    w.client.texts.length = 0;
    w.client.snapshots.length = 0;
  }
};

const connect = async (w: Walker): Promise<void> => {
  const opened = await LiveClient.open(origin, { bearer: `w${from + w.n}` }, COUNTRY_ROOM)
    .then(async (client) => ({ client, welcome: await client.welcome() }))
    .catch(() => null);
  if (opened === null) {
    setTimeout(() => void connect(w), 2000 + Math.random() * 3000);
    return;
  }
  w.client = opened.client;
  w.you = opened.welcome.you;
  byId.set(w.you, w);
  w.client.onFrame = heard(w);
};

/** A walker's next step: straight on, turning now and then, and back at the ground's edges. */
const walk = (w: Walker, now: number) => {
  if (w.client === null) return;
  if (now >= w.turnAt) {
    const a = Math.random() * 2 * Math.PI;
    Object.assign(w, { dx: Math.cos(a) * step, dy: Math.sin(a) * step, turnAt: now + 2000 + Math.random() * 4000 });
  }
  if (w.x + w.dx < corner || w.x + w.dx > corner + side) w.dx = -w.dx;
  if (w.y + w.dy < corner || w.y + w.dy > corner + side) w.dy = -w.dy;
  w.x += w.dx;
  w.y += w.dy;
  w.seq = (w.seq + 1) & 0xffff;
  const { x, y, dx, dy } = w;
  w.client.sendRaw(
    encodeCountryMove(w.seq, {
      x,
      y,
      vx: dx * CLIENT_HZ,
      vy: dy * CLIENT_HZ,
      facing: 0,
      pose: 1,
      flags: Flag.Moving,
      jump: 0,
      mode: "foot",
    }),
  );
  w.sent.set(w.seq, now);
  // Only the last few seconds' moves can still be seen.
  w.sent.delete((w.seq - 200) & 0xffff);
};
const walking = setInterval(() => {
  const now = performance.now();
  for (const w of all) walk(w, now);
}, 1000 / CLIENT_HZ);

await begin("join");
for (const [i, w] of all.entries()) setTimeout(() => void connect(w), (i * 5000) / many);
await Bun.sleep(8000);
end("join");

await begin(ground);
await Bun.sleep(seconds * 1000);
end(ground);

clearInterval(walking);
const leaf: unknown = lead === 1 ? await (await fetch(`${origin}/load/report`)).json() : null;
const cpu = process.cpuUsage();
console.log(
  JSON.stringify(
    { ground, walkers: many, from, driver_cpu_s: Number(((cpu.user + cpu.system) / 1e6).toFixed(1)), phases, leaf },
    null,
    2,
  ),
);
for (const w of all) w.client?.close();
process.exit(0);
