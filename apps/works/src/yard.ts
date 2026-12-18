/**
 * The yard on the page. The yard is Leaf's: its clock, its till and its Coins. The page opens it
 * from the guild's server (`openYard`), holds a copy (`S.home`: the home, its outposts in it) that it
 * runs with the same rules ahead of Leaf, and sends everything the member does as a command (`doNow`),
 * done to the copy at once and carrying the tick the copy stood at, and the site of the outpost of
 * theirs they stand in (`S.world`), if they stand in one.
 *
 * The copy is kept in step with Leaf's yard by a check. The page's link to Leaf is one value
 * (`sync.ts`): closed, in step, giving way to Leaf's yard, or ended.
 *
 * - In step. With each command sent the page keeps the copy's tick and check just after it. Leaf
 *   answers a batch with its clock and its yard's tick and check after the batch (`Heard`), not the
 *   yard. When Leaf did what the page did, at the same tick, the two checks are of the same moment:
 *   alike, the page only puts on its board the orders Leaf has hung that are new to it (`hung`:
 *   only Leaf can draw them, holding the seed), which count a few seconds after they are hung
 *   (`ORDER_WAITS`), so the copy has them in time.
 *   A room reconnect or an accepted command that reached Leaf late calls for a fresh read in
 *   the background. Until it arrives the member can keep working, as with any pending command.
 * - Giving way, now and then, when the copy must take Leaf's yard: checks that differ, a command
 *   Leaf turned down or did earlier, an order heard of after it began to count, a tab away
 *   over a minute, a yard staged from outside, another page of the owner's acting. The yard takes no
 *   input (`gate`; `doNow` refuses too, for scripts) and the copy stands still; what was already
 *   handed to the kit goes to Leaf and is answered; then Leaf's yard is read, as when the page opens,
 *   and again every couple of seconds while that fails for a moment, and becomes the copy (`take`).
 *
 * Every page of the yard, the owner's own and a visitor's, goes into the yard's room on Leaf
 * (`joinVisit`), where Leaf tells each batch it keeps of it (`hearDid`), with each command's id. The
 * owner's page lets its own go, and takes Leaf's yard when another of the owner's pages (another
 * tab, another device) did something: the copy runs at Leaf's clock, and cannot do it at the tick it
 * was done. A check that differs is a fault in the rules or the check, counted and told to Leaf,
 * only when no other page's batch came between (`heard`, by Leaf's revision). Live keeps one
 * connection for a player, so of the owner's pages only the last opened is in the room; one that is
 * not finds out at its next command, as before, and counts nothing for it.
 *
 * Each frame (`runYard`), the copy is run on to Leaf's tick now, which is the tick Leaf last gave
 * plus one for each tenth of a second since, never earlier than one already shown. Coins are Leaf's
 * ledger's: the number the Works shows is the purse's and the whole Coins in the copy's till. Only
 * the screen's own settings stay in the browser.
 *
 * What is done is done to the copy as the rules' `Act`, with things, kinds, plots and goals as
 * numbers, and goes to Leaf as the rules write it (`writeCommand`), by name.
 *
 * A visit (`S.visiting`) opens somebody else's yard as Leaf gives a visitor it and sends nothing
 * (`doNow` refuses). It follows the yard live (`Follow`): its copy runs a little behind Leaf's clock
 * (`hold`), so that it hears of a command before it reaches the command's tick, and does each command
 * there; at the tick of each answer it holds itself to Leaf's check, and puts the orders Leaf hung
 * on its board, as the owner's page does. A batch at or under the revision the copy stands at (one a
 * read already holds) is let go. Leaf's word that comes after the copy passed its tick, a command the
 * copy refuses, or a check that differs, is a copy that is not Leaf's yard: it takes Leaf's yard as
 * above, and a copy that heard too late is held further behind from then on. It reads the yard
 * again every few minutes as well, and every few seconds while it hears nothing live.
 */

import type { Done } from "@sequoia-leaf/core";
import {
  type Act,
  ALL_KINDS,
  check,
  type Command,
  decode,
  drain,
  hear,
  type Heard,
  hearNames,
  isGraded,
  isMeasuring,
  keepLast,
  kindName,
  kindNamed,
  type Land,
  type Landing,
  LEAD,
  MILLI,
  type News,
  readAnswer,
  readCommand,
  readNotes,
  readView,
  type Standing,
  stepTo,
  stillAt,
  TICK_MS,
  TOP,
  type Turned,
  type View,
  type Wired,
  writeCommand,
  type Yard,
  yardAt,
  yardsOf,
} from "@sequoia-leaf/factory";
import { unask } from "@sequoia-leaf/kit/dom.ts";
import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { screenFrameMs } from "@sequoia-leaf/kit/pace.ts";
import { type Answered, fitsBody, openPlay, type Play, type Trouble } from "@sequoia-leaf/kit/play.ts";
import { balance } from "@sequoia-leaf/kit/purse.ts";
import { joinVisit, type LiveRoom } from "@sequoia-leaf/kit/realtime.ts";
import { scope, timedTask } from "@sequoia-leaf/kit/scope.ts";

