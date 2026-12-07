/**
 * Leaf's routes for outposts (`docs/COUNTRY.md` 10), as the page reads them: a town's sites as
 * outposts, with what the next one costs and why one may not be taken now; taking one; giving one up.
 * Each answer is read into one value, whatever came: a refusal is its code and Leaf's own words, said
 * to the player as Leaf says them; anything that is not one of the route's answers is `failed`, never a
 * guess. Shut (`404` `country_shut`), every route reads `shut`, as the homes' do (`home/routes.ts`).
 */
import { type Answer, ask, isRecord } from "@sequoia-leaf/kit/net.ts";

import { type Asking, comingOf, num, shut } from "../home/routes.ts";
import { type Drive, driveOf } from "../places.ts";

/** Why Leaf would not take or give up an outpost: its code and its words. */
export interface Refused {
  readonly is: "refused";
  readonly code: string;
  readonly message: string;
}

/** A site of a town's outposts as Leaf lists it: its number, whether it is free and whether it is yours, and the drive to it from your home's gate (none with no home, or no way). */
export interface OutpostSite {
  readonly site: number;
  readonly free: boolean;
  readonly yours: boolean;
  readonly drive: Drive | null;
}

/** A town's sites as outposts: each (`OutpostSite`); the next one's price (none past the last), and why one may not be taken now. */
export type OutpostChoices =
  | {
      readonly is: "chosen";
      readonly town: number;
      readonly sites: readonly OutpostSite[];
      readonly price: number | null;
      readonly refused: { readonly code: string; readonly message: string } | null;
    }
  | { readonly is: "coming"; readonly seconds: number }
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** What taking an outpost came to. */
export type OutpostTaking =
  | { readonly is: "taken"; readonly site: number; readonly town: number; readonly land: string; readonly rev: number }
  | { readonly is: "coming"; readonly seconds: number }
  | Refused
  | { readonly is: "shut" }
  | { readonly is: "failed" };

/** What giving an outpost up came to. */
export type GivingUp =
  { readonly is: "given"; readonly rev: number } | Refused | { readonly is: "shut" } | { readonly is: "failed" };

/** A refusal's code and words, where an answer is one; null where it is not. */
export function refusedOf(a: Answer): Refused | null {
  const body = isRecord(a.body) ? a.body : null;
  if (body === null || (a.status !== 409 && a.status !== 404 && a.status !== 400)) return null;
  if (typeof body.code !== "string" || body.code === "country_shut") return null;
  return { is: "refused", code: body.code, message: typeof body.message === "string" ? body.message : "" };
}

/** A site of the list, or null: its drive null, or Leaf's two whole numbers (`driveOf`). */
function siteOf(v: unknown): OutpostSite | null {
  const site = isRecord(v) ? num(v.site) : null;
  const drive = isRecord(v) ? driveOf(v.drive) : undefined;
  if (!isRecord(v) || site === null || typeof v.free !== "boolean" || drive === undefined) return null;
  return { site, free: v.free, yours: v.yours === true, drive };
}

/** The drives Leaf has given to sites of towns' outposts, from your home's gate, by site: what a place's card on the map says at home (`ui/place-card.ts`). */
export const heardDrives = new Map<number, Drive>();

/** Leaf's word why an outpost may not be taken now: none (null), its code and words, or undefined for one that does not read. */
export function whyNot(v: unknown): { readonly code: string; readonly message: string } | null | undefined {
  if (v === null) return null;
  return isRecord(v) && typeof v.code === "string" && typeof v.message === "string"
    ? { code: v.code, message: v.message }
    : undefined;
}

/** `GET /v1/game/country/towns/{town}/outposts`, read. */
export function readOutpostChoices(a: Answer): OutpostChoices {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status === 202 && a.body.code === "coming") return comingOf(a.body);
  const { body } = a;
  const town = num(body.town);
  if (a.status !== 200 || town === null || !Array.isArray(body.sites)) return { is: "failed" };
  const sites = body.sites.map(siteOf);
  const price = body.price === null ? null : num(body.price);
  const refused = whyNot(body.refused);
  if (sites.some((s) => s === null) || (price === null && body.price !== null) || refused === undefined)
    return { is: "failed" };
  return { is: "chosen", town, sites: sites.filter((s) => s !== null), price, refused };
}

/** `POST /v1/game/country/outposts`, read. */
export function readOutpostTaking(a: Answer): OutpostTaking {
  if (shut(a)) return { is: "shut" };
  if (!isRecord(a.body)) return { is: "failed" };
  if (a.status === 202 && a.body.code === "coming") return comingOf(a.body);
  const { body } = a;
  if (a.status === 200) {
    const [site, town, rev] = [num(body.site), num(body.town), num(body.rev)];
    if (site === null || town === null || rev === null || typeof body.land !== "string") return { is: "failed" };
    return { is: "taken", site, town, land: body.land, rev };
  }
  return refusedOf(a) ?? { is: "failed" };
}

/** `DELETE /v1/game/country/outposts/{site}`, read. */
export function readGivingUp(a: Answer): GivingUp {
  if (shut(a)) return { is: "shut" };
  const rev = isRecord(a.body) ? num(a.body.rev) : null;
  if (a.status === 200) return rev === null ? { is: "failed" } : { is: "given", rev };
  return refusedOf(a) ?? { is: "failed" };
}

/** The routes, asked through `asking`. A take sends the price the page showed: Leaf refuses one that has moved since. */
export interface Outposts {
  choices(town: number): Promise<OutpostChoices>;
  take(site: number, price: number): Promise<OutpostTaking>;
  giveUp(site: number): Promise<GivingUp>;
}

export const outpostsOn = (asking: Asking = ask): Outposts => ({
  choices: async (town) => {
    const c = readOutpostChoices(await asking(`/v1/game/country/towns/${town}/outposts`));
    if (c.is === "chosen") for (const s of c.sites) if (s.drive !== null) heardDrives.set(s.site, s.drive);
    return c;
  },
  take: async (site, price) =>
    readOutpostTaking(
      await asking("/v1/game/country/outposts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site, price }),
      }),
    ),
  giveUp: async (site) => readGivingUp(await asking(`/v1/game/country/outposts/${site}`, { method: "DELETE" })),
});
