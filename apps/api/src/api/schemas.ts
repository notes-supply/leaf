import {
  BROWSERS,
  DEVICES,
  ODD_KINDS,
  PAGE_ERROR_KINDS,
  PAGE_ERROR_MESSAGE,
  PAGE_ERROR_STACK,
  PAGES,
  PURSE_HEADER,
  REQUEST_KINDS,
} from "@sequoia-leaf/core";
import {
  FRAME_CHAR_LIMIT,
  FRAME_DPR_LIMIT,
  FRAME_ENTRY_LIMIT,
  FRAME_GAP_LIMIT_MS,
  FRAME_HARDWARE_LIMIT,
  FRAME_INVOKERS,
  FRAME_OBSERVERS,
  FRAME_REFRESH_LIMIT,
  FRAME_SCRIPT_NAME,
  FRAME_VIEWPORT_LIMIT,
  FRAME_WATCH_LIMIT_SECONDS,
  SLOW_BUCKETS,
} from "@sequoia-leaf/core/page-errors.ts";
import { Schema } from "effect";
import { HttpApiSchema } from "effect/http-api";

// What each route answers, field for field. Names are snake_case, as the mod and
// the other Sequoia services use. Times are ISO 8601 strings in UTC.

const Time = Schema.String;

export const Health = Schema.Struct({ status: Schema.Literal("ok") });

/**
 * What Leaf pays and costs right now, as the rate card Leaf keeps in Discord says it: one section a
 * kind of earning or spending, in order. `text` keeps the rate card's Discord `**` bold markers.
 * `changed_at` is when the rates last changed.
 */
export const Rates = Schema.Struct({
  title: Schema.String,
  description: Schema.String,
  sections: Schema.Array(Schema.Struct({ name: Schema.String, text: Schema.String })),
  changed_at: Schema.NullOr(Time),
});

export const Me = Schema.Struct({
  player: Schema.Struct({ id: Schema.String, username: Schema.String }),
  leaf: Schema.Number,
  xp: Schema.Number,
  level: Schema.Struct({
    number: Schema.Number,
    xp_into_level: Schema.Number,
    xp_for_next_level: Schema.Number,
  }),
});

const ObjectiveType = Schema.Literals(["raids", "wars", "season_rating"]);

/** A quest, in every answer and event that carries one. */
export const QuestJson = Schema.Struct({
  /** `<slot>:<sequence>`, such as `daily:4`. */
  id: Schema.String,
  slot: Schema.Literals(["daily", "weekly", "timed", "repeatable"]),
  title: Schema.String,
  /** The goal nearest to being met, with `progress` and `target`, for clients that show one bar. */
  objective: Schema.Struct({ type: ObjectiveType, raid: Schema.NullOr(Schema.String) }),
  progress: Schema.Number,
  target: Schema.Number,
  /** Every way to finish the quest; meeting any of them finishes it. */
  goals: Schema.Array(
    Schema.Struct({
      type: ObjectiveType,
      raid: Schema.NullOr(Schema.String),
      title: Schema.String,
      progress: Schema.Number,
      target: Schema.Number,
    }),
  ),
  reward: Schema.Struct({ leaf: Schema.Number, xp: Schema.Number }),
  started_at: Time,
  expires_at: Schema.NullOr(Time),
  completed_at: Schema.NullOr(Time),
});

/** A quest in progress as `/quests` lists it: with what rerolling it costs now, or null when it can't be rerolled. */
export const QuestOnOffer = Schema.Struct({ ...QuestJson.fields, reroll_leaf: Schema.NullOr(Schema.Number) });

export const Quests = Schema.Struct({
  daily: Schema.Struct({
    /** Dailies available, counting the one in progress. */
    charges: Schema.Number,
    charge_cap: Schema.Number,
    /** When the next daily arrives, or null while the bank is full. */
    next_charge_at: Schema.NullOr(Time),
  }),
  /** When the open timed quest ends (null between windows) and when the next opens; null when there are none. */
  timed: Schema.NullOr(Schema.Struct({ ends_at: Schema.NullOr(Time), next_at: Time })),
  quests: Schema.Array(QuestOnOffer),
  recently_completed: Schema.Array(QuestJson),
});

