/**
 * The new-player guide for Guild Town: a short, skippable tour of the main places in town, shown
 * once on a player's first arrival and replayable any time from Settings. While the country is open
 * and the town has its gate (`countrygate.ts`), the gate is the tour's last stop.
 *
 * Eligibility uses one server truth (`view.arrival.first`, which `packages/town` computes from
 * `seenAt === 0` and sets to `seenAt > 0` on the player's first `welcome`, never reset across
 * days) plus a per-player browser marker (`town.guide.v1.<id>` via `packages/kit/src/keep.ts`).
 */

import { DAILY_CHEST } from "@sequoia-leaf/core";
import { dialog, dialogOpen } from "@sequoia-leaf/kit/dialog.ts";
import { $, el, icon as glyph, replay, shown } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import type { Pt, Rect } from "@sequoia-leaf/kit/util.ts";
import type { TownView } from "@sequoia-leaf/town";
import { piece, place } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { hasGate } from "./countrygate.ts";
import { after, G, hooks, show } from "./game.ts";
import { closeCard, closePanel, dirtyCovered, slot } from "./hud.ts";
import { icon } from "./sprites.ts";
import { props } from "./town.ts";

/** One stop on the Guild Town guide. */
export interface GuideStep {
  readonly id: string;
  readonly place: PlaceId;
  readonly title: string;
  readonly text: string;
  /** Where the camera focuses for this stop, in town pixels. */
  readonly at: Pt;
  /** Where the pulsing ground ring sits, in town pixels. */
  readonly ring: Pt;
  /** Fallback highlight box in town pixels if no prop hit box is found. */
  readonly fallback: Rect;
  /**
   * Its card at the top of the screen, not over the dock, where the screen is wider than the card: a stop
   * at the town's bottom edge, where a card at the bottom would take the view past the edge, onto what the
   * town does not paint either side of it (`hud.ts`'s `covered`). A phone's card covers the whole width.
   */
  readonly high?: true;
}

const WORKS = piece("works");
const STUMP = piece("great-stump");
const GROVE = piece("grove");
const TREASURY = piece("treasury");
const BOARD = piece("quest-board");
const FIRE = piece("fire");

/** The stops on the Guild Town tour, in order. */
export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: "works",
    place: "works",
    title: "The Works",
    text: "Look for the gear sign on the north road. Build belts and machines in your own yard to fill orders and earn Coins. The gnomes say it is safe, mostly.",
    at: { x: WORKS.x + 52, y: WORKS.y - 22 },
    ring: place("works").stand,
    fallback: { x: WORKS.x, y: WORKS.y - 54, w: 104, h: 58 },
  },
  {
    id: "raid",
    place: "table",
    title: "The Little Raid",
    text: "Over on the east side, our auto-battler is carved right into a great stump. Draft figures, stack traits and watch them scrap, solo or with friends. To come back later, walk east to the stump. You can also tap its button on the bar at the bottom. That button shows a round board with a red piece.",
    at: { x: STUMP.x, y: STUMP.y - 12 },
    ring: place("table").stand,
    fallback: { x: STUMP.x - 24, y: STUMP.y - 36, w: 48, h: 44 },
  },
  {
    id: "grove",
    place: "grove",
    title: "The Grove",
    text: "Down on the west lawn stands the Grove stone. Spend Leaf here to pull new figures for The Little Raid. They wait in your camp's Storage.",
    at: { x: GROVE.x, y: GROVE.y - 12 },
    ring: place("grove").stand,
    fallback: { x: GROVE.x - 18, y: GROVE.y - 44, w: 36, h: 48 },
  },
  {
    id: "treasury",
    place: "treasury",
    title: "The Treasury",
    text: `Back on the north road, Cinfy runs the guild shop and insists the gold is load-bearing. Spend Leaf on tomes, aspects and LE, and tap the chest out front once a day for ${DAILY_CHEST} free Coins.`,
    at: { x: TREASURY.x + 48, y: TREASURY.y - 20 },
    ring: place("treasury").stand,
    fallback: { x: TREASURY.x, y: TREASURY.y - 52, w: 96, h: 56 },
  },
  {
    id: "square",
    place: "quests",
    title: "The Square",
    text: "Right in the middle of town, the quest board tracks your guild quests and patch notes, and the fire is where everyone hangs out. Walk up to any spot, or tap its icon on the bar below to jump straight there.",
    at: { x: Math.round((BOARD.x + 22 + FIRE.x) / 2), y: Math.round((BOARD.y + FIRE.y) / 2) - 8 },
    ring: { x: FIRE.x, y: FIRE.y - 4 },
    fallback: { x: BOARD.x - 2, y: BOARD.y - 40, w: 48, h: 44 },
  },
];

