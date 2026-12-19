/** The little stage above the tools at each counter. Drawn only when a player turns a handle. */
import type { KeeperJob } from "@sequoia-leaf/core/keepers.ts";
import { BARK, CREAM, GOLD, INK } from "@sequoia-leaf/kit/palette.ts";
import { bitmap, outlined, R } from "@sequoia-leaf/kit/pix.ts";
import { write } from "@sequoia-leaf/kit/text.ts";
import type { Ctx } from "@sequoia-leaf/kit/util.ts";
import type { Town } from "@sequoia-leaf/world";

import { brush } from "./brush.ts";
import { CLAY, LILAC, PAL } from "./pal.ts";
import { printStamp } from "./stamps.ts";

const sparkle = (g: Ctx, x: number, y: number) => {
  R(g, x - 2, y, 5, 1, GOLD[1]);
  R(g, x, y - 2, 1, 5, GOLD[2]);
  R(g, x, y, 1, 1, CREAM);
};

function bench(g: Ctx, night: boolean) {
  R(g, 0, 0, 144, 48, INK);
  R(g, 1, 1, 142, 45, night ? "#242039" : "#392036");
  // Tall panels with a bead along each edge.
  for (let x = 2; x < 142; x += 14) {
    R(g, x, 2, 13, 36, night ? "#2e2a46" : "#45283d");
    R(g, x, 3, 1, 34, night ? "#343050" : "#542e41");
  }
  R(g, 1, 39, 142, 7, BARK[1]);
  R(g, 1, 39, 142, 1, BARK[4]);
  R(g, 1, 40, 142, 2, BARK[3]);
  R(g, 1, 43, 142, 1, BARK[2]);
  for (let x = 8; x < 140; x += 28) {
    R(g, x, 40, 6, 1, BARK[2]);
    R(g, x + 3, 41, 12, 1, BARK[4]);
  }
  for (const x of [2, 139]) {
    R(g, x, 2, 3, 43, BARK[2]);
    R(g, x, 2, 1, 42, BARK[4]);
    for (const y of [4, 41]) {
      R(g, x, y, 2, 2, GOLD[0]);
      R(g, x, y, 1, 1, CREAM);
    }
  }
}

export function paintJob(g: Ctx, town: Town, job: KeeperJob): void {
  bench(g, job.night ?? false);
  job.paint({
    ...brush(g),
    label(text, x, y, colour) {
      write(g, text, x, y, { align: "center", px: 1, colour, edge: INK });
    },
    CLAY,
    LILAC,
    alpha: (v) => {
      g.globalAlpha = v;
    },
    sparkle: (x, y) => sparkle(g, x, y),
    stamp(x, y, fromX = 0, fromY = 0, w = 36, h = 27) {
      g.drawImage(printStamp(town, "colour"), fromX, fromY, w, h, x, y, w, h);
    },
    icon(rows, x, y, { ink, zoom = 1, outline = false } = {}) {
      const art = bitmap(rows, { ...PAL, ...ink }),
        c = outline ? outlined(art, INK) : art;
      g.drawImage(c, x, y, c.width * zoom, c.height * zoom);
    },
  });
  if (job.solved) {
    sparkle(g, 11, 9);
    sparkle(g, 134, 31);
  }
}
