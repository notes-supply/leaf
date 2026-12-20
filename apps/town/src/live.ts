import { DAY_MS, utcDay } from "@sequoia-leaf/core";
import { accoladeLine, followLeaf, followPurse, type Member, member } from "@sequoia-leaf/kit/live.ts";
import { ask, type Backoff, backoff, isRecord, listen, outside } from "@sequoia-leaf/kit/net.ts";
import {
  hearPresent,
  here as sayHere,
  type Present,
  type Resting,
  stay as sayStay,
} from "@sequoia-leaf/kit/presence.ts";
import { leafClock } from "@sequoia-leaf/kit/realtime.ts";
import { lookFor, skinOf } from "@sequoia-leaf/kit/skin.ts";
import { HOME, later } from "@sequoia-leaf/town/clock.ts";

import { hooks } from "./game.ts";
import { memoTtl3 } from "./gpu.ts";
import type { AwayLine, Count, Deeds, Guild, Happening, Me, Moment, Person, Quest, RoomSays, Tone } from "./guild.ts";
import { likedLine, type Line, lineFor, makePace } from "./news.ts";
import { readQuest, readQuests } from "./quests-wire.ts";
import { type Gone, type Here, resters, standing, type Where, whereabouts } from "./where.ts";

export { readQuests };

const NEWS_BACKOFF: Backoff = { first: 3000, most: 24_000, jitter: 0.25 };

const RANKS = ["recruit", "recruiter", "captain", "strategist", "chief", "owner"] as const;
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function rankName(rank: string | null): string {
  if (rank === null) return "Friend";
  const known = RANKS.find((r) => r === rank.toLowerCase());
  return known ? capital(known) : rank;
}

export const GUEST = "Guest";

const GUEST_BOARD = "Quests are for members of Sequoia. Join the guild to take part.";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const NO_REROLL = "Could not reroll it. Try again in a moment.";

export interface Ev {
  id: number;
  type: string;
  at: number;
  data: Record<string, unknown>;
  who: { id: string; name: string } | null;
}

export function readEvent(v: unknown): Ev | null {
  if (!isRecord(v) || typeof v.id !== "number" || typeof v.type !== "string" || !isRecord(v.data)) return null;
  const at = typeof v.created_at === "string" ? Date.parse(v.created_at) : NaN;
  const p = v.player;
  const who =
    isRecord(p) && typeof p.id === "string" && typeof p.username === "string" ? { id: p.id, name: p.username } : null;
  return { id: v.id, type: v.type, at: Number.isFinite(at) ? at : 0, data: v.data, who };
}

export const readEvents = (body: unknown): Ev[] =>
  isRecord(body) ? list(body.events).flatMap((e) => readEvent(e) ?? []) : [];

const leafOf = (data: unknown): number => (isRecord(data) ? Math.max(0, num(data.leaf) ?? 0) : 0);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function milestoneLabel(e: Ev): string | undefined {
  if (e.type === "achievement_paid") return typeof e.data.label === "string" ? e.data.label : "a milestone";
  if (e.type === "leaf_earned" && e.data.source === "event" && typeof e.data.detail === "string") return e.data.detail;
  return undefined;
}

// Only paid events show Leaf. The letter itself pays nothing.
export function letterLines(events: readonly Ev[]): AwayLine[] {
  const lines: AwayLine[] = [];
  let raids = 0;
  let raidLeaf = 0;
  let wars = 0;
  let warLeaf = 0;
  const quests: string[] = [];
  let questLeaf = 0;
  let level = 0;
  let levelLeaf = 0;
  const labels: string[] = [];
  let milestoneLeaf = 0;
  for (const e of events) {
    if (e.type === "accolade_earned") {
      const text = accoladeLine(e);
      if (text) lines.push({ art: "banner", text });
    } else if (e.type === "leaf_earned" && e.data.source === "raid") {
      raids++;
      raidLeaf += leafOf(e.data);
    } else if (e.type === "leaf_earned" && e.data.source === "war") {
      wars++;
      warLeaf += leafOf(e.data);
    } else if (e.type === "quest_completed" && isRecord(e.data.quest)) {
      quests.push(typeof e.data.quest.title === "string" ? e.data.quest.title : "a quest");
      questLeaf += isRecord(e.data.quest.reward) ? leafOf(e.data.quest.reward) : 0;
    } else if (e.type === "level_up") {
      level = Math.max(level, num(e.data.level) ?? 0);
      levelLeaf += leafOf(e.data);
    } else {
      const label = milestoneLabel(e);
      if (label === undefined) continue;
      labels.push(label);
      milestoneLeaf += leafOf(e.data);
    }
  }
  const line = (art: AwayLine["art"], text: string, got: number): void => {
    lines.push(got > 0 ? { art, text, got } : { art, text });
  };
  if (raids > 0) line("leaf", `${plural(raids, "raid", "raids")} with the guild`, raidLeaf);
  if (wars > 0) line("banner", `${plural(wars, "war", "wars")} for the guild`, warLeaf);
  if (quests.length > 0)
    line(
      "leaf",
      quests.length === 1 ? `A quest finished: ${quests[0] ?? ""}` : `${quests.length} quests finished`,
      questLeaf,
    );
  if (level > 0) line("leaf", `You reached level ${level}`, levelLeaf);
  if (labels.length > 0)
    line(
      "leaf",
      labels.length === 1 ? `A milestone reached: ${labels[0] ?? ""}` : `${labels.length} milestones reached`,
      milestoneLeaf,
    );
  return lines;
}

