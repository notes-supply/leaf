import { heldAgain } from "./keys.ts";
import { settings } from "./settings.ts";

type CharOf<S extends string> = S extends `${infer C}${infer Rest}` ? C | CharOf<Rest> : never;
type Letter = CharOf<"ABCDEFGHIJKLMNOPQRSTUVWXYZ">;
type Digit = CharOf<"0123456789">;

const WORDS = {
  Escape: "Esc",
  Enter: "Enter",
  Space: "Space",
  Tab: "Tab",
  Delete: "Del",
  Backspace: "Backspace",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  NumpadAdd: "Num +",
  NumpadSubtract: "Num -",
} as const;
type Worded = keyof typeof WORDS;
const isWorded = (code: string): code is Worded => Object.hasOwn(WORDS, code);

const ROWS = [
  ["Backquote", "Minus", "Equal"],
  ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight"],
  ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Backslash"],
  ["IntlBackslash", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash"],
] as const;
type Printed = (typeof ROWS)[number][number];

export type Place = Printed | `Digit${Digit}` | Worded;

export type Bind = Place | `Shift+${Place}` | `Ctrl+${"" | "Shift+"}${Lowercase<Letter>}`;

const PRINTED: readonly Printed[] = ROWS.flat();
const PRINTED_SET: ReadonlySet<string> = new Set(PRINTED);
const isPrinted = (code: string): code is Printed => PRINTED_SET.has(code);
const isPlace = (code: string): code is Place => isPrinted(code) || isWorded(code) || /^Digit\d$/.test(code);

export const isBind = (v: unknown): v is Bind =>
  typeof v === "string" && (/^Ctrl\+(?:Shift\+)?[a-z]$/.test(v) || isPlace(v.replace(/^Shift\+/, "")));

export const LAYOUTS = [
  { id: "qwerty", name: "QWERTY", prints: ["`-=", "QWERTYUIOP[]", "ASDFGHJKL;'\\", "<ZXCVBNM,./"] },
  { id: "qwertz", name: "QWERTZ", prints: ["^ß´", "QWERTZUIOPÜ+", "ASDFGHJKLÖÄ#", "<YXCVBNM,.-"] },
  { id: "azerty", name: "AZERTY", prints: ["²)=", "AZERTYUIOP^$", "QSDFGHJKLMù*", "<WXCVBN,;:!"] },
  { id: "dvorak", name: "Dvorak", prints: ["`[]", "',.PYFGCRL/=", "AOEUIDHTNS-\\", "<;QJKXBMWVZ"] },
  { id: "colemak", name: "Colemak", prints: ["`-=", "QWFPGJLUY;[]", "ARSTDHNEIO'\\", "-ZXCVBKM,./"] },
  { id: "colemak-dh", name: "Colemak-DH", prints: ["`-=", "QWFPBJLUY;[]", "ARSTGMNEIO'\\", "ZXCDVZKH,./"] },
  { id: "workman", name: "Workman", prints: ["`-=", "QDRWBJFUP;[]", "ASHTGYNEOI'\\", "<ZXMCVKL,./"] },
] as const;

export type Layout = (typeof LAYOUTS)[number]["id"];

export const layoutOf = (id: string | null): Layout | null => LAYOUTS.find((l) => l.id === id)?.id ?? null;

const PRINTS: ReadonlyMap<Layout, ReadonlyMap<Printed, string>> = new Map(
  LAYOUTS.map((l) => {
    const chars = l.prints.flatMap((row) => row.split(""));
    return [l.id, new Map(PRINTED.map((place, i) => [place, chars[i] ?? ""]))];
  }),
);

const MARKS: Readonly<Record<string, string>> = {
  ",": "Comma",
  ".": "Period",
  "'": "Quote",
  "´": "Accent",
  "`": "Backtick",
  ";": "Semicolon",
  ":": "Colon",
  "#": "Hash",
};

export function nameOf(place: Place, layout: Layout = keyboard.layout): string {
  if (isWorded(place)) return WORDS[place];
  if (!isPrinted(place)) return place.slice("Digit".length);
  const c = PRINTS.get(layout)?.get(place) ?? "";
  return MARKS[c] ?? c;
}

function placeOfBind(bind: Bind): Place | null {
  const place = bind.replace(/^Shift\+/, "");
  return isPlace(place) ? place : null;
}

export const keyed = (title: string, key: string | null): string => (key === null ? title : `${title} (${key})`);

export function bindName(bind: Bind, layout: Layout = keyboard.layout): string {
  const place = placeOfBind(bind);
  if (place === null) return bind.slice(0, -1) + bind.slice(-1).toUpperCase();
  return `${bind.startsWith("Shift+") ? "Shift+" : ""}${nameOf(place, layout)}`;
}

export function placeOf(e: Pick<KeyboardEvent, "code" | "key">): string {
  if (e.code === "NumpadEnter") return "Enter";
  const pad = /^Numpad(\d)$/.exec(e.code)?.[1];
  if (pad === undefined) return e.code;
  if (/^\d$/.test(e.key)) return `Digit${pad}`;
  return e.key.startsWith("Arrow") ? e.key : e.code;
}

const isFixedBind = (bind: Bind): boolean => {
  const place = placeOfBind(bind);
  return place === null || place === "Escape" || place === "Tab";
};

export type Caught =
  | { readonly is: "key"; readonly bind: Bind }
  | { readonly is: "wait" }
  | { readonly is: "keep" }
  | { readonly is: "refused"; readonly name: string };

const MODIFIERS = /^(Shift|Control|Alt|Meta|OS)(Left|Right)$/;

type Held = Pick<KeyboardEvent, "code" | "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">;

function pressedName(e: Held, at: string): string {
  const plain = isPlace(at) ? nameOf(at) : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const held = [e.ctrlKey && "Ctrl", e.metaKey && "⌘", e.altKey && "Alt", e.shiftKey && "Shift"];
  return [...held.filter((m): m is string => typeof m === "string"), plain].join("+");
}

export function caught(e: Held): Caught {
  const at = placeOf(e);
  if (at === "Escape") return { is: "keep" };
  if (MODIFIERS.test(e.code) || e.key === "AltGraph") return { is: "wait" };
  if (!isPlace(at) || at === "Tab" || e.ctrlKey || e.metaKey || e.altKey)
    return { is: "refused", name: pressedName(e, at) };
  return { is: "key", bind: e.shiftKey ? `Shift+${at}` : at };
}

export function layoutOfMap(map: ReadonlyMap<string, string>): Layout | null {
  const fits = (prints: ReadonlyMap<Printed, string>): boolean =>
    [...prints].every(
      ([place, c]) => !place.startsWith("Key") || !/^[A-Z]$/.test(c) || map.get(place)?.toUpperCase() === c,
    );
  return LAYOUTS.find((l) => fits(PRINTS.get(l.id) ?? new Map()))?.id ?? null;
}

const isIterable = (v: unknown): v is Iterable<unknown> =>
  typeof v === "object" && v !== null && typeof Reflect.get(v, Symbol.iterator) === "function";

// What this keyboard prints at each place, where the browser can say (Chromium can, as a map-like; others cannot).
async function browserMap(): Promise<Map<string, string>> {
  const none = new Map<string, string>();
  const board: unknown = typeof navigator === "undefined" ? null : Reflect.get(navigator, "keyboard");
  if (typeof board !== "object" || board === null) return none;
  const ask: unknown = Reflect.get(board, "getLayoutMap");
  if (typeof ask !== "function") return none;
  try {
    const map: unknown = await Reflect.apply(ask, board, []);
    if (!isIterable(map)) return none;
    const pairs = [...map].filter(
      (e): e is [string, string] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string",
    );
    return new Map(pairs);
  } catch {
    return none;
  }
}

class Keyboard {
  #found: Layout | null = null;
  readonly #told = new Set<() => void>();

  get layout(): Layout {
    return this.chosen ?? this.#found ?? "qwerty";
  }

  get chosen(): Layout | null {
    return layoutOf(settings.now.keyboard);
  }

  choose(layout: Layout): void {
    settings.setKeyboard(layout);
  }

  found(layout: Layout | null): void {
    this.#found = layout;
    for (const fn of this.#told) fn();
  }

  listen(fn: () => void): () => void {
    let was = this.layout;
    const check = (): void => {
      if (this.layout === was) return;
      was = this.layout;
      fn();
    };
    this.#told.add(check);
    const stop = settings.listen(check);
    return () => {
      this.#told.delete(check);
      stop();
    };
  }
}

export const keyboard = new Keyboard();
void browserMap().then((map) => keyboard.found(layoutOfMap(map)));

export interface KeyAction {
  readonly shelf: string;
  readonly does: string;
  readonly keys: readonly [Bind, ...Bind[]];
  readonly held?: boolean;
  readonly repeats?: boolean;
  readonly each?: string;
}

export interface Pressed<Id extends string> {
  readonly id: Id;
  readonly nth: number;
  readonly again: boolean;
}

export interface KeyCap {
  readonly nth: number;
  readonly does: string;
  readonly name: string | null;
  readonly fixed: boolean;
}

export interface KeyLine {
  readonly id: string;
  readonly does: string;
  readonly caps: readonly KeyCap[];
  readonly changed: boolean;
}

export interface KeyShelf {
  readonly name: string;
  readonly lines: readonly KeyLine[];
}

export interface Moved {
  readonly bind: Bind;
  readonly from: string;
}

export interface KeyList {
  shelves(): KeyShelf[];
  listen(fn: () => void): () => void;
  readonly changeable: boolean;
  put(id: string, nth: number, bind: Bind): Moved[];
  fits(id: string, bind: Bind): boolean;
  reset(id: string): Moved[];
  resetAll(): void;
}

type Slots = readonly (Bind | null)[];
type Kept = readonly (Bind | null | undefined)[];

const sameSlots = (a: Slots | undefined, b: Slots | undefined): boolean =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((bind, i) => bind === b[i]);

export class Keymap<Id extends string> implements KeyList {
  readonly #game: string | null;
  readonly #actions: Readonly<Record<Id, KeyAction>>;
  readonly #ids: readonly Id[];
  #kept: string | null;
  #slots: ReadonlyMap<Id, Slots> = new Map();
  #for: ReadonlyMap<string, { readonly id: Id; readonly nth: number }> = new Map();
  readonly #told = new Set<() => void>();

  constructor(game: string | null, actions: Readonly<Record<Id, KeyAction>>) {
    this.#game = game;
    this.#actions = actions;
    this.#ids = Object.keys(actions).filter((k): k is Id => Object.hasOwn(actions, k));
    this.#kept = game === null ? null : settings.keysOf(game);
    this.#apply(this.#resolve(this.#parse(this.#kept)));
    if (game !== null)
      settings.listen((now) => {
        this.#heard(now.keys.get(game) ?? null);
      });
  }

  get changeable(): boolean {
    return this.#game !== null;
  }

  #isId(id: string): id is Id {
    return this.#ids.some((known) => known === id);
  }

  #defaults(id: Id): readonly Bind[] {
    return this.#actions[id].keys;
  }

  fixed(id: Id, nth: number): boolean {
    const bind = this.#defaults(id)[nth];
    return this.#game === null || bind === undefined || isFixedBind(bind);
  }

  keysOf(id: Id): Slots {
    return this.#slots.get(id) ?? this.#defaults(id);
  }

  #fit(id: Id, bind: unknown): Bind | null {
    if (!isBind(bind) || isFixedBind(bind)) return null;
    return this.#actions[id].held === true && bind.startsWith("Shift+") ? null : bind;
  }

  fits(id: string, bind: Bind): boolean {
    return this.#isId(id) && this.#fit(id, bind) !== null;
  }

  #parse(text: string | null): Map<Id, Kept> {
    const out = new Map<Id, Kept>();
    if (text === null) return out;
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return out;
    }
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
    for (const id of this.#ids) {
      const kept: unknown = Object.hasOwn(raw, id) ? Reflect.get(raw, id) : undefined;
      const defaults = this.#defaults(id);
      if (!Array.isArray(kept) || kept.length !== defaults.length) continue;
      const slots = defaults.map((_, nth): Bind | null | undefined => {
        const slot: unknown = kept[nth];
        if (this.fixed(id, nth)) return undefined;
        return slot === null ? null : (this.#fit(id, slot) ?? undefined);
      });
      out.set(id, slots);
    }
    return out;
  }

  #resolve(changes: ReadonlyMap<Id, Kept>): Map<Id, Slots> {
    const chosen = new Set<Bind>();
    const once = (bind: Bind | null | undefined): Bind | null | undefined => {
      if (bind === undefined || bind === null) return bind;
      if (chosen.has(bind)) return null;
      chosen.add(bind);
      return bind;
    };
    const picked = new Map(this.#ids.map((id) => [id, changes.get(id)?.map(once)]));
    const free = (bind: Bind | undefined): Bind | null => (bind === undefined || chosen.has(bind) ? null : bind);
    return new Map(
      this.#ids.map((id) => {
        const game = this.#defaults(id);
        const mine = picked.get(id);
        return [id, game.map((bind, nth) => (mine === undefined || mine[nth] === undefined ? free(bind) : mine[nth]))];
      }),
    );
  }

  #apply(slots: ReadonlyMap<Id, Slots>): void {
    this.#slots = slots;
    const found = new Map<string, { id: Id; nth: number }>();
    for (const [id, keys] of slots)
      keys.forEach((bind, nth) => {
        if (bind !== null && !found.has(bind)) found.set(bind, { id, nth });
      });
    this.#for = found;
  }

  #tell(): void {
    for (const fn of this.#told) fn();
  }

  #heard(text: string | null): void {
    if (text === this.#kept) return;
    this.#kept = text;
    const next = this.#resolve(this.#parse(text));
    if (this.#ids.every((id) => sameSlots(next.get(id), this.#slots.get(id)))) return;
    this.#apply(next);
    this.#tell();
  }

  #keep(slots: ReadonlyMap<Id, Slots>): void {
    const game = this.#game;
    if (game === null) return;
    const changed = this.#ids.filter((id) => !sameSlots(slots.get(id), this.#defaults(id)));
    const text =
      changed.length === 0 ? null : JSON.stringify(Object.fromEntries(changed.map((id) => [id, slots.get(id)])));
    if (text === this.#kept) return;
    this.#kept = text;
    this.#apply(this.#resolve(this.#parse(text)));
    settings.setKeys(game, text);
    this.#tell();
  }

  shared(): Bind[] {
    const all = this.#ids.flatMap((id) => this.keysOf(id)).filter((bind) => bind !== null);
    return all.filter((bind, i) => all.indexOf(bind) !== i);
  }

  #at(e: Pick<KeyboardEvent, "code" | "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">) {
    if (e.altKey) return undefined;
    if (e.ctrlKey || e.metaKey) return this.#for.get(`Ctrl+${e.shiftKey ? "Shift+" : ""}${e.key.toLowerCase()}`);
    const at = placeOf(e);
    return (e.shiftKey ? this.#for.get(`Shift+${at}`) : undefined) ?? this.#for.get(at);
  }

  of(
    e: Pick<KeyboardEvent, "code" | "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey" | "repeat">,
  ): Pressed<Id> | undefined {
    const at = this.#at(e);
    if (at === undefined) return undefined;
    const { held, repeats } = this.#actions[at.id];
    return { id: at.id, nth: at.nth, again: held !== true && repeats !== true && heldAgain(e) };
  }

  held(id: Id): boolean {
    return this.#actions[id].held === true;
  }

  isDown(down: ReadonlySet<string>, id: Id): boolean {
    return this.keysOf(id).some((bind) => bind !== null && down.has(bind));
  }

  name(id: Id): string | null {
    const bind = this.keysOf(id).find((b) => b !== null);
    return bind === undefined || bind === null ? null : bindName(bind);
  }

  names(id: Id): (string | null)[] {
    return this.keysOf(id).map((bind) => (bind === null ? null : bindName(bind)));
  }

  titled(title: string, id: Id): string {
    return keyed(title, this.name(id));
  }

  shelves(): KeyShelf[] {
    const shelves = new Map<string, KeyLine[]>();
    for (const id of this.#ids) {
      const { shelf, does, each } = this.#actions[id];
      const caps = this.names(id).map((name, nth) => ({
        nth,
        does: each === undefined ? does : `${each} ${nth + 1}`,
        name,
        fixed: this.fixed(id, nth),
      }));
      const changed = !sameSlots(this.keysOf(id), this.#defaults(id));
      shelves.set(shelf, [...(shelves.get(shelf) ?? []), { id, does, caps, changed }]);
    }
    return [...shelves].map(([name, lines]) => ({ name, lines }));
  }

  listen(fn: () => void): () => void {
    const own = (): void => fn();
    this.#told.add(own);
    const stop = keyboard.listen(fn);
    return () => {
      this.#told.delete(own);
      stop();
    };
  }

  put(id: string, nth: number, bind: Bind): Moved[] {
    if (!this.#isId(id) || nth < 0 || nth >= this.#defaults(id).length || this.fixed(id, nth)) return [];
    const fit = this.#fit(id, bind);
    if (fit === null || this.keysOf(id)[nth] === fit) return [];
    const next = new Map(this.#slots);
    const was = this.#for.get(fit);
    if (was)
      next.set(
        was.id,
        this.keysOf(was.id).map((b, i) => (i === was.nth ? null : b)),
      );
    next.set(
      id,
      (next.get(id) ?? this.keysOf(id)).map((b, i) => (i === nth ? fit : b)),
    );
    this.#keep(next);
    return was ? [{ bind: fit, from: this.#actions[was.id].does }] : [];
  }

  reset(id: string): Moved[] {
    if (!this.#isId(id)) return [];
    const next = new Map(this.#slots);
    const moved: Moved[] = [];
    for (const bind of this.#defaults(id)) {
      const was = this.#for.get(bind);
      if (!was || was.id === id) continue;
      next.set(
        was.id,
        (next.get(was.id) ?? []).map((b, i) => (i === was.nth ? null : b)),
      );
      moved.push({ bind, from: this.#actions[was.id].does });
    }
    next.set(id, this.#defaults(id));
    this.#keep(next);
    return moved;
  }

  resetAll(): void {
    this.#keep(new Map(this.#ids.map((id) => [id, this.#defaults(id)])));
  }
}

export type ActionOf<K> = K extends Keymap<infer Id> ? Id : never;

export const WALKING: Readonly<Record<"up" | "left" | "down" | "right", KeyAction>> = {
  up: { shelf: "Walking", does: "Walk up", keys: ["KeyW", "ArrowUp"], held: true },
  left: { shelf: "Walking", does: "Walk left", keys: ["KeyA", "ArrowLeft"], held: true },
  down: { shelf: "Walking", does: "Walk down", keys: ["KeyS", "ArrowDown"], held: true },
  right: { shelf: "Walking", does: "Walk right", keys: ["KeyD", "ArrowRight"], held: true },
};

export const keymap = <Id extends string>(game: string, actions: Readonly<Record<Id, KeyAction>>): Keymap<Id> =>
  new Keymap(game, actions);

export const fixedKeymap = <Id extends string>(actions: Readonly<Record<Id, KeyAction>>): Keymap<Id> =>
  new Keymap(null, actions);
