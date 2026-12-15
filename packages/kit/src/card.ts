import { givingBack, layer } from "./dialog.ts";
import { pressedTwice, unheld } from "./dom.ts";
import {
  type Action,
  actionSpend,
  deep,
  type Description,
  drawCard,
  type Entry,
  type Face,
  type Hands,
  type Mention,
  MIDDLE,
  phraseOf,
  type Ref,
  SAID,
  saidOf,
  showQuestion,
  thingOf,
} from "./face.ts";
import { followSize, placeFloating, placeSheet, putAt, sameBox, spotOf } from "./floating.ts";
import { drawInto } from "./into.ts";
import { fitHead, length, sheetScreen } from "./measure.ts";
import { beside, type Box, footed, type Keep, type Side } from "./place.ts";
import { longPress } from "./press.ts";
import { guardSheet } from "./repeat.ts";
import { type Release, scope } from "./scope.ts";

export type {
  Action,
  Block,
  Chip,
  Description,
  Entry,
  Line,
  Mention,
  Part,
  Ref,
  Row,
  Section,
  Setting,
  Stat,
  SumRow,
} from "./face.ts";
export { deep, partsOf, said, scrollCue } from "./face.ts";

export type Describe = (id: string) => Description | null;

export type Spot = Box;

export type Via = "mouse" | "touch" | "key";

export interface Open {
  readonly stack: readonly Ref[];
  /** The button that opened the current page. Leave it clear of the new controls. */
  readonly avoid?: Box | null;
  readonly pinned: boolean;
  readonly via: Via;
  readonly at: Spot | object;
  readonly from: object;
  readonly side: boolean;
  readonly preview: boolean;
  readonly glance?: boolean;
}

export type Watcher = (pointed: Ref | null, pinned: Ref | null) => void;

export interface View {
  render(open: Open | null, description: Description | null): void;
}

const kindOf = (ref: Ref): [string, string] => {
  const at = ref.indexOf(":");
  return at < 0 ? [ref, ""] : [ref.slice(0, at), ref.slice(at + 1)];
};

export const isSaid = (ref: Ref | null | undefined): boolean =>
  ref !== null && ref !== undefined && kindOf(ref)[0] === SAID;

const sameThing = (a: Ref | undefined, b: Ref | undefined): boolean => a === b || (isSaid(a) && isSaid(b));

export class Deck {
  readonly kinds = new Map<string, Describe>([[SAID, saidOf]]);
  readonly #faces = new Map<string, Describe>();
  open: Open | null = null;
  pointed: Ref | null = null;
  held = false;
  readonly view: View;
  readonly #watchers = new Set<Watcher>();
  #told: string = "|";
  #awaited: { from: object; pinned: boolean } | null = null;
  readonly #entries = scope().turns();

  constructor(view: View) {
    this.view = view;
  }

  register(kind: string, describe: Describe, face?: Describe): void {
    this.kinds.set(kind, describe);
    if (face) this.#faces.set(kind, face);
    else this.#faces.delete(kind);
  }

