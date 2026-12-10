// What a table of species must hold to: `species.test.ts` runs it on the game's, so a broken table never ships.
import { catalogAt } from "@sequoia-leaf/raid/content/catalog.ts";
import { FIGURE_IDS } from "@sequoia-leaf/raid/content/figures.ts";
import { LAST_ERA } from "@sequoia-leaf/raid/content/releases.ts";

import { PLACES } from "./places.ts";
import type { Species } from "./shapes.ts";

const STARTERS = 3;
const FORMS = 3;

const keys = (n: Readonly<Record<string, unknown>> | undefined): string =>
  Object.keys(n ?? {})
    .toSorted()
    .join(" ");

/** Everything wrong with a table of species, in words; none for a table that holds together. */
export function speciesProblems(species: readonly Species[]): string[] {
  const out: string[] = [];
  const raid = catalogAt(LAST_ERA);
  const ids = species.map((s) => s.id);
  const moves = species.map((s) => s.moves);
  for (const s of species) {
    const at = `${s.id}:`;
    if (ids.indexOf(s.id) !== ids.lastIndexOf(s.id)) out.push(`${at} two species have this id`);
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(s.id)) out.push(`${at} an id is lower-case letters, digits and dashes`);
    if (s.lives.length === 0) out.push(`${at} it lives nowhere`);
    if (s.forms.length < 1 || s.forms.length > FORMS)
      out.push(`${at} it has ${s.forms.length} forms, not 1 to ${FORMS}`);
    if (s.forms[0]?.from !== 1) out.push(`${at} its first form is not reached at level 1`);
    if (s.forms.some((f, i) => i > 0 && f.from <= (s.forms[i - 1]?.from ?? 0)))
      out.push(`${at} its forms are not in level order`);
    if (!FIGURE_IDS.some((id) => id === s.moves))
      out.push(`${at} it moves as ${s.moves}, which is no figure of the raid's sets`);
    if (moves.indexOf(s.moves) !== moves.lastIndexOf(s.moves)) out.push(`${at} another species moves as ${s.moves}`);
    const figure = raid.figures[s.moves];
    if (figure && keys(figure.ability?.n) !== keys(s.ability?.n)) {
      out.push(
        `${at} its ability names ${keys(s.ability?.n) || "nothing"}; ${s.moves}'s names ${keys(figure.ability?.n) || "nothing"}`,
      );
    }
  }
  if (species.length === 0) return out;
  const starters = species.filter((s) => s.starter === true).length;
  if (starters !== STARTERS) out.push(`there are ${starters} starters, not ${STARTERS}`);
  for (const p of PLACES) if (!species.some((s) => s.lives.includes(p.habitat))) out.push(`nobody lives in ${p.name}`);
  return out;
}
