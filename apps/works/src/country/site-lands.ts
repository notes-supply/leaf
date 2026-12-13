// The lands of the sites a member with no yard yet is shown (`wired.ts`): made in the page's site-land worker
// (`site-land.worker.ts`), so a press on a site never waits on one; read and drawn here once each comes. And for a member
// with a yard, whether it lays on a free home, laid in the same worker as the move lays it.
import { encode, type Land, landsNamed, type Yard } from "@sequoia-leaf/factory";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { type PageWorker, startWorker } from "@sequoia-leaf/kit/worker.ts";
import type { World } from "@sequoia-leaf/world";

import { placedOn, previewPicture, readSiteLand } from "../home/land.ts";
import { lands as held } from "../lands.ts";
import type { Lays } from "./card.ts";
import type { SiteIn } from "./regions.ts";
import { jobOf, movedJob } from "./site-job.ts";

/** Said in a site's land's place while it is made, and where it cannot be. */
export const MAKING = "Drawing its land…";
const FAILED = "Its land could not be drawn just now.";

/** A land's picture, or what is said in its place, from the worker's answer. */
function drawn(id: number, text: unknown, refused: unknown, ms: unknown): HTMLCanvasElement | string {
  if (typeof text !== "string") return typeof refused === "string" ? refused : FAILED;
  const read = readSiteLand(id, text, typeof ms === "number" ? ms : 0);
  const pv = "refused" in read ? read : placedOn(read, null);
  return "refused" in pv ? pv.refused : previewPicture(pv, pv.land.w > 300 ? 1 : 2);
}

/** What the site-land worker answers for. */
export interface SiteLands {
  /**
   * Each site's land as a first yard would stand on it: its picture once made, till then (or where it has none) what is
   * said in its place.
   */
  land(id: number): HTMLCanvasElement | string;
  /**
   * Whether a member's yard lays on a site as the move there lays it: `seeing` till the worker answers. One laying at a
   * time: asking another site drops the one before. Where it cannot be told (no worker, a fault), it lays: Leaf decides.
   * `stood`: the box the yard left this site with, where it stood here before.
   */
  lays(id: number, yard: Yard, stood?: { readonly w: number; readonly h: number } | null): Lays;
  /**
   * Whether a site has room for a yard needing `need` as the move lays it (`yardRoom`), for the map's marks: undefined till
   * the worker answers, each asked once. Where it cannot be told, it has: Leaf decides.
   */
  room(id: number, need: { readonly w: number; readonly h: number }): boolean | undefined;
  /** The laying asked for no longer wanted (its card closed): the worker skips it, and its answer is not heard. */
  drop(): void;
}

/**
 * The site-land worker's answers, asked once a site (a laying once a site for each yard), the worker started on the
 * first ask; `made` once one comes, to draw the card. A grown region's site is made from that region's pictures, set
 * in its own tiles (`siteIn`).
 */
export function siteLands(w: World, life: Scope, made: () => void, siteIn: (at: number) => SiteIn | null): SiteLands {
  const lands = new Map<number, HTMLCanvasElement | string>();
  // Each yard's answers by site, and the laying asked for and not yet answered.
  const laid = new WeakMap<Yard, Map<number, Lays>>();
  let asking: { readonly site: number; readonly yard: Yard } | null = null;
  // Each site's room by the box asked (`room`): undefined while asked.
  const rooms = new Map<string, boolean | undefined>();
  const roomKey = (id: number, w: number, h: number): string => `${id}:${w}x${h}`;
  // Not started yet (undefined), running, or unable to run (null): one that fails is not asked again.
  const worker: { at: PageWorker | null | undefined } = { at: undefined };
  const heard = (said: unknown): void => {
    if (!Array.isArray(said) || typeof said[1] !== "number") return;
    if (said[0] === "land") lands.set(said[1], drawn(said[1], said[2], said[3], said[4]));
    else if (said[0] === "room" && typeof said[2] === "number" && typeof said[3] === "number")
      rooms.set(roomKey(said[1], said[2], said[3]), said[4] !== false);
    else if (said[0] === "lays" && asking?.site === said[1]) {
      laid.get(asking.yard)?.set(said[1], typeof said[2] === "string" ? { refused: said[2] } : "lays");
      asking = null;
    } else return;
    made();
  };
  const failed = (): void => {
    worker.at = null;
    for (const [id, l] of lands) if (l === MAKING) lands.set(id, FAILED);
    asking = null;
    made();
  };
  /** The worker asked about a site, with what it needs of the site; false where it cannot be. */
  const send = (id: number, kind: string, ...more: unknown[]): boolean => {
    const site = w.sites.find((s) => s.id === id);
    if (worker.at === undefined) worker.at = startWorker("site-land", life, heard, failed);
    if (site === undefined || worker.at === null) return false;
    const at = w.sites.indexOf(site);
    const { place = at, dx = 0, dy = 0, urls = null } = siteIn(at) ?? {};
    worker.at.send([kind, id, movedJob(jobOf(site), dx, dy), place, urls, ...more]);
    return true;
  };
  return {
    land(id) {
      const had = lands.get(id);
      if (had !== undefined) return had;
      const said = send(id, "land") ? MAKING : FAILED;
      lands.set(id, said);
      return said;
    },
    lays(id, yard, stood = null) {
      const answers = laid.get(yard) ?? new Map<number, Lays>();
      laid.set(yard, answers);
      const had = answers.get(id);
      if (had !== undefined) return had;
      if (asking?.site === id && asking.yard === yard) return "seeing";
      const text = encode(yard);
      const named = landsNamed(text).flatMap((n): [string, Land][] => {
        const land = held.get(n);
        return land === undefined ? [] : [[n, land]];
      });
      if (!send(id, "lays", text, named, stood === null ? null : [stood.w, stood.h])) {
        answers.set(id, "lays");
        return "lays";
      }
      asking = { site: id, yard };
      return "seeing";
    },
    room(id, need) {
      const key = roomKey(id, need.w, need.h);
      if (rooms.has(key)) return rooms.get(key);
      rooms.set(key, send(id, "room", need.w, need.h) ? undefined : true);
      return rooms.get(key);
    },
    drop() {
      if (asking === null) return;
      asking = null;
      worker.at?.send(["drop"]);
    },
  };
}
