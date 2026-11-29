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
import { inCall, LAUNCH } from "./launch.ts";
import { noticeCard, pageCard, start, type Where } from "./live.ts";
import { ask, isRecord, outside } from "./net.ts";
import { type CallTrouble, callTrouble, watchPage } from "./report.ts";
import { type Scope, scope } from "./scope.ts";
import { inTown, tell } from "./shell.ts";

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

/** What this page holds of the call: Discord once it greeted the page, and Leaf's own address once signed in. */
const held: { greeting: Promise<Discord | string> | null; discord: Discord | null; site: string | null } = {
  greeting: null,
  discord: null,
  site: null,
};

/** Forgets Discord's greeting and the sign-in (for tests). */
export function forgetCall(): void {
  held.greeting = null;
  held.discord = null;
  held.site = null;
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
const platform = (): string => LAUNCH?.params.find(([key]) => key === "platform")?.[1] ?? "none";

/** Whether a message to the page is Discord's READY, and what it said of the player's picture. */
function readyOf(data: unknown): { avatar: string } | null {
  if (!Array.isArray(data) || data[0] !== 1 || !isRecord(data[1])) return null;
  const frame = data[1];
  if (frame.cmd !== "DISPATCH" || frame.evt !== "READY") return null;
  const user = isRecord(frame.data) && isRecord(frame.data.user) ? frame.data.user : null;
  const avatar = user === null ? "none" : user.avatar === null ? "null" : typeof user.avatar;
  return { avatar };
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
  // Heard beside the SDK, and looked at once the SDK has had the message: a READY it did not take is one it never will.
  const messages = options.messages ?? (typeof window === "undefined" ? null : window);
  if (messages !== null)
    life.on(messages, "message", (e) => {
      const ready = "data" in e ? readyOf(e.data) : null;
      if (ready === null) return;
      life.after(0, () => {
        if (!greeted.yes) say("ready_unparsed", `avatar=${ready.avatar}`);
      });
    });
  let made: Discord;
  try {
    // It reads the frame and the platform from the page's query, and throws without them.
    made = new loaded.DiscordSDK(clientId, { disableConsoleLogOverride: true });
  } catch (error) {
    life.close();
    say("sdk_threw", said(error));
    return CALL_WORDS.noLaunch;
  }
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

/**
 * Signs the player in through Discord on `page`. Null once they are; otherwise why not. Discord is
 * greeted once a load (`greet`); asking again signs in again with it. `authorize` asks the player
 * (Discord's own card, the first time) for as long as they take.
 */
export async function signInToCall(page: Page, load: LoadDiscord = loadDiscord): Promise<Refused | null> {
  const hello = await ask("/v1/activity");
  const clientId = hello.status === 200 && isRecord(hello.body) ? hello.body.client_id : null;
  if (typeof clientId !== "string")
    return hello.status === 404
      ? { words: CALL_WORDS.notOpen, again: false }
      : { words: CALL_WORDS.noAnswer, again: true };
  const site = isRecord(hello.body) && typeof hello.body.site === "string" ? hello.body.site : null;
  held.greeting ??= greet(clientId, page, { load, waiting: typeof document === "undefined" ? undefined : waitingCard });
  const sdk = await held.greeting;
  if (typeof sdk === "string") return { words: sdk, again: false };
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
  if (typeof token !== "string") return { words: leafSays(signed.body), again: true };
  // Discord's half of it, which its commands after (a link out) want: a refusal, or no answer, keeps nobody out.
  await within(ANSWERED_WITHIN, sdk.commands.authenticate({ access_token: token }));
  held.discord = sdk;
  held.site = site;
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

/**
 * Where the game is (`start()`), with the page watched (`watchPage`, once the player is signed in, so
 * that what it reports is theirs); on the page Discord frames, once Discord has signed the player
 * in. Null where the page's card says why Leaf will not open in the call. Try again signs in again
 * in place where it can, and otherwise loads the page again.
 */
export async function openLeaf(page: Page): Promise<Where | null> {
  let refused = callTop() ? await signInToCall(page) : null;
  while (refused?.again === true) {
    // oxlint-disable-next-line no-await-in-loop -- one try after another, each when the player asks
    await askAgain(refused.words);
    // oxlint-disable-next-line no-await-in-loop -- as above
    refused = await signInToCall(page);
  }
  watchPage(page);
  const where = refused === null ? await start() : null;
  // Signed in through Discord and signed out all the same: the browser did not keep the cookie.
  const kept = !(callTop() && where?.mode === "shut" && where.why === "signedout");
  if (where !== null && kept) return where;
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
