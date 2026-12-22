import { beforeEach, describe, expect, it } from "bun:test";

import { minecraftId, type PlayerId, playerId } from "@sequoia-leaf/core";

import { runAchievementSync } from "../src/achievements/run.ts";
import { runCreditSync } from "../src/earning/run.ts";
import { runEventAwards } from "../src/event-awards.ts";
import { FeedError } from "../src/feeds.ts";
import { Logins } from "../src/players/logins.ts";
import type { SyncMode } from "../src/sync/windowed.ts";
import { fakeBackend, MINUTE, rejection, testLeaf } from "./support.ts";

const main = playerId("00000000-0000-4000-8000-00000000000a");
const alt = playerId("00000000-0000-4000-8000-00000000000b");
const T0 = Date.UTC(2026, 11, 22, 12);

interface Earned {
  readonly at: number;
  readonly row: object;
}

let raids: Earned[];
let wars: Earned[];
let milestones: Earned[];
let eventAwards: object[];
let alts: { alt: PlayerId; primary: PlayerId }[];
let reachable: boolean;
let leaf: ReturnType<typeof testLeaf>;
const clock = { now: T0 };

const within = (earned: Earned[], from: number, to: number) =>
  earned.filter(({ at }) => at >= from && at < to).map(({ row }) => row);

beforeEach(() => {
  raids = [];
  wars = [];
  milestones = [];
  eventAwards = [];
  alts = [{ alt, primary: main }];
  reachable = true;
  clock.now = T0;
  const { backend, fetcher } = fakeBackend();
  backend.credits = (from, to) => ({ raids: within(raids, from, to), wars: within(wars, from, to) });
  backend.awards = (from, to) => ({ awards: within(milestones, from, to) });
  backend.eventAwards = () => ({ awards: eventAwards });
  backend.alts = () => (reachable ? Response.json({ alts }) : new Response("down", { status: 503 }));
  leaf = testLeaf(clock, fetcher, { webUrl: "https://web.test" });
});

interface Source {
  readonly source: string;
  readonly pays: number;
  readonly earn: (n: number, player: PlayerId, minute: number) => string;
  readonly run: (mode: SyncMode) => Promise<unknown>;
}

const raided: Source = {
  source: "raids",
  pays: 110,
  earn: (n, player, minute) => {
    const at = T0 + minute * MINUTE;
    raids.push({
      at,
      row: {
        completion_id: n,
        completed_at: new Date(at).toISOString(),
        raid_name: "The Nameless Anomaly",
        season_rating: 110,
        player_uuid: player,
      },
    });
    return `raid:${n}:${player}`;
  },
  run: (mode) => leaf.run(runCreditSync(mode)),
};

const sources: readonly Source[] = [
  raided,
  {
    source: "wars",
    pays: 20,
    earn: (n, player, minute) => {
      const at = T0 + minute * MINUTE;
      wars.push({
        at,
        row: {
          war_submission_id: n,
          completed_at: new Date(at).toISOString(),
          territory: "Detlas",
          season_rating: 60,
          player_uuid: player,
          war_points: 40,
        },
      });
      return `war:${n}:${player}`;
    },
    run: (mode) => leaf.run(runCreditSync(mode)),
  },
  {
    source: "achievements",
    pays: 1000,
    earn: (n, player, minute) => {
      const at = T0 + minute * MINUTE;
      const ladder = ["raid:TNA", "raid:NOL", "raid:TCC"][n] ?? "raid:NOTG";
      const awardId = `${player}:${ladder}:bronze`;
      milestones.push({
        at,
        row: {
          award_id: awardId,
          player_uuid: player,
          achievement_key: ladder,
          milestone_id: "bronze",
          earned_at: new Date(at).toISOString(),
        },
      });
      return `achievement:${awardId}`;
    },
    run: (mode) => leaf.run(runAchievementSync(mode)),
  },
  {
    source: "guild events",
    pays: 500,
    earn: (n, player) => {
      const awardId = `event:play-the-saviour:${n}:${player}`;
      eventAwards.push({
        awardId,
        playerUuid: player,
        leaf: 500,
        event: "play-the-saviour",
        eventName: "Play the Saviour",
        milestone: "Bronze",
        at: 25,
      });
      return awardId;
    },
    run: () => leaf.run(runEventAwards),
  },
];

