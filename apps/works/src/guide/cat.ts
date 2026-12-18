import { LEAPFROG } from "@sequoia-leaf/factory";
import { deck, shown as cardShown, watch } from "@sequoia-leaf/kit/card.ts";
/**
 * Fika, the Works' cat and the one to ask how to do a thing (`asks.ts`): the town's own
 * drawing (`@sequoia-leaf/kit/cat.ts`) in its own coat (`@sequoia-leaf/town/folk.ts`), at a whole number
 * of the interface's pixels, with no frame round it. It sits on the top edge of the lowest bar on the
 * screen, at its left end (`spot`): a card's sheet along the bottom, else the line over the toolbar where
 * it shows, else the toolbar; on the map, the map's card across the foot or the country's bar, else the
 * bottom-left corner. It blinks a few times a minute.
 *
 * A tap opens its speech bubble (the kit's `k-say`, the town's replies): "How do I ..." and the
 * questions, six at a time with More for the rest; a question, the cat's answer, and "Show me" where the
 * page can show the thing (`showMe`), which goes there and lights the button for a moment and does
 * nothing else. Escape, a tap outside or "Never mind" closes it. The first time, it wears a "?" until it is
 * tapped, and then says who it is, once (kept on this device, `KEPT`). It never speaks unasked.
 *
 * It costs nothing a frame: placed when the page is measured (`placeCat`), a blink by the kit's timers,
 * and the bubble's listeners only while it is open. Leaf hears nothing of it.
 */
import { CAT_BLINK, CAT_SIT, catColours } from "@sequoia-leaf/kit/cat.ts";
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import { $, el, shown, unit } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { openTell } from "@sequoia-leaf/kit/menu.ts";
import { bitmap } from "@sequoia-leaf/kit/pix.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { TILE } from "../art/belts.ts";
import { countryHome, mapShown } from "../country/wired.ts";
import { buildOn } from "../outposts/building.ts";
import { showFind } from "../outposts/open.ts";
import { sendFrom } from "../sends/offering.ts";
import { S } from "../state.ts";
import { catHooks, openCard, tileRef } from "../ui/card.ts";
import { coversMoved, shows } from "../ui/covers.ts";
import { closePanel, openPanel } from "../ui/panels.ts";
import { SMALL } from "../ui/screens.ts";
import { hasViews, showView, viewHooks } from "../ui/views.ts";
import { wander } from "../wander.ts";
import { type Ask, asked, ASKS, FIKA, type Open, type Show, SHOWN, type Step } from "./asks.ts";

/** Kept on this device once the cat has been tapped: it wears its "?" until then. */
export const KEPT = "works.cat.v2";
/** What it says the first time it is tapped: who it is, and what it does here. */
export const HELLO = `${FIKA.name}, the Works' cat. Ask how to do a thing here.`;
export const TITLE = "How do I ...";

/** How long a button "Show me" found stays lit, in milliseconds. */
const LIT_MS = 2400;

/** The bars along the bottom the cat sits on, the one on top first: the map's card across the foot, the line over the toolbar, the toolbar, the country's bar, the map's key. */
const BARS = [".c-root > .c-dock", "#hand", "#dock", "#abroad", ".c-root > .c-key"] as const;
/** The cat's size, in the interface's pixels: the town's drawing, 7 by 8, at twice. */
const CAT_W = 14;
const CAT_H = 16;

/** What the bubble shows: the questions (`more`: all of them), or the answer to one. */
type Page = { readonly at: "asks"; readonly more: boolean } | { readonly at: "answer"; readonly ask: Ask };

const cat: {
  /** Whatever the bubble holds while it is open (its listeners, its layer); none while shut. */
  open: Scope | null;
  /** The cat's own timers, for its blink. */
  life: Scope | null;
  /** Saying who it is, on this opening of the bubble only: the first time it is tapped. */
  hello: boolean;
  /** Where the cat was last put, to write it only when it moves; and whether it is to be put again at the next frame. */
  at: string;
  due: boolean;
  /** The card up (the kit's), watched for becoming a sheet or changing size while it is up; and what watches it. */
  card: Element | null;
  watching: Scope | null;
} = { open: null, life: null, hello: false, at: "", due: false, card: null, watching: null };

