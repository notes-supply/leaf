import { describe, expect, test } from "bun:test";

import { messageOf, type Note } from "../src/notes.ts";
import { batches, bulletin, discord, type Draft, fallback } from "./bulletin.ts";
import { confirm, eligible, type Entry, plan, postOf, prepare, publish, type Receipt } from "./news-queue.ts";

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
const good: Draft = { items: [headline] };

describe("a verified landing", () => {
  test("activation groups the whole outstanding digest once, then quiet periods apply again", async () => {
    const backlog = [entry("tap", 0), entry("mill", 90), entry("map", 290), entry("sent", 305, [])];
    const { deliveries, wake } = await prepare(backlog, 310 * minute, async () => good, true);
    expect(wake).toBeNull();
    expect(deliveries.map((d) => d.packet.ids)).toEqual([["tap", "mill", "map"]]);
    expect(deliveries[0]?.packet.channels).toEqual(pair);
    expect(deliveries[0]?.copy?.text).toContain("and 2 smaller fixes");
    expect(plan(backlog, 310 * minute).due).toHaveLength(3);
    expect(plan([entry("new", 311)], 311 * minute).wake).toBe(331 * minute);
  });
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
    const { deliveries, wake } = await prepare([entry("mill", 0), urgent], 8 * minute, () => {
      throw new Error("never call the writer");
    });
    expect(wake).toBe(20 * minute);
    const post = deliveries[0]?.packet;
    if (!post) throw new Error("No urgent post");
    expect(post.message).toEqual(messageOf(urgent.note));
    expect(postOf(post, new Map([["gift", urgent.note]])).notes).toEqual([urgent.note]);
  });
});

