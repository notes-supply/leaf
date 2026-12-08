// bun apps/api/test/load/drive.ts <port> [walkers] [owners] [visitors] [seconds] [sweep] [churn] [from]
// Loads a Leaf started with `leaf.ts`, from a process of its own, and says how it held up, as JSON.
import { monitorEventLoopDelay } from "node:perf_hooks";

import { CLIENT_HZ, Flag, playPath, visitPath } from "@sequoia-leaf/core";
import { Schema } from "effect";

import { LiveClient } from "../live-client.ts";
import { coldId, ownerId, spread } from "./shared.ts";

const [port, walkers, owners, visitors, seconds, sweepMost, churn, from] = [
  process.argv[2],
  process.argv[3] ?? 300,
  process.argv[4] ?? 20,
  process.argv[5] ?? 50,
  process.argv[6] ?? 20,
  process.argv[7] ?? 300,
  process.argv[8] ?? 0,
  process.argv[9] ?? 0,
].map(Number);
if (
  port === undefined ||
  walkers === undefined ||
  owners === undefined ||
  visitors === undefined ||
  seconds === undefined ||
  sweepMost === undefined ||
  churn === undefined ||
  from === undefined ||
  ![port, walkers, owners, visitors, seconds, sweepMost, churn, from].every((n) => Number.isInteger(n) && n >= 0) ||
  walkers < 2
) {
  console.error(
    "Usage: bun apps/api/test/load/drive.ts <port> [walkers >= 2] [owners] [visitors] [seconds] [sweep] [churn] [from]",
  );
  process.exit(2);
}
const origin = `http://127.0.0.1:${port}`;

let moves: number[] = [];
let commands: number[] = [];
let refused: Record<string, number> = {};
let visits: number[] = [];
let coldVisits: number[] = [];
let abouts = 0;
let aboutBytes = 0;
let phaseBegan = 0;
let receivedBefore = { binary: 0, text: 0 };
const phases: { name: string; [measure: string]: unknown }[] = [];
const lag = monitorEventLoopDelay({ resolution: 5 });
lag.enable();
const ms = (ns: number) => Number((ns / 1e6).toFixed(1));
const begin = async (name: string) => {
  await fetch(`${origin}/load/phase?name=${name}`, { method: "POST" });
  moves = [];
  commands = [];
  refused = {};
  visits = [];
  coldVisits = [];
  abouts = 0;
  aboutBytes = 0;
  receivedBefore = received();
  phaseBegan = performance.now();
  lag.reset();
};
const end = (name: string, more: Record<string, unknown> = {}) => {
  const now = received();
  const perWalkerS = (bytes: number) => Math.round(bytes / walkers / ((performance.now() - phaseBegan) / 1000));
  phases.push({
    name,
    moves_seen_ms: spread(moves),
    driver_event_loop_ms: { p50: ms(lag.percentile(50)), p99: ms(lag.percentile(99)), max: ms(lag.max) },
    received_bytes_per_walker_s: {
      motion: perWalkerS(now.binary - receivedBefore.binary),
      text: perWalkerS(now.text - receivedBefore.text),
      about: perWalkerS(aboutBytes),
    },
    works_commands_ms: spread(commands),
    works_answers_not_200: refused,
    about_frames: {
      n: abouts,
      kib_per_walker_s: Number((aboutBytes / 1024 / walkers / ((performance.now() - phaseBegan) / 1000)).toFixed(1)),
    },
    ...(visits.length > 0 && { visits_ms: spread(visits) }),
    ...(coldVisits.length > 0 && { visits_to_a_cold_yard_ms: spread(coldVisits) }),
    ...more,
  });
};

interface Walker {
  readonly n: number;
  client: LiveClient | null;
  room: string;
  you: number;
  sent: Map<number, number>;
  openedAt: number;
  x: number;
  dx: number;
}
let failedOpens = 0;
const sentToClosed = { binary: 0, text: 0 };
const received = () => {
  const sum = { ...sentToClosed };
  for (const w of all) {
    sum.binary += w.client?.received.binary ?? 0;
    sum.text += w.client?.received.text ?? 0;
  }
  return sum;
};
const letGo = (w: Walker) => {
  if (w.client === null) return;
  sentToClosed.binary += w.client.received.binary;
  sentToClosed.text += w.client.received.text;
  w.client.close();
  w.client = null;
};
const sentBy = new Map<string, Map<number, number>>();
const keyOf = (room: string, you: number) => `${room}#${you}`;

const seated = (w: Walker, welcome: { room: string; you: number }) => {
  sentBy.delete(keyOf(w.room, w.you));
  Object.assign(w, { room: welcome.room, you: welcome.you, sent: new Map() });
  sentBy.set(keyOf(w.room, w.you), w.sent);
};

const connect = async (w: Walker): Promise<void> => {
  const opened = await LiveClient.open(origin, { bearer: `w${from + w.n}` })
    .then(async (client) => ({ client, welcome: await client.next("welcome", () => true, 5000) }))
    .catch(() => null);
  if (opened === null) {
    failedOpens++;
    setTimeout(() => void connect(w), 2000 + Math.random() * 3000);
    return;
  }
  const { client, welcome } = opened;
  seated(w, welcome);
  Object.assign(w, { client, openedAt: performance.now() });
  client.onSnapshot = (snapshot, at) => {
    for (const e of snapshot.entries) {
      if (e.id === w.you) continue;
      const sent = sentBy.get(keyOf(w.room, e.id))?.get(e.seq);
      if (sent !== undefined) moves.push(at - sent);
    }
    for (const m of client.texts)
      if (m.t === "about" || m.t === "aboutChanged") {
        abouts++;
        aboutBytes += JSON.stringify(m).length;
      }
    client.snapshots.length = 0;
    client.texts.length = 0;
  };
};

