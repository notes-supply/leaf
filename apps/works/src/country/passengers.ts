import { CRAB_A, CRAB_B } from "@sequoia-leaf/kit/crab.ts";

/** The town pays for letters. Changing who rides with them must leave every paid run
 * and the stamp book alone. Number 7 asks for the last ride out of the capital. */
export const PASSENGERS = {
  name: "Crab",
  steps: [CRAB_A, CRAB_B],
  letters: [
    { number: 1, words: "I put the stamp on my shell. Is that all right?" },
    { number: 2, words: "I need a receipt for the receipt." },
    { number: 3, words: "The tide took my return address." },
    { number: 4, words: "My pen pal writes in Catonese." },
    { number: 5, words: "Which way is sideways on a hill?" },
    { number: 6, words: "The council wants a head count. Count me twice." },
    { number: 8, words: "You can see me?" },
    { number: 9, words: "I have a permit for both claws." },
    { number: 7, words: "Ring all 3 boxes and see who comes out." },
  ],
} as const;

export const POST_NAME = `${PASSENGERS.name} Post`;

export function postPassenger(from: number, n: number): { readonly number?: number; readonly words: string } {
  const { letters } = PASSENGERS;
  return letters[(from + n - 1) % letters.length] ?? letters[0];
}
