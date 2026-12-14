/** Why the Coins of each change a command makes move, as the ledger says (`commands.ts`, `history.ts`). */
export const REASON = {
  till: "Earned in the Works",
  build: "Built in the Works",
  lay: "Belts laid in the Works",
  remove: "Taken away in the Works",
  lower: "Lowered in the Works",
  back: "Paid back in the Works",
  upgrade: "Upgraded in the Works",
  buyPlot: "A plot for the Works",
  fell: "Felled in the Works",
  undo: "Undone in the Works",
  redo: "Redone in the Works",
  outpost: "An outpost for the Works",
  project: "Funded a stage in orbit",
  cart: "A cart for the Works",
  carts: "Carts for the Works",
  sky: "A flight to the Sky Islands",
} as const;

/** What a command pays in beside its own price (`payIn` in `did.ts`): the till, and what research gone with smog is owed. Undo takes neither back. */
export const PAID_IN: ReadonlySet<string> = new Set([REASON.till, REASON.back]);
