/**
 * Leaf's routes for a home in the country, as the page reads them (the README's "The country's
 * homes", `docs/COUNTRY.md` 8): which sites of a town the player may take, taking one, and the
 * town's claims with their owners' names. Each answer is read into one value the chooser shows,
 * whatever came: a refusal is its code and the words a player is told; anything that is not one of
 * the route's answers is `failed`, never a guess.
 *
 * The page asks only while hello said the country is open (`countryOpen`), and only for a yard on
 * the guild land (`offer.ts`); shut, every route is `404` `country_shut`, read as `shut`.
 */
import { type Answer, ask, isRecord } from "@sequoia-leaf/kit/net.ts";

/** The capital, the one town open for homes at launch (`OPEN_TOWNS`). */
export const CAPITAL = 0;

/** A site as the chooser is told of it: its kind in the plan, whether it is free, whether it holds the player's yard, and whether it is their home. */
export interface Choice {
  readonly site: number;
  readonly kind: "home" | "second";
  readonly free: boolean;
  readonly holds: boolean;
  readonly yours: boolean;
}

/** Whether a player with a home may move it now; if not, why in Leaf's words, and from when (an instant, for one moved lately). */
export interface Move {
  readonly allowed: boolean;
  readonly code: "bought_land" | "moved_lately" | null;
  readonly message: string | null;
  readonly from: string | null;
}

/** Which sites a player may take, their home if they have one and whether they may move it, or why there is no list yet. */
export type Choices =
  | {
      readonly is: "chosen";
      readonly home: number | null;
      /** Whether the player has a yard at all: one with none starts one on the site they take. */
      readonly yard: boolean;
      readonly sites: readonly Choice[];
      readonly move: Move | null;
    }
  | { readonly is: "coming"; readonly seconds: number }
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** Why Leaf would not let the player take a site, by its code. */
export type Refusal =
  | "site_taken"
  | "town_not_open"
  | "does_not_hold"
  | "has_home"
  | "not_offered"
  | "bought_land"
  | "moved_lately"
  | "no_such_site"
  | "invalid_site";
const REFUSALS: readonly Refusal[] = [
  "site_taken",
  "town_not_open",
  "does_not_hold",
  "has_home",
  "not_offered",
  "bought_land",
  "moved_lately",
  "no_such_site",
  "invalid_site",
];

/** What taking a site came to. */
export type Taking =
  | { readonly is: "taken"; readonly site: number; readonly town: number; readonly land: string; readonly rev: number }
  | { readonly is: "coming"; readonly seconds: number }
  | { readonly is: "refused"; readonly code: Refusal; readonly message: string }
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** A claim of a town as a map shows it: the site and its owner's name (null while Leaf knows none). */
export interface Claimed {
  readonly site: number;
  readonly name: string | null;
}

/** How the page asks Leaf: the kit's `ask`, or a test's stand-in. */
export type Asking = (path: string, init?: RequestInit) => Promise<Answer>;

/** A finite number, or null. */
export const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The seconds a "coming" answer says to wait, at least one. */
export const comingOf = (body: Record<string, unknown>): { readonly is: "coming"; readonly seconds: number } => ({
  is: "coming",
  seconds: Math.max(1, Math.round(num(body.seconds) ?? 5)),
});

/** Whether an answer is the country shut. */
export const shut = (a: Answer): boolean => a.status === 404 && isRecord(a.body) && a.body.code === "country_shut";

function readChoice(v: unknown): Choice | null {
  if (!isRecord(v)) return null;
  const site = num(v.site);
  if (site === null || (v.kind !== "home" && v.kind !== "second")) return null;
  if (typeof v.free !== "boolean" || typeof v.holds !== "boolean") return null;
  return { site, kind: v.kind, free: v.free, holds: v.holds, yours: v.yours === true };
}

/** Words, or null for none. */
const textOf = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);

