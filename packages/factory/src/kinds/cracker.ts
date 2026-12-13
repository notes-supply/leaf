/**
 * The cracker, two tiles by two (tier 6): a machine, as a bench is (`BIG_MAKER`), that makes 1 creosote
 * from 2 pitch or 1 spirit from 2 creosote, told which on its card or by what it is fed. It takes its
 * parts in on every edge but its outlet, and sends what it makes out of the left tile
 * of its front.
 */
import { BIG_MAKER } from "./big.ts";
import { kind } from "./kind.ts";
import { front, machinePorts } from "./ports.ts";

export const cracker = kind({
  name: "cracker",
  info: {
    name: "Cracker",
    cost: 3000,
    draw: 30,
    gives: 0,
    what: "Makes 1 creosote from 2 pitch, or 1 spirit from 2 creosote.",
  },
  graded: true,
  holds: true,
  size: [2, 2],
  ports: machinePorts(2, 2, [{ at: front(2, 0), sends: "out" }]),
  rules: BIG_MAKER,
});
