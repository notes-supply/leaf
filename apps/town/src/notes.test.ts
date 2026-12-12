import { describe, expect, test } from "bun:test";

import { sentences } from "./notes-words.ts";
import {
  CONTENT_MOST,
  deliver,
  digestDay,
  digestOf,
  digestSent,
  everyPage,
  KEPT_FOR,
  messageOf,
  newsMoment,
  type Note,
  noteAt,
  NOTES,
  notesAt,
  patiently,
  planRun,
  type Post,
  type Posting,
  postsOf,
  toPost,
  WAIT_MOST,
} from "./notes.ts";

const DAY = 86_400_000;
const ALL_OPEN = Date.UTC(2026, 11, 6);
const note = (id: string, at: string): Note => ({ id, at, title: id, lines: [`${id} happened.`] });
const NIGHT = note("groot-night", "2026-12-08T00:00Z");
const OPENS = Date.UTC(2026, 11, 8);
const MERGED = Date.UTC(2026, 10, 28, 15);
const PLAIN = note("plain", "2026-12-03T14:59Z");
const PLAIN_MERGED = Date.UTC(2026, 11, 3, 15);
const OLD = note("old", "2026-11-27T10:00Z");
const NOTES_THEN: readonly Note[] = [NIGHT, PLAIN, OLD];
const SINCE = Date.UTC(2026, 10, 28);
const merged = (id: string): number =>
  id === "old" ? Date.UTC(2026, 10, 27, 10) : id === "plain" ? PLAIN_MERGED : MERGED;
const run = (now: number, taken: readonly string[] = []): Posting => ({
  now,
  since: SINCE,
  merged,
  taken: (id) => taken.includes(id),
});
const ids = (notes: readonly Note[]): string[] => notes.map((n) => n.id);
const alone = (notes: readonly Note[]): Post[] => notes.map((n) => ({ notes: [n], message: messageOf(n) }));
const carried = (posts: readonly Post[]): string[][] => posts.map((p) => ids(p.notes));
const contentOf = (p: Post): string => {
  const m = p.message;
  return typeof m === "object" && m !== null && "content" in m && typeof m.content === "string" ? m.content : "";
};
const early = (id: string): number => (id === "groot-night" ? SINCE - 1 : merged(id));
const shown = (moment: number): string[] => ids(notesAt(moment));
const outAt = (now: number): string[] => ids(toPost(NOTES, { now, since: 0, merged: () => now, taken: () => false }));

