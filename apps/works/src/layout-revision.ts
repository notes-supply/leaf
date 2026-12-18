import { type Command, play, type Yard } from "@sequoia-leaf/factory";

const collections = new WeakMap<Yard, number>();

export const layoutRevision = (y: Yard): number => y.rev - (collections.get(y.home ?? y) ?? 0);

export function playCopy(home: Yard, command: Command, purse?: number) {
  const done = play(home, command, purse);
  if (command.do === "collect" && !("refused" in done)) collections.set(home, (collections.get(home) ?? 0) + 1);
  return done;
}
