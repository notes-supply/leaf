import { describe, expect, it } from "bun:test";

import {
  CELL_UNITS,
  type CountryFrame,
  decodeCountryFrame,
  encodeCountryMove,
  Flag,
  type Going,
  type Mode,
  NEAREST,
  PACE,
  SERVER_HZ,
  TILE_UNITS,
} from "@sequoia-leaf/core";
import { Effect } from "effect";

import { Country } from "../src/live/country.ts";
import type { Dweller } from "../src/live/hearing.ts";
import { type Connection, noTally, QUIET_MS, Rooms } from "../src/live/room.ts";

/** Everything one person in the country was sent: each text as an object, and each binary frame, decoded. */
function inbox() {
  const texts: Record<string, unknown>[] = [];
  const frames: CountryFrame[] = [];
  const raw: Uint8Array[] = [];
  const take = (frame: string | Uint8Array) => {
    if (typeof frame === "string") texts.push(JSON.parse(frame));
    else {
      raw.push(frame);
      const decoded = decodeCountryFrame(frame);
      if (decoded) frames.push(decoded);
    }
  };
  const connection: Connection = {
    writeIf: (next, tally) =>
      Effect.sync(() => {
        const frame = next();
        if (frame === null) return void tally.passed++;
        take(frame);
        tally.direct++;
      }),
  };
  return {
    texts,
    frames,
    raw,
    /** The `t` of each text, in order. */
    said: () => texts.map((m) => m["t"]),
    clear: () => {
      texts.length = 0;
      frames.length = 0;
      raw.length = 0;
    },
    outbox: {
      send(frame: string | Uint8Array) {
        take(frame);
        return true;
      },
      connection: () => connection,
    },
  };
}

type Inbox = ReturnType<typeof inbox>;

/** A place in the country: in cell (`cx`, `cy`), `dx` and `dy` tiles in from its corner. */
const place = (cx: number, cy: number, dx = 64, dy = 64) => ({
  x: cx * CELL_UNITS + dx * TILE_UNITS,
  y: cy * CELL_UNITS + dy * TILE_UNITS,
});

const going = (x: number, y: number, mode: Mode = "foot", flags: number = Flag.Moving, jump = 0): Going => ({
  x,
  y,
  vx: 0,
  vy: 0,
  facing: 0,
  pose: 0,
  flags,
  jump,
  mode,
});

/** A country with a hand-set clock, and people in it by name. */
function country(open = true) {
  const room = new Country(open);
  const people = new Map<string, { d: Dweller; box: Inbox; seq: number; jump: number }>();
  let n = 0;
  return {
    room,
    /** Somebody comes in, in no cell yet. */
    join(name: string, time = 0) {
      const box = inbox();
      n++;
      const d = room.join(
        { player: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, name, rank: null, guest: false },
        box.outbox,
        time,
        SERVER_HZ,
        3,
      );
      const who = { d, box, seq: 0, jump: 0 };
      people.set(name, who);
      return who;
    },
    /** Somebody's move, as their game sends it, read as the room reads it. */
    move(name: string, at: { x: number; y: number }, time: number, mode: Mode = "foot", flags: number = Flag.Moving) {
      const who = people.get(name);
      if (!who) throw new Error(`nobody called ${name}`);
      who.seq++;
      const move = room.read(encodeCountryMove(who.seq, going(at.x, at.y, mode, flags, who.jump)));
      if (!move) throw new Error("the move did not read");
      return room.move(who.d.member.id, move.seq, move.motion, time);
    },
    /** One of the room's ticks, written to everybody it is for as Live writes it; says how many it was for. */
    tick(at: number, time: number): number {
      const told = room.flush(at, time);
      if (told === null) return 0;
      for (const r of told.to) Effect.runSync(r.connection.writeIf(() => told.for(r), noTally()));
      return told.to.length;
    },
    box: (name: string) => people.get(name)?.box ?? inbox(),
    id: (name: string) => people.get(name)?.d.member.id ?? -1,
  };
}

/** The ids met, parted, and moved in what somebody was sent since it was last cleared. */
const metIn = (box: Inbox) =>
  box.texts.flatMap((m) =>
    m["t"] === "met" && Array.isArray(m["people"]) ? m["people"].map((p: { id: number }) => p.id) : [],
  );
const partedIn = (box: Inbox) =>
  box.texts.flatMap((m) =>
    m["t"] === "parted" && Array.isArray(m["ids"]) ? m["ids"].filter((id) => typeof id === "number") : [],
  );
const movedIn = (box: Inbox) => box.frames.flatMap((f) => f.entries.map((e) => e.id));

