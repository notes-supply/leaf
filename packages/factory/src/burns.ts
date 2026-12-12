/**
 * What burns for power, as the rules read it from each kind's module (`KindDef.burns`): the tick burns
 * from this alone (`tick.ts`'s `power`), and the books and the words count what burns by it.
 */
import type { KindDef } from "./kinds/kind.ts";
import { KIND_DEFS } from "./kinds/list.ts";
import { type Item, item, POWER } from "./tables.ts";

/**
 * For each kind that burns for power (`KindDef.burns`): what it burns, in the order it takes them, each
 * a thing, and the ticks a piece of it burns; how many pieces of each it holds; and the power it gives a tick it burns, in thousandths.
 */
export interface Burns {
  readonly fuels: readonly { readonly fuel: Item; readonly ticks: number }[];
  readonly holds: number;
  readonly gives: number;
}
export type Fuel = Burns["fuels"][number];
export const BURNS: readonly (Burns | null)[] = KIND_DEFS.map((d: KindDef) => {
  const b = d.burns;
  if (!b) return null;
  const fuels = b.fuels.map((f): Fuel => ({ fuel: item(f.fuel), ticks: f.ticks }));
  return { fuels, holds: b.holds, gives: d.info.gives * POWER };
});
