import { describe, expect, test } from "bun:test";

import {
  deliver,
  everyPage,
  KEPT_FOR,
  messageOf,
  newsMoment,
  type Note,
  noteAt,
  NOTES,
  notesAt,
  type Posting,
  toPost,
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
      [PLAIN, NIGHT, note("third", "2026-12-08T00:00Z")],
      async (n) => {
        tried.push(n.id);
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
    const second = await deliver(next, async () => 200, keep);
    expect(second).toEqual({ took: ["plain", "third"], left: [], unmarked: [] });
    expect(
      await deliver(
        [PLAIN],
        async () => 0,
        async () => true,
      ),
    ).toEqual({ took: [], left: ["plain"], unmarked: [] });
  });

  test("a note taken whose mark could not be written does not stop the rest, and is told so the run fails", async () => {
    const sent: string[] = [];
    const marks = [false, true];
    const done = await deliver(
      [PLAIN, NIGHT],
      async (n) => sent.push(n.id) && 200,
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
