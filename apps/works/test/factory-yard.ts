/**
 * A yard for the Factory's review page (`review/factory.ts`) and the designs' tests, built by the
 * rules: tier 8's commission finished, so designs are as large as they go. A bench block making gears
 * stands ready to be marked and saved; two designs are kept already (gears, from that block, and the
 * rules' own coils and bulbs, measured in a yard of its own); and a row of Factories stands under a
 * line of pylons: three doing gears, one doing coils and bulbs, and one doing gears out of the
 * pylons' reach.
 */
import * as F from "@sequoia-leaf/factory";
import { coilsAndBulbs } from "@sequoia-leaf/factory/test/boxproof.ts";
import { benchBlock, designYard, put } from "@sequoia-leaf/factory/test/designed.ts";

/** Where the Factories stand, by what they do: the corner each was built from. */
export const STANDS = {
  gears: [
    [14, 20],
    [18, 20],
    [22, 20],
  ],
  coils: [26, 20],
  dark: [3, 20],
} as const;
/** A free place for one more, with room round it for its ports. */
export const FREE = [32, 9] as const;
/** The pylon at the line's far end: alone, a block the rules will not save. */
export const PYLON = [40, 25] as const;

export function factoryYard(): { y: F.Yard; block: number[]; gears: number; coils: number } {
  const y = designYard();
  y.open = { ...y.open, underclock: true };
  const block = benchBlock(y);
  const why = F.saveDesign(y, block);
  const gears = y.designs.at(-1)?.id;
  if (why !== null || gears === undefined) throw new Error(why ?? "no design");
  y.designsMade++;
  y.designs.push({ ...coilsAndBulbs(), id: y.designsMade });
  const coils = y.designsMade;
  const stand = ([x, z]: readonly [number, number], design: number): void => {
    const did = F.build(y, F.BOX, x, z, 0, Infinity, { design });
    if (!did.ok) throw new Error(`a Factory at ${x}, ${z}: ${did.why}`);
  };
  for (const at of STANDS.gears) stand(at, gears);
  stand(STANDS.coils, coils);
  stand(STANDS.dark, gears);
  for (let x = 40; x >= 14; x -= 4) put(y, "pylon", x, 25, 0);
  y.history = [];
  F.changed(y);
  return { y, block, gears, coils };
}
