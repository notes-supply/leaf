/**
 * What is always in view over the yard: the power as two numbers and a bar, the node in hand (a
 * lesson, a project or the commission) and under it the research being studied, the buttons for the
 * yard's books, and the way back to town. The tier's screen has its button only once tier 1 is open,
 * and research only once the Study may be built. The last button is the depot's until the yard owns
 * a second plot, and from then the yard's (`views.ts`): the same sheet, with its map and its list of
 * trouble, and on the button how many pieces are in trouble. Every book that can carry a count
 * stays in the phone column. More opens the others beside it (`book-drawer.ts`). In
 * a visit, only "Top yards" of the books, and in the node's place a strip that says whose yard it is.
 */

import {
  clearingReady,
  deckAt,
  factoryName,
  factoryPower,
  type Goal,
  GOALS,
  isFilled,
  item,
  power,
  TICK_MS,
  tierName,
  type Yard,
} from "@sequoia-leaf/factory";
import { link } from "@sequoia-leaf/kit/card.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { powerText } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { leave } from "@sequoia-leaf/kit/shell.ts";
import { faceFor, facesCame } from "@sequoia-leaf/kit/skin.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { TILE } from "../art/belts.ts";
import type { Art } from "../art/index.ts";
import { bareButton } from "../bare.ts";
import { city } from "../city/state.ts";
import { livePositionOf } from "../figure/others.ts";
import { callTrap, out } from "../figure/out.ts";
import { BANNERS, type BenchPlan, benchStep, firstLine, showLine } from "../first-line.ts";
import { WORKS_KEYS, type WorksAction } from "../keymap.ts";
import { activeYard } from "../outposts/active.ts";
import { S } from "../state.ts";
import { collect, keepScreen, pendingEdit } from "../yard.ts";
import { standingIn } from "../yours.ts";
import { abroadBar, trapWords } from "./abroad.ts";
import { bookDrawer } from "./book-drawer.ts";
import { foldedCard } from "./folds.ts";
import { goalPicture, nodeKind, pictureOf, wants, wantsIn, wantsShort } from "./goal.ts";
import { millBar } from "./mills.ts";
import { feed, noticeTip, unreadNotices } from "./notes.ts";
import { destination, inOrbit, projectLabel, travel } from "./orbit.ts";
import { closePanel, openPanel, type PanelId, togglePanel } from "./panels.ts";
import { $, button, iconButton, pic, shows, when, type YardIcon, yardIcon } from "./parts.ts";
import { itemRef, orderRef } from "./refs.ts";
import { studyStrip } from "./research.ts";
import { rungBar } from "./rungs.ts";
import { givenTo, type Next, nextUp, nextWords, researchOpen, studiable, takeable, tierOpen } from "./standing.ts";
import { hasViews, refreshWalk, showView, viewHooks, wrongCount } from "./views.ts";

const books = new Map<PanelId, HTMLElement>();
/** What each book's button is called: the tier's, by the tier. */
const titles = new Map<PanelId, (tier: number) => string>();

/** Puts a small count on a button's corner, or takes it off. One of three digits or more is set small, to fit the corner. */
function set(b: HTMLElement, n: string | null): void {
  if (n) b.dataset.n = n;
  else delete b.dataset.n;
  b.classList.toggle("long", n !== null && n.length > 2);
}

/**
 * What the power over the yard prints: the power used and made, and the speed machines work at (the
 * rules' `speed`), of the yard you build in; and, while you hold more than one, what it is called
 * (`standingIn`): power is each yard's own.
 */
export function plaquePrint(): {
  readonly demand: number;
  readonly supply: number;
  readonly speed: number;
  readonly yard: string | null;
  readonly floor?: { name: string; draw: number };
} {
  const p = power(S.world);
  const f = S.world.inside;
  return {
    demand: p.demand,
    supply: p.supply,
    speed: p.speed,
    yard: f ? "The yard" : standingIn(),
    ...(f ? { floor: { name: factoryName(f), draw: factoryPower(f).draw } } : {}),
  };
}

/** The power plaque's redraw, once it is up (`powerPlaque`). */
const plaque = { redraw: (): void => {} };

/**
 * Draws the power plaque again now: as you come to build in another yard of yours (`came.ts`), so its
 * name and its numbers change in the frame the yard does, not at the next refresh.
 */
export const refreshPlaque = (): void => plaque.redraw();

