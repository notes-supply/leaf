// Leaf's word rides beside the body as JSON `Balances`, so the body stays as it was: the mod reads it.
export const PURSE_HEADER = "Leaf-Purse";

// A player's Coins and Leaf as one moment of Leaf's ledgers had them, and that moment's `version`, which grows with every entry to either ledger and never goes back: of two, the one with the higher version is the newer.
export interface Balances {
  readonly coins: number;
  readonly leaf: number;
  readonly version: number;
}

const whole = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function readBalances(v: unknown): Balances | null {
  if (typeof v !== "object" || v === null || !("coins" in v) || !("leaf" in v) || !("version" in v)) return null;
  const { coins, leaf, version } = v;
  return whole(coins) && whole(leaf) && whole(version) ? { coins, leaf, version } : null;
}