import { readForPlay, runOn } from "./catch-up.ts";
import { showCatching } from "./catching.ts";
import { streetLink } from "./city/network.ts";
import { commanded, keepCounts } from "./counters.ts";
import { attachLive, detachLive, onLiveJoined, onLiveLeft, onLiveStatus, onLiveWelcome } from "./figure/others.ts";
import { beyondReach } from "./figure/reach.ts";
import { type Follow, followTo, tell, unfollowed, VISIT_HOLD, VISIT_SLACK } from "./following.ts";
import { fetchLands, holdsLands, lands, ownLands } from "./lands.ts";
import { playCopy } from "./layout-revision.ts";
import { activeYard } from "./outposts/active.ts";
import { buildsOn } from "./outposts/builds-on.ts";
import { spent } from "./spent.ts";
import { S } from "./state.ts";
import { inSteps } from "./steps.ts";
import {
  ASK_EVERY,
  askDue,
  leafOf,
  type Link,
  type LinkEvent,
  type Room,
  type RoomEvent,
  roomStep,
  step,
} from "./sync.ts";
import { ZOOM } from "./zoom.ts";

const SCREEN = "works.screen.v1";
/** How far behind Leaf's clock the copy may be run on to; further (a tab put away), Leaf's yard is fetched instead. */
const BEHIND_MOST = 600;
/** How long a frame may spend running the copy on, in milliseconds: the rest waits for the next frame. */
const RUN_MS = 2;
/**
 * The tick the copy was last being run on to: a command done before it gets there finishes the run
 * first (`doNow`), and what those ticks made known (`told`) is handed back by the next frame's
 * `runYard`, first, as if that frame had run them.
 */
const target: { tick: number; told: News[] } = { tick: 0, told: [] };

