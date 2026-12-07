/**
 * The signpost on the capital's square (`figure/square.ts`), pressed on foot: where the homes are. With no
 * home of yours, how many of the capital's sites are free for your yard and the nearest by road, in the
 * chooser's own numbers and names (`here.ts`, from Leaf's choices), and a button that chooses one (the
 * Works' page with the chooser up, `square-press.ts`). With a home, how far it is, and Home. Its card is
 * the kit's, as a piece's is: it stands beside the signpost and you, clear of both (`showSignpost`).
 */
import { close, type Description, pick, register } from "@sequoia-leaf/kit/card.ts";
import { tilesText, whole } from "@sequoia-leaf/kit/say.ts";

import { noneFree, siteName } from "./panel.ts";
import type { Mark, SiteFacts } from "./sites.ts";

/** What the signpost says, and what its button says and does. */
export interface Signpost {
  readonly title: string;
  readonly lines: readonly string[];
  readonly go: { readonly words: string; readonly act: () => void };
}

/**
 * What the signpost says of the capital's homes for a player with none: how many of its sites are free
 * for their yard (`marks`, null while Leaf works it out), and the nearest of them by road, never one of
 * the larger sites further out while a home site is free; with none free, so, and where else homes are
 * taken (`others`).
 */
export function homesWords(
  facts: readonly SiteFacts[],
  marks: ReadonlyMap<number, Mark> | null,
  others: readonly string[],
): string[] {
  if (marks === null) return ["Working out which sites are free for your yard. This takes a few seconds."];
  const free = facts.filter((f) => marks.get(f.site)?.is === "free");
  const nearest = (free.some((f) => !f.larger) ? free.filter((f) => !f.larger) : free).reduce<SiteFacts | null>(
    (best, f) => (best === null || f.road < best.road ? f : best),
    null,
  );
  if (nearest === null) return noneFree(others);
  return [
    `${whole(free.length)} of ${whole(facts.length)} sites are free.`,
    `The nearest is ${siteName(nearest)}, ${tilesText(nearest.road)} away.`,
  ];
}

/** What the signpost says of your home: how far it is. */
export const yourHomeWords = (tiles: number): string[] => [`Your home is ${tilesText(Math.round(tiles))} away.`];

/** The signpost's card's reference. */
export const SIGNPOST_REF = "signpost:square";

/** What the signpost's card says, as the kit's card shows it: its title, its lines, and its one button. */
export function signpostCard(s: Signpost): Description {
  const act = (): void => {
    close();
    s.go.act();
  };
  return {
    name: s.title,
    glance: s.lines.join(" "),
    actions: [{ label: s.go.words, look: "sm", on: act }],
  };
}

/** What the card is asked for, worked out again whenever the kit draws it (Leaf's word on the homes may come meanwhile). */
const held: { said: (() => Signpost) | null } = { said: null };

/** A box on the screen. */
interface ScreenBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Opens the signpost's card beside `box` (the signpost and you, on the screen), saying what `said` says when drawn. */
export function showSignpost(said: () => Signpost, box: ScreenBox): void {
  if (held.said === null) register("signpost", () => (held.said === null ? null : signpostCard(held.said())));
  held.said = said;
  pick(SIGNPOST_REF, box.x, box.y, box.w, box.h);
}
