import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { isRecord } from "@sequoia-leaf/kit/net.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { type Reply, type Route, type Sent, type Standin, standin, until } from "@sequoia-leaf/kit/standin.ts";
import {
  COMMANDS,
  foughtOf,
  isPlanning,
  LEGACY_ERA,
  newTable,
  type RaidCommand,
  type RaidNote,
  startRun,
  tableView,
} from "@sequoia-leaf/raid";
import { newPiece } from "@sequoia-leaf/raid/run.ts";
import { advance } from "@sequoia-leaf/raid/sitting/clock.ts";
import { type Call, command, openSitting } from "@sequoia-leaf/raid/sitting/commands.ts";
import { CLOCK, type Sitting } from "@sequoia-leaf/raid/sitting/sitting.ts";
import { sittingView } from "@sequoia-leaf/raid/sitting/view.ts";
import { EVERY_COMMAND, EVERY_PLANNING } from "@sequoia-leaf/raid/testkit.ts";

import { ask, doNow, go, onNotes, onRefused, openTable, S, tableNow } from "../state.ts";
import { openLine } from "./line.ts";
import { CLOSED_UNSTARTED, NOT_SEATED } from "./reads.ts";
import {
  BACK_FIRST,
  doneWithTable,
  liveLine,
  liveView,
  onDone,
  onSeatView,
  paidFor,
  readyUp,
  scoutAt,
  scouting,
  shownRun,
  sitAt,
  stepBack,
  takeFromRing,
  takeUp,
  watchedFight,
} from "./seated.ts";

const ME = { id: "leaf-0", name: "Mossback" };
const call = (now: number, seed: number): Call => ({ now, seed, player: ME });
const wire = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
const answer = (id: string, rev: number, t: Sitting, now: number, results: unknown[] = []) => ({
  id,
  rev,
  now: new Date(now).toISOString(),
  state: wire(sittingView(t, ME.id)),
  results,
});

function planning(): { t: Sitting; now: number } {
  let t = openSitting(call(0, 3));
  const started = command(t, { do: "start" }, call(1000, 4));
  if (!started.ok) throw new Error(started.why);
  t = started.sitting;
  for (let guard = 0; guard < 10 && t.stage.at !== "plan"; guard++)
    t = advance(t, t.stage.at === "over" ? 0 : t.stage.until);
  if (t.stage.at !== "plan") throw new Error("not planning");
  return { t, now: t.stage.until - 25_000 };
}

function soloTable(): unknown {
  const table = newTable({ seed: 1, now: 0 });
  table.held.main = startRun(5, { era: LEGACY_ERA });
  return { state: wire(tableView(table, { awards: [], now: 0 })), rev: 0 };
}

const heard: RaidNote[] = [];
const refused: string[] = [];
onNotes((notes) => heard.push(...notes));
onRefused((why) => refused.push(why));

let world: Standin | null = null;
beforeEach(() => doneWithTable());
afterEach(() => {
  stepBack();
  doneWithTable();
  world?.done();
  heard.length = 0;
  refused.length = 0;
});

function sittingLeaf(t: Sitting, now: number) {
  const posted: { sent: Sent; reply: (r: Reply) => void }[] = [];
  const rustled = command(t, { do: "rustle" }, call(now, 9));
  if (!rustled.ok) throw new Error(rustled.why);
  const answerRustle = (): void => {
    const p = posted[0];
    const commands = p && isRecord(p.sent.body) && Array.isArray(p.sent.body.commands) ? p.sent.body.commands : [];
    const id = isRecord(commands[0]) ? commands[0].id : "";
    p?.reply({ status: 200, body: answer("s1", 2, rustled.sitting, now, [{ id, notes: wire(rustled.notes) }]) });
  };
  const routes: Record<string, Route | Reply> = {
    "GET /v1/game/play/raid": { status: 200, body: soloTable() },
    "GET /v1/game/sittings/s1": {
      status: 200,
      body: { id: "s1", rev: 1, now: new Date(now).toISOString(), unchanged: true },
    },
    "POST /v1/game/sittings/s1": (sent: Sent) => new Promise<Reply>((reply) => posted.push({ sent, reply })),
  };
  return { routes, posted, answerRustle, after: sittingView(rustled.sitting, ME.id) };
}

