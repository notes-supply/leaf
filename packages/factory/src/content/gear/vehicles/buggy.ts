import { drive, good } from "../kind.ts";

export const buggy = good(
  "buggy",
  {
    order: 38,
    name: "Ridge buggy",
    many: "Ridge buggies",
    detail: "Fit the motor at West Gate Garage, pick a paint and park where you like.",
    bench: "garage",
    sample: "bell",
    step: 5,
    study: { tier: 7, cost: { star: 4800 }, needs: ["ridgepath", "lattices", "sleepers", "workshop", "starfolio"] },
    make: { by: "workshop", ticks: 100, from: { engine: 2, lattice: 1, sleeper: 2 } },
  },
  drive(["..SSSS...", ".sy..y...", "NQy..yNN.", "rrrRRryY.", "hshRRhsh.", "ISI..ISI."], {
    unmarked: true,
    words: { fit: "Fit the engine", ready: "Engine’s in. Pick your paint." },
    motion: {
      road: 416,
      field: 244,
      rough: 150,
      reverse: 105,
      acceleration: 420,
      roll: 610,
      brake: 920,
      wheelbase: 18,
      width: 12,
      steering: 0.72,
      yaw: 4.2,
    },
    body: {
      colour: "r",
      seatHeight: 6,
      shadow: [21, 11],
      tracks: 9,
      shape({ box, paint, tyre, pipe, steel, seat, head, tail, stripe }) {
        // Tub, strapped seat and a vented engine cover. The nose is narrower than the rear.
        box(-15, -7, 4, 30, 15, 3, pipe);
        box(-14, -7, 7, 10, 15, 4, paint);
        for (let i = 0; i < 4; i++) box(-12, -5 + 3 * i, 11, 6, 1, 1, pipe);
        box(-5, -5, 7, 10, 11, 1, seat);
        box(-5, -5, 8, 2, 11, 7, seat);
        box(-4, -3, 9, 2, 1, 5, pipe);
        box(-4, 3, 9, 2, 1, 5, pipe);
        box(5, -6, 7, 10, 13, 4, paint);
        box(6, -1, 11, 9, 3, 1, stripe);
        box(15, -3, 6, 1, 7, 4, tyre);
        box(4, -5, 11, 1, 11, 2, pipe);
        for (let y = -2; y <= 2; y += 2) box(16, y, 7, 1, 1, 3, steel);
        for (const s of [-1, 1]) {
          // Wide tyres, inset alloy hubs, fenders and a running board.
          for (const hub of [-11, 11]) {
            for (let x = -5; x <= 5; x++)
              for (let z = -5; z <= 5; z++) {
                const d = x * x + z * z;
                if (d > 29) continue;
                box(hub + x, s * 10 - 2, z + 5, 1, 5, 1, tyre);
                if (d < 10) box(hub + x, s * 13, z + 5, 1, 1, 1, d < 3 ? steel : pipe);
              }
            box(hub - 5, s * 9 - 2, 11, 11, 5, 1, paint);
            box(hub - 3, s * 9 - 2, 12, 7, 5, 1, paint);
            box(hub - 4, s * 11, 10, 9, 1, 1, pipe);
          }
          box(-6, s * 7 - 1, 6, 13, 3, 3, paint);
          box(-5, s * 8, 9, 11, 1, 1, steel);
          box(-5, s * 9, 4, 11, 1, 1, pipe);
          box(-2, s * 8, 7, 4, 1, 1, stripe);
          // Roll hoop and rear braces.
          box(-6, s * 6 - 1, 10, 2, 2, 12, pipe);
          for (let i = 0; i < 9; i++) box(-13 + i, s * 6, 12 + i, 2, 1, 2, pipe);
          box(-6, s * 6 - 1, 19, 2, 2, 3, steel);
          box(15, s * 5 - 1, 8, 2, 3, 3, pipe);
          box(16, s * 5 - 1, 9, 2, 3, 2, head);
          box(-15, s * 5 - 1, 8, 2, 3, 2, tail);
          box(13, s * 4, 4, 6, 2, 2, pipe);
        }
        box(-6, -6, 21, 2, 13, 2, pipe);
        box(-6, -5, 22, 2, 11, 1, steel);
        box(18, -7, 5, 2, 15, 1, steel);
        box(-18, -7, 5, 2, 15, 1, pipe);
        // A spare rides upright on the back.
        for (let y = -5; y <= 5; y++)
          for (let z = -5; z <= 5; z++) {
            const d = y * y + z * z;
            if (d <= 26) box(-18, y, 11 + z, 4, 1, 1, d < 9 ? (d < 2 ? steel : pipe) : tyre);
          }
      },
    },
    engine: { idle: 52, rev: 139, gain: 0.055, wave: "triangle" },
  }),
);