/** The cost the member was shown and agreed to: Leaf charges that or nothing. */
export const RerollBody = Schema.Struct({ leaf: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)) });

export const Rerolled = Schema.Struct({
  /** The balance after it. */
  leaf: Schema.Number,
  /** What it cost, 0 for a free reroll. */
  spent: Schema.Number,
  quest: QuestOnOffer,
});

/** Events, oldest first. `data` is the event's details, in the shape its type has (see the README). */
export const Events = Schema.Struct({
  events: Schema.Array(
    Schema.Struct({ id: Schema.Number, type: Schema.String, created_at: Time, data: Schema.Unknown }),
  ),
});

// The game's routes, under /v1/game.

/** Whether this is a live server, and where it signs members in. */
export const Hello = Schema.Struct({
  /** The sign-in address, ending in `return_to=`: the game appends its own address, URL-encoded. */
  sign_in: Schema.String,
  /** Whether the game may offer to spend Leaf. */
  leaf_spending: Schema.Boolean,
  /** Said, as true, only while the world is open (`WORLD_OPEN`): a page reads it missing as shut. */
  world: Schema.optionalKey(Schema.Boolean),
});

/** A claim on a home site of the world, as a page draws its plate: the site, whose, and their name (null for one Leaf does not know). */
export const WorldClaim = Schema.Struct({
  site: Schema.Int,
  player: Schema.String,
  name: Schema.NullOr(Schema.String),
});

/** Every claim on the world's home sites, by site, and the caller's own site (null for none). */
export const WorldShown = Schema.Struct({ claims: Schema.Array(WorldClaim), mine: Schema.NullOr(Schema.Int) });

/** A home site to take, or to move to: its id in `world.json`. */
export const ClaimBody = Schema.Struct({ site: Schema.Int });

/** The caller's site once a claim is done or given up (null for none). */
export const MySite = Schema.Struct({ site: Schema.NullOr(Schema.Int) });

/** The Leaf role in the guild's Discord, for a player: they have it (`on`), or said no (`off`). */
export const LeafRoleSwitch = Schema.Literals(["on", "off"]);

export const GameMe = Schema.Struct({
  player: Me.fields.player,
  /** Their rank in the guild as the guild writes it, or null for a guest or a website admin who is not a member. */
  rank: Schema.NullOr(Schema.String),
  /**
   * Whether they play as a guest: signed in, but not a member of the guild. A guest's Leaf is the
   * ledger's, as a member's is; their XP is 0, their level a new member's and their cursor 0,
   * whatever the ledger holds.
   */
  guest: Schema.Boolean,
  leaf: Schema.Number,
  xp: Schema.Number,
  level: Me.fields.level,
  /** The id of their newest event, 0 when they have none: where to read `/v1/me/events?after=` from next visit. */
  event_cursor: Schema.Number,
  /** Their Coins, as Leaf's ledger of them holds them. A new player's open at 300. */
  coins: Schema.Number,
  /** The version of `coins` and `leaf` (`Purse.version`): of two answers, the higher is the newer. */
  version: Schema.Number,
  /** How they signed in: `sequoia`, the website's session (a linked Minecraft account), or `discord` alone. */
  signed_in_with: Schema.Literals(["sequoia", "discord"]),
  /** Whether they have a Minecraft account now, linked from Discord or signed in with it. */
  linked: Schema.Boolean,
  /** Whether to ask them to link a Wynncraft account: in the guild's Discord as a member, with none linked. */
  ask_link: Schema.Boolean,
  /** The Leaf role in the guild's Discord: `on` unless they said no; null when Leaf knows no Discord account of theirs. */
  leaf_role: Schema.NullOr(LeafRoleSwitch),
});

/** The Leaf role's switch, as `PUT` and `DELETE /v1/game/me/leaf-role` leave it. */
export const LeafRoleAnswer = Schema.Struct({ leaf_role: LeafRoleSwitch });

/** A skin sheet, the 64 by 64 PNG Minecraft wraps around a character. */
export const Png = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array({ contentType: "image/png" }));

/**
 * Events across the guild, oldest first, with whose each is. `data` is cut down by type (see the README).
 * The newest, asked for without a position, come with the guild's day and its last war.
 */
