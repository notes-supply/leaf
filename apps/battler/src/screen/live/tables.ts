/**
 * The live tables on the raid's front page, in its Versus category, as the page draws them (what
 * the card knows and asks of Leaf is `listing.ts`): the tables open to sit at (who opened each, how
 * many sat), Open a table and Sit down; once sat, the table's eight seats until it starts, with
 * Start for whoever opened it and Leave for anyone; once started, Carry on (and the strip along the
 * top, as a run in hand has); once over, how it ended. The member's record at the tables is the
 * card's board (`tablesBoard` in `modes.ts`). In a Discord call the card is the call's table alone
 * (`call/`): no list of tables, Join the table in place of Open a table, and Next table once it is over.
 */
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { LAUNCH } from "@sequoia-leaf/kit/launch.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { handedOn, startsAt } from "@sequoia-leaf/raid/sitting/lobby.ts";
import { CHAIRS } from "@sequoia-leaf/raid/sitting/sitting.ts";
import type { SittingView } from "@sequoia-leaf/raid/sitting/view.ts";

import { glyph } from "../art/icons.ts";
import { snd } from "../sounds.ts";
import { pic } from "../ui/cards.ts";
import { atCallTable, command, followTables, joinCall, leave, openTable, recordIfOld, sitAt, T } from "./listing.ts";
import { countdownText, placeText } from "./reads.ts";
import { enterTable } from "./seat.ts";
import { liveLine, liveView } from "./seated.ts";

export { tablesRecord } from "./listing.ts";

/** A press on the card: a tap, and the thing done (what asks Leaf goes one at a time). */
const pressed =
  (act: () => unknown): (() => void) =>
  () => {
    snd.tap();
    void act();
  };

/**
 * When a table starts by itself, as a countdown ("Starts in 0:42") kept up by the card's tick
 * (`tickCountdowns`), not drawn again: `at` on Leaf's clock as `now` is.
 */
function countdown(at: number, now: number): HTMLElement {
  const at0 = outside.now() + at - now;
  return el("span", "k-gold live-starts", {
    "data-starts": String(at0),
    text: `Starts in ${countdownText(at0, outside.now())}`,
  });
}
/** Keeps every countdown on the page up to the second. */
export function tickCountdowns(): void {
  const now = outside.now();
  for (const node of document.querySelectorAll<HTMLElement>("[data-starts]"))
    node.textContent = `Starts in ${countdownText(Number(node.dataset.starts), now)}`;
}

const mineOf = (view: SittingView) => (view.you === null ? null : (view.seats[view.you] ?? null));
const inCount = (view: SittingView): number => view.seats.filter((s) => s.place === null).length;

// ---------- the card ----------

/** The eight seats of a table not started: who sat, in order, and the rest for regulars. */
function seatsOf(view: Extract<SittingView["stage"], { at: "open" }>, by: string): HTMLElement {
  const rows = Array.from({ length: CHAIRS }, (_, i) => {
    const m = view.sat[i];
    return el(
      "div",
      m?.id === T.me?.id ? "k-card lit board-row" : "board-row",
      {},
      el("span", "place", { text: String(i + 1) }),
      m ? el("span", "k-grow", { text: m.name }) : el("span", "k-grow k-dim", { text: "A regular will sit here" }),
      m?.id === by ? el("span", "k-dim", { text: i === 0 ? "Opened it" : "Starts it" }) : null,
    );
  });
  return el("div", "k-col tight live-seats", { id: "live-seats" }, ...rows);
}

/** The tables open to sit at, each with Sit down. */
function openList(): HTMLElement[] {
  if (T.open === null) return [el("p", "k-d k-dim", { text: "Looking for tables." })];
  if (T.open.length === 0)
    return [
      el("p", "k-d", {
        text: "No tables are open. Open one: others can sit down, and you start it when you like. With 2 or more, it starts by itself after 1 minute.",
      }),
    ];
  return [
    el("div", "k-label", { text: "Open tables" }),
    el(
      "div",
      "k-col tight live-list",
      {},
      ...T.open.map((t) =>
        el(
          "div",
          "board-row",
          {},
          el("span", "k-grow", { text: `${t.by}'s table` }),
          el(
            "span",
            "live-meta",
            {},
            el("span", "k-dim", { text: `${t.sat} of ${CHAIRS} seated` }),
            t.starts === null ? null : countdown(t.starts, outside.now()),
          ),
          el(
            "button",
            "k-btn sm",
            { type: "button", "data-table": t.id, disabled: T.asking, onclick: pressed(() => sitAt(t.id)) },
            "Sit down",
          ),
        ),
      ),
    ),
  ];
}

/** In a call with no table: Leaf being asked for it, or no table yet (why is said under the button). */
const callWaits = (): HTMLElement[] => [
  el("p", "k-d", { text: T.asking ? "Finding this call's table." : "No table yet." }),
];

/** What the card holds: the open tables (or in a call, its table), the member's table before it starts, or how it stands. */
export function tablesBody(redraw: () => void): HTMLElement[] {
  T.redraw = redraw;
  recordIfOld();
  const view = liveView();
  if (!view) return [el("div", "k-col", { id: "live-tables" }, ...(LAUNCH ? callWaits() : openList()))];
  const mine = mineOf(view);
  if (view.stage.at === "open")
    return [el("div", "k-label", { id: "live-tables", text: "Your table" }), seatsOf(view.stage, view.by)];
  const where =
    view.stage.at === "over"
      ? `Your table is over${mine?.place ? `: ${placeText(mine.place)}` : ""}.`
      : mine?.place
        ? `You are out of your table: ${placeText(mine.place)}. ${inCount(view)} of ${CHAIRS} still in.`
        : `Your table is on: room ${view.room + 1}, health ${mine?.resolve ?? 0}. ${inCount(view)} of ${CHAIRS} still in.`;
  return [el("p", "k-d", { id: "live-tables", text: where })];
}

