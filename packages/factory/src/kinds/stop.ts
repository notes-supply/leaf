/** The cart stop: takes items in from any side, and each has reached the depot at once. A yard may stand as many as it has unlocked. */
import { kind } from "./kind.ts";
import { everySide } from "./line.ts";
import { as } from "./say.ts";
import { always, sell, sold } from "./sink.ts";

export const stop = kind({
  name: "stop",
  info: {
    name: "Cart stop",
    cost: 150,
    draw: 0,
    gives: 0,
    what: "Takes items in from any side, but slag. Each counts as having reached the depot.",
  },
  most: "stops",
  owns: ["stops"],
  sinks: true,
  rules: {
    // A floor belongs to its outside yard. Only home has a depot, including its active clearing.
    refusal: (_k, y) =>
      (y.inside?.yard ?? y).home === null ? null : "An outpost has no depot for a cart stop to send to",
    sides: everySide,
    wants: sold,
    room: always,
    give: (k, y, i, n) => {
      const f = y.inside;
      sell(k, f?.yard ?? y, i, n);
      if (f?.meter) k.crossed(f.meter, y.tick, "depot", false, n);
    },
    condition: () => as("giving"),
    words: () => ({ line: "Sends every item that reaches it to the depot." }),
  },
});