/** The power plaque on `#power`: its yard's name while you hold more than one, its power used and made, and a bar. Gives back its redraw. */
export function powerPlaque(): () => void {
  const host = $("power");
  // While you hold more than one yard, its name on a small line over the numbers, as the box beside it says what it holds.
  const yard = el("span", "k-label yard-name");
  const nums = el("span");
  const fill = el("i");
  const bar = el("div", "k-bar", {}, fill);
  host.append(yard, yardIcon("bolt"), nums, bar);
  host.addEventListener("click", () => {
    togglePanel("power");
  });
  tip(host, "Power", () => {
    const p = plaquePrint();
    const which = p.yard ?? "The yard";
    const [used, made] = [powerText(p.demand), powerText(p.supply)];
    return p.speed < 100
      ? `${which} uses ${used} power and makes ${made}. Every machine works at ${p.speed}% speed.`
      : `${which} uses ${used} of the ${made} power it makes.`;
  });
  plaque.redraw = shows(plaquePrint, (p) => {
    const short = p.speed < 100;
    yard.textContent = p.floor ? p.floor.name + " draws " + powerText(p.floor.draw) : (p.yard ?? "");
    yard.hidden = p.yard === null;
    host.classList.toggle("named", p.yard !== null);
    const used = (p.floor ? "Yard " : "") + `${powerText(p.demand)} / ${powerText(p.supply)}`;
    nums.textContent = short ? `${used} · ${p.speed}%` : used;
    host.setAttribute("aria-label", `${yard.hidden ? "" : `${yard.textContent}. `}Power ${nums.textContent}`);
    nums.classList.toggle("short", short);
    host.classList.toggle("short", short);
    bar.classList.toggle("coral", short);
    fill.style.setProperty("--v", `${Math.min(100, (p.demand / Math.max(1, p.supply)) * 100)}%`);
  });
  return plaque.redraw;
}

/**
 * What the box in the corner prints: the node in hand, or what comes next; orders ready to hand over;
 * a commission that may be taken (-1 for none); what it wants, and what comes after it.
 */
/** How many things wait to be handed over in Orders: side orders filled, and a clearing with all it wants. */
const readyCount = (w: Yard): number =>
  w.board.filter((s) => isFilled(s.want, s.filled)).length + (clearingReady(w) ? 1 : 0);

export const trackPrint = () => {
  const w = S.world;
  const take: Goal | -1 = takeable().find((g) => GOALS[g]?.kind === "commission") ?? -1;
  const named = w.hand === BANNERS || GOALS[w.hand]?.kind === "lesson";
  return {
    hand: w.hand,
    next: w.hand === -1 ? nextUp() : null,
    ready: readyCount(w),
    take,
    named,
    step: benchStep(w, S.benchHint),
    line: named ? firstLine(w) : null,
    wants: w.hand === -1 || named ? [] : givenTo(w.hand),
    after: GOALS[w.queue[0] ?? -1]?.title ?? null,
  };
};
type TrackPrint = ReturnType<typeof trackPrint>;

/**
 * What the box in the corner folded prints, a square button: the goal whose picture it shows (the
 * node in hand, else a commission that may be taken, else the goal waited on; -1 for none), its title,
 * what there is to do, said after the title in its name and under it in its tip, and on its corner
 * how many orders wait to be handed over, else "!" while a commission may be taken, else nothing.
 */
export function foldedPrint(p: TrackPrint): {
  goal: Goal | -1;
  title: string;
  todo: string;
  badge: string | null;
} {
  const lock = p.next?.is === "locked" ? p.next.goal : -1;
  const goal = p.hand !== -1 ? p.hand : p.take !== -1 ? p.take : lock;
  const title = GOALS[goal]?.title ?? (p.next ? nextWords(p.next).title : "");
  const take = p.take === -1 ? null : p.take === goal ? "ready to take" : `${GOALS[p.take]?.title ?? ""} ready to take`;
  const todo = [p.ready > 0 ? `${p.ready} to hand over` : null, take].filter((t) => t !== null).join(", ");
  return { goal, title, todo, badge: p.ready > 0 ? String(p.ready) : p.take !== -1 ? "!" : null };
}

/** Pressed, the box in the corner opens Orders; with nothing in hand and no order ready, the tier's screen, where that is. */
function openTracked(): void {
  const w = S.world;
  const ready = readyCount(w) > 0;
  togglePanel(w.hand === -1 && !ready && tierOpen() ? "tier" : "orders");
}

