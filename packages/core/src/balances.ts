export const PURSE_HEADER = "Leaf-Purse";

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
