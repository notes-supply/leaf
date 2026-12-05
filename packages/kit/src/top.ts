/**
 * The top of the screen in a Discord call. In Discord's phone app, Discord's own bar lies over the
 * top of the page it frames. Discord's mobile guide for Activities names the CSS variable it sets
 * for how far down the page is covered, `--discord-safe-area-inset-top`, and each page's `--top`
 * starts below it (`--k-safe-top`, `kit.css`).
 *
 * A game the town shows in its frame is a page of its own, and a variable on the town's page does
 * not reach into it: the game takes the town's, as the town has it when the game opens and each time
 * the frame changes size (Discord has been seen to set it as the phone turns or the call is made
 * small, each of which resizes the town and its frame). The page's root is marked with Discord's
 * platform (`data-call`), for the kit's floor under Discord's bar on a phone. Out of a call, none of
 * this.
 */
import { inCall, LAUNCH, platformOf } from "./launch.ts";
import { scope } from "./scope.ts";
import { inTown } from "./shell.ts";

/** Discord's variable for how far down the top of the page is covered, on the page it frames. */
export const DISCORD_TOP = "--discord-safe-area-inset-top";

/** The styles the town's variable is read from (its root, as it stands). */
interface Reads {
  getPropertyValue(name: string): string;
}

/** The styles the game's copy is put in (its root's own). */
interface Writes {
  setProperty(name: string, value: string): void;
}

/**
 * Puts the town's word on the top (`from`) on a game's root (`to`). Where the town has none, the
 * game's is left as it is: Discord may have said one there itself.
 */
export function passTop(from: Reads, to: Writes): void {
  const top = from.getPropertyValue(DISCORD_TOP).trim();
  if (top !== "") to.setProperty(DISCORD_TOP, top);
}

/** In a call: marks the page with Discord's platform and, in the town's frame, keeps the town's top on it. */
export function clearDiscordBar(): void {
  if (!inCall()) return;
  const root = document.documentElement;
  root.dataset.call = platformOf(LAUNCH) ?? "";
  if (!inTown()) return;
  const town = window.parent;
  const follow = (): void => passTop(town.getComputedStyle(town.document.documentElement), root.style);
  follow();
  scope().on(window, "resize", follow);
}