const visible = (e: HTMLElement): boolean => shows(e, (x) => getComputedStyle(x).visibility);

/** What is open now, for the order of the questions. */
const openNow = (): Open => ({ picked: S.picked, panel: S.panel, lists: hasViews() });

// ---------- where it sits ----------

/** The box of the bar the cat sits on: a card over its place on the bar (a sheet, or a card floating over the toolbar), else the bar along the bottom; none for the bottom-left corner. */
function barUnder(): DOMRect | null {
  const bar = barAlong();
  return cardOver(bar) ?? bar;
}

/** The card up, where it covers where the cat would sit on `bar` (the bottom-left corner for none): the cat sits on the card instead, never under it. */
function cardOver(bar: DOMRect | null): DOMRect | null {
  const card = document.querySelector<HTMLElement>("body > .k-info:not(.peek)");
  if (card === null || !visible(card)) return null;
  const c = card.getBoundingClientRect();
  const u = unit();
  const x = (bar?.left ?? 0) + u * 6;
  const y = bar ? bar.top + u * 2 : window.innerHeight;
  const covers = c.left < x + u * CAT_W && c.right > x && c.top < y && c.bottom > y - u * CAT_H;
  return covers && c.bottom > window.innerHeight / 2 ? c : null;
}

/** The bar along the bottom the cat sits on, if one shows; none for the bottom-left corner. */
function barAlong(): DOMRect | null {
  // Out of the gate and on the map the toolbar and its line step back (fading, so still seen for a moment).
  const away = document.body.matches(".far, .abroad");
  for (const q of BARS) {
    const e = document.querySelector<HTMLElement>(q);
    if (e === null || !visible(e) || (away && (q === "#hand" || q === "#dock"))) continue;
    // The line over the toolbar with nothing to say is no bar (a phone's): the toolbar under it is.
    if (e.id === "hand" && getComputedStyle(e).borderImageSource === "none") continue;
    const r = e.getBoundingClientRect();
    // The map's card beside the map, not across its foot, is no bar along the bottom.
    if (
      r.width === 0 ||
      r.bottom < window.innerHeight / 2 ||
      (q === ".c-root > .c-dock" && r.width < window.innerWidth * 0.6)
    )
      continue;
    return r;
  }
  return null;
}

/** Where the cat's feet go, in CSS pixels: on its bar's top edge, a little in from its left end; or the bottom-left corner. */
function spot(): { x: number; y: number } {
  const u = unit();
  // A wide Arm can leave its card flush against the left edge. Keep
  // the whole yard bar available to Fika, including its free end.
  const card = cat.card;
  const arm = card?.matches(".pinned:not(.sheet):has(.arm-reach)");
  const bar = arm ? barAlong() : barUnder();
  if (bar !== null) {
    const left = bar.left + u * 6;
    const right = bar.right - u * (CAT_W + 18); // Leave room for her first question mark.
    const width = 180 * u; // #catsay
    const box = arm && card ? card.getBoundingClientRect() : null;
    const across = box && box.left < left + width && box.right <= Math.min(right, window.innerWidth - width - 8);
    const feet = bar.top + u * 2;
    // The sheet leaves the last link or Back button clear. Keep Fika's
    // touch target and first question mark out of the same space.
    const press = card?.matches(".sheet") && deck.open?.avoid;
    const under =
      press &&
      press.x < left + u * (CAT_W + 18) &&
      press.x + press.w > left - 4 * u &&
      press.y < feet &&
      press.y + press.h > feet - (CAT_H + 9) * u;
    return { x: Math.round(across || under ? right : left), y: Math.round(feet) };
  }
  return { x: Math.round(u * 6), y: Math.round(window.innerHeight - u * 6) };
}

