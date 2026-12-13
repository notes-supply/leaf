/**
 * Three real designs, built as a player builds them and kept (`designs.ts`), for the box's proof: one of
 * tier 3's things, one of tier 5's (assemblers), and the largest tier 8 allows (32 by 24, seven kinds in,
 * three out). Each is built in a yard of its own with tier 8's commission finished, its lines in and out
 * crossing its edges.
 */
import * as F from "../src/index.ts";
import { keep } from "./designed.ts";
import { bareLand } from "./land.ts";

/** A yard on a bare land with every goal below tier 9 done, and pieces built for nothing. */
function yard(w: number, h: number): F.Yard {
  const y = F.create({ land: bareLand(w, h, [], [w - 4, h - 4]), tier: 9, seed: 1 });
  y.history = [];
  return y;
}
function put(y: F.Yard, kind: F.KindName, x: number, z: number, d: number, grade = 1): number {
  const did = F.build(y, F.kind(kind), x, z, d as F.Dir, Infinity, { grade });
  if (!did.ok) throw new Error(`${kind} at ${x}, ${z}: ${did.why}`);
  return F.at(y, x, z);
}
function tell(y: F.Yard, x: number, z: number, thing: F.ItemName): void {
  const why = F.setRecipe(y, x, z, F.item(thing));
  if (why !== null) throw new Error(why);
}
/** Keeps the pieces on some tiles as a design, or throws why not. */
function kept(y: F.Yard, tiles: readonly number[]): F.Design {
  const why = keep(y, tiles);
  const d = y.designs.at(-1);
  if (why !== null || !d) throw new Error(why ?? "no design");
  return d;
}

/**
 * Brass, tier 3's: a bench making gears hands them into a workshop making brass, beside a workshop making
 * lanterns that hands its lanterns in from below. Ingots come in on three lines, bricks, glass and oil on one
 * each; brass leaves on a belt east.
 */
export function brass(): F.Design {
  const y = yard(40, 30);
  const tiles = [
    put(y, "bench", 11, 10, 0),
    put(y, "workshop", 12, 10, 0),
    put(y, "workshop", 12, 11, 3),
    put(y, "belt", 13, 10, 0),
  ];
  tell(y, 11, 10, "gear");
  tell(y, 12, 10, "brass");
  tell(y, 12, 11, "lantern");
  put(y, "belt", 10, 10, 0);
  put(y, "belt", 11, 9, 1);
  put(y, "belt", 12, 9, 1);
  put(y, "belt", 11, 11, 0);
  put(y, "belt", 12, 12, 3);
  put(y, "belt", 13, 11, 2);
  put(y, "belt", 14, 10, 0);
  return kept(y, tiles);
}

/**
 * Coils and bulbs, tier 5's: two assemblers of grade III, one making coils from wire and ingots, one bulbs from
 * wire and glass, each fed along belts of grade IX from beside the block and handing east onto its own line out.
 */
export function coilsAndBulbs(): F.Design {
  const y = yard(40, 30);
  const tiles = [
    put(y, "assembler", 20, 10, 0, 3),
    put(y, "assembler", 20, 14, 0, 3),
    put(y, "belt", 18, 10, 0, 9),
    put(y, "belt", 20, 8, 1, 9),
    put(y, "belt", 18, 14, 0, 9),
    put(y, "belt", 20, 16, 3, 9),
    put(y, "belt", 22, 10, 0, 9),
    put(y, "belt", 22, 14, 0, 9),
  ];
  tell(y, 20, 10, "coil");
  tell(y, 20, 14, "bulb");
  for (const [x, z, d] of [
    [17, 10, 0],
    [20, 7, 1],
    [17, 14, 0],
    [20, 17, 3],
    [23, 10, 0],
    [23, 14, 0],
  ] as const)
    put(y, "belt", x, z, d, 9);
  return kept(y, tiles);
}

/**
 * The largest tier 8 allows, 32 by 24: eight assemblers along its north edge making hulls, eight along its south
 * making cells, four down its west making fuel, each fed straight from beside the block on the tiles of its back,
 * at grade I; their things gathered on belts of grade IX to four lines out.
 */
export function largest(): F.Design {
  const y = yard(60, 40);
  const [ox, oz] = [10, 6];
  const tiles: number[] = [];
  const at = (x: number, z: number): [number, number] => [ox + x, oz + z];
  const inside = (kind: F.KindName, x: number, z: number, d: number, grade = 1): void => {
    tiles.push(put(y, kind, ...at(x, z), d, grade));
  };
  const outside = (x: number, z: number, d: number): void => void put(y, "belt", ...at(x, z), d, 9);
  for (let k = 0; k < 8; k++) {
    // Hulls, facing south, fed from the north; and cells, facing north, fed from the south.
    inside("assembler", 1 + 3 * k, 1, 1);
    tell(y, ...at(1 + 3 * k, 1), "hull");
    inside("assembler", 1 + 3 * k, 22, 3);
    tell(y, ...at(1 + 3 * k, 22), "cell");
    for (let dx = 0; dx < 3; dx++) {
      outside(3 * k + dx, -1, 1);
      if (dx < 2) outside(3 * k + dx, 24, 3);
    }
  }
  for (let k = 0; k < 4; k++) {
    // Fuel, facing east, fed from the west.
    inside("assembler", 1, 6 + 3 * k, 0);
    tell(y, ...at(1, 6 + 3 * k), "fuel");
    for (let dz = -1; dz <= 1; dz++) outside(-1, 6 + 3 * k + dz, 0);
  }
  // The hulls' line out, east along the row under them; the cells', from their middle west and east; the fuel's,
  // north beside the fuel and west along the row above it.
  for (let x = 0; x < 32; x++) inside("belt", x, 3, 0, 9);
  outside(32, 3, 0);
  for (let x = 0; x < 12; x++) inside("belt", x, 20, 2, 9);
  outside(-1, 20, 2);
  for (let x = 12; x < 32; x++) inside("belt", x, 20, 0, 9);
  outside(32, 20, 0);
  for (let z = 5; z <= 16; z++) inside("belt", 3, z, 3, 9);
  for (let x = 0; x <= 3; x++) inside("belt", x, 4, 2, 9);
  outside(-1, 4, 2);
  return kept(y, tiles);
}
