import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Redacted, Schema } from "effect";

import { messageOf, NOTES_DIR, NOTES_FROM, type PatchNote, postNotes, readNotes } from "../src/announce/notes.ts";
import type { Settings } from "../src/config.ts";
import { type LogLine, MINUTE, testLeaf } from "./support.ts";

/** Monday 30 November 2026, 12:00 UTC: after the cut-off. */
const T0 = Date.UTC(2026, 10, 30, 12);
const CHANNEL = "1576702583634919647";
const ACTIVITY = {
  clientId: "1576258873759760577",
  clientSecret: Redacted.make("secret"),
  botToken: Redacted.make("the-bots-token"),
  origin: "https://1576258873759760577.discordsays.com",
};
const BOT: Partial<Settings> = { activity: ACTIVITY, notesChannel: CHANNEL };
const LAST = "More in Leaf's News: https://leaf.seqwawa.com/play/town/";

/** A message Leaf sends, of what the tests read. */
const Body = Schema.Struct({
  content: Schema.String,
  allowed_mentions: Schema.Unknown,
  nonce: Schema.optional(Schema.String),
  enforce_nonce: Schema.optional(Schema.Boolean),
});
const readBody = Schema.decodeUnknownSync(Body);

/** What the stand-in Discord was asked: the method, the path under the API, and the body. */
interface Asked {
  readonly method: string;
  readonly path: string;
  readonly body: typeof Body.Type;
}

/** A long sentence, numbered, as a note's line or point. */
const pointNo = (k: number) => `Point ${k} ${"is long and goes on. ".repeat(8)}`.trim();
/** A longer one. */
const lineNo = (k: number) => `Line ${k} ${"words that fill the message. ".repeat(10)}`.trim();

/** A stand-in Discord: a channel that takes messages, gives each an id, and can refuse or be slow. */
function standInDiscord() {
  const discord = {
    asked: [] as Asked[],
    /** Messages it holds, by id: what each says. */
    messages: new Map<string, string>(),
    /** An answer to every call instead of the usual, as when Discord is down or the bot may not post. */
    refuse: null as (() => Response) | null,
    /** While set, posts wait for it, as a slow Discord would. */
    hold: null as PromiseWithResolvers<void> | null,
  };
  const fetcher = async (url: string, init: RequestInit): Promise<Response> => {
    if (!url.startsWith("https://discord.com/api/v10/")) throw new Error(`No network for ${url}`);
    const request = new Request(url, init);
    const path = new URL(url).pathname.slice("/api/v10".length);
    const body = readBody(await request.json());
    discord.asked.push({ method: request.method, path, body });
    if (request.headers.get("authorization") !== "Bot the-bots-token") return new Response(null, { status: 401 });
    if (discord.hold) await discord.hold.promise;
    if (discord.refuse) return discord.refuse();
    if (request.method === "POST" && path === `/channels/${CHANNEL}/messages`) {
      const id = `${9000 + discord.messages.size}`;
      discord.messages.set(id, body.content);
      return Response.json({ id, content: body.content });
    }
    const edited = new RegExp(`^/channels/${CHANNEL}/messages/(\\d+)$`).exec(path)?.[1];
    if (request.method === "PATCH" && edited !== undefined) {
      if (!discord.messages.has(edited))
        return Response.json({ message: "Unknown Message", code: 10008 }, { status: 404 });
      discord.messages.set(edited, body.content);
      return Response.json({ id: edited, content: body.content });
    }
    return new Response("not found", { status: 404 });
  };
  return { discord, fetcher };
}

const clock = { now: T0 };
let stand: ReturnType<typeof standInDiscord>;
let logged: LogLine[];
let leaf: ReturnType<typeof testLeaf>;
const others: { dispose: () => Promise<void> }[] = [];

beforeEach(() => {
  clock.now = T0;
  stand = standInDiscord();
  logged = [];
  leaf = testLeaf(clock, stand.fetcher, BOT, { logged });
});
afterEach(async () => {
  await leaf.dispose();
  await Promise.all(others.splice(0).map((other) => other.dispose()));
});

const note = (id: string, at: string, more: Partial<PatchNote> = {}): PatchNote => ({
  id,
  at,
  title: `About ${id}`,
  lines: [`What changed in ${id}.`],
  ...more,
});
const post = (notes: readonly PatchNote[], on = leaf) => on.run(postNotes(notes));
const posts = () => stand.discord.asked.filter((asked) => asked.method === "POST");
const edits = () => stand.discord.asked.filter((asked) => asked.method === "PATCH");
const kept = () =>
  leaf.query<{ name: string; messageId: string }>(
    (sql) => sql`SELECT name, message_id AS messageId FROM announcements ORDER BY name`,
  );

