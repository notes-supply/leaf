import { beforeEach, describe, expect, it } from "bun:test";

import { DEFAULT_RULES, RULE_CHANGES } from "@sequoia-leaf/core";
import { Effect, Layer, Redacted } from "effect";

import { announce, AnnouncementError, type Card, embedded } from "../src/announce/publish.ts";
import { altsOf, boardsOf, rateBoard, type RatesPicture, underOf } from "../src/announce/rate-board.ts";
import { type Embed, rateCard } from "../src/announce/rate-card.ts";
import { ratesOf } from "../src/announce/rates.ts";
import { Renderer } from "../src/discord/videos.ts";
import { Startup } from "../src/jobs.ts";
import { type Fetcher, rejection, testLeaf } from "./support.ts";

const T0 = Date.UTC(2026, 10, 21, 12);
const WEBHOOK = "https://discord.test/api/webhooks/123/secret-token";
/** The webhook as it is asked: at the version of Discord's API the requests are written for. */
const HOOK = "https://discord.test/api/v10/webhooks/123/secret-token";

const rates = ratesOf(DEFAULT_RULES, RULE_CHANGES);
const card = rateCard(rates);

const value = (name: string) => card.fields.find((field) => field.name === name)?.value ?? "";

describe("rateCard", () => {
  it("says what Leaf pays under the rules it runs with", () => {
    expect(card).toMatchSnapshot();
  });

  it("fits in one Discord embed", () => {
    const size = [card.title, card.description, card.footer.text, ...card.fields.flatMap((f) => [f.name, f.value])]
      .map((text) => text.length)
      .reduce((a, b) => a + b, 0);
    expect(size).toBeLessThanOrEqual(6000);
    expect(card.description.length).toBeLessThanOrEqual(4096);
    expect(card.fields.length).toBeLessThanOrEqual(25);
    for (const field of card.fields) {
      expect(field.name.length).toBeLessThanOrEqual(256);
      expect(field.value.length).toBeLessThanOrEqual(1024);
    }
  });

  it("pays raids by gambits and wars by war points, at the rules' rates", () => {
    expect(value("Raids")).toStartWith("**110 / 80 / 60 / 50** Leaf for 3 / 2 / 1 / 0 gambits");
    expect(value("Wars")).toBe(
      "**0.5** Leaf per war point in FFA wars and snipes, **1** per war point when we take back our own claim.",
    );
    expect(value("Raid milestones")).toBe(
      "Bronze **1,000** · Silver **1,500** · Gold **2,500** · Platinum **10,000** · Diamond **15,000** · Obsidian **30,000** · Mythril **50,000**. No XP.",
    );
  });

  it("lists a quest that any of the raids can name once", () => {
    const daily = card.fields.find((field) => field.name === "Daily quests")?.value ?? "";
    expect(daily.split("\n").filter((line) => line.includes("3 of one raid or 9 wars"))).toHaveLength(1);
  });

  it("lists the latest changes, newest first, and dates the card by the latest", () => {
    const changes = [
      { date: "2026-11-21", text: "Newest." },
      { date: "2026-11-19", text: "Older." },
    ];
    const dated = rateCard(ratesOf(DEFAULT_RULES, changes));
    expect(dated.fields.at(-1)).toEqual({ name: "Recent changes", value: "**21 Nov**: Newest.\n**19 Nov**: Older." });
    expect(dated.timestamp).toBe("2026-11-21T00:00:00.000Z");
  });
});

