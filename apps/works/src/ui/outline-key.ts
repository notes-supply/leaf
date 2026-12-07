/**
 * The key to the outlines at the Town rung (the owner's call, 12-07): small, in the corner the rung bar
 * does not use, what each site's fence colour says (free, taken, yours, not for you), in the fences' own
 * colours (`map/fences.ts`). Shown at the Town rung alone (`body.town-rung`, `rungs.ts`); on a phone it
 * folds to a button, Key, that opens it and shuts it.
 */
import { el } from "@sequoia-leaf/kit/dom.ts";

import { OUTLINE_KEY } from "../map/fences.ts";
import { coversMoved } from "./covers.ts";
import { button } from "./parts.ts";

/** A fence's colours as a small outlined square each, as the map draws a site's fence. */
function swatches(colours: readonly string[]): HTMLElement {
  const box = el("span", "swatches");
  for (const c of colours) {
    const s = el("span", "swatch");
    s.style.setProperty("--fence", c);
    box.append(s);
  }
  return box;
}

/** The key, made once: its list, and on a phone the button it folds to. */
export function outlineKey(): HTMLElement {
  const list = el(
    "ul",
    "outline-key-list",
    {},
    ...OUTLINE_KEY.map(([words, colours]) => el("li", "", {}, swatches(colours), el("span", "", { text: words }))),
  );
  const key = el("div", "outline-key k-plaque", { role: "note", "aria-label": "The outlines" });
  const fold = button("wood sm outline-key-fold", [el("span", "", { text: "Key" })], () => {
    key.classList.toggle("open");
    // Opened or folded, it covers more of the map or less: the names make room again.
    coversMoved();
  });
  key.append(fold, list);
  return key;
}
