/**
 * What a page plays on of a state (`docs/COUNTRY.md` 8, a page from before a take): the land the state
 * stands on (`Held.stands`) and the `rev` it was set on one at (`play_state.placed`), as Leaf answers
 * it and the page names it with each batch. A page that read the state before a home was taken or
 * moved, back to the same site too, plays on it no more, and Leaf does none of its batch.
 */
import type { Held } from "./games.ts";

/** What a page's batch says it plays on: what it named (`on`), or nothing (`unnamed`: a page from before pages named it). */
export type Named = { readonly on: string | null } | "unnamed";

/** A copy of a state as its lane holds it (`Copy`): what it stands on, and where it was set on a land, read with it (none: never). */
interface Placed {
  readonly held: Held;
  readonly placed?: number;
}

/**
 * What a page plays on of a state as its lane holds it (`copy`: none, a state not made yet). Null for
 * a state on no land in particular and never placed: every state of a game whose states stand on
 * none, and a yard on the guild land, as every yard is while the country is shut.
 */
export function playsOn(copy: Placed | undefined): string | null {
  const land = copy?.held.stands() ?? null;
  const placed = copy?.placed ?? 0;
  return land === null && placed === 0 ? null : `${land ?? "guild"}@${placed}`;
}

/**
 * Whether a batch from a page that says it plays on `named` plays on what the state its lane holds
 * stands on no more: it named another, or named nothing while the state stands on a land. Leaf's own
 * batches name nothing at all (undefined), and are done to the state as it stands.
 */
export function moved(named: Named | undefined, copy: Placed | undefined): boolean {
  if (named === undefined) return false;
  return (named === "unnamed" ? null : named.on) !== playsOn(copy);
}

/**
 * What a batch waiting in its line is shared by with the same sent again meanwhile (`Play.send`): its
 * lane, what it names (one naming other ground is another batch, though its ids are the same), and
 * its commands' ids, so an exact retry still shares its answer.
 */
export function sharedKey(lane: string, named: Named | undefined, sent: readonly { readonly id: string }[]): string {
  // What was named, written as itself: no two things named can make one key, whatever a land's id looks like.
  return JSON.stringify([lane, named ?? null, sent.map((one) => one.id)]);
}
