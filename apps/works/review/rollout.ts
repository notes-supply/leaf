/** LEAF_JOURNEY_ROLL=1 ./leaf journeys --home. Two real writers in turn on one disposable
 * database. Lose a reply after commit and keep the retry outstanding through a Map press. */
import { encodeMove, livePath } from "@sequoia-leaf/core";
import { crowdName } from "@sequoia-leaf/factory/test/crowd.ts";

import type { Journey } from "../../../packages/kit/tools/journey.ts";

export const recording = `{
  if (window !== top) {
    const s = window.releaseRecord = { saved: [] };
    window.WebSocket = class extends window.WebSocket {
      constructor(...args) {
        super(...args);
        this.addEventListener("open", () => { if (s.down) s.back = true; else s.live = true; });
        this.addEventListener("close", e => { if (e.code === 1012) s.down = true; });
      }
    };
    const request = window.fetch;
    window.fetch = async (...args) => {
      const reply = await request(...args);
      if (!reply.ok || new URL(reply.url).pathname !== "/v1/game/play/works") return reply;
      if (args[1]?.method !== "POST") {
        if (s.saved.length === 2) s.read = true;
        return reply;
      }
      const builds = JSON.parse(args[1].body).commands.filter(c => c.do === "build");
      if (!builds.length) return reply;
      const {results} = await reply.clone().json();
      for (const {id} of builds) {
        if (!results?.some(r => r.id === id && !r.refused)) throw Error("Build was refused");
        if (!s.first) {
          s.first = id;
          await new Promise(resolve => s.lose = resolve);
          throw TypeError("Reply lost at writer shutdown");
        }
        s.saved.push(id);
      }
      return reply;
    };
  }
}`;

export async function crossRelease(j: Journey): Promise<number> {
  const s = "win.releaseRecord";
  const belt = "win.worksPieces('Belt').length";
  await j.until("Leaf connected and the yard in place", `${s}?.live && win.worksPieces`);
  const x = Math.round(960 - 3 * Number(await j.read("win.worksScreenAt(1,0).x-win.worksScreenAt(0,0).x")));
  const before = Number(await j.read(belt));
  await j.press("Belt");
  await j.input("tap", x, 520);
  await j.until("old writer kept the first belt", `${s}.first`);
  await j.input("key", "Escape");
  process.send?.("replace");
  await j.until("writer stopped", `${s}.down`);
  await j.press("Belt");
  await j.input("tap", x, 424);
  await j.until("second belt while the writer is down", `${belt} === ${before + 2}`);
  await j.input("key", "Escape");
  await j.press("Back to town");
  await j.until("warn before leaving behind an edit", 'document.querySelector("#feed .k-toast.coral")');
  await Bun.sleep(400);
  await j.picture("unsaved");
  await j.until("live room back", `${s}.back`, 20000);
  await Bun.sleep(100);
  await j.input("key", "n");
  await j.until("Map while the first answer is outstanding", 'document.body.classList.contains("on-map")');
  await j.picture("map");
  await j.read(`(${s}.lose(), true)`);
  await j.until("replacement confirmed both presses, then sent the yard", `${s}.read`, 12000);
  if (!(await j.read(`${s}.saved[0] === ${s}.first && ${s}.saved[1] !== ${s}.first`)))
    j.fail("The retry must keep its identity and the second press must have its own");
  return before + 2;
}

/** LEAF_JOURNEY_ROLL=town or visit. A second member joins the new writer later.
 * Hold the visit's first successful read across an actual press. */
export const togetherRecording = `{
  const s = window.releaseRecord = { frames: 0, gap: 0, missing: 0, notice: 0, lost: 0, paused: 0 };
  window.WebSocket = class extends window.WebSocket {
    constructor(...args) {
      super(...args);
      this.addEventListener("message", e => {
        if (typeof e.data !== "string" || JSON.parse(e.data).t !== "welcome") return;
        s.room = new URL(this.url).searchParams.get("room");
        if (s.down) s.back = performance.now();
      }, {once: true});
      this.addEventListener("close", e => { if (e.code === 1012) s.down = performance.now(); });
    }
  };
  const request = window.fetch;
  window.fetch = async (...args) => {
    const reply = await request(...args);
    if (s.down && !s.release && reply.ok && new URL(reply.url).pathname.startsWith("/v1/game/play/works/of/"))
      await new Promise(resolve => s.release = resolve);
    return reply;
  };
  s.seen = () => window === top ? window.town.players().some(p => p.name === "Mossling" && p.alpha === 1) : window.worksVisit().owner?.alpha === 1;
  s.start = () => {
    let last = performance.now(), tickAt = last, tick;
    function frame() {
      if (s.stop) return;
      const now = performance.now();
      if (s.down) {
        s.frames++;
        if (window !== top) {
          const t = window.worksVisit().tick;
          if (t !== tick) {
            if (tick !== undefined) s.paused = Math.max(s.paused, now-tickAt);
            tickAt = now;
            tick = t;
          }
        }
        s.gap = Math.max(s.gap, now - last);
        if (!s.seen()) s.missing++;
        if (window === top && window.town.link().shown === "reconnecting") s.notice++;
      }
      last = now;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };
}`;

