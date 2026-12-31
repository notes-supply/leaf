import type { Page } from "@sequoia-leaf/core";

import { el } from "./dom.ts";
import { inCall, LAUNCH, platformOf } from "./launch.ts";
import { noticeCard, pageCard, restart, start, type Where } from "./live.ts";
import { ask, askAhead, isRecord, outside } from "./net.ts";
import { type CallOpening, type CallTrouble, callTrouble, watchPage } from "./report.ts";
import { type Scope, scope } from "./scope.ts";
import { inTown, tell } from "./shell.ts";
import { clearDiscordBar } from "./top.ts";

const WAITING_AFTER = 3000;
const GREETED_WITHIN = 15_000;
const ANSWERED_WITHIN = 10_000;
const LINE_EVERY_MS = 1000;

export const CALL_WORDS = {
  notOpen: "Leaf is not open in Discord yet.",
  waiting: "Waiting for Discord.",
  notLoaded: "Leaf could not load. Try again.",
  noLaunch: "Discord did not say which call this is. Close Leaf and open it again.",
  refused: "Discord did not sign you in. Try again.",
  noAnswer: "Leaf did not answer. Try again.",
  notKept: "This browser did not keep your sign-in.",
} as const;

export const callTop = (): boolean => inCall() && !inTown();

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

export type LoadDiscord = () => Promise<{
  DiscordSDK: new (clientId: string, configuration: { disableConsoleLogOverride: boolean }) => Discord;
}>;

const loadDiscord: LoadDiscord = () => import("./discord-sdk.ts");

const held: {
  greeting: Promise<Discord | string> | null;
  readyId: string | null;
  authenticated: Promise<void> | null;
  discord: Discord | null;
  site: string | null;
  userId: string | null;
  reused: boolean;
} = {
  greeting: null,
  readyId: null,
  authenticated: null,
  discord: null,
  site: null,
  userId: null,
  reused: false,
};

export function forgetCall(): void {
  held.greeting = null;
  held.readyId = null;
  held.authenticated = null;
  held.discord = null;
  held.site = null;
  held.userId = null;
  held.reused = false;
}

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

const leafSays = (body: unknown): string =>
  isRecord(body) && typeof body.message === "string" ? `${body.message}.` : CALL_WORDS.noAnswer;

const said = (what: unknown): string => (what instanceof Error ? `${what.name}: ${what.message}` : String(what));

const platform = (): string => platformOf(LAUNCH) ?? "none";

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

function readyUserId(data: unknown): string | null {
  const user = isRecord(data) && isRecord(data.user) ? data.user : null;
  return user !== null && typeof user.id === "string" && /^\d{17,20}$/.test(user.id) ? user.id : null;
}

function rpcSource(sdk: Discord | null): unknown {
  if (sdk?.source !== undefined && sdk.source !== null) return sdk.source;
  if (typeof window === "undefined") return null;
  try {
    const opener: unknown = window.parent?.opener;
    if (opener !== undefined && opener !== null) return opener;
  } catch {}
  return window.parent;
}

function fromDiscord(messages: EventTarget, e: Event, sdk: Discord | null): boolean {
  const origin = "origin" in e && typeof e.origin === "string" ? e.origin : "";
  const ownOrigin = typeof window === "undefined" ? "" : window.location.origin;
  if (origin !== ownOrigin && !DISCORD_ORIGINS.has(origin)) return false;
  if (typeof window === "undefined" || messages !== window) return true;
  const source = "source" in e ? e.source : null;
  const expected = rpcSource(sdk);
  return source !== null && expected !== null && source === expected;
}

function readyOf(data: unknown): { avatar: string; userId: string | null } | null {
  if (!Array.isArray(data) || data[0] !== 1 || !isRecord(data[1])) return null;
  const frame = data[1];
  if (frame.cmd !== "DISPATCH" || frame.evt !== "READY") return null;
  const user = isRecord(frame.data) && isRecord(frame.data.user) ? frame.data.user : null;
  const avatar = user === null ? "none" : user.avatar === null ? "null" : typeof user.avatar;
  return { avatar, userId: readyUserId(frame.data) };
}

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

