/**
 * Outposts opening to a member (the owner's call, 12-08; taken on the map since the calls of 12-13). The moment their
 * yard may take its first, by the rules' own test (`may.ts`), it is told once, as a tier's opening is: the yard’s
 * Notices (`ui/notes.ts`'s `tellOpened`), kept as told with the lessons taken (`yard.ts`'s screen). From then the
 * tier's screen shows what their next gate costs (`ui/tier.ts`). Each has Find an
 * outpost: the map's picker on the free gates (`find.ts`). Nothing of it while outposts are shut on Leaf, in
 * a visit, in a yard alone, or before a home is taken.
 */
import { groundOutposts, OUTPOST_FLAT, OUTPOST_TIERS, outpostPrice, outpostRefusal } from "@sequoia-leaf/factory";
import { coinsText, whole } from "@sequoia-leaf/kit/say.ts";

import { S } from "../state.ts";
import { canAnnounce, feed, tellOpened } from "../ui/notes.ts";
import { keepScreen, screen } from "../yard.ts";
import { outpostsOpen } from "./calls.ts";
import { mayTakeOutpost } from "./may.ts";

/**
 * Whether outposts are offered to players: as Leaf says (`open`, in the world's answer: `calls.ts`), dark until it holds
 * them and the rules dig seams (the calls of 12-13). `?outposts` lights them on a page for review; with them shut on
 * Leaf, a take there says so.
 */
const reviewed = (): boolean => typeof location !== "undefined" && new URLSearchParams(location.search).has("outposts");

/** The notice's title and the price the notice, the tier screen and Fika quote. */
export const OUTPOSTS_OPEN = "Outposts open";
export function outpostOffer(): string {
  const held = groundOutposts(S.home);
  const price = coinsText(outpostPrice(held));
  if (held === 0) return `Take a gate for ${price} and bring its loads home by cart.`;
  if (held + 1 >= OUTPOST_FLAT) return `Outpost ${whole(held + 1)} and every one after cost ${price}.`;
  return `Outpost ${whole(held + 1)} costs ${price}.`;
}

/** The button that finds one. */
export const FIND = "Find an outpost";
export const MORE_GATES = "You can hold any number of outposts. When gates run low, the map grows.";
/** Under what the telling is kept as told, among the lessons taken. */
export const TOLD = "outposts-open";

/** Whether outposts are lit on this page: open on Leaf, or for review. */
export const outpostsLive = (): boolean => outpostsOpen() || reviewed();

const onSite = (): boolean => outpostsLive() && S.visiting === null && !S.alone && S.home.land.id !== undefined;

export const outpostsOffered = (): boolean => onSite() && mayTakeOutpost(S.home);

/** Name the gate's requirement while working on the very commission that opens it. */
export function outpostWait(): string | null {
  const home = S.home;
  if (home.open.tier !== OUTPOST_TIERS[groundOutposts(home)] || !onSite()) return null;
  const refusal = outpostRefusal(home, Number.POSITIVE_INFINITY);
  return refusal?.code === "not_yet" ? `${refusal.why} for ${coinsText(outpostPrice(groundOutposts(home)))}.` : null;
}

/** Opens the map's picker on the free gates (`find.ts`'s `findOutpost`, set once the map is open, `wired.ts`): null once open, else why not. */
export const openHooks: { find: () => Promise<string | null> } = {
  find: () => Promise.resolve("Outposts are taken on the map, which is not open here."),
};

/** Find an outpost: the map's picker on the free gates, or why it cannot open, in the feed. */
export async function showFind(): Promise<void> {
  const why = await openHooks.find();
  if (why !== null) feed(why, "coral");
}

/** Tells a member once that outposts are open to them, the first moment they are and nothing else is being said. */
export function tellOutpostsOnce(): void {
  if (screen.taught.includes(TOLD) || !outpostsOffered() || !canAnnounce()) return;
  screen.taught.push(TOLD);
  keepScreen();
  tellOpened(OUTPOSTS_OPEN, outpostOffer(), { words: FIND, act: () => void showFind() });
}