describe("the poster", () => {
  test("posts each note that is out and not yet taken by the channel, oldest first, and never one still to come", () => {
    expect(ids(toPost(NOTES_THEN, run(MERGED)))).toEqual([]);
    expect(ids(toPost(NOTES_THEN, run(PLAIN_MERGED)))).toEqual(["plain"]);
    expect(ids(toPost(NOTES_THEN, run(OPENS - 1, ["plain"])))).toEqual([]);
    expect(ids(toPost(NOTES_THEN, run(OPENS, ["plain"])))).toEqual(["groot-night"]);
    expect(ids(toPost(NOTES_THEN, run(OPENS)))).toEqual(["plain", "groot-night"]);
    expect(ids(toPost(NOTES_THEN, run(OPENS, ["plain", "groot-night"])))).toEqual([]);
    expect(ids(toPost(NOTES_THEN, run(Date.UTC(2026, 10, 28, 1))))).toEqual([]);
    expect(ids(toPost([NIGHT], { ...run(OPENS), merged: early }))).toEqual(["groot-night"]);
    expect(ids(toPost(NOTES_THEN, { ...run(OPENS), from: OPENS }))).toEqual(["groot-night"]);
    expect(ids(toPost(NOTES_THEN, run(OPENS + KEPT_FOR + 1)))).toEqual([]);
    expect(KEPT_FOR).toBe(7 * DAY);
  });

  test("a note a channel did not take is not recorded, and the next run tries it again; nothing is lost", async () => {
    const taken: string[] = [];
    const answers = [429, 200, 503];
    const tried: string[] = [];
    const keep = async (n: Note): Promise<boolean> => taken.push(n.id) > 0;
    const first = await deliver(
      alone([PLAIN, NIGHT, note("third", "2026-12-08T00:00Z")]),
      async (p) => {
        tried.push(...ids(p.notes));
        return answers.shift() ?? 200;
      },
      keep,
    );
    expect([first, tried, taken]).toEqual([
      { took: ["groot-night"], left: ["plain", "third"], unmarked: [] },
      ["plain", "groot-night", "third"],
      ["groot-night"],
    ]);
    const next = toPost([...NOTES_THEN, note("third", "2026-12-08T00:00Z")], run(OPENS + 30 * 60_000, taken));
    expect(ids(next)).toEqual(["plain", "third"]);
    const second = await deliver(alone(next), async () => 200, keep);
    expect(second).toEqual({ took: ["plain", "third"], left: [], unmarked: [] });
    expect(
      await deliver(
        alone([PLAIN]),
        async () => 0,
        async () => true,
      ),
    ).toEqual({ took: [], left: ["plain"], unmarked: [] });
  });

  test("a note taken whose mark could not be written does not stop the rest, and is told so the run fails", async () => {
    const sent: string[] = [];
    const marks = [false, true];
    const done = await deliver(
      alone([PLAIN, NIGHT]),
      async (p) => sent.push(...ids(p.notes)) && 200,
      async () => marks.shift() ?? true,
    );
    expect([done, sent]).toEqual([
      { took: ["plain", "groot-night"], left: [], unmarked: ["plain"] },
      ["plain", "groot-night"],
    ]);
  });

  test("a commit's record is read from every page of its statuses, until a page comes back short", async () => {
    const statuses = Array.from({ length: 230 }, (_, i) => `news/NEWS_WEBHOOK/note-${i}`);
    const asked: number[] = [];
    const read = async (page: number): Promise<readonly string[]> => {
      asked.push(page);
      return statuses.slice((page - 1) * 100, page * 100);
    };
    expect(await everyPage(read, 100)).toEqual(statuses);
    expect(asked).toEqual([1, 2, 3]);
    expect(await everyPage(async (page) => (page <= 2 ? statuses.slice(0, 100) : []), 100)).toHaveLength(200);
  });

  test("a note's #playtesting is a link to the channel, with the invite beside it", () => {
    const sent = messageOf({ ...NIGHT, lines: ["say it in #playtesting."] });
    expect(JSON.stringify(sent)).toContain(
      "say it in [#playtesting](https://discord.com/channels/564411360314654722/1574050278737707029) ([join](https://discord.gg/3qMfM68SxH)).",
    );
  });

  test("each note as a message with its lines and full notes, at its own moment", () => {
    const full: Note = { ...NIGHT, more: [{ head: "New figures", points: ["Peep.", "Munch."] }] };
    expect(messageOf(full)).toEqual({
      embeds: [
        {
          title: "groot-night",
          url: "https://leaf.seqwawa.com/play/town/",
          description: "groot-night happened.\n\n**New figures**\n- Peep.\n- Munch.",
          color: 16101685,
          timestamp: "2026-12-08T00:00:00.000Z",
        },
      ],
    });
  });

  test("the notes as they are now: the three banners' and the one saying all are open wait for their moment, and go out together, the headline last", () => {
    const four = ["all-banners-open", "groot-night", "penguin-month", "up-the-tree"];
    expect(four.map((id) => NOTES.find((n) => n.id === id)).map((n) => n && noteAt(n))).toEqual(
      four.map(() => ALL_OPEN),
    );
    expect(outAt(ALL_OPEN - 1).filter((id) => four.includes(id))).toEqual([]);
    expect(outAt(ALL_OPEN).filter((id) => four.includes(id))).toEqual(four.toReversed());
    expect(ids(notesAt(ALL_OPEN)).slice(0, 4)).toEqual(four);
  });
});

