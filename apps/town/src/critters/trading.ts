/**
 * Trading critters and bag things with another player: the offers waiting each way and the trades finished,
 * and the table an offer is made at. At the table a player's own hollow lies at one side and the other
 * player's at the other, and cards and bag things are carried into the middle (or pressed, which does the
 * same). Leaf decides every trade: this builds an offer, sends it, and shows what Leaf answers.
 */
import type { CritterView } from "@sequoia-leaf/critters";
import { levelOf, xpAt } from "@sequoia-leaf/critters/grow.ts";
import { type Thing, TRADED_ITEMS, type TradedItem } from "@sequoia-leaf/critters/trade.ts";
import { TRADE_REFUSALS } from "@sequoia-leaf/critters/words.ts";
import { asksAgain, el, icon as glyph, pic, pressedTwice } from "@sequoia-leaf/kit/dom.ts";
import { waitingLook } from "@sequoia-leaf/kit/play.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { geoOf, geoVars } from "../collectart.ts";
import { button } from "../hud.ts";
import { cardFor } from "./card.ts";
import { framed, type Host } from "./panels.ts";
import { type PeopleAt, peoplePicker } from "./people.ts";
import { itemPic } from "./things.ts";
import {
  formName,
  formNo,
  ITEM_WORDS,
  OFFER_FIXED,
  offerEnded,
  offerTold,
  since,
  thingTold,
  TRADING_SHUT,
  until,
} from "./told.ts";
import {
  acceptOffer,
  type Asked,
  askHolding,
  askTrades,
  declineOffer,
  type Holding,
  makeOffer,
  type MovedShown,
  type OfferShown,
  type ThingShown,
  type TradeShown,
  type TradesShown,
  type Who,
  withdrawOffer,
} from "./trades.ts";

/** What the trades need of the screen beside what every sheet has. */
export interface TradeHost extends Host {
  /** Who this player is to Leaf. */
  me(): string;
  say(text: string, tone?: "gold" | "coral" | "leaf"): void;
  /** Asks Leaf for the critters again: a trade has changed the hollow and the bag. */
  refresh(): void;
}

export interface TradesUi {
  panel(): HTMLElement[];
  /** Asks Leaf for this player's trades again. */
  load(): Promise<void>;
  /** How many offers wait for this player's answer. */
  waiting(): number;
  /** Whether an offer is being made: the sheet is then the table, as wide and tall as the hollow's. */
  atTable(): boolean;
  /** Steps back inside the sheet; false when it is at its first screen. */
  back(): boolean;
}

/** An offer being made at the table. */
interface Making {
  /**
   * This page's own name for the offer as it now stands. Leaf takes a send tried again under one id as the same
   * offer, whatever it then names: so the id is made anew whenever the offer changes, and one changed after a
   * send that got no answer goes out as another offer, never as the first one's terms under new words.
   */
  id: string;
  readonly them: Who;
  /** What they could trade: null while Leaf is asked, the words it refused with if it did. */
  theirs: Holding | { readonly refused: string } | null;
  gives: readonly Thing[];
  takes: readonly Thing[];
  /** Whose hollow a narrow window shows under the table. */
  shelf: "mine" | "theirs";
  sending: boolean;
}

type Side = "mine" | "theirs";
const offerId = (): string => `page:${crypto.randomUUID()}`;
const thingKey = (t: Thing): string => (t.kind === "critter" ? `c${t.n}` : `i${t.item}`);
const named = (list: readonly Thing[], key: string): Thing | undefined => list.find((t) => thingKey(t) === key);

/** A critter of theirs as a card takes one: what Leaf showed of it, at the start of its level. */
const asCard = (t: Extract<ThingShown, { kind: "critter" }>): CritterView => ({
  n: t.n,
  species: t.critter.species,
  form: t.critter.form,
  level: t.critter.level,
  xp: xpAt(t.critter.level),
  toNext: null,
  moonlit: t.critter.moonlit,
  met: { at: 0, place: "", by: t.critter.caught.by, n: t.critter.caught.n },
});

// ---------- a thing shown small: in an offer, in a trade ----------

