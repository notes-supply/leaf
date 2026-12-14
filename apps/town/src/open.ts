import { askToLink } from "@sequoia-leaf/kit/account.ts";
import { openLeaf } from "@sequoia-leaf/kit/call.ts";
import { serverCard, shutCard } from "@sequoia-leaf/kit/live.ts";
import { loadPart } from "@sequoia-leaf/kit/part.ts";
import { failedToOpen } from "@sequoia-leaf/kit/report.ts";

import { openCallLine } from "./callline.ts";
import { NEEDS_LEAF, openTown, town, troubleCard } from "./leaf.ts";
import { prepare } from "./live.ts";

async function open(): Promise<void> {
  const where = await openLeaf("town");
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
  const trouble = await openTown(where.me.id, troubleCard);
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
  if (!(await loadPart(import("./main.ts"), "Town"))) return;
  openCallLine();
}

void open();
