import { nameOf, portrait } from "@sequoia-leaf/figures/sprites.ts";
/**
 * The interface round the table, built from the kit's pieces: the purse and the track along the
 * top, the traits the party has, the rack of items, and the stall along the bottom with the acorns,
 * the level and the buttons. It is drawn again from the run whenever something changes; nothing
 * here decides anything, it only shows and asks.
 */
import { link } from "@sequoia-leaf/kit/card.ts";
import { add, amount, el, icon, replay } from "@sequoia-leaf/kit/dom.ts";
import { balance, watch } from "@sequoia-leaf/kit/purse.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";
import {
  catalogOf,
  chairsOn,
  ECONOMY,
  fieldCap,
  fielded,
  type FigureId,
  figureIn,
  MAX_LEVEL,
  mostResolve,
  picksOf,
  pieces,
  priceOf,
  type RunView,
  rustleCost,
  stallOdds,
  type TraitId,
  traitIn,
  traitsNow,
  traitsOf,
} from "@sequoia-leaf/raid";

import { glyph, traitIcon } from "../art/icons.ts";
import { fightCatalog, fightEvents, fightUnits } from "../fightview.ts";
import type { Speed } from "../keep.ts";
import { light } from "../light.ts";
import { canBuy, countWords, healthWords, ownTraitCount, savings, TraitWatch } from "../logic.ts";
import { facing, shownCounts } from "../screen.ts";
import { V } from "../stage.ts";
import { busy, catalogFor, S } from "../state.ts";
import { acorns, figPic, figureRef, pic, traitRef, unitRef } from "./cards.ts";
import { stallDrawn, traitsDrawn, twins } from "./drawn.ts";
import { forgetFoe, placeFoe, renderFoe } from "./foe.ts";
import { forgetLight, paintLight } from "./lit.ts";
import { oddsRow, runTag, waySign } from "./own.ts";
import { forgetRack, renderRack } from "./rack.ts";
import { forgetRackPlace, placeRack } from "./rackfold.ts";
import { chairsTaken, forgetTrack, renderTrack, trackPlaque } from "./rooms.ts";
import { lineGone } from "./says.ts";
import { TallyStream } from "./tally-stream.ts";
import { type TallyView, tallyView } from "./tally.ts";

export { placeFoe };

/** What the buttons ask for. The table only asks; whoever built it answers. */
export interface Asks {
  rustle: () => void;
  hold: () => void;
  levelUp: () => void;
  setOut: () => void;
  speed: (s: Speed) => void;
  skipFight: () => void;
  help: () => void;
  /** A gear for the settings menu. */
  gear: () => HTMLElement;
  frontPage: () => void;
  /** Opens the last fight's sheet again, or puts it away. */
  lastFight: () => void;
  /** A trait has just switched on, or on harder. */
  traitOn: (trait: TraitId, step: number) => void;
}

let asks: Asks | null = null;
let stallKey = "";
let traitKey = "";
const traitSteps = new TraitWatch();
const uiMemo = { resolve: "", purse: "", runId: "", wasFight: false, stream: new TallyStream() };
const currentRunId = (): string => `${S.slot}:${S.runs}`;

const byId = (id: string): HTMLElement | null => document.getElementById(id);

/** An amount of acorns in words, for a control's name. */
const acornsSaid = (n: number): string => `${n} acorn${n === 1 ? "" : "s"}`;

/** The bar in the stall's place during a fight: the tally, its tabs, the speeds and Skip. */
function fightBar(a: Asks): HTMLElement {
  const speeds = el("div", "k-tabs", { id: "speeds", role: "tablist" });
  for (const s of [1, 2, 4] as const) {
    add(
      speeds,
      el("button", "k-btn sm", { type: "button", role: "tab", "data-speed": s, onclick: () => a.speed(s) }, `${s}x`),
    );
  }
  const skip = el(
    "button",
    "k-btn wood",
    { id: "skip", type: "button", "aria-label": "Skip", onclick: a.skipFight },
    pic(glyph("skip")),
    el("span", "wide-only", { text: "Skip" }),
  );
  tip(skip, "Skip to the end", "The fight comes out the same.");
  panelTally = tallyView(unitRef, "panel");
  return el(
    "div",
    "",
    { id: "fightbar" },
    el("div", "", { id: "tally" }, panelTally.el),
    el("div", "controls", {}, panelTally.switcher, panelTally.tabs, el("div", "k-row speedrow", {}, speeds, skip)),
  );
}

/**
 * The top bar's corner: the way out of a run, How to play and the gear. The way out says Leave at
 * every size, and goes to the front page, which keeps the run and has Back to town. It comes first,
 * so that where it is hidden (the front page, a run over) the other two stand where they always do.
 */