export const GuildEvents = Schema.Struct({
  events: Schema.Array(
    Schema.Struct({
      id: Schema.Number,
      type: Schema.String,
      created_at: Time,
      player: Me.fields.player,
      data: Schema.Unknown,
    }),
  ),
  /** How many raids and wars the guild finished in the UTC day that began at `from`, each once. */
  today: Schema.optionalKey(Schema.Struct({ from: Time, raids: Schema.Number, wars: Schema.Number })),
  /** The last territory the guild fought at, by when the war happened; null before any. */
  last_war: Schema.optionalKey(Schema.NullOr(Schema.Struct({ territory: Schema.String, occurred_at: Time }))),
});

/** The places in the game a member can be. */
export const PLACES = ["town", "camp", "works", "table", "grove"] as const;

/**
 * Where the member is, and at a camp whose camp it is when the page says (`camp_owner`: the owner's
 * player id, as the camp list and the camps' rooms name a camp; only with the place `camp`, and only
 * a camp Leaf has, or the member's own); whether their character may stay in town, dozing, after
 * they go, when the page says (left out, it is as it was: on for somebody Leaf has never been told
 * about); and what the page is on, by its width when it signed in, when it says.
 */
export const PresenceBody = Schema.Struct({
  place: Schema.Literals(PLACES),
  camp_owner: Schema.optional(Schema.String),
  stay: Schema.optional(Schema.Boolean),
  device: Schema.optional(Schema.Literals(DEVICES)),
});

/**
 * A page's report of its own failure (`PageError` in core): which page, what went wrong, the rules
 * it was built with, the browser's family, and the message and the first of the stack, each cut
 * short by the page.
 */
const PageReportFields = {
  page: Schema.Literals(PAGES),
  version: Schema.String.check(Schema.isMaxLength(64)),
  browser: Schema.Literals(BROWSERS),
};

const PageErrorBody = Schema.Struct({
  ...PageReportFields,
  kind: Schema.Literals(PAGE_ERROR_KINDS),
  message: Schema.String.check(Schema.isMaxLength(PAGE_ERROR_MESSAGE)),
  stack: Schema.String.check(Schema.isMaxLength(PAGE_ERROR_STACK)),
});

const FrameMs = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: FRAME_GAP_LIMIT_MS }));
const FrameCount = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }));
const ViewportSize = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: FRAME_VIEWPORT_LIMIT }));
const PositiveHardware = Schema.isBetween({ minimum: 1, maximum: FRAME_HARDWARE_LIMIT });

const SlowFrameBody = Schema.Struct({
  ...PageReportFields,
  kind: Schema.Literal("slow"),
  watchedSeconds: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(FRAME_WATCH_LIMIT_SECONDS)),
  frames: FrameCount.check(Schema.isGreaterThan(0)),
  slow: Schema.Struct({ 50: FrameCount, 100: FrameCount, 250: FrameCount, 500: FrameCount, 1000: FrameCount }),
  worstGapMs: FrameMs.check(Schema.isGreaterThan(0)),
  observer: Schema.NullOr(Schema.Literals(FRAME_OBSERVERS)),
  longEntries: Schema.Array(
    Schema.Struct({
      durationMs: FrameMs.check(Schema.isGreaterThan(50)),
      script: Schema.NullOr(
        Schema.Struct({
          // A file, or its page's folder and the file (`works/index-abc.js`): never a whole address.
          file: Schema.String.check(
            Schema.isPattern(/^(?:[a-zA-Z0-9_.-]+\/)?[a-zA-Z0-9_.-]*$/),
            Schema.isMaxLength(FRAME_SCRIPT_NAME),
          ),
          functionName: Schema.String.check(Schema.isMaxLength(FRAME_SCRIPT_NAME)),
          charPosition: Schema.Int.check(Schema.isBetween({ minimum: -1, maximum: FRAME_CHAR_LIMIT })),
          invokerType: Schema.Literals(FRAME_INVOKERS),
          durationMs: FrameMs,
          forcedLayoutMs: FrameMs,
        }),
      ),
    }),
  ).check(Schema.isMaxLength(FRAME_ENTRY_LIMIT)),
  refreshHz: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: FRAME_REFRESH_LIMIT }))),
  hardwareConcurrency: Schema.Int.check(PositiveHardware),
  deviceMemory: Schema.NullOr(
    Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(FRAME_HARDWARE_LIMIT)),
  ),
  devicePixelRatio: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(FRAME_DPR_LIMIT)),
  viewportWidth: ViewportSize,
  viewportHeight: ViewportSize,
  focused: Schema.Boolean,
  embedded: Schema.Boolean,
}).check(
  Schema.makeFilter((report) => {
    let previous = report.frames;
    for (const bucket of SLOW_BUCKETS) {
      const count = report.slow[bucket];
      if (count > previous || count > 0 !== report.worstGapMs > bucket) return "Inconsistent slow frame counts";
      previous = count;
    }
    if (report.observer === null && report.longEntries.length > 0) return "Long entries need an observer";
    for (const entry of report.longEntries) {
      const script = entry.script;
      if (script === null) continue;
      if (
        report.observer !== "long-animation-frame" ||
        script.durationMs > entry.durationMs ||
        script.forcedLayoutMs > script.durationMs
      ) {
        return "Inconsistent script timing";
      }
    }
    return undefined;
  }),
);

