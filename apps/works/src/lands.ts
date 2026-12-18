/**
 * The land records the page holds, by id: a yard that stands on a land of
 * its own, a site's, names its record (and its outposts' records after it), and is read with them
 * (`decode`); one on the guild land names none. Each is fetched from Leaf (`GET /land/<id>`) before
 * the yard naming it is read.
 *
 * A neighbour's yard held still (`stills/`) takes the records it names while it is held
 * (`takeLands`) and gives them back when it is let go, however it is let go (`giveLands`): counted, so
 * a record two stills read, or one your own yard reads too, stays until its last holder goes. Over a
 * long drive past many yards, what is held is what the stills held now read, and no more. The page's
 * own yard holds the records it names the same way, by the same count (`ownLands`): the home's and
 * each outpost's, however far out of view, for as long as Leaf's yard names them; one it names no more
 * (an outpost given up) is given back as a still's is.
 */
import { landPath } from "@sequoia-leaf/core";
import { type Land, landFromRecord, type Lands, landsNamed, type View } from "@sequoia-leaf/factory";
import { askText } from "@sequoia-leaf/kit/net.ts";

const HELD = new Map<string, Land>();
/** The records the page's own yard names now, each counted once among the holders (`TAKEN`). */
const OWN = new Set<string>();
/** How many stills hold each record they read. */
const TAKEN = new Map<string, number>();

/** The records the page holds, by id. */
export const lands: Lands = HELD;

/** How many records the page holds. */
export const landsHeld = (): number => HELD.size;

const records = new WeakMap<View, readonly string[]>();
function named(view: View): readonly string[] {
  const ids = records.get(view);
  if (ids) return ids;
  const found = landsNamed(view.yard);
  records.set(view, found);
  return found;
}

const held = (ids: readonly string[]) => ids.every((id) => HELD.has(id));
export const holdsLands = (view: View): boolean => held(named(view));

/** Fetches each of these records that the page does not hold. */
async function fetchIds(ids: readonly string[]): Promise<void> {
  const asked = ids.filter((id) => !HELD.has(id));
  const bodies = await Promise.all(asked.map((id) => askText(landPath(id))));
  for (const [n, id] of asked.entries()) {
    const body = bodies[n];
    const land = body === undefined || body === null ? null : landFromRecord(body, id);
    if (land) HELD.set(id, land);
  }
}

/** Fetches each record a kept yard names that the page does not hold; says whether it holds them all now. */
async function fetchNamed(ids: readonly string[]): Promise<boolean> {
  await fetchIds(ids);
  return held(ids);
}

export function ownLands(view: View): void {
  const now = new Set(named(view));
  for (const id of now) {
    if (OWN.has(id)) continue;
    OWN.add(id);
    TAKEN.set(id, (TAKEN.get(id) ?? 0) + 1);
  }
  const gone = [...OWN].filter((id) => !now.has(id));
  for (const id of gone) OWN.delete(id);
  giveLands(gone);
}

/** Fetches the records the page's own yard names, held while it names them (`ownLands`); says whether it holds them all now. */
export async function fetchLands(view: View): Promise<boolean> {
  ownLands(view);
  return fetchNamed(named(view));
}

/**
 * A still's records: fetches what its yard names and takes each, whether it came or not; gives back
 * the ids taken (for `giveLands`, however the still is let go) and whether all of them came.
 */
export async function takeLands(text: string): Promise<{ readonly ids: readonly string[]; readonly whole: boolean }> {
  const ids = landsNamed(text);
  for (const id of ids) TAKEN.set(id, (TAKEN.get(id) ?? 0) + 1);
  return { ids, whole: await fetchNamed(ids) };
}

/** A free site's record (`stills/free.ts`): taken as a still's are, whether it came or not, and read; null where it did not come. */
export async function takeLand(id: string): Promise<Land | null> {
  TAKEN.set(id, (TAKEN.get(id) ?? 0) + 1);
  await fetchIds([id]);
  return HELD.get(id) ?? null;
}

/** Gives back records a still (or the page's own yard) took: each let go once nothing holds it. */
export function giveLands(ids: readonly string[]): void {
  for (const id of ids) {
    const n = (TAKEN.get(id) ?? 0) - 1;
    if (n > 0) {
      TAKEN.set(id, n);
      continue;
    }
    TAKEN.delete(id);
    HELD.delete(id);
  }
}
