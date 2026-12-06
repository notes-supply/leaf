import { afterEach, describe, expect, test } from "bun:test";

import {
  COUNTRY_ROOM,
  type CountryEntry,
  decodeCountryMove,
  encodeCountryFrame,
  Flag,
  livePath,
  type Mode,
  type ToClient,
} from "@sequoia-leaf/core";

import { type CountryLive, joinCountry } from "./country.ts";
import { restart, start } from "./live.ts";
import { pretend } from "./net.ts";
import { forgetPresence } from "./presence.ts";
import { forgetLedger } from "./purse.ts";
import type { Step } from "./realtime.ts";
import { FakeSocket, HELLO, type Standin, standin, TESTER } from "./standin.ts";

const ME = { id: 1, player: TESTER.player.id, name: "Me", rank: null, guest: false };
const ANN = { id: 2, player: "a", name: "Ann", rank: "Captain", guest: false };
const welcome = (time: number, roster = [ME]): ToClient => ({
  t: "welcome",
  v: 3,
  you: 1,
  room: COUNTRY_ROOM,
  hz: 30,
  time,
  roster,
});
const step = (x: number, y: number): Step => ({ x, y, vx: 0, vy: 0, facing: 0, pose: 0, flags: Flag.Moving });
const entry = (id: number, x: number, mode: Mode = "foot"): CountryEntry => ({
  id,
  seq: 1,
  x,
  y: 500,
  vx: 0,
  vy: 0,
  facing: 0,
  pose: 0,
  flags: Flag.Moving,
  jump: 0,
  mode,
});