/** Fika stays with the yard tools when the member takes the post or visits a square.
 * The square's card changes height between shops, moving her under a second press. */
const here = (): boolean =>
  S.visiting === null && !wander.yardless && !S.alone && !document.body.classList.contains("at-post");

/** Puts the cat on the bar under it (`spot`), or away where it is not here. Called whenever the page is laid out again, and as a card's sheet comes or goes. */
export function placeCat(): void {
  const b = document.getElementById("cat");
  if (b === null) return;
  if (!here()) {
    b.hidden = true;
    shut();
    return;
  }
  b.hidden = false;
  const { x, y } = spot();
  const at = `translate(${x}px, ${y - b.offsetHeight}px)`;
  if (at === cat.at) return;
  cat.at = at;
  b.style.transform = at;
  coversMoved();
  if (cat.open !== null) placeBubble();
}

// ---------- the cat ----------

/**
 * Watches the kit's card while one is up: it becomes a sheet along the bottom, or along the top, only as
 * the kit places it, and grows or shrinks with what it says, each of which moves the bar the cat sits on.
 */
function watchCard(life: Scope, again: () => void): void {
  const node = document.querySelector("body > .k-info:not(.peek)");
  if (node === cat.card) return;
  cat.watching?.close();
  cat.card = node;
  cat.watching = node === null ? null : life.child();
  if (node === null || cat.watching === null) return;
  cat.watching.observe(node, "size", again);
  cat.watching.observe(node, { attributes: true, attributeFilter: ["class"] }, again);
}

/** Blinks after a while, a few times a minute, by the cat's own timers. */
function blinkSoon(life: Scope, b: HTMLElement): void {
  life.after(
    9000 + Math.random() * 14_000,
    () => {
      b.classList.add("blinking");
      life.after(
        180,
        () => {
          b.classList.remove("blinking");
          blinkSoon(life, b);
        },
        "guide",
      );
    },
    "guide",
  );
}

/** Sets the cat down on the page: its two pictures (sitting, and blinking), its "?" until it is first tapped, and its tap. */
export function initCat(): void {
  const b = document.getElementById("cat");
  if (b === null || cat.life !== null) return;
  const life = scope();
  cat.life = life;
  catHooks.answer = answer;
  // For a review page: the card of the yard's house (an outpost's) or depot, as Show me opens a tile's card.
  Reflect.set(globalThis, "worksShowHouse", () => {
    const [x, z] = S.world.land.depot;
    showCard(z * S.world.land.w + x, null);
  });
  const colours = catColours(FIKA.hue);
  const sit = shown(bitmap(CAT_SIT, colours), 2);
  const blink = shown(bitmap(CAT_BLINK, colours), 2);
  sit.classList.add("sit");
  blink.classList.add("blink");
  b.replaceChildren(sit, blink, el("span", "ask", { text: "?", "aria-hidden": "true" }));
  b.setAttribute("aria-label", `${FIKA.name}: ask how to do a thing`);
  b.setAttribute("aria-haspopup", "dialog");
  b.classList.toggle("new", keptText(KEPT) === null);
  life.on(b, "click", () => (cat.open === null ? open() : shut()));
  // A card's sheet coming or going, and the page stepping out to the map or back, move the bar it sits on.
  const again = (): void => {
    if (cat.due) return;
    cat.due = true;
    life.frame(() => {
      cat.due = false;
      watchCard(life, again);
      placeCat();
    });
  };
  life.hold(watch(again));
  // The action line keeps its size when it falls quiet, so a resize won't move Fika back to the toolbar.
  life.observe([document.body, $("hand")], { attributes: true, attributeFilter: ["class"] }, again);
  blinkSoon(life, b);
  placeCat();
}

// ---------- the bubble ----------

