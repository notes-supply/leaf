/**
 * The battles of Critters: the rating and the record, finding a match, a spar with a named player, the last
 * matches, and the sheet a match is watched and told under. Leaf fights every match; this asks for one and shows it.
 */
import type { Match, Stood } from "@sequoia-leaf/critters/shapes.ts";
import { el, icon as glyph, pic } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { ask } from "@sequoia-leaf/kit/net.ts";
import { readBoard } from "@sequoia-leaf/kit/person.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";

import { faceFor } from "../faces.ts";
import { guild } from "../guild.ts";
import { button } from "../hud.ts";
import { framed, type Host } from "./panels.ts";
import {
  formNo,
  foughtLine,
  matchLine,
  paidLine,
  ratingMoved,
  refusedLine,
  RESULT_WORDS,
  type Someone,
  sparrable,
} from "./told.ts";

/** A match on the stage: being played, or over and told. */
export interface Watching {
  readonly match: Match;
  over: boolean;
  /** Ends the playing at once; null before it has begun. */
  skip: (() => void) | null;
  /** Puts whoever stands in it on the stage; nobody before it is opened. */
  stand: () => void;
}

/** Where the Battles sheet is: on its board, or picking somebody to spar with. */
export interface BattlesAt {
  picking: boolean;
  find: string;
  /** Those on the Critters board, once Leaf has said. */
  board:
    readonly { readonly id: string; readonly name: string; readonly score: number; readonly you: boolean }[] | null;
}

export interface BattleActs {
  watch(m: Match): void;
}

const out = (h: Host): boolean => h.view().walk !== null && h.view().walk?.home === null;

/** A party as it really is: each critter in its own form, at its own level. */
function partyOf(party: readonly Stood[], whose: string, side: "ours" | "theirs"): HTMLElement {
  return el(
    "div",
    `cr-team ${side}`,
    {},
    // The other player's is "Rowan's party" where there is room, and "Rowan's" on a narrow window.
    el("b", "cr-name", {}, whose, side === "theirs" ? el("span", "cr-party-word", { text: " party" }) : null),
    el(
      "span",
      "cr-stood",
      {},
      ...party.map((c) =>
        el(
          "span",
          "cr-form",
          { title: c.form, "aria-label": `${c.moonlit ? "Moonlit " : ""}${c.form}, level ${c.level}` },
          framed(c.species, formNo(c.species, c.level), { moonlit: c.moonlit, size: 20 }),
          el("span", "cr-level", { text: `Lv ${c.level}` }),
        ),
      ),
    ),
  );
}

/** Under a match: who fights whom and a way past it while it is played; then how it came out and what it moved. */
export function fightSheet(w: Watching, acts: { skip(): void; done(): void; again(): void }): HTMLElement[] {
  const m = w.match;
  const name = m.with.name;
  const skip = button("wood", ["Skip"], () => acts.skip());
  skip.dataset.keep = "skip";
  const done = button("", ["Done"], () => acts.done());
  done.dataset.keep = "done";
  const again = button("wood", ["Watch again"], () => acts.again());
  again.dataset.keep = "again";
  const moved = m.rating && ratingMoved(m.rating);
  const told = w.over
    ? [
        m.rating
          ? el(
              "span",
              "k-chip",
              {},
              el("span", "", { text: `Rating ${m.rating.now}` }),
              el("b", `cr-moved ${m.rating.now < m.rating.was ? "k-coral" : "k-leafy"}`, { text: moved ?? "" }),
            )
          : null,
        el("span", m.xp > 0 ? "k-chip lit" : "k-chip", { text: paidLine(m) }),
      ]
    : [el("span", "k-chip", { text: m.kind === "spar" ? "Spar" : "Match" })];
  return [
    el(
      "div",
      "cr-who",
      {},
      el("b", `k-title k-grow cr-end ${w.over ? m.result : ""}`, {
        role: "status",
        text: w.over ? matchLine(m) : `Your party against ${name}'s`,
      }),
      ...(w.over ? [again, done] : [skip]),
    ),
    el("div", "cr-tallies", {}, ...told),
    el("div", "cr-versus", {}, partyOf(m.ours, "Your party", "ours"), partyOf(m.theirs, `${name}'s`, "theirs")),
    // Under both parties' own levels: the one rule a result may hide.
    el("div", "k-read cr-level30", { text: foughtLine(m.level, w.over) }),
  ];
}

function matchRow(m: Match, acts: BattleActs): HTMLElement {
  const watch = button("wood sm", ["Watch"], () => acts.watch(m));
  watch.dataset.keep = `watch ${m.at}`;
  const moved = m.rating && ratingMoved(m.rating);
  return el(
    "div",
    "k-card cr-row cr-match",
    {},
    el("b", `cr-result ${m.result}`, { text: RESULT_WORDS[m.result] }),
    el(
      "span",
      "k-grow cr-lines",
      {},
      el(
        "span",
        "cr-line",
        {},
        el("b", "cr-name", { text: m.with.name }),
        m.rating && moved
          ? el("span", `cr-tag ${m.rating.now < m.rating.was ? "coral" : "leafy"}`, { text: moved })
          : el("span", "cr-tag", { text: "Spar" }),
        m.xp > 0 ? el("span", "cr-tag leafy", { text: `+${whole(m.xp)} xp` }) : null,
      ),
      el(
        "span",
        "cr-met",
        {},
        ...m.theirs.map((c) => framed(c.species, formNo(c.species, c.level), { moonlit: c.moonlit, size: 16 })),
      ),
    ),
    watch,
  );
}

