import type { GameId } from "./games.ts";

export const PAGE_ERRORS_PATH = "/v1/game/page-errors";

export const PAGES = ["town", "works", "battler"] as const;
export type Page = (typeof PAGES)[number];

export const GAME_OF = { town: "town", works: "works", battler: "raid" } as const satisfies Record<Page, GameId>;

export const PAGE_ERROR_KINDS = [
  "error",
  "rejection",
  "sign_in",
  "no_server",
  "first_read",
  "reloads",
  "live",
  "assets",
  "call",
] as const;
export type PageErrorKind = (typeof PAGE_ERROR_KINDS)[number];

export const BROWSERS = ["firefox", "chrome", "edge", "safari", "other"] as const;
export type Browser = (typeof BROWSERS)[number];

export function browserOf(agent: string): Browser {
  if (/\bEdg(A|iOS)?\//.test(agent)) return "edge";
  if (/\b(Firefox|FxiOS)\//.test(agent)) return "firefox";
  if (/\b(Chrome|HeadlessChrome|CriOS|Chromium)\//.test(agent)) return "chrome";
  if (/\bSafari\//.test(agent)) return "safari";
  return "other";
}

export const PAGE_ERROR_MESSAGE = 300;
export const PAGE_ERROR_STACK = 1024;
export const PAGE_BUILD_SHA = /^[0-9a-f]{40}$/;

export interface PageReport {
  readonly page: Page;
  /** The game's rules hash. */
  readonly version: string;
  /** The commit the page was built from, absent on older pages and local builds. */
  readonly build?: string;
  readonly browser: Browser;
}

export interface PageError extends PageReport {
  readonly kind: PageErrorKind;
  readonly message: string;
  readonly stack: string;
}

/** A page's word that no free home fits its member's yard (the world's first-home card): counted, never logged. */
export interface NowhereReport extends PageReport {
  readonly kind: "nowhere";
}

export const SLOW_BUCKETS = [50, 100, 250, 500, 1000] as const;
export type SlowBucket = (typeof SLOW_BUCKETS)[number];
export const FRAME_OBSERVERS = ["long-animation-frame", "longtask"] as const;
export type FrameObserver = (typeof FRAME_OBSERVERS)[number];

export const FRAME_SCRIPT_NAME = 96;
export const FRAME_ENTRY_LIMIT = 3;
export const FRAME_GAP_LIMIT_MS = 30_000;
export const FRAME_WATCH_LIMIT_SECONDS = 900;
export const FRAME_CHAR_LIMIT = 100_000_000;
export const FRAME_INVOKERS = [
  "user-callback",
  "event-listener",
  "resolve-promise",
  "reject-promise",
  "classic-script",
  "module-script",
  "other",
] as const;
export type FrameInvoker = (typeof FRAME_INVOKERS)[number];
export const FRAME_VIEWPORT_LIMIT = 32_768;
export const FRAME_DPR_LIMIT = 32;
export const FRAME_HARDWARE_LIMIT = 1024;
export const FRAME_REFRESH_LIMIT = 1000;

export interface LongFrame {
  readonly durationMs: number;
  readonly script: {
    readonly file: string;
    readonly functionName: string;
    readonly charPosition: number;
    readonly invokerType: FrameInvoker;
    readonly durationMs: number;
    readonly forcedLayoutMs: number;
  } | null;
}

export interface FrameReport extends PageReport {
  readonly kind: "slow";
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
