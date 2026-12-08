import type { FightResult, FightSetup, FightSummary, Party } from "@sequoia-leaf/raid";
import type { Side } from "@sequoia-leaf/raid/hex.ts";
import { sided } from "@sequoia-leaf/raid/sitting/sitting.ts";

const first = (_setup: FightSetup): Side => 0;

export const OWN: { side: (setup: FightSetup) => Side } = { side: first };

export const ownFirst = (): void => {
  OWN.side = first;
};

export const decided = (setup: FightSetup, outcome: FightSummary): FightSummary => sided(outcome, OWN.side(setup));

export const acrossOf = (setup: FightSetup): Party => (OWN.side(setup) === 0 ? setup.sides[1] : setup.sides[0]);

const TURNED: Readonly<Record<FightResult, FightResult>> = { win: "loss", loss: "win", draw: "draw" };
export const ownResult = (setup: FightSetup, result: FightResult): FightResult =>
  OWN.side(setup) === 0 ? result : TURNED[result];
