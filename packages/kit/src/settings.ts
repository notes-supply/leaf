import { type EarnedTitle, titleOf } from "@sequoia-leaf/core";

import { keepText, keptText } from "./keep.ts";
import { ask, isRecord } from "./net.ts";
import type { Scope } from "./scope.ts";

export const SETTING_KEYS = {
  volume: "leaf.settings.volume.v1",
  muted: "town.muted",
  quiet: "leaf.settings.quiet.v1",
  keyboard: "leaf.settings.keyboard.v1",
} as const;

export const keysKey = (game: string): string => `leaf.settings.keys.${game}.v1`;

export const LOUDEST = 100;
const QUIET_MOST = 200;
const ID_LONGEST = 64;

export interface Settings {
  readonly volume: number;
  readonly muted: boolean;
  readonly quiet: ReadonlySet<string>;
  readonly keyboard: string | null;
  readonly keys: ReadonlyMap<string, string | null>;
}

export function readVolume(text: string | null): number {
  const n = text === null || text.trim() === "" ? Number.NaN : Number(text);
  return Number.isInteger(n) && n >= 0 && n <= LOUDEST ? n : LOUDEST;
}

export function readQuiet(text: string | null): Set<string> {
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? "[]");
  } catch {
    return new Set();
  }
  if (!Array.isArray(raw)) return new Set();
  const ids = raw.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= ID_LONGEST);
  return new Set(ids.slice(0, QUIET_MOST));
}

const read = (games: Iterable<string>): Settings => ({
  volume: readVolume(keptText(SETTING_KEYS.volume)),
  muted: keptText(SETTING_KEYS.muted) === "1",
  quiet: readQuiet(keptText(SETTING_KEYS.quiet)),
  keyboard: keptText(SETTING_KEYS.keyboard),
  keys: new Map([...games].map((game) => [game, keptText(keysKey(game))])),
});

const same = (a: Settings, b: Settings): boolean =>
  a.volume === b.volume &&
  a.muted === b.muted &&
  a.keyboard === b.keyboard &&
  a.quiet.size === b.quiet.size &&
  [...a.quiet].every((id) => b.quiet.has(id)) &&
  a.keys.size === b.keys.size &&
  [...a.keys].every(([game, text]) => b.keys.get(game) === text);

class Store {
  readonly #games = new Set<string>();
  #now: Settings = read(this.#games);
  readonly #listeners = new Set<(now: Settings) => void>();

  get now(): Settings {
    return this.#now;
  }

  setVolume(volume: number): void {
    const v = Math.round(Math.min(LOUDEST, Math.max(0, Number.isFinite(volume) ? volume : LOUDEST)));
    if (v === this.#now.volume) return;
    this.#set({ ...this.#now, volume: v });
    keepText(SETTING_KEYS.volume, String(v));
  }

  setMuted(muted: boolean): void {
    if (muted === this.#now.muted) return;
    this.#set({ ...this.#now, muted });
    keepText(SETTING_KEYS.muted, muted ? "1" : "0");
  }

  setKeyboard(id: string): void {
    if (id === this.#now.keyboard) return;
    this.#set({ ...this.#now, keyboard: id });
    keepText(SETTING_KEYS.keyboard, id);
  }

  keysOf(game: string): string | null {
    if (!this.#games.has(game)) {
      this.#games.add(game);
      this.#now = { ...this.#now, keys: new Map([...this.#now.keys, [game, keptText(keysKey(game))]]) };
    }
    return this.#now.keys.get(game) ?? null;
  }

  setKeys(game: string, text: string | null): void {
    this.keysOf(game);
    if (this.#now.keys.get(game) === text) return;
    this.#set({ ...this.#now, keys: new Map([...this.#now.keys, [game, text]]) });
    keepText(keysKey(game), text);
  }

  setHeard(id: string, heard: boolean): void {
    this.setHeardAll([id], heard);
  }

  setHeardAll(ids: readonly string[], heard: boolean): void {
    const quiet = new Set(this.#now.quiet);
    for (const id of ids) {
      if (id.length === 0 || id.length > ID_LONGEST) continue;
      if (heard) quiet.delete(id);
      else quiet.add(id);
    }
    if (quiet.size === this.#now.quiet.size && [...quiet].every((id) => this.#now.quiet.has(id))) return;
    this.#set({ ...this.#now, quiet });
    keepText(SETTING_KEYS.quiet, quiet.size === 0 ? null : JSON.stringify([...quiet].toSorted()));
  }

  listen(fn: (now: Settings) => void): () => void {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  }

  follow(scope: Scope): void {
    const keys: ReadonlySet<string> = new Set(Object.values(SETTING_KEYS));
    scope.on(window, "storage", (e) => {
      const key = e instanceof StorageEvent ? e.key : null;
      if (key === null || keys.has(key) || [...this.#games].some((game) => keysKey(game) === key)) this.reread();
    });
    scope.on(window, "pageshow", () => {
      this.reread();
    });
  }

  reread(): void {
    const next = read(this.#games);
    if (!same(next, this.#now)) this.#set(next);
  }

  #set(next: Settings): void {
    this.#now = next;
    for (const fn of this.#listeners) fn(next);
  }
}

export const settings = new Store();

// A title is kept by Leaf. Read again when Account opens, including any title earned since the page opened.
type TitleId = EarnedTitle["id"];
interface Titles {
  readonly held: readonly TitleId[];
  readonly worn: TitleId | null;
}

export function readTitles(body: unknown): Titles | null {
  if (!isRecord(body) || !Array.isArray(body.held)) return null;
  const held = body.held.filter((id): id is TitleId => titleOf(id) !== undefined);
  const worn = titleOf(body.worn)?.id ?? null;
  return { held, worn };
}

export async function titles(): Promise<Titles | null> {
  const a = await ask("/v1/game/me/titles");
  return a.status === 200 ? readTitles(a.body) : null;
}

export async function wearTitle(id: TitleId | null): Promise<Titles | null> {
  const a =
    id === null
      ? await ask("/v1/game/me/title", { method: "DELETE" })
      : await ask(`/v1/game/me/title/${encodeURIComponent(id)}`, { method: "PUT" });
  return a.status === 200 ? readTitles(a.body) : null;
}

const listeners = new Set<() => void>();
export function onTitlesChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function titlesChanged(): void {
  for (const fn of listeners) fn();
}
