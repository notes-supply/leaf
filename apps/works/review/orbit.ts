/** Synthetic Works visits only. The trial book goes through the same save and
 * server as any other progress, leaving the switch closed on both sides. */
import * as F from "@sequoia-leaf/factory";
import { forget } from "@sequoia-leaf/factory/test/goals.ts";
import { near, tileNear } from "@sequoia-leaf/factory/test/near.ts";
import { must } from "@sequoia-leaf/factory/test/yards.ts";

export function orbitalYard(view: string, open = true): F.Yard {
  const y =
    view === "keel"
      ? forget(F.create({ tier: 10, seed: 3 }), new Set([F.goal("foundry")]))
      : F.create({ tier: 11, seed: 3 });
  must(y, { do: "build", kind: "launchpad", ...near(4, 1), dir: 0 });
  y.told = y.done.length;
  y.history = [];
  if (!open) return y;
  const book = F.newBook();
  y.projects = book;
  if (view !== "keel") book.stages.keel = null;
  if (view === "relay") book.stages.relay = { wire: 5, dish: 3 };
  if (view === "berth" || view === "deck" || view === "last") {
    book.stages.relay = null;
    if (view === "deck") book.stages["high-dock"] = null;
    if (view === "berth") book.stages["high-dock"] = { road: 7, heavy: 9 };
    if (view === "last") {
      // The final load waits in a real pad. Setting it to Road in the browser will fly it.
      book.stages["high-dock"] = { road: 7, heavy: 12 };
      const r = F.ROCKETS_N.find((rocket) => rocket.id === "road");
      if (!r) throw Error("No road rocket");
      const row = F.holderOf(y, tileNear(4, 1));
      for (const { item, need } of [...r.parts, { item: F.CHARGED.gives, need: r.cells }])
        for (let n = 0; n < need; n++) F.put(y.holders, row, item);
    }
  }
  F.reopen(y);
  F.hold(y, F.nextHand(y.open));
  return y;
}

/** A route made before loads could wait at the dock. Only the player can opt it in. */
export function olderHoist(): F.Yard {
  const y = orbitalYard("deck");
  const deck = F.STAGES.find((s) => s.key === "high-dock")?.deck;
  if (!deck) throw Error("No High Dock");
  const { site } = deck;
  const { x: tx, y: ty } = near(-2, 0);
  must(y, { do: "openDeck", deck: site });
  must(y, { do: "build", kind: "loading", site, x: 10, y: 9, dir: 0 });
  must(y, { do: "build", kind: "cartdock", x: tx, y: ty, dir: 0 });
  must(y, { do: "join", site, x: 10, y: 9, to: null, tx, ty });
  const route = y.routes[0];
  if (!route) throw Error("No route home");
  delete route.queued;
  return y;
}
