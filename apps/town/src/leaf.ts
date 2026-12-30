import { bannersIn, PEOPLE } from "@sequoia-leaf/figures/people.ts";
import { pageCard, troubleCard as kitTroubleCard } from "@sequoia-leaf/kit/live.ts";
import { outside } from "@sequoia-leaf/kit/net.ts";
import { askPerson } from "@sequoia-leaf/kit/person.ts";
import { type FirstRead, makeHold, openPlay, type Play, type Trouble, waitingLook } from "@sequoia-leaf/kit/play.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { catalogOf } from "@sequoia-leaf/raid/content/catalog.ts";
import { predict, readNotes, readView, type TownCommand, type TownNote, type TownView } from "@sequoia-leaf/town";
import { type Camp, MOST_OWNED, WHY_NOT } from "@sequoia-leaf/town/camp.ts";
import { nameCarvings } from "@sequoia-leaf/town/things.ts";

export type Did = { notes: TownNote[] } | { refused: string };

export const ok = (did: Did | null): did is { notes: TownNote[] } => did !== null && "notes" in did;

const WORDS: Readonly<Record<string, string>> = {
  ...WHY_NOT,
  plenty: `You have ${MOST_OWNED}, the most you can have.`,
  not_enough_coins: "Not enough Coins.",
};
export const refusal = (code: string): string => WORDS[code] ?? "That could not be done just now.";

export const LOOK_EVERY = 30_000;
const HERE_EVERY = 5 * 60_000;

type TownPlay = Play<TownView, TownCommand, TownNote>;
const READER = { view: readView, notes: readNotes };

let leaf: TownPlay | null = null;
let me = "";
const hold = makeHold();
const hearers: ((differs: boolean) => void)[] = [];

export function town(): TownView {
  if (!leaf) throw new Error("the town is not open");
  return leaf.state;
}
export const mine = (): Camp => town().camp;

export interface Looked {
  readonly id: string;
  readonly name: string;
  readonly play: TownPlay;
}
let looked: Looked | null = null;

export const visiting = (): Looked | null => looked;

export const whoseCamp = (): string => looked?.id ?? me;

export const shown = (): TownView => looked?.play.state ?? town();

export const onTown = (fn: (differs: boolean) => void): void => void hearers.push(fn);
const tell = (differs: boolean): void => {
  for (const fn of hearers) fn(differs);
};

function heard(view: TownView): void {
  nameCarvings(catalogOf(view));
  PEOPLE.see(bannersIn(catalogOf(view)));
}

let troubled: (why: Trouble) => void = () => {};

export async function openTown(
  player: string,
  trouble: (why: Trouble) => void,
  ahead?: FirstRead,
): Promise<Trouble | null> {
  const opened = await openPlay<TownView, TownCommand, TownNote>("town", READER, {
    player,
    ahead,
    away: () => told?.inGame() === true,
  });
  if ("trouble" in opened) return opened.trouble;
  me = player;
  leaf = opened;
  troubled = trouble;
  heard(opened.state);
  opened.onTrouble(trouble);
  opened.onState((view, differs) => {
    heard(view);
    tell(differs);
  });
  return null;
}

export async function openCamp(id: string, name?: string): Promise<Looked | Trouble> {
  const [opened, said] = await Promise.all([
    openPlay<TownView, TownCommand, TownNote>("town", READER, { player: me, of: id }),
    name === undefined ? askPerson(id) : null,
  ]);
  if ("trouble" in opened) return opened.trouble;
  opened.onTrouble((why) => {
    if (looked?.play === opened) troubled(why);
  });
  opened.onState((_view, differs) => {
    if (looked?.play === opened) tell(differs);
  });
  return { id, name: name ?? said?.name ?? "Someone", play: opened };
}

const hidden = (): boolean => typeof document !== "undefined" && document.hidden;

export async function campChanged(rev: number): Promise<void> {
  const at = looked;
  if (!at || at.play.rev >= rev || hidden()) return;
  await at.play.refresh();
  if (looked === at && at.play.rev < rev) await at.play.refresh();
}

