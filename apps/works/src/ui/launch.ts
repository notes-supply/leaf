/**
 * What a charger's and a launch pad's cards show of the yard (tier 8), printed from it as every card's
 * print is (`prints.ts`): the ticks to the yard's next beat, from its tick alone (`toBeat`); and for a
 * pad, the rules' one reading of it (`padAt`: its rocket, each part filling, its charged cells by bars)
 * with what the page counted of it (`pads.ts`: the most since its last launch, and what came in over
 * the last minute). A card draws from this alone.
 */
import {
  item,
  kind,
  LAUNCH_KINDS,
  padAt,
  type PadReading,
  padRockets,
  type Rocket,
  toBeat,
  type Yard,
} from "@sequoia-leaf/factory";

import { type PadCounted, padCounted } from "../pads.ts";
import { projectLabel } from "./orbit.ts";

const CHARGER = kind("charger");
const PAD = kind("launchpad");

export interface LaunchPrint {
  /** Ticks to the yard's next beat. */
  readonly toBeat: number;
  readonly pad: PadReading | null;
  readonly counted: PadCounted | null;
  /** For a pad, the rockets the yard may set it to (`padRockets`: from tier 10, those researched too). */
  readonly rockets: readonly Rocket[];
  /** The rockets the yard has ever launched (`Yard.launches`, of the kind every rocket but the test rocket counts as). */
  readonly launched: number;
  readonly tests: number;
  /** Whether the yard keeps a log of its launches yet ("A log of every launch", tier 10), which spends them on endless research. */
  readonly logged: boolean;
  readonly project: string | null;
}

/** The print of the charger or pad on its own tile `i`; nothing for any other piece. */
export function launchPrint(y: Yard, i: number): LaunchPrint | null {
  const k = y.kind[i];
  if (k !== CHARGER && k !== PAD) return null;
  const pad = k === PAD;
  return {
    toBeat: toBeat(y.tick),
    pad: padAt(y, i),
    counted: pad ? padCounted(y, i) : null,
    rockets: pad ? padRockets(y.open) : [],
    launched: y.launches.ever[LAUNCH_KINDS.indexOf("any")] ?? 0,
    tests: y.depot[item("testrocket")] ?? 0,
    logged: y.open.tracks,
    project: pad ? projectLabel(y) : null,
  };
}
