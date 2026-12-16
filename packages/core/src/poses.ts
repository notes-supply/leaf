/** Feet and facing on the wire, in the simulation and on the sprite sheet. */
export type Dir = 0 | 1 | 2 | 3;
export const WALK = [0, 1, 0, 2] as const;
export const SIT = 3;
export const POSE = { stand: 0, stepA: 1, stepB: 2, sit: 3, runA: 4, runB: 5, air: 6, breath: 7, blink: 8 } as const;
export const RUN = [POSE.air, POSE.runA, POSE.air, POSE.runB] as const;

export const seedOf = (name: string): number => {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
};