const all: Walker[] = Array.from({ length: walkers }, (_, n) => ({
  n,
  client: null,
  room: "",
  you: -1,
  sent: new Map(),
  openedAt: 0,
  x: (n * 37) % 512,
  dx: 64 / CLIENT_HZ,
}));
const out = new Set<number>();
const step = (w: Walker) => {
  if (w.client === null || out.has(w.n)) return;
  w.x += w.dx;
  if (w.x < 0 || w.x > 512) w.dx = -w.dx;
  const seq = w.client.move({
    x: w.x,
    y: (w.n * 53) % 352,
    vx: w.dx * CLIENT_HZ,
    vy: 0,
    facing: w.dx > 0 ? 2 : 1,
    pose: 1,
    flags: Flag.Moving,
    jump: 0,
  });
  w.sent.set(seq, performance.now());
  w.sent.delete((seq - 200) & 0xffff);
};
const walking = setInterval(() => all.forEach(step), 1000 / CLIENT_HZ);
const joining = setInterval(() => {
  for (const w of all) {
    if (w.client === null || performance.now() - w.openedAt < 20_000 || Math.random() >= 1 / 30) continue;
    letGo(w);
    void connect(w);
  }
}, 1000);
const churning = setInterval(() => {
  for (let i = 0; i < churn; i++) {
    const w = all[Math.floor(Math.random() * all.length)];
    const client = w?.client;
    if (w === undefined || !client || out.has(w.n)) continue;
    out.add(w.n);
    client.send({ t: "leave" });
    setTimeout(() => {
      if (w.client !== client) {
        out.delete(w.n);
        return;
      }
      void client
        .join()
        .then((welcome) => seated(w, welcome))
        .catch(() => undefined)
        .finally(() => out.delete(w.n));
    }, 1000);
  }
}, 1000);

let made = 0;
const command = async (i: number) => {
  const sent = performance.now();
  const many = 1 + Math.floor(Math.random() * 8);
  const answer = await fetch(`${origin}${playPath("works")}`, {
    method: "POST",
    headers: { Authorization: `Bearer o${i}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      player: ownerId(i),
      commands: Array.from({ length: many }, () => ({ id: `load-${++made}`, do: "collect", tick: 0 })),
    }),
  });
  await answer.arrayBuffer();
  if (answer.status === 200) commands.push(performance.now() - sent);
  else refused[answer.status] = (refused[answer.status] ?? 0) + 1;
};
const paging = Array.from({ length: owners }, (_, i) =>
  setTimeout(
    function again() {
      void command(i).finally(() => (stopped ? undefined : setTimeout(again, 1000)));
    },
    (i * 1000) / Math.max(1, owners),
  ),
);
let stopped = false;

const visitBurst = (owner: string, many: number, times: number[]) =>
  Promise.all(
    Array.from({ length: many }, async (_, n) => {
      const sent = performance.now();
      const answer = await fetch(`${origin}${visitPath("works", owner)}`, {
        headers: { Authorization: `Bearer v${n}` },
      });
      await answer.arrayBuffer();
      if (answer.status === 200) times.push(performance.now() - sent);
      else refused[`visit ${answer.status}`] = (refused[`visit ${answer.status}`] ?? 0) + 1;
    }),
  );

await begin("join");
for (const [i, w] of all.entries()) {
  setTimeout(() => void connect(w), (i * 5000) / walkers);
}
await Bun.sleep(8000);
end("join", { walkers_connected: all.filter((w) => w.client !== null).length });

await begin("walk");
await Bun.sleep(seconds * 1000);
end("walk", { walkers_connected: all.filter((w) => w.client !== null).length });

await begin("visits");
const burst = visitBurst(ownerId(0), visitors, visits);
await Bun.sleep(seconds * 1000);
await burst;
end("visits");

await begin("sweep");
const sweepBegan = performance.now();
await fetch(`${origin}/load/sweep`, { method: "POST" });
const coldBurst = visitBurst(coldId(0), visitors, coldVisits);
const Swept = Schema.Struct({ done: Schema.Boolean, took_s: Schema.NullOr(Schema.Number) });
let swept: typeof Swept.Type = { done: false, took_s: null };
while (!swept.done && performance.now() - sweepBegan < sweepMost * 1000) {
  // oxlint-disable-next-line no-await-in-loop -- asked again every two seconds
  await Bun.sleep(2000);
  // oxlint-disable-next-line no-await-in-loop -- asked again every two seconds
  swept = Schema.decodeUnknownSync(Swept)(await (await fetch(`${origin}/load/swept`)).json());
}
await coldBurst;
end("sweep", { sweep: swept.done ? `done in ${swept.took_s} s` : `not done after ${sweepMost} s` });

stopped = true;
clearInterval(walking);
clearInterval(joining);
clearInterval(churning);
paging.forEach(clearTimeout);
const leaf: unknown = await (await fetch(`${origin}/load/report`)).json();
const cpu = process.cpuUsage();
console.log(
  JSON.stringify(
    {
      walkers,
      owners,
      visitors,
      driver_cpu_s: Number(((cpu.user + cpu.system) / 1e6).toFixed(1)),
      connections_refused: failedOpens,
      phases,
      leaf,
    },
    null,
    2,
  ),
);
for (const w of all) w.client?.close();
process.exit(0);