const WEEK = 7 * 24 * 3_600_000;

export function weekOf(events: readonly Ev[], now: number, asked = 50): Count[] {
  const since = now - WEEK;
  const recent = events.filter((e) => e.at >= since);
  const whole = events.length < asked || events.some((e) => e.at < since);
  const more = whole ? "" : "+";
  const earned = (source: string): number =>
    recent.filter((e) => e.type === "leaf_earned" && e.data.source === source).length;
  const quests = recent.filter((e) => e.type === "quest_completed").length;
  return [
    ["Raids", `${earned("raid")}${more}`],
    ["Wars", `${earned("war")}${more}`],
    ["Quests", `${quests}${more}`],
  ];
}

// In milliseconds.
export const BEGINS = 6000;
export const KEPT = 50;

const when = (v: unknown): number => (typeof v === "string" ? Date.parse(v) : NaN);

export function readDay(body: unknown): { day: Deeds["day"]; flag: { land: string; happened: number } | null } | null {
  const today = isRecord(body) && isRecord(body.today) ? body.today : null;
  const from = when(today?.from);
  const raids = num(today?.raids);
  const wars = num(today?.wars);
  if (!isRecord(body) || !Number.isFinite(from) || raids === null || wars === null) return null;
  const war = isRecord(body.last_war) ? body.last_war : null;
  const happened = when(war?.occurred_at);
  return {
    day: { from, party: raids, war: wars },
    flag:
      war && typeof war.territory === "string" && Number.isFinite(happened) ? { land: war.territory, happened } : null,
  };
}

const keyOf = (m: Moment): string => `${m.kind}|${m.what}|${m.happened}`;
const fought = (m: Moment): { land: string; happened: number } => ({ land: m.what, happened: m.happened });

export function makeNews(meId: string): {
  said(day: Deeds["day"], flag: { land: string; happened: number } | null): void;
  add(e: Ev, old?: boolean): void;
  due(now: number): Happening[];
  deeds(): Deeds;
} {
  let last = -Infinity;
  const known = new Map<string, { m: Moment & { who: Person[] }; told: boolean }>();
  let before: Moment | null = null;
  let day: Deeds["day"] = { from: 0, party: 0, war: 0 };
  let deeds: Deeds = { moments: [], day };
  const ready: Happening[] = [];
  const person = (e: Ev): Person | null => (e.who ? { id: e.who.id, name: e.who.name, you: e.who.id === meId } : null);
  const show = (): void => {
    const kept = [...known.values()].map((k) => k.m);
    deeds = { moments: before && !known.has(keyOf(before)) ? [before, ...kept] : kept, day };
  };
  return {
    said(counted, flag) {
      day = counted;
      before = flag && { kind: "war", what: flag.land, who: [], happened: flag.happened, at: 0 };
      show();
    },
    add(e, old = false) {
      if (e.id <= last) return;
      last = e.id;
      const who = person(e);
      if (!who) return;
      if (e.type === "leaf_earned" && (e.data.source === "raid" || e.data.source === "war")) {
        const kind = e.data.source === "raid" ? "party" : "war";
        const what = typeof e.data.detail === "string" ? e.data.detail : "";
        const happened = when(e.data.occurred_at);
        const m: Moment & { who: Person[] } = {
          kind,
          what,
          who: [],
          happened: Number.isFinite(happened) ? happened : e.at,
          at: e.at + BEGINS,
        };
        const key = keyOf(m);
        if (!old && !known.has(key) && before && key === keyOf(before)) return;
        const k = known.get(key) ?? { m, told: false };
        if (e.at < k.m.at && !k.m.who.some((p) => p.id === who.id)) k.m.who.push(who);
        if (!known.has(key)) {
          known.set(key, k);
          const from = utcDay(m.happened) * DAY_MS;
          if (!old && from > day.from) day = { from, party: 0, war: 0 };
          if (!old && from === day.from) day = { ...day, [kind]: day[kind] + 1 };
          for (const [oldest, gone] of known) {
            if (known.size <= KEPT) break;
            known.delete(oldest);
            if (gone.m.kind === "war" && (!before || later(fought(gone.m), fought(before)) > 0)) before = gone.m;
          }
        }
        show();
      } else if (old) return;
      else if (e.type === "level_up" && typeof e.data.level === "number")
        ready.push({ kind: "reached", who, level: e.data.level });
      else {
        const label = milestoneLabel(e);
        if (label !== undefined) ready.push({ kind: "milestone", who, label });
      }
    },
    due(now) {
      for (const k of known.values()) {
        const { m } = k;
        if (k.told || m.at > now) continue;
        k.told = true;
        if (now >= m.at + HOME.over) continue;
        const who = m.who.toSorted((a, b) => Number(b.you) - Number(a.you));
        ready.push(
          m.kind === "party"
            ? { kind: "party", who, raid: m.what || "a raid", at: m.at }
            : { kind: "war", who, land: m.what || "new ground", at: m.at },
        );
      }
      return ready.splice(0);
    },
    deeds: () => deeds,
  };
}

