/**
 * Guild Town's gate out to the country (`docs/COUNTRY.md` 11), in the ferns along the bottom, where the
 * garden path leaves the town: on the capital's square it is the hall's door, which faces south, so
 * the way out goes south here too. The town has it only while the country is open: the page adds
 * this area as it opens (`grow`, `map.ts`), and with the country shut the town is as it was.
 */

import type { Area, PlaceRow } from "../rows.ts";

/** The gate's place: what it says before you go, where you stand to go out by it, and its prompt. */
export const COUNTRY_PLACE: PlaceRow = {
  id: "country",
  name: "To the country",
  about: "Guild Town's gate. Out on the capital's square, and the land beyond.",
  piece: "country-gate",
  // On the path north of it, clear of its roof: facing it, towards us, the way out.
  stand: { x: 0, y: -56 },
  face: 0,
  prompt: { x: 0, y: -84 },
};

export const COUNTRY_GATE: Area = {
  pieces: [{ id: "country-gate", kind: "country-gate", x: 184, y: 350 }],
  places: [COUNTRY_PLACE],
  clearings: [],
  // Down from the garden path, past where somebody stands to go out, and through the gate.
  paths: [{ piece: "country-gate", from: { x: 0, y: -60 }, to: { x: 0, y: 2 }, half: 8 }],
};
