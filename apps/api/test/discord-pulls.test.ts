import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import { leaf, playerId } from "@sequoia-leaf/core";
import type { PullsNote } from "@sequoia-leaf/pulls";
import { Effect, Option, Redacted } from "effect";

import { Interactions } from "../src/discord/interactions.ts";
import { pullAskOf, readAsked, rollLines } from "../src/discord/pulls.ts";
import type { Roll, Want } from "../src/discord/videos.ts";
import { Tuning } from "../src/tuning/tuning.ts";
import { discordLayer, fakeBackend, linkedAccountOf, testLeaf } from "./support.ts";

const T0 = Date.UTC(2026, 11, 10, 12);
const ANNA = "200000000000000001";
const STRANGER = "200000000000000009";
const MEMBER = playerId("6f21c5aa-b75a-43c9-950c-e5058cb7123e");
const ACTIVITY = {
  clientId: "1576258873759760577",
  clientSecret: Redacted.make("secret"),
  botToken: Redacted.make("the-bots-token"),
  origin: "https://1576258873759760577.discordsays.com",
};

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly file: { readonly name: string; readonly type: string; readonly size: number } | null;
}

function standInDiscord() {
  const sent: Sent[] = [];
  const answer = async (url: string, init: RequestInit): Promise<Response | null> => {
    if (!url.startsWith("https://discord.com/api/v10/")) return null;
    const request = new Request(url, init);
    const path = new URL(url).pathname.slice("/api/v10".length);
    const type = request.headers.get("content-type") ?? "";
    if (type.startsWith("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("files[0]");
      const payload = form.get("payload_json");
      sent.push({
        method: request.method,
        path,
        body: typeof payload === "string" ? JSON.parse(payload) : null,
        file: file instanceof File ? { name: file.name, type: file.type, size: file.size } : null,
      });
    } else {
      const text = await request.text();
      sent.push({ method: request.method, path, body: text === "" ? null : JSON.parse(text), file: null });
    }
    if (path.startsWith("/interactions/")) return new Response(null, { status: 204 });
    if (path === "/applications/@me") return Response.json({ id: ACTIVITY.clientId, icon: null });
    return Response.json({ id: "1" });
  };
  return { sent, answer };
}

let leafs: ReturnType<typeof testLeaf>;
let discord: ReturnType<typeof standInDiscord>;
let made: { want: Want; roll: Roll }[];
const clock = { now: T0 };

function leafWith(settings: Parameters<typeof testLeaf>[2] = {}) {
  const fake = fakeBackend();
  fake.backend.discordAccounts[ANNA] = () => Response.json(linkedAccountOf(MEMBER, "Anna"));
  fake.backend.members = () => Response.json({ guild_rank: "CAPTAIN", website_admin: false });
  discord = standInDiscord();
  clock.now = T0;
  return testLeaf(clock, async (url, init) => (await discord.answer(url, init)) ?? fake.fetcher(url, init), {
    activity: ACTIVITY,
    gameLeafSpending: true,
    ...settings,
  });
}

beforeEach(() => {
  made = [];
  leafs = leafWith();
});
afterEach(async () => {
  await leafs.dispose();
});

const renderer = {
  make: (want: Want, roll: Roll) =>
    Effect.sync(() => {
      made.push({ want, roll });
      return { want, bytes: new Uint8Array(want === "video" ? 1000 : 100) };
    }),
};
const take = (...heard: unknown[]) =>
  leafs.run(
    Interactions.use((interactions) => Effect.forEach(heard, interactions.take)).pipe(
      Effect.provide(discordLayer(renderer)),
    ),
  );
const pull = (id: string, options: Record<string, unknown> = {}, who = ANNA) => ({
  id,
  application_id: "77777",
  token: `token-${id}`,
  type: 2,
  channel_id: "300",
  member: { user: { id: who, username: who === ANNA ? "anna" : "stranger" } },
  data: { name: "pull", options: Object.entries(options).map(([name, value]) => ({ name, value })) },
});
const earned = (amount: number) =>
  leafs.post(
    { kind: "earn", playerId: MEMBER, amount: leaf(amount), source: "raid", idempotencyKey: `raid:${amount}` },
    clock.now,
  );
const balance = async () => (await leafs.account(MEMBER)).balance;
const callbacks = () => discord.sent.filter((s) => s.path.startsWith("/interactions/"));
const edits = () => discord.sent.filter((s) => s.method === "PATCH");
const textOf = (body: unknown): string => JSON.stringify(body);

describe("/pull", () => {
  it("rolls 10 with the player's Leaf, puts the answer off, then edits in the video and what came out", async () => {
    await earned(12_000);
    await take(pull("1001", { count: 10 }));

    expect(await balance()).toBe(2000);
    expect(callbacks().map((c) => c.body)).toEqual([{ type: 5, data: { flags: 0 } }]);
    const [edit] = edits();
    expect(edit?.path).toBe("/webhooks/77777/token-1001/messages/@original");
    expect(edit?.file).toEqual({ name: "pulls.mp4", type: "video/mp4", size: 1000 });
    expect(edit?.body).toMatchObject({ flags: 1 << 15, attachments: [{ id: 0, filename: "pulls.mp4" }] });
    expect(textOf(edit?.body)).toContain(`<@${ANNA}> pulled 10 in Evergreen`);
    expect(textOf(edit?.body)).toContain("Leaf: 2,000");
    expect(made.map((m) => [m.want, m.roll.notes.length, m.roll.pool])).toEqual([["video", 10, "grove"]]);
  });

  it("takes a waiting free pull first for a single pull, and no Leaf", async () => {
    await earned(5000);
    await take(pull("1002"));

    expect(await balance()).toBe(5000);
    expect(textOf(edits()[0]?.body)).toContain("pulled a free pull in Evergreen");
    expect(textOf(edits()[0]?.body)).toContain("Free pulls waiting: 0");
  });

  it("never rolls twice for one interaction, however often it is heard", async () => {
    await earned(12_000);
    await take(pull("1003", { count: 10 }), pull("1003", { count: 10 }));

    expect(await balance()).toBe(2000);
    const rolled = made.map((m) => m.roll.notes.map((n: PullsNote) => n.prize).join());
    expect(rolled).toHaveLength(2);
    expect(rolled[0]).toBe(rolled[1]);
  });

  it("tells the player alone, in the Grove's words, that they have not enough Leaf, and rolls nothing", async () => {
    await earned(900);
    await take(pull("1004", { count: 10 }));

    expect(await balance()).toBe(900);
    expect(callbacks().map((c) => c.body)).toEqual([{ type: 4, data: { content: "Not enough Leaf.", flags: 64 } }]);
    expect(edits()).toEqual([]);
    expect(made).toEqual([]);
  });

  it("refuses a banner that has ended in the Grove's words", async () => {
    await earned(12_000);
    await take(pull("1005", { count: 10, banner: "banner-1" }));

    expect(callbacks().map((c) => c.body)).toEqual([
      { type: 4, data: { content: "This banner has ended.", flags: 64 } },
    ]);
    expect(await balance()).toBe(12_000);
  });

  it("refuses spending Leaf while spending is closed", async () => {
    await leafs.dispose();
    leafs = leafWith({ gameLeafSpending: false });
    await earned(12_000);
    await take(pull("1006", { count: 10 }));

    expect(callbacks().map((c) => c.body)).toEqual([
      { type: 4, data: { content: "Spending Leaf is closed right now.", flags: 64 } },
    ]);
    expect(await balance()).toBe(12_000);
  });

  it("lets a Discord user Leaf has never seen pull as a guest, with their free pull", async () => {
    await take(pull("1007", {}, STRANGER));

    expect(textOf(edits()[0]?.body)).toContain(`<@${STRANGER}> pulled a free pull in Evergreen`);
    expect(made).toHaveLength(1);
  });

  it("answers privately when asked, deciding so as the answer is put off", async () => {
    await earned(12_000);
    await take(pull("1008", { count: 10, private: true }));

    expect(callbacks().map((c) => c.body)).toEqual([{ type: 5, data: { flags: 64 } }]);
  });

  it("sends a picture of what came out instead of a video past the channel's videos a minute", async () => {
    await leafs.run(
      Tuning.use((tuning) =>
        tuning.put("discord", { rolls_per_minute: 6, videos_per_minute: 0, waiting: 30 }, MEMBER),
      ).pipe(Effect.orDie),
    );
    await earned(12_000);
    await take(pull("1009", { count: 10 }));

    expect(made.map((m) => m.want)).toEqual(["still"]);
    expect(edits()[0]?.file).toEqual({ name: "pulls.png", type: "image/png", size: 100 });
  });

  it("tells a player rolling past their rolls a minute to slow down, and rolls nothing more", async () => {
    await earned(100_000);
    await take(...Array.from({ length: 7 }, (_, k) => pull(`20${k}`, { count: 10 })));

    expect(made).toHaveLength(6);
    expect(callbacks().at(-1)?.body).toEqual({ type: 4, data: { content: "Slow down a little.", flags: 64 } });
    expect(await balance()).toBe(40_000);
  });

  it("offers Evergreen and the banners open now as it is typed", async () => {
    await take({
      ...pull("1010"),
      type: 4,
      data: { name: "pull", options: [{ name: "banner", value: "", focused: true }] },
    });

    const [offered] = callbacks();
    expect(offered?.body).toMatchObject({ type: 8 });
    expect(textOf(offered?.body)).toContain('"value":"grove"');
    expect(textOf(offered?.body)).toContain('"value":"groot-night"');
    expect(textOf(offered?.body)).not.toContain('"value":"banner-1"');
  });
});

describe("a roll's card", () => {
  it("pulls again as many from the same pool, privately when the card was private", () => {
    const asked = (flags: number) =>
      pullAskOf(
        Option.getOrThrow(
          readAsked({
            id: "1",
            application_id: "7",
            token: "t",
            type: 3,
            message: { id: "9", flags },
            data: { custom_id: "leaf:pull:10:groot-night" },
          }),
        ),
      );
    expect(asked(0)).toEqual({ n: 10, pool: "groot-night", alone: false });
    expect(asked(64 | (1 << 15))).toEqual({ n: 10, pool: "groot-night", alone: true });
  });

  it("names what came out best first, with its stars and whether it is new", () => {
    const lines = rollLines(
      [
        { t: "pull", prize: "figure:a", rarity: "Leafkin", have: 3 },
        { t: "pull", prize: "figure:b", rarity: "Treant", have: 1 },
        { t: "pull", prize: "figure:c", rarity: "Dryad", have: 1 },
      ],
      (prize) => prize.slice("figure:".length).toUpperCase(),
    );
    expect(lines).toEqual(["★★★ **B** · Treant · NEW", "★★ **C** · Dryad · NEW", "★ **A** · Leafkin · you have 3"]);
  });
});
