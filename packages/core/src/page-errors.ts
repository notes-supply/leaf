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
  "field",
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

export const CALL_STEPS = [
  "page",
  "activity",
  "sdk",
  "ready",
  "authorize",
  "authorized",
  "signed",
  "authenticated",
  "hello",
  "reads",
  "game",
  "me",
  "linked",
  "town",
  "news",
  "module",
  "picture",
  "input",
] as const;
export const CALL_SERVER_STEPS = ["token", "user", "identity", "session"] as const;
export const CALL_SESSIONS = [
  "unknown",
  "missing",
  "invalid",
  "unverified",
  "different",
  "rejected",
  "matched",
] as const;
export const CALL_OUTCOMES = ["open", "closed", "left"] as const;
export interface CallReport {
  readonly kind: "call_open";
  readonly build?: string;
  readonly browser: Browser;
  readonly platform: "desktop" | "mobile" | "other";
  readonly session: (typeof CALL_SESSIONS)[number];
  readonly reused: boolean;
  readonly outcome: (typeof CALL_OUTCOMES)[number];
  readonly ms: Partial<Record<(typeof CALL_STEPS)[number], number>>;
  readonly server_ms: Partial<Record<(typeof CALL_SERVER_STEPS)[number], number>>;
}

/** Freezes carry only fixed action names. Never take a body, a key value, a player or coordinates. */
export const FREEZE_VIEWS = ["town", "yard", "map", "gates", "battler"] as const;
export const FREEZE_PRESSES = [
  "open",
  "button",
  "board",
  "key",
  "wheel",
  "map",
  "yard",
  "take",
  "go",
  "build",
  "home",
  "town",
  "works",
  "close",
] as const;
export interface FreezeReport extends PageReport {
  readonly kind: "freeze";
  readonly view: (typeof FREEZE_VIEWS)[number];
  readonly press: (typeof FREEZE_PRESSES)[number];
  readonly presses: number;
}

/** Aggregate backing stores in bytes and pixels. A canvas can also be a sheet or a plan.
 * The view has dimensions and scale only, never a position or any contents. */
export const PAGE_MEMORY_KEYS = [
  "px",
  "width",
  "height",
  "dpr",
  "viewportWidth",
  "viewportHeight",
  "viewWidth",
  "viewHeight",
  "cpuFloor",
  "floorSheets",
  "floorBytes",
  "groundBytes",
  "sheets",
  "sheetBytes",
  "layerBytes",
  "atlasBytes",
  "planBytes",
  "tileBytes",
  "canvases",
  "canvasPixels",
  "largestCanvasPixels",
  "canvasOverflow",
  "glTextureBytes",
  "glBufferBytes",
  "glDepthBytes",
  "jsUsed",
  "jsTotal",
  "jsLimit",
  "agentBytes",
] as const;
export type PageMemory = Partial<Record<(typeof PAGE_MEMORY_KEYS)[number], number>>;
export interface MemoryReport extends PageReport {
  readonly kind: "memory";
  readonly memory: PageMemory;
}