/** The box in the corner open: what kind of goal it is (and orders ready), its title, what it wants, what comes next, and after it. */
function fullTrack(p: TrackPrint, said: ReturnType<typeof nextWords> | null, title: string): (HTMLElement | null)[] {
  const label = p.hand === -1 ? (said?.label ?? "") : nodeKind(p.hand);
  // What it wants, by the one part that lays such rows out: here each a picture, a bar and a count.
  const wanted = wantsShort(p.wants);
  return [
    el(
      "div",
      "k-row",
      {},
      label === "" ? null : el("span", "k-label k-grow", { text: label }),
      p.ready > 0 ? el("span", "k-chip lit", { text: `${p.ready} to hand over` }) : null,
    ),
    el("div", "", { text: title }),
    wanted?.node ?? null,
    said === null ? null : saidLine(p.next?.is, said.line),
    p.after === null ? null : el("span", "k-label then", { text: `Then: ${p.after}` }),
  ];
}

/**
 * The box in the corner: the node in hand, what it wants (each a picture, a bar and a count) and what
 * comes into hand after it; pressed, it opens Orders. With nothing in hand it says what comes next in
 * the tier screen's words (the goal waited on, with its lock; projects to take; or everything done),
 * and pressed, it opens the tier's screen, where that is. Orders filled and waiting to be handed over
 * are counted on the small line over its title, and while there are any, pressed, it opens Orders.
 * A button at its side folds it (`folds.ts`) to a square button after the power in the top bar, as
 * the books' buttons are (`foldedPrint`), which opens it again; and it hides the research under it.
 * The choice is kept on the device. Until it is made, the card is open, but on a short screen. Drawn
 * again, only what is inside it changes, so whoever is on one of its buttons stays there.
 */
function tracker(): () => void {
  const go = el("button", "go", { type: "button", onclick: openTracked });
  const full = el("div", "full", {}, go);
  let rows: ReturnType<typeof wants> = null;
  const tipLine = el("div", "k-read");
  const plan = el("div", "first-plan k-read");
  const show = button("wood sm", [], () => {
    const next = firstLine(S.world)?.plan;
    if (!next) return;
    if (showing !== null) {
      hidePlan(next.label);
      return;
    }
    const spot = showLine(S.world, next);
    S.benchHint = spot && { ...spot, id: "guild", lasting: true };
    showing = next.out;
    writePlan(next, benchStep(S.world, spot));
    tipLine.hidden = true;
    plan.hidden = false;
    show.setAttribute("aria-expanded", "true");
    show.textContent = "Hide plan";
    if (spot) viewHooks.look(spot.x * TILE + TILE / 2, spot.y * TILE + TILE / 2);
  });
  let showing: number | null = null;
  function writePlan(next: BenchPlan, step: TrackPrint["step"]): void {
    if (step === "feed") plan.textContent = `Belt ${next.parts} into this Bench.`;
    else if (step === "connect")
      plan.textContent = S.benchHint?.tool
        ? "Turn this Bench to face the depot."
        : "Belt the output of this Bench to the depot.";
    else
      plan.replaceChildren(
        step === "place" ? next.split : `Feed ${next.parts} to a Bench. Belt its output to the depot.`,
        el("b", "", { text: next.powerLine }),
      );
  }
  function hidePlan(label: string): void {
    showing = null;
    S.benchHint = null;
    tipLine.hidden = false;
    plan.hidden = true;
    show.setAttribute("aria-expanded", "false");
    show.textContent = label;
  }
  let title = "";
  let folded = foldedPrint(trackPrint());
  // On a short screen (a phone on its side) there is no room under the top bar for the card open:
  // it is folded until the player chooses, and turning the phone folds or opens it with it.
  const sideways = window.matchMedia("(max-height: 500px)");
  let outside = !!city.walk;
  const fold = foldedCard(
    () => title,
    full,
    $("study"),
    () => !S.world.inside && !sideways.matches,
    () => !!city.walk,
  );
  scope().on(sideways, "change", fold.again);
  activeYard.use(() => fold.again());
  scope().on(fold.button, "click", () => hidePlan(firstLine(S.world)?.plan?.label ?? ""));
  $("track").append(full, fold.button, fold.tile);
  // Pointing (or a finger kept on it) shows the card of the node in hand, or of the goal waited on.
  link(go, orderRef("story"), { acts: true });
  tip(
    fold.tile,
    () => folded.title,
    () => folded.todo,
  );
  const draw = shows(trackPrint, (p) => {
    const said = p.next ? nextWords(p.next) : null;
    title = said?.title ?? GOALS[p.hand]?.title ?? "";
    go.replaceChildren(...fullTrack(p, said, title).filter((n) => n !== null));
    // Item links are siblings of the Orders button. A delivery only changes the counts.
    const want = GOALS[p.hand]?.want;
    rows = p.named && want ? wants(wantsIn(want), () => S.world.got[p.hand] ?? null) : null;
    full.replaceChildren(go);
    if (rows) full.append(rows.node);
    const next = p.line?.plan;
    if (p.step === "blocked" || showing !== next?.out) hidePlan(next?.label ?? "");
    if (p.line) {
      tipLine.textContent = p.line.tip;
      if (next) {
        writePlan(next, p.step);
        full.append(show, plan);
      }
      full.append(tipLine);
    }
    // Folded: the goal's own picture, inside the button as the books' icons are (the Orders book's where it
    // has none), and what there is to do on its corner.
    folded = foldedPrint(p);
    fold.tile.replaceChildren((folded.goal === -1 ? null : goalPicture(folded.goal, 14)) ?? yardIcon("orders"));
    set(fold.tile, folded.badge);
    fold.tile.setAttribute("aria-label", folded.todo === "" ? folded.title : `${folded.title}, ${folded.todo}`);
    fold.named();
  });
  return () => {
    if (outside !== !!city.walk) {
      outside = !!city.walk;
      fold.again();
    }
    draw();
    rows?.update();
  };
}

