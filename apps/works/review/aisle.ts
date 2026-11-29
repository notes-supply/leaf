/** A clear row of machines and five belts with brick on them for the browser drawing checks. */
import { BELT, build, CRATE, create, item, LAND, MILL, NONE, STUDY, type Yard } from "@sequoia-leaf/factory";

export const row = 38;
export const start = 54;
export function aisle(): Yard {
  const land = { ...LAND, water: LAND.water.slice(), tree: LAND.tree.slice(), deposit: LAND.deposit.slice() };
  for (let y = row - 2; y <= row + 2; y++) {
    land.water.fill(0, y * land.w, (y + 1) * land.w);
    land.tree.fill(-1, y * land.w, (y + 1) * land.w);
    land.deposit.fill(NONE, y * land.w, (y + 1) * land.w);
  }
  const yard = create({ land, tier: 4, seed: 17 });
  yard.plots.splice(0, yard.plots.length, ...land.plots.map((p) => p.plot));
  for (let x = 24; x < 88; x++) {
    if (x % 4 !== 0 && !build(yard, [CRATE, MILL, STUDY][x % 3] ?? CRATE, x, row - 1, 0, Infinity).ok)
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