function cornerOf(a: Asks): HTMLElement {
  const help = el(
    "button",
    "k-btn wood icon sm",
    { type: "button", "aria-label": "How to play", onclick: a.help },
    pic(glyph("help")),
  );
  tip(help, "How to play");
  const sound = a.gear();
  sound.classList.add("sm");
  const door = el(
    "button",
    "k-btn wood sm",
    { id: "door", type: "button", "aria-label": "Leave the board", onclick: a.frontPage },
    pic(glyph("door")),
    el("span", "", { text: "Leave" }),
  );
  tip(door, "Leave the board", "Your raid is kept as it is. Carry on, or go back to town, from the front page.");
  return el("div", "", { id: "corner" }, door, help, sound);
}

/** Builds everything round the table, once. */
export function buildTable(a: Asks): void {
  asks = a;
  const hud = el("div", "", { id: "hud" });
  const purse = el("div", "k-plaque hung", { id: "purse" });
  const track = trackPlaque();
  const resolve = el("button", "k-plaque hung", { id: "resolve", type: "button" });
  tip(resolve, "Health", () => healthWords(S.run));
  const last = el(
    "button",
    "k-btn wood sm",
    { id: "lastfight", type: "button", onclick: a.lastFight, "data-off": "" },
    pic(glyph("swords")),
    el("span", "", { text: "Last fight" }),
  );
  add(hud, purse, track, waySign(), last, resolve, cornerOf(a));

  const rustle = el("button", "k-btn wood", { id: "rustle", type: "button", onclick: a.rustle });
  tip(rustle, "Reroll", () => `New figures on the stall. 1 a room is free; after that each costs ${ECONOMY.rustle}.`);
  const hold = el(
    "button",
    "k-btn wood",
    { id: "holdbtn", type: "button", "aria-label": "Hold the stall", onclick: a.hold },
    pic(glyph("pin")),
    el("span", "wide-only", { text: "Hold" }),
  );
  tip(hold, "Hold the stall", "Keeps these figures on the stall for the next room.");
  const acornsBtn = el("button", "", { id: "acorns", type: "button" });
  link(acornsBtn, "acorns:");
  const level = el("button", "", { id: "level", type: "button" });
  link(level, "level:");
  const levelUp = el(
    "button",
    "k-btn wood",
    { id: "levelup", type: "button", "aria-label": `Buy XP, ${acornsSaid(ECONOMY.xpCost)}`, onclick: a.levelUp },
    pic(glyph("up")),
    el("span", "wide-only", { text: "Buy XP" }),
    acorns(ECONOMY.xpCost),
  );
  tip(levelUp, "Buy XP", () => `${ECONOMY.xpBought} XP for ${ECONOMY.xpCost} acorns.`);
  const setOut = el(
    "button",
    "k-btn",
    { id: "setout", type: "button", onclick: a.setOut },
    pic(glyph("swords")),
    "Set out",
  );
  const plan = el(
    "div",
    "",
    { id: "plan" },
    // In the order they are read, left to right, for Tab: the left column, the acorns over the cards, the right column.
    level,
    rustle,
    levelUp,
    acornsBtn,
    // Five empty slots until there is a run: the panel has its height from the start, which the table is fitted above.
    el("div", "", { id: "stall" }, ...Array.from({ length: 5 }, emptySlot)),
    hold,
    setOut,
    // What letting a carried figure go does, over the cards only: the level and the acorns stay in view.
    el("div", "k-over", { id: "sellhint" }),
  );

  const fightbar = fightBar(a);

  add(
    document.body,
    hud,
    el("div", "k-tip", { id: "foe", hidden: true }),
    el(
      "div",
      "",
      { id: "bottom" },
      // The one polite live region: a refusal or a line of news is read out once.
      el("div", "", { id: "says", role: "status", "aria-atomic": "false" }),
      el("div", "", { id: "traits" }),
      // At the top right on a wide window; on a phone, beside the traits over the stall (`raid.css`).
      el("div", "", { id: "rack" }),
      el("div", "k-panel", { id: "shop" }, plan, fightbar),
    ),
  );
  watch(() => renderPurse());
  renderPurse();
}

/** Leaf from the guild's ledger, and the Coins Leaf holds for the member (the kit's purse). */
export function renderPurse(): void {
  const purse = byId("purse");
  if (!purse) return;
  purse.replaceChildren(amount("leaf", balance().leaf), amount("coin", balance().coins));
}

