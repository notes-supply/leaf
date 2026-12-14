import { describe, expect, test } from "bun:test";

import { messageOf, newsMoment, type Note, noteAt, NOTES, notesAt, patiently, WAIT_MOST } from "./notes.ts";

const ALL_OPEN = Date.UTC(2026, 11, 6);
const note = (id: string, at: string): Note => ({ id, at, title: id, lines: [`${id} happened.`] });
const NIGHT = note("groot-night", "2026-12-08T00:00Z");
const OPENS = Date.UTC(2026, 11, 8);
const MERGED = Date.UTC(2026, 10, 28, 15);
const ids = (notes: readonly Note[]): string[] => notes.map((n) => n.id);
const shown = (moment: number): string[] => ids(notesAt(moment));

describe("the poster", () => {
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
    expect(shown(ALL_OPEN - 1).filter((id) => four.includes(id))).toEqual([]);
    expect(ids(notesAt(ALL_OPEN)).slice(0, 4)).toEqual(four);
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
