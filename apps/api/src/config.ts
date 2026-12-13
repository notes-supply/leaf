import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  Config,
  Context,
  Effect,
  Layer,
  Option,
  type Redacted,
  Schema,
  SchemaIssue,
  SchemaTransformation,
} from "effect";

import type { BucketConfig } from "./backup/offsite.ts";

/** Where a listener binds: a host and a port. */
export interface Bind {
  readonly hostname: string;
  readonly port: number;
}

export interface Settings {
  readonly port: number;
  /**
   * Where Leaf serves its metrics, in Prometheus text at `/metrics`: a listener of its own that
   * nothing routes to, so only Prometheus on the server's network reaches it.
   */
  readonly metrics: Bind;
  /** The SQLite file. In production it is on a volume that survives deploys. */
  readonly databasePath: string;
  /** Where snapshots of the database are written. */
  readonly backupDirectory: string;
  /** Origin of sequoia-backend, which reports raids and wars and checks sessions. */
  readonly backendUrl: string;
  /** sequoia-backend's `APP_INTERNAL_API_TOKEN`. Without it the credit feed is not read. */
  readonly backendToken: Redacted.Redacted | undefined;
  /**
   * The addresses the backend calls Leaf's internal routes from, as Cloudflare names the caller
   * (`CF-Connecting-IP`). An internal call that came through a proxy is taken only from one of these.
   */
  readonly internalFrom: readonly string[];
  /**
   * Origin of Sierra's internal API, which reports achievement milestones.
   * It takes the same internal token as the backend. Without it the awards
   * feed is not read and milestones pay nothing.
   */
  readonly sierraUrl: string | undefined;
  /**
   * A Discord webhook in the channel where Leaf keeps its rate card, which it
   * posts once and then edits as the rates change. Leaf sets the webhook's
   * avatar to its own mark. A secret: anyone with it can post there. Without it
   * no rate card is kept.
   */
  readonly ratesWebhook: Redacted.Redacted | undefined;
  /**
   * A Discord webhook each member's "Tell us what broke" is also posted to (`feedback/`). Unset, they are only kept.
   */
  readonly feedbackWebhook: Redacted.Redacted | undefined;
  /** The bucket snapshots are copied to. Without it they stay on this machine only. */
  readonly offsite: BucketConfig | undefined;
  /** The `BACKUP_S3_*` variables that are set, when some but not all of them are. */
  readonly offsitePartlySet: readonly string[];
  /**
   * The origin Leaf's own pages are served from, such as `https://leaf.seqwawa.com`.
   * A write signed in with the session cookie must come from a page on it.
   */
  readonly publicOrigin: string;
  /** The directory of built game pages served under `/play`. Without it there is no `/play`. */
  readonly publicDir: string | undefined;
  /**
   * Whether Leaf gzips the pages' files itself, as production's proxy does in front of it: the play
   * server's alone (`apps/api/test/play.ts`), so a page measured there is sent as members get it.
   * Production leaves it to the proxy.
   */
  readonly gzipPages: boolean;
  /** Where the game sends a member to sign in: an address that ends in `return_to=`, to which it appends its own. */
  readonly gameSignInUrl: string;
  /** Whether the game may offer to spend Leaf. Only `/v1/game/hello` reads it, to tell the game. */
  readonly gameLeafSpending: boolean;
  /** Whether the world is open (`WORLD_OPEN`, off by default): while it is not, its routes are `404` and hello says nothing of it. */
  readonly worldOpen: boolean;
  /**
   * Whether the world grows by itself while open (`WORLD_GROW`, off by default): when its free homes run low, Leaf makes
   * the next region off the thread that serves (`world/growth.ts`). Off, the world is the regions made so far.
   */
  readonly worldGrow: boolean;
  /**
   * Whether new outposts may be taken while the world is open (`WORLD_OUTPOSTS`, off by default). Off, a take is refused
   * (`outposts_shut`); every outpost held is shown, runs and may be given up as ever.
   */
  readonly worldOutposts: boolean;
  /**
   * Whether members may give to the Guild Works' road upgrades (`WORLD_ROADS`, off by default): Coins to a road, and the
   * goods of its town counted for it (`world/roads.ts`). Off, a gift is refused (`roads_shut`) and no goods are counted;
   * steps already reached keep carts faster.
   */
  readonly worldRoads: boolean;
  /**
   * The most players Live holds at once, connected or in their grace; more are turned away
   * (`live_full`) until some go. Read as Leaf starts: a new number takes a restart.
   */
  readonly liveMostPlayers: number;
  /**
   * How many workers catch the games' states up off the thread that serves (`play/catchup.ts`); 0
   * catches them up on it, a slice at a time. Read as Leaf starts.
   */
  readonly playWorkers: number;
  /** Leaf in a Discord call (`http/activity.ts`), when both its variables are set; otherwise there is none. */
  readonly activity: Activity | undefined;
  /** The role Leaf's bot gives Leaf players in the guild's Discord (`discord/roles.ts`), when the bot's token is set. */
  readonly leafRole: LeafRoleAt | undefined;
  /** The moderator Worker that judges talk (`talk/moderator.ts`), when both its variables are set; without it talk is closed. */
  readonly moderator: ModeratorAt | undefined;
  /** How Leaf makes the videos of pulls from Discord (`discord/videos.ts`). */
  readonly videos: VideosAt;
}

