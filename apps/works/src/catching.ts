import type { CatchingUp } from "@sequoia-leaf/kit/catching.ts";
/**
 * What the Works says while Leaf brings a yard up to date before it opens (a read answered 202
 * `catching_up`, the kit's `CatchingUp`): how far along, on the plaque in the middle of the screen,
 * until the yard opens by itself. There is nothing to press meanwhile.
 */
import { el } from "@sequoia-leaf/kit/dom.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * The words for how far along a catch-up is. Until its own turn comes: the yards ahead of it. Then
 * the time it has run of the time it will run: in whole hours from two hours, in minutes under that.
 * `whose` is the yard's owner as the reader says it: "yours", or for a visit "theirs".
 */
export function catchingWords({ done, of, ahead }: CatchingUp, whose = "yours"): string {
  if (ahead > 0) return `Catching up: ${ahead} ${ahead === 1 ? "yard" : "yards"} ahead of ${whose}.`;
  if (of <= 0) return "Catching up.";
  const [unit, one, many] = of >= 2 * HOUR ? [HOUR, "hour", "hours"] : [MINUTE, "minute", "minutes"];
  const all = Math.max(1, Math.round(of / unit));
  return `Catching up: ${Math.min(all, Math.floor(done / unit))} of ${all} ${all === 1 ? one : many}.`;
}

/** The plaque that says how far along the catch-up is, while one is up. */
const shown: { plaque: HTMLElement | null } = { plaque: null };

/** Says how far along the catch-up is on the plaque in the middle of the screen; null puts the plaque away. */
export function showCatching(said: CatchingUp | null, whose?: string): void {
  if (said === null) {
    shown.plaque?.remove();
    shown.plaque = null;
    return;
  }
  const text = catchingWords(said, whose);
  if (shown.plaque) shown.plaque.textContent = text;
  else shown.plaque = document.body.appendChild(el("p", "k-plaque", { id: "catching", text }));
}