const seconds = (from: number): string => `after=${Math.round((outside.elapsed() - from) / 1000)}s`;

export async function greet(
  clientId: string,
  page: Page,
  options: {
    load?: LoadDiscord;
    opening?: CallOpening | undefined;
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
  options.opening?.mark("sdk");
  if (loaded === null) return CALL_WORDS.notLoaded;
  const life = scope().child();
  const greeted = { yes: false };
  const messages = options.messages ?? (typeof window === "undefined" ? null : window);
  const ready = watchReady(life, messages, greeted, (avatar) => say("ready_unparsed", `avatar=${avatar}`));
  let made: Discord;
  try {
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
    options.opening?.mark("ready");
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

const waitingCard = (): (() => void) =>
  noticeCard({
    title: "Opening Leaf",
    line: CALL_WORDS.waiting,
    buttons: [{ word: "Try again", quiet: true, go: () => outside.reload() }],
  });

export interface Refused {
  readonly words: string;
  readonly again: boolean;
}

async function exchangeCall(
  sdk: Discord,
  clientId: string,
  page: Page,
  opening?: CallOpening,
): Promise<Refused | null> {
  opening?.mark("authorize");
  const authorized = await sdk.commands
    .authorize({ client_id: clientId, response_type: "code", state: "", prompt: "none", scope: ["identify"] })
    .catch((error: unknown) => {
      const detail = isRecord(error)
        ? `code=${String(error.code)} ${typeof error.message === "string" ? error.message : ""}`
        : said(error);
      callTrouble(page, "authorize_failed", platform(), detail.trim());
      return null;
    });
  opening?.mark("authorized");
  if (authorized === null) return { words: CALL_WORDS.refused, again: true };
  const signed = await ask(opening ? "/v1/activity/sign-in?opening" : "/v1/activity/sign-in", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: authorized.code }),
  });
  opening?.mark("signed");
  if (isRecord(signed.body)) opening?.server(signed.body.server_ms);
  const token = signed.status === 200 && isRecord(signed.body) ? signed.body.access_token : null;
  const discordId = signed.status === 200 && isRecord(signed.body) ? signed.body.discord_id : null;
  if (typeof token !== "string" || typeof discordId !== "string" || !/^\d{17,20}$/.test(discordId))
    return { words: leafSays(signed.body), again: true };
  if (held.readyId !== null && discordId !== held.readyId) return { words: CALL_WORDS.refused, again: true };
  held.userId = discordId;
  held.authenticated = within(ANSWERED_WITHIN, sdk.commands.authenticate({ access_token: token })).then((reply) => {
    if (reply !== null) opening?.mark("authenticated");
  });
  return null;
}

async function helloCall(opening?: CallOpening): Promise<
  | {
      readonly clientId: string;
      readonly site: string | null;
      readonly discordId: string | null;
      readonly cookie: boolean;
    }
  | Refused
> {
  const hello = await askAhead(opening ? "/v1/activity?opening" : "/v1/activity");
  opening?.mark("activity");
  const body = hello.status === 200 && isRecord(hello.body) ? hello.body : null;
  if (body === null || typeof body.client_id !== "string")
    return hello.status === 404
      ? { words: CALL_WORDS.notOpen, again: false }
      : { words: CALL_WORDS.noAnswer, again: true };
  return {
    clientId: body.client_id,
    cookie: body.cookie === true,
    site: typeof body.site === "string" ? body.site : null,
    discordId: typeof body.discord_id === "string" ? body.discord_id : null,
  };
}

function sessionOf(info: { cookie: boolean; discordId: string | null }, force = false): CallOpening["session"] {
  if (force) return "rejected";
  if (info.discordId === null) return info.cookie ? "invalid" : "missing";
  if (held.readyId === null) return "unverified";
  return held.readyId === info.discordId ? "matched" : "different";
}

