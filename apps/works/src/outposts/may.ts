/**
 * Whether a home may take an outpost now, as far as the rules have it: its tier's commission done
 * for the first three (`OUTPOST_TIERS`) and fewer outposts than a home holds (`OUTPOSTS_MOST`). The rules' own refusal (`outpostRefusal`), with
 * Coins and the price left out: what the outposts' offer, the map's sites and the telling of outposts
 * open (`open.ts`) all go by, so none of them can say otherwise.
 */
import { outpostRefusal, type Yard } from "@sequoia-leaf/factory";

export function mayTakeOutpost(home: Yard): boolean {
  const no = outpostRefusal(home, Number.POSITIVE_INFINITY);
  return no?.code !== "too_many" && no?.code !== "not_yet";
}
