/**
 * What a roll's video is made of, decided before anything is drawn. Nearly every picture in it is the same for
 * everyone who pulls the same things, so it is cut into clips that are each drawn and encoded once and kept:
 *
 * - the tell, which shows the pool and a light for each prize in its rarity's colour, so it depends on the pool and
 *   the rarities in order; the prizes are shown commonest first (the best last), which makes that order a count of
 *   each rarity and the same for many rolls;
 * - one reveal for each prize, which depends on the prize and what it says of it (New, or how many the player has);
 * - and the card, which shows what this roll gave, so it is drawn for each roll, as one picture held.
 */
import type { PullsNote } from "@sequoia-leaf/pulls";
import { RARITIES, type Rarity } from "@sequoia-leaf/pulls";
import { type BannerPerson, facesOn, type Named, personOf } from "@sequoia-leaf/pulls/wire.ts";
import type { Era } from "@sequoia-leaf/raid/content/releases.ts";

export const FPS = 30;
/** The size every clip's pictures are drawn at: the encoder doubles it, every pixel a square of four. */
export const W = 640;
export const H = 360;
/** How long the card is held at the end, in seconds. */
export const CARD_HOLD = 3.5;

const RANK: readonly Rarity[] = Object.keys(RARITIES).filter((r): r is Rarity => Object.hasOwn(RARITIES, r));

/** The prizes in the order the video shows them: commonest first, and those alike in the order they were drawn. */
export const shownOrder = (notes: readonly PullsNote[]): PullsNote[] =>
  notes
    .map((note, k) => ({ note, k }))
    .toSorted((a, b) => RANK.indexOf(a.note.rarity) - RANK.indexOf(b.note.rarity) || a.k - b.k)
    .map(({ note }) => note);

/** Who stands for a pool's banner on its field, and for its headliner prize: a member by id, or nobody. */
export interface Pooled {
  readonly pool: string;
  readonly people: readonly BannerPerson[];
  readonly skins: Readonly<Record<string, string>>;
  readonly era: Era;
}

export const drawnAs = (who: Named | null, skins: Pooled["skins"]): string =>
  who === null ? "" : `${who.id}/${Bun.hash(`${who.name} ${skins[who.id] ?? ""}`).toString(36)}`;

/** A clip of a roll's video: what it is (its key, which names its file), and which prize, for a reveal. */
export type Clip =
  | { readonly kind: "tell"; readonly key: string }
  | { readonly kind: "reveal"; readonly key: string; readonly note: PullsNote; readonly have: string }
  | { readonly kind: "card" };

/** What a prize's reveal says of how many the player has, as the page says it (`revealOf`). */
export const haveOf = (note: PullsNote): string => (note.have > 1 ? `have ${note.have}` : "new");

/**
 * The clips of a roll's video in order, for drawings of version `art`: the tell, a reveal for each prize in the order
 * shown, and the card. Two rolls that would show the same pictures in a clip name it with the same key.
 */
export function clipsOf(roll: Pooled & { readonly notes: readonly PullsNote[] }, art: string): Clip[] {
  const notes = shownOrder(roll.notes);
  const people = facesOn(roll.pool, [], roll.people).map((who) => drawnAs(who, roll.skins));
  return [
    {
      kind: "tell",
      key: `tell|${art}|${roll.era}|${roll.pool}|${people.join("+")}|${notes.map((n) => n.rarity).join(",")}`,
    },
    ...notes.map((note): Clip => {
      const have = haveOf(note);
      const who = drawnAs(personOf(note.prize, roll.people), roll.skins);
      return {
        kind: "reveal",
        key: `reveal|${art}|${roll.era}|${note.prize}|${who}|${note.rarity}|${have}`,
        note,
        have,
      };
    }),
    { kind: "card" },
  ];
}

/** A kept clip's (or picture's) file name: its key, hashed, so any key is a short safe name. */
export const fileOf = (key: string, kind: "mp4" | "png" = "mp4"): string =>
  `${new Bun.CryptoHasher("sha256").update(key).digest("hex").slice(0, 32)}.${kind}`;
