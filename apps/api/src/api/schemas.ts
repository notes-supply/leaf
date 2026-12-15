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
  SLOTS,
} from "@sequoia-leaf/core";
import { MOST_MOVES } from "@sequoia-leaf/core/keepers.ts";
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
  type FrameReport,
  FREEZE_PRESSES,
  FREEZE_VIEWS,
  PAGE_BUILD_SHA,
  PAGE_MEMORY_KEYS,
  SLOW_BUCKETS,
  WORKS_PARTS,
  WORKS_RENDERERS,
  WORKS_TIMERS,
} from "@sequoia-leaf/core/page-errors.ts";
import { Effect, Option, Schema } from "effect";
import { HttpApiSchema } from "effect/http-api";

import { ItemSchema } from "../items/data.ts";

const Time = Schema.String;

export const Health = Schema.Struct({ status: Schema.Literal("ok") });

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

export const QuestJson = Schema.Struct({
  id: Schema.String,
  slot: Schema.Literals(["daily", "weekly", "timed", "repeatable"]),
  title: Schema.String,
  objective: Schema.Struct({ type: ObjectiveType, raid: Schema.NullOr(Schema.String) }),
  progress: Schema.Number,
  target: Schema.Number,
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

export const QuestOnOffer = Schema.Struct({ ...QuestJson.fields, reroll_leaf: Schema.NullOr(Schema.Number) });

export const Quests = Schema.Struct({
  daily: Schema.Struct({
    charges: Schema.Number,
    charge_cap: Schema.Number,
    next_charge_at: Schema.NullOr(Time),
  }),
  timed: Schema.NullOr(Schema.Struct({ ends_at: Schema.NullOr(Time), next_at: Time })),
  quests: Schema.Array(QuestOnOffer),
  recently_completed: Schema.Array(QuestJson),
});

export const RerollBody = Schema.Struct({ leaf: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)) });

export const Rerolled = Schema.Struct({
  leaf: Schema.Number,
  spent: Schema.Number,
  quest: QuestOnOffer,
});

export const Events = Schema.Struct({
  events: Schema.Array(
    Schema.Struct({ id: Schema.Number, type: Schema.String, created_at: Time, data: Schema.Unknown }),
  ),
});

export const Hello = Schema.Struct({
  sign_in: Schema.String,
  leaf_spending: Schema.Boolean,
  /** Said, as true, only while the world is open (`WORLD_OPEN`): a page reads it missing as shut. */
  world: Schema.optionalKey(Schema.Boolean),
});

export const Titles = Schema.Struct({ held: Schema.Array(Schema.String), worn: Schema.NullOr(Schema.String) });
const PlayerName = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  title: Schema.optionalKey(Schema.Struct({ id: Schema.String, at: Schema.Int })),
});

const ShopSign = Schema.Struct({ town: Schema.Int, shop: Schema.Int });
export const Signs = Schema.Struct({ earned: Schema.Array(ShopSign), hung: Schema.NullOr(ShopSign) });
export const KeeperBody = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("finish"),
    ...ShopSign.fields,
    moves: Schema.Array(Schema.Int).check(Schema.isMaxLength(MOST_MOVES)),
  }),
  Schema.Struct({ action: Schema.Literal("hang"), ...ShopSign.fields }),
  Schema.Struct({ action: Schema.Literal("clear") }),
]);

/** A claim on a home site of the world, as a page draws its plate: the site, whose, and their name (null for one Leaf does not know). */
export const WorldClaim = Schema.Struct({
  site: Schema.Int,
  player: Schema.String,
  ...PlayerName.fields,
  /** The holder's Works yard's revision as stored (0 before they have one): a page asks again for a yard only when it moved. */
  rev: Schema.Int,
  /** Said, as true, only for a holder of the founder accolade: their gate flies a founder's banner, their trap a pennant. */
  founder: Schema.optionalKey(Schema.Boolean),
  sign: Schema.optionalKey(ShopSign),
});

/** An outpost gate to take: its site in `world.json`, and the price in Coins the page showed for it (`outpostPrice`). */
export const OutpostBody = Schema.Struct({ site: Schema.Int, price: Schema.Int });

