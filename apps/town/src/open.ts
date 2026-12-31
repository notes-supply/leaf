import { askToLink } from "@sequoia-leaf/kit/account.ts";
import { callTop, openLeaf } from "@sequoia-leaf/kit/call.ts";
import { LAUNCH, platformOf } from "@sequoia-leaf/kit/launch.ts";
import { serverCard, shutCard } from "@sequoia-leaf/kit/live.ts";
import { loadPart } from "@sequoia-leaf/kit/part.ts";
import { readAhead } from "@sequoia-leaf/kit/play.ts";
import { CallOpening, failedToOpen } from "@sequoia-leaf/kit/report.ts";

import { openCallLine } from "./callline.ts";
import { NEEDS_LEAF, openTown, town, troubleCard } from "./leaf.ts";
import { prepare } from "./live.ts";

async function open(): Promise<void> {
  const opening = callTop() ? new CallOpening(platformOf(LAUNCH)) : undefined;
  let ahead = opening ? undefined : readAhead("town");
  const where = await openLeaf(
    "town",
    opening && {
      opening,
      verified(discord) {
        ahead = readAhead("town", discord);
      },
    },
  );
  if (where === null) return;
  if (where.mode === "shut") {
    shutCard(where.why);
    return;
  }
  if (where.mode !== "live") {
    serverCard(NEEDS_LEAF);
    return;
  }
  await askToLink(where);
  opening?.mark("linked");
  const trouble = await openTown(where.me.id, troubleCard, where.me.askLink ? undefined : ahead);
  opening?.mark("town");
  if (trouble) {
    failedToOpen(trouble);
    troubleCard(trouble);
    return;
  }
  if (!(await prepare(town().cursor))) {
    failedToOpen("closed");
    shutCard("closed");
    return;
  }
  opening?.mark("news");
  const main = await loadPart(import("./main.ts"), "Town");
  if (!main) {
    opening?.finish("closed");
    return;
  }
  opening?.mark("module");
  void main.boot(opening);
  openCallLine();
}

void open();