export const PageReportBody = Schema.Union([PageErrorBody, SlowFrameBody]);

/**
 * Somebody in the game, or gone from it in the last day, and when they were last seen. At a camp,
 * whose, when their page said: the owner's player id and name, both or neither; nothing of a camp
 * in any other place.
 */
const Seen = Schema.Struct({
  id: Schema.String,
  username: Schema.String,
  place: Schema.String,
  camp_owner: Schema.optionalKey(Schema.String),
  camp_owner_name: Schema.optionalKey(Schema.String),
  guest: Schema.Boolean,
  seen_at: Time,
});

/**
 * Everyone seen in the game in the last 90 seconds who has not left a live room since, the caller
 * included, at most the 50 seen most recently. Each says where they are, since when (`since`: a
 * deploy does not begin a stay again), whether a live room of that place has them (`live`: the
 * town's or a camp's, where the others in it see them, and Leaf hears what they do; false where
 * only their page says they are there), and when they last did something as far as Leaf knows
 * (`acted_at`; null for not since Leaf began hearing). And those gone since (seen between 90 seconds and a day ago, or who left a room), in
 * two lists, newest first, at most 24 each: those happy to be left in town, and the rest; for each,
 * `seen_at` is when they left. Each says whether they play as a guest. Nobody is in two lists.
 */
export const Present = Schema.Struct({
  /** Leaf's clock when the lists were made: of two, the later is newer. */
  at: Time,
  present: Schema.Array(
    Schema.Struct({ ...Seen.fields, live: Schema.Boolean, since: Time, acted_at: Schema.NullOr(Time) }),
  ),
  resting: Schema.Array(Seen),
  gone: Schema.Array(Seen),
});

/**
 * The caller's Coins and Leaf as one moment of Leaf's ledgers had them, and that moment's version,
 * which grows with every entry to either: of two, the higher is the newer.
 */
export const Purse = Schema.Struct({ coins: Schema.Number, leaf: Schema.Number, version: Schema.Number });

/**
 * Leaf's word on the player's purse beside an answer that moved their Leaf outside the play service,
 * read after it, as JSON in `Leaf-Purse`: the page's purse takes it as newer than anything asked
 * before, so an answer on its way from before the spend cannot take it back.
 */
export const PurseBeside = { [PURSE_HEADER]: Schema.fromJsonString(Purse) };

/** A player's state in a game, as their page is given it. */
export const PlayShown = Schema.Struct({
  /** How many batches of commands have changed it. */
  rev: Schema.Number,
  /** Leaf's clock. */
  now: Time,
  /** The game's view of it: everything the page draws from, and nothing that tells the future. */
  state: Schema.Unknown,
  /** The caller's balances as they stood when it was answered: for a batch, as it left them. */
  purse: Purse,
  /** The version of the game's rules Leaf played it by: a page built with others loads again. */
  rules: Schema.String,
});

/**
 * A state still catching up on Leaf (`catching.ts`), for a page to ask again in a couple of seconds
 * (`Retry-After`): how far along it is, in milliseconds of the state's own time since the catch-up
 * began (`done` of `of`), and how many catch-ups go before its own first slice (`ahead`, none once
 * it has begun).
 */
