import { callLine } from "@sequoia-leaf/kit/call.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { G } from "./game.ts";
import { visiting } from "./leaf.ts";
import type { Place } from "./screen.ts";

export function whereLine(where: Place, whose: string | null): string {
  if (where === "grove") return "In the Grove";
  if (where === "town") return "In town";
  return whose === null ? "In your camp" : `In ${whose}'s camp`;
}

export function openCallLine(): void {
  callLine(scope(), () => whereLine(G.where, visiting()?.name ?? null));
}
