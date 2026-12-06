/**
 * Where a review page says the yard stands (`src/site.ts`), until Leaf says it by the land record's id
 * (leaf#421's call): the site the play server last placed Tester's yard on (`GET /test/play/works/site`,
 * `apps/api/test/stage-site.ts`, after staging `{ "place": { "near": 0 } }`). On any other server
 * nothing is said, and every yard stands alone.
 */
import type { Site } from "../src/site.ts";

const isSite = (v: unknown): v is Site =>
  typeof v === "object" && v !== null && "box" in v && "gate" in v && "town" in v && "kind" in v && "owner" in v;

/** The site the play server says Tester's yard stands on; null for none. */
export async function siteSaid(): Promise<Site | null> {
  const answer = await fetch("/test/play/works/site").catch(() => null);
  const said: unknown = answer?.ok === true ? await answer.json().catch(() => null) : null;
  return isSite(said) ? said : null;
}