export async function signInToCall(
  page: Page,
  load: LoadDiscord = loadDiscord,
  options: { force?: boolean; messages?: EventTarget; opening?: CallOpening | undefined } = {},
): Promise<Refused | null> {
  const { opening } = options;
  const activity = helloCall(opening);
  const known = /^https:\/\/(\d{5,25})\.discordsays\.com$/.exec(new URL(outside.href()).origin)?.[1];
  const begin = (clientId: string) =>
    greet(clientId, page, {
      load,
      opening,
      ...(options.messages === undefined ? {} : { messages: options.messages }),
      onUser: (id) => {
        held.readyId = id;
      },
    });
  if (known) held.greeting ??= begin(known);
  const info = await activity;
  if ("words" in info) return info;
  if (known && known !== info.clientId) return { words: CALL_WORDS.noLaunch, again: false };
  held.greeting ??= begin(info.clientId);
  const waiting = scope();
  if (typeof document !== "undefined") waiting.after(WAITING_AFTER, () => waiting.hold(waitingCard()));
  const sdk = await held.greeting.finally(() => waiting.close());
  if (typeof sdk === "string") return { words: sdk, again: false };
  const session = sessionOf(info, options.force);
  if (opening) opening.session = session;
  const reusing = session === "matched";
  if (reusing) held.userId = held.readyId;
  else {
    const refused = await exchangeCall(sdk, info.clientId, page, opening);
    if (refused !== null) return refused;
  }
  held.discord = sdk;
  held.site = info.site;
  held.reused = reusing;
  return null;
}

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

async function signInWithRetry(page: Page, force: boolean, opening?: CallOpening): Promise<Refused | null> {
  let refused = await signInToCall(page, loadDiscord, { force, opening });
  while (refused?.again === true) {
    // oxlint-disable-next-line no-await-in-loop -- one try after another, each when the player asks
    await askAgain(refused.words);
    // oxlint-disable-next-line no-await-in-loop -- as above
    refused = await signInToCall(page, loadDiscord, { force, opening });
  }
  return refused;
}

const callSignedOut = (where: Where | null): boolean =>
  callTop() && where?.mode === "shut" && where.why === "signedout";

interface CallStart {
  opening: CallOpening;
  verified(discord: string): void;
}

async function startCall(
  page: Page,
  force: boolean,
  call?: CallStart,
): Promise<{ refused: Refused | null; where: Where | null }> {
  const hello = askAhead("/v1/game/hello").then((answer) => {
    call?.opening.mark("hello");
    return answer;
  });
  const refused = await signInWithRetry(page, force, call?.opening);
  if (refused !== null) return { refused, where: null };
  if (held.userId === null) return { refused: { words: CALL_WORDS.noAnswer, again: false }, where: null };
  call?.opening.mark("reads");
  call?.verified(held.userId);
  const where = await start(held.userId, hello);
  if (call) {
    call.opening.mark("me");
    call.opening.reused = held.reused && where.mode === "live";
  }
  return { refused: null, where };
}

export async function openLeaf(page: Page, call?: CallStart): Promise<Where | null> {
  clearDiscordBar();
  let { refused, where } = callTop() ? await startCall(page, false, call) : { refused: null, where: await start() };
  if (held.reused && callSignedOut(where)) {
    restart();
    ({ refused, where } = await startCall(page, true, call));
  }
  if (where !== null && !callSignedOut(where)) {
    watchPage(page);
    return where;
  }
  if (!callTop()) watchPage(page);
  if (refused?.words === CALL_WORDS.notLoaded) {
    pageCard("Leaf was updated", "Reload to open Leaf in Discord.", "Reload", () => outside.reload());
  } else pageCard("Leaf did not open", refused?.words ?? CALL_WORDS.notKept, "Try again", () => outside.reload());
  return null;
}

export const leafSite = (): string | null => held.site;

export async function openOutside(url: string): Promise<boolean> {
  const discord = held.discord;
  if (discord === null) {
    const asked = inTown();
    if (asked) tell({ town: "open", url });
    return asked;
  }
  await held.authenticated;
  const answer = await within(ANSWERED_WITHIN, discord.commands.openExternalLink({ url }));
  return answer !== null && answer.opened !== false;
}

export function callLine(life: Scope, text: () => string): void {
  if (!inCall()) return;
  const line = el("p", "k-call-line", { id: "call-line" });
  document.body.append(line);
  document.body.dataset.call = "";
  const draw = (): void => {
    line.textContent = text();
  };
  draw();
  life.every(LINE_EVERY_MS, draw, "call line");
}
