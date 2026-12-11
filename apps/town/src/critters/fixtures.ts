/** What the tests of this screen share: Leaf's rules run by hand, as Leaf runs them. */
import { CRITTERS, newState, type State } from "@sequoia-leaf/critters";

export const HOUR = 3_600_000;
const OTHER = "7e570000-0000-4000-8000-000000000002";

export const ctx = (now: number, seed = 7) => ({
  now,
  player: { id: "7e570000-0000-4000-8000-000000000001", guest: false },
  seed,
  room: 0,
  awards: [],
  postcards: {},
});

export function done(state: State, command: unknown, now: number) {
  const read = CRITTERS.command(command);
  if (read === null) throw new Error("not a command");
  const answer = CRITTERS.apply(state, read, ctx(now));
  if ("refused" in answer) throw new Error(answer.refused);
  return answer;
}

/** A player with a party of three, who has just fought the party Leaf kept of another. */
export function matched(kind: "match" | "spar") {
  const first = done(newState(ctx(0)), { do: "start", species: "tump" }, 1).state;
  const three: State = {
    ...first,
    hollow: [
      ...first.hollow,
      ...["smudge", "hush"].map((species, i) => ({
        n: i + 2,
        species,
        moonlit: i === 1,
        xp: 0,
        met: { at: 1, place: "guild-lanes", by: ctx(0).player.id, n: i + 2 },
      })),
    ],
    party: [1, 2, 3],
  };
  const theirs = ["coo", "bandit", "bumble"].map((species, i) => ({
    species,
    form: species,
    level: 4 + i * 9,
    moonlit: i === 0,
  }));
  const read = CRITTERS.command(kind === "match" ? { do: "match" } : { do: "spar", with: OTHER });
  if (read === null) throw new Error("not a command");
  const answer = CRITTERS.apply(three, read, {
    ...ctx(HOUR),
    met: { player: OTHER, name: "Birchwood", data: { party: theirs, rating: 1040 }, of: 1 },
  });
  if ("refused" in answer) throw new Error(answer.refused);
  return answer;
}
