// Of two words from Leaf, the purse keeps the newer (the higher version) and nothing else, so an answer that comes late never takes the purse back.
import { type Balances, type LeafFor, mayBuy } from "@sequoia-leaf/core";

export interface Purse {
  leaf: number;
  coins: number;
}
export type Currency = keyof Purse;

const watchers = new Set<(p: Purse, why: string) => void>();
let word: Balances | null = null;
const owed = new Map<string, number>();
let guest = false;
let spending = false;

export function balance(): Readonly<Purse> {
  let coins = word?.coins ?? 0;
  for (const n of owed.values()) coins += n;
  return { leaf: word?.leaf ?? 0, coins: Math.max(0, coins) };
}

function tell(why: string): void {
  const p = balance();
  for (const fn of watchers) fn(p, why);
}

export function watch(fn: (p: Readonly<Purse>, why: string) => void): () => void {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export const said = (): Balances | null => word;

const newer = (b: Balances): boolean => word === null || b.version > word.version;

export function fromLeaf(b: Balances): boolean {
  if (!newer(b)) return false;
  word = b;
  tell("Leaf");
  return true;
}

export function settle(ids: readonly string[], b: Balances | null): void {
  let changed = false;
  for (const id of ids) changed = owed.delete(id) || changed;
  if (b !== null && newer(b)) {
    word = b;
    changed = true;
  }
  if (changed) tell("Leaf");
}

export function owe(id: string, coins: number): void {
  if (coins === 0 || word === null) return;
  owed.set(id, coins);
  tell("on its way");
}

export function asGuest(): void {
  guest = true;
}

export const onLeaf = (): boolean => word !== null;

export function leafSpending(on: boolean): void {
  spending = on;
}

export const leafOpen = (): boolean => spending;

export const leafFor = (forWhom: LeafFor): boolean => mayBuy(forWhom, guest);

export const LEAF_SHUT = "Leaf spending opens after the play-test.";
export const LEAF_NOT_HERE = "Leaf cannot be spent here yet.";
export const LEAF_MEMBERS = "For guild members.";

export const leafShut = (): string => (spending ? LEAF_NOT_HERE : LEAF_SHUT);

export function forgetLedger(): void {
  word = null;
  owed.clear();
  guest = false;
  spending = false;
}
