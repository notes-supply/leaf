export type Signal = "acorn" | "merged" | "fought" | "counted";

const heard = new Map<Signal, ((n: number) => void)[]>();

export function onSignal(name: Signal, fn: (n: number) => void): void {
  const list = heard.get(name) ?? [];
  list.push(fn);
  heard.set(name, list);
}
export function signal(name: Signal, n = 0): void {
  for (const fn of heard.get(name) ?? []) fn(n);
}