/**
 * The renderer of pulls' videos: the script Bun runs as its own process (`LEAF_VIDEO_RENDERER`: the source in a
 * checkout, the bundle in the image), and where it keeps the clips it makes once (`LEAF_VIDEO_KEPT`, by default
 * `videos` beside the database).
 */
export interface VideosAt {
  readonly renderer: string;
  readonly kept: string;
}

/** The moderator Worker: the address Leaf posts a line to (its `/judge`), and the secret it takes as a Bearer token. */
export interface ModeratorAt {
  readonly url: string;
  readonly token: Redacted.Redacted;
}

/** Where the Leaf role is: the guild's Discord server, and the role in it. */
export interface LeafRoleAt {
  readonly guildId: string;
  readonly roleId: string;
}

/**
 * The Discord application the raid runs in inside a call: its client id, its secret, which Leaf
 * trades a page's sign-in code for the player's token with, its bot's token, which Leaf asks Discord
 * who is in a call with (without it nobody is seated at a call's table), and the origin Discord serves
 * the raid's pages from, `https://<client id>.discordsays.com`, which proxies them from Leaf.
 */
export interface Activity {
  readonly clientId: string;
  readonly clientSecret: Redacted.Redacted;
  readonly botToken: Redacted.Redacted | undefined;
  readonly origin: string;
}

/** Discord's API, as its guides for the raid's frame ask it. */
export const DISCORD_API = "https://discord.com/api/v10";

/** Whether an `Origin` is one of Leaf's own pages': at its public origin, or in a Discord call. */
export const fromLeafPage = (settings: Settings, origin: string | undefined): boolean =>
  origin !== undefined && (origin === settings.publicOrigin || origin === settings.activity?.origin);

/** Whether an `Origin` is a page of Leaf in a Discord call: Discord's proxy for Leaf. */
export const fromCall = (settings: Settings, origin: string | undefined): boolean =>
  origin !== undefined && origin === settings.activity?.origin;

/**
 * How many players one Leaf carries in Live with room to spare, on the four cores production gives
 * it, by the load test (the README's "How long it takes", under Live).
 */
export const LIVE_MOST_PLAYERS = 2000;

/**
 * An origin, such as `https://leaf.seqwawa.com`: an http or https address with
 * nothing after the host and port. Anything else stops the app, naming the
 * variable but not repeating what it was set to.
 */
const Origin = Schema.URL.check(
  Schema.makeFilter(
    (url) =>
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === "",
    { expected: "an http or https origin, with no path" },
  ),
);

/**
 * A `host:port` to bind, such as `0.0.0.0:9095`: a host of letters, digits, dots, dashes or colons
 * (an IPv6 address in brackets), and a port from 0 to 65535 (0, any free one).
 */