/** Keep the questions in reach when a tall sheet has lifted Fika close to the top of the phone. */
function placeBubble(): void {
  const box = $("catsay");
  const c = $("cat").getBoundingClientRect();
  const edge = 8;
  // Keep the foot by Fika when More adds a long list. The header, buttons
  // and frame count towards the height too. Only the questions scroll.
  const gap = unit() * 4;
  const above = c.top - gap - edge;
  const below = window.innerHeight - edge - c.bottom - gap;
  const under = below > above;
  box.classList.toggle("under", under);
  box.style.maxHeight = `${Math.max(0, Math.floor(under ? below : above))}px`;
  const b = box.getBoundingClientRect();
  const x = Math.round(Math.min(Math.max(edge, c.left), window.innerWidth - b.width - edge));
  const y = Math.round(under ? c.bottom + gap : Math.max(edge, c.top - gap - b.height));
  box.style.transform = `translate(${x}px, ${y}px)`;
  box.style.setProperty("--tail", `${Math.round(c.left + c.width / 2 - x - unit() * 3)}px`);
}

const reply = (text: string, on: () => void, look = "wood sm"): HTMLButtonElement =>
  el("button", `k-btn ${look}`, {
    type: "button",
    text,
    onclick: () => {
      sfx.tap();
      on();
    },
  });

/** Whether "Show me" can show the thing now: a button of the page only while it shows. */
function showable(s: Show | null): s is Show {
  if (s === null) return false;
  if (!("part" in s)) return true;
  const e = document.querySelector<HTMLElement>(s.part);
  return e !== null && visible(e);
}

/** A step of an answer, numbered, with its own Show me: in the yard you build in only while the page can show it there. */
function stepRow(s: Step, n: number): HTMLElement {
  const row = el("div", "cat-step", {}, el("p", "cat-line", { text: `${whole(n + 1)}. ${s.text}` }));
  const show = s.site === S.world.site ? showable(s.show) : s.show !== null;
  if (show) row.append(reply("Show me", () => void showStep(s), "gold sm"));
  return row;
}

/** Draws what the bubble shows. */
function draw(p: Page): void {
  const box = $("catsay");
  const head = el("b", "", { text: FIKA.name });
  const foot = el("div", "cat-foot");
  const body = el("div", "cat-body k-col k-tight");
  if (p.at === "asks") {
    const all = asked(openNow());
    const list = p.more ? all : all.slice(0, SHOWN);
    if (cat.hello) body.append(el("p", "cat-hello", { text: HELLO }));
    body.append(
      el("p", "k-d cat-title", { text: TITLE }),
      el("div", "cat-asks k-col k-tight", {}, ...list.map((a) => reply(a.ask, () => draw({ at: "answer", ask: a })))),
    );
    if (!p.more && all.length > SHOWN) foot.append(reply("More", () => draw({ at: "asks", more: true })));
  } else {
    const said = p.ask.answer(openNow());
    body.append(
      el("p", "k-d cat-title", { text: `${TITLE.replace(" ...", "")} ${p.ask.ask}` }),
      ...said.lines.map((line) => el("p", "cat-line", { text: line })),
    );
    if (said.steps) body.append(el("div", "cat-steps k-col k-tight", {}, ...said.steps.map(stepRow)));
    if (showable(said.show)) {
      const where = said.show;
      foot.append(reply("Show me", () => showMe(where), "gold sm"));
    }
    foot.append(reply("Back", () => draw({ at: "asks", more: false })));
  }
  foot.append(reply("Never mind", shut));
  box.replaceChildren(head, body, foot);
  placeBubble();
  foot.querySelector("button")?.focus({ preventScroll: true });
  if (p.at === "asks") body.querySelector("button")?.focus({ preventScroll: true });
}

/** Opens the bubble at the answer to the question `id`, as a card's button asks (`catHooks`); nothing where the cat is away. */
function answer(id: string): void {
  const ask = ASKS.find((a) => a.id === id);
  if (ask === undefined || !here()) return;
  open();
  draw({ at: "answer", ask });
}

