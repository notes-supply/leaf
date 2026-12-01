import { afterEach, describe, expect, test } from "bun:test";

import { PAGE_ERRORS_PATH } from "@sequoia-leaf/core";

import { CALL_WORDS, type Discord, forgetCall, greet, type LoadDiscord, signInToCall, within } from "./call.ts";
import { forgetCallTrouble } from "./report.ts";
import { inTown } from "./shell.ts";
import { type Standin, standin, until } from "./standin.ts";

describe("waiting on Discord", () => {
  test("gives what comes in time, and null for what fails or never comes", async () => {
    expect(await within(1000, Promise.resolve(3))).toBe(3);
    expect(await within(1000, Promise.reject(new Error("no")))).toBeNull();
    expect(await within(20, new Promise<number>(() => undefined))).toBeNull();
  });
});

describe("what a page in a call says", () => {
  test("never names Discord's machinery to players", () => {
    for (const words of Object.values(CALL_WORDS)) expect(words).not.toMatch(/activity|sdk|frame|instance/i);
  });

  test("never tells someone in a call to open Leaf from a call", () => {
    for (const words of Object.values(CALL_WORDS)) expect(words).not.toMatch(/from a (discord )?call/i);
  });
});

/** Discord's READY, as its client posts it to the page, for a player whose picture is `avatar`. */
const readyFrame = (avatar: string | null) => [
  1,
  {
    cmd: "DISPATCH",
    evt: "READY",
    nonce: null,
    data: {
      v: 1,
      config: { cdn_host: "cdn.discordapp.com", api_endpoint: "//discord.com/api", environment: "production" },
      user: { id: "200000000000000002", username: "salus", discriminator: "0", avatar },
    },
  },
];

describe("Discord's own SDK", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
  });

  test("is greeted by Discord for a player with no picture of their own, as for one with", async () => {
    // A window as Discord frames the page: the launch in its address, Discord's client its parent.
    const win = Object.assign(new EventTarget(), {
      location: { search: "?frame_id=f-1&instance_id=i-1&platform=desktop", origin: "https://1.discordsays.com" },
      parent: { opener: null, postMessage: (): void => undefined },
    });
    Object.defineProperty(globalThis, "window", { value: win, configurable: true });
    Object.defineProperty(globalThis, "document", { value: { referrer: "" }, configurable: true });
    // Loaded with the window there, as on the page: it takes messages only from the origins it names then.
    const { DiscordSDK } = await import("@discord/embedded-app-sdk");
    /** Whether Discord's READY for a player whose picture is `avatar` greets a page. */
    const greets = (avatar: string | null): Promise<boolean | null> => {
      const sdk = new DiscordSDK("1", { disableConsoleLogOverride: true });
      win.dispatchEvent(new MessageEvent("message", { origin: "https://discord.com", data: readyFrame(avatar) }));
      return within(
        1000,
        sdk.ready().then(() => true),
      );
    };
    expect(await greets(null)).toBe(true);
    expect(await greets("a1b2c3")).toBe(true);
  });
});

/** A stand-in for Discord's SDK: how many were made, and a READY and an `authorize` a test answers. */
function fakeDiscord(behave: { threw?: boolean; authorize?: () => Promise<{ code: string }> } = {}) {
  const made = { count: 0, greet: (): void => undefined };
  const greeted = new Promise<void>((resolve) => {
    made.greet = resolve;
  });
  class Fake implements Discord {
    readonly commands: Discord["commands"] = {
      authorize: () => behave.authorize?.() ?? Promise.resolve({ code: "code-1" }),
      authenticate: () => Promise.resolve({}),
      openExternalLink: () => Promise.resolve({ opened: true }),
    };
    constructor() {
      made.count++;
      if (behave.threw === true) throw new Error("frame_id query param is not defined");
    }
    ready(): Promise<void> {
      return greeted;
    }
  }
  const load: LoadDiscord = () => Promise.resolve({ DiscordSDK: Fake });
  return { made, load };
}

/** What the page told Leaf of the call, each its message. */
const told = (w: Standin): unknown[] =>
  w.sent
    .filter((s) => s.path === PAGE_ERRORS_PATH)
    .map((s) => (typeof s.body === "object" && s.body !== null && "message" in s.body ? s.body.message : null));