/** A move's answer: null for none (no home), or whether it is allowed and why not. */
function readMove(v: unknown): Move | null {
  if (!isRecord(v) || typeof v.allowed !== "boolean") return null;
  const code = v.code === "bought_land" || v.code === "moved_lately" ? v.code : null;
  return { allowed: v.allowed, code, message: textOf(v.message), from: textOf(v.from) };
}

/** `GET /v1/game/country/towns/{town}/homes`, read. */
export function readChoices(a: Answer): Choices {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status === 202 && a.body.code === "coming") return comingOf(a.body);
  if (a.status !== 200 || !Array.isArray(a.body.sites)) return { is: "failed" };
  const home = a.body.home === null ? null : num(a.body.home);
  if ((home === null && a.body.home !== null) || typeof a.body.yard !== "boolean") return { is: "failed" };
  const sites = a.body.sites.map(readChoice);
  if (sites.some((s) => s === null)) return { is: "failed" };
  const move = home === null ? null : readMove(a.body.move);
  return { is: "chosen", home, yard: a.body.yard, sites: sites.filter((s) => s !== null), move };
}

const isRefusal = (v: unknown): v is Refusal => REFUSALS.some((r) => r === v);

/** `POST /v1/game/country/homes`, read. */
export function readTaking(a: Answer): Taking {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status === 202 && a.body.code === "coming") return comingOf(a.body);
  const { body } = a;
  if (a.status === 200) {
    const [site, town, rev] = [num(body.site), num(body.town), num(body.rev)];
    if (site === null || town === null || rev === null || typeof body.land !== "string") return { is: "failed" };
    return { is: "taken", site, town, land: body.land, rev };
  }
  if ((a.status === 409 || a.status === 404 || a.status === 400) && isRefusal(body.code))
    return { is: "refused", code: body.code, message: typeof body.message === "string" ? body.message : "" };
  return { is: "failed" };
}

/** `GET /v1/game/country/towns/{town}/claims`, read: the claims, or null for anything else. */
export function readClaims(a: Answer): Claimed[] | null {
  if (a.status !== 200 || !isRecord(a.body) || !Array.isArray(a.body.claims)) return null;
  const claims: Claimed[] = [];
  for (const c of a.body.claims) {
    const site = isRecord(c) ? num(c.site) : null;
    if (!isRecord(c) || site === null) return null;
    claims.push({ site, name: typeof c.name === "string" && c.name !== "" ? c.name : null });
  }
  return claims;
}

/** The routes, asked through `asking`. */
export interface Homes {
  choices(town: number): Promise<Choices>;
  take(site: number): Promise<Taking>;
  claims(town: number): Promise<Claimed[] | null>;
}

export const homesOn = (asking: Asking = ask): Homes => ({
  choices: async (town) => readChoices(await asking(`/v1/game/country/towns/${town}/homes`)),
  take: async (site) =>
    readTaking(
      await asking("/v1/game/country/homes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site }),
      }),
    ),
  claims: async (town) => readClaims(await asking(`/v1/game/country/towns/${town}/claims`)),
});

/** What a refusal is said as, plainly; `does_not_hold` says the plot Leaf named. */
export function refusalWords(code: Refusal, message: string): string {
  switch (code) {
    case "site_taken":
      return "Somebody took this site a moment ago. Choose another.";
    case "town_not_open":
      return "This town is not open for homes yet.";
    case "does_not_hold":
      // Leaf names the plot: "Clay Bank does not fit on that site".
      return message === ""
        ? "Your yard does not fit on this site."
        : `${message.replace(/that site\.?$/, "this site")}.`;
    // A move's own refusals.
    case "bought_land":
      return "Your yard has one of this site's own plots, so it stays here.";
    case "moved_lately":
      return "You moved your home less than a day ago, so it cannot move yet.";
    case "has_home":
      return "You have a home already.";
    case "not_offered":
      return "Larger sites are only for a yard too big for the home sites.";
    case "no_such_site":
    case "invalid_site":
      return "That site is not there. Choose another.";
  }
}