export async function campEntered(): Promise<void> {
  const at = looked;
  if (!at || hidden()) return;
  await at.play.refresh();
  if (looked === at) await at.play.refresh();
}

export function lookAt(at: Looked | null): void {
  if (looked !== null && looked !== at) looked.play.close();
  looked = at;
}

export const NEEDS_LEAF = "The town needs the guild's server.";

export function troubleCard(why: Trouble): void {
  if (why === "nothing")
    pageCard("No camp to visit", "", "My camp", () => {
      outside.go(`?camp=${encodeURIComponent(me)}`);
    });
  else kitTroubleCard(why);
}

const unnumbered = new Map<number, Promise<number | null>>();
let marked = 0;

const setOutIn = (notes: readonly TownNote[]): number | null => notes.find((n) => n.t === "setOut")?.n ?? null;

function markedAs(
  guess: { view: TownView; notes: TownNote[] },
  mark: number | null,
): { view: TownView; notes: TownNote[] } {
  const n = setOutIn(guess.notes);
  if (mark === null || n === null) return guess;
  const placed = guess.view.camp.placed.map((p) => (p.n === n ? { ...p, n: mark } : p));
  return {
    view: { ...guess.view, camp: { ...guess.view.camp, placed } },
    notes: guess.notes.map((note) => (note.t === "setOut" ? { ...note, n: mark } : note)),
  };
}

export function doNow(command: TownCommand, now = Date.now()): Did | null {
  if (looked) return { refused: "visiting" };
  const play = leaf;
  if (!play || hold.held(false)) return null;
  if ("n" in command && command.n < 0) return null;
  const mark = command.do === "setOut" ? -++marked : null;
  const guess = predict(play.state, command, now);
  if (!guess) return null;
  if ("refused" in guess) return guess;
  const answer = play.send(command, (copy) => {
    const redone = predict(copy, command, now);
    return redone && "view" in redone ? markedAs(redone, mark).view : copy;
  });
  if (mark !== null) {
    const leafs = (async () => {
      const a = await answer;
      unnumbered.delete(mark);
      return "notes" in a ? setOutIn(a.notes) : null;
    })();
    unnumbered.set(mark, leafs);
  }
  tell(false);
  return { notes: markedAs(guess, mark).notes };
}

export const setOutAs = (did: Did): number | null => ("notes" in did ? setOutIn(did.notes) : null);

export async function numbered(n: number): Promise<number | null> {
  return n >= 0 ? n : ((await unnumbered.get(n)) ?? null);
}

export async function ask(command: TownCommand, waiting: Element | null = null): Promise<Did | null> {
  if (looked) return { refused: "visiting" };
  const play = leaf;
  const steady = command.do === "buy";
  if (!play || hold.held(steady)) return null;
  const answer = await hold.until(steady, waitingLook(waiting, play.send(command)));
  tell(false);
  return answer;
}

export const waitingForLeaf = (): boolean => leaf?.waiting() ?? false;

export async function again(): Promise<void> {
  await leaf?.refresh();
}

export async function lookAgain(inCamp: boolean): Promise<void> {
  if (inCamp) await (looked ? looked.play.refresh() : again());
}

interface Told {
  readonly home: () => boolean;
  readonly inCamp: () => boolean;
  readonly inGame: () => boolean;
  readonly cursor: () => number | null;
}
let told: Told | null = null;

export function here(): void {
  if (told?.home() && !looked) doNow({ do: "here", cursor: told.cursor() });
}

function goingAway(): void {
  if (!told?.inGame()) here();
  leaf?.flush();
}

export function keepTold(o: Told): void {
  if (typeof window === "undefined") return;
  told = o;
  const life = scope();
  life.every(LOOK_EVERY, () => {
    if (!document.hidden && !o.inGame()) void lookAgain(o.inCamp());
  });
  life.every(HERE_EVERY, () => {
    if (!document.hidden && !o.inGame()) here();
  });
  life.on(window, "pagehide", goingAway);
  life.on(document, "visibilitychange", () => {
    if (document.visibilityState === "hidden") goingAway();
    else if (looked) void looked.play.refresh();
  });
}
