import type { PlayerId } from "@sequoia-leaf/core";
import { builtOf } from "@sequoia-leaf/country";
import * as F from "@sequoia-leaf/factory";
import { Effect, Option } from "effect";

import { GAMES } from "../play/games.ts";
import { Play, type Playing, Unheld } from "../play/service.ts";
import { PlayStore } from "../play/store.ts";
import { homesSent, laidInWorker } from "../workers/relaying.ts";
import { WorldClaims } from "./claims.ts";
import { landsOf, placing, settled } from "./land.ts";
import { WorldRegions } from "./regions.ts";
import { gateIn, lostOf, takeRefusal } from "./relay-gate.ts";

/** What a take came to: the site held with the yard placed on its land, or why not, changing nothing. */
export type Taken =
  | { readonly is: "held"; readonly site: number }
  | { readonly is: "no_such_site" | "outpost" | "unreadable" }
  | { readonly is: "refused"; readonly code: string; readonly why: string };

/** Why a placing's `hold` held no site, as the claim answers it. */
const UNHELD = {
  taken: { code: "taken", why: "Somebody holds that site" },
  gone: { code: "gone", why: "This account was joined to another. Sign in again." },
} as const;

/**
 * Taking a home site for a member, or moving theirs to it (`take`): their yard set on the site's land in its lane (made
 * there for one who has none) and the site held in the transaction that writes it. The one way a home is taken: the
 * claim route's and the play server's staging alike. And whether a member's yard stands on its site's land (`standing`).
 */
export const homes = Effect.gen(function* () {
  const claims = yield* WorldClaims;
  const regions = yield* WorldRegions;
  const play = yield* Play;
  const store = yield* PlayStore;
  /** Whether the player's yard stands on its site's land (`placed`) and holds a plot of that land's own (`settled`). */
  const standing = (player: PlayerId) =>
    Effect.gen(function* () {
      const stored = yield* store.read(player, GAMES.works.id);
      const text = Option.isSome(stored) ? stored.value.state : "";
      const ids = F.landsNamed(text);
      if (ids.length === 0) return { placed: false, settled: false };
      const y = F.decode(text, landsOf(text, yield* store.lands(ids)));
      return { placed: true, settled: y !== null && settled(y) };
    });
  const take = (playing: Playing, site: number, now: number) =>
    Effect.gen(function* () {
      const sited = regions.site(site);
      if (sited === undefined) return { is: "no_such_site" } satisfies Taken;
      if (sited.site.kind !== "home") return { is: "outpost" } satisfies Taken;
      // The site already held changes nothing, but for a yard not placed on its land yet (a merge kept an unplaced yard): placed there now.
      if ((yield* claims.mine(playing.playerId)) === site && (yield* standing(playing.playerId)).placed)
        return { is: "held", site } satisfies Taken;
      const placed = yield* play.place(
        playing,
        GAMES.works,
        // Its land made from its own region's ground, the site set in that region's tiles: a yard that has built nothing
        // but its depot (a new member's first take, or a move of one) here at once, a new yard's small land, gated as the
        // worker gates a claim; any other in a worker (`layInWorker`).
        (text, bodies) => {
          const y = F.decode(text, landsOf(text, bodies));
          if (y !== null && builtOf(y).fresh)
            return Effect.sync(() => {
              const { ground, site: local } = regions.ground(sited);
              const made = placing(ground, local, sited.place, text, bodies, claims.waysFrom(site) ?? []);
              if ("refused" in made) return made;
              const held = lostOf(text, bodies, made, false, { after: gateIn(local) });
              return held.length > 0 ? { refused: "not_placed" as const, why: takeRefusal(text, bodies, held) } : made;
            });
          return Effect.map(
            laidInWorker({
              kind: "take",
              text,
              bodies: [...bodies],
              ...homesSent(regions.now()?.regions ?? [], [sited]),
              ways: claims.waysFrom(site) ?? [],
            }),
            (made) => made.laid,
          );
        },
        Effect.flatMap(claims.hold(playing.playerId, site, now), (is) =>
          is === "held" ? Effect.void : Effect.fail(new Unheld(UNHELD[is])),
        ),
      );
      yield* claims.recount;
      switch (placed.status) {
        case "placed":
          return { is: "held", site } satisfies Taken;
        case "unreadable":
          return { is: "unreadable" } satisfies Taken;
        case "refused":
          return { is: "refused", code: placed.code, why: placed.why } satisfies Taken;
      }
    });
  return { take, standing };
});