/** How many times the room shows Bob jumping after a move `dt` ms after the last, `tiles` further on. */
function jumpsAfter(from: Mode, to: Mode, tiles: number, dt: number): number {
  const c = country();
  const bob = c.join("Bob");
  c.move("Bob", place(10, 10, 0), 0, from);
  c.move("Bob", place(10, 10, tiles), dt, to);
  return bob.d.shown.state === "seen" ? bob.d.shown.jump : -1;
}

/** `many` people walking in one cell, in a row a tile apart from the west edge, and Ann at the edge. */
function crowd(many: number) {
  const c = country();
  for (let i = 0; i < many; i++) {
    c.join(`p${i}`);
    c.move(`p${i}`, place(10, 10, 1 + i), 0);
  }
  const ann = c.join("Ann");
  c.move("Ann", place(10, 10, 0), 0);
  c.tick(1, 10);
  ann.box.clear();
  return { c, ann };
}

describe("the country's switch", () => {
  it("takes nobody while it is shut: to Live there is no such room", () => {
    const rooms = new Rooms(new Country(false));
    expect(rooms.knows("country")).toBe(false);
    expect(rooms.hall("country")).toBeUndefined();
    expect([...rooms.halls()]).toEqual([]);
    expect(rooms.knows("town")).toBe(true);
  });

  it("is one room, with no copies, while it is open", () => {
    const c = new Country(true);
    const rooms = new Rooms(c);
    expect(rooms.knows("country")).toBe(true);
    expect(rooms.hall("country")).toBe(c);
    expect(rooms.hall("country/2")).toBeUndefined();
    expect(rooms.place("country")).toBeUndefined();
  });
});

describe("coming in", () => {
  it("is heard by nobody, and hears nobody, until the first move says where", () => {
    const c = country();
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10), 0);
    const bob = c.join("Bob");
    expect(ann.box.said()).toEqual(["welcome"]);
    expect(bob.box.texts[0]).toMatchObject({ t: "welcome", room: "country", roster: [{ name: "Bob" }] });
    expect(bob.box.frames).toEqual([]);

    c.move("Bob", place(10, 10, 70, 70), 10);
    // Each meets the other, and is told at once where they are.
    expect(metIn(ann.box)).toEqual([c.id("Bob")]);
    expect(metIn(bob.box)).toEqual([c.id("Ann")]);
    expect(movedIn(ann.box)).toEqual([c.id("Bob")]);
    expect(movedIn(bob.box)).toEqual([c.id("Ann")]);
    expect(bob.box.frames[0]?.entries[0]).toMatchObject(place(10, 10));
  });

  it("is welcomed with only whoever is in hearing: nobody is sent the whole room", () => {
    const c = country();
    c.join("Ann");
    c.move("Ann", place(10, 10), 0);
    c.join("Far");
    c.move("Far", place(40, 40), 0);
    const bob = c.join("Bob");
    c.move("Bob", place(11, 11), 0);
    c.room.greet(bob.d, 50, SERVER_HZ, 3);
    const welcome = bob.box.texts.findLast((m) => m["t"] === "welcome");
    expect(welcome?.["roster"]).toEqual([
      expect.objectContaining({ name: "Ann" }),
      expect.objectContaining({ name: "Bob" }),
    ]);
    expect(
      bob.box.frames
        .at(-1)
        ?.entries.map((e) => e.id)
        .toSorted((a, b) => a - b),
    ).toEqual([c.id("Ann"), c.id("Bob")].toSorted((a, b) => a - b));
  });
});

