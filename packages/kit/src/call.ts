/**
 * A page of Leaf in a Discord call (`launch.ts`). The page Discord frames (the town, as Discord opens
 * it) signs the player in before anything else: it asks Leaf for the Discord application's id,
 * greets Discord (its embedded app SDK, loaded only here; for as long as Discord takes, saying so
 * when it is slow, as `greet` says), asks it to sign the player in (`authorize`, `identify` alone,
 * asking nothing of them when they have allowed it before, Discord's own card the first time), and sends
 * the code Discord gives to Leaf, which signs them in as Discord sign-in does and sets the page's
 * session. Leaf answers with the player's Discord token, handed back to Discord (`authenticate`).
 * Then the page opens as any page does (`start()`), signed in.
 *
 * A game the town shows in its frame is in the call too (its address carries the launch), but
 * Discord's SDK speaks only to the page Discord frames, so a game there signs nobody in: it has the
 * town's session. Each page in a call says where the player is in one line when Discord shows the
 * call small (`callLine`).
 */
import type { Page } from "@sequoia-leaf/core";

import { el } from "./dom.ts";
import { inCall, LAUNCH, platformOf } from "./launch.ts";
import { noticeCard, pageCard, restart, start, type Where } from "./live.ts";
import { ask, isRecord, outside } from "./net.ts";
import { type CallTrouble, callTrouble, watchPage } from "./report.ts";
import { type Scope, scope } from "./scope.ts";
import { inTown, tell } from "./shell.ts";
import { clearDiscordBar } from "./top.ts";

/** How long Discord may take to greet the page before the page says it is waiting for it. */
const WAITING_AFTER = 3000;
/**
 * How long Discord may take to greet the page before Leaf is told it is slow. The page waits on: a
 * greeting can come as late as Discord likes, and it carries on into the sign-in when it does.
 */
const GREETED_WITHIN = 15_000;
/** How long Discord has to answer a command: its SDK waits on one for ever. */
const ANSWERED_WITHIN = 10_000;
/** How often a page's line is drawn again: a raid table's seconds count down. */
const LINE_EVERY_MS = 1000;

/** Why Leaf will not open in the call, as the page says it. */
export const CALL_WORDS = {
  notOpen: "Leaf is not open in Discord yet.",
  waiting: "Waiting for Discord.",
  notLoaded: "Leaf could not load. Try again.",
  noLaunch: "Discord did not say which call this is. Close Leaf and open it again.",
  refused: "Discord did not sign you in. Try again.",
  noAnswer: "Leaf did not answer. Try again.",
  notKept: "This browser did not keep your sign-in.",
} as const;

/** Whether this page is the one Discord frames in a call: in the call, and not in the town's frame. */
export const callTop = (): boolean => inCall() && !inTown();

/** What of Discord's SDK the page uses: the real one, or a test's stand-in for it. */
export interface Discord {
  ready(): Promise<void>;
  subscribe?(event: "READY", listener: (data: unknown) => void): Promise<unknown>;
  readonly source?: unknown;
  readonly commands: {
    authorize(args: {
      client_id: string;
      response_type: "code";
      state: string;
      prompt: "none";
      scope: "identify"[];
    }): Promise<{ code: string }>;
    authenticate(args: { access_token: string }): Promise<unknown>;
    openExternalLink(args: { url: string }): Promise<{ opened: boolean | null }>;
  };
}

/** How the page loads Discord's SDK: its own part of the page (`--splitting`), loaded only in a call. */
export type LoadDiscord = () => Promise<{
  DiscordSDK: new (clientId: string, configuration: { disableConsoleLogOverride: boolean }) => Discord;
}>;

const loadDiscord: LoadDiscord = () => import("@discord/embedded-app-sdk");

/** What this page holds of the call: Discord once it greeted the page, its user id, and Leaf's own address. */
const held: {
  greeting: Promise<Discord | string> | null;
  discord: Discord | null;
  site: string | null;
  userId: string | null;
  reused: boolean;
} = {
  greeting: null,
  discord: null,
  site: null,
  userId: null,
  reused: false,
};