async function seated(t: Sitting, now: number, routes: Record<string, Route | Reply>) {
  world = standin(routes);
  expect(await openTable("solo-player", () => undefined)).toBeNull();
  const line = openLine(scope(), "s1", ME.id, answer("s1", 1, t, now));
  if (!line) throw new Error("no line");
  takeUp(line);
  expect(sitAt()).toBe(true);
  go({ e: "sit", ...tableNow() });
  expect(S.run).toEqual(shownRun(line.view));
  return line;
}

describe("an answer for the live seat", () => {
  test("arrives after the member went to the front page: the solo run and its strip are as they were", async () => {
    const { t, now } = planning();
    const leaf = sittingLeaf(t, now);
    await seated(t, now, leaf.routes);
    const pending = ask({ do: "rustle" });
    await until(() => leaf.posted.length > 0, "the command to reach Leaf");
    stepBack();
    const solo = S.run;
    expect(solo?.stall).toEqual(startRun(5, { era: LEGACY_ERA }).stall);
    leaf.answerRustle();
    expect(await pending).toBeNull();
    expect(liveView()).toEqual(leaf.after);
    expect(S.run).toBe(solo);
    expect(tableNow().run).toEqual(solo);
    expect(heard).toEqual([]);
    expect(refused).toEqual([]);
  });

  test("arrives while the member is at the table: it is shown, and its notes heard", async () => {
    const { t, now } = planning();
    const leaf = sittingLeaf(t, now);
    await seated(t, now, leaf.routes);
    const pending = ask({ do: "rustle" });
    await until(() => leaf.posted.length > 0, "the command to reach Leaf");
    leaf.answerRustle();
    expect((await pending)?.ok).toBe(true);
    expect(S.run).toEqual(shownRun(leaf.after));
    expect(heard.some((n) => n.t === "rustled")).toBe(true);
  });
});

function answeringLeaf(now: number, then: { sitting: Sitting; notes: RaidNote[] }) {
  const posted: unknown[] = [];
  const routes: Record<string, Route | Reply> = {
    "GET /v1/game/play/raid": { status: 200, body: soloTable() },
    "GET /v1/game/sittings/s1": {
      status: 200,
      body: { id: "s1", rev: 1, now: new Date(now).toISOString(), unchanged: true },
    },
    "POST /v1/game/sittings/s1": (sent: Sent) => {
      const commands = isRecord(sent.body) && Array.isArray(sent.body.commands) ? sent.body.commands : [];
      posted.push(...commands);
      const results = commands.map((c) => ({ id: isRecord(c) ? c.id : "", notes: wire(then.notes) }));
      return { status: 200, body: answer("s1", 2, then.sitting, now, results) };
    },
  };
  return { routes, posted };
}

