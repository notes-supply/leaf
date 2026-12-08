import { Context, Layer } from "effect";

import { Allowances } from "../allowance.ts";

export const BATCHES = { rate: 10, burst: 20 } as const;
export const COMMANDS = { rate: 10, burst: 40 } as const;
const ALLOWANCES_KEPT = 1000;

export class PlayPace extends Context.Service<PlayPace, Allowances>()("leaf/PlayPace") {
  static readonly layer = Layer.sync(PlayPace, () => new Allowances([BATCHES, COMMANDS], ALLOWANCES_KEPT));
}
