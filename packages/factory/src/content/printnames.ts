/**
 * What a blueprint may be called (`printname.ts`): at most `most` characters once cleaned, each with
 * at most `marks` accents or other marks on it and at most `parts` code points in all (the longest
 * emoji, two people kissing with their skin tones, is 10); and what it is called until its owner
 * names it: `word` and the number of its place, counted from 1 ("Blueprint 3").
 *
 * 24, as measured on a phone 375 pixels wide: the field shows all 24 in one line, and the line over
 * the dock with the blueprint in hand says them and its price in two ("Glass line for the shelf, 51
 * Coins: tap where it goes."). A place in the list shows about 16 in the game's font, cut short with
 * an ellipsis, and the whole name in its tip.
 */
export const PRINT_NAMES = { most: 24, marks: 6, parts: 12, word: "Blueprint" } as const;
