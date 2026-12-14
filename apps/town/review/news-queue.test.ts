import { describe, expect, test } from "bun:test";

import { messageOf, type Note } from "../src/notes.ts";
import { batches, bulletin, discord, type Draft, fallback } from "./bulletin.ts";
import { eligible, type Entry, plan, postOf, prepare, publish, type Receipt } from "./news-queue.ts";

const minute = 60_000;
const day = 1440 * minute;
const note = (id: string, at = day): Note => ({
  id,
  at: new Date(at).toISOString(),
  title: "Mills now reach 4 tiles",
  lines: ["Press Reach to set the distance.", "Shorter trips are faster."],
});
const pair = ["east", "west"];
const entry = (id: string, minutes: number, channels = pair): Entry => ({
  note: note(id),
  live: minutes * minute,
  channels,
});
const headline = {
  title: "Mills reach 4 tiles",
  sources: ["mill"],
  body: ["Press Reach.", "Shorter trips are faster."],
};
const good: Draft = { items: [headline], fixes: [], topic: "" };

describe("a verified landing", () => {
  test("a hold, a future banner and expired old history stay out, a new unposted note never ages out", () => {
    const start = 10 * day;
    const records = [note("old"), note("carry", start - day), note("held", start), note("banner", start + day)];
    expect(eligible(records, start, start, (id) => id !== "held").map((n) => n.id)).toEqual(["carry"]);
    expect(eligible(records, start, start + 10 * day, () => true).map((n) => n.id)).toEqual([
      "carry",
      "held",
      "banner",
    ]);
    expect(() => eligible(records, 0, start, () => true)).toThrow();
    expect(plan([], start)).toEqual({ due: [], wake: null });
  });

  test("a landing after 19 minutes moves the wake, an empty release does not", () => {
    const entries = [entry("two", 19), entry("one", 0), entry("posted", 23, [])];
    expect(plan(entries, 25 * minute)).toEqual({ due: [], wake: 39 * minute });
    const { due, wake } = plan(entries, 39 * minute);
    expect(due.map((g) => g.notes.map((n) => n.id))).toEqual([["one", "two"]]);
    expect(wake).toBeNull();
  });

  test("a lost wake is reconstructed at the same boundaries, including the 90 minute cap", () => {
    const stream = Array.from({ length: 11 }, (_, i) => entry(String(i), i * 10));
    expect(batches(stream, 89 * minute).wake).toBe(90 * minute);
    const { due } = batches(stream, 240 * minute);
    expect(due.map((g) => [g.at / minute, g.notes.length])).toEqual([
      [90, 9],
      [120, 2],
    ]);
  });

  test("urgent notes go alone in full and leave the quiet clock alone", async () => {
    const urgent = { ...entry("gift", 8), note: { ...note("gift"), post: "now" as const } };
    const { due, wake } = plan([entry("mill", 0), urgent], 8 * minute);
    expect(wake).toBe(20 * minute);
    const [post] = await Promise.all(
      due.map((g) =>
        prepare(g, () => {
          throw new Error("never call the writer");
        }),
      ),
    );
    if (!post) throw new Error("No urgent post");
    expect(post.message).toEqual(messageOf(urgent.note));
    expect(postOf(post, new Map([["gift", urgent.note]])).notes).toEqual([urgent.note]);
  });
});

