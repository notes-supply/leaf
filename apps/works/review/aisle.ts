/** A clear row of machines and five belts with brick on them for the browser drawing checks. */
import { BELT, build, CRATE, create, item, LAND, MILL, NONE, STUDY, type Yard } from "@sequoia-leaf/factory";

/** The aisle's row and its belts' first tile: beside the depot, on its packed earth, wherever the land puts it. */
export const row = LAND.depot[1] - 4;
export const start = LAND.depot[0] - 2;
/** A number wrapped into 0 to `n`. */
const wrap = (a: number, n: number): number => ((a % n) + n) % n;
export function aisle(): Yard {
  const land = { ...LAND, water: LAND.water.slice(), tree: LAND.tree.slice(), deposit: LAND.deposit.slice() };
  for (let y = row - 2; y <= row + 2; y++) {
    land.water.fill(0, y * land.w, (y + 1) * land.w);
    land.tree.fill(-1, y * land.w, (y + 1) * land.w);
    land.deposit.fill(NONE, y * land.w, (y + 1) * land.w);
  }
  const yard = create({ land, tier: 4, seed: 17 });
  yard.plots.splice(0, yard.plots.length, ...land.plots.map((p) => p.plot));
  // Machines along the row above, 30 tiles either way: three in each four tiles, a crate, a mill and a study in turn.
  for (let d = -30; d < 34; d++) {
    if (
      wrap(d + 2, 4) !== 0 &&
      !build(yard, [CRATE, MILL, STUDY][wrap(d, 3)] ?? CRATE, start + d, row - 1, 0, Infinity).ok
    )
      throw new Error("Could not build aisle");
  }
  // The orange load is held halfway across the belt. The yard, card and camera run on the ordinary frame.
  for (let x = start - 2; x <= start + 2; x++) {
    if (!build(yard, BELT, x, row + 2, 0, Infinity).ok) throw new Error("Could not build belt");
    const i = (row + 2) * land.w + x;
    yard.item[i] = item("brick");
    yard.prog[i] = 4;
  }
  return yard;
}