/**
 * The caller's outposts, in the order taken, the next price in Coins and whether new takes are open
 * (`WORLD_OUTPOSTS`). Shut never hides an outpost already held.
 */
export const MyOutposts = Schema.Struct({
  outposts: Schema.Array(Schema.Struct({ site: Schema.Int, since: Schema.Int })),
  price: Schema.Int,
  open: Schema.Boolean,
});

/** Every claim on the world's home sites, by site, and the caller's own site (null for none). */
// `placed`: the caller's yard stands on its site's land, so its home is not given up; `settled`: it holds a plot of
// that land's own as well, so it moves only to a site half as large again as its land; `picked`: Leaf picked that home for the yard as it laid it again;
// `returned`: the pieces the yard's new land could not hold where they stood, given back then.
export const WorldShown = Schema.Struct({
  claims: Schema.Array(WorldClaim),
  /** Every held outpost gate, by site, in a home claim's shape: one holder each, shown to everyone. */
  outposts: Schema.Array(WorldClaim),
  mine: Schema.NullOr(Schema.Int),
  /** The caller's own outposts (`MyOutposts`). */
  my_outposts: MyOutposts,
  placed: Schema.Boolean,
  settled: Schema.Boolean,
  /** Each home the caller's yard stood on and left, with the box it left with: it may come back to one with a box no larger. */
  stood: Schema.Array(Schema.Struct({ site: Schema.Int, w: Schema.Int, h: Schema.Int })),
  picked: Schema.Boolean,
  returned: Schema.Array(Schema.Struct({ piece: Schema.String, count: Schema.Int })),
  /** A founder's gift their page has yet to say (`world/founders.ts`): the Coins it paid. Said till `POST /world/gift`. */
  gift: Schema.optionalKey(Schema.Struct({ coins: Schema.Int })),
  /**
   * Works refunds their page has yet to say (`world/land-refund.ts`). The flags name the reasons in the total.
   * `sky` gives the island share of that total and the launches returned. Said till `POST /world/refund`.
   */
  refund: Schema.optionalKey(
    Schema.Struct({
      coins: Schema.Int,
      flat: Schema.optionalKey(Schema.Boolean),
      room: Schema.optionalKey(Schema.Boolean),
      felled: Schema.optionalKey(Schema.Boolean),
      clerk: Schema.optionalKey(Schema.Boolean),
      outposts: Schema.optionalKey(Schema.Boolean),
      sky: Schema.optionalKey(Schema.Struct({ coins: Schema.Int, launches: Schema.Int })),
    }),
  ),
});

/** `POST /world/gift`: whether there was a founder's gift to say, now said. */
export const GiftTold = Schema.Struct({ told: Schema.Boolean });

/** `POST /world/refund`: whether there was a land refund to say, now said. */
export const RefundTold = Schema.Struct({ told: Schema.Boolean });

/**
 * The yard on a held site as it was kept, for any page to draw: the rules' still of the stored state
 * (`Game.still`, null before the holder has a yard), its revision, and as `ETag` a tag of the rules,
 * the holder and the revision, so a page asking again with it (`If-None-Match`) is answered `304`. A
 * held outpost's site answers its holder's whole yard, as their home's does: the page draws the outpost
 * from it (`yardAt`).
 */
export const WorldYard = HttpApiSchema.WithHeaders(
  Schema.Struct({ site: Schema.Int, player: Schema.String, rev: Schema.Int, still: Schema.Unknown }),
  { etag: Schema.String },
);

/** The yard on a site unchanged since the tag the page holds. */
export const YardUnchanged = HttpApiSchema.Empty(304);