/** Forgets Discord's greeting and the sign-in (for tests). */
export function forgetCall(): void {
  held.greeting = null;
  held.discord = null;
  held.site = null;
  held.userId = null;
  held.reused = false;
}

/** What a promise comes to, or null when it fails or does not come within `ms`. */
export async function within<A>(ms: number, promise: Promise<A>): Promise<A | null> {
  const timer = { stop: (): void => undefined };
  const late = new Promise<null>((resolve) => {
    timer.stop = scope().after(ms, () => resolve(null));
  });
  try {
    return await Promise.race([promise.catch(() => null), late]);
  } finally {
    timer.stop();
  }
}

/** Leaf's word on why it did not sign the player in, or else that it did not answer. */
const leafSays = (body: unknown): string =>
  isRecord(body) && typeof body.message === "string" ? `${body.message}.` : CALL_WORDS.noAnswer;

/** What was thrown, in one line. */
const said = (what: unknown): string => (what instanceof Error ? `${what.name}: ${what.message}` : String(what));

/** The platform Discord named in the page's address (`desktop`, `mobile`), as the report says it. */
const platform = (): string => platformOf(LAUNCH) ?? "none";

/** Origins `@discord/embedded-app-sdk` accepts RPC messages from, alongside `window.location.origin`. */
const DISCORD_ORIGINS: ReadonlySet<string> = new Set([
  "https://discord.com",
  "https://discordapp.com",
  "https://ptb.discord.com",
  "https://ptb.discordapp.com",
  "https://canary.discord.com",
  "https://canary.discordapp.com",
  "https://staging.discord.co",
  "http://localhost:3333",
  "https://pax.discord.com",
  "null",
]);

/** Extracts a valid Discord user snowflake from a `READY` event's `data` object, if present. */
function readyUserId(data: unknown): string | null {
  const user = isRecord(data) && isRecord(data.user) ? data.user : null;
  return user !== null && typeof user.id === "string" && /^\d{17,20}$/.test(user.id) ? user.id : null;
}

/** The window Discord's SDK talks to (`sdk.source`, or `window.parent.opener ?? window.parent` for popouts). */
function rpcSource(sdk: Discord | null): unknown {
  if (sdk?.source !== undefined && sdk.source !== null) return sdk.source;
  if (typeof window === "undefined") return null;
  try {
    const opener: unknown = window.parent?.opener;
    if (opener !== undefined && opener !== null) return opener;
  } catch {
    // Cross-origin `window.parent.opener` access is blocked; fall back to `window.parent`.
  }
  return window.parent;
}

/** Whether a `message` event matches Discord's allowed origins and the SDK's RPC sender (never `null`). */
function fromDiscord(messages: EventTarget, e: Event, sdk: Discord | null): boolean {
  const origin = "origin" in e && typeof e.origin === "string" ? e.origin : "";
  const ownOrigin = typeof window === "undefined" ? "" : window.location.origin;
  if (origin !== ownOrigin && !DISCORD_ORIGINS.has(origin)) return false;
  if (typeof window === "undefined" || messages !== window) return true;
  const source = "source" in e ? e.source : null;
  const expected = rpcSource(sdk);
  return source !== null && expected !== null && source === expected;
}

/** Whether a message to the page is Discord's READY, and what it said of the player's picture and id. */
function readyOf(data: unknown): { avatar: string; userId: string | null } | null {
  if (!Array.isArray(data) || data[0] !== 1 || !isRecord(data[1])) return null;
  const frame = data[1];
  if (frame.cmd !== "DISPATCH" || frame.evt !== "READY") return null;
  const user = isRecord(frame.data) && isRecord(frame.data.user) ? frame.data.user : null;
  const avatar = user === null ? "none" : user.avatar === null ? "null" : typeof user.avatar;
  return { avatar, userId: readyUserId(frame.data) };
}

