import { newTable, planCommands, type RunView, SENSIBLE, tableView } from "@sequoia-leaf/raid";
import { fields, Nonsense, readRunView } from "@sequoia-leaf/raid/save.ts";

export interface Reach {
  readonly get: (path: string, session: string) => Promise<unknown>;
  readonly post: (path: string, body: unknown, session: string) => Promise<unknown>;
  readonly to: (at: number, now: number) => Promise<void>;
}

export interface Seated {
  readonly player: string;
  readonly session: string;
}

export interface Seen {
  readonly rev: number;
  readonly now: number;
  readonly at: string;
  readonly room: number;
  readonly until: number;
  readonly turns: readonly number[];
  readonly left: readonly number[];
  readonly taken: readonly number[];
  readonly you: number | null;
  readonly run: RunView | null;
}

const { record, whole, list } = fields;
const MOMENT = Number.MAX_SAFE_INTEGER;

export function seen(answer: unknown): Seen {
  try {
    const a = record(answer, "the answer");
    const state = record(a["state"], "the sitting");
    const stage = record(state["stage"], "the stage");
    const at = typeof stage["at"] === "string" ? stage["at"] : "";
    const ring = at === "carousel" ? list(stage["ring"], 32, "the ring").map((o) => record(o, "the ring")["by"]) : [];
    const turns = at === "carousel" ? list(stage["turns"], 8, "the turns").map((s) => whole(s, 0, 7, "a turn")) : [];
    const open = at === "carousel" ? whole(stage["open"], 0, 8, "the turns open") : 0;
    const until = at === "over" ? stage["ended"] : stage["until"];
    return {
      rev: whole(a["rev"], 0, MOMENT, "the rev"),
      now: Date.parse(typeof a["now"] === "string" ? a["now"] : ""),
      at,
      room: whole(state["room"], 0, 999, "the room"),
      until: whole(until, 0, MOMENT, "the deadline"),
      turns: turns.slice(0, open),
      left: ring.flatMap((by, i) => (by === null ? [i] : [])),
      taken: ring.flatMap((by) => (typeof by === "number" ? [by] : [])),
      you: state["you"] === null ? null : whole(state["you"], 0, 7, "your seat"),
      run: state["run"] === null ? null : readRunView(state["run"]),
    };
  } catch (err) {
    if (err instanceof Nonsense)
      throw new Error(`Not a sitting's answer (${err.message}): ${JSON.stringify(answer)}`, { cause: err });
    throw err;
  }
}

const BLANK = tableView(newTable({ seed: 1, now: 0 }), { awards: [], now: 0 });

async function turn(reach: Reach, id: string, { player, session }: Seated, next: () => string): Promise<Seen> {
  const path = `/v1/game/sittings/${id}`;
  let now = seen(await reach.get(path, session));
  const send = async (commands: readonly object[]) =>
    seen(await reach.post(path, { player, commands: commands.map((c) => ({ id: next(), ...c })) }, session));
  const mine = now.you;
  if (now.at === "carousel" && mine !== null && now.turns.includes(mine) && !now.taken.includes(mine)) {
    const offer = now.left[0];
    if (offer !== undefined) now = await send([{ do: "pick", offer }]);
  }
  for (let ask = 0; ask < 16 && now.at === "plan" && now.run?.stage.phase === "plan"; ask++) {
    const commands = planCommands(
      { ...BLANK, held: { main: now.run, endless: null }, begun: { main: now.rev, endless: 0 } },
      SENSIBLE,
    );
    if (commands.length === 0) break;
    // oxlint-disable-next-line no-await-in-loop -- each batch waits on Leaf's answer to the last
    now = await send(commands);
  }
  return now;
}

export async function playThrough(
  reach: Reach,
  id: string,
  members: readonly Seated[],
  { most = 1000, stop = () => false }: { readonly most?: number; readonly stop?: (now: Seen) => boolean } = {},
): Promise<{ readonly deadlines: number; readonly end: Seen }> {
  let n = 0;
  const next = () => `d-${id}-${++n}`;
  for (let deadline = 0; deadline < most; deadline++) {
    let last: Seen | undefined;
    for (const member of members) {
      // oxlint-disable-next-line no-await-in-loop -- one page after another, as people take turns
      last = await turn(reach, id, member, next);
    }
    if (last === undefined) throw new Error("Nobody at the sitting");
    if (last.at === "over" || stop(last)) return { deadlines: deadline, end: last };
    // oxlint-disable-next-line no-await-in-loop -- the clock moves once everyone has had their turn
    await reach.to(last.until, last.now);
  }
  throw new Error(`The sitting did not end in ${most} deadlines`);
}
