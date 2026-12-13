/**
 * Outposts opening to a member (the owner's call, 12-08; taken on the map since the calls of 12-13). The moment their
 * yard may take its first, by the rules' own test (`may.ts`), it is told once, as a tier's opening is: the notice over
 * the yard (`ui/notes.ts`'s `tellOpened`), kept as told with the lessons taken (`yard.ts`'s screen). From then the
 * tier's screen carries the same line while they hold fewer outposts than they may (`ui/tier.ts`). Each has Find an
 * outpost: the map's picker on the free gates (`find.ts`). Nothing of it while outposts are shut on Leaf, in
 * a visit, in a yard alone, or before a home is taken.
 */
import { homeAsked } from "../home/offer.ts";
import { S } from "../state.ts";
import { feed, tellOpened } from "../ui/notes.ts";
import { $ } from "../ui/parts.ts";
import { keepScreen, screen } from "../yard.ts";
import { outpostsOpen } from "./calls.ts";
import { mayTakeOutpost } from "./may.ts";

/**
 * Whether outposts are offered to players: as Leaf says (`open`, in the world's answer: `calls.ts`), dark until it holds
 * them and the rules dig seams (the calls of 12-13). `?outposts` lights them on a page for review; with them shut on
 * Leaf, a take there says so.
 */
const reviewed = (): boolean => typeof location !== "undefined" && new URLSearchParams(location.search).has("outposts");

/** The notice's title, and the line it and the tier's screen say. */
export const OUTPOSTS_OPEN = "Outposts open";
export const OUTPOSTS_LINE =
  "You may take an outpost: a gate in another town whose seams hold what your yard cannot make.";
/** The button that finds one. */
export const FIND = "Find an outpost";
/** Under what the telling is kept as told, among the lessons taken. */
export const TOLD = "outposts-open";

/** Whether outposts are offered to the member here: live, their own yard in its home on a site, and the rules letting them take one. */
/** Whether outposts are lit on this page: open on Leaf, or for review. */
export const outpostsLive = (): boolean => outpostsOpen() || reviewed();

export const outpostsOffered = (): boolean =>
  outpostsLive() && S.visiting === null && !S.alone && S.home.land.id !== undefined && mayTakeOutpost(S.home);

/** Opens the map's picker on the free gates (`find.ts`'s `findOutpost`, set once the map is open, `wired.ts`): null once open, else why not. */
export const openHooks: { find: () => Promise<string | null> } = {
  find: () => Promise.resolve("Outposts are taken on the map, which is not open here."),
};

/** Find an outpost: the map's picker on the free gates, or why it cannot open, in the feed. */
export async function showFind(): Promise<void> {
  const why = await openHooks.find();
  if (why !== null) feed(why, "coral");
}

/** Whether something else is being said over the yard: the letter of a time away, a home asked or told, another notice. */
const saying = (): boolean => S.world.away !== null || !$("letter").hidden || homeAsked() || !$("banner").hidden;

/** Tells a member once that outposts are open to them, the first moment they are and nothing else is being said. */
export function tellOutpostsOnce(): void {
  if (screen.taught.includes(TOLD) || !outpostsOffered() || saying()) return;
  screen.taught.push(TOLD);
  keepScreen();
  tellOpened(OUTPOSTS_OPEN, OUTPOSTS_LINE, { words: FIND, act: () => void showFind() });
}