/** The world's regions, the first first (`@sequoia-leaf/world/regions`): where each lies, and the tag its files carry. */
export const WorldRegionsShown = Schema.Struct({
  regions: Schema.Array(
    Schema.Struct({
      region: Schema.Int,
      cell: Schema.Tuple([Schema.Int, Schema.Int]),
      at: Schema.Tuple([Schema.Int, Schema.Int]),
      size: Schema.Int,
      etag: Schema.String,
    }),
  ),
});
/** A region's files never change once made: a page keeps each a year, and asks again only by its tag. */
const RegionHeaders = { etag: Schema.String, "cache-control": Schema.String };
/** A region's file (world.json's shape and where it lies, `RegionFile`). */
export const RegionText = HttpApiSchema.WithHeaders(
  Schema.String.pipe(HttpApiSchema.asText({ contentType: "application/json" })),
  RegionHeaders,
);
/** One of a region's pictures (ground, sites or heights): a grey PNG, a byte a tile or texel. */
export const RegionPicture = HttpApiSchema.WithHeaders(
  Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array({ contentType: "image/png" })),
  RegionHeaders,
);
/** A region's file unchanged since the tag the page holds. */
export const RegionUnchanged = HttpApiSchema.Empty(304);

/**
 * The board in Guild Town's hall (the `thanks` data): its title, who it is from, and each plaque's name, message and
 * the site its member holds now, if any; never the member's id. `ETag` is the data's revision and the sites shown.
 */
export const ThanksShown = HttpApiSchema.WithHeaders(
  Schema.Struct({
    title: Schema.String,
    from: Schema.String,
    plaques: Schema.Array(Schema.Struct({ name: Schema.String, text: Schema.String, site: Schema.NullOr(Schema.Int) })),
  }),
  { etag: Schema.String },
);

/** The board unchanged since the tag the page holds. */
export const ThanksUnchanged = HttpApiSchema.Empty(304);

/** A home site to take, or to move to: its id in `world.json`. */
export const ClaimBody = Schema.Struct({ site: Schema.Int });

/** The caller's site once a claim is done or given up (null for none). */
export const MySite = Schema.Struct({ site: Schema.NullOr(Schema.Int) });

/** Where a ride leaves from, as the world's rides have it: on a way (`edge`, `s` tiles along it, going `dir`), at `speed`, heading `heading`. */
export const RideFrom = Schema.Struct({
  edge: Schema.Number,
  s: Schema.Number,
  dir: Schema.Number,
  speed: Schema.Number,
  heading: Schema.Number,
});

/** A ride: where it leaves from, the node it goes to, and how long ago it left (seconds, never a time of day). */
export const RideWire = Schema.Struct({ from: RideFrom, to: Schema.Number, ago: Schema.Number });

/** The caller's ride now, or none (null): arrived or stopped. */
export const RideBody = Schema.Struct({ ride: Schema.NullOr(RideWire) });

/** Whether Leaf now keeps a ride of the caller's. */
export const RideKept = Schema.Struct({ kept: Schema.Boolean });

/**
 * Every ride Leaf keeps but the caller's, of members present and not yet over: whose, their name, its number (up with
 * each ride a member sends: a page knows a new ride by it alone), and the ride.
 */
const Goods = Schema.Record(Schema.String, Schema.Number);
/**
 * Each town's open order, as its board card shows it: what it wants, what all members have given toward it (each good no
 * more than it wants), how many gave, what you gave and the most you may, the Coins it pays; its next order; how many of
 * its orders have filled; what you were paid when its last order you gave to filled; and how many of each good it
 * builds with all members, and you, have sold to its building for ever. No names.
 */
/**
 * A member's post (`world/post.ts`): runs they delivered from each town (the next from a square is that plus one), runs
 * every member delivered into each town, both by the town's place, and the ride under way (milliseconds left on Leaf's
 * clock), or null.
 */
export const PostShown = Schema.Struct({
  sent: Schema.Array(Schema.Int),
  received: Schema.Array(Schema.Int),
  riding: Schema.NullOr(Schema.Struct({ from: Schema.Int, to: Schema.Int, n: Schema.Int, ms: Schema.Int })),
});

/** `POST /world/post`: start run `n` from `from` to `to` (`ride`, box 0), or deliver it there at box `box` (`deliver`). */
export const PostBody = Schema.Struct({
  from: Schema.Int,
  to: Schema.Int,
  n: Schema.Int,
  action: Schema.Literals(["ride", "deliver"]),
  box: Schema.Int,
});

