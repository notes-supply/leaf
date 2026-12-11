/**
 * The town's art laid out with names, for `sheet-page.ts`, which opens Leaf first: everything here reads the open town
 * as it loads.
 */
import { bake, lookFor, paintSkin } from "@sequoia-leaf/kit/skin.ts";
import { fontsReady } from "@sequoia-leaf/kit/text.ts";
import { catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { FOLK } from "@sequoia-leaf/town/folk.ts";

import { makeCampArt } from "../src/campart.ts";
import { folkArt, initFolkArt } from "../src/folkart.ts";
import { makeSpritesSliced } from "../src/sprites.ts";
import { showMapSheet } from "./mapsheet.ts";
import { eraFromLeaf, showCampSheet, showSheet } from "./sheet.ts";

export async function showSheets(): Promise<void> {
  await fontsReady();
  const sprites = await makeSpritesSliced(async () => undefined);
  for (const id of ["purse", "corner", "dock", "feed"]) document.getElementById(id)?.remove();
  const part = new URLSearchParams(location.search).get("sheet");
  if (part === "map") {
    showMapSheet(sprites);
    return;
  }
  const campArt = makeCampArt(sprites);
  if (part === "camp") {
    showCampSheet(campArt, catalogAt(await eraFromLeaf()));
    return;
  }
  initFolkArt(campArt);
  const folk = FOLK.flatMap((t) => {
    const a = folkArt(t);
    return [...a.sit, ...a.walkR, a.sleep, a.glad, a.bend, a.lean].flatMap((p) => p ?? []);
  });
  const looks = ["Quillfeather", "Fernwhistle", "Wrenly", "Bramblewick"].map(lookFor);
  showSheet(
    sprites,
    looks.map((l) => bake(paintSkin(l))),
    folk,
  );
}
