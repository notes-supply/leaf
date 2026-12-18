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
    body: { frame: "open", colour: "r", length: 31, width: 19, lamps: 2, seats: 1 },
    engine: { idle: 52, rev: 139, gain: 0.055 },
  }),
);