/** Guild Town's gate out to the country, the tour's last stop while the town has it: asked for only then. */
function gateStep(): GuideStep {
  const gate = piece("country-gate");
  return {
    id: "country",
    place: "country",
    title: "Guild Town's gate",
    text: "At the bottom of town, this gate leads out to the country: the capital's square and the land round it. Your yard can have a home of its own out there, on a free site.",
    at: { x: gate.x, y: gate.y - 40 },
    ring: place("country").stand,
    fallback: { x: gate.x - 24, y: gate.y - 52, w: 48, h: 54 },
    high: true,
  };
}

/** The stops of the tour: the town's own, and while the town has the country's gate, the gate last. */
export const guideSteps = (): readonly GuideStep[] => (hasGate() ? [...GUIDE_STEPS, gateStep()] : GUIDE_STEPS);

/** Browser storage key prefix for remembering a player has seen or skipped the town guide. */
export const GUIDE_PREFIX = "town.guide.v1.";

export const guideKey = (playerId: string): string => `${GUIDE_PREFIX}${playerId}`;

export const guideSeen = (playerId: string): boolean => playerId !== "" && keptText(guideKey(playerId)) !== null;

export function markGuideSeen(playerId: string): void {
  if (playerId !== "") keepText(guideKey(playerId), "1");
}

/** The server's first-arrival signal on `TownView`: true only before the player's first `welcome`. */
export type ArrivalView = Pick<TownView, "arrival">;

/** Whether the page URL asks to head straight to a camp (`?camp=...`). */
export const hasCampLink = (): boolean =>
  typeof location !== "undefined" && new URLSearchParams(location.search).get("camp") !== null;

/** Whether the guide should open automatically for this player on arrival. */
export function shouldAutoShowGuide(view: ArrivalView, playerId: string): boolean {
  return playerId !== "" && view.arrival.first && !guideSeen(playerId);
}

// ---------- live guide state ----------

interface TourState {
  step: number;
  playerId: string;
  release: (() => void) | null;
  pending: boolean;
  away: number;
  canOpen: () => boolean;
}

const tour: TourState = {
  step: -1,
  playerId: "",
  release: null,
  pending: false,
  away: 0,
  canOpen: () => true,
};

/** Whether the guide may open right now: on the town stage, not heading away, and with no dialog on top. */
export const canOpenGuide = (): boolean => G.where === "town" && tour.away === 0 && !dialogOpen() && tour.canOpen();

/** Marks a pending navigation away from town (e.g. `?camp=` link or async camp/grove open), closing any active guide. */
export function setHeadingAway(away: boolean): void {
  tour.away = Math.max(0, tour.away + (away ? 1 : -1));
  if (tour.away > 0) closeGuide(true);
}

/** Whether the town guide is currently open. */
export const guideActive = (): boolean => tour.step >= 0;

/** The current step of the guide, or null when closed. */
export const guideStep = (): GuideStep | null => (tour.step >= 0 ? (guideSteps()[tour.step] ?? null) : null);

/** Finds the world highlight box for a step: its primary prop's hit box, else the step's fallback. */
function highlightBox(step: GuideStep): Rect {
  const match = props.find((p) => p.place === step.place && p.hit !== null);
  return match?.hit ?? step.fallback;
}

/** Updates `show.guide` so the camera glides and the canvas highlights the active step. */
function syncWorld(step: GuideStep | null): void {
  show.guide = step ? { at: step.at, ring: step.ring, box: highlightBox(step), place: step.place } : null;
}

/** Handles keyboard shortcuts while the guide is open: Left/Right arrows step through it. */
function onGuideKey(e: KeyboardEvent): boolean {
  if (e.key === "ArrowRight") {
    e.preventDefault();
    stepGuide(1);
    return true;
  }
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    stepGuide(-1);
    return true;
  }
  return false;
}