export const VISITORS_MOST = 12;
export const RESTING_MOST = 12;

const listedRank = (guest: boolean, rank: string | null): string | null =>
  guest ? GUEST : rank === null ? null : rankName(rank);

export const listedGone = ({ place, guest, ...r }: Resting): Gone => ({
  ...r,
  rank: listedRank(guest, null),
  at: place,
});

export const listedHere = ({ place, guest, ...p }: Present): Here => ({
  ...p,
  rank: listedRank(guest, p.rank),
  at: place,
});

interface Prepared {
  me: Member;
  quests: Quest[];
  since: Ev[];
  first: boolean;
  mark: number;
  week: Count[];
}

let ready: Prepared | null = null;
export const prepared = (): Prepared | null => ready;

const PAGES = 10;

async function newsAfter(after: number, pages: number): Promise<Ev[] | null> {
  const a = await ask(`/v1/me/events?after=${after}`);
  if (a.status !== 200) return null;
  const page = readEvents(a.body);
  const last = page.reduce((n, e) => Math.max(n, e.id), after);
  if (page.length < 100 || pages <= 1 || last === after) return page;
  const rest = await newsAfter(last, pages - 1);
  return rest === null ? null : [...page, ...rest];
}

export async function prepare(cursor: number | null): Promise<boolean> {
  const me = member();
  if (!me) return false;
  if (me.guest) {
    ready = { me, quests: [], since: [], first: cursor === null, mark: cursor ?? 0, week: [] };
    return true;
  }
  const [quests, recent, since] = await Promise.all([
    ask("/v1/me/quests"),
    ask("/v1/me/events"),
    cursor === null ? Promise.resolve([]) : newsAfter(cursor, PAGES),
  ]);
  if (quests.status !== 200 || recent.status !== 200 || since === null) return false;
  ready = {
    me,
    quests: readQuests(quests.body),
    since,
    first: cursor === null,
    mark: cursor === null ? me.cursor : since.reduce((n, e) => Math.max(n, e.id), cursor),
    week: weekOf(readEvents(recent.body), outside.now()),
  };
  return true;
}

export function unprepare(): void {
  ready = null;
}

const FRAME_MS = 16;

// In milliseconds.
const BOARD_EVERY = 5 * 60_000;

async function followGuildNews(news: ReturnType<typeof makeNews>): Promise<void> {
  let a = await ask("/v1/game/guild/events");
  for (let tries = 0; (a.status === 0 || a.status >= 500) && tries < 5; tries++) {
    // oxlint-disable-next-line no-await-in-loop -- waiting before trying again
    await new Promise((again) => setTimeout(again, backoff(NEWS_BACKOFF, tries)));
    // oxlint-disable-next-line no-await-in-loop -- one try at a time
    a = await ask("/v1/game/guild/events");
  }
  const newest = a.status === 200 ? readEvents(a.body) : [];
  const counted = readDay(a.body);
  if (counted) news.said(counted.day, counted.flag);
  for (const e of newest) news.add(e, true);
  const from = newest.at(-1);
  listen(
    "/v1/game/guild/events/stream",
    (e) => {
      const ev = readEvent(e.data);
      if (ev) news.add(ev);
    },
    from ? { after: from.id } : {},
  );
}