/** What comes next, under its title: a goal waited on with its lock, or else in words. */
const saidLine = (is: Next["is"] | undefined, line: string): HTMLElement =>
  is === "locked"
    ? el("span", "k-row", {}, icon("lock"), line)
    : el("span", is === "done" ? "k-d" : "k-label", { text: line });

/**
 * What the books' buttons print: the counts on their corners (orders ready to hand over, projects
 * that may be taken, research that may be put in the line, pieces in trouble), which are there, and
 * which is open or nudged.
 */
export const booksPrint = () => ({
  notices: unreadNotices(),
  ready: readyCount(S.world),
  open: takeable().length,
  study: studiable().length,
  // The tier's screen is there once there is more than lessons, and research once the Study may be built.
  tier: tierOpen() ? S.world.open.tier : null,
  research: researchOpen(),
  yard: hasViews(),
  out: out() !== null,
  deck: !!deckAt(S.site),
  mill: !!S.world.inside,
  destination: destination()?.name,
  trapBusy: trapNow()?.busy === true,
  bordersOn: S.borders,
  // Looked for at most once a second, and not at all in a yard of one plot or in a visit.
  wrong: S.visiting ? 0 : wrongCount(),
  panel: S.panel,
  nudged: S.nudge?.part ?? null,
});

/** What the trap's button says and does now, as the country's bar has it (`trapWords`); none with you not out. */
const trapNow = (): ReturnType<typeof trapWords> | null => {
  const o = out();
  return o === null ? null : trapWords(o);
};

/** Toggles owned plot borders and corner plates, keeping the choice on this device. */
export function toggleBorders(): void {
  S.borders = !S.borders;
  keepScreen();
  sfx.tap();
  refreshHud();
}

/** A name with a count said after it in words: "Research, 7 to study"; with no count, the name alone. */
const said = (name: string, n: number, words: string): string => (n > 0 ? `${name}, ${n} ${words}` : name);

/**
 * What each button with a count on its corner is called, the count said in words for whoever cannot
 * see the corner: "Research, 7 to study"; with no count, its name alone.
 */
export function bookNames(
  p: ReturnType<typeof booksPrint>,
  title: (id: PanelId) => string,
): Map<PanelId | "yard", string> {
  return new Map<PanelId | "yard", string>([
    ["notices", said(title("notices"), p.notices, "unread")],
    ["orders", said(title("orders"), p.ready, "ready")],
    ["board", title("board")],
    ["tier", said(title("tier"), p.open, "to take")],
    ["research", said(title("research"), p.study, "to study")],
    ["depot", title("depot")],
    ["equipment", title("equipment")],
    ["yard", said("The yard", p.wrong, "in trouble")],
  ]);
}