export const CatchingUp = HttpApiSchema.WithHeaders(
  Schema.Struct({
    code: Schema.Literal("catching_up"),
    message: Schema.String,
    catchingUp: Schema.Struct({ done: Schema.Number, of: Schema.Number, ahead: Schema.Int }),
  }),
  { "retry-after": Schema.String },
).pipe(HttpApiSchema.status(202));

/**
 * Commands for a game, done in order, from the player the page believes it is (`player`), by the
 * rules the page plays by (`rules`, the version Leaf's answers carry). Each has an `id` the page made,
 * unique among its commands. A page from before pages said their rules says none, and its batch is
 * done as before. Anything else a page sends (`on`, from pages of the country's time) is not read.
 */
export const PlayBody = Schema.Struct({
  player: Schema.String,
  rules: Schema.optional(Schema.String),
  commands: Schema.Array(Schema.Unknown),
});

/** What each command did (the game's notes), or the code it was refused with. */
export const PlayResult = Schema.Union([
  Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
  Schema.Struct({ id: Schema.String, refused: Schema.String }),
]);

/** A batch done: each command's result, in the order they came, and the state after them all. */
export const Played = Schema.Struct({ ...PlayShown.fields, results: Schema.Array(PlayResult) });

/** A score, and the few numbers the game shows beside it. */
const Stood = { score: Schema.Number, also: Schema.Record(Schema.String, Schema.Number) };
/** Somebody's place among everyone in a game (how many score higher, and one), with their score. */
const Place = Schema.Struct({ place: Schema.Number, ...Stood });

/**
 * A game's board: the twenty highest scores (a tie going to whoever reached it first), each with
 * its place (how many score higher, and one), its player's id (for their face) and name ("Someone"
 * for one Leaf has no name for), and whether it is the caller's own (`you`); and the caller's own
 * place among everyone, or null before they score.
 */
export const Standings = Schema.Struct({
  top: Schema.Array(
    Schema.Struct({
      place: Schema.Number,
      id: Schema.String,
      name: Schema.String,
      guest: Schema.Boolean,
      ...Stood,
      you: Schema.Boolean,
    }),
  ),
  you: Schema.NullOr(Place),
});

/**
 * A board of the Little Raid's endless runs: the 20 deepest rooms won in a way, for all time or this
 * week, each with its place (how many won deeper, or as deep sooner, and one), its player's id and
 * name ("Someone" for one Leaf has no name for), the room (counting from 1), when it was first won,
 * and whether it is the caller's own (`you`); and the caller's own place, or null before they win a room.
 */
export const RaidDepths = Schema.Struct({
  top: Schema.Array(
    Schema.Struct({
      place: Schema.Number,
      id: Schema.String,
      name: Schema.String,
      room: Schema.Number,
      at: Schema.String,
      you: Schema.Boolean,
    }),
  ),
  you: Schema.NullOr(Schema.Struct({ place: Schema.Number, room: Schema.Number, at: Schema.String })),
});

/** The rooms of the Deep Woods the caller holds this week, counting from 1, in order. */
export const RaidHeld = Schema.Struct({ rooms: Schema.Array(Schema.Number) });

/** Somebody's time and Coins in a game: how long they have played it and had it open while AFK, in whole seconds, and the Coins it has taken from them. */
const InGame = { played: Schema.Number, afk: Schema.Number, spent: Schema.Number };

/**
 * Somebody, as their card shows them: their id, their name ("Someone" for one Leaf has no name for),
 * and each game they have a standing or time in, by game: how long they have played it and had it
 * open while AFK, in whole seconds (`played`, `afk`), the Coins its commands have taken from them
 * (`spent`), and with a standing, their place, score and numbers in it; and how long they have
 * played all games together, and had them open while AFK.
 */
export const Person = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  games: Schema.Record(
    Schema.String,
    Schema.Union([Schema.Struct({ ...Place.fields, ...InGame }), Schema.Struct(InGame)]),
  ),
  played: Schema.Number,
  afk: Schema.Number,
});