function critterChip(species: string, level: number, moonlit: boolean): HTMLElement {
  const name = formName(species, level);
  return el(
    "span",
    `cr-thing${moonlit ? " moonlit" : ""}`,
    { "aria-label": `${moonlit ? "Moonlit " : ""}${name}, level ${level}` },
    framed(species, formNo(species, level), { moonlit, size: 20 }),
    el(
      "span",
      "cr-lines",
      {},
      el("b", "cr-name", { text: name }),
      el(
        "span",
        "cr-line",
        {},
        el("span", "cr-level", { text: `Lv ${level}` }),
        moonlit ? el("span", "cr-tag moonlit", { text: "Moonlit" }) : null,
      ),
    ),
  );
}
const itemChip = (item: TradedItem, count: number): HTMLElement =>
  el(
    "span",
    "cr-thing",
    {},
    el("span", "k-slot cr-pic", {}, pic(itemPic(item), 1)),
    el("b", "cr-name", { text: `${ITEM_WORDS[item].name} x${count}` }),
  );
const shownChip = (t: ThingShown): HTMLElement =>
  t.kind === "critter" ? critterChip(t.critter.species, t.critter.level, t.critter.moonlit) : itemChip(t.item, t.count);
const movedChip = (m: MovedShown): HTMLElement =>
  m.kind === "critter" ? critterChip(m.species, levelOf(m.xp), m.moonlit) : itemChip(m.item, m.count);

const pile = (label: string, chips: readonly HTMLElement[]): HTMLElement =>
  el(
    "div",
    "cr-pile",
    {},
    el("span", "k-label", { text: label }),
    chips.length > 0 ? el("span", "cr-things", {}, ...chips) : el("span", "k-read k-dim", { text: "Nothing" }),
  );

const part = (title: string, rows: readonly HTMLElement[]): HTMLElement[] =>
  rows.length > 0
    ? [el("div", "k-label", { text: `${title} (${rows.length})` }), el("div", "cr-offers", {}, ...rows)]
    : [];
const slotOf = (code: string, node: HTMLElement, label: string): HTMLElement => {
  node.dataset.thing = code;
  node.dataset.keep = code;
  node.setAttribute("aria-label", label);
  return node;
};
const grid = (nodes: readonly HTMLElement[]): HTMLElement => {
  const g = el("div", "cr-grid", {}, ...nodes);
  g.style.cssText = geoVars(geoOf(1));
  return g;
};
const thingAt = (e: Event): HTMLElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLElement>(".cr-trading [data-thing]") : null;

function critterCard(code: string, c: CritterView, does: string): HTMLElement {
  const { slot, card } = cardFor(c, geoOf(1), "button");
  // Moonlit is said on the card in words: a night of its own behind a small picture is not enough to trade on.
  if (c.moonlit) card.append(el("span", "cc-moon", { text: "Moonlit" }));
  slotOf(code, card, `${c.moonlit ? "Moonlit " : ""}${c.name?.text ?? c.form}, level ${c.level}. ${does}`);
  return slot;
}
const itemPile = (code: string, item: TradedItem, count: number, does: string): HTMLElement =>
  slotOf(
    code,
    el(
      "button",
      "k-card cr-bagged",
      { type: "button" },
      el("span", "k-slot cr-pic", {}, pic(itemPic(item), 1)),
      el("b", "k-gold", { text: `x${count}` }),
    ),
    `${ITEM_WORDS[item].name}, ${count}. ${does}`,
  );

