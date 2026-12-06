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
    // It sends to the depot, which an outpost has none of: what an outpost makes goes home by cart.
    refusal: (_k, y) => (y.home === null ? null : "An outpost has no depot for a cart stop to send to"),
    sides: everySide,
    wants: sold,
    room: always,
    give: sell,
    condition: () => as("giving"),
    words: () => ({ line: "Sends every item that reaches it to the depot." }),
  },
});