describe("the day's digest", () => {
  const NOW: Note = { ...note("works-rebuilt", "2026-12-08T09:00Z"), post: "now" };
  const A = note("card-buttons", "2026-12-08T10:00Z");
  const B = note("map-word", "2026-12-08T12:00Z");

  test("a note marked to post now goes alone on any run; the rest wait for the digest, which takes them newest first", () => {
    expect(carried(postsOf([NOW, A, B], false))).toEqual([["works-rebuilt"]]);
    expect(carried(postsOf([NOW, A, B], true))).toEqual([["works-rebuilt"], ["map-word", "card-buttons"]]);
    expect(postsOf([NOW, A], true)[0]?.message).toEqual(messageOf(NOW));
    expect(carried(postsOf([NOW], true))).toEqual([["works-rebuilt"]]);
    expect(postsOf([], true)).toEqual([]);
  });

  test("the digest gives each note's title and first sentence under one head, with the News tab at the foot", () => {
    const [only] = digestOf([
      { ...A, lines: ["card-buttons happened. on small windows too!", "a second line."] },
      { ...B, lines: ["say it in #playtesting. or don't.", "a second line."] },
    ]);
    expect(only && contentOf(only)).toBe(
      [
        "**what changed in town**",
        "- **map-word**: say it in [#playtesting](https://discord.com/channels/564411360314654722/1574050278737707029) ([join](https://discord.gg/3qMfM68SxH)).",
        "- **card-buttons**: card-buttons happened.",
        "the rest of each is in the [News tab](<https://leaf.seqwawa.com/play/town/>).",
      ].join("\n"),
    );
    expect(only?.message).toMatchObject({ allowed_mentions: { parse: [] } });
  });

  test("a digest past Discord's 2,000 characters goes on in a second post, between notes, every line whole and once", () => {
    const long = Array.from({ length: 30 }, (_, i) => ({
      ...note(
        `note-${String(i).padStart(2, "0")}`,
        `2026-12-08T${String(i % 24).padStart(2, "0")}:${String(i).padStart(2, "0")}Z`,
      ),
      lines: [`${"word ".repeat(19)}end ${i}. ${"left out ".repeat(10)}.`],
    }));
    const posts = digestOf(long);
    expect(posts.length).toBe(2);
    for (const p of posts) expect(contentOf(p).length).toBeLessThanOrEqual(CONTENT_MOST);
    expect(posts.flatMap((p) => ids(p.notes)).toSorted()).toEqual(ids(long).toSorted());
    for (const p of posts)
      expect(contentOf(p).split("\n")).toEqual(
        expect.arrayContaining(p.notes.map((n) => `- **${n.id}**: ${sentences(n.lines[0] ?? "")[0]}`)),
      );
    for (const p of posts) expect(contentOf(p)).not.toContain("left out");
    expect(contentOf(posts[0] ?? { notes: [], message: null })).toStartWith("**what changed in town**");
    expect(contentOf(posts[0] ?? { notes: [], message: null })).not.toContain("News tab");
    expect(contentOf(posts[1] ?? { notes: [], message: null })).toEndWith("(<https://leaf.seqwawa.com/play/town/>).");
  });

  test("a note is posted to a channel once, across its own post, a digest, a failed digest and the runs after", async () => {
    const C = note("late-one", "2026-12-08T18:00Z");
    const notes = [NOW, A, B, C];
    const taken: string[] = [];
    const sent: string[][] = [];
    const keep = async (n: Note): Promise<boolean> => taken.push(n.id) > 0;
    const runAt = async (now: number, digest: boolean, answer = 200): Promise<void> => {
      const due = toPost(notes, { now, since: SINCE, merged: () => now, taken: (id) => taken.includes(id) });
      await deliver(postsOf(due, digest), async (p) => sent.push(ids(p.notes)) && answer, keep);
    };
    await runAt(Date.UTC(2026, 11, 8, 12, 11), false);
    await runAt(Date.UTC(2026, 11, 8, 12, 41), false);
    await runAt(Date.UTC(2026, 11, 8, 17), true, 429);
    await runAt(Date.UTC(2026, 11, 8, 17, 11), false);
    await runAt(Date.UTC(2026, 11, 9, 17), true);
    await runAt(Date.UTC(2026, 11, 9, 17, 11), false);
    await runAt(Date.UTC(2026, 11, 10, 17), true);
    expect(sent).toEqual([["works-rebuilt"], ["map-word", "card-buttons"], ["late-one", "map-word", "card-buttons"]]);
    expect(taken.toSorted()).toEqual(["card-buttons", "late-one", "map-word", "works-rebuilt"]);
  });
});

