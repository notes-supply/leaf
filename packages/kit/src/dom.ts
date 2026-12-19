import { whole } from "@sequoia-leaf/core";

import { CONTROLS, heldAgain, pressesButtons, pressKeysHeld, stillHeld } from "./keys.ts";
import { guardPresses, QUIET_MS, quietLeft, readQuestion } from "./repeat.ts";
import { type Release, type Scope, scope } from "./scope.ts";
import { makeCanvas, must } from "./util.ts";

const page = scope();
const guarded = typeof document !== "undefined" && document.body?.hasAttribute("data-guard-presses");

const owed = new Set<() => void>();
let held = false;

// Replacing a button before release can swallow the click or send it to a new
// button that never saw the press. Wait for the click before redrawing it.
export function pressHeld(down: Pick<PointerEvent, "pointerType" | "target"> | null): void {
  // A touch on the yard itself must still let the hand follow the finger.
  held =
    down !== null &&
    (down.pointerType === "mouse" || (down.target instanceof Element && !!down.target.closest(CONTROLS)));
  if (held || owed.size === 0) return;
  page.after(
    0,
    () => {
      if (held) return; // A new press began before this draw. Its lift will drain the queue.
      const due = [...owed];
      owed.clear();
      for (const fn of due) fn();
    },
    "press release",
  );
}

export const unheld =
  (fn: () => void): (() => void) =>
  () => {
    if (held) owed.add(fn);
    else fn();
  };

export function when(key: () => string, draw: () => void): () => void {
  let last: string | null = null;
  return () => {
    if (last !== null && held) return;
    const k = key();
    if (k === last) return;
    last = k;
    draw();
  };
}

type Child = Node | string | number | null | undefined | false;
type Props = Readonly<Record<string, string | number | boolean | ((e: Event) => void) | null | undefined>>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  classes = "",
  props: Props = {},
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (classes) node.className = classes;
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === "function") node.addEventListener(k.replace(/^on/, "").toLowerCase(), v);
    else if (k === "text") node.textContent = String(v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  add(node, ...kids);
  return node;
}

export function add(parent: Node, ...kids: Child[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    parent.appendChild(typeof k === "object" ? k : document.createTextNode(String(k)));
  }
}

export type IconName =
  | "leaf"
  | "coin"
  | "acorn"
  | "acorn-sm"
  | "close"
  | "back"
  | "sound"
  | "mute"
  | "check"
  | "lock"
  | "star"
  | "heart"
  | "gear"
  | "play"
  | "hammer"
  | "mail"
  | "gift"
  | "turn"
  | "tray"
  | "home"
  | "paw"
  | "visit"
  | "more"
  | "up"
  | "down"
  | "fold"
  | "show"
  | "hide"
  | "wave"
  | "cheer"
  | "laugh";

export function icon(name: IconName, scale = 1): HTMLElement {
  const i = el("i", `k-i k-i-${name}`);
  if (scale !== 1) i.style.setProperty("--s", String(scale));
  return i;
}

export function amount(kind: "leaf" | "coin", n: number | string): HTMLElement {
  return el("span", kind === "leaf" ? "k-cur leaf" : "k-cur", {}, icon(kind), typeof n === "number" ? whole(n) : n);
}

export function shown(c: HTMLCanvasElement, scale = 1): HTMLCanvasElement {
  c.classList.add("k-px");
  c.style.width = `calc(var(--u) * ${c.width * scale})`;
  c.style.height = `calc(var(--u) * ${c.height * scale})`;
  return c;
}

export function keepingFocus(node: HTMLElement, draw: () => void, elsewhere: () => void = () => undefined): void {
  const at = document.activeElement;
  const inside = at instanceof HTMLElement && node.contains(at);
  const kept = inside ? at.closest<HTMLElement>("[data-keep]")?.dataset.keep : undefined;
  draw();
  if (!inside) return;
  const again = [...node.querySelectorAll<HTMLElement>("[data-keep]")].find((e) => e.dataset.keep === kept);
  if (kept !== undefined && again) again.focus({ preventScroll: true });
  else elsewhere();
}

export const $ = (id: string): HTMLElement => must(document.getElementById(id), id);

export function pic(src: HTMLCanvasElement, scale = 1): HTMLCanvasElement {
  const { c, g } = makeCanvas(src.width, src.height);
  g.drawImage(src, 0, 0);
  return shown(c, scale);
}

