import { catalogOf, countOn, isComponentId, kindsOn, type RackItem, type RunView } from "@sequoia-leaf/raid";

export interface Stack {
  readonly item: RackItem;
  readonly count: number;
}

export function stacksOf(run: Pick<RunView, "rack" | "era">): { parts: Stack[]; rest: Stack[] } {
  const tile = (item: RackItem): Stack => ({ item, count: countOn(run.rack, item) });
  return {
    parts: catalogOf(run).ids.components.map(tile),
    rest: kindsOn(run.rack)
      .filter((item) => !isComponentId(item))
      .map(tile),
  };
}

export function tilesOf(run: Pick<RunView, "rack" | "era">): Stack[] {
  const { parts, rest } = stacksOf(run);
  return [...parts, ...rest];
}

export const countWord = (count: number): string => (count > 1 ? `×${count}` : "");