describe("fixes waiting for a headline", () => {
  const fixes = [entry("tap", 0), entry("button", 1)];
  const held = [{ ...entry("tap", 0), held: true }, entry("button", 1)];
  const minor = async () => ({ items: [] });

  test("repositioned controls and a faster load stay folded even if the writer calls both out", async () => {
    const records = [
      { ...entry("tap", 0), note: { ...note("tap"), lines: ["Pick now sits on the left of the toolbar."] } },
      {
        ...entry("button", 1),
        note: { ...note("button"), lines: ["The game restores the page in stages. Your shed loads first."] },
      },
    ];
    const result = await prepare([...records, entry("mill", 45)], 65 * minute, async (notes) =>
      notes[0]?.id === "mill"
        ? good
        : {
            items: notes.map((n) => ({
              sources: [n.id],
              title: "The shed is quicker",
              body: ["The shed opens faster."],
            })),
          },
    );
    expect(result.deliveries).toHaveLength(1);
    expect(result.deliveries[0]?.carried.map((n) => n.id)).toEqual(["tap", "button"]);
    expect(result.deliveries[0]?.copy?.text).toContain("and 2 smaller fixes");
  });

  test("nothing to send yet, then one closing count and one packet with every receipt", async () => {
    const quiet = await prepare(fixes, 21 * minute, minor);
    expect(quiet.deliveries).toEqual([]);
    expect(quiet.defer.map((n) => n.id)).toEqual(["tap", "button"]);
    expect(quiet.wake).toBe(day);
    // Stopped after saving only one of the two decisions.
    const queued = [...held, entry("mill", 45), entry("box", 46)];
    const calls: string[][] = [];
    const publish = await prepare(queued, 66 * minute, async (notes) => {
      calls.push(notes.map((n) => n.id));
      return good;
    });
    expect(calls).toEqual([["mill", "box"]]);
    expect(publish.deliveries).toHaveLength(1);
    expect(publish.deliveries[0]?.packet.ids).toEqual(["mill", "box", "tap", "button"]);
    expect(publish.deliveries[0]?.copy?.text).toContain("and 3 smaller fixes in the [News tab]");
    expect(publish.defer).toEqual([]);
    expect(publish.wake).toBeNull();
  });

  test("a single fix can wait until the next real headline", async () => {
    const fixesOnly = await prepare([entry("slip", 0)], 20 * minute, minor);
    expect(fixesOnly.deliveries).toEqual([]);
    expect(fixesOnly.wake).toBe(day);
    const later = await prepare(
      [{ ...entry("slip", 0), held: true }, entry("mill", 60)],
      80 * minute,
      async () => good,
    );
    expect(later.deliveries[0]?.packet.ids).toEqual(["mill", "slip"]);
    expect(later.deliveries[0]?.copy?.text).toContain("and 1 smaller fix in the [News tab]");
  });

  test("immediate news goes alone and multiple quiet groups get just one line at midnight UTC", async () => {
    const gift = { ...entry("gift", 32), note: { ...note("gift"), post: "now" as const } };
    const queued = [...held, gift, entry("slide", 60), entry("flick", 61)];
    const before = await prepare(queued, day - 1, minor);
    expect(before.deliveries.map((d) => d.packet.ids)).toEqual([["gift"]]);
    expect(before.wake).toBe(day);
    const at = await prepare(queued, day, minor);
    expect(at.deliveries.map((d) => d.packet.ids)).toEqual([["gift"], ["tap", "button", "slide", "flick"]]);
    expect(at.deliveries[1]?.at).toBe(day);
    expect(at.deliveries[1]?.packet.message).toMatchObject({
      content: expect.stringMatching(/^4 smaller fixes in the \[News tab\][^\n]+$/),
    });
    expect(at.wake).toBeNull();
  });

  test("the last landing of a day can carry fixes, but a late wake cannot pass them into tomorrow", async () => {
    const last = await prepare([...held, entry("mill", 1439)], day, async () => good);
    expect(last.deliveries.map((d) => [d.at, d.packet.ids])).toEqual([[day, ["mill", "tap", "button"]]]);
    const late = await prepare([...held, entry("mill", 1440)], day + 21 * minute, async () => good);
    expect(late.deliveries.map((d) => [d.at, d.packet.ids])).toEqual([
      [day, ["tap", "button"]],
      [day + 20 * minute, ["mill"]],
    ]);
  });

  test("the fallback carries the original count and a different channel backlog stays separate", async () => {
    const crashed = async () => {
      throw new Error("offline");
    };
    const next = await prepare([...held, entry("mill", 30)], 50 * minute, crashed);
    expect(next.deliveries[0]?.copy?.text).toContain("and 2 smaller fixes");
    const solo = await prepare([...held, entry("mill", 30, ["west"])], 50 * minute, async () => good);
    expect(solo.deliveries[0]?.packet.ids).toEqual(["mill"]);
    expect(solo.wake).toBe(day);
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
    const post = await bulletin(notes, async () => good);
    expect(post.text).toContain("and 3 smaller fixes in the [News tab]");
  });

  test("repairs one draft with the exact failed check and the original notes", async () => {
    const bad = { items: [{ ...headline, body: ["Long ".repeat(26).trim() + ".", "Try it."] }] };
    const notes = [note("mill")];
    const requests: string[] = [];
    const post = await bulletin(notes, async (source, correction) => {
      expect(source).toBe(notes);
      requests.push(correction?.failedCheck ?? "first");
      if (!correction) return bad;
      expect(correction.draft).toEqual(bad);
      return good;
    });
    expect(requests).toEqual(["first", "item 1 body, sentence 1 has 26 words, limit 25"]);
    expect(post.model).toBe(true);
    expect(post.failures).toHaveLength(1);
  });

  test("two rejected drafts use a factual heading and one detail even for an old joke title", async () => {
    const mill = {
      ...note("mill"),
      title: "the wheel got out of your way",
      lines: ["mills take grain. one sack makes 2 flour.", "Try the bakery."],
    };
    let calls = 0;
    const post = await bulletin([mill], async () => {
      calls++;
      return { items: [{ ...headline, title: "Mills take grain", body: ["This is not just grain.", "Press Pick."] }] };
    });
    expect(calls).toBe(2);
    expect(post.model).toBe(false);
    expect(post.failures[0]).toContain("not just");
    expect(post.text.split("\n\n")[0]).toBe("**Mills take grain**\nOne sack makes 2 flour.");
  });

  test("a small repair has no headline in either path, even if the draft calls it out", async () => {
    const layout = {
      ...note("slip"),
      title: "The sign moved",
      lines: ["On a phone a plot card could cover the buy button. The button now stays clear."],
    };
    const notes = [note("mill"), layout];
    const post = await bulletin(notes, async () => ({
      items: [headline, { sources: ["slip"], title: "The sign moved", body: ["The button stays clear."] }],
    }));
    for (const copy of [post.text, fallback(notes)]) {
      expect(copy.match(/^\*\*/gm)).toHaveLength(1);
      expect(copy).toContain("and 1 smaller fix to cards on phones in the [News tab]");
    }
    expect(fallback([layout])).not.toContain("**");
  });

  test("one folded count combines different topics and preserves a new phone feature", async () => {
    const tree = { ...note("mill"), lines: ["The tree opens on phones. A label no longer hides under your thumb."] };
    const small = ["Arm", "Clock", "Cart", "Bell", "Map"].map((id) => ({
      id,
      at: tree.at,
      title: id,
      lines: [id + " fits better."],
    }));
    const result = await bulletin([tree, ...small], async () => good);
    expect(result.folded).toBe(5);
    expect(result.text).toContain("and 5 smaller fixes in the [News tab]");
    expect(result.text.match(/^\*\*/gm)).toHaveLength(1);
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
    for (const p of posts) expect(p).toMatchObject({ text: fallback(notes), model: false });
  });

  test("writer offline on a busy day quotes at most five changes, ranking prices before cosmetic fixes", async () => {
    const priced = { ...note("hut"), lines: ["A hut costs 54 Coins."] };
    const small = Array.from({ length: 74 }, (_, i) => ({ ...note(String(i)), lines: ["The bell is green."] }));
    const post = await bulletin([priced, ...small], async () => {
      throw new Error("offline");
    });
    expect(post.text).toContain("A hut costs 54 Coins.");
    expect(post.text.match(/^\*\*/gm)).toHaveLength(5);
    expect(post.text).toContain("70 smaller fixes");
    expect(post.text.length).toBeLessThan(1500);
  });

  test("the sender checks the final Discord message including markdown", () => {
    expect(discord("a".repeat(1499)).content).toHaveLength(1499);
    expect(() => discord("a".repeat(1500))).toThrow();
    expect(() => discord(" ")).toThrow();
  });
});

describe("independent webhook receipts", () => {
  test("acknowledge only the saved Discord copy, and leave definite refusals to the retry policy", async () => {
    const packet = { channels: pair, ids: ["mill"], message: discord("A fresh mill.") };
    expect(await confirm(Response.json({ content: "A fresh mill." }), packet)).toBe(200);
    await expect(confirm(Response.json({ content: "Something else" }), packet)).rejects.toThrow("different content");
    expect(await confirm(new Response(null, { status: 429 }), packet)).toBe(429);
  });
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
    let writes = 0;
    const { deliveries } = await prepare([entry("mill", 0), entry("hut", 1)], 21 * minute, async () => {
      writes++;
      return good;
    });
    const packet = deliveries[0]?.packet;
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