function board(h: Host, at: BattlesAt, acts: BattleActs): HTMLElement[] {
  const b = h.view().battles;
  const find = button("wide", ["Find a match"], (pressed) => void h.send({ do: "match" }, pressed));
  find.dataset.keep = "match";
  const spar = button("wood", ["Spar with a player"], () => {
    at.find = "";
    at.picking = true;
    h.render();
  });
  spar.dataset.keep = "spar";
  // Why no match can be found yet, in the rules' own words, which come with the rules.
  const why = b.size === null ? "small_party" : out(h) ? "walking" : null;
  const cannot = el("div", "k-read k-gold cr-why", { role: "status" });
  if (why !== null) {
    find.classList.add("off");
    spar.classList.add("off");
    void (async () => {
      cannot.textContent = await refusedLine(why);
    })();
  }
  const matches = b.matches.toReversed();
  return [
    el(
      "div",
      "cr-rating",
      {},
      el("b", "k-title big k-gold", { text: String(b.rating) }),
      el(
        "span",
        "k-grow cr-lines",
        {},
        el("span", "k-label", { text: "Rating" }),
        el("span", "k-read", { text: `Won ${whole(b.won)}. Lost ${whole(b.lost)}. Drawn ${whole(b.drawn)}.` }),
      ),
    ),
    el("div", "k-read", {
      text:
        b.paid.left > 0
          ? `${b.paid.left} of ${b.paid.most} matches still pay xp today.`
          : "No more matches pay xp today. They still move your rating.",
    }),
    el("div", "k-read k-dim", {
      text: `A match meets another player's party of the same size. Every critter fights at level ${b.level}.`,
    }),
    why === null ? null : cannot,
    el("div", "cr-finds", {}, find, spar),
    el("div", "k-label", { text: "Last matches" }),
    matches.length === 0
      ? el("div", "k-read k-dim cr-none", { text: "No match fought yet." })
      : el("div", "cr-matches", {}, ...matches.map((m) => matchRow(m, acts))),
  ].filter((n) => n !== null);
}

/** Everybody the page knows of: those about and seen lately as the town has them, and those on the Critters board. */
function known(at: BattlesAt): Someone[] {
  const me = member()?.id;
  const rated = new Map((at.board ?? []).map((r) => [r.id, r.score]));
  const about: Someone[] = [...guild.whereabouts().values()].map((w) => ({
    id: w.id,
    name: w.name,
    where: w.state === "live" ? "town" : w.state === "listed" ? "about" : "lately",
    rating: rated.get(w.id) ?? null,
  }));
  const there = new Set(about.map((p) => p.id));
  const onBoard: Someone[] = (at.board ?? [])
    .filter((r) => !there.has(r.id))
    .map((r) => ({ id: r.id, name: r.name, where: "board", rating: r.score }));
  return [...about, ...onBoard].filter((p) => p.id !== me);
}

const WHERE: Readonly<Record<Someone["where"], string>> = {
  town: "In town",
  about: "Elsewhere",
  board: "On the board",
  lately: "Seen lately",
};

function picker(h: Host, at: BattlesAt): HTMLElement[] {
  const find = el("input", "k-field k-grow", {
    type: "search",
    placeholder: "Find a player",
    "aria-label": "Find a player",
    maxlength: 32,
  });
  find.value = at.find;
  find.dataset.keep = "find";
  const list = el("div", "cr-people");
  const draw = (): void => {
    const found = sparrable(known(at), at.find);
    if (found.length === 0) {
      const none = at.find.trim() === "" ? "Nobody else is about." : "Nobody by that name is about or on the board.";
      list.replaceChildren(el("div", "k-read k-dim cr-none", { text: none }));
      return;
    }
    list.replaceChildren(
      ...found.map((p) => {
        const row = el(
          "button",
          "k-card cr-row cr-person",
          { type: "button", "aria-label": `Spar with ${p.name}` },
          el("span", "k-slot cr-pic cr-face", {}, pic(faceFor(p.id, p.name, true), 2)),
          el(
            "span",
            "k-grow cr-lines",
            {},
            el("b", "cr-name", { text: p.name }),
            el("span", "k-label", {
              text: p.rating === null ? WHERE[p.where] : `${WHERE[p.where]}. Rating ${p.rating}`,
            }),
          ),
          el("span", "cr-tag", { text: "Spar" }),
        );
        row.dataset.keep = `spar ${p.id}`;
        h.life.on(row, "click", () => void h.send({ do: "spar", with: p.id }, row));
        return row;
      }),
    );
  };
  h.life.on(find, "input", () => {
    at.find = find.value;
    draw();
  });
  draw();
  if (at.board === null)
    void (async () => {
      const said = await ask("/v1/game/play/critters/standings");
      at.board = (said.status === 200 ? readBoard(said.body)?.top : null) ?? [];
      if (list.isConnected) draw();
    })();
  const back = button("wood sm", [glyph("back"), "Back"], () => {
    at.picking = false;
    h.render();
  });
  back.dataset.keep = "back";
  return [
    el("div", "cr-who", {}, back, el("span", "k-read k-grow", { text: "A spar moves no rating and pays no xp." })),
    el("div", "k-row", {}, find),
    list,
  ];
}

export const battlesPanel = (h: Host, at: BattlesAt, acts: BattleActs): HTMLElement[] =>
  at.picking ? picker(h, at) : board(h, at, acts);