describe("moving about", () => {
  it("within hearing, meets and parts nobody", () => {
    const c = country();
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10), 0);
    c.join("Bob");
    c.move("Bob", place(11, 10), 0);
    ann.box.clear();
    // Bob goes from the cell east of Ann's to Ann's own: Ann heard him there and hears him here.
    c.move("Bob", place(10, 10, 120), 100);
    expect(ann.box.said()).toEqual([]);
  });

  it("across a cell's edge, meets whoever comes into hearing and parts from whoever is left behind, both ways", () => {
    const c = country();
    const west = c.join("West");
    c.move("West", place(9, 10), 0);
    const east = c.join("East");
    c.move("East", place(12, 10), 0);
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10, 127), 0);
    expect(metIn(ann.box)).toEqual([c.id("West")]);
    for (const b of [west, east, ann]) b.box.clear();

    // One step east, over the edge between cells 10 and 11.
    c.move("Ann", place(11, 10, 0), 50);
    expect(partedIn(ann.box)).toEqual([c.id("West")]);
    expect(metIn(ann.box)).toEqual([c.id("East")]);
    expect(partedIn(west.box)).toEqual([c.id("Ann")]);
    expect(metIn(east.box)).toEqual([c.id("Ann")]);
    // Whoever met somebody is told where they are, before any tick says more.
    expect(east.box.said()).toEqual(["met"]);
    expect(movedIn(east.box)).toEqual([c.id("Ann")]);
  });

  it("across a corner, meets five cells and parts from five", () => {
    const c = country();
    // One person in each cell from (8, 8) to (12, 12).
    for (let x = 8; x <= 12; x++)
      for (let y = 8; y <= 12; y++) {
        c.join(`${x},${y}`);
        c.move(`${x},${y}`, place(x, y), 0);
      }
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10, 127, 127), 0);
    expect(metIn(ann.box)).toHaveLength(9);
    ann.box.clear();
    c.move("Ann", place(11, 11, 0, 0), 50);
    const named = (ids: number[]) =>
      ids.map((id) => [...c.room.people.values()].find((d) => d.member.id === id)?.member.name ?? "").toSorted();
    expect(named(partedIn(ann.box))).toEqual(["10,9", "11,9", "9,10", "9,11", "9,9"].toSorted());
    expect(named(metIn(ann.box))).toEqual(["10,12", "11,12", "12,10", "12,11", "12,12"].toSorted());
  });

  it("at the country's corner, hears the four cells there are", () => {
    const c = country();
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 2],
    ] as const) {
      c.join(`${x},${y}`);
      c.move(`${x},${y}`, place(x, y), 0);
    }
    const ann = c.join("Ann");
    c.move("Ann", { x: 0, y: 0 }, 0);
    expect(metIn(ann.box)).toHaveLength(4);
  });

  it("jumping far, parts from everybody and meets everybody where it lands", () => {
    const c = country();
    c.join("Here");
    c.move("Here", place(10, 10), 0);
    c.join("There");
    c.move("There", place(300, 300), 0);
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10, 1), 0);
    ann.box.clear();
    c.move("Ann", place(300, 300, 1), 50);
    expect(partedIn(ann.box)).toEqual([c.id("Here")]);
    expect(metIn(ann.box)).toEqual([c.id("There")]);
    // Shown as a jump: the first move was one, and this is another.
    expect(ann.d.shown.state === "seen" && ann.d.shown.jump).toBe(2);
  });
});

describe("pace", () => {
  it("shows a move faster than its mode's pace as a jump", () => {
    // A second on foot is 8 tiles; in a trap, 52. The first move is a jump of its own.
    expect(jumpsAfter("foot", "foot", 8, 1000)).toBe(1);
    expect(jumpsAfter("foot", "foot", 20, 1000)).toBe(2);
    expect(jumpsAfter("trap", "trap", 52, 1000)).toBe(1);
    expect(jumpsAfter("trap", "trap", 100, 1000)).toBe(2);
    expect(PACE.trap / PACE.foot).toBe(6.5);
  });

  it("takes the faster mode of the two at a change, so getting down from a trap is no jump", () => {
    expect(jumpsAfter("trap", "foot", 52, 1000)).toBe(1);
  });
});

describe("a tick", () => {
  it("sends the movers that changed in a cell to everybody who hears it, in one frame a cell shares", () => {
    const c = country();
    const a = c.join("A");
    c.move("A", place(10, 10, 1), 0);
    const b = c.join("B");
    c.move("B", place(10, 10, 2), 0);
    const far = c.join("Far");
    c.move("Far", place(12, 10), 0);
    const near = c.join("Near");
    c.move("Near", place(11, 10), 0);
    c.tick(1, 10);
    for (const x of [a, b, far, near]) x.box.clear();

    c.move("A", place(10, 10, 3), 50);
    // A tick that is nobody's turn to be told again (`dueAt`): only what changed goes.
    expect(c.tick(10, 60)).toBe(3);
    expect(movedIn(a.box)).toEqual([c.id("A")]);
    expect(movedIn(b.box)).toEqual([c.id("A")]);
    expect(movedIn(near.box)).toEqual([c.id("A")]);
    expect(far.box.frames).toEqual([]);
    // A and B are in one cell and hear the same: one frame, made once.
    expect(a.box.raw[0]).toBe(b.box.raw[0]);
    expect(a.box.raw[0]).not.toBe(near.box.raw[0]);
  });

  it("tells nobody of somebody who left between the tick and their turn", () => {
    const c = country();
    const a = c.join("A");
    c.move("A", place(10, 10, 1), 0);
    c.join("B");
    c.move("B", place(10, 10, 2), 0);
    c.tick(1, 10);
    a.box.clear();
    c.move("B", place(10, 10, 3), 50);
    const told = c.room.flush(2, 60);
    c.room.leave(c.id("B"));
    for (const r of told?.to ?? []) Effect.runSync(r.connection.writeIf(() => told?.for(r) ?? null, noTally()));
    expect(partedIn(a.box)).toEqual([c.id("B")]);
    expect(a.box.frames).toEqual([]);
  });

  it("stands still whoever has gone quiet, and has no work once nobody walks", () => {
    const c = country();
    const a = c.join("A");
    c.move("A", place(10, 10, 1), 0);
    c.join("B");
    c.move("B", place(10, 10, 2), 0);
    c.tick(1, 10);
    a.box.clear();
    expect(c.room.working).toBe(true);
    c.tick(2, QUIET_MS + 10);
    expect(a.box.frames.flatMap((f) => f.entries.map((e) => e.flags))).toEqual([0, 0]);
    // What is owed to those hearing from afar is told at each one's turn, within a second.
    for (let t = 3; t < 3 + SERVER_HZ; t++) c.tick(t, QUIET_MS + 10 + t);
    expect(c.room.working).toBe(false);
  });
});