/**
 * A board of the Tally for a span: its id, the span, the week it is of (its Monday 00:00 UTC; null
 * for all time), its top ten (each with its place, how many score higher and one, its player's id,
 * name as the guild's news has it, whether a guest, its score, and whether it is the caller's own),
 * and the caller's own place and score, or null when they are not on it.
 */
export const Tally = Schema.Struct({
  board: Schema.String,
  period: Schema.Literals(["week", "all"]),
  from: Schema.NullOr(Schema.String),
  top: Schema.Array(
    Schema.Struct({
      place: Schema.Number,
      id: Schema.String,
      name: Schema.String,
      guest: Schema.Boolean,
      score: Schema.Number,
      you: Schema.Boolean,
    }),
  ),
  you: Schema.NullOr(Schema.Struct({ place: Schema.Number, score: Schema.Number })),
});

/**
 * Every camp, the first thousand by things set out: whose (id, name as the boards name players,
 * whether a guest), the things set out in it, its likes, and whether the caller likes it.
 */
export const Camps = Schema.Struct({
  camps: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      guest: Schema.Boolean,
      set_out: Schema.Number,
      likes: Schema.Number,
      liked: Schema.Boolean,
    }),
  ),
});

/** A camp's likes after a like given or taken back, and whether the caller likes it now. */
export const CampLiked = Schema.Struct({ likes: Schema.Number, liked: Schema.Boolean });

/** Somebody who likes a camp, or stayed in it, and when they last did. */
const CampCaller = Schema.Struct({ id: Schema.String, name: Schema.String, guest: Schema.Boolean, at: Time });

/** Who likes the caller's camp, newest first, and who stayed in it this UTC week, last stay first: a hundred of each at most. */
export const CampVisitors = Schema.Struct({ likes: Schema.Array(CampCaller), stays: Schema.Array(CampCaller) });

/** A player a banner names, as the boards name players ("Someone" for one Leaf has no name for). */
const Named = Schema.Struct({ id: Schema.String, name: Schema.String });
/** A player a banner calls, in their seat (1 to 4). */
const Called = Schema.Struct({ seat: Schema.Number, id: Schema.String, name: Schema.String });
/**
 * Every pull banner whose day has come on Leaf's clock, with its dates, its headliner (the member
 * Leaf's `banner_people` names for it, or null for none yet), and the players it calls besides,
 * each in their seat (`banner_called`: Groot Night's grooters, seats 1 to 4; a seat with nobody is
 * left out).
 */
export const Banners = Schema.Struct({
  banners: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      from: Schema.String,
      until: Schema.String,
      headliner: Schema.NullOr(Named),
      called: Schema.Array(Called),
    }),
  ),
});

/**
 * What the Treasury sells, a paid aspect request, a paid tome request and, where the backend offers
 * it, LE: for each, its price in Leaf (for LE, Leaf for 1 LE, and the fewest LE it sells), and why the
 * member cannot buy it now, in the backend's words where it has them, or null when they can.
 */
export const Requests = Schema.Struct({
  aspect: Schema.Struct({ price: Schema.Number, why_not: Schema.NullOr(Schema.String) }),
  tome: Schema.Struct({ price: Schema.Number, why_not: Schema.NullOr(Schema.String) }),
  le: Schema.optionalKey(
    Schema.Struct({ price: Schema.Number, minimum: Schema.Number, why_not: Schema.NullOr(Schema.String) }),
  ),
});

/**
 * A guild request to buy with Leaf: an aspect, a tome with what it is for (`reason`, 1 to 1,000
 * characters), or so many LE (`amount`, whole and 1 or more; the backend says how few it sells).
 */
export const RequestBody = Schema.Union([
  Schema.Struct({ type: Schema.Literal("aspect") }),
  Schema.Struct({ type: Schema.Literal("tome"), reason: Schema.optional(Schema.String) }),
  Schema.Struct({ type: Schema.Literal("le"), amount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)) }),
]);

/** A request made: its place in its queue, what it cost, and the member's Leaf after it. */
export const RequestMade = Schema.Struct({
  type: Schema.Literals(REQUEST_KINDS),
  position: Schema.Number,
  leaf_paid: Schema.Number,
  leaf: Schema.Number,
});

// The staff's routes, under /v1/game/admin.

