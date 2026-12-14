import { PURSE_HEADER } from "@sequoia-leaf/core";
import type { PlayerId } from "@sequoia-leaf/core";
import { COMPANY_ERRORS, CONFLICTS } from "@sequoia-leaf/core/interiors.ts";
import { outpostPrice } from "@sequoia-leaf/factory";
import { Clock, Effect, Metric } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder, HttpApiSchema } from "effect/http-api";
import { SqlClient } from "effect/sql";

import { Visits } from "../../activity/visits.ts";
import { Allowances } from "../../allowance.ts";
import { CurrentIdentity, LeafApi } from "../../api/api.ts";
import {
  ClaimRefused,
  CompanyRefused,
  Invalid,
  JobRefused,
  OutpostRefused,
  PostRefused,
  SlowDown,
  StateUnreadable,
  WorldMissing,
} from "../../api/errors.ts";
import { AppConfig } from "../../config.ts";
import { PlayerNames } from "../../game/names.ts";
import { namesShown } from "../../game/titles.ts";
import { worldClaims, worldGiveUps, worldOutpostTakes, worldRides } from "../../metrics.ts";
import { Coins } from "../../play/coins.ts";
import { GAMES } from "../../play/games.ts";
import { Play } from "../../play/service.ts";
import { PlayStore } from "../../play/store.ts";
import { stillInTurns } from "../../play/turns.ts";
import { Tuning } from "../../tuning/tuning.ts";
import { WorldClaims } from "../../world/claims.ts";
import { Companies } from "../../world/companies.ts";
import { founderGift, founderTold } from "../../world/founders.ts";
import { WorldGrowth } from "../../world/growth.ts";
import { keepers } from "../../world/keepers.ts";
import { landRefund, landRefundTold } from "../../world/land-refund.ts";
import { offices } from "../../world/offices.ts";
import { TownOrders } from "../../world/orders.ts";
import { type OutpostDone, outposts } from "../../world/outposts.ts";
import { type PostCode, PostRuns } from "../../world/post.ts";
import { WorldRegions } from "../../world/regions.ts";
import { Relays } from "../../world/relay.ts";
import { marketStop, Rides } from "../../world/rides.ts";
import { worldSwitch } from "../../world/switch.ts";
import { homes } from "../../world/take.ts";
import { RequestNote } from "../observe.ts";
import { playingOf } from "./shared.ts";

const companyErrors = { ...COMPANY_ERRORS, ...CONFLICTS };
const shut = new WorldMissing({ code: "world_shut", message: "The world is not open yet" });
/** Counted under `result`: a word of the route's own, or the refusal's code (`metrics.ts`). */
const counted = (series: typeof worldClaims, result: string) => Metric.update(series({ result }), 1);

/** Yards read a player: a page opening the country cold asks for every yard in view at once (150 at most), then a few a second. */
const YARD_READS = { rate: 4, burst: 160 } as const;
// Each claim makes a site's land in the yard's lane: 20 at once, then one each 3 seconds, far past a member choosing a home.
const CLAIMS = { rate: 1 / 3, burst: 20 } as const;
// A member sends a ride at each Go and each arrival: a few a minute; ten at once, then one a second, past any rider.
const RIDES = { rate: 1, burst: 10 } as const;
/** A site or region as a path names it: a whole number written plainly. */
const SITE = /^(0|[1-9]\d{0,8})$/;
/** A region's files never change once made: kept a year by the page, asked for again only by tag. */
const KEPT = "private, max-age=31536000, immutable";
/** What each refused post command says (`PostRefused`). */
const POST_WHY: Readonly<Record<PostCode, string>> = {
  no_home: "Take a home in the Works first",
  no_such_town: "The world has no such town, or a ride takes box 0",
  not_next: "That is not your next run from that square",
  all_done: "You have ridden every run from that square",
  wrong_town: "That run is not addressed there",
  riding: "You have a run under way",
  not_riding: "You have no such run under way",
  early: "Your ride is not there yet",
  wrong_box: "That is not the box its seal names",
  no_way: "No road joins those squares",
};
const REFUSALS = ["taken", "gone", "settled", "too_small", "no_room", "not_placed", "not_laid"] as const;
/** A placing's refusal as the claim answers it: `not_placed` for any the answer does not name. */
const refusal = (code: string): (typeof REFUSALS)[number] => REFUSALS.find((r) => r === code) ?? "not_placed";