/** A line of news at the table: a refusal, in the rules' own words. Three at most, the oldest giving way. */
export function toast(text: string, tone: "coral" | "gold" | "leaf" = "coral"): void {
  const says = byId("says");
  if (!says) return;
  while (says.children.length > 2) says.firstElementChild?.remove();
  const line = el("div", `k-toast ${tone === "gold" ? "" : tone}`.trim(), { text });
  says.append(line);
  window.setTimeout(() => lineGone(line), 2200);
}

/** Low health, shown in coral: a quarter of what the run starts with, or less (5 of the raid's 20, 25 of versus's 100). */
const low = (run: RunView, n: number): boolean => n * 4 <= mostResolve(run.versus);

function renderResolve(run: RunView): void {
  const node = byId("resolve");
  if (!node) return;
  const n = shownCounts(S.screen, run).resolve;
  const next = String(n);
  if (uiMemo.resolve === next) return;
  uiMemo.resolve = next;
  const was = node.dataset.n;
  node.replaceChildren(icon("heart"), el("b", low(run, n) ? "k-coral" : "", { text: next }));
  node.setAttribute("aria-label", `Health ${n}`);
  node.dataset.n = next;
  if (was !== undefined && was !== next) replay(node, "k-bump");
}

/** The strip's chips, one for each trait, kept from one drawing to the next so the pointer on one is not lost. */
const chips = new Map<TraitId, HTMLButtonElement>();
function chipFor(trait: TraitId): HTMLButtonElement {
  let chip = chips.get(trait);
  if (!chip) {
    chip = el("button", "k-chip trait", { type: "button", "data-trait": trait, "aria-pressed": "false" });
    // Its card goes to its side, so the rest of the strip stays in view.
    link(chip, traitRef(trait), { side: true });
    chips.set(trait, chip);
  }
  return chip;
}

function renderTraits(run: RunView): void {
  const box = byId("traits");
  if (!box) return;
  const states = traitsNow(run);
  const key = traitsDrawn(run, states);
  // A step that has gone up since the last look is an event: the chip lights and the figures answer.
  const ups = traitSteps.look(run, S.runs);
  if (S.screen.at === "plan") {
    for (const up of ups) asks?.traitOn(up.trait, up.step);
  }
  const lit = ups.map((u) => u.trait);
  if (key === traitKey && lit.length === 0) return;
  traitKey = key;
  const wanted = new Set(states.map((t) => t.trait));
  for (const [trait, chip] of chips) if (!wanted.has(trait)) chip.remove();
  states.forEach((state, i) => {
    const spec = traitIn(catalogOf(run), state.trait);
    const shown = ownTraitCount(run, state.trait);
    const chip = chipFor(state.trait);
    chip.classList.toggle("lit", state.step > 0);
    chip.classList.toggle("top", shown.steps.length > 0 && state.step >= shown.steps.length);
    // On a phone the chip shows no name: it is said all the same.
    chip.setAttribute("aria-label", `${spec.name} ${countWords(shown)}`);
    chip.replaceChildren(
      pic(traitIcon(state.trait)),
      el("b", "", { text: countWords(shown) }),
      el("span", "name", { text: spec.name }),
    );
    // Moved only when out of place: a chip under the pointer stays where it is.
    if (box.children[i] !== chip) box.insertBefore(chip, box.children[i] ?? null);
    if (lit.includes(state.trait)) replay(chip, "woke");
  });
  paintLight();
}

/** A place on the stall with nothing in it: a hollow the size of a card. */
const emptySlot = (): HTMLElement => el("div", "k-slot offer gone");

/** A figure's traits on its card, one to a line: the sign, and its name where the card has room (raid.css). */
const traitLines = (run: RunView, kind: FigureId): HTMLElement =>
  el(
    "div",
    "traits",
    {},
    ...traitsOf(catalogOf(run), kind).map((t) =>
      el("span", "tr", {}, pic(traitIcon(t)), el("span", "tn", { text: traitIn(catalogOf(run), t).name })),
    ),
  );

/**
 * The stall: cards of one size whatever they hold (raid.css), an offer bought leaving a hollow of the
 * same size, so that the panel under the table never changes size and the table above it never moves.
 */
