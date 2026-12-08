import {
  GROUP_NAMES,
  type Period,
  TALLY_BOARDS,
  TALLY_GROUPS,
  type TallyBoard,
  type TallyUnit,
} from "@sequoia-leaf/core";
import { link } from "@sequoia-leaf/kit/card.ts";
import { amount, el, shown } from "@sequoia-leaf/kit/dom.ts";
import { member, where } from "@sequoia-leaf/kit/live.ts";
import { ask } from "@sequoia-leaf/kit/net.ts";
import { known } from "@sequoia-leaf/kit/person.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { faceFor, facesCame } from "./faces.ts";
import { G } from "./game.ts";
import { button, pic, slot } from "./hud.ts";
import { knownRanks } from "./players.ts";
import {
  type Answer,
  type Board,
  laidOut,
  type Note,
  readBoard,
  type Row,
  sawTally,
  scoreText,
  type Shown,
  tallyBoards,
  weeklyReset,
} from "./tally.ts";
import { plinth } from "./tallyart.ts";

let firstTime = false;
let chosen: TallyBoard = TALLY_BOARDS[0];
let period: Period = "week";
const answers = new Map<string, Answer>();

const spanOf = (b: TallyBoard): Period => (b.week ? period : "all");

function faceOf(r: { readonly id: string; readonly name: string; readonly you: boolean }): HTMLCanvasElement {
  const own = r.you ? G.player?.body?.face : undefined;
  return own ?? faceFor(r.id, r.name, where().mode === "live");
}

function personLink(target: HTMLElement, r: Row, face: HTMLCanvasElement): void {
  known({ id: r.id, name: r.name, line: r.guest ? "Guest" : (knownRanks.get(r.id) ?? ""), face });
  link(target, `person:${r.id}`, { side: true });
}

function scoreOf(unit: TallyUnit, score: number): HTMLElement {
  const text = scoreText(unit, score);
  if (unit === "leaf") return amount("leaf", text);
  if (unit === "coins") return amount("coin", text);
  return el("b", "k-name k-gold", { text });
}

function who(r: Row): HTMLElement {
  const parts = r.name.split(/(?<=_)/);
  const name = el("b", "k-name", {}, ...parts.flatMap((part, i) => (i === 0 ? [part] : [el("wbr"), part])));
  return el("span", "tally-who", {}, name, r.guest ? el("span", "k-s k-dim", { text: "Guest" }) : null);
}

function spot(r: Row | undefined, at: 1 | 2 | 3, unit: TallyUnit): HTMLElement {
  const place = r === undefined ? at : r.place === 1 || r.place === 2 ? r.place : 3;
  const stand = el("div", `tally-spot p${at}`);
  if (r !== undefined) {
    const face = faceOf(r);
    const frame =
      place === 1
        ? el("div", "k-tier-5 tally-face", {}, pic(face, 3), el("i", "k-crest"))
        : place === 2
          ? el("div", "k-tier-1 tally-face", {}, pic(face, 3))
          : slot(pic(face, 3), 34);
    const figure = el(
      "button",
      "tally-figure",
      { type: "button" },
      el("b", "k-title big tally-medal", { text: String(r.place) }),
      frame,
      el("span", "tally-said", {}, who(r), scoreOf(unit, r.score)),
    );
    personLink(figure, r, face);
    stand.append(figure);
  }
  const block = shown(plinth(place), 1);
  block.classList.add("tally-plinth");
  stand.append(block);
  return stand;
}

function line(r: Row, unit: TallyUnit, i: number): HTMLElement {
  const face = faceOf(r);
  const row = el(
    "button",
    r.you ? "k-card lit tally-row" : "k-card tally-row",
    { type: "button", style: `--i: ${i}` },
    el("b", "k-name tally-place", { text: String(r.place) }),
    el("span", "k-thing-pic", {}, pic(face, 2)),
    who(r),
    r.you ? el("span", "k-info-tagged", { text: "You" }) : null,
    scoreOf(unit, r.score),
  );
  personLink(row, r, face);
  return row;
}

function ownPlace(board: Board, unit: TallyUnit): HTMLElement | null {
  const me = member();
  const { own: place } = laidOut(board);
  if (!me || place === null) return null;
  return el("div", "tally-own", {}, line({ ...place, id: me.id, name: me.name, guest: me.guest, you: true }, unit, 0));
}