  /** The name and picture in a row. Following the link builds the full card, never its neighbours' cards. */
  face(ref: Ref): Description | null {
    const [kind, id] = kindOf(ref);
    return (this.#faces.get(kind) ?? this.kinds.get(kind))?.(id) ?? null;
  }

  describe(ref: Ref): Description | null {
    const [kind, id] = kindOf(ref);
    return this.kinds.get(kind)?.(id) ?? null;
  }

  shown(): Ref | null {
    return this.open?.stack.at(-1) ?? null;
  }

  pinned(): Ref | null {
    return this.open?.pinned ? this.shown() : null;
  }

  watch(fn: Watcher): () => void {
    this.#watchers.add(fn);
    fn(this.pointed, this.pinned());
    return () => this.#watchers.delete(fn);
  }

  #tell(): void {
    const now = `${this.pointed ?? ""}|${this.pinned() ?? ""}`;
    if (now === this.#told) return;
    this.#told = now;
    for (const fn of this.#watchers) fn(this.pointed, this.pinned());
  }

  #set(open: Open | null, description: Description | null): void {
    this.open = open;
    this.#entries(open?.pinned ? open.stack : null);
    this.view.render(open, description);
    this.#tell();
  }

  confirms(a: Action, redraw: () => void): boolean {
    const life = this.open?.pinned ? this.#entries(this.open.stack) : null;
    return !a.ask || (life !== null && pressedTwice(life, actionSpend(this.shown() ?? "", a), redraw));
  }

  #wait(d: Description, from: object, pinned: boolean, then: () => void): boolean {
    this.#awaited = null;
    if (!d.coming) return false;
    const mine = (this.#awaited = { from, pinned });
    const come = async (coming: Promise<unknown>): Promise<void> => {
      await coming;
      if (this.#awaited !== mine) return;
      this.#awaited = null;
      then();
    };
    void come(d.coming);
    return true;
  }

  waiting(): boolean {
    return this.#awaited !== null;
  }

  point(ref: Ref | null): void {
    this.pointed = ref;
    this.#tell();
  }

  #pass(ref: Ref, at: Spot | object, via: Via, from: object, side: boolean, glance: boolean): boolean {
    if (this.held || this.open?.pinned || this.#awaited?.pinned) return false;
    const d = this.describe(ref);
    if (!d) {
      if (this.open) this.#set(null, null);
      return false;
    }
    if (this.#wait(d, from, false, () => this.#pass(ref, at, via, from, side, glance))) return false;
    const o = this.open;
    const whole = o !== null && o.from === from && sameThing(o.stack.at(-1), ref) && !o.glance;
    this.#set(
      { stack: [ref], pinned: false, via, at, from, side, preview: false, glance: glance && !whole && deep(d) },
      d,
    );
    return true;
  }

  glance(ref: Ref, at: Spot | object, via: Via, from: object, side = false): boolean {
    return this.#pass(ref, at, via, from, side, true);
  }

  rest(ref: Ref, at: Spot | object, via: Via, from: object, side = false): boolean {
    return this.#pass(ref, at, via, from, side, false);
  }

  leave(from: object): void {
    if (this.#awaited?.from === from && !this.#awaited.pinned) this.#awaited = null;
    if (this.open && !this.open.pinned && this.open.from === from) this.#set(null, null);
  }

  press(ref: Ref, at: Spot | object, via: Via, from: object, side = false): boolean {
    if (this.held) return false;
    const o = this.open;
    if (o?.pinned && o.from === from && o.stack.length === 1 && sameThing(o.stack[0], ref)) {
      this.#set(null, null);
      return false;
    }
    return this.pin(ref, at, via, from, side);
  }

  pin(ref: Ref, at: Spot | object, via: Via, from: object, side = false): boolean {
    if (this.held) return false;
    const o = this.open;
    const d = this.describe(ref);
    if (!d) return false;
    if (this.#wait(d, from, true, () => this.pin(ref, at, via, from, side))) return true;
    if (o && !o.pinned && o.from === from && o.stack.at(-1) === ref && via !== "touch") {
      this.#set({ ...o, pinned: true, via, preview: false, glance: false }, d);
      return true;
    }
    this.#set({ stack: [ref], pinned: true, via, at, from, side, preview: false, glance: false }, d);
    return true;
  }

  follow(ref: Ref, avoid: Box | null = null): boolean {
    const o = this.open;
    if (!o || o.stack.at(-1) === ref) return false;
    const d = this.describe(ref);
    if (!d) return false;
    this.#set({ ...o, stack: [...o.stack, ref], avoid, pinned: true, preview: false, glance: false }, d);
    return true;
  }

  back(avoid: Box | null = null): boolean {
    const o = this.open;
    if (!o || o.stack.length < 2) return false;
    const stack = o.stack.slice(0, -1);
    const d = this.describe(stack.at(-1) ?? "");
    this.#set(d ? { ...o, stack, avoid } : null, d);
    return d !== null;
  }

  swap(ref: Ref): void {
    const o = this.open;
    const d = o ? this.describe(ref) : null;
    if (o && d) this.#set({ ...o, stack: [...o.stack.slice(0, -1), ref] }, d);
  }

  moveTo(from: object, at: Spot): boolean {
    if (!this.open || this.open.from !== from) return false;
    this.open = { ...this.open, at };
    return true;
  }

  preview(ref: Ref | null, at: Spot, from: object, side = false): void {
    const d = ref === null ? null : this.describe(ref);
    if (ref === null || !d) {
      if (this.open?.preview) this.#set(null, null);
      return;
    }
    this.#set({ stack: [ref], pinned: false, via: "mouse", at, from, side, preview: true, glance: false }, d);
  }

  close(from: object | null = null): void {
    if (from === null || this.#awaited?.from === from) this.#awaited = null;
    if (!this.open || (from !== null && this.open.from !== from)) return;
    this.#set(null, null);
  }

  hold(on: boolean): void {
    this.held = on;
    if (on) this.#awaited = null;
    if (this.open && (on ? !this.open.pinned : this.open.preview)) this.#set(null, null);
  }

  refresh(): void {
    const ref = this.shown();
    if (!this.open || ref === null) return;
    const d = this.describe(ref);
    if (!d) this.#set(null, null);
    else this.view.render(this.open, d);
  }
}

const CANVAS = { framed: false };
const REST_MS = 220;
const TIP_ID = "k-tip";
const CONTROLS = "button, a[href], input, select, textarea, summary";
const nothing: Release = () => undefined;

const page: {
  node: HTMLElement | null;
  drawn: Open | null;
  corner: { x: number; y: number } | null;
  side: Side | null;
  layer: (() => void) | null;
  peek: { node: HTMLElement; by: HTMLElement } | null;
  described: Element | null;
  via: Via;
  pointing: Ref | null;
  pointAt: Spot | null;
  pointWait: Release;
} = {
  node: null,
  drawn: null,
  corner: null,
  side: null,
  layer: null,
  peek: null,
  described: null,
  via: "mouse",
  pointing: null,
  pointAt: null,
  pointWait: nothing,
};
const live = scope();

const room = (): { w: number; h: number; floor: number; ceiling: number } => ({
  w: window.innerWidth,
  h: window.innerHeight,
  floor: length("--sheet-floor"),
  ceiling: length("--sheet-top"),
});

const unpin = (): void => {
  page.layer?.();
  page.layer = null;
};

function described(target: Element, on: boolean): void {
  const ids = (target.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id !== "" && id !== TIP_ID);
  if (on) ids.push(TIP_ID);
  if (ids.length > 0) target.setAttribute("aria-describedby", ids.join(" "));
  else target.removeAttribute("aria-describedby");
}

function describedBy(by: object | null): void {
  if (page.described) described(page.described, false);
  page.described = by !== null && by instanceof Element ? by : null;
  if (page.described) described(page.described, true);
}

const middleOf = (card: Element): HTMLElement | null => card.querySelector<HTMLElement>(MIDDLE);

/** How far a card and its middle are scrolled, kept while it is measured, placed or drawn again. */
type Scrolls = { readonly card: number; readonly middle: number };

const scrollsOf = (card: HTMLElement): Scrolls => ({ card: card.scrollTop, middle: middleOf(card)?.scrollTop ?? 0 });

function scrollBack(card: HTMLElement, s: Scrolls): void {
  card.scrollTop = s.card;
  const middle = middleOf(card);
  if (middle) middle.scrollTop = s.middle;
  cue(card);
}

function cue(card: HTMLElement): void {
  const m = middleOf(card);
  if (m) markScroll(m);
}

/** The middle says there is more below what shows (`more`, its foot fading), as a settings page does, and above (`scrolled`). */
export function markScroll(m: HTMLElement): void {
  // Measure before switching the cue. A layout read between the two changes
  // can hide it for a moment and clamp the last row one cue short of the end.
  const { scrollTop, clientHeight, scrollHeight } = m;
  // A sticky heading leaves with its section. Once the section is too
  // short to show that heading, don't leave half of it under the head.
  if ((scrollTop || m.classList.contains("scrolled")) && m.closest(".k-info.sheet")) {
    const edge = m.getBoundingClientRect().top;
    for (const label of m.querySelectorAll(".k-info-row > .k-label"))
      label.classList.toggle("past", label.getBoundingClientRect().top < edge - 0.5);
  }
  m.classList.toggle("more", scrollTop + clientHeight < scrollHeight - 2);
  m.classList.toggle("scrolled", scrollTop > 2);
}

/** Whether a card shows less than all it holds: its middle cut short, or the card itself where even its head and buttons do not fit. */
export const cut = (card: Element): boolean =>
  [card, middleOf(card)].some((n) => n !== null && n.scrollHeight - n.clientHeight > 1);

const LINE = 20;

/** A wheel over a card's head or buttons scrolls its middle: nothing under the card zooms or moves. */
function wheel(card: HTMLElement, e: WheelEvent): void {
  const m = middleOf(card);
  if (!m || (e.target instanceof Node && m.contains(e.target)) || m.scrollHeight <= m.clientHeight) return;
  e.preventDefault();
  m.scrollBy(0, e.deltaY * (e.deltaMode === 0 ? 1 : e.deltaMode === 1 ? LINE : m.clientHeight));
}

const heard = scope().turns();

function hear(card: HTMLElement | null): void {
  const own = heard(card);
  if (!card) return;
  own.on(card, "scroll", () => cue(card), { capture: true });
  own.on(card, "wheel", (e) => wheel(card, e), { passive: false });
}

function placeCard(card: HTMLElement, o: Open, how: "keep" | "follow" | "new"): boolean {
  const scrolled = scrollsOf(card);
  const middle = middleOf(card);
  // Try the fixed foot again when the screen grows.
  const tucked = middle?.querySelector(".k-info-acts");
  if (tucked) card.append(tucked);
  const placed = placeNow(card, o, how);
  // Keep at least one control, or a whole diagram, in view at a time.
  // When the foot takes that space, scroll the buttons with the contents.
  if (
    middle &&
    middle.scrollHeight > middle.clientHeight + 1 &&
    (card.classList.contains("sheet") || middle.querySelector(".from-top"))
  ) {
    cue(card);
    const actions = card.querySelector(".k-info-acts");
    if (actions) {
      const room = middle.clientHeight;
      // The first statement and its explanation belong together. In a short
      // sheet after Back the foot can otherwise leave just the first line.
      const first = middle.querySelector(":scope > .k-info-glance + .k-info-blocks > .together:first-child");
      const split = [...middle.querySelectorAll<HTMLElement>(".together")].some((block) =>
        block === first || block.classList.contains("from-top")
          ? block.getBoundingClientRect().bottom - middle.getBoundingClientRect().top + middle.scrollTop > room
          : block.offsetHeight > room,
      );
      if (room < 44 || split) middle.append(actions);
    }
  }
  scrollBack(card, scrolled);
  if (card.classList.contains("sheet")) guardSheet(card);
  return placed;
}

/** Leave the book and its surroundings clear when a card can stand beside them. */
const bookRoom = new WeakMap<Element, NonNullable<Keep["clear"]>>();
export function keepCardsBeside(book: Element, clear: Keep["clear"]): void {
  if (clear) bookRoom.set(book, clear);
  else bookRoom.delete(book);
}

function atLink(at: Open["at"]): Spot | null {
  const spot = spotOf(at);
  if (!spot || !(at instanceof Element)) return spot;
  for (let e: Element | null = at; e; e = e.parentElement) {
    const clear = bookRoom.get(e);
    const book = clear && spotOf(e);
    if (book) return { ...spot, keep: { partner: book, clear } };
  }
  return spot;
}

// A link vanishes when followed. Keep the next card off the press, including
// when a canvas follows its piece without measuring the card again.
function offPress(o: Open, origin: Spot | null): Spot | null {
  if (!o.avoid || !origin) return origin;
  // An Arm already protects its base as well as its sweep. Keep that
  // space with the other controls, giving the last press first claim.
  const { partner, clear } = origin.keep ?? {};
  const keep = { ...origin.keep, partner: o.avoid };
  if (partner) keep.clear = () => [...(clear?.() ?? []), partner];
  return { ...origin, keep };
}

function placeNow(card: HTMLElement, o: Open, how: "keep" | "follow" | "new"): boolean {
  const isSheet = card.classList.contains("sheet");
  const r0 = isSheet ? room() : { w: window.innerWidth, h: window.innerHeight, floor: 0, ceiling: 0 };
  const spot = offPress(o, isSheet ? spotOf(o.at) : atLink(o.at));
  card.style.maxHeight = "";
  const r = card.getBoundingClientRect();
  const size = { w: r.width, h: r.height };
  if (isSheet) {
    placeSheet(card, r.height, spot, r0);
    page.corner = null;
    return true;
  }
  Object.assign(measured, { size, room: r0 });
  return floatCard(card, o, how, spot);
}

function floatCard(card: HTMLElement, o: Open, how: "keep" | "follow" | "new", spot: Spot | null): boolean {
  const moving = CANVAS.framed && o.from === CANVAS;
  const mode = moving && !o.pinned && how === "keep" ? "follow" : how;
  return placeFloating(page, card, o, mode, spot, measured.size, measured.room, moving);
}
const measured = { size: { w: 0, h: 0 }, room: { w: 0, h: 0, floor: 0, ceiling: 0 } };

function unpeek(by: HTMLElement | null = null): void {
  if (!page.peek || (by && page.peek.by !== by)) return;
  page.peek.node.remove();
  described(page.peek.by, false);
  page.peek = null;
}

function peekAt(target: HTMLElement, ref: Ref): void {
  unpeek();
  const d = deck.describe(ref);
  if (!d) return;
  const line = d.glance ?? d.brief ?? "";
  const name = (target.textContent ?? "").includes(d.name) ? "" : d.name;
  if (!name && !line) return;
  const face = { pinned: false, sheet: false, glance: true, back: false, card: ref };
  const box = drawCard(line ? { name, glance: line } : { name }, face, hands);
  box.id = TIP_ID;
  box.classList.add("peek");
  document.body.append(box);
  const r = box.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  const p = beside({ w: r.width, h: r.height }, { x: t.left, y: t.top, w: t.width, h: t.height }, room());
  putAt(box, p.x, p.y, p.most, r.height);
  described(target, true);
  page.peek = { node: box, by: target };
}

const faceOf = (o: Open): Face => ({
  pinned: o.pinned,
  sheet: o.pinned && (o.via === "touch" || footed(o.at)) && sheetScreen(),
  glance: o.glance ?? false,
  back: o.stack.length > 1,
  card: o.stack.at(-1) ?? "",
});

const sameCard = (prev: Open | null, o: Open): prev is Open =>
  prev !== null && prev.from === o.from && sameThing(prev.stack[0], o.stack[0]) && prev.at === o.at;

const howPlaced = (prev: Open | null, o: Open): "keep" | "follow" | "new" =>
  !sameCard(prev, o) ? "new" : prev.glance && !o.glance ? "follow" : "keep";

const sameShown = (prev: Open | null, o: Open): boolean =>
  sameCard(prev, o) && prev.stack.length === o.stack.length && sameThing(prev.stack.at(-1), o.stack.at(-1));

function swapIn(was: HTMLElement | null, card: HTMLElement, again: boolean): HTMLElement {
  if (was && again) {
    drawInto(was, card);
    return was;
  }
  const focused = was?.contains(document.activeElement) ?? false;
  if (was) {
    was.before(card);
    was.remove();
  } else document.body.append(card);
  hear(card);
  if (focused && card.hasAttribute("tabindex")) card.focus({ preventScroll: true });
  return card;
}

function putAway(was: HTMLElement | null): void {
  watching(null);
  hear(null);
  was?.remove();
  page.corner = null;
  page.side = null;
  unpin();
}

const watching = followSize(
  () => measured.size,
  (card) => {
    if (deck.open) placeCard(card, deck.open, "follow");
  },
);

const observeOpen = (card: HTMLElement, from: object): void => watching(CANVAS.framed && from === CANVAS ? card : null);

const view: View = {
  render(o, d) {
    const was = page.node;
    const prev = page.drawn;
    page.drawn = o;
    page.node = null;
    unpeek();
    describedBy(null);
    if (!o || !d) return putAway(was);
    // Building the next card can move a live block (Clock or Shares)
    // out of the old one, collapsing the middle and resetting its scroll.
    const scrolled = was && sameShown(prev, o) ? scrollsOf(was) : null;
    const card = swapIn(was, drawCard(d, faceOf(o), hands), scrolled !== null);
    page.node = card;
    observeOpen(card, o.from);
    if (!placeCard(card, o, howPlaced(prev, o))) return deck.close();
    if (fitHead(card)) placeCard(card, o, "keep");
    if (scrolled !== null) scrollBack(card, scrolled);
    if (!o.pinned) {
      card.id = TIP_ID;
      describedBy(o.from);
    }
    const fresh = !(prev?.pinned && sameCard(prev, o));
    if (!o.pinned || fresh) unpin();
    if (!o.pinned) return;
    page.layer ??= layer(() => page.node, close);
    if (o.via === "key" && fresh) card.focus({ preventScroll: true });
  },
};

export const deck = new Deck(view);

const hands: Hands = {
  describe: (ref) => deck.face(ref),
  link: (target, ref, opts) => link(target, ref, opts),
  follow: (ref, from) => deck.follow(ref, spotOf(from)),
  act(a, b) {
    const redraw = () => {
      unpeek(b);
      if (b.isConnected) showQuestion(b, a, deck.shown() ?? "");
      else refresh(); // A live count or price replaced the card while it was waiting.
    };
    if (!deck.confirms(a, redraw)) return;
    a.on(b);
    if (a.ask !== undefined) deck.refresh();
  },
  back: () => {
    const from = page.node?.querySelector(".k-info-back");
    deck.back(from ? spotOf(from) : null);
  },
  close: () => deck.close(),
};

export const register = (kind: string, describe: Describe, face?: Describe): void =>
  deck.register(kind, describe, face);
export const face = (ref: Ref): Description | null => deck.face(ref);
export const describe = (ref: Ref): Description | null => deck.describe(ref);
export const watch = (fn: Watcher): (() => void) => deck.watch(fn);
export const hold = (on: boolean): void => deck.hold(on);
export const close = (from: object | null = null): void => deck.close(from);
export const back = (): boolean => deck.back();
export const refresh: () => void = unheld(() => deck.refresh());
export const shown = (): { ref: Ref; pinned: boolean } | null => {
  const ref = deck.shown();
  return ref === null || !deck.open ? null : { ref, pinned: deck.open.pinned };
};
export const onCard = (target: EventTarget | null): boolean =>
  target instanceof Node && (page.node?.contains(target) ?? false);
export const lastVia = (): Via => page.via;
export const thing = (
  ref: Ref,
  opts: Omit<Entry, "ref" | "from" | "locked"> & { readonly bare?: boolean } = {},
): HTMLElement => thingOf(hands, ref, opts);

/** Link the names used in a sentence without adding a list of the names it didn't use. */
export const mentions = (text: string, named: readonly Mention[]): (string | HTMLElement)[] =>
  phraseOf(hands, text, named).drawn;

export interface LinkOpts {
  readonly acts?: boolean;
  readonly side?: boolean;
  readonly tip?: boolean;
}

function pressable(target: HTMLElement, ref: Ref): void {
  if (target.matches(CONTROLS)) return;
  if (!target.hasAttribute("role")) target.setAttribute("role", "button");
  if (!target.hasAttribute("tabindex")) target.tabIndex = 0;
  if (!target.textContent?.trim() && !target.hasAttribute("aria-label"))
    target.setAttribute("aria-label", deck.face(ref)?.name ?? ref);
}

export function link(target: HTMLElement, ref: Ref | (() => Ref), opts: LinkOpts = {}): void {
  const now = typeof ref === "function" ? ref : (): Ref => ref;
  if (opts.tip) target.dataset.tip = "";
  else target.dataset.ref = now();
  target.classList.add("k-link");
  pressable(target, now());
  const { acts = false, side = false, tip = false } = opts;
  const own = scope();
  const inCard = (): boolean => page.node?.contains(target) ?? false;
  const owns = (e: Event): boolean => (e.target instanceof Element ? e.target.closest(".k-link") : target) === target;
  const told = (r: Ref | null): void => {
    if (!tip && (r !== null || deck.pointed === now())) deck.point(r);
  };
  let rested = nothing;
  const later = (): void => {
    rested();
    rested = own.after(
      REST_MS,
      () => {
        if (target.isConnected && target.matches(":hover")) deck.rest(now(), target, "mouse", target, side);
      },
      "card hover",
    );
  };
  own.on(target, "pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    told(now());
    if (inCard()) return peekAt(target, now());
    deck.glance(now(), target, "mouse", target, side);
    later();
  });
  own.on(target, "pointerleave", (e) => {
    rested();
    unpeek(target);
    if (e.pointerType === "mouse") told(null);
    deck.leave(target);
  });
  own.on(target, "focus", () => {
    if (!target.matches(":focus-visible") || givingBack()) return;
    if (inCard()) return peekAt(target, now());
    told(now());
    deck.rest(now(), target, "key", target, side);
  });
  own.on(target, "blur", () => {
    unpeek(target);
    told(null);
    deck.leave(target);
  });
  own.on(target, "keydown", (e) => {
    if (acts || !owns(e) || !(e.key === "Enter" || (e.key === " " && !target.matches(CONTROLS)))) return;
    e.preventDefault();
    if (inCard()) deck.follow(now());
    else deck.press(now(), target, "key", target, side);
  });
  own.on(target, "pointerdown", () => rested());
  const asked = longPress(own, target, {
    starts: (e) => e.pointerType !== "mouse" && acts && owns(e),
    asked: () => (inCard() ? deck.follow(now()) : deck.press(now(), target, "touch", target, side)),
  });
  own.on(
    target,
    "click",
    (e) => {
      if (!owns(e)) return;
      if (asked(e)) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (acts) {
        if (!inCard() && e.detail > 0) deck.leave(target);
        return;
      }
      e.stopPropagation();
      if (inCard()) {
        e.preventDefault();
        unpeek(target);
        deck.follow(now(), e.detail ? spotOf(target) : null);
        return;
      }
      const via: Via = e.detail === 0 ? "key" : page.via;
      if (!deck.press(now(), target, via, target, side) && via === "mouse") later();
    },
    { capture: true },
  );
}

export function point(ref: Ref | null, x: number, y: number, w = 0, h = 0, keep?: Keep): void {
  if (ref === page.pointing) {
    const a = page.pointAt;
    if (ref === null || sameBox(a, x, y, w, h)) return;
    page.pointAt = { x, y, w, h, ...(keep && { keep }) };
    if (!deck.open?.pinned && deck.shown() === ref) moveCard(CANVAS, page.pointAt);
    return;
  }
  const spot = { x, y, w, h, ...(keep && { keep }) };
  const was = page.pointing;
  page.pointing = ref;
  page.pointWait();
  if (!CANVAS.framed || ref === null) deck.leave(CANVAS);
  if (ref !== null) deck.point(ref);
  else if (deck.pointed === was) deck.point(null);
  page.pointAt = ref === null ? null : spot;
  if (ref === null) return;
  deck.glance(ref, spot, "mouse", CANVAS);
  page.pointWait = live.after(
    REST_MS,
    () => {
      if (page.pointing === ref) deck.rest(ref, page.pointAt ?? spot, "mouse", CANVAS);
    },
    "card hover",
  );
}

export function pick(ref: Ref | null, x: number, y: number, w = 0, h = 0, keep?: Keep): boolean {
  page.pointWait();
  if (ref !== null) return deck.press(ref, { x, y, w, h, ...(keep && { keep }) }, page.via, CANVAS);
  deck.close(CANVAS);
  return false;
}

export function show(ref: Ref | null, x = 0, y = 0, w = 0, h = 0, side = false): void {
  deck.preview(ref, { x, y, w, h }, CANVAS, side);
}

export const canvasCard: object = CANVAS;

export function surface(target: Pick<HTMLElement, "dataset">, framed = false): void {
  CANVAS.framed = framed;
  target.dataset.cards = "";
}

export function settle(): void {
  const o = deck.open;
  const node = page.node;
  if (!o || !node) return;
  if (o.at instanceof Element && !o.at.isConnected) {
    if (!o.pinned) deck.close();
    return;
  }
  if (!node.classList.toggle("sheet", faceOf(o).sheet) && o.pinned && o.stack.length > 1) return;
  placeCard(node, o, "follow");
}

export function moveCard(from: object, spot: Spot): void {
  if (!deck.moveTo(from, spot) || !page.node || !deck.open) return;
  page.drawn = deck.open;
  if (CANVAS.framed && from === CANVAS && !page.node.classList.contains("sheet"))
    floatCard(page.node, deck.open, "follow", offPress(deck.open, spot));
  else if (!placeCard(page.node, deck.open, "follow")) deck.close();
}

export const pinnedBeside = (ref: Ref): boolean =>
  deck.open?.stack[0] === ref &&
  deck.open.pinned &&
  deck.open.from === CANVAS &&
  (!page.node?.matches(".sheet") || spotOf(deck.open.at)?.keep?.partner !== undefined);

function sweep(on: EventTarget | null): void {
  if (page.peek && !page.peek.by.isConnected) unpeek();
  const o = deck.open;
  if (!o || o.pinned || !(o.from instanceof Element)) return;
  if (!o.from.isConnected || (o.via !== "key" && on instanceof Node && !o.from.contains(on))) deck.close(o.from);
}

if (typeof window !== "undefined") {
  live.on(
    window,
    "pointerdown",
    (e) => {
      page.via = e.pointerType === "mouse" ? "mouse" : "touch";
      if (!deck.open && !deck.waiting()) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t && page.node?.contains(t)) return;
      const from = deck.open?.from;
      if (t && from instanceof Element && from.contains(t)) return;
      if (t?.closest("[data-ref], [data-cards]")) return;
      deck.close();
    },
    { capture: true },
  );
  live.on(window, "keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || (!deck.open && !deck.waiting())) return;
    if (!isSaid(deck.shown())) e.preventDefault();
    deck.close();
  });
  live.on(window, "resize", settle);
  live.on(document.fonts, "loadingdone", settle);
  live.on(
    window,
    "pointerover",
    (e) => {
      if (e.pointerType === "mouse") sweep(e.target);
    },
    { capture: true },
  );
  live.observe(document.documentElement, { childList: true, subtree: true }, () => sweep(null));
}