function bookButtons(gear: HTMLElement): () => void {
  const host = $("books");
  const make = (
    id: PanelId,
    art: YardIcon,
    title: (tier: number) => string,
    act: WorksAction,
    about?: () => string,
  ) => {
    const b = iconButton("wood pip", yardIcon(art), title(S.world.open.tier), () => {
      togglePanel(id);
    });
    b.dataset.book = id;
    tip(b, () => WORKS_KEYS.titled(title(S.world.open.tier), act), about);
    books.set(id, b);
    titles.set(id, title);
    if (!S.visiting || id === "board") host.append(b);
    return b;
  };
  // The leftmost book can be put away indoors without moving Orders or Research.
  const equipment = make("equipment", "equipment", () => "Equipment", "equipment");
  const ordersBtn = make("orders", "orders", () => "Orders", "orders");
  const board = make("board", "board", () => "Top yards", "board");
  const tierBtn = make("tier", "projects", tierName, "tier");
  const researchBtn = make("research", "research", () => "Research", "research");
  const depotBtn = make("depot", "depot", () => "The depot", "depot");
  // The same sheet once the yard owns a second plot, with its map and its list of trouble: the yard's button.
  const yardBtn = iconButton("wood pip bad", yardIcon("map"), "The yard", () => {
    togglePanel("depot");
  });
  tip(yardBtn, () => WORKS_KEYS.titled("The yard", "move"));
  if (!S.visiting) host.append(yardBtn);
  const bordersBtn = iconButton("wood", yardIcon("borders"), "Plot borders", toggleBorders);
  bordersBtn.dataset.toggle = "borders";
  tip(
    bordersBtn,
    () => WORKS_KEYS.titled("Plot borders", "borders"),
    () => "Shows the edges of your plots, and of the plots you can buy.",
  );
  // A yard on its site, near in: the pony trap (for a phone, which has no V), in the country's bar's own words for what a press does now (`trapWords`); from the Site rung out, the bar has it.
  const trapBtn = iconButton("wood", yardIcon("trap"), "Pony trap", callTrap);
  tip(
    trapBtn,
    () => WORKS_KEYS.titled(trapNow()?.button ?? "Pony trap", "trap"),
    () => trapNow()?.tip ?? "",
  );
  host.append(trapBtn);
  const orbit =
    S.home.projects && !S.visiting
      ? iconButton("wood", icon("back"), "Build at home", () => {
          const d = destination();
          if (d) travel(d);
        })
      : null;
  if (orbit) {
    tip(orbit, () => orbit.getAttribute("aria-label") ?? "");
    host.append(orbit);
  }
  const bare = bareButton();
  host.append(bordersBtn, bare);
  const mail = iconButton("wood pip", icon("mail"), "Notices", () => togglePanel("notices"));
  mail.dataset.book = "notices";
  mail.setAttribute("aria-live", "polite");
  tip(mail, () => "Notices", noticeTip);
  books.set("notices", mail);
  titles.set("notices", () => "Notices");
  if (!S.visiting) host.append(mail);
  bookDrawer([equipment, board, trapBtn, ...(orbit ? [orbit] : []), bordersBtn, bare, gear]);
  return shows(booksPrint, (p) => {
    set(mail, p.notices > 0 ? String(p.notices) : null);
    mail.classList.toggle("wood", !p.notices);
    set(ordersBtn, p.ready > 0 ? String(p.ready) : null);
    set(tierBtn, p.open > 0 ? String(p.open) : null);
    set(researchBtn, p.study > 0 ? String(p.study) : null);
    tierBtn.hidden = p.tier === null;
    researchBtn.hidden = !p.research;
    depotBtn.hidden = p.yard;
    yardBtn.hidden = !p.yard;
    trapBtn.hidden = !p.out || p.deck || p.mill;
    bordersBtn.hidden = p.mill;
    if (orbit) {
      orbit.hidden = !p.destination;
      if (p.destination) {
        orbit.dataset.drawer = p.deck ? "Build at home" : `Build on ${p.destination}`;
        orbit.setAttribute("aria-label", orbit.dataset.drawer);
        orbit.replaceChildren(p.deck ? icon("back") : (pictureOf(itemRef(item("rocket")), 14) ?? icon("play")));
      }
    }
    trapBtn.disabled = p.trapBusy;
    bordersBtn.classList.toggle("down", p.bordersOn);
    bordersBtn.classList.toggle("blue", p.bordersOn);
    bordersBtn.classList.toggle("wood", !p.bordersOn);
    bordersBtn.setAttribute("aria-pressed", String(p.bordersOn));
    set(yardBtn, p.wrong > 0 ? String(p.wrong) : null);
    const names = bookNames(p, (id) => titles.get(id)?.(p.tier ?? 0) ?? "");
    for (const [id, b] of books) {
      b.classList.toggle("down", p.panel === id);
      b.classList.toggle("nudged", p.nudged === id && p.panel !== id);
      b.setAttribute("aria-label", names.get(id) ?? "");
    }
    yardBtn.setAttribute("aria-label", names.get("yard") ?? "");
    yardBtn.classList.toggle("down", p.panel === "depot");
  });
}

