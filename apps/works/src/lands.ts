/**
 * The land records the page holds (`docs/COUNTRY.md` 7.4), by id: a yard that stands on a land of
 * its own, a site's, names its record (and its outposts' records after it), and is read with them
 * (`decode`); one on the guild land names none. Each is fetched from Leaf (`GET /land/<id>`) before
 * the yard naming it is read.
 *
 * The page's own yard's records are held for the page's life (`fetchLands`), as a record never
 * changes. A neighbour's yard held still (`stills/`) takes the records it names while it is held
 * (`takeLands`) and gives them back when it is let go, however it is let go (`giveLands`): counted, so
 * a record two stills read, or one your own yard reads too, stays until its last holder goes. Over a
 * long drive past many yards, what is held is what the stills held now read, and no more.
 */
import { landPath } from "@sequoia-leaf/core";
import { type Land, landFromRecord, type Lands, landsNamed } from "@sequoia-leaf/factory";
import { askText } from "@sequoia-leaf/kit/net.ts";

const HELD = new Map<string, Land>();
/** The records the page's own yard has named: held for good. */
const OWN = new Set<string>();
/** How many stills hold each record they read. */
const TAKEN = new Map<string, number>();

/** The records the page holds, by id. */
export const lands: Lands = HELD;

/** How many records the page holds. */
export const landsHeld = (): number => HELD.size;

/** Whether the page holds every record a kept yard names. */
export const holdsLands = (text: string): boolean => landsNamed(text).every((id) => HELD.has(id));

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
async function fetchNamed(text: string): Promise<boolean> {
  await fetchIds(landsNamed(text));
  return holdsLands(text);
}

/** Fetches the records the page's own yard names, held for good; says whether it holds them all now. */
export async function fetchLands(text: string): Promise<boolean> {
  for (const id of landsNamed(text)) OWN.add(id);
  return fetchNamed(text);
}

/**
 * A still's records: fetches what its yard names and takes each, whether it came or not; gives back
 * the ids taken (for `giveLands`, however the still is let go) and whether all of them came.
 */
export async function takeLands(text: string): Promise<{ readonly ids: readonly string[]; readonly whole: boolean }> {
  const ids = landsNamed(text);
  for (const id of ids) TAKEN.set(id, (TAKEN.get(id) ?? 0) + 1);
  return { ids, whole: await fetchNamed(text) };
}

/** A free site's record (`stills/free.ts`): taken as a still's are, whether it came or not, and read; null where it did not come. */
export async function takeLand(id: string): Promise<Land | null> {
  TAKEN.set(id, (TAKEN.get(id) ?? 0) + 1);
  await fetchIds([id]);
  return HELD.get(id) ?? null;
}

/** Gives back records a still took: each let go once no still holds it, unless the page's own yard names it. */
export function giveLands(ids: readonly string[]): void {
  for (const id of ids) {
    const n = (TAKEN.get(id) ?? 0) - 1;
    if (n > 0) {
      TAKEN.set(id, n);
      continue;
    }
    TAKEN.delete(id);
    if (!OWN.has(id)) HELD.delete(id);
  }
}
