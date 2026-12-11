/**
 * The critters' pictures (`packages/critters`), typed as rows of letters in `critters.txt` as the
 * raid's figures are in `figures.txt`: a block for each form of each species (`tump 1`, `tump 2`).
 * They are a figure's art in a figure's letters: one that stands breathes by folding a row, one that
 * flies bobs (`sprites.ts`: `breathe`, `hoverAt`).
 *
 * A moonlit critter is the same rows by moonlight (`moonlitArt`, `MOONLIT_PAL`): a rule over the rows and
 * the colours, never typed, so no species has a moonlit picture of its own.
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
  "stoop 2": { flies: true },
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
const hex = (rgb: RGB): string => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/**
 * Moonlight's colours, each from its shade to its shine. A critter's coat takes the night's blue. What
 * marks it out keeps a colour of its own, pale and bright: its greens turn to frost, its embers and
 * golds to a pale flame, its pinks and violets to lilac, its blues to pool-light.
 */
const NIGHT = ["#2c2f7a", "#5a63d6", "#98a8ff", "#dfe6ff"].map(channels);
const FROST = ["#2f9c8a", "#7fe0c6", "#e4fff6"].map(channels);
const FLAME = ["#58c4ff", "#a8e8ff", "#f4fdff"].map(channels);
const LILAC = ["#8a5fe0", "#cfa6ff", "#f5e8ff"].map(channels);
const POOL = ["#1f9fd6", "#6fdcff", "#d2f8ff"].map(channels);
/** The moon on its top edge, and in its eyes. */
const RIM = "#f6fbff";
const SHINE = "#fff0a0";

/** Which of moonlight's colours a colour takes, by its hue; a dull or dark one is coat. */
function lightOf([r, g, b]: RGB): readonly RGB[] {
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const strong = most === 0 ? 0 : (most - least) / most;
  if (strong < 0.3) return NIGHT;
  const turn =
    most === r
      ? ((g - b) / (most - least)) % 6
      : most === g
        ? (b - r) / (most - least) + 2
        : (r - g) / (most - least) + 4;
  const hue = (turn * 60 + 360) % 360;
  if (hue >= 70 && hue < 170) return FROST;
  if (hue >= 170 && hue < 262) return POOL;
  if (hue >= 262 && hue < 345) return strong >= 0.35 ? LILAC : NIGHT;
  return strong >= 0.4 && most >= 204 ? FLAME : NIGHT;
}

/**
 * A colour by moonlight: how light it is among the others picks its place from shade to shine, in the
 * light its hue takes. Ink stays ink, for the edge.
 */
export function moonlit(colour: string): string {
  if (colour === INK) return colour;
  const own = channels(colour);
  const ramp = lightOf(own);
  const at = ((0.3 * own[0] + 0.59 * own[1] + 0.11 * own[2]) / 255) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(at));
  const [a = own, b = own] = [ramp[i], ramp[i + 1]];
  const between = (c: 0 | 1 | 2): number => a[c] + (b[c] - a[c]) * (at - i);
  return hex([between(0), between(1), between(2)]);
}

/** Two letters no picture is typed in: the moon on a top edge, and in an eye. */
const RIM_LETTER = "^";
const SHINE_LETTER = "*";

/** The letters' colours by moonlight, with the two letters `moonlitArt` types in. */
export const MOONLIT_PAL: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(FIGURE_PAL).map(([letter, colour]) => [letter, moonlit(colour)])),
  [RIM_LETTER]: RIM,
  [SHINE_LETTER]: SHINE,
};

/** Rows by moonlight: whatever has nothing above it catches the moon, and every eye (ink, inside a picture) shines. */
const moonlitRows = (rows: readonly string[]): string[] =>
  rows.map((row, y) =>
    row
      .split("")
      .map((letter, x) =>
        letter === "." ? "." : letter === "k" ? SHINE_LETTER : (rows[y - 1]?.[x] ?? ".") === "." ? RIM_LETTER : letter,
      )
      .join(""),
  );

/** A form's pictures by moonlight, to be baked in `MOONLIT_PAL`. */
export const moonlitArt = (art: CritterArt): CritterArt => ({
  ...art,
  rows: moonlitRows(art.rows),
  ...(art.cast ? { cast: moonlitRows(art.cast) } : {}),
  ...(art.alt ? { alt: moonlitRows(art.alt) } : {}),
});
