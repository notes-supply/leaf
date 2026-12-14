import type { PlayerId } from "@sequoia-leaf/core";
/**
 * Outposts held (`world_outposts`): a member's outpost gate taken, or given up, in their yard's lane and in the one
 * transaction that writes the yard (`Play.place`). Taking one checks the gate is an outpost's and free, the member's
 * yard stands on its home's land, and the rules allow it at the price the page showed (`takeOutpost`); then the gate
 * held, the outpost's land kept, the yard and its Coins written together. The rules move the Coins, keyed to the yard,
 * so nothing pays twice. Giving one up asks only that nothing but its house stands there; nothing is paid back.
 */
import { gateSeams } from "@sequoia-leaf/country/world";
import * as F from "@sequoia-leaf/factory";
import { Effect } from "effect";

import { Coins } from "../play/coins.ts";
import { GAMES } from "../play/games.ts";
import { Play, type Playing, Unheld } from "../play/service.ts";
import { homesSent, outpostLandInWorker, type OutpostTime } from "../workers/relaying.ts";
import { WorldClaims } from "./claims.ts";
import { landsOf } from "./land.ts";
import { type Sited, WorldRegions } from "./regions.ts";

/** Why an outpost was not taken or given up, as the route answers it (`OutpostRefused`). */
export type OutpostCode =
  | "not_outpost"
  | "taken"
  | "gone"
  | "no_home"
  | "too_many"
  | "not_yet"
  | "price_moved"
  | "not_enough_coins"
  | "no_room"
  | "not_laid"
  | "not_yours"
  | "not_bare"
  | "routes";
const CODES: readonly OutpostCode[] = [
  "not_outpost",
  "taken",
  "gone",
  "no_home",
  "too_many",
  "not_yet",
  "price_moved",
  "not_enough_coins",
  "no_room",
  "not_laid",
  "not_yours",
  "not_bare",
  "routes",
];

/** What a take or a giving up came to: done, or why not, changing nothing. */
export type OutpostDone =
  | { readonly is: "done" }
  | { readonly is: "no_such_site" | "unreadable" }
  | { readonly is: "refused"; readonly code: OutpostCode; readonly why: string };

const refusedAs = (code: OutpostCode, why: string): OutpostDone => ({ is: "refused", code, why });

/**
 * Which of the rules' refusals to give an outpost up (`giveUpRefusal`) it was, its words theirs: none of the member's
 * there, something standing on it but its house, or else more routes between their yards than the outposts left allow.
 */
const givenUpRefusal = (home: F.Yard, site: number): OutpostCode => {
  const post = F.yardAt(home, site);
  if (post === null || post === home) return "not_yours";
  return post.kind.some((k) => k !== F.NONE && k !== F.HOUSE) ? "not_bare" : "routes";
};

/** A take whose yard holds the outpost already: done, by the take before it. */
const AGAIN = "again";

/** Why a placing's `hold` held no gate. */
const UNHELD = {
  taken: { code: "taken", why: "Somebody holds that outpost" },
  gone: { code: "gone", why: "This account was joined to another. Sign in again." },
} as const;

/** A placing's answer as an outpost's: its refusal's code where it is one of ours, else `not_laid` (try again). */
const answered = (placed: Effect.Success<ReturnType<Play["Service"]["place"]>>): OutpostDone => {
  switch (placed.status) {
    case "placed":
      return { is: "done" };
    case "unreadable":
      return { is: "unreadable" };
    case "refused":
      if (placed.code === AGAIN) return { is: "done" };
      return placed.code === "unreadable"
        ? { is: "unreadable" }
        : refusedAs(CODES.find((c) => c === placed.code) ?? "not_laid", placed.why);
  }
};