describe("the run's commands at the live seat", () => {
  for (const { c, ready } of EVERY_PLANNING.filter((each) => !each.endless)) {
    test(`${c.do}: done at once or asked by its spec, and sent to the sitting with no slot`, async () => {
      const { t: room, now } = planning();
      const t = structuredClone(room);
      const mine = t.seats[0];
      if (!mine) throw new Error("no seat");
      ready(mine.run);
      const done = command(t, c, call(now, 9));
      if (!done.ok) throw new Error(done.why);
      const leaf = answeringLeaf(now, done);
      await seated(t, now, leaf.routes);
      const did = COMMANDS[c.do].draws ? await ask(c) : doNow(c);
      expect(did).toEqual({ ok: true, notes: done.notes });
      await until(() => leaf.posted.length > 0 && liveLine()?.waiting() === false, "Leaf to answer it");
      const sent = leaf.posted.map((v) =>
        isRecord(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "id")) : v,
      );
      expect(sent).toEqual([c]);
      expect(refused).toEqual([]);
    });
  }

  test("forging on the rack is shown at once, as Leaf will do it, and sent to the sitting", async () => {
    const { t: room, now } = planning();
    const t = structuredClone(room);
    const mine = t.seats[0];
    if (!mine) throw new Error("no seat");
    mine.run.rack = { thorn: 1, bark: 1 };
    const forging = { do: "forge", item: "bark", with: "thorn" } as const;
    const done = command(t, forging, call(now, 9));
    if (!done.ok) throw new Error(done.why);
    const leaf = answeringLeaf(now, done);
    await seated(t, now, leaf.routes);
    expect(doNow(forging)).toEqual({ ok: true, notes: done.notes });
    expect(S.run?.rack).toEqual({ hedgehog: 1 });
    await until(() => leaf.posted.length > 0 && liveLine()?.waiting() === false, "Leaf to answer it");
    expect(leaf.posted).toMatchObject([forging]);
    expect(liveView()).toEqual(sittingView(done.sitting, ME.id));
    expect(refused).toEqual([]);
  });

  test("the clock's are neither done nor sent: setting out, the fight, the takings and walking home", async () => {
    const { t, now } = planning();
    const leaf = answeringLeaf(now, { sitting: t, notes: [] });
    await seated(t, now, leaf.routes);
    const clocks: RaidCommand[] = Object.values(EVERY_COMMAND).flatMap(({ c }) => (isPlanning(c) ? [] : [c]));
    expect(clocks.map((c) => c.do)).toEqual(["fight", "take", "abandon"]);
    const setOut: RaidCommand[] = [
      { do: "start", trail: 0 },
      { do: "start", trail: 0, own: true },
      { do: "start", course: "wilds" },
    ];
    const all = [...setOut, ...clocks];
    expect(all.map((c) => [c, doNow(c)])).toEqual(all.map((c) => [c, null]));
    const asked = await Promise.all(all.map(async (c) => [c, await ask(c)]));
    expect(asked).toEqual(all.map((c) => [c, { ok: false, why: "At a live table the clock sets out." }]));
    await Bun.sleep(5);
    expect(leaf.posted).toEqual([]);
    expect(S.run).toEqual(shownRun(sittingView(t, ME.id)));
  });
});

test("a table that closed before it started lets the member go, and says so", async () => {
  const open = openSitting(call(0, 5));
  const closed = advance(open, CLOCK.open + 1);
  expect(closed.stage.at).toBe("over");
  world = standin({ "GET /v1/game/sittings/s2": { status: 200, body: answer("s2", 2, closed, CLOCK.open + 1) } });
  const line = openLine(scope(), "s2", ME.id, answer("s2", 1, open, 1000));
  if (!line) throw new Error("no line");
  takeUp(line);
  const told: (string | null)[] = [];
  onDone((why) => told.push(why));
  line.read();
  await until(() => liveLine() === null, "the table to be let go");
  expect(liveLine()).toBeNull();
  expect(told).toEqual([CLOSED_UNSTARTED]);
});

test("opened during a fight, the room's takings are told when the table goes on", async () => {
  const { t } = planning();
  const fight = advance(t, t.stage.at === "plan" ? t.stage.until : 0);
  if (fight.stage.at !== "fight") throw new Error("not fighting");
  const after = advance(fight, fight.stage.until);
  world = standin({
    "GET /v1/game/sittings/s3": { status: 200, body: answer("s3", 3, after, fight.stage.until + 10) },
  });
  const line = openLine(scope(), "s3", ME.id, answer("s3", 2, fight, fight.stage.until - 5000));
  if (!line) throw new Error("no line");
  takeUp(line);
  expect(sitAt()).toBe(true);
  line.read();
  await until(() => liveView()?.stage.at !== "fight", "the table to go on from the fight");
  const view = liveView();
  if (!view) throw new Error("no sitting");
  const paid = paidFor(view);
  const setOut = sittingView(fight, ME.id).run;
  const fought = setOut ? foughtOf(setOut) : null;
  if (!fought) throw new Error("the seat is not fighting");
  expect(paid?.result).toBe(fought.outcome.result);
  expect(paid?.lines[0]).toMatch(/^(Room won|Room lost|A draw)$/);
  expect(paidFor(view)).toBeNull();
});

test("left in another tab: the next read shows the member without a seat, and the page lets the table go", async () => {
  const opened = openSitting({ now: 0, seed: 11, player: { id: "leaf-9", name: "Sootpaw" } });
  const sat = command(opened, { do: "sit" }, call(10, 12));
  if (!sat.ok) throw new Error(sat.why);
  const left = command(sat.sitting, { do: "leave" }, call(20, 13));
  if (!left.ok) throw new Error(left.why);
  expect(left.sitting.stage.at).toBe("open");
  world = standin({ "GET /v1/game/sittings/s4": { status: 200, body: answer("s4", 3, left.sitting, 30) } });
  const line = openLine(scope(), "s4", ME.id, answer("s4", 2, sat.sitting, 15));
  if (!line) throw new Error("no line");
  takeUp(line);
  const told: (string | null)[] = [];
  onDone((why) => told.push(why));
  line.read();
  await until(() => liveLine() === null, "the table to be let go");
  expect(liveLine()).toBeNull();
  expect(told).toEqual([NOT_SEATED]);
});

