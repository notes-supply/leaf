import { ask as askLeaf } from "@sequoia-leaf/kit/net.ts";
import { newTable, planCommands, type RaidCommand, SENSIBLE, tableView } from "@sequoia-leaf/raid";

import { clockText, turnOf } from "../src/screen/live/reads.ts";
import { enterTable } from "../src/screen/live/seat.ts";
import { liveLine, liveView, scouting, takeFromRing } from "../src/screen/live/seated.ts";
import { OWN } from "../src/screen/sides.ts";
import { ask, doNow, S } from "../src/screen/state.ts";

const BLANK = tableView(newTable({ seed: 1, now: 0 }), { awards: [], now: 0 });
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function settled(): Promise<string> {
  // oxlint-disable-next-line no-await-in-loop -- waiting on Leaf, a moment at a time
  for (let i = 0; i < 200 && liveLine()?.waiting(); i++) await wait(25);
  if (liveLine()?.waiting()) throw new Error("Leaf did not answer the table's commands within 5 seconds");
  return "settled";
}

async function later(ms: number): Promise<string> {
  const moved = await askLeaf("/test/play/sittings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stage: ms > 0 ? [{ later: ms }] : [] }),
  });
  if (moved.status !== 200) throw new Error(`Leaf's clock did not move (${moved.status}): is this the play server?`);
  liveLine()?.read();
  // oxlint-disable-next-line no-await-in-loop -- waiting on Leaf, a moment at a time
  for (let i = 0; i < 200 && liveLine()?.owed(); i++) await wait(25);
  await settled();
  return state();
}

async function next(): Promise<string> {
  const line = liveLine();
  const view = liveView();
  if (!line || !view || view.stage.at === "over" || view.stage.at === "open") return state();
  return later(Math.max(1, view.stage.until - line.now() + 20));
}

async function plan(rounds = 16): Promise<string> {
  const view = liveView();
  if (rounds === 0 || !view?.run || view.stage.at !== "plan" || view.run.stage.phase !== "plan") return state();
  const commands = planCommands({ ...BLANK, held: { main: view.run, endless: null } }, SENSIBLE);
  if (commands.length === 0) return state();
  for (const c of commands) {
    // oxlint-disable-next-line no-await-in-loop -- in order, each after the one before
    await send(c);
  }
  return plan(rounds - 1);
}
async function send(c: RaidCommand): Promise<void> {
  if (doNow(c)) await settled();
  else await ask(c);
}

async function pick(i?: number): Promise<string> {
  const view = liveView();
  if (!view || view.stage.at !== "carousel") return state();
  const at = i ?? view.stage.ring.findIndex((o) => o.by === null);
  takeFromRing(at);
  await settled();
  return state();
}

type Where = "carousel" | "plan" | "fight" | "spar" | "out" | "over";
function there(where: Where, room: number | undefined): boolean {
  const view = liveView();
  if (!view) return true;
  const mine = view.you === null ? null : view.seats[view.you];
  if (where === "over") return view.stage.at === "over";
  if (where === "out") return mine?.place != null;
  const roomOk = room === undefined || view.room === room;
  if (where === "spar") return view.stage.at === "plan" && view.kind === "spar" && roomOk;
  return view.stage.at === where && roomOk;
}

async function to(where: Where, room?: number, plans = true, guard = 300): Promise<string> {
  for (let i = 0; i < guard && !there(where, room); i++) {
    const view = liveView();
    if (!view || view.stage.at === "over") break;
    // oxlint-disable-next-line no-await-in-loop -- one deadline after another
    if (view.stage.at === "plan" && plans) await plan();
    // oxlint-disable-next-line no-await-in-loop -- the member's turn at the ring, then the clock
    if (view.stage.at === "carousel" && turnOf(view, liveLine()?.now() ?? 0).at === "choosing") await pick();
    // oxlint-disable-next-line no-await-in-loop -- the clock moves once the member has done what they do
    if (!there(where, room)) await next();
  }
  return state();
}

async function turn(): Promise<string> {
  for (let i = 0; i < 24; i++) {
    const view = liveView();
    if (!view || view.stage.at !== "carousel" || turnOf(view, liveLine()?.now() ?? 0).at !== "waiting") break;
    // oxlint-disable-next-line no-await-in-loop -- a pair after another
    await next();
  }
  return state();
}

function flip(on: boolean): string {
  OWN.side = on ? () => 1 : () => 0;
  return on ? "the second side is yours" : "the first side is yours";
}

function state(): string {
  const view = liveView();
  if (!view) return "no table";
  const mine = view.you === null ? null : view.seats[view.you];
  return JSON.stringify({
    stage: view.stage.at,
    room: view.room,
    kind: view.kind,
    clock: clockText(view, liveLine()?.now() ?? 0),
    you: view.you,
    health: mine?.resolve,
    place: mine?.place,
    faces: mine?.faces,
    screen: S.screen.at,
    live: document.body.dataset.live ?? null,
    scouting: scouting(),
  });
}

export function openTablesHandle(): void {
  Object.assign(window, {
    tables: {
      next,
      later,
      turn,
      flip,
      to,
      plan,
      pick,
      settled,
      state,
      enter: () => {
        enterTable();
        return state();
      },
      scout: (seat?: number) => {
        const view = liveView();
        const mine = view?.you === null || !view ? null : view.seats[view.you];
        const at = seat ?? mine?.faces ?? ((view?.you ?? 0) + 1) % 8;
        document.querySelector<HTMLElement>(`#live-players [data-seat="${at}"]`)?.click();
        return state();
      },
    },
  });
}