const leaving = { edit: "", until: 0 };
/** Leaving destroys the frame and its retry timer. Warn once per edit before relying on
 * the last keepalive send. A second press can still leave during a long outage. */
export function toTown(camp?: string): void {
  const edit = pendingEdit();
  if (edit && (edit !== leaving.edit || performance.now() > leaving.until)) {
    leaving.edit = edit;
    leaving.until = performance.now() + 6000;
    feed("Your last change is still saving. Press again to leave without waiting.", "coral");
    return;
  }
  activeYard.depart();
  collect();
  keepScreen();
  sfx.close();
  leave(camp);
}

/**
 * The corner: Back to town, in words beside its doorway (its picture alone where the corner leads an
 * upright phone's column, with Back to town in the menu too), and the gear for the settings menu
 * (`settings.ts`).
 */
function corner(gear: HTMLElement): void {
  const host = $("corner");
  const back = button("wood way-out", [yardIcon("town"), el("span", "words", { text: "Back to town" })], () => {
    toTown();
  });
  back.setAttribute("aria-label", "Back to town");
  tip(
    back,
    "Back to town",
    () => `The yard keeps working for up to ${(S.world.open.away * TICK_MS) / 3_600_000} hours while you are away.`,
  );
  host.append(back, gear);
}

/** Opens the member's own yard, from a visit. */
export const myYard = (): void => outside.go(location.pathname);

/** In a visit: the owner's face, whose yard it is (click to jump to them while live), and the way to the member's own. */
function visitStrip(who: { readonly id: string; readonly name: string }): () => void {
  const host = $("visit");
  host.hidden = false;
  const mine = button("wood sm", ["My yard"], myYard);
  const jumpToOwner = (): void => {
    const pos = livePositionOf(who.id);
    if (pos) viewHooks.look(pos.x, pos.y);
  };
  return when(
    () => `${facesCame()}|${livePositionOf(who.id) !== null ? 1 : 0}|${inOrbit()}`,
    () => {
      const live = livePositionOf(who.id) !== null;
      const station = inOrbit() ? [button("blue sm", [projectLabel(S.home)], () => togglePanel("orbit"))] : [];
      const face = el("span", "k-thing-pic", {}, pic(faceFor(who.id, who.name, true), 2));
      const label = el("b", "k-name who", { text: `${who.name}'s yard` });
      if (live) {
        const ownerBtn = el(
          "button",
          "owner-btn",
          { type: "button", onClick: jumpToOwner },
          face,
          el("i", "live-dot", { "aria-hidden": "true" }),
          label,
        );
        tip(ownerBtn, `Find ${who.name}`, () => `Jump to where ${who.name} is standing in the yard.`);
        host.replaceChildren(ownerBtn, ...station, mine);
      } else {
        host.replaceChildren(face, label, ...station, mine);
      }
    },
  );
}

let parts: (() => void)[] = [];

export function initHud(gear: HTMLElement, art: Art): void {
  parts = S.visiting
    ? [visitStrip(S.visiting), bookButtons(gear), rungBar()]
    : [
        powerPlaque(),
        millBar(art, () => viewHooks.fitFloor()),
        tracker(),
        studyStrip(() => openPanel("research")),
        bookButtons(gear),
        abroadBar({ closePanel, look: (x, y) => viewHooks.look(x, y), land: () => showView("land") }),
        rungBar(),
      ];
  corner(gear);
}

export function refreshHud(): void {
  for (const f of parts) f();
  // The bar that stays while a group of trouble is walked.
  refreshWalk();
}

/**
 * Where a finger's card stops along the bottom, from the window's top: above the line over the dock
 * (`hand`), or the dock where it has none; and out of the gate, above the country's bar in the tools'
 * place (`ui/abroad.ts`), which stands taller than the line it hides.
 */
export function sheetFloor(hand: DOMRect, dock: DOMRect): number {
  const yard = hand.height > 0 ? hand.top : dock.height > 0 ? dock.top : window.innerHeight;
  const bar = $("abroad").getBoundingClientRect();
  return bar.height > 0 ? Math.min(yard, bar.top) : yard;
}