describe("the rate card's boards", () => {
  it("are asked for with the numbers the card in words says", () => {
    const [play, quests, milestones] = boardsOf(rates).map(([, picture]) => picture);

    expect(boardsOf(rates).map(([file]) => file)).toEqual(["leaf-rates.png", "leaf-quests.png", "leaf-milestones.png"]);
    expect(play).toMatchObject({
      raids: [
        { gambits: 3, leaf: 110 },
        { gambits: 2, leaf: 80 },
        { gambits: 1, leaf: 60 },
        { gambits: 0, leaf: 50 },
      ],
      wars: { open: 0.5, claim: 1 },
    });
    expect(
      milestones?.kind === "milestones"
        ? milestones.ladders.map((ladder) => `${ladder.name}: ${ladder.tiers.map((tier) => tier.leaf).join(" ")}`)
        : [],
    ).toEqual(["Raids: 1000 1500 2500 10000 15000 30000 50000", "Wars: 300 500 800 3000 5000 10000 15000"]);
    expect(quests).toMatchObject({ slots: [{ name: "Daily" }, { name: "Weekly" }, { name: "Timed" }] });
    expect(quests?.kind === "quests" ? quests.slots[0]?.choices : []).toEqual([
      {
        goals: [
          { amount: 3, what: "of one raid" },
          { amount: 9, what: "wars" },
        ],
        leaf: 300,
        xp: 150,
      },
      {
        goals: [
          { amount: 2, what: "raids" },
          { amount: 6, what: "wars" },
        ],
        leaf: 200,
        xp: 100,
      },
      { goals: [{ amount: 300, what: "season rating" }], leaf: 250, xp: 125 },
    ]);
  });

  it("say every number in words for someone who cannot see them, as short as Discord takes", () => {
    const [play, quests, milestones] = altsOf(rates);

    expect(play).toContain(
      "110 Leaf for 3 gambits, 80 Leaf for 2 gambits, 60 Leaf for 1 gambit, 50 Leaf for 0 gambits",
    );
    expect(play).toContain("0.5 Leaf per war point in FFA wars and snipes, 1 per war point when we take back");
    expect(milestones).toContain("War milestones: Bronze 300, Silver 500, Gold 800, Platinum 3,000, Diamond 5,000");
    expect(quests).toContain("Weekly, one of: 12 of one raid or 60 wars for 800 Leaf and 400 XP;");
    expect(Math.max(play.length, quests.length, milestones.length)).toBeLessThanOrEqual(1024);
  });

  it("have under them what is no table, the latest changes, and when the card last changed", () => {
    const under = underOf(
      ratesOf(DEFAULT_RULES, [
        { date: "2026-11-21", text: "Newest." },
        { date: "2026-11-19", text: "Older." },
      ]),
    );

    expect(under).toBe(
      "**Levels**\nRaids and wars give as much XP as Leaf, quests the XP they list. Level 2 takes 1,000 XP and each " +
        "level after it 250 more. Each level pays Leaf: 100 for level 2, 25 more for each one after (300 for level 10).\n" +
        "**Quest swaps**\nSwap a daily or weekly quest you don't fancy: 1 free a day for each, then **100** Leaf a swap.\n" +
        "**Recent changes**\n**21 Nov**: Newest.\n**19 Nov**: Older.\n" +
        "-# This message updates itself whenever the rates change. Last changed <t:1795219200:D>.",
    );
    expect(underOf(rates).length).toBeLessThanOrEqual(4000);
  });
});

const embed = (title: string): Embed => ({ ...rateCard(ratesOf(DEFAULT_RULES, [])), title });
/** A card that is only words. */
const inWords = (title: string): Card<never> => ({
  wanted: "no picture",
  best: Effect.succeed(null),
  plain: embedded(embed(title)),
});

interface Sent {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
  /** The files sent beside the body, by name. */
  readonly files?: readonly string[];
}

