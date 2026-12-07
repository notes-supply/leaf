/**
 * The signpost on the capital's square (`figure/square.ts`), pressed on foot: where the homes are. With no
 * home of yours, how many of the capital's sites are free for your yard and the nearest by road, in the
 * chooser's own numbers and names (`here.ts`, from Leaf's choices), and a button that chooses one (the
 * Works' page with the chooser up, `square-press.ts`). With a home, how far it is, and Home.
 */
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { tilesText, whole } from "@sequoia-leaf/kit/say.ts";

import { button } from "../ui/parts.ts";
import { offerCard, offerOnPage } from "./here.ts";
import { noneFree, siteName } from "./panel.ts";
import type { Mark, SiteFacts } from "./sites.ts";

/** What the signpost says, and what its gold button says and does. */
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
    `The nearest is ${siteName(nearest)}, ${tilesText(nearest.road)}.`,
  ];
}

/** What the signpost says of your home: how far it is. */
export const yourHomeWords = (tiles: number): string[] => [`Your home is ${tilesText(Math.round(tiles))} away.`];

/** The signpost's card: its title over what it says, its gold button and Close. */
function signpostCard(s: Signpost & { readonly close: () => void }): HTMLElement {
  return offerCard(
    s.title,
    s.lines.map((text) => el("p", "k-read", { text })),
    [el("div", "home-card-acts", {}, button("gold", [s.go.words], s.go.act), button("wood", ["Close"], s.close))],
  );
}

/** The signpost's card on the page: one at a time, put away by Close, by Escape, or by its button. */
const page: { card: ReturnType<typeof offerOnPage<Signpost & { readonly close: () => void }>> | null } = {
  card: null,
};
const up: { layered: (() => void) | null } = { layered: null };

/** Puts the signpost's card away. */
export function closeSignpost(): void {
  up.layered?.();
  up.layered = null;
  page.card?.draw(null);
}

/** Opens the signpost's card with what it says now. */
export function openSignpost(s: Signpost): void {
  page.card ??= offerOnPage(signpostCard);
  const card = page.card;
  const act = (): void => {
    closeSignpost();
    s.go.act();
  };
  card.draw({ ...s, go: { words: s.go.words, act }, close: closeSignpost });
  up.layered ??= layer(card.at, closeSignpost);
}