function renderStall(run: RunView): void {
  const stall = byId("stall");
  if (!stall) return;
  // During a fight #plan is visibility:hidden; keep existing offers holding its height and rebuild when planning resumes.
  if (S.screen.at === "fight" && stall.childElementCount > 0) return;
  const key = stallDrawn(run);
  const cat = catalogOf(run);
  if (key === stallKey) return;
  stallKey = key;
  stall.replaceChildren();
  stall.style.setProperty("--n", String(run.stall.length));
  run.stall.forEach((kind, i) => {
    if (!kind) {
      stall.append(emptySlot());
      return;
    }
    const spec = figureIn(cat, kind);
    const price = priceOf(run, i);
    const have = twins(run, kind);
    const owned = pieces(run).some((p) => p.kind === kind);
    const level = runTag(run, kind);
    level?.classList.add("tab");
    const card = el(
      "button",
      `offer k-tier-${spec.tier}${canBuy(run, i) ? "" : " cant"}${have >= 2 ? " lit" : ""}`,
      { type: "button", "data-offer": i, "aria-label": `${nameOf(cat, kind)}, ${acornsSaid(price)}` },
      el(
        "div",
        "art",
        {},
        figPic(portrait(kind)),
        traitLines(run, kind),
        owned
          ? el("span", `have${have >= 2 ? " ready" : ""}`, { text: have >= 2 ? "3!" : have === 1 ? "2" : "+" })
          : null,
        level,
      ),
      el(
        "div",
        "foot",
        {},
        el("span", "name", { text: nameOf(cat, kind) }),
        el("span", `k-cur cost${price < spec.tier ? " cut" : ""}`, {}, icon("acorn-sm"), String(price)),
      ),
    );
    // Tapping an offer buys it; a finger kept on it asks what it is.
    link(card, figureRef(kind), { acts: true });
    stall.append(card);
  });
  paintLight();
}

function purseKey(run: RunView, shown: ReturnType<typeof shownCounts>, s: ReturnType<typeof savings>): string {
  const on = chairsOn(run);
  const odds = stallOdds({ ...run, level: shown.level });
  return `${currentRunId()}|${shown.acorns}|${s.most}|${s.per}|${Math.abs(run.streak) >= 2 ? run.streak : 0}|${shown.level}|${shown.xp}|${on}|${fieldCap(run)}|${run.board.filter((p) => p !== null).length - on}|${run.era}|${odds.join(",")}`;
}

function renderLevelBox(level: HTMLElement, run: RunView, lv: number, xp: number): void {
  const need = lv >= MAX_LEVEL ? 0 : (ECONOMY.levelXp[lv - 1] ?? 0);
  const bar = el(
    "div",
    "k-bar leaf",
    {},
    el("i", "", { style: `--v:${need > 0 ? Math.round((xp / need) * 100) : 100}%` }),
  );
  const wasLv = level.dataset.n;
  level.replaceChildren(
    el("b", "", { text: `Level ${lv}` }),
    bar,
    el("span", "k-dim", { text: need > 0 ? `${xp}/${need}` : "top" }),
    chairsTaken(run),
    oddsRow({ ...run, level: lv }),
  );
  level.setAttribute("aria-label", need > 0 ? `Level ${lv}, ${xp}/${need} XP` : `Level ${lv}`);
  level.dataset.n = String(lv);
  if (wasLv !== undefined && Number(wasLv) < lv) replay(level, "k-bump");
}

function renderPurseSide(run: RunView): void {
  const node = byId("acorns");
  const level = byId("level");
  if (!node || !level) return;
  const shown = shownCounts(S.screen, run);
  const s = savings(run);
  const pKey = purseKey(run, shown, s);
  if (uiMemo.purse === pKey) return;
  uiMemo.purse = pKey;
  const n = shown.acorns;
  const streak = Math.abs(run.streak) >= 2 ? run.streak : 0;
  const piles = el("span", "piles", {});
  const held = Math.min(s.most, Math.floor(n / s.per));
  for (let i = 0; i < s.most; i++) piles.append(el("i", i < held ? "pile on" : "pile"));
  const was = node.dataset.n;
  const mark =
    streak === 0
      ? null
      : el(
          "span",
          `streak ${streak > 0 ? "won" : "lost"}`,
          {},
          pic(glyph(streak > 0 ? "flame" : "frost")),
          String(Math.abs(streak)),
        );
  node.replaceChildren(
    el("span", "count", {}, el("span", "k-cur big", {}, icon("acorn"), String(n)), mark),
    piles,
    el("span", "k-dim interest", { text: held > 0 ? `+${held} a room` : `+1 at ${s.per}` }),
  );
  node.setAttribute("aria-label", acornsSaid(n));
  node.dataset.n = String(n);
  if (was !== undefined && Number(was) < n) replay(node, "k-bump");
  renderLevelBox(level, run, shown.level, shown.xp);
}

/**
 * Fills a button again only when what it says has changed: with a mouse, a press on a button whose
 * insides are replaced before it is let go makes no click.
 */
function face(node: HTMLElement, says: string, ...kids: Node[]): void {
  if (node.dataset.says === says) return;
  node.dataset.says = says;
  node.replaceChildren(...kids);
}