const HostPort = Schema.String.pipe(
  Schema.decodeTo(
    Schema.Struct({ hostname: Schema.String, port: Schema.Int }),
    SchemaTransformation.transformEffect<Bind, string>({
      decode: (text, options) => {
        const found = /^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9.-]+):(\d{1,5})$/.exec(text);
        const host = found?.[1];
        const port = Number(found?.[2]);
        return host === undefined || port > 65535
          ? Effect.fail(new SchemaIssue.InvalidValue({ expected: "host:port" }, text, options))
          : Effect.succeed({ hostname: host.replace(/^\[|\]$/g, ""), port });
      },
      encode: ({ hostname, port }) => Effect.succeed(`${hostname.includes(":") ? `[${hostname}]` : hostname}:${port}`),
    }),
  ),
);

/** A Discord id (a snowflake): digits only, so an application's names one `discordsays.com` host. */
const Snowflake = Schema.String.check(Schema.isPattern(/^[0-9]{5,25}$/));

/** A variable that may be left out. One set to the empty string counts as left out. */
const optional = <A>(config: Config.Config<A>) => config.pipe(Config.option, Config.map(Option.getOrUndefined));

/**
 * Leaf's settings, from environment variables, falling back to what local
 * development needs. A variable that is set but invalid, such as a `PORT` that
 * is not a port, stops the app at start.
 */