describe("greeting Discord in a call", () => {
  let world: Standin | null = null;
  afterEach(() => {
    world?.done();
    world = null;
    forgetCall();
    forgetCallTrouble();
  });

  /** Leaf standing in: its Discord application, its sign-in, and its reports. */
  const leaf = (): Standin => {
    world = standin({
      "GET /v1/activity": { status: 200, body: { client_id: "1", site: "https://leaf.example" } },
      "POST /v1/activity/sign-in": { status: 200, body: { access_token: "token", discord_id: "200000000000000002" } },
      [`POST ${PAGE_ERRORS_PATH}`]: { status: 204 },
    });
    return world;
  };

  test("says when Discord's SDK did not load, and Leaf is told", async () => {
    const w = leaf();
    const words = await greet("1", "town", { load: () => Promise.reject(new TypeError("Failed to fetch")) });
    expect(words).toBe(CALL_WORDS.notLoaded);
    await until(() => told(w).length === 1, "the report");
    expect(told(w)).toEqual(["sdk_import platform=none TypeError: Failed to fetch"]);
  });

  test("says when Discord's SDK would not start, and Leaf is told", async () => {
    const w = leaf();
    expect(await greet("1", "town", { load: fakeDiscord({ threw: true }).load })).toBe(CALL_WORDS.noLaunch);
    await until(() => told(w).length === 1, "the report");
    expect(told(w)).toEqual(["sdk_threw platform=none Error: frame_id query param is not defined"]);
  });

  test("waits for Discord however long it takes, saying so, and carries on when it comes", async () => {
    const w = leaf();
    const { made, load } = fakeDiscord();
    const shown = { now: 0, ever: 0 };
    const waiting = (): (() => void) => {
      shown.now++;
      shown.ever++;
      return () => {
        shown.now--;
      };
    };
    const greeting = greet("1", "town", { load, waiting, waitingAfter: 1, slowAfter: 5 });
    await until(() => told(w).length === 1, "Leaf told it is slow");
    expect(shown).toEqual({ now: 1, ever: 1 });
    made.greet();
    expect(typeof (await greeting)).toBe("object");
    expect(shown).toEqual({ now: 0, ever: 1 });
    await until(() => told(w).length === 2, "Leaf told it came");
    expect(told(w)).toEqual(["ready_slow platform=none after=0s", "ready_late platform=none after=0s"]);
  });

  test("tells Leaf of a READY that came and Discord's SDK did not take", async () => {
    const w = leaf();
    const { made, load } = fakeDiscord();
    const messages = new EventTarget();
    const greeting = greet("1", "town", { load, messages });
    await until(() => made.count === 1, "the SDK made");
    messages.dispatchEvent(new MessageEvent("message", { origin: "https://discord.com", data: readyFrame(null) }));
    await until(() => told(w).length === 1, "the report");
    expect(told(w)).toEqual(["ready_unparsed platform=none avatar=null"]);
    made.greet();
    await greeting;
  });

  test("signs in again with the same greeting when Discord did not sign the player in the first time", async () => {
    const w = leaf();
    // Discord's answer to the first: the player closed its card. Its SDK rejects with Discord's `{ code, message }`.
    const answers = [
      () => Promise.reject(Object.assign(new Error("User cancelled"), { code: 4002 })),
      () => Promise.resolve({ code: "code-1" }),
    ];
    const { made, load } = fakeDiscord({
      authorize: () => answers.shift()?.() ?? Promise.reject(new Error("Asked too often")),
    });
    made.greet();

    expect(await signInToCall("town", load)).toEqual({ words: CALL_WORDS.refused, again: true });
    expect(await signInToCall("town", load)).toBeNull();
    expect(made.count).toBe(1);
    expect(w.sent.filter((s) => s.path === "/v1/activity/sign-in").map((s) => s.body)).toEqual([{ code: "code-1" }]);
    await until(() => told(w).length === 1, "the report");
    expect(told(w)).toEqual(["authorize_failed platform=none code=4002 User cancelled"]);
  });

  test("reuses an existing Leaf session in a call for the same Discord account without re-authorizing", async () => {
    const w = standin({
      "GET /v1/activity": {
        status: 200,
        body: { client_id: "1", site: "https://leaf.example", discord_id: "200000000000000002" },
      },
      "POST /v1/activity/sign-in": { status: 200, body: { access_token: "token", discord_id: "200000000000000002" } },
      [`POST ${PAGE_ERRORS_PATH}`]: { status: 204 },
    });
    world = w;
    let authorized = 0;
    const { made, load } = fakeDiscord({
      authorize: () => {
        authorized++;
        return Promise.resolve({ code: "code-1" });
      },
    });
    const messages = new EventTarget();
    const pending = signInToCall("town", load, { messages });
    await until(() => made.count === 1, "the SDK made");
    messages.dispatchEvent(new MessageEvent("message", { origin: "https://discord.com", data: readyFrame(null) }));
    made.greet();
    expect(await pending).toBeNull();
    expect(authorized).toBe(0);
    expect(w.sent.filter((s) => s.path === "/v1/activity/sign-in")).toEqual([]);

    // Forced re-auth (e.g. session expired before /v1/game/me) still exchanges a fresh code.
    expect(await signInToCall("town", load, { force: true })).toBeNull();
    expect(authorized).toBe(1);
    expect(w.sent.filter((s) => s.path === "/v1/activity/sign-in")).toHaveLength(1);
  });

  test("re-authorizes in a call when READY names a different Discord account than the frame cookie", async () => {
    const w = standin({
      "GET /v1/activity": {
        status: 200,
        body: { client_id: "1", site: "https://leaf.example", discord_id: "200000000000000099" },
      },
      "POST /v1/activity/sign-in": { status: 200, body: { access_token: "token", discord_id: "200000000000000002" } },
      [`POST ${PAGE_ERRORS_PATH}`]: { status: 204 },
    });
    world = w;
    let authorized = 0;
    const { made, load } = fakeDiscord({
      authorize: () => {
        authorized++;
        return Promise.resolve({ code: "code-2" });
      },
    });
    const messages = new EventTarget();
    const pending = signInToCall("town", load, { messages });
    await until(() => made.count === 1, "the SDK made");
    messages.dispatchEvent(new MessageEvent("message", { origin: "https://discord.com", data: readyFrame(null) }));
    made.greet();
    expect(await pending).toBeNull();
    expect(authorized).toBe(1);
    expect(w.sent.filter((s) => s.path === "/v1/activity/sign-in").map((s) => s.body)).toEqual([{ code: "code-2" }]);

    // An exchange answer without a valid Discord ID is refused rather than opening `/v1/game/me` unbound.
    forgetCall();
    w.done();
    world = standin({
      "GET /v1/activity": { status: 200, body: { client_id: "1", site: "https://leaf.example", discord_id: null } },
      "POST /v1/activity/sign-in": { status: 200, body: { access_token: "token" } },
      [`POST ${PAGE_ERRORS_PATH}`]: { status: 204 },
    });
    const bad = fakeDiscord({ authorize: () => Promise.resolve({ code: "code-no-id" }) });
    bad.made.greet();
    expect(await signInToCall("town", bad.load)).toEqual({ words: CALL_WORDS.noAnswer, again: true });
  });

  test("ignores READY from untrusted origins or unvalidated SDK paths, and accepts popout opener RPC sender", async () => {
    const w = standin({
      "GET /v1/activity": {
        status: 200,
        body: { client_id: "1", site: "https://leaf.example", discord_id: "200000000000000002" },
      },
      "POST /v1/activity/sign-in": { status: 200, body: { access_token: "token", discord_id: "200000000000000002" } },
      [`POST ${PAGE_ERRORS_PATH}`]: { status: 204 },
    });
    world = w;
    let authorized = 0;
    const { made, load } = fakeDiscord({
      authorize: () => {
        authorized++;
        return Promise.resolve({ code: "code-evil" });
      },
    });
    const messages = new EventTarget();
    const pending = signInToCall("town", load, { messages });
    await until(() => made.count === 1, "the SDK made");
    // Untrusted origin READY must be ignored -> forces authorize.
    messages.dispatchEvent(new MessageEvent("message", { origin: "https://evil.example", data: readyFrame(null) }));
    made.greet();
    expect(await pending).toBeNull();
    expect(authorized).toBe(1);

    // Popout opener source + SDK-validated subscribe("READY") reuses session cleanly.
    forgetCall();
    const opener = {};
    const fakeWin = Object.assign(new EventTarget(), {
      location: { origin: "https://leaf.example" },
      parent: { opener },
    });
    Object.defineProperty(globalThis, "window", { value: fakeWin, configurable: true });
    try {
      let popoutAuth = 0;
      const listeners: ((data: unknown) => void)[] = [];
      const ready = Promise.withResolvers<void>();
      const popoutLoad: LoadDiscord = () =>
        Promise.resolve({
          DiscordSDK: class {
            readonly source = opener;
            readonly commands = {
              authorize: () => {
                popoutAuth++;
                return Promise.resolve({ code: "unused" });
              },
              authenticate: () => Promise.resolve({}),
              openExternalLink: () => Promise.resolve({ opened: true }),
            };
            ready(): Promise<void> {
              return ready.promise;
            }
            subscribe(_event: "READY", listener: (data: unknown) => void): Promise<void> {
              listeners.push(listener);
              return Promise.resolve();
            }
          },
        });
      const p = signInToCall("town", popoutLoad);
      await until(() => listeners.length > 0, "subscribed to READY");
      const frame = readyFrame(null);
      // Null source is rejected even from discord.com.
      fakeWin.dispatchEvent(
        Object.assign(new Event("message"), { origin: "https://discord.com", source: null, data: frame }),
      );
      // Matching popout opener source + SDK READY dispatch succeeds.
      fakeWin.dispatchEvent(
        Object.assign(new Event("message"), { origin: "https://discord.com", source: opener, data: frame }),
      );
      for (const fn of listeners) fn({ user: { id: "200000000000000002" } });
      ready.resolve();
      expect(await p).toBeNull();
      expect(popoutAuth).toBe(0);
    } finally {
      Reflect.deleteProperty(globalThis, "window");
    }
  });
});

/** A window framed by `frame` (null: framed by another site's page, or by nothing). */
const framedBy = (frame: { closest: (selector: string) => object | null } | null): void => {
  Object.defineProperty(globalThis, "window", { value: { frameElement: frame }, configurable: true });
};

describe("a page in the town", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "window");
  });

  test("is one in the town's door, and not one framed by any other page of Leaf's origin, nor by another site", () => {
    framedBy({ closest: (selector) => (selector === "#door" ? {} : null) });
    expect(inTown()).toBe(true);
    // Discord's stand-in on Leaf's own origin frames the town: the town is not in the town.
    framedBy({ closest: () => null });
    expect(inTown()).toBe(false);
    framedBy(null);
    expect(inTown()).toBe(false);
  });
});
