// What a page tells Leaf when it fails (`POST /v1/game/page-errors`), as both sides read it.

import type { GameId } from "./games.ts";

export const PAGE_ERRORS_PATH = "/v1/game/page-errors";

/** The game's pages, each a page of its own (a game in the town's frame reports as itself). */
export const PAGES = ["town", "works", "battler"] as const;
export type Page = (typeof PAGES)[number];

/** The game whose rules each page is built with, whose version its reports carry. */
export const GAME_OF = { town: "town", works: "works", battler: "raid" } as const satisfies Record<Page, GameId>;

/**
 * What went wrong: an error nothing caught, a promise rejected that nothing handled, the page could
 * not sign in (the server answered, but not with who the player is), found no server, could not read
 * its game, loaded itself again three times running, has been out of its live room a minute, or
 * could not load its own styles or script, again after loading itself again (`assets`).
 */
export const PAGE_ERROR_KINDS = [
  "error",
  "rejection",
  "sign_in",
  "no_server",
  "first_read",
  "reloads",
  "live",
  "assets",
] as const;
export type PageErrorKind = (typeof PAGE_ERROR_KINDS)[number];

/** The browser a page ran in, by family. */
export const BROWSERS = ["firefox", "chrome", "edge", "safari", "other"] as const;
export type Browser = (typeof BROWSERS)[number];

/** The browser's family, from its user agent. */
export function browserOf(agent: string): Browser {
  if (/\bEdg(A|iOS)?\//.test(agent)) return "edge";
  if (/\b(Firefox|FxiOS)\//.test(agent)) return "firefox";
  if (/\b(Chrome|HeadlessChrome|CriOS|Chromium)\//.test(agent)) return "chrome";
  if (/\bSafari\//.test(agent)) return "safari";
  return "other";
}

/** The longest message a report carries, and the longest stack, in characters. */
export const PAGE_ERROR_MESSAGE = 300;
export const PAGE_ERROR_STACK = 1024;

/** A page's report of its failure. */
export interface PageError {
  readonly page: Page;
  readonly kind: PageErrorKind;
  /** The version of the rules the page was built with. */
  readonly version: string;
  readonly browser: Browser;
  readonly message: string;
  readonly stack: string;
}

/** Cumulative counts of drawn frame gaps strictly above each threshold, in milliseconds. */
export const SLOW_BUCKETS = [50, 100, 250, 500, 1000] as const;
export type SlowBucket = (typeof SLOW_BUCKETS)[number];
export const FRAME_OBSERVERS = ["long-animation-frame", "longtask"] as const;
export type FrameObserver = (typeof FRAME_OBSERVERS)[number];

export const FRAME_SCRIPT_NAME = 96;
export const FRAME_ENTRY_LIMIT = 3;
export const FRAME_GAP_LIMIT_MS = 600_000;
export const FRAME_VIEWPORT_LIMIT = 32_768;
export const FRAME_DPR_LIMIT = 32;
export const FRAME_HARDWARE_LIMIT = 1024;
export const FRAME_REFRESH_LIMIT = 1000;

export interface LongFrame {
  readonly durationMs: number;
  readonly script: {
    readonly file: string;
    readonly functionName: string;
    readonly durationMs: number;
    readonly forcedLayoutMs: number;
  } | null;
}

/** One page's tally of visible, full-rate frames since it last reported. */
export interface FrameReport {
  readonly kind: "slow";
  readonly page: Page;
  readonly version: string;
  readonly browser: Browser;
  readonly watchedSeconds: number;
  readonly frames: number;
  readonly slow: Readonly<Record<SlowBucket, number>>;
  readonly worstGapMs: number;
  readonly observer: FrameObserver | null;
  readonly longEntries: readonly LongFrame[];
  readonly refreshHz: number | null;
  readonly hardwareConcurrency: number;
  readonly deviceMemory: number | null;
  readonly devicePixelRatio: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly focused: boolean;
  readonly embedded: boolean;
}