/** How often the till is paid in while it holds a whole Coin. */
const COLLECT_EVERY = 60_000;
/** While a design waits for its measure, how often Leaf is asked (well inside the time a measure is on its way), and for how long before the minute's collect is left to find it. */
const MEASURE_EVERY = 2_000;
const MEASURE_FOR = 90_000;
/** When the member's designs began to wait for a measure, on the page's clock; -1 while none does. */
const measuring = { since: -1 };
/** How often a visit reads the yard from Leaf again: now and then while Leaf tells it what it does, often while it does not. */
const VISIT_EVERY = { live: 5 * 60_000, alone: 15_000 };
/** What the screen itself remembers between visits: nudges already taken, the zoom, and the grade chosen for each kind of piece, by its name. */
export interface Screen {
  taught: string[];
  /** The yard's zoom, as the member left it: steps from the screen's own. */
  zoom: number;
  /**
   * The country's zoom, kept by a page opened by Guild Town's gate (`wander.ts`), apart from the yard's so
   * that neither is taken up by the other: the Works' door opens on the yard as the member left the yard.
   * None until kept; with the country shut no page opens by the gate, and it is never kept.
   */
  square?: number;
  grades: Record<string, number>;
  borders?: boolean;
  /** Filled side orders are handed over by the page itself while it is open (`auto.ts`): on this device only. */
  autoHandOver?: boolean;
  /** Whether belt arrows move or stand still, once the player has chosen (`arrows.ts`). */
  arrows?: "moving" | "still";
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export const screen: Screen = { taught: [], zoom: 0, grades: {} };

function parseGrades(raw: unknown): Record<string, number> {
  const grades: Record<string, number> = {};
  if (!isRecord(raw)) return grades;
  for (const [name, grade] of Object.entries(raw)) {
    const k = kindNamed(name);
    if (k !== null && isGraded(k) && typeof grade === "number" && Number.isInteger(grade) && grade > 1 && grade <= TOP)
      grades[name] = grade;
  }
  return grades;
}

/** What the screen remembered, from its text; whatever makes no sense is as a new member has it. */
/** A kept zoom, as far in or out as the camera goes and no further. */
const aZoom = (v: unknown): v is number => typeof v === "number" && v >= -ZOOM.out && v <= ZOOM.in;

/** The zoom a page opens at: by Guild Town's gate (`square`) the country's, else the yard's, each as kept; none kept by the gate, the screen's own. */
export const zoomKept = (s: Screen, square: boolean): number => (square ? (s.square ?? 0) : s.zoom);

/** Keeps the zoom a page stands at (`steps`) as its own: by Guild Town's gate the country's, else the yard's. */
export function keepZoom(s: Screen, square: boolean, steps: number): void {
  if (square) s.square = steps;
  else s.zoom = steps;
}

export function parseScreen(text: string | null): Screen {
  const out: Screen = { taught: [], zoom: 0, grades: {} };
  try {
    const raw: unknown = JSON.parse(text ?? "null");
    if (!isRecord(raw)) return out;
    if (Array.isArray(raw.taught))
      out.taught = raw.taught.filter((v): v is string => typeof v === "string").slice(0, 60);
    // As far in or out as the camera goes, and no further.
    if (aZoom(raw.zoom)) out.zoom = raw.zoom;
    if (aZoom(raw.square)) out.square = Math.round(raw.square);
    if (raw.borders === true) out.borders = true;
    if (raw.autoHandOver === true) out.autoHandOver = true;
    if (raw.arrows === "moving" || raw.arrows === "still") out.arrows = raw.arrows;
    // A grade above the first, for a kind that has grades: the first is not kept, being what a kind starts at.
    out.grades = parseGrades(raw.grades);
  } catch {
    // Nonsense in it: start with nothing remembered.
  }
  return out;
}

/** Keeps the screen's settings: with them, the grade chosen for each kind in hand. */
export function keepScreen(): void {
  screen.grades = {};
  for (const k of ALL_KINDS) if ((S.grades[k] ?? 0) > 1) screen.grades[kindName(k)] = S.grades[k] ?? 1;
  if (S.borders) screen.borders = true;
  else delete screen.borders;
  void keepText(SCREEN, JSON.stringify(screen));
}

/** A command as it goes to Leaf. */
type Sending = Wired & { readonly tick: number };
type Leaf = Play<View, Sending, News, Heard>;

/** The page's link to Leaf (`sync.ts`): closed, in step, giving way to Leaf's yard, or ended. */
let link: Link<Leaf, Sending> = { is: "closed" };
const go = (e: LinkEvent<Leaf, Sending>): void => {
  link = step(link, e);
  if (rejoining.afterRead && link.is !== "givingWay") {
    rejoining.afterRead.resolve(e.do === "took");
    delete rejoining.afterRead;
  }
};
/** How often the copy has been found not to be Leaf's yard, and how many times it has become Leaf's yard as read. */
let found = 0;
interface ReadCost {
  turns: number;
  longest: number;
  total: number;
}
const reads: { count: number; last: ReadCost | undefined } = { count: 0, last: undefined };

/** Where the page is in the yard's room on Leaf, which tells it every batch Leaf keeps of the yard. */
let room: Room<LiveRoom> = { is: "out" };
const enter = (e: RoomEvent<LiveRoom>): void => {
  room = roomStep(room, e);
};
/**
 * The highest revision of Leaf's yard the page knows of: as read, after each of its own batches,
 * and as the room tells each batch. A batch whose answer is more than one past it had another's
 * batch before it, which the room had not told yet.
 */
let seen = 0;

/** A visit's following, or none on the owner's page. */
let follow: Follow | null = null;
/** How far behind Leaf's clock the copy runs: a visit's hold, or none. */
const held = (): number => follow?.hold ?? 0;

/** Leaf's tick in its last answer, and when that came on the page's own clock. */
let base = { clock: 0, at: 0 };
/** The latest tick the page has shown. */
let shown = 0;
/** When the till was last paid in. */
let collectedAt = 0;
const refusalHearers: ((why: string) => void)[] = [];
/** Puts away whatever the member has under way, as the yard stops taking input (`gate`). */
let putAway = (): void => undefined;
const rejoining: {
  askAt: number;
  late: boolean;
  warned: boolean;
  landing?: Promise<void>;
  afterRead?: PromiseWithResolvers<boolean>;
} = {
  askAt: Infinity,
  late: false,
  warned: false,
};

/** A welcome alone says nothing changed. Keep the owner playing and a visitor looking
 * around while checking the yard. A command can overtake this read, so try again until a
 * full answer arrives. */
export function watchingYard(): void {
  leafOf(link)?.retry();
  if (link.is === "inStep") rejoining.askAt = -Infinity;
  else giveWay();
}
/** A maker's receipt is a yard change. Use the same non-blocking read as
 * a live welcome, so it leaves the counter and any reply under way alone. */
function fromStreet(state: unknown) {
  if (isRecord(state) && typeof state.sketches === "number") {
    if (link.is === "inStep" && !S.visiting && state.sketches > (S.home.makerNotes?.length ?? 0)) watchingYard();
    return;
  }
  streetLink.hear(state);
}
/** After opening, compare incoming land to the active yard before replacing the rules' copy. */
const drawn = { open: false };

/** What doing something to the yard came to: the rules' refusal, or what they did. Leaf's word on it comes with its answer (`heard`). */
export type Did = Turned | Done<Yard, News>;

/** What the yard says, and what anything the member does while Leaf's yard is being taken is refused with. */
export const CATCHING_UP = "The yard is catching up with the guild's server";
/** What a command too large to send is refused with, before it is done: Leaf would read no body that held it. */
export const TOO_MUCH = "That is too much for one go. Select a smaller area";
/** What anything the member does is refused with while the yard is saved for a new home (`saveForHome`). */
export const MOVING_HOME = "Your yard is being saved for its new home";
/** Whether the yard is held for a home being taken: it takes no command until it is let go. */
const forHome = { held: false };

/** The member the page opened the yard for (`openYard`): none before, or in a review page's own yard. */
const opener = { player: "" };
/** The member the page opened the yard for, by id: "" before it opened. */
export const member = (): string => opener.player;

/** Hears what the yard says when Leaf turned down something the page had already shown done: a sentence to show. */
export const onRefused = (fn: (said: string) => void): void => void refusalHearers.push(fn);

/**
 * What the yard says when Leaf did none of what the page sent, the yard standing on other ground than
 * the page drew (a home taken or moved from another page: `moved`): Leaf's yard is read where it
 * stands, which on another land loads the page again, and what was in hand is put away.
 */
export const MOVED = "Your yard has moved. Loading it where it stands now.";

/** The Coins the member has to spend in the Works, as Leaf will count them: the purse's, and the till's whole Coins (not in a visit). */
export const coins = (): number => balance().coins + (S.visiting ? 0 : Math.floor(S.home.till / MILLI));

/** Leaf's tick now, as the page reckons it. */
const tickAt = (now: number): number => Math.max(shown, base.clock + Math.floor((now - base.at) / TICK_MS));

/** Leaf stamps the answer before the work of opening a cold yard. While rejoining, keep
 * running from its previous clock if the new reading is still within Leaf's allowed lead.
 * Resetting to an older sample would freeze the belts for the length of the request. */
function hearClock(clock: number): void {
  const at = performance.now();
  if (rejoining.askAt !== Infinity && link.is === "inStep") {
    const ahead = tickAt(at) - clock;
    if (ahead >= 0 && ahead <= LEAD) return;
  }
  base = { clock, at };
}

/** How the member had the screen, as kept on this device: read as the page opens, with a yard or none (`wander.ts`), so what is kept as it goes is theirs. */
export function readScreen(): void {
  Object.assign(screen, parseScreen(keptText(SCREEN)));
  S.borders = screen.borders === true;
  S.grades.fill(0);
  for (const [name, grade] of Object.entries(screen.grades)) {
    const k = kindNamed(name);
    if (k !== null) S.grades[k] = grade;
  }
}

/**
 * Opens the yard from Leaf, for the member the page is signed in as (`player`), or in a visit the
 * yard visited, and goes into its room (but with `room` false). Says why it could not; after that,
 * whatever stops the page sending is told to `trouble`.
 */
export async function openYard(
  player: string,
  trouble: (why: Trouble) => void,
  opts: { readonly room: boolean; readonly unconfirmed?: (reload: () => void) => void } = { room: true },
): Promise<Trouble | null> {
  readScreen();
  opener.player = player;
  const opened = await openPlay<View, Sending, News, Heard>(
    "works",
    { view: readView, notes: readNotes, short: readAnswer, prepare: prepareRead },
    {
      player,
      ...(S.visiting ? { of: S.visiting.id } : {}),
      updateWithPending: (reload) => {
        // A lost reply can also mean the old writer already committed the command.
        // Never translate or resubmit it under the new rules.
        if (!opts.unconfirmed || !pendingEdit()) return reload();
        go({ do: "end", why: "closed" });
        opts.unconfirmed(reload);
      },
      // While Leaf brings the yard up to date, the plaque says how far along it is (`catching.ts`).
      catching: (said) => showCatching(said, S.visiting ? "theirs" : "yours"),
    },
  );
  showCatching(null);
  if ("trouble" in opened) {
    // At the lobby door a new member can visit the city before choosing their first plot.
    if (opened.trouble === "no_yard" && opts.room && !S.visiting) {
      const joined = joinVisit("works", player, {
        welcome: () => streetLink.welcome(),
        street: fromStreet,
        status: (s) => streetLink.status(s),
      });
      streetLink.attach(joined);
      enter({ do: "join", room: joined });
    }
    return opened.trouble;
  }
  // A yard on a land of its own is read with its land's record: fetched first (`lands.ts`).
  const landed = await fetchLands(opened.state);
  if (landed) await prepareRead(opened.state);
  go({ do: "open", leaf: opened });
  shown = 0;
  // A page opening on its yard builds on the home until Leaf's yard is taken: then on the yard of yours chosen (below).
  activeYard.enter(null);
  drawn.open = false;
  follow = S.visiting ? unfollowed() : null;
  // Play that has ended has no Leaf: the yard is run and taken no more, and input is let through
  // to the screen that says why.
  opened.onTrouble((why) => {
    go({ do: "end", why });
    trouble(why);
  });
  opened.onState(() => {
    read();
  });
  opened.onAnswer(heard);
  collectedAt = performance.now();
  // A land that did not come leaves the yard to be taken as Leaf's yard is asked for again (`read`).
  if (!landed) giveWay();
  else if (!take()) return "closed";
  // The yard built on: your home, or an outpost of yours chosen on the map (`outposts/builds-on.ts`); the art is its.
  activeYard.enter(S.visiting ? null : buildsOn(player, S.home));
  drawn.open = true;
  // Into the yard's room, but for a page in the country's already (a home taken where you stand, `settle.ts`):
  // Leaf holds one presence connection a player, and the country's room watches the yard's.
  if (opts.room) listen(S.visiting?.id ?? player);
  return null;
}

/**
 * The page goes into the yard's room on Leaf, to hear each batch Leaf keeps of it: a visit, to do
 * each one as the owner did it; the owner's own page, to know of what the owner's other pages do.
 * What was done before the room welcomed it was never told: at each welcome, Leaf's yard is read again.
 */
function listen(of: string): void {
  const joined = joinVisit("works", of, {
    welcome: (youId, _room, roster, restarted) => {
      onLiveWelcome(youId, roster, restarted);
      streetLink.welcome();
      enter({ do: "welcome" });
      watchingYard();
    },
    street: fromStreet,
    joined: onLiveJoined,
    left: onLiveLeft,
    did: hearDid,
    // The yard changed under the page by no batch (a home taken or moved): Leaf's yard is read again,
    // which on another land loads the page again (`take`).
    changed: () => giveWay(),
    status: (status) => {
      onLiveStatus(status);
      streetLink.status(status);
      enter({ do: "status", status });
    },
  });
  streetLink.attach(joined);
  attachLive(joined);
  enter({ do: "join", room: joined });
}

/**
 * Hears a batch Leaf kept of the yard. One at or under the revision the copy has (one a read
 * already holds, or the owner's own page's own, told as it is answered) is let go. A visit does it
 * to the copy as it reaches each command's tick, taking Leaf's clock as the batch tells it when its
 * reckoning is off by more than a little (a yard that stood still, say, and has been set going). The
 * owner's own page cannot do another page's batch at the tick it was done, being there already: it
 * takes Leaf's yard. A batch this page's rules cannot read is from rules newer than the page's,
 * which loads again.
 */
export function hearDid(rev: number, did: readonly unknown[], answer: unknown, ids?: readonly string[]): void {
  const leaf = leafOf(link);
  if (!leaf) return;
  if (!follow) {
    if (rev <= seen) return;
    seen = rev;
    const own = ids !== undefined && ids.length === did.length && ids.every((id) => leaf.owns(id));
    if (!own) giveWay();
    return;
  }
  const kept = tell(follow, rev, did, answer);
  if (kept === "old") return;
  if (kept === "unread") {
    outside.reload();
    return;
  }
  if (kept.full) giveWay();
  const { acts, after } = kept.told;
  const now = performance.now();
  const at = after.clock - follow.hold;
  if (Math.abs(at - tickAt(now)) > VISIT_SLACK) base = { clock: at, at: now };
  // Heard well before the copy reaches it, the copy may run nearer Leaf's clock, down to where it began.
  if (follow.hold > VISIT_HOLD.first && (acts[0]?.tick ?? after.tick) - tickAt(now) > VISIT_SLACK + 1) follow.hold--;
}

/**
 * Leaf's yard was read (asked for, or by the kit of itself, `sync.ts`): the copy becomes it, once the
 * page holds the record of the land it names, if any (`lands.ts`).
 */
function read(): void {
  const view = leafOf(link)?.state;
  if (!view || holdsLands(view)) {
    delete rejoining.landing;
    took();
    return;
  }
  // From before its land is asked for until the yard is taken, nothing is done to the copy Leaf's
  // yard is to replace. A land that does not come leaves the copy giving way: Leaf's yard is asked
  // for again in a moment (`ask`), and its land with it.
  giveWay();
  rejoining.landing = takeWhenLanded(view);
}

// A prepared read belongs only to that reply. The kit can still discard it
// if a press overtook it. Neither the copy nor the land holdings change here.
const prepared = new WeakMap<View, { yard: Yard | null; cost: ReadCost }>();

async function prepareRead(view: View): Promise<void> {
  if (!holdsLands(view)) return;
  const reading = scope().child();
  const cost = { turns: 0, longest: 0, total: 0 };
  try {
    const yard = await inSteps(
      readForPlay(view.yard, lands, S.site, () =>
        drawn.open && !follow && link.is === "inStep" && shown <= view.clock + LEAD ? Math.min(view.clock, shown) : 0,
      ),
      reading,
      (from, to) => {
        spent.window?.between("yard read", from, to);
        cost.turns++;
        cost.longest = Math.max(cost.longest, to - from);
        cost.total += to - from;
      },
      drawn.open ? Math.min(screenFrameMs(), 1000 / 60) : 0,
    );
    prepared.set(view, { yard, cost });
  } finally {
    reading.close();
  }
}

/** Takes Leaf's yard once the land it names has come, if the copy is still giving way for it. */
async function takeWhenLanded(requested: View): Promise<void> {
  if (!(await fetchLands(requested)) || link.is !== "givingWay" || link.leaf.state.yard !== requested.yard) return;
  const view = link.leaf.state;
  await prepareRead(view);
  if (link.is === "givingWay" && link.leaf.state === view) took();
}

/** Whether two lands are one: the guild land, or the same land record. */
const sameLand = (a: Land, b: Land): boolean => a === b || (a.id !== undefined && a.id === b.id);

function took(): void {
  const start = performance.now();
  if (take()) go({ do: "took" });
  spent.window?.between("yard read", start, performance.now());
}

/** The copy becomes Leaf's yard, run on to the tick already shown. False when Leaf's rules are newer than the page's. */
function take(): boolean {
  const leaf = leafOf(link);
  const view = leaf?.state;
  const made = view && prepared.get(view);
  const yard = made ? made.yard : view ? decode(view.yard, lands) : null;
  if (view) prepared.delete(view);
  // A yard the page cannot read, or one whose yard built on (your home, or the outpost chosen, `S.site`) is on another
  // land than the page's art was made for (the land fetched first, so the page loads again straight onto it), loads the
  // page again.
  const running = yard === null ? null : (yardAt(yard, S.site) ?? yard);
  if (!leaf || !view || !yard || (drawn.open && running !== null && !sameLand(S.world.land, running.land))) {
    outside.reload();
    return false;
  }
  // A visit's copy that has begun a batch Leaf kept after this read is further on than it: it stays.
  const rev = leaf.rev;
  if (follow && link.is === "inStep" && rev < follow.upTo) return true;
  const hold = held();
  // Leaf's clock further behind what was shown than Leaf does a command ahead of it is a yard put in
  // place of another (by hand), or a copy run ahead of Leaf's: it is taken as it stands.
  if (shown - (view.clock - hold) > LEAD) shown = 0;
  hearClock(view.clock - hold);
  rejoining.askAt = Infinity;
  rejoining.late = false;
  // A visitor may have heard another batch since the writer stamped this read.
  // Leave its tick for followTo; stepping past it would force a second correction.
  const next = follow?.told.find((batch) => batch.rev > rev);
  stepTo(yard, next ? Math.min(shown, next.acts[0]?.tick ?? next.after.tick) : shown);
  drain(yard);
  shown = Math.max(shown, yard.tick);
  target.tick = shown;
  for (const was of yardsOf(S.home)) {
    const now = yardAt(yard, was.site);
    if (now !== null) keepLast(was, now);
  }
  keepCounts(S.home, yard);
  // The yard you stand in stays the one you build in (`S.site`), where Leaf's yard still has it.
  S.home = yard;
  // The records it names are held, and one it names no more (an outpost given up) given back.
  ownLands(view);
  // A press waiting for a second was for the yard it was shown on (`pressKey`).
  unask();
  reads.count++;
  reads.last = made?.cost;
  seen = Math.max(seen, rev);
  // What the yard as read has of what a visit was told is let go; none of the rest is begun.
  if (follow) {
    follow.upTo = rev;
    follow.told = follow.told.filter((batch) => batch.rev > rev);
    follow.readAt = performance.now();
  }
  return true;
}

/** The copy must give way to Leaf's yard: it takes no input and stands still until that has come. `differs` is a fault's tick. */
export function giveWay(differs?: number): void {
  rejoining.askAt = Infinity;
  const began = link.is === "inStep";
  go({ do: "giveWay", now: performance.now(), ...(differs === undefined ? {} : { differs }) });
  if (began) {
    rejoining.warned = false;
    putAway();
  }
}

/** A genuine correction can still close the gate. Say so on the first press, even if
 * the correction finishes before the delayed line over the dock would appear. */
const stop = (e: Event): void => {
  if (link.is !== "givingWay") return;
  e.stopImmediatePropagation();
  if (!rejoining.warned && (e.type === "pointerdown" || e.type === "keydown" || e.type === "click")) {
    rejoining.warned = true;
    for (const fn of refusalHearers) fn("The yard was catching up. Please try that again.");
  }
};

/**
 * The one gate for input while Leaf's yard is being taken. As taking begins, whatever the member
 * has under way is put away (`away`, the tools' own `cancel`); from then until the yard has been
 * read, no press, move, click, wheel or key goes past the window to the yard, the dock, the panels
 * or the letter. A press or key let go still passes, so that nothing is left held down.
 */
export function gate(away: () => void): void {
  putAway = away;
  for (const type of ["pointerdown", "pointermove", "click", "wheel", "keydown"])
    window.addEventListener(type, stop, true);
}

/** Ask when the command line drains, then every couple of seconds until a full read lands.
 * A press during an in-step read overtakes it: the kit discards that stale reply. */
function ask(now: number): void {
  const l = link;
  if (l.is === "inStep" && now >= rejoining.askAt && !l.leaf.waiting()) {
    rejoining.askAt = now + ASK_EVERY;
    void l.leaf.refresh();
    return;
  }
  if (l.is !== "givingWay" || !askDue(l, now, l.leaf.waiting())) return;
  go({ do: "ask", now });
  void l.leaf.refresh(l.differs);
}

/** Whether Leaf's yard has been on its way for more than a second: the line over the dock says so. */
export const catchingUp = (now = performance.now()): boolean => link.is === "givingWay" && now - link.since > 1000;

/**
 * Puts on the copy's board each order Leaf has hung that is new to it (the rules' `hear`), and each design's measure
 * on its way that is new to it; one heard of after it began to count, or landed, has been missed, and Leaf's yard is taken.
 */
function hang(hung: readonly Standing[], landing: readonly Landing[]): void {
  if (!hear(S.home, hung, landing)) giveWay();
}

/**
 * Puts on the copy the names Leaf's answers say it kept (`hearNames`): the page shows what Leaf keeps.
 * The commands sent after them and not answered yet (`link.sent`, the answered ones already let go)
 * are the later ones; a place one of them changes again is left to that one's answer.
 */
function namesHeard(done: Answered<Sending, News, Heard>["done"]): void {
  const l = link;
  hearNames(S.home, done, l.is === "inStep" || l.is === "givingWay" ? l.sent.map((s) => s.command) : []);
}

/**
 * What the yard says of what Leaf turned down in a batch the page had shown done: each refusal's why;
 * or, done on ground the yard stands on no more (`moved`), that once for all of it, as the yard is
 * read again where it stands.
 */
function refusalsSaid(done: Answered<Sending, News, Heard>["done"]): string[] {
  const codes = done.flatMap(({ answer }) => ("refused" in answer ? [answer.refused] : []));
  if (codes.includes("moved")) return [MOVED];
  return codes.map(
    (code) =>
      `${code === "not_enough_coins" ? "Not enough Coins" : "That could not be done after all"}. The yard is shown as the server has it.`,
  );
}

/**
 * Hears Leaf's answer to a batch: each command in it is answered, and the copy is still Leaf's yard,
 * with the orders Leaf hung put on its board and the names it kept on its blueprints, or Leaf's is asked for. Leaf may have turned a command
 * down that the page had shown done. A check that differs is a fault in the rules, counted and told
 * to Leaf, only when nothing else can have come between: no batch of another page's came before this
 * one (Leaf's revision is no more than one past the last the page knew), told by the room or not.
 * Otherwise Leaf's yard is taken all the same, and nothing is counted.
 */
function heard({ done, short }: Answered<Sending, News, Heard>): void {
  const l = link;
  if (l.is !== "inStep" && l.is !== "givingWay") return;
  const mine = l.sent.filter((sent) => done.some((d) => d.command === sent.command));
  go({ do: "answered", commands: mine.map((sent) => sent.command) });
  namesHeard(done);
  const refused = done.some(({ answer }) => "refused" in answer);
  for (const said of refusalsSaid(done)) for (const fn of refusalHearers) fn(said);
  const alone = l.leaf.rev <= seen + 1;
  seen = Math.max(seen, l.leaf.rev);
  const last = mine.at(-1);
  if (l.is === "inStep" && last) {
    // Leaf did just what the copy did, at the same tick: the checks are of the same moment.
    if (!short || refused || short.tick < last.tick) giveWay();
    else if (short.tick > last.tick || rejoining.late) {
      // Leaf accepted it later than we showed it. Until we take the fresh yard, subsequent
      // checks also include that timing difference. Read as soon as the command line drains.
      rejoining.late = true;
      rejoining.askAt = -Infinity;
    } else if (short.check !== last.check) {
      if (alone) found++;
      giveWay(alone ? short.tick : undefined);
    } else hang(short.hung, short.landing);
  }
  if (short) hearClock(short.clock);
  ask(performance.now());
}

/** Why nothing the member does is done to the yard now: in a visit, while Leaf's yard is being taken, or with the yard not open. Null when it is. */
function notNow(): Turned | null {
  if (S.visiting) return { refused: "visiting", why: "This yard is somebody else's" };
  if (link.is === "givingWay") return { refused: "catching_up", why: CATCHING_UP };
  if (forHome.held) return { refused: "moving_home", why: MOVING_HOME };
  if (link.is !== "inStep" && !S.alone) return { refused: "closed", why: "The yard is not open" };
  return null;
}

/** Whether what the member does is done to the yard now: `doNow` refuses nothing for where the link is. */
export const takesCommands = (): boolean => notNow() === null;

/**
 * Does what the member did to the copy at once, with the shared rules, and sends it to Leaf with
 * the tick the copy stands at; whatever Coins it pays or takes show at once. The rules are asked
 * with the purse as it is at this moment, so that whatever costs more Coins than there are is
 * refused here, with their sentence, however long ago it was aimed: this is the one place a price
 * is judged before it is sent. So is reach, first (`figure/reach.ts`): a piece put down or taken up
 * out of the member's reach is refused before the rules are asked. The rules' refusal is given back, and nothing is sent. A yard the
 * page was handed by a review page of its own (`S.alone`) is done to in the same way, and sends nothing.
 * The command has its id before the rules do it, the one it is sent under: what Undo would undo is
 * named by it, on the copy as on Leaf.
 */
export function doNow(act: Act): Did {
  const no = notNow() ?? beyondReach(act);
  if (no) return no;
  // Done at the tick the copy was last run toward: a run still cut over frames is finished first.
  const home = S.home;
  runOn(home, target.tick, Infinity);
  target.told.push(...drain(home));
  const id = link.is === "inStep" ? link.leaf.id() : crypto.randomUUID();
  // Done in the yard you stand in: an outpost of yours is named by its site (the home by none).
  const { site } = S.world;
  const command: Command = { ...act, tick: home.tick, id, ...(site === null ? {} : { site }) };
  // One Leaf would not read is refused here, in words, rather than shown done and taken back unread.
  const sending = writeCommand(command);
  if (!fitsBody(sending) || readCommand(sending) === null) return { refused: "too_large", why: TOO_MUCH };
  const done = playCopy(home, command, balance().coins);
  if ("refused" in done) return done;
  commanded(home);
  // A review page's own yard (`S.alone`) sends nothing: what is done is all there is.
  if (link.is !== "inStep") return done;
  if (act.do === "collect") collectedAt = performance.now();
  go({ do: "send", sent: { command: sending, tick: home.tick, check: check(home) } });
  // What it pays or takes shows in the purse until Leaf answers, whose answer brings Leaf's word.
  void link.leaf.send(
    sending,
    undefined,
    (done.coins ?? []).reduce((sum, c) => sum + c.amount, 0),
    id,
  );
  return done;
}

/** Pays the till into the ledger, and puts away the letter about a time away. */
export const collect = (): Did => doNow({ do: "collect" });

/**
 * Runs the copy on toward `tick` until `until`, a visit's commands each at its tick on the way. True
 * once it is there, false when time ran out first; null when a visit's copy is found not to be
 * Leaf's yard, which then gives way.
 */
function forward(w: Yard, tick: number, until: number): boolean | null {
  target.tick = tick;
  // The new room may have missed commands during the gap. Keep the last confirmed
  // yard running, but join the two streams by revision before applying new batches.
  const followed = follow && rejoining.askAt === Infinity ? followTo(follow, w, tick, until, commanded) : true;
  if (followed === false) giveWay();
  return followed === false ? null : followed === true && runOn(w, tick, until);
}

/**
 * A moment of the page's clock (`now`, in milliseconds, as `performance.now` counts them): Leaf's
 * yard is taken if it has come, the copy is run on to Leaf's tick, and its news is handed back for
 * the screen to make something of.
 */
export function runYard(now: number): News[] {
  const leaf = leafOf(link);
  if (!leaf) return [];
  const w = S.home;
  const tick = tickAt(now);
  // A tab put away and back is given Leaf's yard as Leaf has run it, not a long run on the page. It
  // is asked for, not collected, so that what Leaf says of the time away is still there to show.
  if (tick - w.tick > BEHIND_MOST) giveWay();
  // While Leaf's yard is being taken, the copy stands still and tells nothing.
  ask(now);
  if (link.is === "givingWay") return [];
  // A visit does what Leaf told it was done, each at its tick, on the way. Far behind (back from
  // another tab), the copy runs on a slice of each frame, its news told as it goes.
  const caught = forward(w, tick, performance.now() + RUN_MS);
  if (caught === null) return [];
  shown = w.tick;
  if (!caught) return told(w);
  // A yard standing still (its owner away eight hours) holds Leaf's clock with it from the frame it
  // stops in, as Leaf does, until they act.
  if (w.tick >= stillAt(w)) base = { clock: w.tick, at: now };
  // What these steps made known is taken before anything is sent: doing a command takes it too.
  const news = told(w);
  const waiting = leaf.waiting();
  if (follow) {
    // A visit reads the yard now and then while Leaf tells it what it does, and often while it does not.
    if (!waiting && now - follow.readAt >= (room.is === "live" ? VISIT_EVERY.live : VISIT_EVERY.alone)) {
      follow.readAt = now;
      void leaf.refresh();
    }
    return news;
  }
  // A slot the board would have filled (a story order done) is filled by Leaf. And once a minute
  // the page collects whether or not the till holds a Coin: it keeps Leaf's yard in step with one
  // being watched, so that a yard earning nothing is not taken for one its owner left.
  const empty = w.open.board && w.board.length < w.open.hooks;
  // A design saved waits for Leaf's measure, which lands a few seconds after Leaf has it (`LANDS_AFTER`). Asked every
  // couple of seconds meanwhile, the page hears of the measure on its way (`hang`) and lands it at Leaf's tick, its
  // news told. Not heard in time, it is found at the next collect, and Leaf's yard is taken with nothing told.
  const measured = w.designs.some(isMeasuring);
  measuring.since = !measured ? -1 : measuring.since < 0 ? now : measuring.since;
  const every = measured && now - measuring.since < MEASURE_FOR ? MEASURE_EVERY : COLLECT_EVERY;
  // Not while a letter about a time away waits to be read: putting it away is what collects.
  if (!waiting && !w.away && (empty || now - collectedAt >= every)) collect();
  return news;
}

/** What the copy made known since the last frame: first what a command's catch-up ran (`doNow`), then this frame's steps. */
const told = (w: Yard): News[] => [...target.told.splice(0), ...drain(w)];

/** How far into the next tick the copy is at `now`, from 0 to 1: for drawing things part-way across a tile. */
export const leadAt = (now: number): number =>
  Math.min(1, Math.max(0, base.clock + (now - base.at) / TICK_MS - S.home.tick));

/** Whether anything sent to Leaf has not been answered yet. */
export const waitingForLeaf = (): boolean => leafOf(link)?.waiting() ?? false;

/** The last unanswered edit. Automatic collections need no warning on the way out. */
export function pendingEdit(): string | undefined {
  if (link.is !== "inStep" && link.is !== "givingWay") return;
  const id = link.sent.findLast((s) => s.command.do !== "collect")?.command.id;
  return typeof id === "string" ? id : undefined;
}

/** Resolves once nothing the page handed the kit is on its way. */
export async function drained(): Promise<void> {
  if (!leafOf(link)?.waiting()) return;
  await new Promise<void>((resolve) => setTimeout(timedTask("save wait", resolve), 10));
  await drained();
}

/**
 * Takes Leaf's yard: for when one was staged from outside. What is in flight is answered first, and
 * a read already on its way, which may have set off before the staging, lands; then the yard is read
 * again, and that read is the one taken. If the connection or a land fetch fails,
 * wait for the usual catch-up read. False if play ends before it arrives.
 */
export async function again(): Promise<boolean> {
  giveWay();
  await drained();
  await leafOf(link)?.refresh(link.is === "givingWay" ? link.differs : undefined);
  // A successful HTTP read may still be waiting for a new outpost's land.
  await rejoining.landing;
  giveWay();
  await leafOf(link)?.refresh(link.is === "givingWay" ? link.differs : undefined);
  await rejoining.landing;
  if (link.is !== "givingWay") return link.is === "inStep";
  rejoining.afterRead ??= Promise.withResolvers<boolean>();
  return rejoining.afterRead.promise;
}

/**
 * Saves the yard for a home being taken or moved to: from now it takes no command (the page's own,
 * as a collect, included), and this resolves once every command it sent is answered, queued or
 * waiting to be sent again as they may be, so none reaches Leaf after the yard is set on its new
 * land; or, not saved, once `most` milliseconds have gone by first. Either way it comes with what
 * lets the yard take commands again, for a take Leaf refused or one given up.
 */
export async function saveForHome(most: number): Promise<{ readonly saved: boolean; readonly letGo: () => void }> {
  forHome.held = true;
  const wait = scope().child();
  const tooLate = new Promise<boolean>((end) => wait.after(most, () => end(false), "save wait"));
  const saved = await Promise.race([drained().then(() => true), tooLate]);
  wait.close();
  return {
    saved,
    letGo: (): void => {
      forHome.held = false;
    },
  };
}

/** How many times the copy has been found not to be Leaf's yard since the page opened. */
export const differences = (): number => found;

/** How many times the copy has become Leaf's yard as read since the page opened, the opening included. */
export const yardReads = (): number => reads.count;

/** Unpacking time on the last read the page took, for the visit that puts the tab away. */
export const yardReadCost = (): ReadCost | undefined => reads.last;

/** Whether the page is in the yard's room on Leaf, hearing every batch. */
export const inRoom = (): boolean => room.is === "live";

/** How a visit follows the yard: whether it hears Leaf live, how far behind it runs, the batches told and not done, and what came of them. */
export const visitFollowing = () =>
  follow
    ? { live: room.is === "live", hold: follow.hold, waiting: follow.told.length, upTo: follow.upTo, ...follow.counts }
    : null;

/**
 * Sends nothing more and forgets the yard (for tests). Leaf's play is put away with the link: a
 * command it was still waiting to send again would otherwise go, a moment later, to whatever Leaf
 * the next test stands in.
 */
export function letGo(): void {
  leafOf(link)?.close();
  go({ do: "close" });
  found = reads.count = shown = seen = 0;
  reads.last = undefined;
  forHome.held = false;
  rejoining.askAt = Infinity;
  rejoining.late = false;
  putAway = (): void => undefined;
  activeYard.enter(null);
  drawn.open = false;
  leaveRoom();
  follow = null;
}

/**
 * The page leaves the yard's room for the country's (a yard on its site, `figure/out.ts`): Leaf holds one
 * presence connection a player, and the yard's visitors no longer see the owner. The page hears the
 * yard's room by a watch from the country's instead (`goOut`).
 */
export function leaveRoom(): void {
  if (room.is !== "out") room.room.close();
  streetLink.attach(null);
  detachLive();
  enter({ do: "leave" });
}
