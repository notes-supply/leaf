import { outside, type Store } from "./net.ts";

export type Shelf = "browser" | "tab";

const storeOf = (shelf: Shelf): Store | null => (shelf === "tab" ? outside.tab() : outside.store());

export function keepText(name: string, text: string | null, shelf: Shelf = "browser"): boolean {
  try {
    const store = storeOf(shelf);
    if (!store) return false;
    if (text === null) store.removeItem(name);
    else store.setItem(name, text);
    return true;
  } catch {
    return false;
  }
}

export function keptText(name: string, shelf: Shelf = "browser"): string | null {
  try {
    return storeOf(shelf)?.getItem(name) ?? null;
  } catch {
    return null;
  }
}