/** `POST /world/post`: the member's post after, and the Coins it paid (0 for a ride). */
export const PostDone = Schema.Struct({ post: PostShown, paid: Schema.Int, marks: Schema.optional(Schema.Int) });

export const TownsShown = Schema.Struct({
  helpEarned: Schema.Int,
  signs: Signs,
  post: PostShown,
  towns: Schema.Array(
    Schema.Struct({
      town: Schema.Int,
      order: Schema.NullOr(
        Schema.Struct({
          n: Schema.Int,
          want: Goods,
          given: Goods,
          members: Schema.Int,
          yours: Goods,
          cap: Goods,
          limit: Schema.Int,
          last: Schema.Array(Schema.String),
          pay: Schema.Int,
          cartPay: Schema.Int,
          target: Schema.Int,
          help: Schema.Int,
          helpGiven: Schema.Int,
          anyone: Schema.Boolean,
        }),
      ),
      next: Schema.NullOr(Goods),
      filled: Schema.Int,
      orderGoods: Schema.Int,
      streetCredit: Schema.Int,
      paid: Schema.NullOr(Schema.Struct({ n: Schema.Int, coins: Schema.Int, help: Schema.Int })),
      built: Schema.Struct({ all: Goods, yours: Goods }),
    }),
  ),
});

/** Every member's cart routes, for the map: each from a held site to a town or another of its holder's sites (`to`), its road, carts and when they began (ms). */
export const CartsShown = Schema.Struct({
  carts: Schema.Array(
    Schema.Struct({
      site: Schema.Int,
      town: Schema.optionalKey(Schema.Int),
      to: Schema.optionalKey(Schema.Int),
      length: Schema.Int,
      carts: Schema.Int,
      since: Schema.Number,
    }),
  ),
});

export const RidesShown = Schema.Struct({
  rides: Schema.Array(
    Schema.Struct({
      player: Schema.String,
      name: Schema.String,
      n: Schema.Int,
      from: RideFrom,
      to: Schema.Number,
      ago: Schema.Number,
    }),
  ),
});

export const LeafRoleSwitch = Schema.Literals(["on", "off"]);

export const GameMe = Schema.Struct({
  player: Me.fields.player,
  rank: Schema.NullOr(Schema.String),
  guest: Schema.Boolean,
  leaf: Schema.Number,
  xp: Schema.Number,
  level: Me.fields.level,
  event_cursor: Schema.Number,
  coins: Schema.Number,
  // The version of `coins` and `leaf` (`Purse.version`): of two answers, the higher is the newer.
  version: Schema.Number,
  signed_in_with: Schema.Literals(["sequoia", "discord"]),
  linked: Schema.Boolean,
  ask_link: Schema.Boolean,
  leaf_role: Schema.NullOr(LeafRoleSwitch),
});

export const LeafRoleAnswer = Schema.Struct({ leaf_role: LeafRoleSwitch });

export const Png = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array({ contentType: "image/png" }));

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
  today: Schema.optionalKey(Schema.Struct({ from: Time, raids: Schema.Number, wars: Schema.Number })),
  last_war: Schema.optionalKey(Schema.NullOr(Schema.Struct({ territory: Schema.String, occurred_at: Time }))),
});

export const PLACES = ["town", "camp", "works", "table", "grove"] as const;

export const PresenceBody = Schema.Struct({
  place: Schema.Literals(PLACES),
  camp_owner: Schema.optional(Schema.String),
  stay: Schema.optional(Schema.Boolean),
  device: Schema.optional(Schema.Literals(DEVICES)),
});

const PageReportFields = {
  page: Schema.Literals(PAGES),
  version: Schema.String.check(Schema.isMaxLength(64)),
  build: Schema.optionalKey(Schema.String.check(Schema.isPattern(PAGE_BUILD_SHA))),
  browser: Schema.Literals(BROWSERS),
};

