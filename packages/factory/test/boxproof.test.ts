/**
 * The box's proof (`boxes.ts`): for three real designs (`boxproof.ts`), what each measured, and one box of
 * each against its block over an hour, both fed without limit as a design is measured: alike, thing for thing.
 */
import { describe, expect, test } from "bun:test";

import * as F from "../src/index.ts";
import { brass, coilsAndBulbs, largest } from "./boxproof.ts";

const HOUR = 36_000;
const counted = (c: F.Counts): Record<string, number> => F.tally(c);

describe("a box against its block over an hour", () => {
  for (const [name, make] of [
    ["brass, tier 3's", brass],
    ["coils and bulbs, tier 5's", coilsAndBulbs],
    ["the largest tier 8 allows", largest],
  ] as const)
    test(
      name,
      () => {
        const d = make();
        const block = F.runBlock(d, HOUR);
        const box = F.runBox(d, HOUR);
        if (typeof block === "string") throw new Error(block);
        if (typeof box === "string") throw new Error(box);
        console.log(
          JSON.stringify({
            name,
            size: [d.w, d.h],
            pieces: d.pieces.length,
            measured: { in: counted(d.made.ins), out: counted(d.made.outs), draw: d.made.draw / F.POWER },
            hour: {
              block: counted(block.outs),
              box: counted(box.outs),
              blockIn: counted(block.ins),
              boxIn: counted(box.ins),
            },
          }),
        );
        expect([counted(box.ins), counted(box.outs)]).toEqual([counted(block.ins), counted(block.outs)]);
        // An hour is a whole number of its spans: as many times what it measured.
        expect(counted(box.outs)).toEqual(
          Object.fromEntries(Object.entries(counted(d.made.outs)).map(([k, v]) => [k, (v * HOUR) / d.made.span])),
        );
      },
      60_000,
    );
});
