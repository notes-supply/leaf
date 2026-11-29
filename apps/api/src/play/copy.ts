import type { Yard } from "@sequoia-leaf/factory";

/**
 * A Works yard copied as it stands, for the play service to go back to when it does not keep a
 * command the rules did (`Opened.attempt`): every part its own, but the land, which no rule changes
 * and every yard on it shares, and the plumbing (`wire`), worked out again when the yard next runs,
 * as it is for a yard read back from its text. A yard is plain data (typed arrays, arrays and plain
 * objects), which a structured copy copies whole. The copy is the yard its own text would read back
 * as, and plays the same (`yard-copy.test.ts`), for a twentieth of the cost of writing the yard out
 * and reading it back: 0.15 ms against 1.3 to 4 ms for the guild's largest yards.
 */
export function copyYard(y: Yard): Yard {
  const { land, wire: _, ...rest } = y;
  return { ...structuredClone(rest), land, wire: null };
}