/** Watches Discord's `READY` across the raw RPC sender (registered before the SDK) and the SDK's own event bus. */
function watchReady(
  life: Scope,
  messages: EventTarget | null,
  greeted: { yes: boolean },
  onUnparsed: (avatar: string) => void,
): { bind: (sdk: Discord) => void; userId: () => string | null } {
  let rawUser: string | null = null;
  let sdkUser: string | null = null;
  let bound: Discord | null = null;
  let hasSubscribe = false;
  // Registered before `new DiscordSDK(...)` so it runs before the SDK resolves `ready()` in the same event dispatch.
  if (messages !== null)
    life.on(messages, "message", (e) => {
      const ready = "data" in e ? readyOf(e.data) : null;
      if (ready === null) return;
      if (fromDiscord(messages, e, bound) && ready.userId !== null) rawUser = ready.userId;
      life.after(0, () => {
        if (!greeted.yes) onUnparsed(ready.avatar);
      });
    });
  return {
    bind(sdk) {
      bound = sdk;
      const subscribe = sdk.subscribe?.bind(sdk);
      if (subscribe === undefined) return;
      hasSubscribe = true;
      void subscribe("READY", (data) => {
        sdkUser = readyUserId(data);
      });
    },
    userId() {
      if (!hasSubscribe) return rawUser;
      if (messages === null) return sdkUser;
      return sdkUser !== null && rawUser === sdkUser ? sdkUser : null;
    },
  };
}

/** How long Discord took, in whole seconds since `from` (`outside.elapsed()`). */
const seconds = (from: number): string => `after=${Math.round((outside.elapsed() - from) / 1000)}s`;

/**
 * Greets Discord on `page`: loads its SDK, makes it (which reads the launch from the page's address),
 * and waits for Discord's READY for as long as Discord takes. After `WAITING_AFTER` the page says it
 * is waiting (`waiting`, which gives how to stop saying so); after `GREETED_WITHIN` Leaf is told
 * (`ready_slow`), and told again when it comes (`ready_late`). A READY that came and the SDK did not
 * take, which leaves it waiting for ever, is told as `ready_unparsed`. Gives Discord, or the page's
 * words for why not: its SDK did not load (`sdk_import`), or would not start (`sdk_threw`).
 */
export async function greet(
  clientId: string,
  page: Page,
  options: {
    load?: LoadDiscord;
    messages?: EventTarget;
    waiting?: (() => () => void) | undefined;
    waitingAfter?: number;
    slowAfter?: number;
    onUser?: (id: string) => void;
  } = {},
): Promise<Discord | string> {
  const say = (why: CallTrouble, detail?: string): void => callTrouble(page, why, platform(), detail);
  const loaded = await (options.load ?? loadDiscord)().catch((error: unknown) => {
    say("sdk_import", said(error));
    return null;
  });
  if (loaded === null) return CALL_WORDS.notLoaded;
  const life = scope().child();
  const greeted = { yes: false };
  const messages = options.messages ?? (typeof window === "undefined" ? null : window);
  const ready = watchReady(life, messages, greeted, (avatar) => say("ready_unparsed", `avatar=${avatar}`));
  let made: Discord;
  try {
    // It reads the frame and the platform from the page's query, and throws without them.
    made = new loaded.DiscordSDK(clientId, { disableConsoleLogOverride: true });
  } catch (error) {
    life.close();
    say("sdk_threw", said(error));
    return CALL_WORDS.noLaunch;
  }
  ready.bind(made);
  const since = outside.elapsed();
  const slow = { yes: false };
  const shown = { away: (): void => undefined };
  const waiting = options.waiting;
  if (waiting !== undefined)
    life.after(options.waitingAfter ?? WAITING_AFTER, () => {
      shown.away = waiting();
    });
  life.after(options.slowAfter ?? GREETED_WITHIN, () => {
    slow.yes = true;
    say("ready_slow", seconds(since));
  });
  try {
    await made.ready();
  } finally {
    greeted.yes = true;
    life.close();
    shown.away();
  }
  const userId = ready.userId();
  if (userId !== null) options.onUser?.(userId);
  if (slow.yes) say("ready_late", seconds(since));
  return made;
}