const paid = async () => {
  const rows = await leaf.query<{ key: string; player: string; leaf: number }>(
    (sql) => sql`
      SELECT idempotency_key AS key, player_id AS player, balance_delta AS leaf FROM ledger_entries
      WHERE origin IN ('raid', 'war', 'achievement', 'event')
    `,
  );
  return Object.fromEntries(rows.map(({ key, player, leaf: amount }) => [key, { player, leaf: amount }]));
};

describe.each(sources)("Leaf an alt earns from $source", ({ earn, run, pays }) => {
  const sync = (minute: number, mode: SyncMode = "recent") => {
    clock.now = T0 + minute * MINUTE;
    return run(mode);
  };

  it("goes to the primary, beside what the primary earned for the same thing", async () => {
    await sync(0);
    const own = earn(1, main, 1);
    const other = earn(1, alt, 1);

    await sync(5);

    expect(await paid()).toEqual({ [own]: { player: main, leaf: pays }, [other]: { player: main, leaf: pays } });
    expect(await leaf.account(alt)).toMatchObject({ balance: 0, xp: 0 });
    expect(await leaf.query((sql) => sql`SELECT DISTINCT player_id AS player FROM events`)).toEqual([{ player: main }]);
  });

  it("goes to the player the primary signs in as", async () => {
    const discordFirst = playerId("6e3a1c2e-7f00-4c4a-9d8e-1f2b3c4d5e6f");
    await leaf.run(Logins.use((logins) => logins.linkMinecraft(minecraftId(main), discordFirst, T0)));
    await sync(0);
    const key = earn(1, alt, 1);

    await sync(5);

    expect(await paid()).toEqual({ [key]: { player: discordFirst, leaf: pays } });
  });

  it.each([
    ["the switch is turned on", [], [{ alt, primary: main }], { before: alt, after: main }],
    ["the switch is turned off or the alt unlinked", [{ alt, primary: main }], [], { before: main, after: alt }],
    [
      "the alt becomes the primary",
      [{ alt, primary: main }],
      [{ alt: main, primary: alt }],
      { before: main, after: alt },
    ],
  ])("is paid once, and what was paid stays put, when %s", async (_name, was, becomes, player) => {
    alts = was;
    await sync(0);
    const first = earn(1, alt, 1);
    await sync(5);
    expect(await paid()).toEqual({ [first]: { player: player.before, leaf: pays } });

    alts = becomes;
    const second = earn(2, alt, 2);
    await sync(6);
    const settled = {
      [first]: { player: player.before, leaf: pays },
      [second]: { player: player.after, leaf: pays },
    };
    expect(await paid()).toEqual(settled);

    alts = was;
    expect(await sync(7, "deep")).toMatchObject({ recorded: 0, leafPaid: 0 });
    alts = becomes;
    expect(await sync(8, "deep")).toMatchObject({ recorded: 0, leafPaid: 0 });
    expect(await paid()).toEqual(settled);
  });

  it("is paid to nobody while the list of alts cannot be read, then to the primary", async () => {
    await sync(0);
    const key = earn(1, alt, 1);
    reachable = false;

    clock.now = T0 + 5 * MINUTE;
    expect(await rejection(run("recent"))).toBeInstanceOf(FeedError);
    expect(await paid()).toEqual({});

    reachable = true;
    await sync(60);
    expect(await paid()).toEqual({ [key]: { player: main, leaf: pays } });
  });
});

describe("an alt's raid", () => {
  it("counts for the primary's quests and not the alt's", async () => {
    await raided.run("recent");
    raided.earn(1, alt, 1);
    clock.now = T0 + 5 * MINUTE;

    await raided.run("recent");

    const counted = ["activities", "quest_players", "quests"].map((table) =>
      leaf.query((sql) => sql`SELECT DISTINCT player_id AS player FROM ${sql(table)}`),
    );
    expect(await Promise.all(counted)).toEqual([[{ player: main }], [{ player: main }], [{ player: main }]]);
  });
});