/** `/v1/game/world`: every claim with its holder's name, the caller's own taken, moved or given up; all `404` while shut. */
export const GameWorldHandlers = HttpApiBuilder.group(LeafApi, "gameWorld", (handlers) =>
  Effect.gen(function* () {
    const { worldOpen, worldOutposts } = yield* AppConfig;
    const open = worldOpen ? Effect.void : Effect.fail(shut);
    const companies = yield* Companies;
    const companyUse = new Allowances([{ rate: 4, burst: 32 }], 1000);
    const companyMember = Effect.gen(function* () {
      yield* open;
      const { playerId } = yield* CurrentIdentity;
      const now = yield* Clock.currentTimeMillis;
      if (!companyUse.take(playerId, now, [1]))
        return yield* new SlowDown({ code: "slow_down", message: "Give the paint a moment to dry" });
      return { playerId, now };
    });
    const post = yield* PostRuns;
    const keeper = yield* keepers;
    const jobUse = new Allowances([{ rate: 2, burst: 12 }], 1000);
    const sql = yield* SqlClient.SqlClient;
    const office = offices(sql);
    const offered = worldSwitch(yield* SqlClient.SqlClient, "WORLD_OUTPOSTS", worldOutposts);
    const claims = yield* WorldClaims;
    const orders = yield* TownOrders;
    const names = yield* PlayerNames;
    const store = yield* PlayStore;
    const play = yield* Play;
    const reads = new Allowances([YARD_READS], 1000);
    const claiming = new Allowances([CLAIMS], 1000);
    const riding = new Allowances([RIDES], 1000);
    const rides = yield* Rides;
    const regions = yield* WorldRegions;
    const growth = yield* WorldGrowth;
    const visits = yield* Visits;
    const tuning = yield* Tuning;
    /** A region by the number a path names, while the world is open. */
    const regionNamed = (named: string) =>
      Effect.gen(function* () {
        yield* open;
        const region = SITE.test(named) ? regions.now()?.regions[Number(named)] : undefined;
        if (region === undefined)
          return yield* new WorldMissing({ code: "no_such_region", message: "The world has no such region" });
        return region;
      });
    const { take, standing } = yield* homes;
    // Each claim result shown at 0 from the start, so the first of one (a `not_placed`) is counted by `increase` too.
    for (const result of ["held", "moved", "again", ...REFUSALS, "state_unreadable"])
      yield* Metric.update(worldClaims({ result }), 0);
    const relays = yield* Relays;
    const coins = yield* Coins;
    const outpost = yield* outposts;
    /** The caller's outposts, the next price, and whether takes are open. */
    const myOutposts = (player: PlayerId) =>
      Effect.map(Effect.all([claims.outpostsOf(player), offered]), ([held, enabled]) => ({
        outposts: held.map(({ site, since }) => ({ site, since })),
        price: outpostPrice(held.length),
        open: enabled,
      }));
    /** A take's or a giving up's answer: the caller's outposts after it, or why not. */
    const outpostAnswer = (player: PlayerId, done: OutpostDone) => {
      switch (done.is) {
        case "done":
          return myOutposts(player);
        case "no_such_site":
          return Effect.fail(new WorldMissing({ code: "no_such_site", message: "The world has no such site" }));
        case "unreadable":
          return Effect.fail(new StateUnreadable({ code: "state_unreadable", message: "Your yard does not read" }));
        case "refused":
          return Effect.fail(new OutpostRefused({ code: done.code, message: done.why }));
      }
    };
    return (
      handlers
        .handle("world", () =>
          Effect.gen(function* () {
            yield* open;
            const identity = yield* CurrentIdentity;
            const { playerId } = identity;
            // A yard of before the world is laid again before its standing is said.
            yield* relays.due(playingOf(identity));
            const all = yield* claims.all;
            const posts = yield* claims.outposts;
            const named = yield* namesShown([...new Set([...all, ...posts].map((c) => c.playerId))]);
            const shown = (c: (typeof all)[number]) => ({
              site: c.site,
              player: c.playerId,
              ...named(c.playerId),
              rev: c.rev,
              ...(c.founder ? { founder: true } : {}),
              ...(c.signTown !== null && c.signShop !== null ? { sign: { town: c.signTown, shop: c.signShop } } : {}),
            });
            const body = {
              claims: all.map(shown),
              outposts: posts.map(shown),
              mine: all.find((c) => c.playerId === playerId)?.site ?? null,
              my_outposts: yield* myOutposts(playerId),
              ...(yield* standing(playerId)),
              stood: yield* claims.stoodOf(playerId),
              ...(yield* relays.housed(playerId)),
              // A founder's gift is paid the first time they ask after their yard was laid again, and said till told.
              ...(yield* founderGift(playerId)),
              // Land that got cheaper is paid back the first time they ask, and said till told.
              ...(yield* landRefund(playerId)),
            };
            // With the purse as it stands after: a gift paid here is on the page's Coins at once.
            return HttpApiSchema.withHeaders({ body, headers: { [PURSE_HEADER]: yield* coins.balances(playerId) } });
          }),
        )
        .handle("office", ({ payload }) =>
          Effect.gen(function* () {
            const { playerId } = yield* companyMember;
            const result = yield* office(playerId, payload);
            if ("refused" in result)
              return yield* new CompanyRefused({ code: result.refused, message: companyErrors[result.refused] });
            return result;
          }),
        )
        .handle("companies", () =>
          Effect.gen(function* () {
            const { playerId } = yield* companyMember;
            return { companies: yield* companies.keys(playerId) };
          }),
        )
        .handle("headquarters", ({ params, query }) =>
          Effect.gen(function* () {
            const { playerId } = yield* companyMember;
            const id = SITE.test(params.id) ? Number(params.id) : -1;
            const differs = query.differs && SITE.test(query.differs) ? Number(query.differs) : 0;
            const result = yield* companies.see(playerId, id, differs);
            if ("refused" in result)
              return yield* new CompanyRefused({ code: result.refused, message: companyErrors[result.refused] });
            return result;
          }),
        )
        .handle("visitCompany", ({ params, payload }) =>
          Effect.gen(function* () {
            const { playerId, now } = yield* companyMember;
            const id = SITE.test(params.id) ? Number(params.id) : -1;
            const result = yield* companies.visit(playerId, id, payload, now);
            if ("refused" in result)
              return yield* new CompanyRefused({ code: result.refused, message: companyErrors[result.refused] });
            return result;
          }),
        )
        .handle("company", ({ payload }) =>
          Effect.gen(function* () {
            const { playerId, now } = yield* companyMember;
            const result = yield* companies.change(playerId, payload, now);
            if ("refused" in result)
              return yield* new CompanyRefused({ code: result.refused, message: companyErrors[result.refused] });
            return result;
          }),
        )
        .handle("claim", ({ payload }) =>
          Effect.gen(function* () {
            yield* open;
            const identity = yield* CurrentIdentity;
            const now = yield* Clock.currentTimeMillis;
            // The holder's plate shows the name the backend vouched for.
            yield* names.remember(identity.playerId, identity.username, now);
            if (!claiming.take(identity.playerId, now, [1]))
              return yield* new SlowDown({
                code: "slow_down",
                message: "Homes are being claimed faster than Leaf makes them",
              });
            const had = yield* claims.mine(identity.playerId);
            // A yard that moves may leave land behind: its land refund is settled first, on the land it owns now.
            if (had !== null) yield* landRefund(identity.playerId);
            const taken = yield* take(playingOf(identity), payload.site, now);
            switch (taken.is) {
              case "held":
                yield* counted(worldClaims, had === null ? "held" : had === taken.site ? "again" : "moved");
                // One fewer free home: Leaf looks whether the world should grow, off this request.
                yield* growth.nudge;
                return { site: taken.site };
              case "no_such_site":
                return yield* new WorldMissing({ code: "no_such_site", message: "The world has no such site" });
              case "outpost":
                return yield* new ClaimRefused({ code: "outpost", message: "Outpost sites are not offered yet" });
              case "unreadable":
                return yield* new StateUnreadable({ code: "state_unreadable", message: "Your yard does not read" });
              case "refused":
                return yield* new ClaimRefused({ code: refusal(taken.code), message: taken.why });
            }
          }).pipe(Effect.tapError((e) => counted(worldClaims, e.code))),
        )
        // Shut (`WORLD_OUTPOSTS` off), no new outpost is taken; those held are shown, run and may be given up as ever.
        .handle("takeOutpost", ({ payload }) =>
          Effect.gen(function* () {
            yield* open;
            if (!(yield* offered))
              return yield* new OutpostRefused({ code: "outposts_shut", message: "Outposts are not offered yet" });
            const identity = yield* CurrentIdentity;
            const now = yield* Clock.currentTimeMillis;
            yield* names.remember(identity.playerId, identity.username, now);
            if (!claiming.take(identity.playerId, now, [1]))
              return yield* new SlowDown({
                code: "slow_down",
                message: "Outposts are being taken faster than Leaf makes them",
              });
            const note = yield* RequestNote;
            const done = yield* outpost.take(playingOf(identity), payload.site, payload.price, now, (time) => {
              if (note) note.land = time;
            });
            return yield* outpostAnswer(identity.playerId, done);
          }).pipe(
            Effect.tapError((e) => counted(worldOutpostTakes, e.code)),
            Effect.tap(counted(worldOutpostTakes, "held")),
            Effect.tap(growth.nudge),
          ),
        )
        .handle("giveUpOutpost", ({ params }) =>
          Effect.gen(function* () {
            yield* open;
            const identity = yield* CurrentIdentity;
            const site = SITE.test(params.site) ? Number(params.site) : -1;
            // Settled first, while the outpost's plots still count as owned: given up, they are never paid back.
            yield* landRefund(identity.playerId);
            return yield* outpostAnswer(identity.playerId, yield* outpost.giveUp(playingOf(identity), site));
          }),
        )
        .handle("yard", ({ params }) =>
          Effect.gen(function* () {
            yield* open;
            const { playerId } = yield* CurrentIdentity;
            if (!reads.take(playerId, yield* Clock.currentTimeMillis, [1]))
              return yield* new SlowDown({
                code: "slow_down",
                message: "Yards are asked for faster than Leaf answers them",
              });
            yield* play.beforePictures(playerId);
            const yard = yield* claims.yard(SITE.test(params.site) ? Number(params.site) : -1);
            if (yard.is === "no_such_site")
              return yield* new WorldMissing({ code: "no_such_site", message: "The world has no such site" });
            if (yard.is === "not_held")
              return yield* new WorldMissing({ code: "not_held", message: "Nobody holds that site" });
            // The rules, the holder and the revision: another of any of them is another picture.
            const etag = `"${GAMES.works.rules}.${yard.playerId}.${yard.rev}"`;
            const request = yield* HttpServerRequest.HttpServerRequest;
            if (request.headers["if-none-match"] === etag) return undefined;
            // A yard on a land of its own is read with its land record (`works_lands`).
            const bodies =
              yard.state === null ? new Map<string, string>() : yield* store.lands(GAMES.works.needs(yard.state));
            const still =
              yard.state === null ? { view: null } : yield* stillInTurns(GAMES.works.still(yard.state, bodies));
            if (still === null)
              return yield* new StateUnreadable({ code: "state_unreadable", message: "That yard does not read" });
            return HttpApiSchema.withHeaders({
              body: { site: Number(params.site), player: yard.playerId, rev: yard.rev, still: still.view },
              headers: { etag },
            });
          }),
        )
        .handle("ride", ({ payload }) =>
          Effect.gen(function* () {
            yield* open;
            const identity = yield* CurrentIdentity;
            const now = yield* Clock.currentTimeMillis;
            if (!riding.take(identity.playerId, now, [1]))
              return yield* new SlowDown({ code: "slow_down", message: "Rides are sent faster than anybody rides" });
            const checked = rides.keep(identity.playerId, identity.username, payload.ride, now);
            if (typeof checked === "string") return yield* new Invalid({ code: "invalid_ride", message: checked });
            if (checked && payload.ride) {
              const town = regions.now()?.world.towns.findIndex((t) => t.node === payload.ride?.to) ?? -1;
              yield* marketStop(sql, identity.playerId, town, checked.arrival).pipe(Effect.orDie);
            }
            yield* counted(worldRides, payload.ride === null ? "ended" : "kept");
            return { kept: payload.ride !== null };
          }).pipe(Effect.tapError((e) => counted(worldRides, e.code))),
        )
        // The founder's page said their gift: it is not said again.
        .handle("gift", () =>
          Effect.gen(function* () {
            yield* open;
            const { playerId } = yield* CurrentIdentity;
            return yield* founderTold(playerId);
          }),
        )
        // The page said the land refund: it is not said again.
        .handle("refund", () =>
          Effect.gen(function* () {
            yield* open;
            const { playerId } = yield* CurrentIdentity;
            return yield* landRefundTold(playerId);
          }),
        )
        // Every other member's ride, while it goes on and they are present.
        .handle("rides", () =>
          Effect.gen(function* () {
            yield* open;
            const { playerId } = yield* CurrentIdentity;
            const now = yield* Clock.currentTimeMillis;
            const { here } = yield* visits.lists(now);
            return { rides: rides.shown(playerId, new Set(here.present.map((p) => p.playerId)), now) };
          }),
        )
        // The world's regions as grown so far, and each's file and pictures by tag.
        .handle("regions", () =>
          Effect.gen(function* () {
            yield* open;
            const country = regions.now();
            return {
              regions: (country?.regions ?? []).map(({ file, etag }) => ({
                region: file.region,
                cell: file.cell,
                at: file.at,
                size: file.size,
                etag,
              })),
            };
          }),
        )
        .handle("regionFile", ({ params }) =>
          Effect.gen(function* () {
            const region = yield* regionNamed(params.region);
            const request = yield* HttpServerRequest.HttpServerRequest;
            if (request.headers["if-none-match"] === region.etag) return undefined;
            return HttpApiSchema.withHeaders({
              body: region.text,
              headers: { etag: region.etag, "cache-control": KEPT },
            });
          }),
        )
        .handle("regionPicture", ({ params }) =>
          Effect.gen(function* () {
            const region = yield* regionNamed(params.region);
            const request = yield* HttpServerRequest.HttpServerRequest;
            if (request.headers["if-none-match"] === region.etag) return undefined;
            const picture =
              params.picture === "ground.png"
                ? region.ground
                : params.picture === "sites.png"
                  ? region.sites
                  : region.height;
            return HttpApiSchema.withHeaders({ body: picture, headers: { etag: region.etag, "cache-control": KEPT } });
          }),
        )
        // Every member's carts on the roads to the towns, as their yards last said them.
        .handle("carts", () =>
          Effect.gen(function* () {
            yield* open;
            return { carts: yield* claims.carts };
          }),
        )
        // Each town's order, as its board card shows it to the caller.
        .handle("towns", () =>
          Effect.gen(function* () {
            yield* open;
            const { playerId } = yield* CurrentIdentity;
            const now = yield* Clock.currentTimeMillis;
            return {
              post: yield* post.shown(playerId, now),
              towns: yield* orders.shown(playerId, now),
              signs: yield* keeper.signs(playerId),
            };
          }),
        )
        .handle("keeper", ({ payload }) =>
          Effect.gen(function* () {
            yield* open;
            const { playerId } = yield* CurrentIdentity;
            const now = yield* Clock.currentTimeMillis;
            if (!jobUse.take(playerId, now, [1]))
              return yield* new SlowDown({ code: "slow_down", message: "Give the keeper a moment" });
            const answer = yield* keeper.change(playerId, payload, now);
            if ("refused" in answer) {
              const messages = {
                no_home: "Take a home in the Works first",
                away: "Ride to this square and finish any post run first",
                shop_shut: "That shop has not opened here",
                unfinished: "The keeper needs the finished job",
                not_earned: "Earn that sign at its shop first",
              };
              return yield* new JobRefused({ code: answer.refused, message: messages[answer.refused] });
            }
            return answer;
          }),
        )
        // A post run started or delivered, on Leaf's clock: the member's post after, what it paid, and the purse after.
        .handle("post", ({ payload }) =>
          Effect.gen(function* () {
            yield* open;
            const { playerId } = yield* CurrentIdentity;
            const now = yield* Clock.currentTimeMillis;
            const { from, to, n, box } = payload;
            const done =
              payload.action === "ride"
                ? yield* post.ride(playerId, from, to, n, box, now)
                : yield* post.deliver(playerId, from, to, n, box, now);
            if ("refused" in done)
              return yield* new PostRefused({ code: done.refused, message: POST_WHY[done.refused] });
            return HttpApiSchema.withHeaders({
              body: done,
              headers: { [PURSE_HEADER]: yield* coins.balances(playerId) },
            });
          }),
        )
        // The board in Guild Town's hall: each plaque with the site its member holds now, if any; never the member.
        .handle("thanks", () =>
          Effect.gen(function* () {
            yield* open;
            const data = tuning.thanks();
            const held = new Map((yield* claims.all).map((c) => [c.playerId, c.site]));
            const plaques = data.plaques.map((p) => ({
              name: p.name,
              text: p.text,
              site: p.player === undefined ? null : (held.get(p.player) ?? null),
            }));
            // The data's revision and the sites shown: a member who moves home is another answer.
            const etag = `"${tuning.rev("thanks")}.${plaques.map((p) => p.site ?? "-").join(".")}"`;
            const request = yield* HttpServerRequest.HttpServerRequest;
            if (request.headers["if-none-match"] === etag) return undefined;
            return HttpApiSchema.withHeaders({
              body: { title: data.title, from: data.from, plaques },
              headers: { etag },
            });
          }),
        )
        .handle("giveUp", () =>
          Effect.gen(function* () {
            yield* open;
            const identity = yield* CurrentIdentity;
            // In the yard's lane, so that no take or move comes between the check and the giving up.
            if ((yield* play.inLane(playingOf(identity), GAMES.works, claims.giveUp(identity.playerId))) === "settled")
              return yield* new ClaimRefused({
                code: "settled",
                message: "Your yard stands on its site's land: it stays there",
              });
            yield* counted(worldGiveUps, "given_up");
            return { site: null };
          }).pipe(Effect.tapError((e) => counted(worldGiveUps, e.code))),
        )
    );
  }),
);
