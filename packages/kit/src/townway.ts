import { el, icon } from "./dom.ts";
import { inTown, leave } from "./shell.ts";

export function townWay(close: () => void, go?: () => void): HTMLElement | null {
  if (!inTown()) return null;
  const out = el(
    "button",
    "k-btn wood",
    {
      type: "button",
      onclick: () => {
        close();
        if (go) go();
        else leave();
      },
    },
    icon("back"),
    "Back to town",
  );
  return el("div", "k-settings-out", {}, out);
}