export function makeTrades(h: TradeHost, root: HTMLElement): TradesUi {
  const at = {
    /** What Leaf last said of this player's trades: null before it has. */
    shown: null as TradesShown | null,
    failed: false,
    picking: false,
    making: null as Making | null,
    people: { find: "", board: null } as PeopleAt,
    /** When a carried thing was last let go: the press that ends a carry is not also a press on the thing. */
    let: 0,
  };

  async function load(): Promise<void> {
    const said = await askTrades();
    at.failed = said === null;
    at.shown = said ?? at.shown;
    h.render();
  }

  // ---------- the offers and the trades ----------

  /** Ends a waiting offer one of its three ways, says what Leaf answered, and reads the trades again. */
  async function end(b: HTMLElement, asking: Promise<Asked<unknown>>, told: string): Promise<void> {
    const said = await waitingLook(b, asking);
    if ("refused" in said) {
      sfx.no();
      h.say(said.refused, "coral");
    } else {
      sfx.pop();
      h.say(told, "leaf");
      h.refresh();
    }
    await load();
  }

  function offerRow(o: OfferShown): HTMLElement {
    const made = o.maker.id === h.me();
    const other = made ? o.taker : o.maker;
    const [give, get] = made ? [o.gives, o.takes] : [o.takes, o.gives];
    const acts: HTMLElement[] = [];
    if (o.status === "waiting" && made) {
      const withdraw = button("wood sm", ["Withdraw"], (b) => void end(b, withdrawOffer(o.id), "Offer withdrawn."));
      withdraw.dataset.keep = `withdraw ${o.id}`;
      acts.push(withdraw);
    } else if (o.status === "waiting") {
      // A trade cannot be taken back: Accept asks once more before it is done.
      const sure = { on: `critters:accept:${o.id}`, price: 0 };
      const accept = button("sm", [], (b) => {
        if (!pressedTwice(h.life, sure, () => h.render())) return;
        void end(b, acceptOffer(o.id), `Traded with ${other.name}.`);
      });
      accept.append(asksAgain(sure, ["Accept"], "Trade?"));
      accept.dataset.keep = `accept ${o.id}`;
      const decline = button("wood sm", ["Decline"], (b) => void end(b, declineOffer(o.id), "Offer declined."));
      decline.dataset.keep = `decline ${o.id}`;
      acts.push(accept, decline);
    }
    const status =
      o.status === "waiting"
        ? el("span", "k-gold cr-waits", { text: `Expires in ${until(o.until, h.now())}` })
        : el("span", "k-read k-dim", { text: offerEnded(o, made) });
    return el(
      "div",
      "k-card cr-offer",
      {},
      el("div", "cr-who", {}, el("b", "cr-name k-grow", { text: `${made ? "To" : "From"} ${other.name}` }), status),
      el("div", "cr-swap", {}, pile("You give", give.map(shownChip)), pile("You get", get.map(shownChip))),
      acts.length > 0 ? el("div", "cr-acts k-row", {}, ...acts) : null,
    );
  }

  function tradeRow(t: TradeShown): HTMLElement {
    const mine = t.maker.id === h.me() ? "maker" : "taker";
    const other = mine === "maker" ? t.taker : t.maker;
    return el(
      "div",
      "k-card cr-offer",
      {},
      el(
        "div",
        "cr-who",
        {},
        el("b", "cr-name k-grow", { text: `With ${other.name}` }),
        el("span", "k-read k-dim", { text: since(t.at, h.now()) }),
      ),
      el(
        "div",
        "cr-swap",
        {},
        pile("You gave", t.moved.filter((m) => m.from === mine).map(movedChip)),
        pile("You got", t.moved.filter((m) => m.from !== mine).map(movedChip)),
      ),
    );
  }

  function board(): HTMLElement[] {
    const t = at.shown;
    if (t === null) {
      const words = at.failed
        ? "Your trades could not be read. Try again in a moment."
        : "Asking Leaf for your trades.";
      return [el("div", "k-read k-dim cr-none", { role: "status", text: words })];
    }
    const start = button("wide", ["New offer"], () => {
      if (!t.open) {
        sfx.no();
        h.say(TRADING_SHUT, "coral");
        return;
      }
      at.people.find = "";
      at.picking = true;
      sfx.tap();
      h.render();
    });
    start.dataset.keep = "offer";
    if (!t.open) start.classList.add("off");
    const rows = [
      ...part("Offers to you", t.waitingIn.map(offerRow)),
      ...part("Your offers", t.waitingOut.map(offerRow)),
      ...part("Finished trades", t.trades.map(tradeRow)),
      ...part("Ended without a trade", t.ended.map(offerRow)),
    ];
    const about = t.open
      ? `${t.today}/${t.limits.daily} trades today. Offers expire after ${t.limits.hours} hours.`
      : null;
    return [
      about === null
        ? el("div", "k-read k-gold cr-why", { role: "status", text: TRADING_SHUT })
        : el("div", "k-read", { text: about }),
      el("div", "cr-finds", {}, start),
      ...(rows.length > 0 ? rows : [el("div", "k-read k-dim cr-none", { text: "No trades yet." })]),
    ];
  }

  // ---------- the table ----------

  const most = (): number => at.shown?.limits.things ?? 6;
  const theirsOf = (m: Making): Holding | null => (m.theirs !== null && "things" in m.theirs ? m.theirs : null);
  /** How many of an item a side holds. */
  function held(m: Making, side: Side, item: TradedItem): number {
    if (side === "mine") return h.view().bag[item];
    const there = theirsOf(m)?.things.find((t) => t.kind === "item" && t.item === item);
    return there?.kind === "item" ? there.count : 0;
  }
  /** Why a critter cannot be offered now, in the rules' words to this player; null when it can. */
  function away(m: Making, side: Side, n: number): string | null {
    const v = h.view();
    if (side === "mine") {
      return v.walk !== null && v.walk.home === null && v.party.includes(n) ? TRADE_REFUSALS.walking.you : null;
    }
    return theirsOf(m)?.walking.includes(n) ? TRADE_REFUSALS.walking.they : null;
  }

  /** Puts a thing on the table, or one more of an item; says why not when it cannot. */
  function put(m: Making, side: Side, key: string): boolean {
    const pileOf = side === "mine" ? "gives" : "takes";
    const item = TRADED_ITEMS.find((i) => `i${i}` === key);
    const had = named(m[pileOf], key);
    if (item && had?.kind === "item") {
      if (had.count >= held(m, side, item)) return false;
      m[pileOf] = m[pileOf].map((x) => (x === had ? { ...had, count: had.count + 1 } : x));
      return true;
    }
    if (had) return true;
    const no = item ? null : away(m, side, Number(key.slice(1)));
    const full = m[pileOf].length >= most() ? `A side of an offer names at most ${most()} things.` : null;
    if (no !== null || full !== null) {
      h.say(no ?? full ?? "", "coral");
      return false;
    }
    m[pileOf] = [...m[pileOf], item ? { kind: "item", item, count: 1 } : { kind: "critter", n: Number(key.slice(1)) }];
    return true;
  }
  /** Takes a thing off the table, or one of an item. */
  function off(m: Making, side: Side, key: string): void {
    const pileOf = side === "mine" ? "gives" : "takes";
    m[pileOf] = m[pileOf].flatMap((x) => {
      if (thingKey(x) !== key) return [x];
      return x.kind === "item" && x.count > 1 ? [{ ...x, count: x.count - 1 }] : [];
    });
  }
  /** A thing pressed, or carried and let go over the table (`onto`) or off it: `code` says where it lay and whose it is. */
  function moved(code: string, onto: boolean): void {
    const m = at.making;
    const [where, whose, key = ""] = code.split(" ");
    if (!m || m.sending || (whose !== "mine" && whose !== "theirs")) return;
    if (where === "table" && !onto) {
      off(m, whose, key);
      sfx.close();
    } else if (where === "shelf" && onto) {
      if (put(m, whose, key)) sfx.pop();
      else sfx.no();
    } else return;
    m.id = offerId();
    h.render();
  }

  const crittersOf = (m: Making, side: Side): CritterView[] =>
    side === "mine"
      ? [...h.view().hollow]
      : (theirsOf(m)?.things ?? []).flatMap((t) => (t.kind === "critter" ? [asCard(t)] : []));
  /** One side's hollow and bag: whatever of it is not on the table. */
  function holding(m: Making, side: Side): HTMLElement {
    const onTable = side === "mine" ? m.gives : m.takes;
    const bag = TRADED_ITEMS.map((item) => {
      const there = named(onTable, `i${item}`);
      return { item, left: held(m, side, item) - (there?.kind === "item" ? there.count : 0) };
    }).filter((b) => b.left > 0);
    const cards = crittersOf(m, side)
      .filter((c) => !named(onTable, `c${c.n}`))
      .toSorted((a, b) => b.level - a.level || a.n - b.n)
      .map((c) => {
        const slot = critterCard(`shelf ${side} c${c.n}`, c, "Put it on the table.");
        if (away(m, side, c.n) !== null) slot.classList.add("away");
        return slot;
      });
    const whose = side === "mine" ? "Your hollow" : `${m.them.name}'s hollow`;
    const asking = side === "theirs" && m.theirs === null;
    const refused = side === "theirs" && m.theirs !== null && "refused" in m.theirs ? m.theirs.refused : null;
    const none = asking ? "Loading critters…" : cards.length + bag.length === 0 ? "Nothing more to offer." : null;
    return el(
      "section",
      `cr-holding ${side}`,
      { "aria-label": whose },
      el("div", "k-label", { text: whose }),
      refused === null ? null : el("div", "k-read k-gold cr-none", { role: "status", text: refused }),
      refused !== null || none === null ? null : el("div", "k-read k-dim cr-none", { role: "status", text: none }),
      el("div", "cr-shelf", {}, grid(cards)),
      bag.length === 0
        ? null
        : el(
            "div",
            "cr-bagrow",
            {},
            ...bag.map((b) => itemPile(`shelf ${side} i${b.item}`, b.item, b.left, "Put 1 on the table.")),
          ),
    );
  }

  /** One half of the table: what this player gives, or what they take. */
  function half(m: Making, side: Side): HTMLElement {
    const things = side === "mine" ? m.gives : m.takes;
    const critters = crittersOf(m, side);
    const nodes = things.flatMap((t) => {
      if (t.kind === "item") return [itemPile(`table ${side} i${t.item}`, t.item, t.count, "Take 1 off the table.")];
      const c = critters.find((x) => x.n === t.n);
      return c ? [critterCard(`table ${side} c${c.n}`, c, "Take it off the table.")] : [];
    });
    return el(
      "div",
      `cr-half ${side}`,
      {},
      el(
        "div",
        "cr-who",
        {},
        // "You give" where there is room, "Give" on a narrow window.
        el(
          "b",
          "cr-name k-grow",
          {},
          el("span", "cr-you", { text: side === "mine" ? "You give" : "You take" }),
          el("span", "cr-verb", { text: side === "mine" ? "Give" : "Take" }),
        ),
        el("span", "cr-count", { text: `${things.length} of ${most()}` }),
      ),
      nodes.length > 0 ? grid(nodes) : el("div", "k-read k-dim cr-none", { text: "Nothing yet." }),
    );
  }

  /** The offer in words, as it will be sent: each thing by name, a moonlit critter said to be one. */
  function wordsOf(m: Making, side: Side): string {
    const critters = crittersOf(m, side);
    return offerTold(
      (side === "mine" ? m.gives : m.takes).flatMap((t) => {
        if (t.kind === "item") return [thingTold({ kind: "item", item: t.item, count: t.count })];
        const c = critters.find((x) => x.n === t.n);
        return c
          ? [thingTold({ kind: "critter", name: c.name?.text ?? c.form, level: c.level, moonlit: c.moonlit })]
          : [];
      }),
    );
  }

  async function send(m: Making, b: HTMLElement): Promise<void> {
    if (m.sending) return;
    m.sending = true;
    const said = await waitingLook(b, makeOffer(m.id, m.them.id, m.gives, m.takes));
    m.sending = false;
    if ("refused" in said) {
      sfx.no();
      h.say(said.refused, "coral");
      // Leaf may have kept the offer and its answer been lost: the trades are read again, so it shows if it did.
      void load();
      return;
    }
    sfx.buy();
    h.say(`Offer sent to ${m.them.name}. It waits ${at.shown?.limits.hours ?? 48} hours for an answer.`, "leaf");
    if (at.making === m) at.making = null;
    await load();
  }

  function table(m: Making): HTMLElement[] {
    const back = button("wood sm", [glyph("back"), "Back"], () => {
      at.making = null;
      sfx.close();
      h.render();
    });
    back.dataset.keep = "back";
    const empty = m.gives.length + m.takes.length === 0;
    const go = button("wide", ["Send offer"], (b) => {
      if (!empty) void send(m, b);
      else {
        sfx.no();
        h.say(TRADE_REFUSALS.empty.you, "coral");
      }
    });
    go.dataset.keep = "send";
    go.classList.add("cr-send");
    if (empty) go.classList.add("off");
    const shelves = (["mine", "theirs"] as const).map((side) => {
      const tab = button("sm", [side === "mine" ? "Your hollow" : `${m.them.name}'s`], () => {
        m.shelf = side;
        sfx.tap();
        h.render();
      });
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(m.shelf === side));
      tab.dataset.keep = `whose ${side}`;
      return tab;
    });
    const body = el(
      "div",
      "cr-trading",
      {},
      holding(m, "mine"),
      el(
        "div",
        "cr-middle",
        {},
        el("section", "cr-table", { "aria-label": "The table" }, half(m, "mine"), half(m, "theirs")),
        el(
          "div",
          "cr-deal",
          {},
          empty
            ? null
            : el("div", "k-read cr-said", {
                role: "status",
                text: `You give ${wordsOf(m, "mine")}. You take ${wordsOf(m, "theirs")}.`,
              }),
          el("div", "k-read k-dim", { text: OFFER_FIXED }),
        ),
        go,
      ),
      holding(m, "theirs"),
    );
    body.dataset.shelf = m.shelf;
    return [
      el("div", "cr-who", {}, back, el("b", "k-title k-grow", { text: `An offer to ${m.them.name}` })),
      el("div", "k-tabs cr-shelves", { role: "tablist", "aria-label": "Whose hollow" }, ...shelves),
      body,
    ];
  }

  /**
   * Carrying, as the party is set: a thing picked up at a hollow, a bag or the table follows the hand, and let go
   * over the table it is put there, let go off it it is taken back. A press without carrying does the same.
   */
  function carrying(): void {
    const drag = { id: -1, node: null as HTMLElement | null, ghost: null as HTMLElement | null, x: 0, y: 0 };
    const tableEl = (): HTMLElement | null => root.querySelector<HTMLElement>(".cr-table");
    const over = (e: PointerEvent): boolean => {
      const box = tableEl()?.getBoundingClientRect();
      return (
        !!box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom
      );
    };
    const begin = (): void => {
      const from = drag.node?.closest<HTMLElement>(".cs") ?? drag.node;
      if (!from || drag.ghost) return;
      const box = from.getBoundingClientRect();
      const ghost = from.cloneNode(true);
      if (!(ghost instanceof HTMLElement)) return;
      // A copied canvas is blank: the card's picture is drawn into the copy.
      const pictures = [...from.querySelectorAll("canvas")];
      for (const [i, c] of [...ghost.querySelectorAll("canvas")].entries()) {
        const src = pictures[i];
        if (src) c.getContext("2d")?.drawImage(src, 0, 0);
      }
      ghost.classList.add("cr-ghost", "on");
      const vars = from.closest<HTMLElement>(".cr-grid")?.style.cssText ?? "";
      ghost.style.cssText = `${vars};left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
      root.append(ghost);
      from.classList.add("out");
      drag.ghost = ghost;
      navigator.vibrate?.(8);
    };
    h.life.on(root, "pointerdown", (e) => {
      const node = thingAt(e);
      if (!node) return;
      Object.assign(drag, { id: e.pointerId, node, ghost: null, x: e.clientX, y: e.clientY });
      // A finger carries a thing only once it has rested on it: before that it is scrolling the shelf.
      if (e.pointerType !== "touch") return;
      const id = e.pointerId;
      h.life.after(320, () => {
        if (drag.id === id && drag.node === node) begin();
      });
    });
    h.life.on(root, "touchmove", (e) => (drag.ghost ? e.preventDefault() : undefined), { passive: false });
    h.life.on(root, "pointermove", (e) => {
      if (e.pointerId !== drag.id || !drag.node) return;
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      if (!drag.ghost) {
        if (Math.hypot(dx, dy) < 8) return;
        if (e.pointerType === "touch") {
          drag.id = -1;
          return;
        }
        begin();
      }
      if (!drag.ghost) return;
      drag.ghost.style.transform = `translate(${dx}px, ${dy}px)`;
      tableEl()?.classList.toggle("drop", over(e));
    });
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== drag.id) return;
      drag.id = -1;
      const { node, ghost } = drag;
      drag.node = null;
      if (!node || !ghost) return;
      ghost.remove();
      drag.ghost = null;
      at.let = performance.now();
      (node.closest<HTMLElement>(".cs") ?? node).classList.remove("out");
      tableEl()?.classList.remove("drop");
      if (e.type !== "pointercancel") moved(node.dataset.thing ?? "", over(e));
    };
    h.life.on(root, "pointerup", up);
    h.life.on(root, "pointercancel", up);
    h.life.on(root, "click", (e) => {
      const code = thingAt(e)?.dataset.thing;
      if (code && performance.now() - at.let > 300) moved(code, !code.startsWith("table"));
    });
  }
  carrying();

  function picker(): HTMLElement[] {
    const back = button("wood sm", [glyph("back"), "Back"], () => {
      at.picking = false;
      h.render();
    });
    back.dataset.keep = "back";
    return [
      el("div", "cr-who", {}, back, el("span", "k-read k-grow", { text: "Choose a player." })),
      ...peoplePicker(h.life, at.people, {
        word: "Offer",
        label: (name) => `Make an offer to ${name}`,
        pick(p) {
          const m: Making = {
            id: offerId(),
            them: { id: p.id, name: p.name },
            theirs: null,
            gives: [],
            takes: [],
            shelf: "mine",
            sending: false,
          };
          at.picking = false;
          at.making = m;
          sfx.open();
          h.render();
          void (async () => {
            const said = await askHolding(p.id);
            m.theirs = "ok" in said ? said.ok : said;
            if (at.making === m) h.render();
          })();
        },
      }),
    ];
  }

  return {
    panel: () => (at.making ? table(at.making) : at.picking ? picker() : board()),
    load,
    waiting: () => at.shown?.waitingIn.length ?? 0,
    atTable: () => at.making !== null,
    back() {
      if (at.making?.sending) return true;
      if (!at.making && !at.picking) return false;
      at.making = null;
      at.picking = false;
      sfx.close();
      h.render();
      return true;
    },
  };
}