describe("the country, on the page", () => {
  let world: Standin | null = null;
  let country: CountryLive | null = null;
  let undo: (() => void) | null = null;
  const sockets: FakeSocket[] = [];
  afterEach(() => {
    country?.close();
    country = null;
    undo?.();
    undo = null;
    world?.done();
    world = null;
    sockets.length = 0;
    forgetPresence();
    restart();
    forgetLedger();
  });

  async function opened(): Promise<{ w: Standin; s: FakeSocket }> {
    const w = standin({ "GET /v1/game/hello": HELLO, "GET /v1/game/me": { status: 200, body: TESTER } });
    world = w;
    await start();
    undo = pretend({
      socket: (url) => {
        const s = new FakeSocket(url);
        sockets.push(s);
        return s;
      },
    });
    country = joinCountry();
    const s = sockets[0];
    if (!s) throw new Error("no socket");
    s.open();
    return { w, s };
  }

  test("joins the country's room and says where the player is and how they go, a change of mode alone too", async () => {
    const { s } = await opened();
    expect(s.url).toBe(`wss://leaf.example${livePath(COUNTRY_ROOM)}&device=desktop&player=${TESTER.player.id}`);
    s.says(welcome(world?.clock.now ?? 0));
    country?.move(step(1000, 2000), "foot");
    country?.move(step(1000, 2000), "trap");
    await Bun.sleep(80);
    const moves = s.sent.flatMap((f) => (typeof f === "string" ? [] : [decodeCountryMove(f)]));
    expect(moves.map((m) => [m?.motion.x, m?.motion.y, m?.motion.mode])).toEqual([
      [1000, 2000, "foot"],
      [1000, 2000, "trap"],
    ]);
  });

  test("hears who comes into hearing and where, follows them, and lets go of whoever leaves it", async () => {
    const { w, s } = await opened();
    const heard: string[] = [];
    country?.close();
    country = joinCountry({
      welcome: (you, roster) => heard.push(`welcome ${you} ${roster.length}`),
      met: (people) => heard.push(`met ${people.map((p) => p.name).join()}`),
      parted: (ids) => heard.push(`parted ${ids.join()}`),
      act: (id, kind, arg) => heard.push(`act ${id} ${kind} ${arg}`),
    });
    const t = sockets[1];
    if (!t) throw new Error("no socket");
    t.open();
    const now = w.clock.now;
    t.says(welcome(now));
    t.says({ t: "met", people: [ANN] });
    // Two frames 100 ms apart by Leaf's clock, each coming 30 ms after it was sent.
    w.clock.now = now + 30;
    t.sends(encodeCountryFrame(0, now, [entry(2, 100, "trap")]));
    w.clock.now = now + 130;
    t.sends(encodeCountryFrame(1, now + 100, [entry(2, 300, "trap")]));
    t.says({ t: "act", id: 2, kind: "emote", arg: "wave" });
    w.clock.now = now + 180;
    expect(country.sample(2)).toMatchObject({ x: 200, mode: "trap" });
    expect([...country.people().keys()]).toEqual([1, 2]);

    t.says({ t: "parted", ids: [2] });
    // Whoever left hearing is let go of, and a frame of theirs that comes after is not taken.
    t.sends(encodeCountryFrame(2, now + 200, [entry(2, 400)]));
    expect(country.sample(2)).toBeNull();
    expect(heard).toEqual(["welcome 1 1", "met Ann", "act 2 emote wave", "parted 2"]);
    expect(s.closed).not.toBeNull();
  });

  test("keeps the marks it hears, and lets them go at a new welcome", async () => {
    const { w, s } = await opened();
    s.says(welcome(w.clock.now));
    s.says({
      t: "marks",
      put: [
        { key: "a", x: 1, y: 2, body: { n: 1 } },
        { key: "b", x: 3, y: 4, body: null },
      ],
      gone: [],
    });
    s.says({ t: "marks", put: [{ key: "a", x: 1, y: 2, body: { n: 2 } }], gone: ["b"] });
    expect([...(country?.marks().values() ?? [])]).toEqual([{ key: "a", x: 1, y: 2, body: { n: 2 } }]);
    s.says(welcome(w.clock.now));
    expect(country?.marks().size).toBe(0);
  });

  test("watches a visit's room beside the country, asks again at each welcome, and hands on what it hears", async () => {
    const { w, s } = await opened();
    const heard: string[] = [];
    country?.close();
    country = joinCountry({
      watching: (room) => heard.push(`watching ${room}`),
      did: (rev, did, _after, ids) => heard.push(`did ${rev} ${did.length} ${ids?.join()}`),
      changed: (rev) => heard.push(`changed ${rev}`),
    });
    const t = sockets[1];
    if (!t) throw new Error("no socket");
    t.open();
    t.says(welcome(w.clock.now));
    const room = "visit:works:10000000-0000-0000-0000-0000000000c1";
    country.watch(room);
    t.says({ t: "watching", room });
    t.says({ t: "did", rev: 4, did: [{}], after: {}, ids: ["c-1"] });
    t.says({ t: "changed", rev: 5 });
    // Welcomed again (a reconnect), the watch is asked for again.
    t.says(welcome(w.clock.now));
    country.watch(null);
    const watches = t.sent.flatMap((f) => (typeof f === "string" && f.includes('"watch"') ? [JSON.parse(f)] : []));
    expect(watches).toEqual([
      { t: "watch", room },
      { t: "watch", room },
      { t: "watch", room: null },
    ]);
    expect(heard).toEqual([`watching ${room}`, "did 4 1 c-1", "changed 5"]);
    expect(s.closed).not.toBeNull();
  });

  test("says after a welcome what it would watch, nothing too, though it said so while the connection was down", async () => {
    const { w } = await opened();
    const t = sockets[0];
    if (!t) throw new Error("no socket");
    t.says(welcome(w.clock.now));
    country?.watch("visit:works:10000000-0000-0000-0000-0000000000c1");
    t.drop();
    // Ended while nothing could carry it.
    country?.watch(null);
    await Bun.sleep(800);
    const u = sockets[1];
    if (!u) throw new Error("no second socket");
    u.open();
    u.says(welcome(w.clock.now));
    expect(u.texts().filter((m) => m["t"] === "watch")).toEqual([{ t: "watch", room: null }]);
  });
});