describe("a crowd", () => {
  it("is heard in full by nobody: at most the nearest 64 at the full rate, the rest once a second", () => {
    const { c, ann } = crowd(100);
    const seen = new Map<number, number>();
    // A second of ticks, everybody walking at every one.
    for (let t = 2; t < 2 + SERVER_HZ; t++) {
      for (let i = 0; i < 100; i++) c.move(`p${i}`, place(10, 10, 1 + i, (t % 2) + 1), t * 33);
      ann.box.clear();
      c.tick(t, t * 33 + 1);
      const ids = movedIn(ann.box);
      expect(ids.length).toBeLessThanOrEqual(NEAREST + Math.ceil(100 / SERVER_HZ) + 1);
      for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1);
    }
    const near = Array.from({ length: NEAREST }, (_, i) => c.id(`p${i}`));
    const far = Array.from({ length: 100 - NEAREST }, (_, i) => c.id(`p${NEAREST + i}`));
    // The 64 nearest at every tick; each of the others once in the second.
    expect(near.every((id) => seen.get(id) === SERVER_HZ)).toBe(true);
    expect(far.map((id) => seen.get(id))).toEqual(far.map(() => 1));
  });

  it("is heard in full, in one shared frame, at 64 others or fewer", () => {
    const { c, ann } = crowd(NEAREST);
    c.box("p0").clear();
    for (let i = 0; i < NEAREST; i++) c.move(`p${i}`, place(10, 10, 1 + i, 2), 50);
    c.tick(2, 60);
    expect(movedIn(ann.box)).toHaveLength(NEAREST);
    expect(movedIn(c.box("p0"))).toHaveLength(NEAREST);
    expect(ann.box.raw[0]).toBe(c.box("p0").raw[0]);
  });

  it("chooses again as people move: whoever comes nearest is heard at the full rate within a second", () => {
    const { c, ann } = crowd(100);
    // The furthest walks up to Ann; everybody else stands.
    c.move("p99", place(10, 10, 0, 1), 100);
    for (let t = 2; t < 2 + SERVER_HZ + 1; t++) {
      c.move("p99", place(10, 10, 0, 1 + (t % 2)), t * 33);
      c.tick(t, t * 33 + 1);
    }
    ann.box.clear();
    c.move("p99", place(10, 10, 0, 3), 2000);
    c.tick(100, 2001);
    expect(movedIn(ann.box)).toEqual([c.id("p99")]);
  });

  it("tells where somebody stopped who was far when they did and is among the nearest by their turn", () => {
    const { c, ann } = crowd(100);
    const turn = c.id("p99") % SERVER_HZ;
    // p99 walks up beside Ann and stands, just after their turn: Ann, who hears them from afar, is owed it.
    c.move("p99", place(10, 10, 0, 63), (turn + 1) * 33, "foot", 0);
    c.tick(turn + 1, (turn + 1) * 33 + 1);
    // Before their next turn Ann chooses again (somebody near her takes a step), and p99 is among her nearest.
    const again = turn + SERVER_HZ - 2;
    c.move("p0", place(10, 10, 1, 63), again * 33);
    c.tick(again, again * 33 + 1);
    expect(ann.d.near.has(c.room.people.get(c.id("p99")) ?? ann.d)).toBe(true);
    expect(movedIn(ann.box)).not.toContain(c.id("p99"));
    for (let t = again + 1; t <= turn + SERVER_HZ; t++) c.tick(t, t * 33 + 1);
    expect(ann.box.frames.flatMap((f) => f.entries).findLast((e) => e.id === c.id("p99"))).toMatchObject({
      ...place(10, 10, 0, 63),
      flags: 0,
    });
  });

  it("tells where somebody stopped who was far when they did, though the crowd has thinned by their turn", () => {
    // 65 others: one over what is heard in full. The furthest stands somewhere else just after their turn.
    const { c, ann } = crowd(NEAREST + 1);
    const last = `p${NEAREST}`;
    const turn = c.id(last) % SERVER_HZ;
    c.move(last, place(10, 10, 100, 70), (turn + 1) * 33, "foot", 0);
    c.tick(turn + 1, (turn + 1) * 33 + 1);
    expect(movedIn(ann.box)).not.toContain(c.id(last));
    // Somebody leaves: Ann's hearing is no crowd now.
    c.room.leave(c.id("p0"));
    for (let t = turn + 2; t <= turn + SERVER_HZ; t++) c.tick(t, t * 33 + 1);
    expect(ann.box.frames.flatMap((f) => f.entries).findLast((e) => e.id === c.id(last))).toMatchObject({
      ...place(10, 10, 100, 70),
      flags: 0,
    });
  });
});

