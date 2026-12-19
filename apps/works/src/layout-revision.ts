import { type Command, play, type Yard } from "@sequoia-leaf/factory";

const nonLayoutEdits = new WeakMap<Yard, number>();

export const layoutRevision = (y: Yard): number => y.rev - (nonLayoutEdits.get(y.home ?? y) ?? 0);

export function playCopy(home: Yard, command: Command, purse?: number) {
  const done = play(home, command, purse);
  if (!("refused" in done) && (command.do === "collect" || command.do === "study" || command.do === "unstudy"))
    nonLayoutEdits.set(home, (nonLayoutEdits.get(home) ?? 0) + 1);
  return done;
}
