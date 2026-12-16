/** The page changes yard in the usual way. Remember the view over the shell
 * until we step back out, or follow a particular belt through the wall. */
import { outerTile, type Yard, yardAt } from "@sequoia-leaf/factory";

import { TILE } from "../art/belts.ts";
import { look, rememberView } from "../camera.ts";
import { yardSfx } from "../sound.ts";
import { S } from "../state.ts";
import { buildOn } from "./building.ts";

interface Place {
  site: number | null;
  restore: () => void;
}
const returnTo: { outside?: Place; inside?: Place } = {};

function trace(y: Yard, t: number): void {
  const x = t % y.land.w,
    z = Math.floor(t / y.land.w);
  S.trace = { x, y: z, until: S.t + 3 };
  look(x * TILE + 8, z * TILE + 8, true);
}

export async function stepIn(id: number, port: number): Promise<void> {
  if (S.world.inside) return;
  const f = yardAt(S.home, -id)?.inside;
  if (!f || f.yard !== S.world) return;
  returnTo.outside = { site: S.site, restore: rememberView() };
  await buildOn(-id);
  if (S.site !== -id) return;
  yardSfx.turn();
  S.trace = null;
  if (returnTo.inside?.site === -id) returnTo.inside.restore();
  const p = f.ports[port];
  if (p) trace(f.floor, p.wall);
}

export async function stepOut(port?: number): Promise<void> {
  const f = S.world.inside;
  if (!f) return;
  const { site } = f.yard;
  const past = returnTo.outside;
  returnTo.inside = { site: S.site, restore: rememberView() };
  await buildOn(site);
  if (S.site !== site) return;
  S.trace = null;
  delete returnTo.outside;
  yardSfx.turn();
  if (past?.site === site) past.restore();
  if (port !== undefined && port >= 0) trace(f.yard, outerTile(f, port));
  else if (past?.site !== site) trace(f.yard, f.tile);
}
