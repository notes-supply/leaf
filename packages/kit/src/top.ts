import { inCall, LAUNCH, platformOf } from "./launch.ts";
import { scope } from "./scope.ts";
import { inTown } from "./shell.ts";

export const DISCORD_TOP = "--discord-safe-area-inset-top";

interface Reads {
  getPropertyValue(name: string): string;
}

interface Writes {
  setProperty(name: string, value: string): void;
}

export function passTop(from: Reads, to: Writes): void {
  const top = from.getPropertyValue(DISCORD_TOP).trim();
  if (top !== "") to.setProperty(DISCORD_TOP, top);
}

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
