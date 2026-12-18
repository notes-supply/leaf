export * from "./hunts/index.ts";
export type Bench = "tailor" | "clock" | "garage";
export const makers = { tailor: "Ida at Thimble", clock: "Bram at Small Hours", garage: "Winnie at West Gate Garage" };

/** One shared clock in milliseconds. Reach and movement are measured in art pixels. */
export const fighting = {
  grace: 2200,
  invite: 12000,
  inviteReach: 90,
  sparReach: 202,
  ready: 1750,
  spar: 90000,
  roll: 220,
  dodgeRecovery: 240,
  recover: 440,
  respite: 5300,
  heal: 8,
  chain: 940,
  stagger: 1050,
  regather: 6500,
  return: 18000,
  help: 12500,
  preview: 720,
  reward: 4400,
};