/** Renders the current guide step into `#guide` and keeps keyboard focus cleanly inside it. */
function renderGuide(focusRole: "next" | "back" = "next"): void {
  const root = $("guide");
  const step = guideStep();
  if (!step) {
    root.hidden = true;
    root.replaceChildren();
    dirtyCovered();
    return;
  }
  const index = tour.step;
  const count = guideSteps().length;
  const last = index === count - 1;
  const title = el("h2", "k-title", { text: step.title });
  const counter = el("span", "k-s k-dim", { text: `${index + 1} / ${count}` });
  const closeBtn = el(
    "button",
    "k-btn wood icon sm",
    { type: "button", "aria-label": "Skip guide", "data-guide": "close", onclick: () => closeGuide() },
    glyph("close"),
  );
  const skipBtn = el("button", "k-btn wood sm", {
    type: "button",
    "data-guide": "skip",
    text: "Skip",
    onclick: () => closeGuide(),
  });
  const backBtn =
    index > 0
      ? el("button", "k-btn wood sm", {
          type: "button",
          "data-guide": "back",
          text: "Back",
          onclick: () => stepGuide(-1),
        })
      : null;
  const nextBtn = el("button", "k-btn sm", {
    type: "button",
    "data-guide": "next",
    text: last ? "Done" : "Next",
    onclick: () => stepGuide(1),
  });
  root.replaceChildren(
    el(
      "div",
      "k-row guide-head",
      {},
      slot(shown(icon(step.place), 1), 22),
      el("div", "k-grow guide-title", {}, title, counter),
      closeBtn,
    ),
    el("p", "k-read guide-body", { text: step.text }),
    el("div", "k-row guide-foot", {}, skipBtn, el("span", "k-grow"), backBtn, nextBtn),
  );
  root.dataset.step = step.id;
  root.classList.toggle("high", step.high === true);
  root.hidden = false;
  replay(root, "k-rise");
  dirtyCovered();
  if (!tour.release) tour.release = dialog(root, title, () => closeGuide(), onGuideKey);
  else root.setAttribute("aria-labelledby", title.id || (title.id = "guide-title"));
  const target = focusRole === "back" && backBtn ? backBtn : nextBtn;
  target.focus({ preventScroll: true });
}

/** Moves forward or backward by `delta` steps, closing when moving past the last step. */
export function stepGuide(delta: 1 | -1): void {
  if (!guideActive()) return;
  const next = tour.step + delta;
  if (next < 0) return;
  if (next >= guideSteps().length) {
    closeGuide();
    return;
  }
  tour.step = next;
  sfx.tap();
  syncWorld(guideStep());
  renderGuide(delta < 0 ? "back" : "next");
}

/** Opens the town guide from step 1 when in town and no dialog is open; returns whether it opened. */
export function openGuide(playerId = tour.playerId): boolean {
  if (playerId !== "") tour.playerId = playerId;
  if (!canOpenGuide()) return false;
  tour.pending = false;
  closePanel();
  closeCard();
  tour.step = 0;
  sfx.open();
  syncWorld(guideStep());
  renderGuide("next");
  return true;
}

/** Closes the guide, unregisters its keyboard layer and clears any queued tour; marks seen if it was active. */
export function closeGuide(quiet = false): boolean {
  tour.pending = false;
  if (!guideActive()) return false;
  markGuideSeen(tour.playerId);
  tour.step = -1;
  syncWorld(null);
  const done = tour.release;
  tour.release = null;
  renderGuide();
  done?.();
  if (!quiet) sfx.close();
  return true;
}

/**
 * Starts the guide automatically on a player's first town arrival unless heading elsewhere or a
 * dialog is open; always records their id for later replays from Settings.
 */
export function maybeStartGuide(view: ArrivalView, playerId: string): boolean {
  tour.playerId = playerId;
  if (!shouldAutoShowGuide(view, playerId) || hasCampLink()) return false;
  return openGuide(playerId);
}

/** Queues the guide to open once back in town with no dialog open. */
export function queueGuide(): void {
  tour.pending = true;
}

/** Opens a queued guide once town is on stage and no dialog is open; stays queued while a dialog is up. */
export function flushQueuedGuide(): boolean {
  if (!tour.pending || !canOpenGuide()) return false;
  tour.pending = false;
  return openGuide();
}

/** Wires the town hook and optional stage gate so leaving town or opening a panel closes the guide cleanly. */
export function initGuide(canOpen: () => boolean = () => true): void {
  tour.canOpen = canOpen;
  tour.away = 0;
  hooks.closeGuide = () => {
    closeGuide(true);
  };
}

/**
 * Opens a tour queued from Settings once the town is on stage: back from a camp or the Grove, the
 * town is still fading in when it is put on, so it tries again a few times a second, for 10 s at most.
 */
export function flushWhenPlaying(tries = 40): void {
  if (flushQueuedGuide() || !tour.pending || tries <= 0) return;
  after(0.25, () => flushWhenPlaying(tries - 1));
}
