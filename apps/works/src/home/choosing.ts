/**
 * Where choosing a home stands, as one value moved only by `step` (as the hand and the link are):
 * Leaf's word on which sites the player may take (none while it is being worked out), the town's
 * claims, the site pressed, and whether a take is under way, done, or what it was refused with.
 * The chooser's screen (`chooser.ts`) shows it and does what it asks: ask again after so many
 * seconds, ask for the claims, open the yard.
 *
 * A refusal keeps the choice open: a site somebody took a moment ago is marked theirs at once (and
 * the claims asked again for their name), the site stays pressed with the words why, and every other
 * site can be pressed.
 */
import type { Choice, Choices, Claimed, Move, Refusal, Taking } from "./routes.ts";
import { refusalWords } from "./routes.ts";

/** What the screen is doing. */
export type Stage =
  | { readonly is: "looking" }
  /** A take under way: the yard being saved first (`saved` false: what it sent answered), then Leaf asked. */
  | { readonly is: "taking"; readonly site: number; readonly saved: boolean }
  | { readonly is: "taken"; readonly site: number; readonly land: string }
  | { readonly is: "home"; readonly site: number };

export interface Choosing {
  /** Whether the page's yard stands in its home already: the player is moving it, not choosing one. */
  readonly moving: boolean;
  /** The player's home, by Leaf's word, and whether they may move it now (none: no home). */
  readonly home: number | null;
  readonly move: Move | null;
  /** Leaf's word on the sites, once said; null while it is being worked out or not yet asked. */
  readonly choices: readonly Choice[] | null;
  /** Seconds after which Leaf is asked again: while its word is being worked out, a take's land made, or a day's wait to move runs out. */
  readonly again: number | null;
  readonly claims: readonly Claimed[];
  readonly picked: number | null;
  readonly stage: Stage;
  /** What the player is told about the site pressed or the last thing that went wrong; null for nothing. */
  readonly said: string | null;
  /** The site whose card was open when somebody else took it: its card gave way to the next suggestion's, which says so. */
  readonly lost: number | null;
  /** Whether a refusal is to be followed by asking for the claims and the sites again. */
  readonly ask: boolean;
}

export const STARTING: Choosing = {
  moving: false,
  home: null,
  move: null,
  choices: null,
  again: null,
  claims: [],
  picked: null,
  stage: { is: "looking" },
  said: null,
  lost: null,
  ask: false,
};

/** What can happen to it. */
export type Event =
  /** Leaf's word on the sites, heard at `now` (the page's clock, in milliseconds since 1970). */
  | { readonly do: "choices"; readonly answer: Choices; readonly now: number }
  | { readonly do: "claims"; readonly claims: readonly Claimed[] | null }
  | { readonly do: "pick"; readonly site: number | null }
  /** The site pressed was taken by somebody else meanwhile: `site` (the next suggestion, or none) is pressed in its place. */
  | { readonly do: "instead"; readonly site: number | null }
  | { readonly do: "take" }
  /** The yard saved for the take (every command it sent answered), or not within the time allowed. */
  | { readonly do: "saved"; readonly ok: boolean }
  | { readonly do: "taking"; readonly answer: Taking }
  | { readonly do: "asked" };

/** What is said where Leaf gave no answer the page knows. */
export const NO_ANSWER = "The guild's server did not answer. Try again in a moment.";
/** What is said where the country closed meanwhile. */
export const SHUT = "The country is not open any more.";
/** What is said where the yard's own commands were not all answered in the time a take waits for them. */
export const NOT_SAVED = "Your yard could not be saved just now. Try again in a moment.";

/** The sites as Leaf said them, with one marked somebody's. */
const takenNow = (choices: readonly Choice[] | null, site: number): readonly Choice[] | null =>
  choices?.map((c) => (c.site === site ? { ...c, free: false } : c)) ?? null;

/** Seconds a page's clock may run ahead of Leaf's: a wait asked about again as it ends is asked about no sooner than this. */
const AHEAD = 5;

/**
 * When Leaf is to be asked again about a home that may not move yet: a second after the day's wait
 * ends (`from`), so a chooser left open takes sites again then; none for a move that is allowed, or
 * one that never will be (land of its site's own bought).
 */
