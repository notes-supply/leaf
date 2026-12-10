// Cinfy's Curios, a tab of the Market: items bought with Leaf, worn or taken off; and the Bag on the dock, where the
// gadgets held are used in front of the room.

import { asking as askingTwice, asksAgain, el, icon as glyph, pressedTwice, replay } from "@sequoia-leaf/kit/dom.ts";
import { isGuest, refreshLeaf } from "@sequoia-leaf/kit/live.ts";
import { folkName } from "@sequoia-leaf/kit/mark.ts";
import { ask } from "@sequoia-leaf/kit/net.ts";
import { waitingLook } from "@sequoia-leaf/kit/play.ts";
import { balance, leafOpen } from "@sequoia-leaf/kit/purse.ts";
import { fly } from "@sequoia-leaf/kit/pursebar.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { folk } from "@sequoia-leaf/town/folk.ts";

import { hop, say } from "./actors.ts";
import { G } from "./game.ts";
import { button, centre, faceOf, pic, purseAt, slot, when } from "./hud.ts";
import { wareArt } from "./itemart.ts";
import { leafNow, sendLive } from "./players.ts";
import { asking, lastWord, loadShelf, onShelf, reloadShelf, sendUse, setShelf, shelfNow, waitUntil } from "./shelf.ts";
import { bagOf, type Card, cardOf, NOTES, slotOfKind, stallOf, waitLeft, type Ware } from "./wares.ts";

const scaleFor = (c: HTMLCanvasElement): number => (c.width <= 8 ? 3 : 2);

const wallet = (): { open: boolean; guest: boolean; leaf: number } => ({
  open: leafOpen(),
  guest: isGuest(),
  leaf: balance().leaf,
});

const REFUSED: Readonly<Record<string, string>> = {
  not_enough_leaf: "Not enough Leaf.",
  leaf_closed: NOTES.closed,
  members_only: NOTES.members,
  no_such_item: NOTES.soldOut,
  already_held: "You have it already.",
  not_next: "Something changed. Try again.",
};

const codeOf = (body: unknown): string =>
  typeof body === "object" && body !== null && "code" in body && typeof body.code === "string" ? body.code : "";

interface Stall {
  readonly life: Scope;
  readonly list: HTMLElement;
  readonly line: HTMLElement;
  readonly face: HTMLElement;
  readonly said: Map<string, string>;
  busy: boolean;
}

function cinfySays(s: Stall, words: string): void {
  s.line.textContent = words;
  replay(s.face, "k-bump");
  if (G.cinfy && !G.cinfy.away) {
    hop(G.cinfy, 2);
    say(G.cinfy, words, 2.4);
  }
}

async function buy(s: Stall, w: Ware, b: HTMLButtonElement): Promise<void> {
  const n = (shelfNow().held.get(w.id)?.bought ?? 0) + 1;
  s.busy = true;
  const answer = await waitingLook(
    b,
    ask("/v1/game/items/buy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: w.id, n }),
    }),
  );
  s.busy = false;
  if (answer.status !== 200) {
    const code = codeOf(answer.body);
    s.said.set(w.id, REFUSED[code] ?? "That did not work. Try again.");
    sfx.no();
    replay(b, "shake");
    if (code !== "not_enough_leaf") void loadShelf();
    draw(s);
    return;
  }
  sfx.buy();
  fly("leaf", purseAt("leaf"), centre(b), Math.min(7, 2 + Math.floor(w.price / 200)));
  cinfySays(s, slotOfKind(w.kind) === null ? "It is in your bag. Use it from the dock." : "Lovely. Try it on.");
  if (G.player) hop(G.player);
  s.said.delete(w.id);
  await Promise.all([reloadShelf(), refreshLeaf()]);
}

async function wear(s: Stall, w: Ware, on: boolean, b: HTMLButtonElement): Promise<void> {
  const slotOf = slotOfKind(w.kind);
  if (slotOf === null) return;
  s.busy = true;
  const answer = await waitingLook(
    b,
    ask("/v1/game/items/worn", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot: slotOf, item: on ? w.id : null }),
    }),
  );
  s.busy = false;
  const body = answer.body;
  if (
    answer.status === 200 &&
    typeof body === "object" &&
    body !== null &&
    "worn" in body &&
    Array.isArray(body.worn)
  ) {
    setShelf({ ...shelfNow(), worn: body.worn.filter((id): id is string => typeof id === "string") });
    sfx.pop();
    if (G.player) hop(G.player);
  } else {
    sfx.no();
    replay(b, "shake");
    void loadShelf();
  }
}

function buttonOf(s: Stall, w: Ware, card: Card): HTMLElement | null {
  switch (card.button) {
    case null:
      return null;
    case "in_bag":
      return el("span", "k-dim", { text: "In your bag" });
    case "wear":
    case "take_off": {
      const on = card.button === "wear";
      return button("sm", [on ? "Wear" : "Take off"], (b) => {
        if (s.busy) return;
        sfx.tap();
        void wear(s, w, on, b);
      });
    }
    case "buy": {
      const spend = { on: `item:${w.id}`, price: w.price };
      return button(
        `leaf sm${askingTwice(spend) ? " asking" : ""}${card.off ? " off" : ""}`,
        [asksAgain(spend, [glyph("leaf"), whole(w.price)], "Buy?")],
        (b) => {
          if (s.busy) return;
          if (card.off) {
            sfx.no();
            replay(b, "shake");
            return;
          }
          sfx.tap();
          if (pressedTwice(s.life, spend, () => draw(s))) void buy(s, w, b);
        },
      );
    }
  }
}

