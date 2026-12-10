/**
 * The critters' pictures (`packages/critters`), typed as rows of letters in `critters.txt` as the
 * raid's figures are in `figures.txt`: a block for each form of each species (`tump 1`, `tump 2`).
 * They are a figure's art in a figure's letters: one that stands breathes by folding a row, one that
 * flies bobs (`sprites.ts`: `breathe`, `hoverAt`).
 *
 * A moonlit critter is the same rows in other colours (`MOONLIT_PAL`), which are a rule over the
 * colours and never typed: no species has a moonlit picture of its own.
 */
import { INK } from "@sequoia-leaf/kit/palette.ts";

import text from "./critters.txt";
import { FIGURE_PAL } from "./pal.ts";
import { readRows } from "./rows.ts";

/** One form's pictures: a figure's art (`FigureArt`), so whatever bakes a figure's rows bakes these. */
export interface CritterArt {
  readonly rows: readonly string[];
  /** Using its ability (`<species> <form> cast`); without one it rears up. */
  readonly cast?: readonly string[];
  /** A second standing picture (`<species> <form> alt`); without one it breathes by folding a row. */
  readonly alt?: readonly string[];
  /** The row that folds when it breathes in, counted from the top; six tenths down unless said. */
  readonly breath?: number;
  /** Hovers: it bobs rather than breathes. */
  readonly flies?: true;
}

/** What is kept of a form beside its rows. */
const KEPT: Readonly<Record<string, Pick<CritterArt, "breath" | "flies">>> = {
  "hush 3": { flies: true },
  "bumble 1": { flies: true },
  "nip 2": { flies: true },
  "stoop 1": { flies: true },
};

/** Every picture the file has, by the line that names it. */
export const CRITTER_PICTURES: ReadonlyMap<string, readonly string[]> = readRows(text);

/** The pictures of one form of a species (the first is 1): no rows if none is typed. */
export function critterArt(species: string, form: number): CritterArt {
  const named = `${species} ${form}`;
  const cast = CRITTER_PICTURES.get(`${named} cast`);
  const alt = CRITTER_PICTURES.get(`${named} alt`);
  return {
    rows: CRITTER_PICTURES.get(named) ?? [],
    ...(cast ? { cast } : {}),
    ...(alt ? { alt } : {}),
    ...KEPT[named],
  };
}

type RGB = readonly [number, number, number];
const channels = (hex: string): RGB => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixed = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Moonlight, from its shade to its shine: how light a colour is picks its place between them. */
const MOON: readonly RGB[] = ["#27294f", "#4c5f96", "#8faad6", "#d3e6ff"].map(channels);
/** How much of its own colour a moonlit colour keeps. */
const OWN = 0.26;

/**
 * A colour by moonlight. How light it is among the others is kept and its hue all but given up for
 * silver-blue, so a moonlit critter is the same drawing, cool and pale, each tone still apart from
 * the next. Ink stays ink: eyes and edges.
 */
export function moonlit(colour: string): string {
  if (colour === INK) return colour;
  const own = channels(colour);
  const light = ((0.3 * own[0] + 0.59 * own[1] + 0.11 * own[2]) / 255) ** 0.8 * (MOON.length - 1);
  const i = Math.min(MOON.length - 2, Math.floor(light));
  const lit = mixed(MOON[i] ?? own, MOON[i + 1] ?? own, light - i);
  return `#${mixed(lit, own, OWN)
    .map((v) => Math.round(v).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** The letters' colours by moonlight. */
export const MOONLIT_PAL: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FIGURE_PAL).map(([letter, colour]) => [letter, moonlit(colour)]),
);