const Memory = Schema.Record(
  Schema.Literals(PAGE_MEMORY_KEYS),
  Schema.optionalKey(Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }))),
);
const MemoryDetail = Schema.optionalKey(
  Schema.NullOr(Memory).pipe(Schema.catchDecoding(() => Effect.succeed(Option.some(null)))),
);
const MemoryBody = Schema.Struct({ ...PageReportFields, kind: Schema.Literal("memory"), memory: Memory });
const FreezeBody = Schema.Struct({
  ...PageReportFields,
  kind: Schema.Literal("freeze"),
  view: Schema.Literals(FREEZE_VIEWS),
  press: Schema.Literals(FREEZE_PRESSES),
  presses: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 })),
});
const PageErrorBody = Schema.Struct({
  memory: MemoryDetail,
  ...PageReportFields,
  kind: Schema.Literals(PAGE_ERROR_KINDS),
  message: Schema.String.check(Schema.isMaxLength(PAGE_ERROR_MESSAGE)),
  stack: Schema.String.check(Schema.isMaxLength(PAGE_ERROR_STACK)),
});

const FrameMs = Schema.Number.check(Schema.isBetween({ minimum: 0, maximum: FRAME_GAP_LIMIT_MS }));
const FrameCount = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }));
const ViewportSize = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: FRAME_VIEWPORT_LIMIT }));
const PositiveHardware = Schema.isBetween({ minimum: 1, maximum: FRAME_HARDWARE_LIMIT });

const Activity = Schema.Struct({ frames: FrameCount, slow: FrameCount });
const TilePixels = Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(FRAME_VIEWPORT_LIMIT));
const WorksTimes = Schema.Record(Schema.Literals(WORKS_PARTS), Schema.optionalKey(FrameMs));
const WorksGap = Schema.Struct({
  ageMs: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  activity: Schema.Literals(["zoom", "pan", "still"]),
  px: TilePixels,
  kept: Schema.Boolean,
  behind: Schema.NullOr(Schema.Boolean),
  part: Schema.Literals(WORKS_PARTS),
  ms: WorksTimes,
  timers: Schema.optionalKey(
    Schema.Struct({
      count: FrameCount,
      quietMs: FrameMs,
      firstMs: Schema.optionalKey(FrameMs),
      lastMs: Schema.optionalKey(FrameMs),
      ran: Schema.optionalKey(Schema.Record(Schema.Literals(WORKS_TIMERS), Schema.optionalKey(FrameCount))),
    }),
  ),
  previous: Schema.optionalKey(WorksTimes),
});
const WorksFrames = Schema.Struct({
  renderer: Schema.Literals(WORKS_RENDERERS),
  sprites: Schema.Boolean,
  sheets: Schema.Boolean,
  px: TilePixels,
  zoom: Activity,
  pan: Activity,
  still: Activity,
  wide: FrameCount,
  kept: FrameCount,
  parts: Schema.Record(Schema.Literals(WORKS_PARTS), Schema.optionalKey(FrameCount)),
  worst: Schema.optionalKey(WorksGap),
  fenceSamples: FrameCount,
  behind: FrameCount,
  afterBehindMs: FrameCount,
});

// Missing on older pages. A detail that cannot be decoded becomes null so the base window survives.
const FrameDetail = Schema.NullOr(WorksFrames).pipe(Schema.catchDecoding(() => Effect.succeed(Option.some(null))));

export function frameDetail(report: FrameReport, works: typeof FrameDetail.Type | undefined) {
  if (works === undefined) return {};
  if (works === null) return { detailDropped: "shape" };
  if (report.page !== "works") return { detailDropped: "page" };
  const { zoom, pan, still, wide, kept, parts, fenceSamples, behind, afterBehindMs } = works;
  const slow = report.slow[50];
  if (Math.max(wide, kept) > report.frames) return { detailDropped: "paths" };
  if (zoom.frames + pan.frames + still.frames !== report.frames) return { detailDropped: "frames" };
  if (zoom.slow + pan.slow + still.slow !== slow) return { detailDropped: "slow" };
  if ([zoom, pan, still].some((a) => a.slow > a.frames)) return { detailDropped: "activity" };
  if (Object.values(parts).reduce((sum, n) => sum + n, 0) !== slow) return { detailDropped: "parts" };
  if (behind > fenceSamples || fenceSamples > slow) return { detailDropped: "fences" };
  if (afterBehindMs > Math.round(Math.min(behind * report.worstGapMs, report.watchedSeconds * 1000)))
    return { detailDropped: "time" };
  return { works };
}

