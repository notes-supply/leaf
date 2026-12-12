import {
  browserOf,
  type Page,
  PAGE_ERROR_MESSAGE,
  PAGE_ERRORS_PATH,
  type PageError,
} from "@sequoia-leaf/core/page-errors.ts";

import { Scope, TAKEN } from "./scope.ts";

export const SETTLE_MS = 2000;
export const UPDATING = "Leaf is updating. Reload in a moment.";
export const TRIED = "guard.tried.";
const KEPT = 8;

export interface GuardWorld {
  readonly page: Page | null;
  readonly version: string;
  readonly build?: string;
  readonly path: string;
  readonly agent: string;
  readonly settleMs?: number;
  readonly events: EventTarget;
  tab(): Pick<Storage, "getItem" | "setItem"> | null;
  assetOf(target: EventTarget | null): string | null;
  assets(): readonly string[];
  unloaded(): readonly string[];
  hide(): void;
  show(line: string): void;
  refetch(url: string): Promise<unknown>;
  reload(): void;
  send(path: string, init: RequestInit): Promise<unknown>;
}

/**
 * Whether a file is the page's own: one from where the page itself came. A script something else put in the page (a
 * proxy's beacon, an extension's) is not, and its failing to load says nothing of a deploy.
 */
export const ownFile = (url: string, origin: string): boolean => url.startsWith(`${origin}/`);

export function buildOf(assets: readonly string[]): string {
  return assets
    .map((url) => url.split(/[?#]/, 1)[0]?.split("/").pop() ?? "")
    .toSorted()
    .join(" ");
}

export function firstTry(tab: Pick<Storage, "getItem" | "setItem"> | null, path: string, build: string): boolean {
  if (tab === null) return false;
  try {
    const tried = (tab.getItem(TRIED + path) ?? "").split("\n").filter((b) => b !== "");
    if (tried.includes(build)) return false;
    tab.setItem(TRIED + path, [...tried, build].slice(-KEPT).join("\n"));
    return true;
  } catch {
    return false;
  }
}

export function guard(world: GuardWorld): () => void {
  const scope = new Scope();
  const failed = new Set<string>();
  const fail = (url: string): void => {
    if (failed.size === 0) {
      world.hide();
      scope.after(world.settleMs ?? SETTLE_MS, () => void settle());
    }
    failed.add(url);
  };
  const take = (): void => void world.events.dispatchEvent(new Event(TAKEN));
  const settle = async (): Promise<void> => {
    scope.close();
    if (firstTry(world.tab(), world.path, buildOf(world.assets()))) {
      await Promise.allSettled([...failed].map((url) => world.refetch(url)));
      take();
      world.reload();
      return;
    }
    take();
    world.show(UPDATING);
    report(world, [...failed]);
  };
  scope.on(
    world.events,
    "error",
    (e) => {
      const url = world.assetOf(e.target);
      if (url !== null) fail(url);
    },
    { capture: true },
  );
  scope.on(world.events, "load", () => world.unloaded().forEach(fail));
  return () => scope.close();
}

function report(world: GuardWorld, urls: readonly string[]): void {
  if (world.page === null) return;
  const body: PageError = {
    page: world.page,
    kind: "assets",
    version: world.version.slice(0, 64),
    ...(world.build ? { build: world.build } : {}),
    browser: browserOf(world.agent),
    message: `Could not load ${buildOf(urls)}`.slice(0, PAGE_ERROR_MESSAGE),
    stack: "",
  };
  void world
    .send(PAGE_ERRORS_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    })
    .catch(() => undefined);
}