describe("Discord copy", () => {
  test("one note gives a plain headline, sentences and a pointer to the full news", async () => {
    const post = await bulletin([note("mill")], async () => good);
    expect(post.model).toBe(true);
    expect(post.text).toContain("**Mills reach 4 tiles**\nPress Reach. Shorter trips are faster.");
    expect(post.text).toContain("News tab");
    expect(discord(post.text).allowed_mentions.parse).toEqual([]);
  });

  test("the program counts the small fixes and any other notes", async () => {
    const notes = ["mill", "tap", "map", "hut"].map((id) => note(id));
    const post = await bulletin(notes, async () => ({ ...good, fixes: ["tap", "map"], topic: "phone cards" }));
    expect(post.text).toContain("2 small fixes to phone cards");
    expect(post.text).toContain("1 more change");
  });

  test("a quoted card at the end of one sentence does not swallow the next", async () => {
    const body = ['Press a Mill to see "Make planks."', "Use the arrow to find the next piece."];
    const response = await bulletin([note("mill")], async () => ({ ...good, items: [{ ...headline, body }] }));
    expect(response.model).toBe(true);
    expect(response.text).toContain(body.join(" "));
  });

  test("rejects invented numbers, unsupported or repeated sources, mentions, empty answers and the writer's banned phrases", async () => {
    const invalid = [
      { title: "Mills reach 42 tiles" },
      { sources: ["hut"] },
      { sources: ["mill", "mill"] },
      { body: ["Press once."] },
      { title: "Say goodbye to lag" },
      { title: "Hey @everyone" },
      { title: "Open <#123>" },
      { title: "See https://example.com" },
    ];
    const notes = [note("mill")];
    const posts = await Promise.all(
      invalid.map((changes) => bulletin(notes, async () => ({ ...good, items: [{ ...headline, ...changes }] }))),
    );
    for (const p of posts) expect(p).toEqual({ text: fallback(notes), model: false });
  });

  test("writer offline on a busy day quotes at most five changes, ranking prices before cosmetic fixes", async () => {
    const priced = { ...note("hut"), lines: ["A hut costs 54 Coins."] };
    const small = Array.from({ length: 74 }, (_, i) => ({ ...note(String(i)), lines: ["The bell is green."] }));
    const post = await bulletin([priced, ...small], async () => {
      throw new Error("offline");
    });
    expect(post.text.startsWith("- A hut costs 54 Coins.")).toBe(true);
    expect(post.text.match(/^- /gm)).toHaveLength(5);
    expect(post.text).toContain("70 more changes");
    expect(post.text.length).toBeLessThan(1500);
  });

  test("the sender checks the final Discord message including markdown", () => {
    expect(discord("a".repeat(1499)).content).toHaveLength(1499);
    expect(() => discord("a".repeat(1500))).toThrow();
    expect(() => discord(" ")).toThrow();
  });
});

describe("independent webhook receipts", () => {
  const members = [note("mill"), note("hut")];
  const receiptBook = () => {
    const states = new Map<string, Receipt>();
    return {
      get: (n: Note) => states.get(n.id) ?? "missing",
      put: async (n: Note, state: Receipt) => {
        states.set(n.id, state);
      },
    };
  };
  test("both channels get identical copy, a refusal retries only the missing channel", async () => {
    const { due } = plan([entry("mill", 0), entry("hut", 1)], 21 * minute);
    let writes = 0;
    const [packet] = await Promise.all(
      due.map((g) =>
        prepare(g, async () => {
          writes++;
          return { ...good, fixes: ["hut"] };
        }),
      ),
    );
    if (!packet) throw new Error("No saved post");
    expect(writes).toBe(1);
    expect(packet.channels).toEqual(pair);
    const post = postOf(packet, new Map(members.map((n) => [n.id, n])));
    const east = receiptBook(),
      west = receiptBook();
    const sent: unknown[] = [];
    const send = async (p: typeof post) => {
      sent.push(p.message);
      return 200;
    };
    await publish(post, east.get, east.put, send);
    await expect(publish(post, west.get, west.put, async () => 429)).rejects.toThrow();
    expect(members.map(west.get)).toEqual(["missing", "missing"]);
    await publish(post, east.get, east.put, send);
    await publish(post, west.get, west.put, send);
    expect(sent).toEqual([packet.message, packet.message]);
    expect(members.map(west.get)).toEqual(["sent", "sent"]);
  });
  test("a receipt on one member of a saved group repairs a partial write without another send", async () => {
    const r = receiptBook();
    await r.put(note("mill"), "sent");
    await publish({ notes: members, message: {} }, r.get, r.put, async () => {
      throw new Error("duplicate");
    });
    expect(members.map(r.get)).toEqual(["sent", "sent"]);
  });
  test("an interrupted send is held for inspection, never blindly sent again", async () => {
    const r = receiptBook();
    const post = { notes: members, message: {} };
    await expect(
      publish(post, r.get, r.put, async () => {
        throw new Error("reply lost");
      }),
    ).rejects.toThrow();
    expect(members.map(r.get)).toEqual(["sending", "missing"]);
    await expect(publish(post, r.get, r.put, async () => 200)).rejects.toThrow("unconfirmed");
  });
});