export const outposts = Effect.gen(function* () {
  const claims = yield* WorldClaims;
  const regions = yield* WorldRegions;
  const play = yield* Play;
  const coins = yield* Coins;

  /** What an outpost gate's land holds (`gateSeams`: its town's two things, as rich as its road from the capital's square). */
  const landOf = (sited: Sited) => {
    const world = regions.now()?.world;
    if (world === undefined) return null;
    const { kind, rich } = gateSeams(world, sited.site);
    return { kind, rich };
  };

  /** The member's outpost on `site` taken at `price` Coins, the price their page showed. */
  const take = (playing: Playing, site: number, price: number, now: number, measured?: (time: OutpostTime) => void) =>
    Effect.gen(function* () {
      const player: PlayerId = playing.playerId;
      const sited = regions.site(site);
      if (sited === undefined) return { is: "no_such_site" } satisfies OutpostDone;
      if (sited.site.kind !== "outpost") return refusedAs("not_outpost", "That is a home site, not an outpost");
      // Taken again (a page that asked twice): done already, nothing more paid.
      if ((yield* claims.outpostsOf(player)).some((o) => o.site === site)) return { is: "done" } satisfies OutpostDone;
      if ((yield* claims.outposts).some((o) => o.site === site)) return refusedAs("taken", UNHELD.taken.why);
      if ((yield* claims.mine(player)) === null) return refusedAs("no_home", "Take your home first");
      const placed = yield* play.place(
        playing,
        GAMES.works,
        (text, bodies) =>
          Effect.gen(function* () {
            if (F.landsNamed(text).length === 0) return { refused: "no_home", why: "Your yard is not on its home yet" };
            const y = F.decode(text, landsOf(text, bodies));
            if (y === null) return { refused: "unreadable", why: "Your yard does not read" };
            // The same take asked twice at once: the second finds it done.
            if (F.yardAt(y, site) !== null) return { refused: AGAIN, why: "You hold that outpost" };
            // The rules asked first with Coins aside, so no land is made for a take they refuse whatever the purse.
            const first = F.outpostRefusal(y, Number.MAX_SAFE_INTEGER, price);
            if (first !== null) return { refused: first.code, why: first.why };
            const landing = landOf(sited);
            if (landing === null) return { refused: "no_room", why: "The world is not open" };
            const made = yield* outpostLandInWorker(
              {
                ...homesSent(regions.now()?.regions ?? [], [sited]),
                ...landing,
              },
              measured,
            );
            if ("refused" in made) return made;
            const land = F.landFromRecord(made.record.body, made.record.id);
            if (land === null) return yield* Effect.die(new Error("An outpost's land does not read back"));
            const took = F.takeOutpost(y, land, site, yield* coins.balance(player), price);
            if (!took.ok) return { refused: took.code, why: took.why };
            return { text: F.encode(y), record: made.record, coins: took.coins, stays: true as const };
          }),
        Effect.flatMap(claims.holdOutpost(player, site, now), (is) =>
          is === "held" ? Effect.void : Effect.fail(new Unheld(UNHELD[is])),
        ),
      );
      return answered(placed);
    });

  /** The member's outpost on `site` given up: only with nothing but its house standing there, for no Coins back. */
  const giveUp = (playing: Playing, site: number) =>
    Effect.gen(function* () {
      if (regions.site(site) === undefined) return { is: "no_such_site" } satisfies OutpostDone;
      if (!(yield* claims.outpostsOf(playing.playerId)).some((o) => o.site === site))
        return refusedAs("not_yours", "You have no outpost there");
      const placed = yield* play.place(
        playing,
        GAMES.works,
        (text, bodies) =>
          Effect.sync(() => {
            const y = F.decode(text, landsOf(text, bodies));
            if (y === null) return { refused: "unreadable", why: "Your yard does not read" };
            const why = F.giveUpOutpost(y, site);
            if (why !== null) return { refused: givenUpRefusal(y, site), why };
            return { text: F.encode(y), stays: true as const };
          }),
        Effect.flatMap(claims.freeOutpost(playing.playerId, site), (freed) =>
          freed ? Effect.void : Effect.fail(new Unheld({ code: "not_yours", why: "You have no outpost there" })),
        ),
      );
      return answered(placed);
    });

  return { take, giveUp };
});