export function replay(node: HTMLElement, cls: string): void {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

export interface Spend {
  readonly on: string;
  readonly price: number;
}

const spendKey = (s: Spend): string => `${s.on}|${s.price}`;

type Lands = "asking" | "taps";

interface Asked {
  readonly key: string;
  readonly since: number;
  readonly at: number;
  readonly lands: Lands;
  readonly within: Scope;
  readonly wait: Scope;
  readonly redraw: () => void;
  readonly keys: ReadonlyMap<string, number>;
}

const QUESTION = "k-question";

const onPage = (): boolean => typeof Element !== "undefined";

const seen = (q: Element): boolean =>
  q.isConnected &&
  (typeof q.checkVisibility === "function"
    ? q.checkVisibility({ visibilityProperty: true })
    : q.getClientRects().length > 0);

export type Heard =
  | { readonly is: "down"; readonly on: EventTarget | null }
  | { readonly is: "key"; readonly key: Pick<KeyboardEvent, "code" | "repeat" | "target"> }
  | { readonly is: "click"; readonly on: EventTarget | null }
  | { readonly is: "up" }
  | { readonly is: "cancel" };

const MOVES_ONLY = /^(?:Tab|Shift|Control|Alt|Meta|OS|CapsLock|NumLock|ScrollLock|Fn)/;

const clickOf = (pressed: EventTarget | null, on: EventTarget | null): boolean =>
  !onPage() ||
  (pressed instanceof Element &&
    on instanceof Element &&
    (pressed === on || pressed.contains(on) || on.contains(pressed)));

// A spend is confirmed only by the very next press, and once any other press is over, it is drawn as it was.
class Asking {
  #presses = 0;
  #on: EventTarget | null = null;
  #clicked = true;
  #asked: Asked | null = null;
  readonly #showing = new WeakMap<Element, string>();
  #again: { readonly key: string; drawn: Element | null } | null = null;

  heard(h: Heard): void {
    if (h.is === "down") this.#press(h.on);
    else if (h.is === "key") {
      if (!MOVES_ONLY.test(h.key.code) && !heldAgain(h.key))
        this.#press(pressesButtons(h.key.code) ? h.key.target : null);
    } else if (h.is === "cancel") {
      [this.#on, this.#clicked] = [null, true];
      this.#over();
    } else if (h.is === "click") {
      if (!this.#clicked && clickOf(this.#on, h.on)) {
        this.#clicked = true;
        this.#on = h.on;
      } else if (pressKeysHeld().size === 0) {
        this.#press(h.on);
        this.#clicked = true;
        this.#over();
      }
    } else this.#over();
  }

  #press(on: EventTarget | null): void {
    this.#presses++;
    this.#on = on;
    this.#clicked = false;
  }

  #over(): void {
    page.after(
      0,
      () => {
        const was = this.#asked;
        if (was && was.at < this.#presses && !this.#landed(was, this.#on)) this.unask();
      },
      "confirm",
    );
  }

  asking(key: string): boolean {
    return this.#asked?.key === key;
  }

  tooSoon(on: EventTarget | null): boolean {
    const a = this.#asked;
    return !!a && quietLeft(a.since) > 0 && this.#landed(a, on);
  }

  drawn(key: string, q: Element, on: boolean): void {
    if (on) this.#showing.set(q, key);
    const a = this.#asked;
    if (guarded && on && a?.key === key) {
      // The label is made before its button. Read its owner once the draw finishes.
      queueMicrotask(() => {
        const b = q.closest<HTMLElement>(CONTROLS);
        if (b && this.#asked === a) readQuestion(b, a.since, a.wait);
      });
    }
    if (this.#again?.key === key) this.#again.drawn = q;
  }

  #shows(control: Element, key: string): boolean {
    return [...control.querySelectorAll(`.${QUESTION}`)].some((q) => this.#showing.get(q) === key && seen(q));
  }

  #landed(ask: Asked, on: EventTarget | null): boolean {
    if (!onPage()) return true;
    if (!(on instanceof Element)) return false;
    const control = on.closest(CONTROLS);
    return control === null ? ask.lands === "taps" : this.#shows(control, ask.key);
  }

  pressed(life: Scope, spend: Spend, redraw: () => void, lands: Lands): boolean {
    if (life.closed) return false;
    const key = spendKey(spend);
    const was = this.#asked;
    if (was?.key === key && was.at === this.#presses) return false;
    if (was !== null && this.#second(was, key, life)) {
      if (stillHeld(was.keys)) return false;
      this.#asked = null;
      was.wait.close();
      return true;
    }
    this.#asked = null;
    was?.wait.close();
    this.#ask(key, life, redraw, lands);
    if (was && was.redraw !== redraw) was.redraw();
    const keyed = onPage() && document.activeElement instanceof HTMLButtonElement;
    redraw();
    if (keyed) document.querySelector<HTMLElement>(".k-btn.asking")?.focus();
    return false;
  }

  #second(was: Asked, key: string, life: Scope): boolean {
    return was.key === key && was.within === life && was.at === this.#presses - 1 && this.#landed(was, this.#on);
  }

  #ask(key: string, life: Scope, redraw: () => void, lands: Lands): void {
    const wait = life.child();
    const asked: Asked = {
      key,
      since: performance.now(),
      at: this.#presses,
      lands,
      within: life,
      wait,
      redraw,
      keys: pressKeysHeld(),
    };
    this.#asked = asked;
    wait.after(4000, () => this.unask(), "confirm");
    wait.hold(() => {
      if (this.#asked === asked) this.#asked = null;
    });
  }

  unask(): void {
    const was = this.#asked;
    if (!was) return;
    this.#asked = null;
    was.wait.close();
    const at = onPage() ? document.activeElement : null;
    this.#again = at && this.#shows(at, was.key) ? { key: was.key, drawn: null } : null;
    was.redraw();
    const now = this.#again?.drawn;
    this.#again = null;
    if (at && now && !at.isConnected && now.isConnected)
      now.closest<HTMLElement>(CONTROLS)?.focus({ preventScroll: true });
  }
}

const asks = new Asking();

export const heard = (h: Heard): void => asks.heard(h);

export const asking = (spend: Spend): boolean => asks.asking(spendKey(spend));

export function asksAgain(spend: Spend, label: readonly Child[], question: string): HTMLElement {
  const key = spendKey(spend);
  const on = asks.asking(key);
  const q = el("span", on ? QUESTION : `${QUESTION} hid`, {}, question);
  asks.drawn(key, q, on);
  return el("span", "k-asks", {}, el("span", on ? "hid" : "", {}, ...label), q);
}

export const pressedTwice = (life: Scope, spend: Spend, redraw: () => void): boolean =>
  asks.pressed(life, spend, redraw, "asking");

export const tappedTwice = (life: Scope, spend: Spend, redraw: () => void): boolean =>
  asks.pressed(life, spend, redraw, "taps");

export const unask = (): void => asks.unask();

export function listenPresses(life: Scope, win: EventTarget): void {
  const first = { capture: true };
  let awaitingClick: Release | undefined;
  const hold = (down: PointerEvent | null) => {
    awaitingClick?.();
    awaitingClick = undefined;
    pressHeld(down);
  };
  life.on(
    win,
    "pointerdown",
    (e) => {
      hold(e);
      heard({ is: "down", on: e.target });
    },
    first,
  );
  life.on(win, "keydown", (key) => heard({ is: "key", key }), first);
  life.on(
    win,
    "click",
    (e) => {
      if (awaitingClick) hold(null);
      heard({ is: "click", on: e.target });
    },
    first,
  );
  life.on(
    win,
    "pointerup",
    (e) => {
      if (held && e.pointerType === "touch") {
        awaitingClick?.();
        awaitingClick = life.after(QUIET_MS, () => hold(null), "press release");
      } else hold(null);
      heard({ is: "up" });
    },
    first,
  );
  life.on(
    win,
    "pointercancel",
    () => {
      hold(null);
      heard({ is: "cancel" });
    },
    first,
  );
  life.on(win, "keyup", () => heard({ is: "up" }), first);
  life.on(win, "blur", () => {
    hold(null);
    heard({ is: "up" });
    unask();
  });
}

if (typeof window !== "undefined") {
  if (guarded) guardPresses(page, window, (on) => asks.tooSoon(on));
  page.on(document, "dragstart", (e) => e.preventDefault());
  page.on(document, "contextmenu", (e) => {
    if (e.target instanceof HTMLCanvasElement || e.target instanceof HTMLImageElement) e.preventDefault();
  });
  listenPresses(page, window);
  page.on(document, "visibilitychange", () => {
    if (document.hidden) unask();
  });
}

let region: HTMLElement | null = null;

export function say(text: string): void {
  if (!region?.isConnected) region = document.body.appendChild(el("div", "k-said", { role: "status" }));
  const to = region;
  to.textContent = "";
  page.after(
    50,
    () => {
      to.textContent = text;
    },
    "announce",
  );
}

export function unit(): number {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--u"));
  return v > 0 ? v : 2;
}

const stiller =
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
export const lessMotion = (): boolean => stiller?.matches === true;
