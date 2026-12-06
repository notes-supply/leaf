/**
 * Where a review page says the yard stands (`src/site.ts`), in place of Leaf's word by the land
 * record's id: the yards a play server stages on a site have no claim, so Leaf says none. It is the
 * site the play server last placed the member's yard on (`GET /test/play/works/site`,
 * `apps/api/test/stage-site.ts`, after staging `{ "place": { "near": 0 } }`). Where it placed none
 * (another server, or a home taken by Leaf's own call), nothing is said, and Leaf is asked.
 */
import type { Site } from "../src/site.ts";

const isSite = (v: unknown): v is Site =>
  typeof v === "object" && v !== null && "box" in v && "gate" in v && "town" in v && "kind" in v && "owner" in v;

/** The site the play server says the member's yard stands on; undefined where it placed none (a home taken by Leaf's own call is Leaf's to say). */
export async function siteSaid(): Promise<Site | undefined> {
  const answer = await fetch("/test/play/works/site").catch(() => null);
  const said: unknown = answer?.ok === true ? await answer.json().catch(() => null) : null;
  return isSite(said) ? said : undefined;
}