const SlowFrameBody = Schema.Struct({
  memory: MemoryDetail,
  ...PageReportFields,
  kind: Schema.Literal("slow"),
  works: Schema.optionalKey(FrameDetail),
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

/** A page's word that no free home fits its member's yard: counted, never logged (`NowhereReport`). */
const NowhereBody = Schema.Struct({ ...PageReportFields, kind: Schema.Literal("nowhere") });

export type SlowFrame = typeof SlowFrameBody.Type;
export const PageReportBody = Schema.Union([PageErrorBody, SlowFrameBody, NowhereBody, MemoryBody, FreezeBody]);

const Seen = Schema.Struct({
  id: Schema.String,
  username: Schema.String,
  place: Schema.String,
  camp_owner: Schema.optionalKey(Schema.String),
  camp_owner_name: Schema.optionalKey(Schema.String),
  guest: Schema.Boolean,
  seen_at: Time,
});

export const Present = Schema.Struct({
  at: Time,
  present: Schema.Array(
    Schema.Struct({ ...Seen.fields, live: Schema.Boolean, since: Time, acted_at: Schema.NullOr(Time) }),
  ),
  resting: Schema.Array(Seen),
  gone: Schema.Array(Seen),
});

// The caller's Coins and Leaf as one moment of Leaf's ledgers had them, and that moment's version, which grows with every entry to either: of two, the higher is the newer.
export const Purse = Schema.Struct({ coins: Schema.Number, leaf: Schema.Number, version: Schema.Number });

export const PurseBeside = { [PURSE_HEADER]: Schema.fromJsonString(Purse) };

export const PlayShown = Schema.Struct({
  rev: Schema.Number,
  now: Time,
  state: Schema.Unknown,
  purse: Purse,
  // The version of the game's rules Leaf played it by: a page built with others loads again.
  rules: Schema.String,
  // The land the state stands on (a Works land record's id), or null for the land every yard starts on: a page names it with its batches.
  on: Schema.NullOr(Schema.String),
});

export const CatchingUp = HttpApiSchema.WithHeaders(
  Schema.Struct({
    code: Schema.Literal("catching_up"),
    message: Schema.String,
    catchingUp: Schema.Struct({ done: Schema.Number, of: Schema.Number, ahead: Schema.Int }),
  }),
  { "retry-after": Schema.String },
).pipe(HttpApiSchema.status(202));

// Commands for a game, done in order, by the rules the page plays by (`rules`, the version Leaf's answers carry).
export const PlayBody = Schema.Struct({
  player: Schema.String,
  rules: Schema.optional(Schema.String),
  // The land the page played the batch on (`PlayShown.on`): a batch played on another than the state's is none of it done (`moved`).
  on: Schema.optional(Schema.NullOr(Schema.String)),
  commands: Schema.Array(Schema.Unknown),
});

export const PlayResult = Schema.Union([
  Schema.Struct({ id: Schema.String, notes: Schema.Array(Schema.Unknown) }),
  Schema.Struct({ id: Schema.String, refused: Schema.String }),
]);

export const Played = Schema.Struct({ ...PlayShown.fields, results: Schema.Array(PlayResult) });

const Stood = { score: Schema.Number, also: Schema.Record(Schema.String, Schema.Number) };
const Place = Schema.Struct({ place: Schema.Number, ...Stood });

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

export const RaidHeld = Schema.Struct({ rooms: Schema.Array(Schema.Number) });

const InGame = { played: Schema.Number, afk: Schema.Number, spent: Schema.Number };

export const Person = Schema.Struct({
  id: Schema.String,
  ...PlayerName.fields,
  name: Schema.String,
  games: Schema.Record(
    Schema.String,
    Schema.Union([Schema.Struct({ ...Place.fields, ...InGame }), Schema.Struct(InGame)]),
  ),
  played: Schema.Number,
  afk: Schema.Number,
});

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

export const CampLiked = Schema.Struct({ likes: Schema.Number, liked: Schema.Boolean });

const CampCaller = Schema.Struct({ id: Schema.String, name: Schema.String, guest: Schema.Boolean, at: Time });

export const CampVisitors = Schema.Struct({ likes: Schema.Array(CampCaller), stays: Schema.Array(CampCaller) });

const Named = Schema.Struct({ id: Schema.String, name: Schema.String });
const Called = Schema.Struct({ seat: Schema.Number, id: Schema.String, name: Schema.String });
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

export const Requests = Schema.Struct({
  aspect: Schema.Struct({ price: Schema.Number, why_not: Schema.NullOr(Schema.String) }),
  tome: Schema.Struct({ price: Schema.Number, why_not: Schema.NullOr(Schema.String) }),
  le: Schema.optionalKey(
    Schema.Struct({ price: Schema.Number, minimum: Schema.Number, why_not: Schema.NullOr(Schema.String) }),
  ),
});

export const RequestBody = Schema.Union([
  Schema.Struct({ type: Schema.Literal("aspect") }),
  Schema.Struct({ type: Schema.Literal("tome"), reason: Schema.optional(Schema.String) }),
  Schema.Struct({ type: Schema.Literal("le"), amount: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)) }),
]);

