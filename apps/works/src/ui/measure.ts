import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { coversChanged, coversMoved } from "./covers.ts";
import { placeFeed } from "./feed-place.ts";

export const hudLayout = { due: false, changed: (): void => {} };
export function measureAgain(): void {
  hudLayout.due = true;
}

export function watchHud(held: Scope): void {
  for (const kind of ["transitionend", "transitioncancel"]) held.on(document, kind, coversMoved);
  measureAgain();
}

export function measureHud(): void {
  const covers = coversChanged();
  if (hudLayout.due) {
    hudLayout.due = false;
    hudLayout.changed();
  } else if (covers) placeFeed();
}