test("Ready is a state the page wants: turned down (an older Leaf's `invalid_command`, mid-deploy), it is sent again with the next read until Leaf shows it", async () => {
  const { t, now } = planning();
  const posted: { body: unknown; reply: (r: Reply) => void }[] = [];
  const ready = command(t, { do: "ready", on: true, room: t.room }, call(now + 2, 21));
  if (!ready.ok) throw new Error(ready.why);
  await seated(t, now, {
    "GET /v1/game/play/raid": { status: 200, body: soloTable() },
    "GET /v1/game/sittings/s1": {
      status: 200,
      body: { id: "s1", rev: 1, now: new Date(now).toISOString(), unchanged: true },
    },
    "POST /v1/game/sittings/s1": (sent: Sent) => new Promise<Reply>((reply) => posted.push({ body: sent.body, reply })),
  });
  const readies = () =>
    posted.filter(
      (p) => isRecord(p.body) && Array.isArray(p.body.commands) && JSON.stringify(p.body.commands).includes('"ready"'),
    );
  expect(readyUp(true)?.ok).toBe(true);
  await until(() => readies().length === 1, "Ready to be sent");
  readies()[0]?.reply({
    status: 400,
    body: { code: "invalid_command", message: "Command x is not one of the table's" },
  });
  await until(() => !liveLine()?.waiting(), "Leaf to answer it");
  const drawn: boolean[] = [];
  onSeatView((view) => drawn.push(view.stage.at === "plan" && view.stage.ready.includes(view.you ?? -1)));
  liveLine()?.read();
  await until(() => readies().length === 2, "Ready to be sent again");
  expect(readies().length).toBe(2);
  expect(JSON.stringify(readies()[1]?.body)).toContain(`"room":${t.room}`);
  expect(drawn.at(-1)).toBe(true);
  const id = (() => {
    const body = readies()[1]?.body;
    const c = isRecord(body) && Array.isArray(body.commands) ? body.commands[0] : null;
    return isRecord(c) ? c.id : "";
  })();
  readies()[1]?.reply({ status: 200, body: answer("s1", 2, ready.sitting, now + 2, [{ id, notes: [] }]) });
  await until(() => !liveLine()?.waiting(), "Leaf to answer it");
  liveLine()?.read();
  await until(() => liveLine()?.owed() === false, "the read to land");
  expect(readies().length).toBe(2);
});

function scouted(): { t: Sitting; now: number } {
  const { t: room, now } = planning();
  const t = structuredClone(room);
  const them = t.seats[3]?.run;
  if (!them) throw new Error("no fourth seat");
  const moth = newPiece(them, "moth");
  moth.items = ["bark"];
  them.board[9] = moth;
  them.rack = { thorn: 2, plume: 1 };
  them.acorns = 17;
  them.level = 4;
  them.boons = ["formation"];
  return { t, now };
}

