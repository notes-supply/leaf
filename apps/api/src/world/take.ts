import type { PlayerId } from "@sequoia-leaf/core";
import * as F from "@sequoia-leaf/factory";
import { Effect, Option } from "effect";

import { GAMES } from "../play/games.ts";
import { Play, type Playing, Unheld } from "../play/service.ts";
import { PlayStore } from "../play/store.ts";
import { homesSent, laidInWorker } from "../workers/relaying.ts";
import { WorldClaims } from "./claims.ts";
import { type Box, homePlots, keptBox, landsOf, placing } from "./land.ts";
import { WorldRegions } from "./regions.ts";
import { gatesAt, lostOf, takeRefusal } from "./relay-gate.ts";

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
      const home = homePlots(text);
      if (!home) return { placed: F.landsNamed(text).length > 0, settled: false };
      const plots = home.read(yield* store.lands([home.land]));
      return { placed: true, settled: plots?.settled ?? false };
    });
  const take = (playing: Playing, site: number, now: number) =>
    Effect.gen(function* () {
      const sited = regions.site(site);
      if (sited === undefined) return { is: "no_such_site" } satisfies Taken;
      if (sited.site.kind !== "home") return { is: "outpost" } satisfies Taken;
      // The site already held changes nothing, but for a yard not placed on its land yet (a merge kept an unplaced yard): placed there now.
      if ((yield* claims.mine(playing.playerId)) === site && (yield* standing(playing.playerId)).placed)
        return { is: "held", site } satisfies Taken;
      // A home it stood on takes it back with the box it left with (`world_stood`); the box it leaves with now is kept.
      const had = (yield* claims.stoodOf(playing.playerId)).find((s) => s.site === site);
      const stood = had === undefined ? null : { w: had.w, h: had.h };
      let left: Box | null = null;
      const placed = yield* play.place(
        playing,
        GAMES.works,
        // Its land made from its own region's ground, the site set in that region's tiles: a yard that has bought no plot
        // (a new member's first take, or a move of a small yard) here at once, its land small, gated as the worker gates
        // a claim; any other in a worker (`layInWorker`).
        (text, bodies) => {
          const y = F.decode(text, landsOf(text, bodies));
          left = y === null ? null : keptBox(y);
          const between = (y?.outposts ?? []).flatMap((o) => {
            if (o.site === null) return [];
            const length = claims.roadBetween(site, o.site);
            return length === null ? [] : [{ a: null, b: o.site, length }];
          });
          if (y !== null && y.plots.length <= 1)
            return Effect.sync(() => {
              const { ground, site: local } = regions.ground(sited);
              const made = placing(
                ground,
                local,
                sited.place,
                text,
                bodies,
                claims.waysFrom(site) ?? [],
                stood,
                undefined,
                between,
              );
              if ("refused" in made) return made;
              const held = lostOf(text, bodies, made, false, gatesAt({ ground, site: local, place: sited.place }));
              return held.length > 0 ? { refused: "not_placed" as const, why: takeRefusal(text, bodies, held) } : made;
            });
          return Effect.map(
            laidInWorker({
              kind: "take",
              text,
              bodies: [...bodies],
              ...homesSent(regions.now()?.regions ?? [], [sited]),
              ways: claims.waysFrom(site) ?? [],
              between,
              stood,
            }),
            (made) => made.laid,
          );
        },
        Effect.flatMap(
          Effect.suspend(() => claims.hold(playing.playerId, site, now, left)),
          (is) => (is === "held" ? Effect.void : Effect.fail(new Unheld(UNHELD[is]))),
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