describe("the day's digest catches up", () => {
  const at = (day: number, h: number, m = 0): number => Date.UTC(2026, 11, day, h, m);
  const hhmm = (ms: number): string => new Date(ms).toISOString().slice(0, 16) + "Z";
  const NOON = note("noon-fix", hhmm(at(12, 12)));
  const GIFT: Note = { ...note("a-gift", hhmm(at(12, 13))), post: "now" };
  const EVENING = note("evening-fix", hhmm(at(12, 18)));

  /** One channel's record across runs, and what each run sent and read. */
  const channel = (notes: readonly Note[]) => {
    const taken = new Set<string>();
    const days = new Set<string>();
    const sent: string[][] = [];
    const reads = { notes: 0, days: 0 };
    const runAt = async (now: number, { answer = 200, forced = false } = {}): Promise<string[][]> => {
      const due = toPost(notes, { now, since: SINCE, merged: () => SINCE, taken: () => false });
      const plan = await planRun(due, {
        now,
        forced,
        sent: async (day) => (reads.days++, days.has(day)),
        taken: async (ns) => ((reads.notes += ns.length), new Set(ns.filter((n) => taken.has(n.id)).map((n) => n.id))),
      });
      const before = sent.length;
      const { left } = await deliver(
        plan.posts,
        async (p) => (sent.push(ids(p.notes)), answer),
        async (n) => taken.add(n.id).has(n.id),
      );
      const day = digestSent(plan, left);
      if (day !== null) days.add(day);
      return sent.slice(before);
    };
    return { runAt, days, reads, taken };
  };

  test("the day of a digest is the date of the last 17:00 UTC", () => {
    expect([digestDay(at(12, 16, 59)), digestDay(at(12, 17)), digestDay(at(12, 23, 59))]).toEqual([
      "2026-12-11",
      "2026-12-12",
      "2026-12-12",
    ]);
  });

  test("with the 17:00 run dropped, a push at 19:30 sends the day's digest, and a second run that day sends nothing", async () => {
    const ch = channel([NOON, GIFT]);
    expect(await ch.runAt(at(12, 16, 41))).toEqual([["a-gift"]]);
    expect(await ch.runAt(at(12, 19, 30))).toEqual([["noon-fix"]]);
    expect([...ch.days]).toEqual(["2026-12-12"]);
    expect(await ch.runAt(at(12, 20, 11))).toEqual([]);
  });

  test("a note out at 18:00, after the day's digest, waits for the next day's", async () => {
    const ch = channel([NOON, EVENING]);
    expect(await ch.runAt(at(12, 17, 11))).toEqual([["noon-fix"]]);
    expect(await ch.runAt(at(12, 18, 41))).toEqual([]);
    expect(await ch.runAt(at(13, 9, 11))).toEqual([]);
    expect(await ch.runAt(at(13, 17, 41))).toEqual([["evening-fix"]]);
    expect([...ch.days]).toEqual(["2026-12-12", "2026-12-13"]);
  });

  test("a digest Discord did not take marks no day, and the next run tries again; no note goes twice", async () => {
    const ch = channel([NOON, EVENING]);
    expect(await ch.runAt(at(12, 17, 11), { answer: 429 })).toEqual([["noon-fix"]]);
    expect([...ch.days]).toEqual([]);
    expect(await ch.runAt(at(12, 18, 41))).toEqual([["evening-fix", "noon-fix"]]);
    expect(await ch.runAt(at(12, 19, 11))).toEqual([]);
    expect(await ch.runAt(at(13, 17, 11))).toEqual([]);
    expect([...ch.days]).toEqual(["2026-12-12"]);
  });

  test("a day with nothing new marks nothing; runs before 17:00 and after the day's mark read no note's marks", async () => {
    const ch = channel([NOON]);
    await ch.runAt(at(12, 10));
    expect(ch.reads).toEqual({ notes: 0, days: 0 });
    await ch.runAt(at(12, 17, 11));
    const after = { ...ch.reads };
    await ch.runAt(at(12, 19));
    expect(ch.reads).toEqual({ notes: after.notes, days: after.days + 1 });
    expect(await ch.runAt(at(13, 17, 11))).toEqual([]);
    expect([...ch.days]).toEqual(["2026-12-12"]);
  });

  test("a digest started by hand goes even before 17:00, as the day of the last 17:00, and today's still comes", async () => {
    const ch = channel([NOON, EVENING]);
    expect(await ch.runAt(at(12, 14), { forced: true })).toEqual([["noon-fix"]]);
    expect([...ch.days]).toEqual(["2026-12-11"]);
    expect(await ch.runAt(at(12, 18, 11))).toEqual([["evening-fix"]]);
    expect([...ch.days]).toEqual(["2026-12-11", "2026-12-12"]);
  });
});