describe("scouting at the live seat", () => {
  test("shows a seat's table as Leaf has it now, in place of the member's own; their own row brings theirs back", async () => {
    const { t, now } = scouted();
    const line = await seated(t, now, answeringLeaf(now, { sitting: t, notes: [] }).routes);
    expect(scoutAt(3)).toBe(true);
    const them = line.view.seats[3];
    const shown = shownRun(line.view);
    if (!them || !shown) throw new Error("nothing shown");
    expect(them.table.board[9]).toMatchObject({ kind: "moth", items: ["bark"] });
    expect(them.table.rack).toEqual({ thorn: 2, plume: 1 });
    const { board, bench, rack, acorns, level, xp, boons } = shown;
    expect({ board, bench, rack, acorns, level, xp, boons }).toEqual(them.table);
    expect(boons).toEqual(["formation"]);
    expect(shown.stall).toEqual(line.view.run?.stall ?? []);
    expect([shown.resolve, shown.foe.figures.length]).toEqual([them.resolve, 0]);
    expect(scoutAt(line.view.you)).toBe(true);
    expect([scouting(), shownRun(line.view)]).toEqual([null, line.view.run]);
  });

  test("turns the run's own commands down until they are back, and sends nothing", async () => {
    const { t, now } = scouted();
    const leaf = answeringLeaf(now, { sitting: t, notes: [] });
    await seated(t, now, leaf.routes);
    scoutAt(3);
    expect(doNow({ do: "hold", on: true })).toEqual({ ok: false, why: BACK_FIRST });
    expect(await ask({ do: "rustle" })).toEqual({ ok: false, why: BACK_FIRST });
    expect(refused).toEqual([BACK_FIRST, BACK_FIRST]);
    expect(leaf.posted).toEqual([]);
  });

  test("Ready is taken all the same, and brings the member back to their own board", async () => {
    const { t, now } = scouted();
    const ready = command(t, { do: "ready", on: true, room: t.room }, call(now, 9));
    if (!ready.ok) throw new Error(ready.why);
    const leaf = answeringLeaf(now, { sitting: ready.sitting, notes: [] });
    const line = await seated(t, now, leaf.routes);
    scoutAt(3);
    expect(readyUp(true)?.ok).toBe(true);
    expect([scouting(), S.run?.board]).toEqual([null, line.view.run?.board]);
    await until(() => leaf.posted.length > 0, "Ready to be sent");
    expect(refused).toEqual([]);
  });

  test("a figure of the carousel is taken all the same, and brings the member back to their own board", async () => {
    const opened = command(openSitting(call(0, 3)), { do: "start" }, call(1000, 4));
    if (!opened.ok || opened.sitting.stage.at !== "carousel") throw new Error("no carousel");
    const t = opened.sitting;
    const picked = command(t, { do: "pick", offer: 0 }, call(1500, 9));
    if (!picked.ok) throw new Error(picked.why);
    const leaf = answeringLeaf(1500, { sitting: picked.sitting, notes: [] });
    await seated(t, 1500, leaf.routes);
    expect(scoutAt(3)).toBe(true);
    expect(takeFromRing(0)?.ok).toBe(true);
    expect(scouting()).toBeNull();
    await until(() => leaf.posted.length > 0, "the pick to be sent");
    expect(refused).toEqual([]);
  });

  test("their own fight played, others can be scouted, and back shows their own board without the fight again", async () => {
    const { t } = scouted();
    if (t.stage.at !== "plan") throw new Error("not planning");
    const at = t.stage.until;
    const fight = advance(t, at);
    const line = await seated(fight, at + 50, answeringLeaf(at + 50, { sitting: fight, notes: [] }).routes);
    expect(S.screen.at).toBe("fight");
    expect(scoutAt(3)).toBe(false);
    if (S.screen.at === "fight") go({ e: "played", key: S.screen.play.key });
    expect(watchedFight()?.ok).toBe(true);
    expect(scoutAt(3)).toBe(true);
    go({ e: "sit", ...tableNow() });
    expect([S.screen.at, S.run?.board]).toEqual(["plan", line.view.seats[3]?.table.board]);
    expect(scoutAt(null)).toBe(true);
    go({ e: "sit", ...tableNow() });
    expect([S.screen.at, S.run?.board]).toEqual(["plan", line.view.run?.board]);
  });

  test("a fight's start brings the member back to their own board", async () => {
    const { t, now } = scouted();
    if (t.stage.at !== "plan") throw new Error("not planning");
    const fight = advance(t, t.stage.until);
    expect(fight.stage.at).toBe("fight");
    const routes: Record<string, Route | Reply> = {
      "GET /v1/game/play/raid": { status: 200, body: soloTable() },
      "GET /v1/game/sittings/s1": { status: 200, body: answer("s1", 2, fight, t.stage.until + 50) },
    };
    await seated(t, now, routes);
    expect(scoutAt(3)).toBe(true);
    liveLine()?.read();
    await until(() => liveView()?.stage.at === "fight", "the fight to be read");
    const view = liveView();
    expect(scouting()).toBeNull();
    expect(view && shownRun(view)?.board).toEqual(view?.run?.board);
    expect(scoutAt(3)).toBe(false);
  });
});
