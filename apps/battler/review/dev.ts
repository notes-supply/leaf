import { fontsReady } from "@sequoia-leaf/kit/text.ts";

import { bakes } from "./bakes.ts";
import { showCritters } from "./critters.ts";
import { openFit } from "./fit.ts";
import { openGraid } from "./graid.ts";
import { openHandle } from "./handle.ts";
import { showHexes } from "./hexes.ts";
import { showItems } from "./items.ts";
import { showPlates } from "./plates.ts";
import { showSheet } from "./sheet.ts";
import { recordShifts } from "./shifts.ts";
import { openStandIn } from "./standin.ts";
import { openTablesHandle } from "./tables.ts";

const asked = new URLSearchParams(location.search);
if (asked.has("steady")) recordShifts();
if (asked.get("sheet") === "bakes") Object.assign(window, { bakes: bakes() });
else if (asked.get("sheet")?.startsWith("critters")) {
  await fontsReady();
  showCritters(asked.get("sheet") ?? "");
} else if (asked.get("sheet") === "hexes") {
  await fontsReady();
  showHexes();
} else if (asked.get("sheet") === "items") {
  await fontsReady();
  showItems(Number(asked.get("zoom") ?? 1));
} else if (asked.get("sheet") === "plates") {
  await fontsReady();
  showPlates(Number(asked.get("zoom") ?? 6));
} else if (asked.has("sheet")) {
  await fontsReady();
  showSheet((asked.get("sheet") ?? "").split(",").filter(Boolean), Number(asked.get("zoom") ?? 3));
} else {
  await (
    await import("../src/main.ts")
  ).booted;
  openHandle();
  openStandIn();
  openTablesHandle();
  openGraid();
  openFit();
}
