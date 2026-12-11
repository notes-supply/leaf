// The lands of the sites a member with no yard yet is shown (`wired.ts`): made in the page's site-land worker
// (`site-land.worker.ts`), so a press on a site never waits on one; read and drawn here once each comes.
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { type PageWorker, startWorker } from "@sequoia-leaf/kit/worker.ts";
import type { World } from "@sequoia-leaf/world";

import { placedOn, previewPicture, readSiteLand } from "../home/land.ts";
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

/**
 * Each site's land as a first yard would stand on it: its picture once made, till then (or where it has none) what is
 * said in its place. Asked once a site, the worker started on the first ask; `made` once one comes, to draw the card.
 * A grown region's site is made from that region's pictures, set in its own tiles (`siteIn`).
 */
export function siteLands(
  w: World,
  life: Scope,
  made: () => void,
  siteIn: (at: number) => SiteIn | null,
): (id: number) => HTMLCanvasElement | string {
  const lands = new Map<number, HTMLCanvasElement | string>();
  // Not started yet (undefined), running, or unable to run (null): one that fails is not asked again.
  const worker: { at: PageWorker | null | undefined } = { at: undefined };
  const heard = (said: unknown): void => {
    if (!Array.isArray(said) || said[0] !== "land" || typeof said[1] !== "number") return;
    lands.set(said[1], drawn(said[1], said[2], said[3], said[4]));
    made();
  };
  const failed = (): void => {
    worker.at = null;
    for (const [id, l] of lands) if (l === MAKING) lands.set(id, FAILED);
    made();
  };
  return (id) => {
    const had = lands.get(id);
    if (had !== undefined) return had;
    const site = w.sites.find((s) => s.id === id);
    if (worker.at === undefined) worker.at = startWorker("site-land", life, heard, failed);
    const said = site === undefined || worker.at === null ? FAILED : MAKING;
    lands.set(id, said);
    if (site !== undefined && worker.at !== null) {
      const at = w.sites.indexOf(site);
      const { place = at, dx = 0, dy = 0, urls = null } = siteIn(at) ?? {};
      worker.at.send(["land", id, movedJob(jobOf(site), dx, dy), place, urls]);
    }
    return said;
  };
}