describe("patch notes in Discord", () => {
  it("posts a note once its time has come, once", async () => {
    const notes = [note("first", "2026-11-30T11:00Z")];

    expect(await post(notes)).toBe("done");
    clock.now += MINUTE;
    expect(await post(notes)).toBe("idle");

    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.path).toBe(`/channels/${CHANNEL}/messages`);
    expect(posts()[0]?.body.content).toStartWith("**About first**");
    expect(await kept()).toEqual([{ name: "note:first", messageId: "9000" }]);
  });

  it("posts no note before its time, nor one from before the cut-off", async () => {
    const later = note("later", "2026-11-30T12:05Z");
    const notes = [note("old", "2026-11-29T23:59Z"), note("older", "2026-11-20T10:00Z"), later];

    expect(await post(notes)).toBe("idle");
    expect(posts()).toHaveLength(0);
    expect(NOTES_FROM).toBe(Date.UTC(2026, 10, 30));

    clock.now = T0 + 5 * MINUTE;
    await post(notes);
    expect(posts().map((asked) => asked.body.content.split("\n")[0])).toEqual(["**About later**"]);
  });

  it("posts the notes due oldest first", async () => {
    await post([note("b", "2026-11-30T10:00Z"), note("a", "2026-11-30T11:00Z"), note("c", "2026-11-30T09:00Z")]);

    expect(posts().map((asked) => asked.body.content.split("\n")[0])).toEqual([
      "**About c**",
      "**About b**",
      "**About a**",
    ]);
  });

  it("posts nothing without the bot", async () => {
    const without = testLeaf(clock, stand.fetcher, { activity: undefined, notesChannel: undefined });
    others.push(without);

    expect(await post([note("first", "2026-11-30T11:00Z")], without)).toBe("idle");
    expect(stand.discord.asked).toHaveLength(0);
  });

  it("edits the message when a note's text changes, and never posts it again", async () => {
    await post([note("first", "2026-11-30T11:00Z")]);
    const changed = [note("first", "2026-11-30T11:00Z", { lines: ["Said better."] })];

    clock.now += MINUTE;
    expect(await post(changed)).toBe("done");
    clock.now += MINUTE;
    await post(changed);

    expect(posts()).toHaveLength(1);
    expect(edits()).toHaveLength(1);
    expect(edits()[0]?.path).toBe(`/channels/${CHANNEL}/messages/9000`);
    expect(stand.discord.messages.get("9000")).toBe(`**About first**\n\nSaid better.\n\n${LAST}`);
  });

  it("leaves a note someone deleted in Discord deleted", async () => {
    await post([note("first", "2026-11-30T11:00Z")]);
    stand.discord.messages.clear();

    clock.now += MINUTE;
    await post([note("first", "2026-11-30T11:00Z", { title: "Renamed" })]);
    clock.now += MINUTE;
    await post([note("first", "2026-11-30T11:00Z", { title: "Renamed" })]);

    expect(posts()).toHaveLength(1);
    expect(edits()).toHaveLength(1);
  });

  it("posts a note once when two Leafs on one database file post at once, as in a deploy", async () => {
    const dir = mkdtempSync(join(tmpdir(), "leaf-notes-"));
    try {
      const databasePath = join(dir, "leaf.db");
      const first = testLeaf(clock, stand.fetcher, { ...BOT, databasePath });
      const second = testLeaf(clock, stand.fetcher, { ...BOT, databasePath });
      others.push(first, second);
      // Both migrated before either posts.
      await first.query((sql) => sql`SELECT 1`);
      await second.query((sql) => sql`SELECT 1`);
      const notes = [note("first", "2026-11-30T11:00Z"), note("second", "2026-11-30T11:30Z")];
      stand.discord.hold = Promise.withResolvers<void>();

      const both = Promise.all([post(notes, first), post(notes, second)]);
      await Bun.sleep(50);
      stand.discord.hold.resolve();
      stand.discord.hold = null;
      await both;
      clock.now += MINUTE;
      await Promise.all([post(notes, first), post(notes, second)]);

      expect(
        posts()
          .map((asked) => asked.body.content.split("\n")[0] ?? "")
          .toSorted((a, b) => a.localeCompare(b)),
      ).toEqual(["**About first**", "**About second**"]);
    } finally {
      await Promise.all(others.splice(0).map((other) => other.dispose()));
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("tries a note Discord did not take again the next minute, logging once a run", async () => {
    const notes = [note("first", "2026-11-30T11:00Z"), note("second", "2026-11-30T11:30Z")];
    stand.discord.refuse = () =>
      Response.json({ message: "You are being rate limited.", retry_after: 1.5 }, { status: 429 });

    await post(notes);
    expect(await kept()).toEqual([]);
    expect(logged).toHaveLength(1);
    expect(JSON.stringify(logged[0])).toContain("429");

    stand.discord.refuse = () => Response.json({ message: "Missing Permissions", code: 50013 }, { status: 403 });
    clock.now += MINUTE;
    await post(notes);
    expect(logged).toHaveLength(2);
    expect(JSON.stringify(logged[1])).toContain("403");

    stand.discord.refuse = null;
    clock.now += MINUTE;
    await post(notes);
    // The first run stopped at the first refusal; each refused post was not taken, and each note is posted once now.
    expect([...stand.discord.messages.values()].map((content) => content.split("\n")[0])).toEqual([
      "**About first**",
      "**About second**",
    ]);
    expect(await kept()).toHaveLength(2);
  });

  it("asks Discord to drop a repeat of a post whose answer was lost, by the note's own nonce", async () => {
    const notes = [note("first", "2026-11-30T11:00Z")];
    stand.discord.refuse = () => new Response("bad gateway", { status: 502 });
    await post(notes);
    stand.discord.refuse = null;
    clock.now += MINUTE;
    await post(notes);

    const [lost, again] = posts();
    expect(lost?.body.nonce).toBeDefined();
    expect(again?.body.nonce).toBe(lost?.body.nonce ?? "");
    expect(again?.body.enforce_nonce).toBe(true);
    expect((lost?.body.nonce ?? "").length).toBeLessThanOrEqual(25);
  });

  it("takes over a claim another Leaf left behind only once it is stale", async () => {
    // A Leaf claimed the note and stopped before Discord answered.
    await leaf.query(
      (sql) =>
        sql`INSERT INTO announcements (name, message_id, digest, updated_at) VALUES ('note:first', '', '', ${T0})`,
    );
    const notes = [note("first", "2026-11-30T11:00Z")];

    await post(notes);
    expect(posts()).toHaveLength(0);

    clock.now += 5 * MINUTE;
    await post(notes);
    expect(posts()).toHaveLength(1);
    expect(await kept()).toEqual([{ name: "note:first", messageId: "9000" }]);
  });

  it("never lets a note ping anyone", async () => {
    await post([note("first", "2026-11-30T11:00Z", { lines: ["@everyone, <@&1576702762731831416> look."] })]);
    clock.now += MINUTE;
    await post([note("first", "2026-11-30T11:00Z", { lines: ["@here, look again."] })]);

    expect(stand.discord.asked.map((asked) => asked.body.allowed_mentions)).toEqual([{ parse: [] }, { parse: [] }]);
  });
});

describe("a note as a Discord message", () => {
  it("is its title, each line, and each part of its full notes as bullets, then where to read more", () => {
    const message = messageOf(
      note("works", "2026-11-30T00:05Z", {
        title: "You in your yard",
        lines: ["You walk round your yard.", "You build within reach."],
        more: [
          { head: "Also", points: ["Belts are walked over.", "Drag to look elsewhere."] },
          { head: "Phones", points: ["Tap to walk."] },
        ],
      }),
    );

    expect(message).toBe(
      [
        "**You in your yard**",
        "You walk round your yard.",
        "You build within reach.",
        "**Also**\n- Belts are walked over.\n- Drag to look elsewhere.",
        "**Phones**\n- Tap to walk.",
        LAST,
      ].join("\n\n"),
    );
  });

  it("fits in 2,000 characters, cut after the last whole line or bullet, keeping where to read more", () => {
    const message = messageOf(
      note("big", "2026-11-30T00:05Z", {
        lines: [pointNo(0), pointNo(1)],
        more: [
          { head: "First part", points: Array.from({ length: 6 }, (_, k) => pointNo(10 + k)) },
          { head: "Second part", points: Array.from({ length: 6 }, (_, k) => pointNo(20 + k)) },
        ],
      }),
    );

    expect(message.length).toBeLessThanOrEqual(2000);
    expect(message).toEndWith(`\n\n${LAST}`);
    const body = message.slice(0, -LAST.length - 2);
    // Every line kept is whole, and the cut fell where a whole one more would not fit.
    for (const whole of body.split("\n").filter((line) => line.includes("Point")))
      expect(whole).toEndWith("is long and goes on.");
    expect(body).toContain("**Second part**");
    const next = [20, 21, 22, 23, 24, 25].find((k) => !body.includes(`Point ${k} `)) ?? 0;
    expect(next).toBeGreaterThan(20);
    // The next bullet, "\n- " and all, would not have fitted.
    expect(body.length + 3 + pointNo(next).length + 2 + LAST.length).toBeGreaterThan(2000);
  });

  it("never ends on a part's heading with none of its points", () => {
    const lines = Array.from({ length: 6 }, (_, k) => lineNo(k));
    // A heading that fits just after the lines, with no room for its first point.
    const message = messageOf(
      note("tight", "2026-11-30T00:05Z", { lines, more: [{ head: "Also", points: [lineNo(9)] }] }),
    );

    expect(message).not.toContain("**Also**");
    expect(message).toEndWith(`\n\n${LAST}`);
    expect(message.length).toBeLessThanOrEqual(2000);
  });
});

describe("the notes Leaf posts", () => {
  it("are the town's patch notes, every one readable, this feature's own among them", async () => {
    const notes = await leaf.run(readNotes(NOTES_DIR));

    expect(notes.length).toBeGreaterThan(100);
    const own = notes.find((n) => n.id === "notes-in-discord");
    expect(own?.at).toBe("2026-11-30T00:05Z");
    expect(Date.parse(own?.at ?? "")).toBeGreaterThanOrEqual(NOTES_FROM);
  });
});