/** The card over the page while Discord has not greeted it: it may be asking the player something. */
const waitingCard = (): (() => void) =>
  noticeCard({
    title: "Opening Leaf",
    line: CALL_WORDS.waiting,
    buttons: [{ word: "Try again", quiet: true, go: () => outside.reload() }],
  });

/** Why the page did not sign the player in: its words, and whether Try again can ask again here (`again`) or must load the page again. */
export interface Refused {
  readonly words: string;
  readonly again: boolean;
}

/** Exchanges a Discord authorization code for a Leaf frame session and authenticates the SDK. */
async function exchangeCall(sdk: Discord, clientId: string, page: Page): Promise<Refused | null> {
  const authorized = await sdk.commands
    .authorize({ client_id: clientId, response_type: "code", state: "", prompt: "none", scope: ["identify"] })
    .catch((error: unknown) => {
      // Discord's error: its code and message, as `{ code, message }`.
      const detail = isRecord(error)
        ? `code=${String(error.code)} ${typeof error.message === "string" ? error.message : ""}`
        : said(error);
      callTrouble(page, "authorize_failed", platform(), detail.trim());
      return null;
    });
  if (authorized === null) return { words: CALL_WORDS.refused, again: true };
  const signed = await ask("/v1/activity/sign-in", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: authorized.code }),
  });
  const token = signed.status === 200 && isRecord(signed.body) ? signed.body.access_token : null;
  const discordId = signed.status === 200 && isRecord(signed.body) ? signed.body.discord_id : null;
  if (typeof token !== "string" || typeof discordId !== "string" || !/^\d{17,20}$/.test(discordId))
    return { words: leafSays(signed.body), again: true };
  held.userId = discordId;
  // Discord's half of it, which its commands after (a link out) want: a refusal, or no answer, keeps nobody out.
  await within(ANSWERED_WITHIN, sdk.commands.authenticate({ access_token: token }));
  return null;
}

/** Reads Leaf's `/v1/activity` hello payload, or why the call cannot start. */
async function helloCall(): Promise<
  { readonly clientId: string; readonly site: string | null; readonly discordId: string | null } | Refused
> {
  const hello = await ask("/v1/activity");
  const body = hello.status === 200 && isRecord(hello.body) ? hello.body : null;
  if (body === null || typeof body.client_id !== "string")
    return hello.status === 404
      ? { words: CALL_WORDS.notOpen, again: false }
      : { words: CALL_WORDS.noAnswer, again: true };
  return {
    clientId: body.client_id,
    site: typeof body.site === "string" ? body.site : null,
    discordId: typeof body.discord_id === "string" ? body.discord_id : null,
  };
}

/**
 * Signs the player in through Discord on `page`. Null once they are; otherwise why not. Discord is
 * greeted once a load (`greet`); asking again signs in again with it. When the frame already holds
 * a live Leaf session for the Discord account `READY` named (and `force` is not set), it keeps that
 * session without asking Discord to authorize again; otherwise `authorize` asks Discord (Discord's
 * own card only the first time) for as long as they take.
 */
export async function signInToCall(
  page: Page,
  load: LoadDiscord = loadDiscord,
  options: { force?: boolean; messages?: EventTarget } = {},
): Promise<Refused | null> {
  const info = await helloCall();
  if ("words" in info) return info;
  held.greeting ??= greet(info.clientId, page, {
    load,
    ...(options.messages === undefined ? {} : { messages: options.messages }),
    waiting: typeof document === "undefined" ? undefined : waitingCard,
    onUser: (id) => {
      held.userId = id;
    },
  });
  const sdk = await held.greeting;
  if (typeof sdk === "string") return { words: sdk, again: false };
  const reusing = options.force !== true && info.discordId !== null && held.userId === info.discordId;
  if (!reusing) {
    const refused = await exchangeCall(sdk, info.clientId, page);
    if (refused !== null) return refused;
  }
  held.discord = sdk;
  held.site = info.site;
  held.reused = reusing;
  return null;
}

/** The card over the page for a sign-in Try again can ask again: resolves when it is pressed. */
const askAgain = (words: string): Promise<void> =>
  new Promise((resolve) => {
    noticeCard({
      title: "Leaf did not open",
      line: words,
      buttons: [
        {
          word: "Try again",
          go: (away) => {
            away();
            resolve();
          },
        },
      ],
    });
  });

