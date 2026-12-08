import type { Ctx, Pt, Rect } from "@sequoia-leaf/kit/util.ts";

import type { Visit } from "./doors.ts";
import type { GameId, Toward } from "./games.ts";
import type { TownAction } from "./keymap.ts";
import type { Looked } from "./leaf.ts";
import type { Place, Screen } from "./screen.ts";

export type Bound =
  { readonly place: "town" } | { readonly place: "grove" } | { readonly place: "camp"; readonly of: Looked | null };

export type Stood = Screen<Bound, Visit>;

export interface Steer {
  dx: number;
  dy: number;
  toward: Pt | null;
}

export interface Hover {
  id: string;
  box: Rect;
  tip: readonly [string, string] | null;
  ref?: string | null;
}

export interface Scene {
  readonly bounds: { readonly left?: number; readonly w: number; readonly top: number; readonly bottom: number };
  resize(w: number, h: number): void;
  focus(): Pt;
  step(dt: number, steer: Steer | null): void;
  draw(): HTMLCanvasElement;
  words(ctx: Ctx, px: number): void;
  tap(x: number, y: number, finger: boolean): boolean;
  point(at: Pt | null): Hover | null;
  act(): void;
  back(): boolean;
  key(act: TownAction): boolean;
  drag(at: Pt): void;
  release(at: Pt, over: Element | null): void;
  cancel(): void;
  cameBack(game: GameId): void;
  wayOut(to: Place): readonly Pt[];
  readonly nightFrom: number;
  putAway(): void;
  putOn(to: Bound, from: Place): void;
}

export interface Stage {
  mayAct(): boolean;
  now(): Stood;
  goInside(game: GameId, at: Pt, toward?: Toward): boolean;
  snap(): void;
}
