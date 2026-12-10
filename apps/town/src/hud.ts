import { $, add, el, icon as glyph, pic, replay, shown, when } from "@sequoia-leaf/kit/dom.ts";
import { folkName } from "@sequoia-leaf/kit/mark.ts";
import type { Currency } from "@sequoia-leaf/kit/purse.ts";
import { type PurseBar, purseBar } from "@sequoia-leaf/kit/pursebar.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip, tipOff } from "@sequoia-leaf/kit/tip.ts";
import { pick, type Pt } from "@sequoia-leaf/kit/util.ts";
import { DOING, type Doing } from "@sequoia-leaf/town/folk.ts";

import { hop, say } from "./actors.ts";
import { faceFor, facesCame, flushOutsideDoor } from "./faces.ts";
import { type Actor, after, G, hooks, show, watch } from "./game.ts";
import type { Count, Me, Tone } from "./guild.ts";
import { span } from "./letter.ts";

export { $, pic, when };

export type Kid = Node | string | null;

export function faceOf(a: Actor, scale = 1): HTMLCanvasElement | null {
  if (a.folk) return pic(a.folk.art.face, Math.max(1, scale / 2));
  return a.body ? pic(a.body.face, scale) : null;
}

export function nameOf(a: Actor, classes = ""): HTMLElement {
  return a.folk ? folkName(a.who.name, classes) : el("span", classes, { text: a.who.name });
}

export function slot(inside: Node | null, size = 20): HTMLElement {
  const s = el("div", "k-slot");
  s.style.width = `calc(var(--u) * ${size})`;
  s.style.height = s.style.width;
  s.style.flex = "none";
  add(s, inside);
  return s;
}

export function button(cls: string, kids: readonly Kid[], on: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const b = el("button", `k-btn ${cls}`, { type: "button" }, ...kids);
  b.addEventListener("click", () => {
    on(b);
  });
  return b;
}

export function sheet(title: string, rows: readonly Count[]): HTMLElement {
  return el(
    "div",
    "k-info-stats listed",
    {},
    el("div", "k-info-over", { text: title }),
    ...rows.map(([label, value]) =>
      el("span", "k-info-stat", {}, el("span", "k-label", { text: label }), el("b", "", { text: value })),
    ),
  );
}

export function levelBar(me: Pick<Me, "level" | "xp" | "next">): HTMLElement[] {
  const fill = el("i");
  fill.style.setProperty("--v", `${Math.min(100, (me.xp / me.next) * 100)}%`);
  return [
    el(
      "div",
      "k-row",
      {},
      el("span", "k-grow", { text: `Level ${me.level}` }),
      el("span", "k-dim", { text: `${whole(me.xp)} / ${whole(me.next)} XP` }),
    ),
    el("div", "k-bar", {}, fill),
  ];
}