describe("announce", () => {
  let sent: Sent[];
  let answer: (request: Sent) => Response;
  let leaf: ReturnType<typeof testLeaf>;
  let drawn: RatesPicture[];

  const discord: Fetcher = async (url, init) => {
    const asked = new Request(url, init);
    const method = init.method ?? "GET";
    const request = (asked.headers.get("content-type") ?? "").startsWith("multipart/form-data")
      ? await asked.formData().then((form) => {
          const payload = form.get("payload_json");
          return {
            method,
            url,
            body: typeof payload === "string" ? JSON.parse(payload) : undefined,
            files: [...form.entries()].flatMap(([field, file]) =>
              file instanceof File ? [`${field} ${file.name}`] : [],
            ),
          };
        })
      : await asked.text().then((text) => ({ method, url, body: text === "" ? undefined : JSON.parse(text) }));
    sent.push(request);
    return answer(request);
  };

  const run = <R extends never>(message: Card<R>, now = T0) =>
    leaf.run(announce("rates", Redacted.make(WEBHOOK), message, now));
  const asked = () => sent.map((request) => `${request.method} ${request.url}`);

  /** The rate card under `rules`, its pictures drawn as two bytes each (or not at all). */
  const pictured = (leafPerWarPoint = 0.5, draws = true, mark = 1) =>
    rateBoard(
      ratesOf({ ...DEFAULT_RULES, earning: { ...DEFAULT_RULES.earning, leafPerWarPoint } }, RULE_CHANGES),
      (picture) =>
        Effect.sync(() => {
          drawn.push(picture);
          return draws ? new Uint8Array([picture.kind === "mark" ? mark : 0, 2]) : null;
        }),
    );

  beforeEach(() => {
    sent = [];
    drawn = [];
    answer = () => Response.json({ id: "m1" });
    leaf = testLeaf({ now: T0 }, discord);
  });

  it("posts the message the first time, with mentions off, and waits for its id", async () => {
    expect(await run(inWords("Leaf rates"))).toBe("posted");

    expect(sent).toEqual([
      {
        method: "POST",
        url: `${HOOK}?wait=true`,
        body: { username: "Leaf", embeds: [embed("Leaf rates")], allowed_mentions: { parse: [] } },
      },
    ]);
  });

  it("leaves the message alone while it says the same, after checking it is still there", async () => {
    await run(inWords("Leaf rates"));

    expect(await run(inWords("Leaf rates"), T0 + 1)).toBe("unchanged");

    expect(asked()).toEqual([`POST ${HOOK}?wait=true`, `GET ${HOOK}/messages/m1`]);
  });

  it("posts the message again when someone deleted it, though it says the same", async () => {
    await run(inWords("Leaf rates"));
    answer = (request) =>
      request.method === "GET"
        ? Response.json({ message: "Unknown Message" }, { status: 404 })
        : Response.json({ id: "m2" });

    expect(await run(inWords("Leaf rates"))).toBe("posted");

    expect(sent.map((request) => request.method)).toEqual(["POST", "GET", "POST"]);
    answer = () => Response.json({ id: "m2" });
    await run(inWords("New rates"));
    expect(sent.at(-1)).toMatchObject({ method: "PATCH", url: `${HOOK}/messages/m2` });
  });

  it("edits the same message when what it says changes", async () => {
    await run(inWords("Leaf rates"));

    expect(await run(inWords("New rates"))).toBe("edited");

    expect(sent.at(-1)).toMatchObject({ method: "PATCH", url: `${HOOK}/messages/m1` });
    expect(await run(inWords("New rates"))).toBe("unchanged");
  });

  it("posts the message again when someone deleted it", async () => {
    await run(inWords("Leaf rates"));
    answer = (request) =>
      request.method === "PATCH"
        ? Response.json({ message: "Unknown Message" }, { status: 404 })
        : Response.json({ id: "m2" });

    expect(await run(inWords("New rates"))).toBe("posted");

    expect(sent.map((request) => request.method)).toEqual(["POST", "PATCH", "POST"]);
    answer = () => Response.json({ id: "m2" });
    await run(inWords("Newer rates"));
    expect(sent.at(-1)).toMatchObject({ method: "PATCH", url: `${HOOK}/messages/m2` });
  });

  it("fails without the webhook's token in what it says, and tries again next time", async () => {
    answer = () => Response.json({ message: "Missing Permissions" }, { status: 403 });

    const error = await rejection(run(inWords("Leaf rates")));

    expect(error).toBeInstanceOf(AnnouncementError);
    expect(String(error)).toContain("Discord answered 403");
    expect(String(error)).toContain("Missing Permissions");
    expect(String(error)).not.toContain("secret-token");
    expect(JSON.stringify(error)).not.toContain("secret-token");
    answer = () => Response.json({ id: "m1" });
    expect(await run(inWords("Leaf rates"))).toBe("posted");
  });

  it("posts the rate card as its three sheets under Leaf's mark, each with its words, the changes under them", async () => {
    expect(await run(pictured())).toBe("posted");

    expect(drawn.map((picture) => picture.kind)).toEqual(["rates", "quests", "milestones", "mark"]);
    const [face, posted] = sent;
    expect(face).toEqual({ method: "PATCH", url: HOOK, body: { avatar: "data:image/png;base64,AQI=" } });
    expect(posted).toMatchObject({
      method: "POST",
      url: `${HOOK}?wait=true&with_components=true`,
      files: ["files[0] leaf-rates.png", "files[1] leaf-quests.png", "files[2] leaf-milestones.png"],
      body: {
        username: "Leaf",
        flags: 1 << 15,
        allowed_mentions: { parse: [] },
        components: [
          { type: 12, items: [{ media: { url: "attachment://leaf-rates.png" }, description: altsOf(rates)[0] }] },
          { type: 12, items: [{ media: { url: "attachment://leaf-quests.png" }, description: altsOf(rates)[1] }] },
          {
            type: 12,
            items: [{ media: { url: "attachment://leaf-milestones.png" }, description: altsOf(rates)[2] }],
          },
          { type: 10, content: underOf(rates) },
        ],
        attachments: [
          { id: 0, filename: "leaf-rates.png" },
          { id: 1, filename: "leaf-quests.png" },
          { id: 2, filename: "leaf-milestones.png" },
        ],
      },
    });
    expect(sent).toHaveLength(2);
  });

  it("draws nothing while the card says the same: it only checks the message is still there", async () => {
    await run(pictured());
    drawn = [];

    expect(await run(pictured(), T0 + 1)).toBe("unchanged");

    expect(drawn).toEqual([]);
    expect(asked().slice(2)).toEqual([`GET ${HOOK}/messages/m1`]);
  });

  it("edits its own message with the new boards when a rate changes, under the face it has", async () => {
    await run(pictured());

    expect(await run(pictured(0.75))).toBe("edited");

    expect(sent.slice(2)).toMatchObject([
      {
        method: "PATCH",
        url: `${HOOK}/messages/m1?with_components=true`,
        files: ["files[0] leaf-rates.png", "files[1] leaf-quests.png", "files[2] leaf-milestones.png"],
        body: { attachments: [{ id: 0 }, { id: 1 }, { id: 2 }] },
      },
    ]);
    expect(JSON.stringify(sent.at(-1)?.body)).toContain("0.75 Leaf per war point");
    expect(await run(pictured(0.75))).toBe("unchanged");
  });

  it("draws and posts the boards again when someone deleted the message", async () => {
    await run(pictured());
    drawn = [];
    answer = (request) =>
      request.method === "GET"
        ? Response.json({ message: "Unknown Message" }, { status: 404 })
        : Response.json({ id: "m2" });

    expect(await run(pictured())).toBe("posted");

    expect(drawn).toHaveLength(4);
    expect(asked().slice(2)).toEqual([
      `GET ${HOOK}/messages/m1`,
      `PATCH ${HOOK}`,
      `POST ${HOOK}?wait=true&with_components=true`,
    ]);
  });

  it("puts the boards in place of a card in words: a new message, then the old one deleted", async () => {
    await run(inWords("Leaf rates"));
    answer = () => Response.json({ id: "m2" });

    expect(await run(pictured())).toBe("replaced");

    expect(asked().slice(1)).toEqual([
      `PATCH ${HOOK}`,
      `POST ${HOOK}?wait=true&with_components=true`,
      `DELETE ${HOOK}/messages/m1`,
    ]);
    expect(await run(pictured())).toBe("unchanged");
    expect(asked().at(-1)).toBe(`GET ${HOOK}/messages/m2`);
  });

  it("posts the boards anew when Leaf's mark is drawn another way: a message keeps the face it had", async () => {
    await run(pictured());
    answer = () => Response.json({ id: "m2" });

    expect(await run({ ...pictured(0.5, true, 7), wanted: "another look" })).toBe("replaced");

    expect(asked().slice(2)).toEqual([
      `PATCH ${HOOK}`,
      `POST ${HOOK}?wait=true&with_components=true`,
      `DELETE ${HOOK}/messages/m1`,
    ]);
  });

  it("sends the card in words when no picture can be made, and tries the pictures again the next time", async () => {
    expect(await run(pictured(0.5, false))).toBe("posted");

    expect(sent).toEqual([
      {
        method: "POST",
        url: `${HOOK}?wait=true`,
        body: { username: "Leaf", embeds: [card], allowed_mentions: { parse: [] } },
      },
    ]);
    expect(await run(pictured(0.5, false))).toBe("unchanged");
    answer = () => Response.json({ id: "m2" });
    expect(await run(pictured())).toBe("replaced");
  });

  it("keeps the card in words up, and up to date, when Discord does not take the boards", async () => {
    await run(inWords("Old rates"));
    answer = (request) =>
      request.url.includes("with_components")
        ? Response.json({ message: "Invalid Form Body" }, { status: 400 })
        : Response.json({ id: "m1" });

    expect(await run(pictured())).toBe("edited");

    expect(asked().slice(1)).toEqual([
      `PATCH ${HOOK}`,
      `POST ${HOOK}?wait=true&with_components=true`,
      `PATCH ${HOOK}/messages/m1`,
    ]);
    expect(sent.at(-1)?.body).toEqual({ username: "Leaf", embeds: [card], allowed_mentions: { parse: [] } });
  });

  it("does not hold up Leaf's start: it starts while the rate card's pictures are still not drawn", async () => {
    const waiting = testLeaf({ now: T0 }, discord, { ratesWebhook: Redacted.make(WEBHOOK) });
    const never = Renderer.of({
      make: () => Effect.never,
      picture: () => Effect.never,
      rateCard: () => Effect.never,
      fight: () => Effect.never,
    });

    await waiting.run(Effect.scoped(Layer.build(Startup)).pipe(Effect.provide(Layer.succeed(Renderer)(never))));

    await waiting.dispose();
  });
});