function drawBoard(at: HTMLElement, board: Board, b: TallyBoard, rise: boolean): readonly Note[] {
  const { podium, rest } = laidOut(board);
  const stage = el(
    "div",
    rise ? "tally-podium rise" : "tally-podium",
    {},
    spot(podium[1], 2, b.unit),
    spot(podium[0], 1, b.unit),
    spot(podium[2], 3, b.unit),
  );
  const empty = podium.length === 0 ? el("div", "k-dim tally-empty", { text: "Nobody yet." }) : null;
  const rows = el("div", rise ? "tally-rows rise" : "tally-rows", {}, ...rest.map((r, i) => line(r, b.unit, i)));
  const canJoin = member()?.guest !== true || b.group !== "guild";
  const foot =
    board.you === null && podium.length > 0
      ? canJoin
        ? el("div", "k-dim tally-off", { text: "You are not on this board yet." })
        : null
      : ownPlace(board, b.unit);
  at.replaceChildren(stage, ...(empty ? [empty] : []), rows, ...(foot ? [foot] : []));
  if (!rise) return [];
  const fanfare = firstTime;
  firstTime = false;
  const notes: readonly Note[] = [
    [140, () => sfx.pluck(3)],
    [300, () => sfx.pluck(5)],
    [480, () => (fanfare ? sfx.fanfare() : sfx.twinkle())],
  ];
  return notes.slice(3 - Math.min(3, podium.length));
}

function drawShown(at: HTMLElement, s: Shown): readonly Note[] {
  at.classList.toggle("k-wait", s.at === "asking");
  if (s.at === "board") return drawBoard(at, s.board, s.of, s.rise);
  at.replaceChildren(
    ...(s.at === "asking"
      ? [
          el(
            "div",
            "tally-podium",
            {},
            spot(undefined, 2, s.of.unit),
            spot(undefined, 1, s.of.unit),
            spot(undefined, 3, s.of.unit),
          ),
        ]
      : [el("div", "k-dim", { text: "The Tally could not be read." }), button("wood sm", ["Try again"], s.again)]),
  );
  return [];
}

export function tallyPanel(body: HTMLElement, life: Scope): () => void {
  firstTime = sawTally();
  const root = el("div", "tally");
  const list = el("nav", "tally-list", { "aria-label": "Boards" });
  const view = el("div", "tally-view");
  const tabs = el("div", "k-tabs tally-tabs", { role: "tablist" });
  const heading = el("div", "tally-name");
  const board = el("div", "tally-board");
  const picker = button("wood sm tally-pick", ["Boards"], () => {
    sfx.tap();
    root.classList.add("picking");
    list.querySelector<HTMLElement>("[aria-pressed='true']")?.scrollIntoView({ block: "center" });
  });
  view.append(el("div", "tally-bar", {}, picker, tabs), heading, board);
  root.append(list, view);
  body.append(root);

  const boards = tallyBoards(life, answers, {
    async ask(path) {
      const a = await ask(path);
      return a.status === 200 ? readBoard(a.body) : null;
    },
    draw: (s) => drawShown(board, s),
  });
  const show = (): void => {
    const b = chosen;
    const p = spanOf(b);
    for (const pick of list.querySelectorAll<HTMLElement>(".tally-choice"))
      pick.setAttribute("aria-pressed", String(pick.dataset.board === b.id));
    for (const tab of tabs.querySelectorAll<HTMLElement>("[data-period]")) {
      tab.setAttribute("aria-selected", String(tab.dataset.period === p));
      tab.hidden = tab.dataset.period === "week" && !b.week;
    }
    heading.replaceChildren(
      el("h3", "k-title", { text: b.name }),
      ...(b.counts === undefined ? [] : [el("p", "k-d", { text: b.counts })]),
      ...(p === "week" ? [el("p", "k-dim", { text: weeklyReset(Date.now()) })] : []),
    );
    boards.show(b, p);
  };

  const choose = (b: TallyBoard): void => {
    chosen = b;
    root.classList.remove("picking");
    sfx.paper();
    show();
  };
  for (const group of TALLY_GROUPS) {
    list.append(el("div", "k-label", { text: GROUP_NAMES[group] }));
    for (const b of TALLY_BOARDS)
      if (b.group === group)
        list.append(
          el("button", "k-card tally-choice", { type: "button", "data-board": b.id, onclick: () => choose(b) }, b.name),
        );
  }

  const span = (p: Period, label: string): HTMLButtonElement => {
    const tab = button("sm", [label], () => {
      period = p;
      sfx.tap();
      show();
    });
    tab.setAttribute("role", "tab");
    tab.dataset.period = p;
    return tab;
  };
  tabs.append(span("week", "This week"), span("all", "All time"));

  show();
  let faces = facesCame();
  return () => {
    boards.again();
    if (facesCame() === faces) return;
    faces = facesCame();
    boards.redraw();
  };
}