function renderActs(run: RunView): void {
  const rustle = byId("rustle");
  const hold = byId("holdbtn");
  const levelUp = byId("levelup");
  const setOut = byId("setout");
  if (!rustle || !hold || !levelUp || !setOut) return;
  const cost = rustleCost(run);
  const free = run.rustles > 1 ? `Free x${run.rustles}` : "Free";
  face(
    rustle,
    cost === 0 ? free : String(cost),
    pic(glyph("rustle")),
    el("span", "wide-only", { text: "Reroll" }),
    cost === 0 ? el("span", "", { text: free }) : acorns(cost),
  );
  rustle.setAttribute("aria-label", `Reroll, ${cost === 0 ? free.toLowerCase() : acornsSaid(cost)}`);
  rustle.classList.toggle("off", run.acorns < cost);
  hold.setAttribute("aria-pressed", String(run.held));
  hold.classList.toggle("down", run.held);
  levelUp.classList.toggle("off", run.level >= MAX_LEVEL || run.acorns < ECONOMY.xpCost);
  setOut.classList.toggle("off", fielded(run) === 0);
}

function renderFightBar(run: RunView): void {
  panelTally?.across(run.foe);
  for (const tab of document.querySelectorAll<HTMLElement>("#speeds [data-speed]")) {
    tab.setAttribute("aria-selected", String(Number(tab.dataset.speed) === S.prefs.speed));
  }
}

/** Draws the interface again from the run. */
export function renderTable(): void {
  document.body.dataset.mode = S.screen.at;
  const run = S.run;
  document.body.classList.toggle("no-run", !run);
  if ((!run || S.screen.at === "front" || S.screen.at === "over") && (light.kept !== null || light.pointed !== null))
    forgetLight();
  if (!run) return;
  const picking = picksOf(run).length > 0 && S.screen.at === "plan";
  document.body.dataset.picking = picking ? "yes" : "no";
  // While a pick waits, the stall can do nothing: the keyboard passes it by too.
  const plan = byId("plan");
  if (plan) plan.inert = picking;
  const last = byId("lastfight");
  // Off rather than gone: its room in the bar is held, so the health and the corner never slide.
  if (last) last.toggleAttribute("data-off", S.screen.at !== "plan" || run.last === null || picksOf(run).length > 0);
  const inFight = S.screen.at === "fight";
  if (inFight && !uiMemo.wasFight) {
    // Let the data-mode="fight" transition paint before populating the 16 tally rows during run-in.
    talliedAt = V.t - 0.15;
    uiMemo.stream.reset();
    panelTally?.clear();
  }
  uiMemo.wasFight = inFight;
  if (S.screen.at === "front" || S.screen.at === "over") {
    renderFoe(facing(S.screen, run));
    return;
  }
  uiMemo.runId = currentRunId();
  renderTrack(run);
  renderResolve(run);
  renderTraits(run);
  renderRack(run);
  renderStall(run);
  renderPurseSide(run);
  renderActs(run);
  renderFightBar(facing(S.screen, run));
  placeRack(run);
  renderFoe(facing(S.screen, run));
}

export function forgetTable(): void {
  uiMemo.stream.reset();
  uiMemo.wasFight = false;
  talliedAt = -9;
  forgetLight();
  traitSteps.forget();
  if (uiMemo.runId === currentRunId()) return;
  stallKey = traitKey = uiMemo.resolve = uiMemo.purse = "";
  forgetFoe();
  forgetRack();
  forgetRackPlace();
  forgetTrack();
}
/** Clears board-local highlight and trait-step state when scouting another seat. */
export function forgetScout(): void {
  forgetLight();
  traitSteps.forget();
}
let panelTally: TallyView | null = null;
function renderTally(): void {
  const units = fightUnits();
  const { rows, changed, reset } = uiMemo.stream.update(
    fightEvents(),
    units.map((u) => u.id),
  );
  if (reset) panelTally?.clear();
  if (changed) panelTally?.show(fightCatalog() ?? catalogFor(S.run), units, rows);
}
let talliedAt = -9;

export function stepTable(): void {
  const waiting = busy() ? "yes" : "no";
  if (document.body.dataset.busy !== waiting) document.body.dataset.busy = waiting;
  if (S.screen.at === "fight" && V.t - talliedAt > 0.35) {
    talliedAt = V.t;
    renderTally();
  }
}

export function wakeChip(trait: string): void {
  const chip = document.querySelector<HTMLElement>(`#traits [data-trait="${trait}"]`);
  if (chip) replay(chip, "woke");
}
