/** Content can describe its own pixel art and sound without bringing the DOM,
 * a canvas or an audio context into a yard, the server or the world builder. */
type Four = readonly [string, string, string, string];
type Five = readonly [...Four, string];
export interface Colours {
  readonly SKY: readonly [...Five, string, string];
  readonly BARK: Five;
  readonly GREEN: Five;
  readonly GOLD: Four;
  readonly WATER: Four;
  readonly PAPER: readonly [string, string, string];
  readonly INK: string;
  readonly CORAL: string;
  readonly CREAM: string;
  readonly LEAF: string;
}
export interface Brush extends Colours {
  rect(x: number, y: number, w: number, h: number, colour: string): void;
  oval(x: number, y: number, rx: number, ry: number, colour: string): void;
  line(x: number, y: number, u: number, v: number, colour: string, size?: number): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  save(): void;
  restore(): void;
}
export type Animation = (
  x: number,
  y: number,
  width: number,
  height: number,
  count: number,
  hz: number,
  draw: (g: Brush, frame: number) => void,
) => void;
export interface Voice {
  tap: (pitch: number, dur: number, level: number, at?: number, slide?: number) => void;
  brush: (pitch: number, dur: number, level: number, slide: number, at?: number) => void;
  chime: (n: number, dur: number, level: number, at?: number) => void;
}
export interface Sound {
  bus: string;
  play(voice: Voice): void;
}
export function sound(bus: string, play: Sound["play"]): Sound {
  return { bus, play };
}
