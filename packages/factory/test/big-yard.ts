/**
 * The working yard the budgets are held on (`budgets.test.ts`, `time.pins.ts`): about 6,000 pieces
 * on 112 by 84 tiles, made by the scale study's generator. Making it is the generator's work, near a
 * minute here and longer on a busy machine: each file makes it once, before its tests
 * (`beforeAll`), so no test is held to a time for it.
 */
import * as F from "../src/index.ts";
import { type Gen, generate } from "./gen.ts";
import { makeLand, widened } from "./land.ts";

export const land = makeLand(7, 7, 7);
const made: { gen: Gen | null; running: F.Yard | null } = { gen: null, running: null };

/** The generated yard, made once, and the commands that made it. */
export const gen = (): Gen => (made.gen ??= generate(land, 6000));

export const pieces = (y: F.Yard): number => y.kind.filter((k) => k !== F.NONE).length;

/** Gives a yard's blueprints as many of its pieces as each holds, from boxes across the middle of the yard. */
export function saveBlueprints(y: F.Yard): void {
  const { w, h } = F.BLUEPRINT;
  const most = y.open.pieces;
  for (let slot = 0; slot < y.blueprints.length; slot++)
    for (let shrink = 0; shrink < 12 && !y.blueprints[slot]; shrink++) {
      const x0 = 8 + slot * w;
      const y0 = 30;
      const tiles = F.within(y, x0, y0, x0 + w - 1 - shrink, y0 + h - 1 - shrink);
      if (tiles.length <= most) F.saveBlueprint(y, slot, tiles);
    }
}

/** The generated yard after running 3,000 ticks, read back and with its blueprints full, as a yard in play is kept. */
export function running(): F.Yard {
  if (made.running) return made.running;
  const y = F.decode(F.encode(gen().y), land);
  if (!y) throw new Error("the generated yard does not read back");
  for (let k = 0; k < 3000; k++) F.step(y);
  saveBlueprints(y);
  made.running = y;
  return y;
}

/** The generated yard made again, by the same commands, on a land of another size with the generator's land at its top left. */
export function remade(w: number, h: number): F.Yard {
  const y = F.create({ land: widened(land, w, h), tier: 4, seed: 1758855484 });
  for (const c of gen().commands) {
    const read = F.readCommand(c);
    if (read) F.play(y, read);
  }
  for (let k = 0; k < 3000; k++) F.step(y);
  return y;
}

/** Making the yard, as long as the generator takes: the most a file waits for it, past which it has hung. */
export const MAKING_MS = 600_000;