function cardFor(s: Stall, w: Ware): HTMLElement {
  const card = cardOf(w, shelfNow(), wallet());
  const art = wareArt(w);
  const note = s.said.get(w.id) ?? card.note;
  return el(
    "div",
    "k-card ware",
    {},
    slot(pic(art, scaleFor(art)), 38),
    el(
      "div",
      "k-grow k-col",
      {},
      el("span", "k-pix", { text: w.name }),
      el("span", "k-dim", { text: w.blurb }),
      note === null ? null : el("span", card.off ? "k-read k-coral" : "k-d", { text: note }),
    ),
    buttonOf(s, w, card),
  );
}

function draw(s: Stall): void {
  const wares = stallOf(shelfNow());
  s.list.replaceChildren(
    ...(wares.length === 0 ? [el("div", "k-dim", { text: "Cinfy is still unpacking. Look again soon." })] : []),
    ...wares.map((w) => cardFor(s, w)),
  );
}

/** The Curios tab: Cinfy's line, then a card for each item sold or held. Redraws when the shelf or the purse changes. */
export function curios(body: HTMLElement, life: Scope): () => void {
  const line = el("span", "", { text: "Curios for Leaf. Some you wear, some you show off." });
  const face = slot(G.cinfy ? faceOf(G.cinfy, 3) : null, 28);
  const list = el("div", "k-col");
  body.append(
    el("div", "k-row", {}, face, el("div", "k-say left k-grow", {}, folkName(folk("cinfy").name, "k-pix"), line)),
    list,
  );
  const s: Stall = { life, list, line, face, said: new Map(), busy: false };
  life.hold(onShelf(() => draw(s)));
  void reloadShelf();
  draw(s);
  return when(
    () => `${balance().leaf}/${leafOpen()}`,
    () => draw(s),
  );
}

// The Bag: what is held, and a use of it.

interface Bag {
  readonly list: HTMLElement;
  open: string | null;
  readonly field: HTMLInputElement;
}

function use(item: string, text?: string): void {
  if (!sendUse(sendLive, item, text)) {
    sfx.no();
    return;
  }
  sfx.tap();
}

/** Sends the question typed, or none, to the gadget whose field is open. */
function askCone(bag: Bag): void {
  const item = bag.open;
  if (item === null) return;
  const text = bag.field.value.trim();
  bag.field.value = "";
  bag.open = null;
  use(item, text === "" ? undefined : text);
  drawBag(bag);
}

const askRow = (bag: Bag): HTMLElement =>
  el(
    "div",
    "k-row",
    {},
    bag.field,
    button("sm", ["Ask"], () => askCone(bag)),
  );

function useButton(bag: Bag, w: Ware): HTMLElement {
  const left = waitLeft(waitUntil(w.id), leafNow());
  if (asking(w.id)) return button("sm off", [w.asks ? "Asking…" : "…"], () => undefined);
  if (left > 0) return button("sm off", [`${left} s`], () => sfx.no());
  return button("sm", [w.asks ? "Ask" : "Use"], () => {
    if (w.asks) {
      bag.open = bag.open === w.id ? null : w.id;
      drawBag(bag);
      if (bag.open) bag.field.focus();
      return;
    }
    use(w.id);
  });
}

function drawBag(bag: Bag): void {
  // The question field is moved, not made again, so what is typed in it stays, and so does the caret.
  const typing = document.activeElement === bag.field;
  const held = bagOf(shelfNow());
  if (held.length === 0) {
    bag.list.replaceChildren(el("div", "k-dim", { text: "Nothing in here yet. Cinfy sells gadgets in the Market." }));
    return;
  }
  bag.list.replaceChildren(
    ...held.map(({ ware, left }) => {
      const art = wareArt(ware);
      const word = lastWord(ware.id);
      return el(
        "div",
        "k-card ware",
        {},
        slot(pic(art, scaleFor(art)), 38),
        el(
          "div",
          "k-grow k-col",
          {},
          el("span", "k-pix", { text: ware.name }),
          el("span", "k-dim", { text: left === null ? "Yours for good." : `${left} left.` }),
          word === undefined ? null : el("span", "k-read k-coral", { text: word }),
          bag.open === ware.id ? askRow(bag) : null,
        ),
        bag.open === ware.id ? null : useButton(bag, ware),
      );
    }),
  );
  if (typing && bag.open !== null) bag.field.focus({ preventScroll: true });
}

/** The Bag's panel: each gadget held, its uses left, and its button; a question field for one that asks. */
export function bagPanel(body: HTMLElement, life: Scope): () => void {
  const list = el("div", "k-col");
  const field = el("input", "k-field", {
    type: "text",
    maxLength: 200,
    placeholder: "Ask the cone…",
    "aria-label": "Your question",
    enterKeyHint: "send",
  });
  const bag: Bag = { list, open: null, field };
  // As in chat: Enter sends, Escape closes the field and nothing else; while typing, the keys do not walk.
  life.on(field, "keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      askCone(bag);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      bag.open = null;
      drawBag(bag);
    }
  });
  body.append(el("div", "k-d", { text: "Everyone nearby sees what you use." }), list);
  life.hold(onShelf(() => drawBag(bag)));
  void reloadShelf();
  drawBag(bag);
  // Redrawn as a wait counts down.
  return when(
    () =>
      `${bag.open}/` +
      bagOf(shelfNow())
        .map((b) => `${b.ware.id}:${waitLeft(waitUntil(b.ware.id), leafNow())}:${asking(b.ware.id)}`)
        .join(),
    () => drawBag(bag),
  );
}

/** Whether the dock shows the Bag: when this player holds a gadget. */
export const bagShown = (): boolean => bagOf(shelfNow()).length > 0;