/** Seconds, or hours, in each place, by place: `{ "town": 840 }`. */
const ByPlace = Schema.Record(Schema.String, Schema.Number);

/**
 * A staff grant of a pull prize: to whom (`player`, a Leaf id), which (one of the raid's figures by
 * its id, or a banner's headliner by the banner's id), how many copies (1 to 7; 1 if not said), and
 * with `dry` only what it would do.
 */
export const GrantBody = Schema.Struct({
  player: Schema.String,
  figure: Schema.optional(Schema.String),
  banner: Schema.optional(Schema.String),
  copies: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 7 }))),
  dry: Schema.optional(Schema.Boolean),
});

/** A grant made, or with `dry` one that would be: the prize as the pull game names it, the copies held before and after, and the awards that follow. */
export const Granted = Schema.Struct({
  dry: Schema.Boolean,
  player: Schema.Struct({ id: Schema.String, name: Schema.String }),
  prize: Schema.String,
  rarity: Schema.String,
  copies: Schema.Int,
  had: Schema.Int,
  have: Schema.Int,
  awards: Schema.Array(Schema.String),
  by: Schema.Struct({ id: Schema.String, name: Schema.String }),
  at: Time,
});

/** Who played, when, where and for how long, over the last `days` UTC days (see the README). */
export const ActivityReport = Schema.Struct({
  now: Time,
  /** Who is in which place now, and since when. */
  here: Schema.Array(
    Schema.Struct({ id: Schema.String, name: Schema.String, guest: Schema.Boolean, place: Schema.String, since: Time }),
  ),
  /** Everyone with time in the game in the period, most time first. */
  players: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      guest: Schema.Boolean,
      first_seen_at: Time,
      last_seen_at: Time,
      /** All their time, ever. */
      seconds_total: Schema.Number,
      /** Their sessions and seconds in the period, and their seconds there by place. */
      sessions: Schema.Number,
      seconds: Schema.Number,
      places: ByPlace,
      /** The last few things they did in the games, newest first, with what the game logged. */
      done: Schema.Array(Schema.Struct({ at: Time, game: Schema.String, kind: Schema.String, data: Schema.Unknown })),
    }),
  ),
  /** Each UTC day of the period, oldest first, with its hours to two places. */
  days: Schema.Array(
    Schema.Struct({
      day: Schema.String,
      players: Schema.Number,
      new_players: Schema.Number,
      sessions: Schema.Number,
      hours: Schema.Number,
      places: ByPlace,
    }),
  ),
  /** Raid runs begun in the period, by how many rooms each won. */
  raid: Schema.Struct({
    began: Schema.Number,
    runs: Schema.Array(Schema.Struct({ rooms_won: Schema.Number, runs: Schema.Number })),
  }),
  /** Players who first went to the Works in the period, and everyone there in it by the story orders they have filled. */
  works: Schema.Struct({
    began: Schema.Number,
    players: Schema.Array(Schema.Struct({ story_orders: Schema.Number, players: Schema.Number })),
  }),
  /** Anything out of the ordinary, newest first: a list to look at, nothing done about it. */
  odd: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      rule: Schema.Literals(ODD_KINDS),
      at: Time,
      value: Schema.Number,
    }),
  ),
});

// sequoia-backend's routes, under /internal/v1.

/** A player's Leaf, as sequoia-backend asks for it to show what they can buy. */
export const PlayerLeaf = Schema.Struct({ player_id: Schema.String, balance: Schema.Number });

/**
 * A guild request sequoia-backend buys for a member: who (`player_id`, their Minecraft UUID), which
 * kind (`tome` or `aspect`), and its price in Leaf (`leaf`, a whole number of 1 or more).
 */
export const PurchaseBody = Schema.Struct({ player_id: Schema.String, kind: Schema.String, leaf: Schema.Number });

/** A purchase paid, now or before, and the player's balance after it. */
export const Purchased = Schema.Struct({ key: Schema.String, status: Schema.Literal("paid"), balance: Schema.Number });

/** A purchase cancelled: its Leaf given back (`refunded`), or never to be paid (`cancelled`). */
export const PurchaseCancelled = Schema.Struct({
  key: Schema.String,
  status: Schema.Literals(["refunded", "cancelled"]),
});