describe("acts and leaving", () => {
  it("go to whoever hears the one who did it, and to nobody else", () => {
    const c = country();
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10), 0);
    const near = c.join("Near");
    c.move("Near", place(11, 11), 0);
    const far = c.join("Far");
    c.move("Far", place(13, 10), 0);
    for (const x of [ann, near, far]) x.box.clear();
    c.room.act(c.id("Ann"), "emote", "wave");
    c.room.leave(c.id("Ann"));
    expect(near.box.texts).toEqual([
      { t: "act", id: c.id("Ann"), kind: "emote", arg: "wave" },
      { t: "parted", ids: [c.id("Ann")] },
    ]);
    expect(far.box.texts).toEqual([]);
    expect(ann.box.texts).toEqual([]);
  });
});

describe("marks", () => {
  it("are told to whoever hears their cell: as they come into hearing, as they change, and as they go", () => {
    const c = country();
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10), 0);
    const far = c.join("Far");
    c.move("Far", place(20, 10), 0);
    const body = { owner: "Ann", plots: [1, 4] };
    c.room.mark("site:1", place(11, 10).x, place(11, 10).y, body);
    const put = { t: "marks", put: [{ key: "site:1", ...place(11, 10), body }], gone: [] };
    expect(ann.box.texts.at(-1)).toEqual(put);
    expect(far.box.said()).toEqual(["welcome"]);

    // Changed: told again.
    c.room.mark("site:1", place(11, 10).x, place(11, 10).y, { ...body, plots: [1, 4, 5] });
    expect(ann.box.texts.at(-1)).toMatchObject({ put: [{ body: { plots: [1, 4, 5] } }] });

    // Ann walks away from it: gone; Far walks up to it: told it.
    c.move("Ann", place(8, 10), 100);
    expect(ann.box.texts.at(-1)).toEqual({ t: "marks", put: [], gone: ["site:1"] });
    c.move("Far", place(12, 11), 100);
    expect(far.box.texts.at(-1)).toMatchObject({ t: "marks", put: [{ key: "site:1" }] });

    // Moved out of Far's hearing, then dropped: gone, and nobody hears of it again.
    c.room.mark("site:1", place(30, 30).x, place(30, 30).y, body);
    expect(far.box.texts.at(-1)).toEqual({ t: "marks", put: [], gone: ["site:1"] });
    c.room.mark("site:1", place(12, 11).x, place(12, 11).y, body);
    c.room.unmark("site:1");
    expect(far.box.texts.at(-1)).toEqual({ t: "marks", put: [], gone: ["site:1"] });
    const welcomeAgain = c.join("Late");
    c.move("Late", place(12, 11), 200);
    expect(welcomeAgain.box.said()).not.toContain("marks");
  });

  it("come with the welcome, after who and where", () => {
    const c = country();
    c.room.mark("tree", place(10, 10).x, place(10, 10).y, null);
    const ann = c.join("Ann");
    c.move("Ann", place(10, 10), 0);
    ann.box.clear();
    c.room.greet(ann.d, 10, SERVER_HZ, 3);
    expect(ann.box.said()).toEqual(["welcome", "marks"]);
    expect(ann.box.frames).toHaveLength(1);
  });
});
