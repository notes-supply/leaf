import { afterEach, describe, expect, test } from "bun:test";

import { PAGE_ERRORS_PATH } from "@sequoia-leaf/core";

import {
  CALL_WORDS,
  type Discord,
  forgetCall,
  greet,
  type LoadDiscord,
  openOutside,
  signInToCall,
  within,
} from "./call.ts";
import { CallOpening, forgetCallTrouble } from "./report.ts";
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
    const win = Object.assign(new EventTarget(), {
      location: { search: "?frame_id=f-1&instance_id=i-1&platform=desktop", origin: "https://1.discordsays.com" },
      parent: { opener: null, postMessage: (): void => undefined },
    });
    Object.defineProperty(globalThis, "window", { value: win, configurable: true });
    Object.defineProperty(globalThis, "document", { value: { referrer: "" }, configurable: true });
    const { DiscordSDK } = await import("@discord/embedded-app-sdk");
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

function fakeDiscord(
  behave: {
    threw?: boolean;
    authorize?: () => Promise<{ code: string }>;
    authenticate?: () => Promise<unknown>;
    link?: () => void;
  } = {},
) {
  const made = { count: 0, greet: (): void => undefined };
  const greeted = new Promise<void>((resolve) => {
    made.greet = resolve;
  });
  class Fake implements Discord {
    readonly commands: Discord["commands"] = {
      authorize: () => behave.authorize?.() ?? Promise.resolve({ code: "code-1" }),
      authenticate: () => behave.authenticate?.() ?? Promise.resolve({}),
      openExternalLink: () => {
        behave.link?.();
        return Promise.resolve({ opened: true });
      },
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

  test("starts Discord while the session is pending but never trusts the host as the app configuration", async () => {
    const info = Promise.withResolvers<{ status: number; body: { client_id: string } }>();
    const w = standin(
      { "GET /v1/activity": () => info.promise },
      { href: "https://1576204968619417712.discordsays.com/play/town/" },
    );
    world = w;
    const { made, load } = fakeDiscord();
    const signing = signInToCall("town", load);
    await until(() => made.count === 1, "concurrent handshake");
    made.greet();
    info.resolve({ status: 200, body: { client_id: "2" } });
    expect(await signing).toEqual({ words: CALL_WORDS.noLaunch, again: false });
    expect(w.sent).toHaveLength(1);
  });

  test("only outside links wait for authentication, and one opening reports just times and outcomes", async () => {
    const w = leaf();
    const auth = Promise.withResolvers<void>();
    let opened = false;
    const { made, load } = fakeDiscord({
      authenticate: () => auth.promise,
      link: () => {
        opened = true;
      },
    });
    const events = new EventTarget();
    const opening = new CallOpening("desktop", events);
    w.clock.elapsed = 45;
    made.greet();
    const signed = signInToCall("town", load, { opening });
    expect(
      await within(
        1000,
        signed.then((result) => result === null),
      ),
    ).toBe(true);
    const link = openOutside("https://leaf.example");
    await Promise.resolve();
    expect(opened).toBe(false);
    w.clock.elapsed = 90;
    opening.finish("open");
    events.dispatchEvent(new Event("pagehide"));
    auth.resolve();
    expect(await link).toBe(true);
    expect(opened).toBe(true);
    const reports = w.sent.filter((s) => s.path === PAGE_ERRORS_PATH);
    expect(reports.map((s) => s.body)).toEqual([
      {
        kind: "call_open",
        platform: "desktop",
        browser: "other",
        session: "missing",
        reused: false,
        outcome: "open",
        ms: { page: 0, sdk: 45, activity: 45, ready: 45, authorize: 45, authorized: 45, signed: 45, input: 90 },
        server_ms: {},
      },
    ]);
  });

  test("refuses an exchanged identity that disagrees with a verified READY", async () => {
    world = standin({
      "GET /v1/activity": { status: 200, body: { client_id: "1" } },
      "POST /v1/activity/sign-in": { status: 200, body: { access_token: "token", discord_id: "200000000000000099" } },
    });
    const { made, load } = fakeDiscord();
    const messages = new EventTarget();
    const signing = signInToCall("town", load, { messages });
    await until(() => made.count === 1, "handshake");
    messages.dispatchEvent(new MessageEvent("message", { origin: "https://discord.com", data: readyFrame(null) }));
    made.greet();
    expect(await signing).toEqual({ words: CALL_WORDS.refused, again: true });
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
    expect(w.sent.filter((s) => s.path === "/v1/activity/sign-in").map((s) => s.body)).toEqual([
      { code: "code-2", discord_id: "200000000000000002" },
    ]);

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
    messages.dispatchEvent(new MessageEvent("message", { origin: "https://evil.example", data: readyFrame(null) }));
    made.greet();
    expect(await pending).toBeNull();
    expect(authorized).toBe(1);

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
      fakeWin.dispatchEvent(
        Object.assign(new Event("message"), { origin: "https://discord.com", source: null, data: frame }),
      );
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
    framedBy({ closest: () => null });
    expect(inTown()).toBe(false);
    framedBy(null);
    expect(inTown()).toBe(false);
  });
});
