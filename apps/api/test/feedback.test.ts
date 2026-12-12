/**
 * "Tell us what broke": a member's message from a page is kept with where it came from, five an hour and twenty a
 * day at most, refused to guests, read by staff newest first, and forwarded to a Discord webhook where one is set,
 * pinging nobody; the forward failing never fails the send, and the text is never logged.
 */
import { afterEach, describe, expect, it } from "bun:test";

import { playerId } from "@sequoia-leaf/core";
import { Redacted, Schema } from "effect";

import { fakeBackend, type Fetcher, HOUR, type LogLine, sessionOf, testLeaf } from "./support.ts";
import { until } from "./waits.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");
const carol = playerId("10000000-0000-0000-0000-000000000003");
const dave = playerId("10000000-0000-0000-0000-000000000004");
const T0 = Date.UTC(2026, 11, 12, 12);
const HOOK = "https://discord.test/api/webhooks/1/secret";

type Who = "alice" | "carol" | "dave" | "nobody";

const clock = { now: T0 };
let services: ReturnType<typeof testLeaf> | null = null;
let app: ReturnType<ReturnType<typeof testLeaf>["app"]> | null = null;
const posted: { url: string; body: unknown }[] = [];
const hook = { status: 204 };

function start(options: { readonly webhook?: boolean; readonly logged?: LogLine[] } = {}) {
  clock.now = T0;
  const fake = fakeBackend({
    "alice-token": () => Response.json(sessionOf(alice, "Alice_W", "CAPTAIN")),
    "carol-token": () => Response.json(sessionOf(carol, "Carol", null)),
    "dave-token": () => Response.json({ ...sessionOf(dave, "Dave", "CHIEF"), website_admin: true }),
  });
  const fetcher: Fetcher = async (url, init) => {
    if (url !== HOOK) return fake.fetcher(url, init);
    posted.push({ url, body: await new Request(url, init).json() });
    return new Response(null, { status: hook.status });
  };
  services = testLeaf(
    clock,
    fetcher,
    options.webhook === true ? { feedbackWebhook: Redacted.make(HOOK) } : {},
    options.logged === undefined ? {} : { logged: options.logged, logLevel: "Info" },
  );
  app = services.app();
}

afterEach(async () => {
  await app?.dispose();
  await services?.dispose();
  app = null;
  services = null;
  posted.length = 0;
  hook.status = 204;
});

const headers = (who: Who): Record<string, string> =>
  who === "nobody"
    ? { "Content-Type": "application/json" }
    : { Authorization: `Bearer ${who}-token`, "Content-Type": "application/json" };

const Answer = Schema.Struct({ code: Schema.optional(Schema.String) });
const Read = Schema.Struct({
  code: Schema.optional(Schema.String),
  feedback: Schema.optional(Schema.Array(Schema.Record(Schema.String, Schema.Unknown))),
});

async function send(who: Who, text: string, more: Record<string, unknown> = {}) {
  const body = { text, page: "works", version: "abc123", browser: "firefox", ...more };
  const res = await (app?.request("/v1/game/feedback", {
    method: "POST",
    headers: headers(who),
    body: JSON.stringify(body),
  }) ?? Promise.reject(new Error("not started")));
  return { status: res.status, body: Schema.decodeUnknownSync(Answer)(await res.json()) };
}

async function read(who: Who) {
  const res = await (app?.request("/v1/game/admin/feedback", { headers: headers(who) }) ??
    Promise.reject(new Error("not started")));
  return { status: res.status, body: Schema.decodeUnknownSync(Read)(await res.json()) };
}

describe("a member telling us what broke", () => {
  it("is kept with the page, its build, the browser and the time, and staff read it newest first with the name", async () => {
    start();
    expect((await send("alice", "  The belt froze.  ")).status).toBe(200);
    clock.now += 60_000;
    expect((await send("alice", "The cat sat on Send.", { page: "critters", browser: "chrome" })).status).toBe(200);
    const shown = await read("dave");
    expect(shown.status).toBe(200);
    expect((shown.body.feedback ?? []).map((f) => [f.text, f.page, f.browser, f.version, f.at, f.player])).toEqual([
      [
        "The cat sat on Send.",
        "critters",
        "chrome",
        "abc123",
        new Date(T0 + 60_000).toISOString(),
        { id: alice, name: "Alice_W" },
      ],
      ["The belt froze.", "works", "firefox", "abc123", new Date(T0).toISOString(), { id: alice, name: "Alice_W" }],
    ]);
    expect((await read("alice")).body.code).toBe("staff_only");
  });

  it("is five an hour and twenty a day at most, and says which is full", async () => {
    start();
    // Sent one after another, as a member would.
    // oxlint-disable-next-line no-await-in-loop
    for (let n = 1; n <= 5; n++) expect((await send("alice", `Try ${n}`)).status).toBe(200);
    const sixth = await send("alice", "Try 6");
    expect([sixth.status, sixth.body.code]).toEqual([429, "hour_full"]);
    for (let hour = 1; hour <= 3; hour++) {
      clock.now += HOUR;
      // oxlint-disable-next-line no-await-in-loop
      for (let n = 1; n <= 5; n++) expect((await send("alice", `Hour ${hour}, try ${n}`)).status).toBe(200);
    }
    clock.now += HOUR;
    const over = await send("alice", "One more");
    expect([over.status, over.body.code]).toEqual([429, "day_full"]);
    clock.now = T0 + 24 * HOUR + 1;
    expect((await send("alice", "A new day")).status).toBe(200);
    expect((await read("dave")).body.feedback).toHaveLength(21);
  });

  it("is refused to a guest and to nobody signed in, and empty or too long is refused to anyone", async () => {
    start();
    const guest = await send("carol", "Let me in");
    expect([guest.status, guest.body.code]).toEqual([403, "members_only"]);
    expect((await send("nobody", "Hello")).status).toBe(401);
    expect((await send("alice", "   ")).body.code).toBe("invalid_feedback");
    expect((await send("alice", "x".repeat(1001))).body.code).toBe("invalid_feedback");
    expect((await send("alice", "x".repeat(1000))).status).toBe(200);
    expect((await send("alice", "Hi", { page: "elsewhere" })).body.code).toBe("invalid_feedback");
    expect((await read("dave")).body.feedback).toHaveLength(1);
  });
});

describe("the forward to Discord", () => {
  it("posts the name, page and text with no mention allowed and no link unfurled", async () => {
    start({ webhook: true });
    const text = "@everyone @here <@&123> look https://evil.test/x and <https://a.test>";
    expect((await send("alice", text)).status).toBe(200);
    await until(() => posted.length === 1, "the forward");
    expect(posted[0]?.body).toEqual({
      username: "Leaf",
      content: `**Alice\\_W** on works:\n${text}`,
      allowed_mentions: { parse: [] },
      flags: 4,
    });
  });

  it("failing never fails the send, and logs neither the text nor the address", async () => {
    const logged: LogLine[] = [];
    start({ webhook: true, logged });
    hook.status = 500;
    expect((await send("alice", "Secret words here")).status).toBe(200);
    await until(() => logged.some((l) => JSON.stringify(l).includes("feedback_forward_failed")), "the warning");
    const all = JSON.stringify(logged);
    expect(all).not.toContain("Secret words");
    expect(all).not.toContain("secret");
    expect((await read("dave")).body.feedback).toHaveLength(1);
  });

  it("is not made where no webhook is set", async () => {
    start();
    expect((await send("alice", "Stored only")).status).toBe(200);
    expect(posted).toHaveLength(0);
  });
});