function waitEnds(move: Move | null, now: number): number | null {
  const from = move?.allowed === false && move.from !== null ? Date.parse(move.from) : Number.NaN;
  return Number.isFinite(from) ? Math.max(AHEAD, Math.ceil((from - now) / 1000) + 1) : null;
}

function heard(c: Choosing, answer: Choices, now: number): Choosing {
  switch (answer.is) {
    case "chosen": {
      const told = {
        ...c,
        choices: answer.sites,
        home: answer.home,
        move: answer.move,
        again: waitEnds(answer.move, now),
      };
      // A home Leaf knows of while the page's yard is still on the guild land: the page is behind, and opens again.
      return answer.home !== null && !c.moving ? { ...told, stage: { is: "home", site: answer.home } } : told;
    }
    case "coming":
      return { ...c, again: answer.seconds };
    case "shut":
      return { ...c, again: null, said: SHUT };
    case "failed":
      return { ...c, again: 5, said: c.choices === null ? NO_ANSWER : c.said };
  }
}

/** What is said where the yard changed on Leaf as the site was being taken (Leaf says it as `site_taken`, the site still free). */
export const CHANGED = "Your yard changed just as you took the site. Press again to take it.";

function refused(c: Choosing, site: number, code: Refusal, message: string): Choosing {
  const looking: Stage = { is: "looking" };
  if (code === "has_home") return { ...c, stage: { is: "home", site }, said: refusalWords(code, message) };
  if (code === "site_taken" && /yard changed/i.test(message))
    return { ...c, stage: looking, again: null, said: CHANGED, ask: true };
  const choices = code === "site_taken" ? takenNow(c.choices, site) : c.choices;
  return { ...c, choices, stage: looking, again: null, said: refusalWords(code, message), ask: true };
}

function took(c: Choosing, answer: Taking): Choosing {
  if (c.stage.is !== "taking") return c;
  const { site } = c.stage;
  switch (answer.is) {
    case "taken":
      return { ...c, stage: { is: "taken", site: answer.site, land: answer.land }, again: null, said: null };
    case "coming":
      return { ...c, again: answer.seconds };
    case "refused":
      return refused(c, site, answer.code, answer.message);
    case "shut":
      return { ...c, stage: { is: "looking" }, said: SHUT };
    case "failed":
      return { ...c, stage: { is: "looking" }, said: NO_ANSWER };
  }
}

/** Whether the site pressed may be taken now: free for the player, nothing under way, and a home moved only while Leaf allows it. */
export function takeable(c: Choosing, site: number | null = c.picked): boolean {
  if (site === null || c.stage.is !== "looking" || c.choices === null) return false;
  if (c.move !== null && !c.move.allowed) return false;
  const choice = c.choices.find((s) => s.site === site);
  return choice !== undefined && choice.free && choice.holds && !choice.yours && !c.claims.some((k) => k.site === site);
}

/** The yard saved for the take under way, so Leaf may be asked; or not in time, and the take dropped with why. */
function saved(c: Choosing, ok: boolean): Choosing {
  if (c.stage.is !== "taking" || c.stage.saved) return c;
  return ok ? { ...c, stage: { ...c.stage, saved: true } } : { ...c, stage: { is: "looking" }, said: NOT_SAVED };
}

/** Whether two lists of claims say the same: each site its owner's name, in the same order. */
const sameClaims = (a: readonly Claimed[], b: readonly Claimed[]): boolean =>
  a.length === b.length && a.every((k, i) => k.site === b[i]?.site && k.name === b[i]?.name);

/** The next state; the same object where nothing changed. */
export function step(c: Choosing, e: Event): Choosing {
  switch (e.do) {
    case "choices":
      return heard(c, e.answer, e.now);
    case "claims":
      return e.claims === null || sameClaims(c.claims, e.claims) ? c : { ...c, claims: e.claims };
    case "pick":
      return c.stage.is === "looking" ? { ...c, picked: e.site, said: null, lost: null } : c;
    case "instead":
      return c.stage.is === "looking" ? { ...c, lost: c.picked, picked: e.site, said: null } : c;
    case "take":
      return takeable(c) && c.picked !== null
        ? { ...c, stage: { is: "taking", site: c.picked, saved: false }, said: null, lost: null }
        : c;
    case "saved":
      return saved(c, e.ok);
    case "taking":
      return took(c, e.answer);
    case "asked":
      return { ...c, ask: false };
  }
}
