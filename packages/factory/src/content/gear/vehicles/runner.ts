import { drive, good } from "../kind.ts";

/** A light bike with an exposed cell pack. It turns inside the larger
 * vehicles and leaves them on the highway, but wants a surfaced trail. */
export const runner = good(
  "runner",
  {
    order: 44,
    name: "Line runner",
    many: "Line runners",
    detail: "A narrow electric bike. Fast on roads, nimble through alleys, slow in the brush.",
    bench: "garage",
    sample: "swift",
    step: 5,
    study: { tier: 9, cost: { steelfolio: 9200 }, needs: ["steel", "cells", "girders", "workshop", "turbines"] },
    make: { by: "workshop", ticks: 80, from: { steel: 2, cell: 1, cable: 1 } },
  },
  drive([".....^^..", "......^Y.", "ssSSWW^..", ".WWs.WSs.", "hshW^shsh", "ISI...ISI"], {
    words: { fit: "Connect the cells", ready: "Hear that hum? That’s the hub motor. How about a coat of paint?" },
    motion: {
      road: 529,
      field: 205,
      rough: 104,
      reverse: 67,
      acceleration: 585,
      roll: 545,
      brake: 1130,
      wheelbase: 16,
      width: 5,
      steering: 0.87,
      yaw: 5.9,
    },
    engine: { idle: 118, rev: 376, gain: 0.026, wave: "sine" },
    body: {
      seatHeight: 7,
      shadow: [17, 6],
      tracks: 1,
      colour: "W",
      shape({ box, paint, tyre, pipe, steel, seat, head, tail, stripe }) {
        for (const hub of [-11, 11]) {
          for (let u = -6; u <= 6; u++)
            for (let v = -6; v <= 6; v++) {
              const r = u * u + v * v;
              if (r > 38) continue;
              if (r < 17 && r > 8 && u && v) continue;
              box(hub + u, -2, v + 6, 1, 5, 1, r < 5 ? steel : r < 17 ? pipe : tyre);
            }
          box(hub - 4, -3, 12, 9, 7, 1, paint);
          box(hub - 2, -3, 13, 5, 7, 1, paint);
        }
        box(-8, -3, 5, 16, 7, 3, pipe);
        box(-7, -3, 8, 13, 7, 3, paint);
        box(-6, -3, 11, 8, 7, 2, seat);
        box(-13, -3, 12, 8, 7, 2, paint);
        box(-14, -2, 12, 1, 5, 2, tail);
        box(2, -4, 10, 6, 9, 4, paint);
        box(3, -1, 14, 4, 3, 1, stripe);
        for (const side of [-1, 1]) {
          for (let n = 0; n < 9; n++) {
            box(11 - (n >> 1), side * 3, 6 + n, 2, 1, 1, steel);
            box(-12 + n, side * 3, 6 + (n >> 1), 2, 1, 1, pipe);
          }
          box(-3, 4 * side, 5, 7, 1, 5, pipe);
          for (let x = -2; x < 4; x += 2) box(x, 4 * side, 6, 1, 1, 3, steel);
          box(-8, side * 4, 10, 6, 1, 1, stripe);
          box(-1, side * 5, 5, 3, 1, 1, steel);
          box(5, side * 5, 16, 3, 2, 1, tyre);
        }
        box(7, -1, 12, 1, 3, 5, pipe);
        box(6, -6, 16, 1, 13, 1, steel);
        box(8, -2, 13, 3, 5, 4, paint);
        box(11, -1, 14, 1, 3, 2, head);
      },
    },
  }),
);
