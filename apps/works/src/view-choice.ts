import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { report } from "@sequoia-leaf/kit/report.ts";

import { resolution, viewChoice } from "./resolution.ts";

const KEY = "works.view.v1";
const visit = { override: keptText(KEY), reason: "" };
export function rememberView(value: string | null): void {
  if (value !== "art" && value !== "fine") return;
  visit.override = value;
  keepText(KEY, value);
}

export function chooseView(p: Painter): void {
  const choice = viewChoice(p.webgl, navigator.platform + " " + navigator.userAgent, p.renderer, visit.override);
  if (choice.fine && !p.canEnlarge()) {
    choice.fine = false;
    choice.reason = "fine program unavailable";
  }
  resolution.fine = choice.fine;
  if (visit.reason === choice.reason) return;
  visit.reason = choice.reason;
  report("error", `Works view ${choice.fine ? "fine" : "art"}: ${choice.reason}`);
}
