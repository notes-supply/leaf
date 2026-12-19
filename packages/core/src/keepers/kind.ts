import type { Brush } from "../craft.ts";
import type { Store } from "../places/kind.ts";

export interface Counter extends Brush {
  label(text: string, x: number, y: number, colour: string): void;
  CLAY: readonly [string, string, string, string];
  LILAC: readonly [string, string, string, string, string];
  alpha(value: number): void;
  sparkle(x: number, y: number): void;
  stamp(x: number, y: number, fromX?: number, fromY?: number, width?: number, height?: number): void;
  icon(
    rows: readonly string[],
    x: number,
    y: number,
    options?: { ink?: Readonly<Record<string, string>>; outline?: boolean; zoom?: number },
  ): void;
}

export interface Sounds {
  paper(): void;
  clank(): void;
  pop(): void;
  pluck(note: number): void;
}

export interface Key {
  label: string;
  down?: boolean;
  locked?: boolean;
  cycle?: number;
}

export interface KeeperJob {
  task: string;
  status: string;
  onSheet?: boolean;
  keys: readonly Key[];
  hint?: string;
  solved: boolean;
  night?: boolean;
  paint(g: Counter): void;
  sound(s: Sounds, key: number): void;
}

export interface Trade {
  where: readonly (readonly [Store, number])[];
  invitation: string;
  shop: number;
  at: number;
  name: string;
  sign: string;
  badge: readonly string[];
  words: string;
  thanks: string;
  play(town: number, moves: readonly number[]): KeeperJob | null;
}

export function uses(moves: readonly number[], key: number) {
  let n = 0;
  for (const i of moves) if (i === key) n++;
  return n;
}

export function turn(job: KeeperJob, moves: readonly number[], key: number) {
  const cycle = job.keys[key]?.cycle;
  if (cycle && uses(moves, key) === cycle - 1) return moves.filter((m) => m !== key);
  return [...moves, key];
}

export function follow(town: number, keys: readonly string[], pattern: readonly number[], moves: readonly number[]) {
  const want = pattern.map((i) => (i + town) % keys.length);
  if (moves.some((m, i) => want[i] !== m)) return null;
  const done = moves.length;
  return {
    want,
    done,
    progress: {
      keys: keys.map((label) => ({ label })),
      solved: done === want.length,
      status: want.map((m, i) => (i < done ? "·" : keys[m])).join("  "),
      hint: `Next up is ${keys[want[done] ?? 0]}.`,
    },
  };
}