describe("asking GitHub", () => {
  const answer = (status: number, headers: Record<string, string> = {}): Response =>
    new Response(status === 200 ? "[]" : "{}", { status, headers });
  const asking = (answers: Response[]): { ask: () => Promise<Response>; asked: () => number } => {
    let asked = 0;
    return {
      ask: async () => {
        asked += 1;
        return answers.shift() ?? answer(200);
      },
      asked: () => asked,
    };
  };

  test("a refusal for the rate limit waits as long as GitHub says, then asks again", async () => {
    const waited: number[] = [];
    const sleep = async (ms: number): Promise<void> => void waited.push(ms);
    const NOW = 1_000_000_000_000;
    const busy = asking([
      answer(403, { "retry-after": "3" }),
      answer(429, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(NOW / 1000 + 20) }),
      answer(403),
      answer(200),
    ]);
    const res = await patiently(busy.ask, sleep, () => NOW);
    expect([res.status, busy.asked(), waited]).toEqual([200, 4, [3000, 20_000, 20_000]]);
  });

  test("after a few refusals, or one that asks too long a wait, the refusal is the answer and the run fails as before", async () => {
    const sleep = async (): Promise<void> => {};
    const always = asking(Array.from({ length: 9 }, () => answer(403)));
    expect([(await patiently(always.ask, sleep, () => 0)).status, always.asked()]).toEqual([403, 4]);
    const long = asking([answer(403, { "retry-after": String(WAIT_MOST / 1000 + 1) }), answer(200)]);
    expect([(await patiently(long.ask, sleep, () => 0)).status, long.asked()]).toEqual([403, 1]);
    const missing = asking([answer(404), answer(200)]);
    expect([(await patiently(missing.ask, sleep, () => 0)).status, missing.asked()]).toEqual([404, 1]);
  });
});

describe("the News tab before Leaf's clock is known", () => {
  test("only notes dated by the page's build show until the page has Leaf's clock; the device's clock never decides", () => {
    const built = MERGED;
    const device = Date.UTC(2026, 11, 8, 1);
    const notes = [NIGHT, note("plain", "2026-11-28T14:59Z")];
    const out = (moment: number): string[] => ids(notes.filter((n) => noteAt(n) <= moment));
    expect(newsMoment(device, false, built)).toBe(built);
    expect(out(newsMoment(device, false, built))).toEqual(["plain"]);
    expect(shown(newsMoment(device, false, built))).not.toContain("groot-night");
    expect(newsMoment(Date.UTC(2026, 10, 1), false, built)).toBe(built);
    expect(out(newsMoment(Date.UTC(2026, 10, 30), true, built))).toEqual(["plain"]);
    expect(out(newsMoment(OPENS, true, built))).toEqual(["groot-night", "plain"]);
    expect(shown(newsMoment(OPENS, true, built))).toContain("groot-night");
  });
});
