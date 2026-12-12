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

const pressed =
  (act: () => unknown): (() => void) =>
  () => {
    snd.tap();
    void act();
  };

function countdown(at: number, now: number): HTMLElement {
  const at0 = outside.now() + at - now;
  return el("span", "k-gold live-starts", {
    "data-starts": String(at0),
    text: `Starts in ${countdownText(at0, outside.now())}`,
  });
}
export function tickCountdowns(): void {
  const now = outside.now();
  for (const node of document.querySelectorAll<HTMLElement>("[data-starts]"))
    node.textContent = `Starts in ${countdownText(Number(node.dataset.starts), now)}`;
}

const mineOf = (view: SittingView) => (view.you === null ? null : (view.seats[view.you] ?? null));
const inCount = (view: SittingView): number => view.seats.filter((s) => s.place === null).length;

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

function openList(): HTMLElement[] {
  if (T.open === null) return [el("p", "k-d k-dim", { text: "Looking for tables." })];
  if (T.open.length === 0)
    return [
      el("p", "k-d", {
        text: "No tables are open.",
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

const callWaits = (): HTMLElement[] => [
  el("p", "k-d", { text: T.asking ? "Finding this call's table." : "No table yet." }),
];

/** Whether a table of yours is on, or you are out of one still on: its card shows the table's rows in place of its words. */
export function tableRows(): boolean {
  const view = liveView();
  return view !== null && view.stage.at !== "open" && view.stage.at !== "over";
}

export function tablesBody(redraw: () => void): HTMLElement[] {
  T.redraw = redraw;
  recordIfOld();
  const view = liveView();
  if (!view) return [el("div", "k-col", { id: "live-tables" }, ...(LAUNCH ? callWaits() : openList()))];
  const mine = mineOf(view);
  if (view.stage.at === "open")
    return [el("div", "k-label", { id: "live-tables", text: "Your table" }), seatsOf(view.stage, view.by)];
  if (view.stage.at === "over")
    return [
      el("p", "k-d", {
        id: "live-tables",
        text: `Your table is over${mine?.place ? `: ${placeText(mine.place)}` : ""}.`,
      }),
    ];
  const still: Fact = ["Still in", `${inCount(view)} of ${CHAIRS}`];
  return mine?.place
    ? [
        el("p", "k-d", { id: "live-tables", text: "You are out of your table" }),
        facts(["Your place", placeText(mine.place)], still),
      ]
    : [
        el("p", "k-d", { id: "live-tables", text: "Your table is on" }),
        facts(["Room", `${view.room + 1}`], ["Health", `${mine?.resolve ?? 0}`], still),
      ];
}

type Fact = readonly [label: string, value: string];
/** Facts side by side, in the kit's small label and value. */
const facts = (...rows: readonly Fact[]): HTMLElement =>
  el(
    "div",
    "k-info-stats",
    {},
    ...rows.map(([label, value]) =>
      el("span", "k-info-stat", {}, el("span", "k-label", { text: label }), el("b", "", { text: value })),
    ),
  );

const button = (id: string, words: string, act: () => unknown, look = "", sign: HTMLElement | null = null) =>
  el("button", `k-btn ${look}`.trim(), { type: "button", id, disabled: T.asking, onclick: pressed(act) }, sign, words);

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

function callButton(view: SittingView | null): HTMLElement | null {
  const call = LAUNCH;
  if (call === null || (view !== null && view.stage.at !== "over" && atCallTable())) return null;
  const words = view?.stage.at === "over" ? "Next table" : "Join the table";
  const id = view?.stage.at === "over" ? "live-next" : "live-join";
  return button(id, words, () => joinCall(call.instance), "", pic(glyph("swords")));
}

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
    ? `${handed ? "You start the table now. " : ""}${seats}`
    : `${handed ? `${who} starts the table now.` : `Waiting for ${who} to start.`} ${seats}`;
  const starts = startsAt(stage);
  const under =
    starts === null
      ? el("p", "k-d k-dim", { text: "With 2 or more, it starts by itself after 1 minute." })
      : el("p", "k-d", {}, countdown(starts, liveLine()?.now() ?? outside.now()));
  return { buttons, line, under };
}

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

export function liveStrip(): HTMLElement | null {
  const view = liveView();
  const mine = view ? mineOf(view) : null;
  if (!view || !mine || view.stage.at === "open" || view.stage.at === "over" || mine.place !== null) return null;
  return el(
    "div",
    "k-card lit run",
    {},
    el(
      "div",
      "what k-grow",
      {},
      el("b", "k-gold", { text: "Live table" }),
      // Room and health side by side, who is still in under them: no taller than the sentence it replaced.
      facts(["Room", `${view.room + 1}`], ["Health", `${mine.resolve}`]),
      facts(["Still in", `${inCount(view)} of ${CHAIRS}`]),
    ),
    el("div", "k-row acts", {}, button("live-strip-carry", "Carry on", enterTable, "sm", pic(glyph("play")))),
  );
}

export function openTables(scope: Scope, me: { id: string; name: string }, redraw: () => void): void {
  followTables(scope, me, redraw, () => document.getElementById("live-tables")?.isConnected === true);
  scope.every(1000, tickCountdowns);
}
