/**
 * Picking another player: everybody the page knows of, found by a name typed, as the signpost finds a camp. The
 * page knows of those about and seen lately as the town has them, and of those on the Critters board. Leaf has no
 * way to find a player by name alone, so nobody else can be picked here.
 */
import { el, pic } from "@sequoia-leaf/kit/dom.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { ask } from "@sequoia-leaf/kit/net.ts";
import { readBoard } from "@sequoia-leaf/kit/person.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { faceFor } from "../faces.ts";
import { guild } from "../guild.ts";
import { peopleNamed, type Someone } from "./told.ts";

/** What a picker keeps while it is open and shut: what was typed, and the board once Leaf has said. */
export interface PeopleAt {
  find: string;
  board:
    readonly { readonly id: string; readonly name: string; readonly score: number; readonly you: boolean }[] | null;
}

function known(at: PeopleAt): Someone[] {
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

/** A field to type a name in and the people it finds, each a button: `word` says what pressing one does. */
export function peoplePicker(
  life: Scope,
  at: PeopleAt,
  o: { readonly word: string; label(name: string): string; pick(p: Someone, row: HTMLElement): void },
): HTMLElement[] {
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
    const found = peopleNamed(known(at), at.find);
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
          { type: "button", "aria-label": o.label(p.name) },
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
          el("span", "cr-tag", { text: o.word }),
        );
        row.dataset.keep = `pick ${p.id}`;
        life.on(row, "click", () => o.pick(p, row));
        return row;
      }),
    );
  };
  life.on(find, "input", () => {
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
  return [el("div", "k-row", {}, find), list];
}