/** Signs in through Discord on `page`, retrying in place whenever the player presses Try again. */
async function signInWithRetry(page: Page, force: boolean): Promise<Refused | null> {
  let refused = await signInToCall(page, loadDiscord, { force });
  while (refused?.again === true) {
    // oxlint-disable-next-line no-await-in-loop -- one try after another, each when the player asks
    await askAgain(refused.words);
    // oxlint-disable-next-line no-await-in-loop -- as above
    refused = await signInToCall(page, loadDiscord, { force });
  }
  return refused;
}

/** Whether `start()` returned signed-out on the top-level Discord frame. */
const callSignedOut = (where: Where | null): boolean =>
  callTop() && where?.mode === "shut" && where.why === "signedout";

/** Starts the game for a top-level Discord call frame after ensuring a signed-in Discord ID is known. */
async function startCall(page: Page, force: boolean): Promise<{ refused: Refused | null; where: Where | null }> {
  const refused = await signInWithRetry(page, force);
  if (refused !== null) return { refused, where: null };
  if (held.userId === null) return { refused: { words: CALL_WORDS.noAnswer, again: false }, where: null };
  return { refused: null, where: await start(held.userId) };
}

/**
 * Where the game is (`start()`), with the page watched (`watchPage`, once the player is signed in, so
 * that what it reports is theirs); on the page Discord frames, once Discord has signed the player
 * in. Null where the page's card says why Leaf will not open in the call. Try again signs in again
 * in place where it can, and otherwise loads the page again. In a call the page first keeps its top
 * clear of Discord's bar (`top.ts`).
 */
export async function openLeaf(page: Page): Promise<Where | null> {
  clearDiscordBar();
  let { refused, where } = callTop() ? await startCall(page, false) : { refused: null, where: await start() };
  // A reused frame session that ended or switched accounts before `/v1/game/me` falls back once to a fresh Discord exchange.
  if (held.reused && callSignedOut(where)) {
    restart();
    ({ refused, where } = await startCall(page, true));
  }
  // Signed in through Discord and signed out (or mismatched) all the same: stop startup without calling watchPage/start() unbound.
  if (where !== null && !callSignedOut(where)) {
    watchPage(page);
    return where;
  }
  if (!callTop()) watchPage(page);
  pageCard("Leaf did not open", refused?.words ?? CALL_WORDS.notKept, "Try again", () => outside.reload());
  return null;
}

/** Leaf's own address, outside Discord (`https://leaf.seqwawa.com`), once Discord has signed the player in on this page. */
export const leafSite = (): string | null => held.site;

/**
 * Opens an address in the player's browser, outside Discord (Discord asks them first). A game in the
 * town's frame asks the town, which Discord frames. Says whether Discord did (or the town was asked):
 * not on a page Discord did not sign the player in on, and not without its answer.
 */
export async function openOutside(url: string): Promise<boolean> {
  const discord = held.discord;
  if (discord === null) {
    const asked = inTown();
    if (asked) tell({ town: "open", url });
    return asked;
  }
  const answer = await within(ANSWERED_WITHIN, discord.commands.openExternalLink({ url }));
  // Discord's clients from before December 2024 do not say (`opened: null`): it went to them.
  return answer !== null && answer.opened !== false;
}

/**
 * In a call, puts the page's line on it (`text`), kept up to date while `life` lasts: the only thing
 * shown when Discord shows the call small (around 400 by 225 and under), with nothing to press. Out of a
 * call, nothing. The kit's styles show it, and only it (and what is marked `k-call-keep`), at that size.
 */
export function callLine(life: Scope, text: () => string): void {
  if (!inCall()) return;
  const line = el("p", "k-call-line", { id: "call-line" });
  document.body.append(line);
  document.body.dataset.call = "";
  const draw = (): void => {
    line.textContent = text();
  };
  draw();
  life.every(LINE_EVERY_MS, draw);
}