export const RequestMade = Schema.Struct({
  type: Schema.Literals(REQUEST_KINDS),
  position: Schema.Number,
  leaf_paid: Schema.Number,
  leaf: Schema.Number,
});

const ByPlace = Schema.Record(Schema.String, Schema.Number);

export const GrantBody = Schema.Struct({
  player: Schema.String,
  figure: Schema.optional(Schema.String),
  banner: Schema.optional(Schema.String),
  copies: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 7 }))),
  dry: Schema.optional(Schema.Boolean),
});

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

export const ActivityReport = Schema.Struct({
  now: Time,
  here: Schema.Array(
    Schema.Struct({ id: Schema.String, name: Schema.String, guest: Schema.Boolean, place: Schema.String, since: Time }),
  ),
  players: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      guest: Schema.Boolean,
      first_seen_at: Time,
      last_seen_at: Time,
      seconds_total: Schema.Number,
      sessions: Schema.Number,
      seconds: Schema.Number,
      places: ByPlace,
      done: Schema.Array(Schema.Struct({ at: Time, game: Schema.String, kind: Schema.String, data: Schema.Unknown })),
    }),
  ),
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
  raid: Schema.Struct({
    began: Schema.Number,
    runs: Schema.Array(Schema.Struct({ rooms_won: Schema.Number, runs: Schema.Number })),
  }),
  works: Schema.Struct({
    began: Schema.Number,
    players: Schema.Array(Schema.Struct({ story_orders: Schema.Number, players: Schema.Number })),
  }),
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

export const PlayerLeaf = Schema.Struct({ player_id: Schema.String, balance: Schema.Number });

export const PurchaseBody = Schema.Struct({ player_id: Schema.String, kind: Schema.String, leaf: Schema.Number });

export const Purchased = Schema.Struct({ key: Schema.String, status: Schema.Literal("paid"), balance: Schema.Number });

// A purchase cancelled: its Leaf given back (`refunded`), or never to be paid (`cancelled`).
export const PurchaseCancelled = Schema.Struct({
  key: Schema.String,
  status: Schema.Literals(["refunded", "cancelled"]),
});

/** A name of runtime data as staff read it (`/v1/game/admin/tuning`): its default, and the value that replaces it, null for none. */
export const TuningShown = Schema.Struct({
  name: Schema.String,
  default: Schema.Unknown,
  value: Schema.Unknown,
  rev: Schema.Int,
  at: Schema.NullOr(Schema.String),
  by: Schema.NullOr(Schema.String),
});

export const Tunings = Schema.Struct({ tuning: Schema.Array(TuningShown) });

