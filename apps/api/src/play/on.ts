/**
 * What a page plays on of a state (`docs/COUNTRY.md` 8, a page from before a take): the land the state
 * stands on (`Held.stands`) and the `rev` it was set on one at (`play_state.placed`), as Leaf answers
 * it and the page names it with each batch. A page that read the state before a home was taken or
 * moved, back to the same site too, plays on it no more, and Leaf does none of its batch.
 */
import { Option } from "effect";

import type { Held } from "./games.ts";

/** What a page's batch says it plays on: what it named (`on`), or nothing (`unnamed`: a page from before pages named it). */
export type Named = { readonly on: string | null } | "unnamed";

/** A lane as this module reads it (`Lane`): its copy, and where its state was last set on a land, as its job read it (none for never). */
interface Placed {
  readonly copy?: { readonly held: Held } | undefined;
  readonly placed?: number;
}

/** Where a state stored was last set on a land, as a job reads where it is (`StoredAt.placed`): none stored, never. */
export const placedOf = (at: Option.Option<{ readonly placed: number }>): number =>
  Option.match(at, { onNone: () => 0, onSome: (stored) => stored.placed });

/**
 * What a page plays on of a state as its lane holds it (`lane`: its copy, and where the state was set
 * on a land). Null for a state on no land in particular and never placed: every state of a game whose
 * states stand on none, and a yard on the guild land, as every yard is while the country is shut.
 */
export function playsOn(lane: Placed): string | null {
  const land = lane.copy?.held.stands() ?? null;
  const placed = lane.placed ?? 0;
  return land === null && placed === 0 ? null : `${land ?? "guild"}@${placed}`;
}

/**
 * Whether a batch from a page that says it plays on `named` plays on what the state its lane holds
 * stands on no more: it named another, or named nothing while the state stands on a land. Leaf's own
 * batches name nothing at all (undefined), and are done to the state as it stands.
 */
export function moved(named: Named | undefined, lane: Placed): boolean {
  if (named === undefined) return false;
  return (named === "unnamed" ? null : named.on) !== playsOn(lane);
}