/** Opens the bubble with the questions; the first time ever, saying who it is. */
function open(): void {
  if (cat.open !== null) return;
  const life = scope();
  cat.open = life;
  cat.hello = keptText(KEPT) === null;
  if (cat.hello) keepText(KEPT, "1");
  $("cat").classList.remove("new");
  $("cat").setAttribute("aria-expanded", "true");
  const box = $("catsay");
  box.hidden = false;
  sfx.open();
  draw({ at: "asks", more: false });
  life.hold(layer(() => box, shut));
  life.on(
    document,
    "pointerdown",
    (e) => {
      const t = e.target;
      if (t instanceof Node && !box.contains(t) && !$("cat").contains(t)) shut();
    },
    { capture: true },
  );
  life.on(window, "resize", placeBubble);
}

/** Puts the bubble away. */
function shut(): void {
  const life = cat.open;
  if (life === null) return;
  cat.open = null;
  cat.hello = false;
  life.close();
  const box = $("catsay");
  box.hidden = true;
  box.replaceChildren();
  $("cat").setAttribute("aria-expanded", "false");
}

// ---------- showing ----------

/** Lights a button for a moment and brings it into view, again whenever what holds it is drawn anew meanwhile. */
function light(find: () => HTMLElement | null): void {
  const life = scope();
  const mark = (): void => {
    const b = find();
    if (b === null || b.classList.contains("cat-lit")) return;
    b.classList.add("cat-lit");
    b.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  life.frame(() => {
    mark();
    life.observe(document.body, { childList: true, subtree: true }, mark);
  });
  life.after(
    LIT_MS,
    () => {
      find()?.classList.remove("cat-lit");
      life.close();
    },
    "guide",
  );
}

/** The button on the card that is up whose words begin `label`. */
const onCard = (label: string): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>(".k-info button")].find((b) =>
    (b.textContent ?? "").trim().startsWith(label),
  ) ?? null;

/** Goes to the tile, opens its card, and lights the button named on it, and each part `lit` names whenever it is up. */
function showCard(i: number, button: string | null, lit: readonly string[] = []): void {
  const w = S.world.land.w;
  const [x, y] = [i % w, Math.floor(i / w)];
  if (mapShown()) countryHome();
  if (window.matchMedia(SMALL).matches) closePanel();
  // An open Arm has already framed its two ends beside the card.
  // Centring the base again can put the card back across a belt.
  const up = cardShown()?.ref === tileRef(i);
  if (!up || S.world.kind[i] !== LEAPFROG) viewHooks.look(x * TILE + TILE / 2, y * TILE + TILE / 2);
  if (!up) openCard(x, y);
  if (button !== null) light(() => onCard(button));
  for (const part of lit) light(() => document.querySelector<HTMLElement>(part));
}

/** A step's Show me: in its own yard, the page going there first as Home and Build here do (`buildOn`). */
async function showStep(s: Step): Promise<void> {
  shut();
  if (s.site !== S.world.site) await buildOn(s.site);
  if (s.show !== null && s.site === S.world.site) showMe(s.show);
}

/** "Show me": the thing on the page, its button lit for a moment. Nothing is spent, built or sent. */
function showMe(s: Show): void {
  shut();
  // The yard's panels and its sheet do not show on the map: back to the yard first, as for a card.
  if (mapShown() && ("panel" in s || "view" in s)) countryHome();
  if ("card" in s) showCard(s.card, s.button, s.lit);
  else if ("panel" in s) {
    if (S.panel !== s.panel) openPanel(s.panel);
  } else if ("view" in s) showView(s.view);
  else if ("outposts" in s) void showFind();
  else if ("send" in s) showSend(s.send);
  else if ("tell" in s) openTell();
  else light(() => document.querySelector<HTMLElement>(s.part));
}

/** The map picking a town for the loading dock on tile `i` (`sendFrom`); where it cannot open, the dock's card. */
function showSend(i: number): void {
  const w = S.world.land.w;
  if (sendFrom(i % w, Math.floor(i / w)) !== null) showCard(i, null);
}
