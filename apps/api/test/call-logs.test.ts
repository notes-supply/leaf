import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Redacted } from "effect";

import { DISCORD_API } from "../src/config.ts";
import { fakeBackend, type Fetcher, type LogLine, testLeaf } from "./support.ts";

const CLIENT = "1576258873759760577";
const FRAME = `https://${CLIENT}.discordsays.com`;
const BOT = "the-bot-token";
const INSTANCE = "i-1503012345678901234-gc-1386049999999999999-1386050000000000000";
const LAUNCH = `?instance_id=${INSTANCE}&location_id=gc-1-2&launch_id=1503012345678901235&frame_id=frame-z9&platform=mobile&mobile_app_version=250.17`;

const discord =
  (backend: Fetcher): Fetcher =>
  async (url, init) => {
    if (!url.startsWith(`${DISCORD_API}/`)) return backend(url, init);
    const request = new Request(url, init);
    if (url.endsWith("/oauth2/token")) {
      const code = new URLSearchParams(await request.text()).get("code") ?? "";
      return code.startsWith("code-")
        ? Response.json({ access_token: `token-${code.slice(5)}` })
        : Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    if (url.endsWith("/users/@me")) {
      const name = /^Bearer token-(.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
      return Response.json({ id: name === "ann" ? "200000000000000001" : "200000000000000002", username: name });
    }
    return Response.json({ instance_id: INSTANCE, users: ["200000000000000001"] });
  };

let publicDir: string;
beforeAll(() => {
  publicDir = mkdtempSync(join(tmpdir(), "leaf-call-pages-"));
  mkdirSync(join(publicDir, "town"));
  writeFileSync(join(publicDir, "town", "index.html"), "<!doctype html><title>Town</title>");
});
afterAll(() => {
  rmSync(publicDir, { recursive: true, force: true });
});

let logged: LogLine[];
let leafs: ReturnType<typeof testLeaf>;
let app: ReturnType<(typeof leafs)["app"]>;
beforeEach(() => {
  logged = [];
  const activity = { clientId: CLIENT, clientSecret: Redacted.make("s"), botToken: Redacted.make(BOT), origin: FRAME };
  leafs = testLeaf(
    { now: Date.now() },
    discord(fakeBackend().fetcher),
    { publicDir, activity },
    {
      logged,
      logLevel: "Info",
    },
  );
  app = leafs.app();
});
afterEach(async () => {
  await app.dispose();
  await leafs.dispose();
});

const steps = () =>
  logged
    .filter((line) => typeof line.message === "string" && line.message.startsWith("call_"))
    .map((line) => [line.message, line.annotations]);

async function signIn(name: string): Promise<string> {
  const answer = await app.request("/v1/activity/sign-in", {
    method: "POST",
    headers: { Origin: FRAME, "Content-Type": "application/json" },
    body: JSON.stringify({ code: `code-${name}` }),
  });
  return answer.headers.getSetCookie()[0]?.split(";")[0] ?? "";
}

async function seat(cookie: string): Promise<void> {
  const me: unknown = await (await app.request("/v1/game/me", { headers: { Cookie: cookie } })).json();
  const player = typeof me === "object" && me !== null && "player" in me ? me.player : null;
  const id = typeof player === "object" && player !== null && "id" in player ? player.id : "";
  await app.request("/v1/game/sittings/call", {
    method: "POST",
    headers: { Cookie: cookie, Origin: FRAME, "Content-Type": "application/json" },
    body: JSON.stringify({ player: id, instance: INSTANCE }),
  });
}

describe("a launch of Leaf in a Discord call, in Leaf's log", () => {
  it("is a line for each step: Discord's /, the pages, the sign-in and the seat, with how each went", async () => {
    await app.request(`/${LAUNCH}`);
    await app.request(`/play/town/${LAUNCH}`);
    await app.request("/play/town/");
    const ann = await signIn("ann");
    await app.request("/v1/activity/sign-in", {
      method: "POST",
      headers: { Origin: FRAME, "Content-Type": "application/json" },
      body: JSON.stringify({ code: "not-a-code" }),
    });
    await seat(ann);
    await seat(await signIn("bo"));

    expect(steps()).toEqual([
      [
        "call_entry",
        {
          launched: true,
          words: "frame_id,instance_id,platform,location_id,launch_id",
          platform: "mobile",
          discordVersion: "250.17",
        },
      ],
      ["call_page", { page: "/play/town/", status: 200 }],
      ["call_sign_in", { outcome: "ok", player: expect.any(String) }],
      ["call_sign_in", { outcome: "discord_refused" }],
      ["call_seat", { player: expect.any(String), outcome: "seated" }],
      ["call_sign_in", { outcome: "ok", player: expect.any(String) }],
      ["call_seat", { player: expect.any(String), outcome: "not_in_call" }],
    ]);
  });

  it("says nothing of the launch, the code Discord gave or a token", async () => {
    await app.request(`/${LAUNCH}`);
    await app.request(`/play/town/${LAUNCH}`);
    await seat(await signIn("ann"));

    const said = JSON.stringify(steps());
    for (const secret of [INSTANCE, "1503012345678901235", "frame-z9", "gc-1-2", "code-ann", "token-ann"])
      expect(said).not.toContain(secret);
  });

  it("reports only known times and outcomes even with a signed-in cookie", async () => {
    const cookie = await signIn("ann");
    const timing = {
      kind: "call_open",
      platform: "desktop",
      browser: "chrome",
      session: "matched",
      reused: true,
      outcome: "open",
      ms: { sdk: 32, ready: 44, input: 190 },
      server_ms: {},
    };
    const send = (body: object, origin = FRAME) =>
      app.request("/v1/game/page-errors", {
        method: "POST",
        headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await send(timing, "https://not-leaf.example")).status).toBe(403);
    expect((await send({ ...timing, ms: { ready: "ann" } })).status).toBe(400);
    expect((await send({ ...timing, player: "ann", ms: { ...timing.ms, access_token: "token-ann" } })).status).toBe(
      204,
    );
    expect(steps().filter(([name]) => name === "call_open")).toEqual([["call_open", timing]]);
  });

  it("distinguishes no cookie from an invalid one, and times the server exchange on request", async () => {
    const info = (cookie: string) => app.request("/v1/activity?opening", { headers: { Cookie: cookie } });
    expect(await (await info("")).json()).toMatchObject({ cookie: false, discord_id: null });
    expect(await (await info("__Host-leaf_session=gone")).json()).toMatchObject({ cookie: true, discord_id: null });
    const signed = await app.request("/v1/activity/sign-in?opening", {
      method: "POST",
      headers: { Origin: FRAME, "Content-Type": "application/json" },
      body: JSON.stringify({ code: "code-ann" }),
    });
    expect(await signed.json()).toMatchObject({
      server_ms: {
        token: expect.any(Number),
        user: expect.any(Number),
        identity: expect.any(Number),
        session: expect.any(Number),
      },
    });
  });

  it("says how greeting Discord went wrong on the page, signed in or not, as an info line", async () => {
    const trouble = {
      page: "town",
      kind: "call",
      version: "v",
      browser: "chrome",
      message: "ready_slow platform=desktop after=15s",
      stack: "",
    };
    const answer = await app.request("/v1/game/page-errors", {
      method: "POST",
      headers: { Origin: FRAME, "Content-Type": "application/json" },
      body: JSON.stringify(trouble),
    });

    expect(answer.status).toBe(204);
    expect(steps()).toEqual([
      ["call_trouble", { player: null, page: "town", browser: "chrome", version: "v", trouble: trouble.message }],
    ]);
    const line = logged.find((l) => l.message === "call_trouble");
    expect(line?.level).toBe("INFO");
    expect(logged.some((l) => l.message === "page_error")).toBe(false);
  });

  it("is said for a launch that came without all of its words, and not for the website's /", async () => {
    await app.request("/?frame_id=frame-z9&platform=ios");
    await app.request("/");

    expect(steps()).toEqual([
      ["call_entry", { launched: false, words: "frame_id,platform", platform: "other", discordVersion: "none" }],
    ]);
  });

  it("names the version of Discord's app a phone launched from: none from a desktop, and never anything but a version", async () => {
    const desktop = `?instance_id=${INSTANCE}&frame_id=frame-z9&platform=desktop`;
    await app.request(`/${desktop}`);
    await app.request(`/${desktop}&mobile_app_version=${encodeURIComponent("<b>250.17</b>")}`);
    await app.request(`/${desktop}&mobile_app_version=${"9".repeat(33)}`);

    expect(steps()).toEqual(
      ["none", "other", "other"].map((version) => [
        "call_entry",
        expect.objectContaining({ platform: "desktop", discordVersion: version }),
      ]),
    );
  });
});