const button = (id: string, words: string, act: () => unknown, look = "", sign: HTMLElement | null = null) =>
  el("button", `k-btn ${look}`.trim(), { type: "button", id, disabled: T.asking, onclick: pressed(act) }, sign, words);

/** The buttons of a table started: Carry on, and leaving it (asked first: it is going out). */
function startedFoot(view: SittingView): HTMLElement[] {
  if (T.leaving)
    return [
      button("live-leave-yes", "Leave", leave, "coral"),
      button(
        "live-leave-no",
        "Stay",
        () => {
          T.leaving = false;
          T.redraw();
        },
        "wood",
      ),
    ];
  const out = mineOf(view)?.place != null;
  return [
    out
      ? null
      : button(
          "live-quit",
          "Leave",
          () => {
            T.leaving = true;
            T.redraw();
          },
          "wood",
        ),
    button("live-carry", "Carry on", enterTable, "", pic(glyph("play"))),
  ].filter((b) => b !== null);
}

/**
 * In a call: Join the table (or Next table, once one is over), when the page follows no table, or one
 * that is not the call's (the call's would not have them); none at the call's own, or out of a call.
 */
function callButton(view: SittingView | null): HTMLElement | null {
  const call = LAUNCH;
  if (call === null || (view !== null && view.stage.at !== "over" && atCallTable())) return null;
  const words = view?.stage.at === "over" ? "Next table" : "Join the table";
  const id = view?.stage.at === "over" ? "live-next" : "live-join";
  return button(id, words, () => joinCall(call.instance), "", pic(glyph("swords")));
}

/**
 * The foot of a table not started: Leave, and Start for its starter; who starts it (said when it was
 * handed on), and under that when it starts by itself, or that it waits for a second member.
 */
function openFoot(view: SittingView, stage: Extract<SittingView["stage"], { at: "open" }>) {
  const opener = view.by === T.me?.id;
  const empty = CHAIRS - stage.sat.length;
  const buttons = [
    button("live-leave", "Leave", leave, "wood", icon("back")),
    opener ? button("live-start", "Start", () => command({ do: "start" }), "", pic(glyph("swords"))) : null,
  ];
  const who = stage.sat.find((m) => m.id === view.by)?.name ?? "whoever opened it";
  const handed = handedOn(stage, view.by);
  const seats = `Regulars take the ${empty} empty seat${empty === 1 ? "" : "s"}.`;
  const line = opener
    ? `${handed ? "You start the table now." : "Start when you like."} ${seats}`
    : `${handed ? `${who} starts the table now.` : `Waiting for ${who} to start.`} ${seats}`;
  const starts = startsAt(stage);
  const under =
    starts === null
      ? el("p", "k-d k-dim", { text: "With 2 or more, it starts by itself after 1 minute." })
      : el("p", "k-d", {}, countdown(starts, liveLine()?.now() ?? outside.now()));
  return { buttons, line, under };
}

/** The card's foot: its buttons, and the line under them. */
export function tablesFoot(): HTMLElement {
  const view = liveView();
  let buttons: (HTMLElement | null)[];
  let line = "";
  let under: HTMLElement | null = null;
  if (!view) {
    buttons = [LAUNCH ? null : button("live-open", "Open a table", openTable, "", pic(glyph("swords")))];
  } else if (view.stage.at === "open") {
    ({ buttons, line, under } = openFoot(view, view.stage));
  } else if (view.stage.at === "over") {
    buttons = [button("live-end", "See how it ended", enterTable, LAUNCH ? "wood" : "", pic(glyph("play")))];
  } else {
    buttons = startedFoot(view);
    line = T.leaving ? "Leave? You go out, in the last place of those still in." : "";
  }
  const shown = [...buttons, callButton(view)].filter((b) => b !== null);
  return el("div", "mode-foot", {}, el("div", "k-row", {}, ...shown), el("p", "k-d", { text: T.why ?? line }), under);
}

/** The strip along the top for the member's live table, started and not over, as a run in hand has one. */
export function liveStrip(): HTMLElement | null {
  const view = liveView();
  const mine = view ? mineOf(view) : null;
  if (!view || !mine || view.stage.at === "open" || view.stage.at === "over" || mine.place !== null) return null;
  return el(
    "div",
    "k-card lit run",
    {},
    // One line, as the runs' strips above it are: its name and where it stands, beside Carry on.
    el(
      "div",
      "what k-grow",
      {},
      el("b", "k-gold", { text: "Live table" }),
      el("span", "k-dim", {
        text: `Room ${view.room + 1}. Health ${mine.resolve}. ${inCount(view)} of ${CHAIRS} still in.`,
      }),
    ),
    el("div", "k-row acts", {}, button("live-strip-carry", "Carry on", enterTable, "sm", pic(glyph("play")))),
  );
}

/** Starts following the live tables: the member's own sitting, if they are at one, and the list while the card is up. */
export function openTables(scope: Scope, me: { id: string; name: string }, redraw: () => void): void {
  followTables(scope, me, redraw, () => document.getElementById("live-tables")?.isConnected === true);
  scope.every(1000, tickCountdowns);
}