export interface PageError extends PageReport {
  readonly memory?: PageMemory | null;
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

export const WORKS_RENDERERS = ["swiftshader", "warp", "llvmpipe", "software", "hardware", "2d"] as const;
// Timer names are fixed at their call sites. Never send a function name or argument.
export const WORKS_TIMERS = [
  "timeout",
  "interval",
  "pace timer",
  "sound start",
  "letter",
  "undo notice",
  "copy notice",
  "places",
  "call line",
  "site preview",
  "site claims",
  "site choice",
  "site take",
  "site reload",
  "site offer",
  "canvas fallback",
  "press release",
  "confirm",
  "long press",
  "announce",
  "guide",
  "next turn",
  "map request",
  "travel",
  "save wait",
  "play retry",
  "play wait",
  "live update",
  "live retry",
  "islands",
  "study map",
  "workshop",
  "carts",
  "boards",
  "picture check",
  "memory",
  "presence",
  "play refresh",
  "live send",
  "live ping",
  "live watch",
  "card hover",
  "landing",
  "order",
  "toast",
] as const;
export type WorksTimer = (typeof WORKS_TIMERS)[number];
export const WORKS_PARTS = [
  "callback", // Older pages called the wait for animation delivery this.
  "delivery",
  "other frame",
  ...WORKS_TIMERS,
  "opening",
  "finish",
  "effects",
  "hud",
  "dock",
  "panel",
  "card text",
  "point",
  "aim",
  "card place",
  "view",
  "plots",
  "yard back",
  "plan ahead",
  "pace",
  "recover",
  "resize",
  "before",
  "yard read",
  "yard tick",
  "camera",
  "input",
  "pointer",
  "wheel",
  "walk",
  "follow",
  "figures",
  "page",
  "away",
  "news",
  "arrivals",
  "purse",
  "murmur",
  "notices",
  "gate",
  "lessons",
  "power",
  "map tick",
  "layout",
  "lane costs",
  "lane",
  "lane field",
  "piece index",
  "wires",
  "signs",
  "ahead",
  "card begin",
  "cpu floor",
  "cpu things",
  "floor ready",
  "floor layer",
  "floor check",
  "floor link",
  "card floor",
  "floor art",
  "floor fence",
  "floor",
  "belts",
  "standing",
  "sprite draw",
  "wire picture",
  "dusk",
  "marks",
  "neighbours",
  "nearby plans",
  "plan upload",
  "plan",
  "far land",
  "far tiles",
  "card",
  "wider floor",
  "words",
  "measure",
  "map programs",
  "map squares",
  "map roads",
  "map trees",
  "map stands",
  "map layers",
  "map status",
  "map upload",
  "map textures",
  "map tiles",
  "map draw",
  "map streets",
  "map top",
  "map names",
  "after",
] as const;
export type WorksPart = (typeof WORKS_PARTS)[number];
export type WorksTimes = Partial<Record<WorksPart, number>>;

/** The draw that opened the longest slow gap, at its own view and age in the Works. */
export interface WorksGap {
  readonly ageMs: number;
  readonly activity: "zoom" | "pan" | "still";
  readonly px: number;
  readonly kept: boolean;
  readonly behind: boolean | null;
  readonly part: WorksPart;
  readonly ms: WorksTimes;
  /** Ticks of the 50 ms scheduling probe during this gap. First and last are offsets from its start.
   * The longest quiet stretch includes the wait at either end. Older clients omit this. */
  readonly timers?: {
    readonly count: number;
    readonly quietMs: number;
    readonly firstMs?: number;
    readonly lastMs?: number;
    /** Other page timers started during the gap. Synchronous time is included in ms by name. */
    readonly ran?: Partial<Record<WorksTimer, number>>;
  };
  /** The full preceding draw when its work overran the next timestamp by over 50 ms. */
  readonly previous?: WorksTimes;
}

export interface DrawingPaths {
  readonly renderer: (typeof WORKS_RENDERERS)[number];
  readonly sprites: boolean;
  readonly sheets: boolean;
}

interface Activity {
  readonly frames: number;
  readonly slow: number;
}

export interface WorksFrames extends DrawingPaths {
  readonly px: number;
  readonly zoom: Activity;
  readonly pan: Activity;
  readonly still: Activity;
  /** Frames using the combined CPU floor and the country's kept tiles, respectively. */
  readonly wide: number;
  readonly kept: number;
  /** One largest part per gap over 50 ms. Fence counts and residual time concern these gaps only. */
  readonly parts: Partial<Record<WorksPart, number>>;
  readonly worst?: WorksGap;
  readonly fenceSamples: number;
  readonly behind: number;
  readonly afterBehindMs: number;
}

export interface FrameReport extends PageReport {
  readonly memory?: PageMemory | null;
  readonly kind: "slow";
  readonly works?: WorksFrames;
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