/** A report of a line said in a live room, by its number (`said.line.n`). */
export const TalkReportBody = Schema.Struct({ n: Schema.Int });

export const TalkReported = Schema.Struct({ n: Schema.Int, reported: Schema.Boolean });

/** A staff mute: for `minutes`, and why, which the muted player is never shown. */
export const MuteBody = Schema.Struct({
  minutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 366 * 24 * 60 })),
  why: Schema.optional(Schema.String.check(Schema.isBetweenLength(1, 200))),
});

/** A player's mute as staff read it: `by` is null for one their strikes earned. */
export const MuteShown = Schema.Struct({
  player: Schema.String,
  muted: Schema.Boolean,
  until: Schema.NullOr(Schema.String),
  why: Schema.NullOr(Schema.String),
  by: Schema.NullOr(Schema.String),
});

/** The newest lines kept, a player's or everyone's, for staff, with that player's mute when one is asked for. */
export const TalkRead = Schema.Struct({
  lines: Schema.Array(
    Schema.Struct({
      n: Schema.Int,
      at: Schema.String,
      player: Schema.Struct({ id: Schema.String, name: Schema.String }),
      room: Schema.String,
      text: Schema.String,
      outcome: Schema.String,
      unsafe: Schema.NullOr(Schema.Number),
      label: Schema.NullOr(Schema.String),
      reports: Schema.Int,
    }),
  ),
  mute: Schema.NullOr(MuteShown),
});

/** Whether the live rooms take talk now, and from whom: `open` is false while no moderator is set, whatever the data says. */
export const TalkShown = Schema.Struct({
  open: Schema.Boolean,
  who: Schema.Literals(["everyone", "members"]),
  most: Schema.Int,
});

/** A player's holding of an item: the charges left (1 for an item kept for good, 0 once used up), and the purchases made. */
const Holding = Schema.Struct({ item: Schema.String, count: Schema.Int, bought: Schema.Int });

/**
 * The items for a player (`GET /v1/game/items`): those on sale now and those they hold, as the `items`
 * data has them, at its revision; which are on sale now; what they hold and wear. `ETag` is a tag of
 * the whole answer: asked again with it (`If-None-Match`), an unchanged answer is `304`.
 */
export const ItemsShown = HttpApiSchema.WithHeaders(
  Schema.Struct({
    rev: Schema.Int,
    items: Schema.Array(ItemSchema),
    on_sale: Schema.Array(Schema.String),
    held: Schema.Array(Holding),
    worn: Schema.Array(Schema.String),
  }),
  { etag: Schema.String },
);

export const ItemsUnchanged = HttpApiSchema.Empty(304);

/** A player's `n`th purchase of an item: `n` is one more than `bought` for the next; a retry sends the same `n`. */
export const BuyBody = Schema.Struct({
  item: Schema.String.check(Schema.isBetweenLength(1, 40)),
  n: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 })),
});

/** A purchase made, now or by an earlier try of the same `n`: what it took, the holding now, and the Leaf left. */
export const ItemBought = Schema.Struct({
  item: Schema.String,
  n: Schema.Int,
  paid: Schema.Int,
  held: Holding,
  leaf: Schema.Int,
});

/** What to wear in a slot: an item held of the slot's kind, or null to wear nothing there. */
export const WearBody = Schema.Struct({
  slot: Schema.Literals(SLOTS),
  item: Schema.NullOr(Schema.String.check(Schema.isBetweenLength(1, 40))),
});

/** What a player wears now, one item a slot. */
export const Worn = Schema.Struct({ worn: Schema.Array(Schema.String) });

/** An item given by staff, as a purchase would give it, without the Leaf. */
export const ItemGrantBody = Schema.Struct({
  player: Schema.String,
  item: Schema.String.check(Schema.isBetweenLength(1, 40)),
});

export const ItemGranted = Schema.Struct({
  player: Schema.Struct({ id: Schema.String, name: Schema.String }),
  item: Schema.String,
  held: Holding,
  by: Schema.Struct({ id: Schema.String, name: Schema.String }),
});