function neighbour(base: string, room: string, user: string, x: number, y: number): WebSocket {
  const ws: WebSocket = Reflect.construct(WebSocket, [
    base.replace(/^http/, "ws") + livePath(room),
    { headers: { Authorization: "Bearer as-" + user.toLowerCase() } },
  ]);
  let seq = 0;
  const timer = setInterval(() => {
    if (ws.readyState === 1) ws.send(encodeMove(++seq, { x, y, vx: 0, vy: 0, flags: 0, facing: 0, pose: 0, jump: 0 }));
  }, 125);
  ws.addEventListener("close", () => clearInterval(timer));
  return ws;
}

export async function crossTogether(j: Journey, view: "town" | "visit"): Promise<void> {
  const s = "win.releaseRecord";
  const town = view === "town";
  const shot = (at: string) => j.picture(`${process.env.LEAF_JOURNEY_ENGINE}-${view}-${at}`);
  await j.until("room welcome", `${s}?.room`);
  // This fixture serves static files from the same port. Load the status label's font before
  // closing it, just as on a visit that has already shown a card in Town.
  if (town) await j.read('document.fonts.load("16px Inter").then(() => true)');
  const base = String(await j.read("win.location.origin"));
  const room = String(await j.read(`${s}.room`));
  const pos = await j.point(town ? "win.town.me()" : 'win.worksPieces("Depot")[0]');
  const arrive = (offset: number) =>
    town
      ? neighbour(base, room, "Mossling", pos.x + 26 + offset, pos.y)
      : neighbour(base, room, crowdName(0), (pos.x + 2.5) * 16 + offset, (pos.y + 2) * 16);
  let ws = arrive(0);
  try {
    await j.until("neighbour present", `${s}.seen()`);
    const where = town ? 'win.town.players().find(p => p.name === "Mossling")?.x' : "win.worksVisit().owner?.x";
    const original = Number(await j.read(where));
    await Bun.sleep(400);
    await shot("before");
    await j.read(`(${s}.start(), true)`);
    process.send?.("replace");
    await j.until("writer stopped", `${s}.down`);
    if (town) {
      const x = Number(await j.read("win.town.me().x"));
      await j.input("keyDown", "a");
      try {
        await j.until("walking west during the swap", `win.town.me().x < ${x}-5`, 1000);
      } finally {
        await j.input("keyUp", "a");
      }
    }
    if (town) {
      await j.until("several retries", `win.performance.now()-${s}.down > 5450`, 8000);
      await shot("during");
    }
    await j.until("room restored", `${s}.back`, 20000);
    if (!town) await j.until("visitor checking for missed changes", `${s}.release`);
    await Bun.sleep(400);
    await shot("waiting");
    if (!town) {
      const reads = Number(await j.read("win.worksVisit().reads"));
      // Map eases through the rungs. Check that the press starts moving it with the
      // answer still out, then let it reach the map and return by the same button.
      const scale = "(win.worksScreenAt(1,0).x-win.worksScreenAt(0,0).x)";
      const close = Number(await j.read(scale));
      await j.press("Map");
      await Bun.sleep(850);
      await shot("pressed");
      await j.read(`(${s}.lost = Number(${scale} >= ${close}), ${s}.release(), true)`);
      await j.until("visit confirmed by the new writer", `win.worksVisit().reads > ${reads}`);
      if (!(await j.read(`${s}.lost`))) {
        await j.until("Map opened", 'document.body.classList.contains("on-map")');
        await j.press("Yard");
        await j.until("Back to the yard", '!document.body.classList.contains("on-map")');
      }
    }
    ws.close();
    ws = arrive(8);
    await Bun.sleep(950);
    await j.until("neighbour at their new position", `${s}.seen() && ${where} === ${original + 8}`);
    await shot("after");
    const result = await j.read(
      `(({frames,gap,notice,missing,lost,back,down,paused}) => ({frames,gap,notice,missing,lost,paused,swap:back-down}))(Object.assign(${s},{stop:true}))`,
    );
    console.log("Writer swap", view, JSON.stringify(result));
    if (await j.read(`${s}.missing || ${s}.notice || ${s}.lost`))
      j.fail("A neighbour disappeared, a connection warning showed or a press was lost");
  } finally {
    ws.close();
  }
}