export const centre = (node: Element): Pt => {
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

let purse: PurseBar | null = null;

export const purseAt = (kind: Currency): Pt => purse?.at(kind) ?? { x: 30, y: 30 };

const waiting: (readonly [string, Tone])[] = [];
const feedState: { life: Scope | null } = { life: null };
let quiet = false;

export function feed(text: string, tone: Tone = "gold"): void {
  if (quiet) {
    waiting.push([text, tone]);
    while (waiting.length > 3) waiting.shift();
    return;
  }
  const f = $("feed");
  const row = el("div", tone === "gold" ? "k-toast" : `k-toast ${tone}`, { text });
  f.append(row);
  while (f.children.length > 3) f.firstElementChild?.remove();
  feedState.life ??= scope();
  const life = feedState.life;
  life.after(11000, () => {
    row.classList.add("gone");
  });
  life.after(12000, () => {
    row.remove();
  });
}

export function hush(on: boolean): void {
  quiet = on;
  document.body.classList.toggle("inside", on);
  if (on) {
    tipOff();
    return;
  }
  flushOutsideDoor();
  refresh?.();
  for (const [text, tone] of waiting.splice(0)) feed(text, tone);
}

interface DockEntry {
  id: string;
  name: string;
  about?: string | undefined;
  art: HTMLCanvasElement;
  press: () => void;
}

const dockButtons = new Map<string, HTMLElement>();
// What stays at the end of every dock, whatever place's dock it is (the chat button), or nothing.
const dockEnd: { node: HTMLElement | null } = { node: null };

export function setDockEnd(node: HTMLElement | null): void {
  if (dockEnd.node === node) return;
  dockEnd.node?.remove();
  dockEnd.node = node;
  const dock = $("dock");
  if (node) dock.append(node);
  dock.style.setProperty("--n", String(Math.max(1, dockButtons.size + (node ? 1 : 0))));
}

export function setDock(entries: readonly DockEntry[]): void {
  const dock = $("dock");
  dock.replaceChildren();
  dockButtons.clear();
  dock.style.setProperty("--n", String(Math.max(1, entries.length + (dockEnd.node ? 1 : 0))));
  for (const e of entries) {
    const b = el("button", "k-slot", { type: "button", "aria-label": e.name }, shown(e.art, 1));
    b.addEventListener("click", e.press);
    tip(b, e.name, e.about);
    dockButtons.set(e.id, b);
    dock.append(b);
  }
  if (dockEnd.node) dock.append(dockEnd.node);
  litFor = null;
}

export const dockAt = (id: string): Pt => centre(dockButtons.get(id) ?? $("dock"));
export const docked = (id: string): boolean => dockButtons.has(id);

function markDock(): void {
  for (const [id, b] of dockButtons) {
    const lit = G.panel === id || show.guide?.place === id || (G.panel === null && G.near === id);
    b.classList.toggle("lit", lit);
    if (lit) b.setAttribute("aria-current", "true");
    else b.removeAttribute("aria-current");
  }
  document.body.classList.toggle("panel-open", G.panel !== null);
}

export interface PanelSpec {
  id: string;
  title: string;
  art: Node | null;
  build: (body: HTMLElement, life: Scope) => (() => void) | null;
}

let refresh: (() => void) | null = null;
let onShut: (() => void) | null = null;
let opener: HTMLElement | null = null;

export function openPanel(spec: PanelSpec): void {
  if (G.panel === spec.id) return;
  const p = $("panel");
  const from = document.activeElement;
  const inside = from !== null && p.contains(from);
  const control = from instanceof HTMLElement && from !== document.body && !inside ? from : null;
  closeCard();
  hooks.closeGuide();
  tipOff();
  onShut?.();
  const life = scope();
  onShut = () => life.close();
  G.panel = spec.id;
  p.dataset.panel = spec.id;
  p.hidden = true;
  dirtyCovered();
  p.replaceChildren();
  const x = el(
    "button",
    "k-btn wood icon sm",
    { type: "button", "aria-label": "Close", onclick: closePanel },
    glyph("close"),
  );
  p.append(el("header", "k-head", {}, spec.art, el("h2", "k-title", { id: "panel-title", text: spec.title }), x));
  const body = el("div", "k-body k-scroll");
  p.append(body);
  refresh = spec.build(body, life);
  refresh?.();
  p.hidden = false;
  dirtyCovered();
  replay(p, "slide");
  sfx.open();
  markDock();
  opener = control ?? (inside ? opener : null);
  const first = body.querySelector<HTMLElement>(".k-btn.wide[data-first]");
  if (first) first.focus({ preventScroll: true });
  else if (control || inside) p.focus({ preventScroll: true });
}

export function closePanel(): void {
  if (!G.panel) return;
  G.panel = null;
  const p = $("panel");
  const back = p.contains(document.activeElement) || document.activeElement === document.body ? opener : null;
  opener = null;
  p.hidden = true;
  dirtyCovered();
  p.replaceChildren();
  if (back?.isConnected) back.focus({ preventScroll: true });
  refresh = null;
  const shut = onShut;
  onShut = null;
  shut?.();
  tipOff();
  sfx.close();
  markDock();
}

const coverCache: { dirty: boolean; box: { top: number; left: number; under: boolean } | null } = {
  dirty: true,
  box: null,
};

export function dirtyCovered(): void {
  coverCache.dirty = true;
}

export function covered(): { top: number; left: number; under: boolean } | null {
  const tray = $("tray");
  const guide = document.getElementById("guide");
  if (!G.panel && tray.hidden && (guide === null || guide.hidden)) {
    coverCache.box = null;
    coverCache.dirty = false;
    return null;
  }
  if (!coverCache.dirty) return coverCache.box;
  coverCache.dirty = false;
  const node = G.panel ? $("panel") : !tray.hidden ? tray : guide;
  if (!node) return null;
  const box = node.getBoundingClientRect();
  const high = node === guide && box.bottom < window.innerHeight / 2;
  coverCache.box = high ? null : { top: box.top, left: box.left, under: !G.panel || box.width > innerWidth * 0.7 };
  return coverCache.box;
}

export function refreshPanel(): void {
  refresh?.();
}

let cardUntil = 0;
let doingEl: HTMLElement | null = null;
let doingOf: (() => string) | null = null;

function keep(): void {
  cardUntil = performance.now() + 7000;
}

export function closeCard(): boolean {
  if (!show.card) return false;
  show.card = null;
  $("card").hidden = true;
  return true;
}

const doingLine = (a: Actor): string => {
  const d: Doing = a.doing === "table" || a.doing === "home" || a.doing === "grove" ? "walk" : a.doing;
  return DOING[d];
};

export function showCard(a: Actor, doing: (() => string) | null = null, waveTo: (() => void) | null = null): void {
  const c = $("card");
  c.hidden = true;
  c.replaceChildren();
  const x = el(
    "button",
    "k-btn wood icon sm",
    { type: "button", "aria-label": "Close", onclick: closeCard },
    glyph("close"),
  );
  doingEl = el("div", "k-dim");
  doingOf = doing;
  const f = a.folk;
  if (!f) {
    doingEl = doing ? el("div", "k-dim") : null;
    const asleep = a.dozing;
    c.append(
      el(
        "div",
        "k-row top",
        {},
        slot(faceOf(a, 3), 28),
        el(
          "div",
          "k-grow",
          {},
          el("div", "k-title k-member", { text: a.who.name }),
          a.who.rank ? el("div", "k-dim", { text: a.who.rank }) : null,
          doingEl,
          asleep === null
            ? null
            : el("div", "k-dim", { text: `Left ${span(Math.max(0, (Date.now() - asleep) / 60000))} ago.` }),
        ),
        x,
      ),
    );
    if (waveTo)
      c.append(
        el(
          "div",
          "k-row",
          {},
          button("sm", ["Wave"], () => {
            keep();
            waveTo();
          }),
        ),
      );
    show.card = a;
    keep();
    c.hidden = false;
    replay(c, "k-rise");
    return;
  }
  const job = f.t.job;
  const wave = button("sm", ["Wave"], () => {
    keep();
    const p = G.player;
    if (p) {
      say(p, "o/", 1.4);
      hop(p);
    }
    after(0.45, () => {
      hop(a, 2);
      say(a, pick(f.t.waves, Math.random()), 2);
    });
  });
  const other =
    job === "counter"
      ? button("wood sm", ["Treasury"], () => {
          hooks.visit("treasury");
        })
      : typeof job === "object"
        ? button("wood sm", ["Stall"], () => {
            G.stall = job.stall;
            hooks.visit("market");
          })
        : button("wood sm", ["Cheer"], () => {
            keep();
            sfx.cheer();
            if (G.player) hop(G.player, 2);
            after(0.3, () => {
              hop(a, 3);
              say(a, pick(f.t.cheers, Math.random()), 2);
            });
          });
  c.append(
    el(
      "div",
      "k-row top",
      {},
      slot(faceOf(a, 3), 28),
      el("div", "k-grow", {}, folkName(a.who.name, "k-title"), el("div", "k-dim", { text: f.t.what })),
      x,
    ),
    doingEl,
    el("div", "k-row", {}, wave, other),
  );
  show.card = a;
  keep();
  c.hidden = false;
  replay(c, "k-rise");
}

let faceButton: HTMLElement | null = null;
let faceDoes: () => void = () => undefined;
let hammer: HTMLButtonElement | null = null;
let hammerDoes: (() => void) | null = null;

export function refreshFace(): void {
  const f = G.player?.body?.face;
  if (faceButton && f) faceButton.replaceChildren(pic(f, 1.5));
}

export function setFace(does: () => void): void {
  faceDoes = does;
}

export function setHammer(does: (() => void) | null, on = false): void {
  hammerDoes = does;
  if (!hammer) return;
  hammer.hidden = does === null;
  hammer.classList.toggle("wood", !on);
  hammer.setAttribute("aria-pressed", on ? "true" : "false");
}

export function setHammerNew(n: number): void {
  hammer?.replaceChildren(glyph("hammer"), ...(n > 0 ? [el("span", "k-chip lit", { text: n })] : []));
}

export const hammerAt = (): Pt => centre(hammer ?? $("corner"));

let strip: (() => void) | null = null;

export function wayButton(picture: "home" | "back", name: string, does: () => void): HTMLButtonElement {
  const b = button(`wood sm way-${picture}`, [glyph(picture), el("span", "t", { text: name })], does);
  b.setAttribute("aria-label", name);
  tip(b, name);
  return b;
}

export interface StripWays {
  readonly els: readonly HTMLElement[];
  readonly follow: () => void;
}

export function setStrip(
  host: { readonly id: string; readonly name: string } | null,
  home: () => void,
  ways: StripWays = { els: [], follow: () => undefined },
): void {
  const at = $("visit");
  at.hidden = host === null;
  const face = el("span", "k-thing-pic");
  if (host)
    at.replaceChildren(
      el(
        "div",
        "k-plaque",
        {},
        face,
        el("b", "k-name", { text: `${host.name}'s camp` }),
        ...ways.els,
        wayButton("home", "My camp", home),
      ),
    );
  const faces =
    host &&
    when(
      () => String(facesCame()),
      () => face.replaceChildren(pic(faceFor(host.id, host.name, true), 2)),
    );
  strip =
    faces &&
    ((): void => {
      faces();
      ways.follow();
    });
  strip?.();
}

export function initHud(gear: HTMLElement): void {
  purse = purseBar($("purse"), {
    about: {
      leaf: "Earned with the guild in Wynncraft: raids, wars, quests and milestones.",
      coins: "Earned in town: the Works, The Little Raid and Cinfy's chest.",
    },
  });

  const corner = $("corner");
  hammer = el("button", "k-btn wood icon", { type: "button", "aria-label": "Decorate", hidden: true }, glyph("hammer"));
  hammer.addEventListener("click", () => {
    hammerDoes?.();
  });
  tip(hammer, "Decorate");
  faceButton = el("button", "k-btn wood icon", { type: "button", "aria-label": "You" });
  faceButton.addEventListener("click", () => {
    faceDoes();
  });
  tip(faceButton, "You");
  corner.append(hammer, faceButton, gear);
  refreshFace();

  hooks.feed = feed;
  const hudScope = scope();
  hudScope.observe($("panel"), "size", dirtyCovered);
  hudScope.observe($("tray"), "size", dirtyCovered);
  const guideEl = document.getElementById("guide");
  if (guideEl) hudScope.observe(guideEl, "size", dirtyCovered);
  watch(() => {
    if (!quiet) refresh?.();
  });
}

let slow = 0;
let litFor: string | null = null;

export function tickHud(dt: number): void {
  purse?.tick(dt);
  const lit = `${G.panel}/${G.near}/${show.guide?.place ?? ""}`;
  if (lit !== litFor) {
    litFor = lit;
    markDock();
  }
  slow -= dt;
  if (slow > 0) return;
  slow = 0.3;
  refresh?.();
  strip?.();
  const of = show.card;
  if (of) {
    if (doingEl) {
      const line = doingOf ? doingOf() : doingLine(of);
      doingEl.textContent = line;
      doingEl.hidden = line === "";
    }
    if (performance.now() > cardUntil || of.away) closeCard();
  }
}
