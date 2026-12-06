/**
 * The land records the page holds (`docs/COUNTRY.md` 7.4), by id: a yard that stands on a land of
 * its own, a site's, names its record, and is read with it (`decode`); one on the guild land names
 * none. Each is fetched from Leaf (`GET /land/<id>`) before the yard naming it is read, and held for
 * the page's life, as a record never changes.
 */
import { landPath } from "@sequoia-leaf/core";
import { type Land, landFromRecord, type Lands, landsNamed } from "@sequoia-leaf/factory";
import { askText } from "@sequoia-leaf/kit/net.ts";

const HELD = new Map<string, Land>();

/** The records the page holds, by id. */
export const lands: Lands = HELD;

/** Whether the page holds every record a kept yard names. */
export const holdsLands = (text: string): boolean => landsNamed(text).every((id) => HELD.has(id));

/** Lets a record go that nothing the page holds reads any more (a neighbour's still let go, `stills/`). */
export const dropLand = (id: string): void => void HELD.delete(id);

/** Fetches each record a kept yard names that the page does not hold; says whether it holds them all now. */
export async function fetchLands(text: string): Promise<boolean> {
  const asked = landsNamed(text).filter((id) => !HELD.has(id));
  const bodies = await Promise.all(asked.map((id) => askText(landPath(id))));
  for (const [n, id] of asked.entries()) {
    const body = bodies[n];
    const land = body === undefined || body === null ? null : landFromRecord(body, id);
    if (land) HELD.set(id, land);
  }
  return holdsLands(text);
}