export function makeLive(p: Prepared): Guild {
  let me = p.me;
  let quests = p.quests;
  let told = p.mark;
  let listed: { present: Here[]; resting: Gone[]; gone: Gone[] } = { present: [], resting: [], gone: [] };
  let room: RoomSays = { room: () => null, ranks: new Map(), stirred: new Map() };
  const whereMemo = memoTtl3(FRAME_MS, (l: typeof listed, m: ReturnType<RoomSays["room"]>, _s: number) =>
    whereabouts({ me: me.id, room: m, ...l, ranks: room.ranks, stirred: room.stirred }),
  );
  const whereNow = (): ReadonlyMap<string, Where> => whereMemo(outside.now(), listed, room.room(), room.stirred.size);
  let begun = false;
  const ears = new Set<(h: Happening) => void>();
  const news = makeNews(me.id);
  const pace = makePace<{ line: Line; feed: (text: string, tone: Tone) => void }>();
  const tell = (h: Happening): void => {
    for (const fn of ears) fn(h);
  };
  const sayDue = (): void => {
    for (const { line, feed } of pace.due(outside.now())) feed(line[0], line[1]);
  };
  let asking = false;
  let swapping = false;
  let swapped = 0;
  let inDoor = false;
  let boardStale = false;
  let boardStaleGen = 0;
  const markBoardStale = (): void => {
    boardStale = true;
    boardStaleGen++;
  };
  async function fetchBoard(): Promise<void> {
    if (asking) return;
    asking = true;
    const before = swapped;
    const staleAt = boardStaleGen;
    const a = await ask("/v1/me/quests");
    asking = false;
    if (a.status !== 200) return;
    if (!swapping && swapped === before) {
      quests = readQuests(a.body);
      if (boardStaleGen === staleAt) boardStale = false;
    } else if (!swapping) void fetchBoard();
  }

  function begin(): void {
    if (begun) return;
    begun = true;
    hearPresent((seen, staying, gone) => {
      listed = { present: seen.map(listedHere), resting: staying.map(listedGone), gone: gone.map(listedGone) };
    });
    followPurse();
    if (me.guest) return;
    followLeaf(
      (type, event, id) => {
        if (type === "accolade_earned" && id > told) {
          const line = accoladeLine(event);
          if (line) hooks.accolade(line);
        }
        told = Math.max(told, id);
        if (type === "leaf_earned" || type === "quest_completed" || type === "quest_rerolled") {
          if (inDoor) markBoardStale();
          else void fetchBoard();
        }
        const liked = type === "camp_liked" ? likedLine(event) : null;
        if (liked) pace.add({ line: liked, feed: hooks.feed }, outside.now());
      },
      (fresh) => {
        me = fresh;
      },
    );
    void followGuildNews(news);
    setInterval(() => {
      if (inDoor) {
        markBoardStale();
        return;
      }
      if (!document.hidden) void fetchBoard();
    }, BOARD_EVERY);
  }

  return {
    me(): Me {
      return {
        name: me.name,
        rank: me.guest ? GUEST : rankName(me.rank),
        level: me.level.number,
        voice: 560,
        look: lookFor(me.name),
        xp: me.level.into,
        next: Math.max(1, me.level.next),
        skin: skinOf(me.id),
        week: me.guest ? [] : p.week,
      };
    },
    quests: () => quests,
    async reroll(id, leaf) {
      if (swapping || !quests.some((q) => q.id === id)) return null;
      swapping = true;
      const a = await ask(`/v1/me/quests/${id}/reroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leaf }),
      });
      swapping = false;
      swapped++;
      const body = isRecord(a.body) ? a.body : {};
      const fresh = a.status === 200 ? readQuest(body.quest) : null;
      const left = num(body.leaf);
      if (fresh && left !== null) {
        quests = quests.map((q) => (q.id === id ? fresh : q));
        return { spent: num(body.spent) ?? leaf };
      }
      void fetchBoard();
      const message = a.status >= 400 && a.status < 500 && typeof body.message === "string" ? body.message : null;
      return { said: message ?? NO_REROLL };
    },
    boardNote: () => (me.guest ? GUEST_BOARD : null),
    news: () => letterLines(p.since),
    hear(fn) {
      ears.add(fn);
      begin();
      return () => ears.delete(fn);
    },
    say(h, feed) {
      const line = lineFor(h);
      if (!line) return;
      pace.add({ line, feed }, outside.now());
      sayDue();
    },
    step() {
      for (const h of news.due(leafClock(outside.now()))) tell(h);
      sayDue();
    },
    deeds: () => news.deeds(),
    visitors: () =>
      standing(whereNow(), VISITORS_MOST).map(({ id, name, rank, at, acted, since }) => ({
        id,
        name,
        rank,
        at,
        skin: skinOf(id),
        acted: acted ?? since,
      })),
    resting: () =>
      resters(whereNow(), RESTING_MOST).map(({ id, name, rank, at, seen, stays }) => ({
        id,
        name,
        rank,
        at,
        skin: skinOf(id),
        seen,
        stays,
      })),
    whereabouts: whereNow,
    followRoom(says) {
      room = says;
    },
    here(place, camp) {
      inDoor = place === null;
      if (!inDoor && boardStale) void fetchBoard();
      sayHere(place, camp);
    },
    stay: sayStay,
    told: () => told,
  };
}
