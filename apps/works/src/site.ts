/**
 * Where the running yard stands in the country: the site its land record was made for. A land record
 * is the site's box and no more (`packages/factory`, `landrecord.ts`), so where that box lies is told
 * apart, by Leaf, by the record's id (`GET /v1/game/country/lands/{land}`, `apps/api`'s `landHome`):
 * the site's kind, its town, its box and gate in tiles of the country, and its owner's name; 404 for a
 * land on no claim. `siteOf` is the one place the page asks. A review page may say instead
 * (`standsOn`, `review/site-said.ts`: the site a play server's stage last took, claimed as Leaf
 * claims one); a yard on no claim, or on the guild land, stands alone, nothing of the country asked for.
 */
import type { Land } from "@sequoia-leaf/factory";
import { ask } from "@sequoia-leaf/kit/net.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

/** A site a yard stands on, as Leaf says it: its box and its gate in tiles of the country. */
export interface Site {
  readonly kind: "home" | "outpost" | "estate";
  readonly town: number;
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly gate: Pt;
  readonly owner: string;
}

/** What a review page said, if one did; else nothing, and Leaf is asked. */
const told: { site: Promise<Site | null | undefined> | null } = { site: null };

/**
 * A review page says, as soon as it can, which site the running yard stands on: null, that it stands
 * alone; undefined, that it has nothing to say, and Leaf is asked. With null, nobody has said.
 */
export function standsOn(site: Promise<Site | null | undefined> | null): void {
  told.site = site;
}

const KINDS: readonly Site["kind"][] = ["home", "outpost", "estate"];
const int = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Leaf's answer for a land (`landHome`) as a site: null for anything else. */
export function siteFrom(body: unknown): Site | null {
  if (typeof body !== "object" || body === null) return null;
  const b: Record<string, unknown> = { ...body };
  const kind = KINDS.find((k) => k === b.kind);
  const gate = Array.isArray(b.gate) ? b.gate : [];
  const [gx, gy]: unknown[] = gate;
  if (kind === undefined || !int(b.town) || !int(b.x) || !int(b.y) || !int(b.w) || !int(b.h)) return null;
  if (!int(gx) || !int(gy)) return null;
  const owner = typeof b.name === "string" ? b.name : "";
  return { kind, town: b.town, box: { x: b.x, y: b.y, w: b.w, h: b.h }, gate: { x: gx, y: gy }, owner };
}

/** The site a yard's land is on: none for the guild land, which is no record; as a review page said; else as Leaf says. */
export async function siteOf(land: Land): Promise<Site | null> {
  if (land.id === undefined) return null;
  const said = told.site === null ? undefined : await told.site;
  if (said !== undefined) return said;
  const answer = await ask(`/v1/game/country/lands/${encodeURIComponent(land.id)}`);
  return answer.status === 200 ? siteFrom(answer.body) : null;
}