export const settings: Config.Config<Settings> = Config.all({
  port: Config.Port("PORT").pipe(Config.withDefault(3000)),
  // 9091 to 9094 are the backend's services'; nothing publishes this port or routes to it.
  metrics: Config.schema(HostPort, "LEAF_METRICS_BIND").pipe(Config.withDefault({ hostname: "0.0.0.0", port: 9095 })),
  databasePath: Config.String("DATABASE_PATH").pipe(Config.withDefault("data/leaf.db")),
  backupDirectory: optional(Config.String("BACKUP_DIR")),
  backendUrl: Config.String("BACKEND_URL").pipe(Config.withDefault("https://api.seqwawa.com")),
  backendToken: optional(Config.Redacted("BACKEND_INTERNAL_TOKEN")),
  internalFrom: Config.String("LEAF_INTERNAL_FROM").pipe(
    Config.withDefault(""),
    Config.map((list) => list.split(",").flatMap((address) => (address.trim() === "" ? [] : [address.trim()]))),
  ),
  sierraUrl: optional(Config.String("SIERRA_URL")),
  ratesWebhook: optional(Config.Redacted("LEAF_RATES_WEBHOOK_URL")),
  feedbackWebhook: optional(Config.Redacted("FEEDBACK_WEBHOOK")),
  endpoint: optional(Config.String("BACKUP_S3_ENDPOINT")),
  bucket: optional(Config.String("BACKUP_S3_BUCKET")),
  accessKeyId: optional(Config.String("BACKUP_S3_ACCESS_KEY_ID")),
  secretAccessKey: optional(Config.Redacted("BACKUP_S3_SECRET_ACCESS_KEY")),
  publicOrigin: Config.schema(Origin, "PUBLIC_ORIGIN").pipe(
    Config.map((url) => url.origin),
    Config.withDefault("https://leaf.seqwawa.com"),
  ),
  publicDir: optional(Config.String("PUBLIC_DIR")),
  // The backend's web sign-in, which sends the member back to the `return_to` address once signed in.
  gameSignInUrl: Config.String("GAME_SIGN_IN_URL").pipe(
    Config.withDefault("https://api.seqwawa.com/auth/web/start?return_to="),
  ),
  gameLeafSpending: Config.Boolean("GAME_LEAF_SPENDING").pipe(Config.withDefault(false)),
  worldOpen: Config.Boolean("WORLD_OPEN").pipe(Config.withDefault(false)),
  worldGrow: Config.Boolean("WORLD_GROW").pipe(Config.withDefault(false)),
  worldOutposts: Config.Boolean("WORLD_OUTPOSTS").pipe(Config.withDefault(false)),
  worldRoads: Config.Boolean("WORLD_ROADS").pipe(Config.withDefault(false)),
  gzipPages: Config.Boolean("GZIP_PAGES").pipe(Config.withDefault(false)),
  liveMostPlayers: Config.schema(Schema.Int.check(Schema.isGreaterThan(0)), "LIVE_MOST_PLAYERS").pipe(
    Config.withDefault(LIVE_MOST_PLAYERS),
  ),
  playWorkers: Config.schema(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)), "LEAF_PLAY_WORKERS").pipe(
    Config.withDefault(1),
  ),
  activityClientId: optional(Config.schema(Snowflake, "LEAF_ACTIVITY_CLIENT_ID")),
  activityClientSecret: optional(Config.Redacted("LEAF_ACTIVITY_CLIENT_SECRET")),
  activityBotToken: optional(Config.Redacted("LEAF_ACTIVITY_BOT_TOKEN")),
  // Sequoia's Discord server, and the role Leaf players have in it.
  leafRoleGuild: Config.schema(Snowflake, "LEAF_ROLE_GUILD_ID").pipe(Config.withDefault("1030187086722109570")),
  leafRoleId: Config.schema(Snowflake, "LEAF_ROLE_ID").pipe(Config.withDefault("1576702762731831416")),
  moderatorUrl: optional(Config.String("MODERATOR_URL")),
  moderatorToken: optional(Config.Redacted("MODERATOR_TOKEN")),
  videoRenderer: Config.String("LEAF_VIDEO_RENDERER").pipe(
    Config.withDefault(join(import.meta.dir, "..", "..", "town", "src", "video", "main.ts")),
  ),
  videoKept: optional(Config.String("LEAF_VIDEO_KEPT")),
}).pipe(
  Config.map((read): Settings => {
    const { databasePath, endpoint, bucket, accessKeyId, secretAccessKey, activityClientId: clientId } = read;
    const clientSecret = read.activityClientSecret;
    const offsite =
      endpoint !== undefined && bucket !== undefined && accessKeyId !== undefined && secretAccessKey !== undefined
        ? { endpoint, bucket, accessKeyId, secretAccessKey }
        : undefined;
    const set = Object.entries({
      BACKUP_S3_ENDPOINT: endpoint,
      BACKUP_S3_BUCKET: bucket,
      BACKUP_S3_ACCESS_KEY_ID: accessKeyId,
      BACKUP_S3_SECRET_ACCESS_KEY: secretAccessKey,
    }).flatMap(([name, value]) => (value === undefined ? [] : [name]));
    return {
      port: read.port,
      metrics: read.metrics,
      databasePath,
      backupDirectory: read.backupDirectory ?? join(dirname(databasePath), "backups"),
      backendUrl: read.backendUrl,
      backendToken: read.backendToken,
      internalFrom: read.internalFrom,
      sierraUrl: read.sierraUrl,
      ratesWebhook: read.ratesWebhook,
      feedbackWebhook: read.feedbackWebhook,
      offsite,
      offsitePartlySet: offsite === undefined ? set : [],
      publicOrigin: read.publicOrigin,
      publicDir: read.publicDir,
      gzipPages: read.gzipPages,
      gameSignInUrl: read.gameSignInUrl,
      gameLeafSpending: read.gameLeafSpending,
      worldOpen: read.worldOpen,
      worldGrow: read.worldGrow,
      worldOutposts: read.worldOutposts,
      worldRoads: read.worldRoads,
      liveMostPlayers: read.liveMostPlayers,
      playWorkers: read.playWorkers,
      activity:
        clientId === undefined || clientSecret === undefined
          ? undefined
          : {
              clientId,
              clientSecret,
              botToken: read.activityBotToken,
              origin: `https://${clientId}.discordsays.com`,
            },
      // The bot that gives the role is the Activity's: there is a role only where there is a bot.
      leafRole:
        clientId === undefined || clientSecret === undefined || read.activityBotToken === undefined
          ? undefined
          : { guildId: read.leafRoleGuild, roleId: read.leafRoleId },
      moderator:
        read.moderatorUrl === undefined || read.moderatorToken === undefined
          ? undefined
          : { url: read.moderatorUrl, token: read.moderatorToken },
      videos: {
        renderer: read.videoRenderer,
        kept: read.videoKept ?? join(databasePath === ":memory:" ? tmpdir() : dirname(databasePath), "videos"),
      },
    };
  }),
);

/** The settings the app runs with. */
export class AppConfig extends Context.Service<AppConfig, Settings>()("leaf/AppConfig") {
  /** Read from the environment as the app starts. */
  static readonly layer = Layer.effect(AppConfig, settings);
}
