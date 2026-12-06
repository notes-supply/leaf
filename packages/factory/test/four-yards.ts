/**
 * Four large yards as one player's (`src/outposts.ts`), for what a state of several yards costs: in
 * work counted (`outposts-scale.test.ts`) and in time (`time.pins.ts`). A home and three outposts,
 * each the large staged yard; and the same with twelve routes between them.
 */
import * as F from "../src/index.ts";
import { staged } from "./yards.ts";

/** The large staged yard read back afresh: the same yard, its own arrays. */
const large = staged("large");
export const fresh = (): F.Yard => {
  const y = F.decode(F.encode(large), large.land);
  if (!y) throw new Error("the large yard does not read back");
  return y;
};

/** Four large yards as one player's: a home and, as outposts, three more yards' places. */
export function together(): F.Yard {
  const home = fresh();
  for (const site of [1, 2, 3]) {
    const own: Partial<F.Yard> = { ...fresh() };
    // An outpost holds only its place: what is the player's is the home's.
    for (const k of F.SHARED) Reflect.deleteProperty(own, k);
    F.outpostOf(home, { ...emptyOf(own), site });
  }
  return home;
}
/** A place as `outpostOf` takes it, from a yard's own fields with the player's taken out. */
const emptyOf = (own: Partial<F.Yard>): Omit<F.YardPlace, "home" | "outposts"> => ({
  ...F.emptyPlace(large.land),
  ...own,
});

/** Free tiles of a yard's owned plots, nothing on or under them, three apart. */
const freeTiles = (y: F.Yard): number[] =>
  Array.from(y.kind.keys()).filter((i) => {
    const [x, z] = [i % y.land.w, Math.floor(i / y.land.w)];
    const plot = y.land.plot[i] ?? F.NONE;
    return (
      x % 3 === 0 &&
      z % 3 === 0 &&
      y.kind[i] === F.NONE &&
      y.land.deposit[i] === F.NONE &&
      y.land.water[i] === 0 &&
      y.plots.some((p) => p === plot)
    );
  });

/**
 * A home and three outposts, tier 5 open, joined by twelve routes, four from each outpost home, each
 * with 20 carts and a cartload waiting; or (`join` false) with the same docks standing and no route.
 */
export function withRoutes(home: F.Yard, join = true): F.Yard {
  home.done = [...new Set([...home.done, ...F.create({ tier: 5 }).done])];
  F.reopen(home);
  const at = freeTiles(home);
  home.outposts.forEach((o, k) => {
    const theirs = freeTiles(o);
    for (let r = 0; r < 4; r++) {
      const [load, drop] = [theirs[r] ?? 0, at[k * 4 + r] ?? 0];
      const site = o.site;
      const [lx, lz, dx, dz] = [
        load % o.land.w,
        Math.floor(load / o.land.w),
        drop % home.land.w,
        Math.floor(drop / home.land.w),
      ];
      for (const c of [
        { do: "build", kind: "loading", x: lx, y: lz, dir: 0, site },
        { do: "build", kind: "cartdock", x: dx, y: dz, dir: 0 },
      ]) {
        const command = F.readCommand({ ...c, tick: home.tick });
        if (command === null || "refused" in F.play(home, command)) throw new Error("a dock is refused");
      }
      const why = join ? F.joinDocks(home, { from: site, load, to: null, drop }, 9_000 + 10_000 * r) : null;
      if (why !== null) throw new Error(why);
    }
  });
  for (const r of home.routes) {
    r.carts = 20;
    while (F.ringSize(r, F.WAITING) < F.CART_HOLDS) F.push(r, F.WAITING, F.item("plank"));
  }
  return home;
}
