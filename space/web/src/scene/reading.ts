import { H, W } from "../rules";

export const ROOMY = 16000;
const HEAD = 8;
const SHIP = 24;
const CELLS = W * H;

export type ShipNow = {
  x: number;
  y: number;
  cos: number;
  sin: number;
  way: number;
  flip: number;
  used: [number, number, number, number];
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  reach: number;
  silent: number;
  worth: number;
  course: [number, number] | null;
  agility: number;
  units: number;
  wires: number;
  crew: number;
  focus: number;
};

export class Reading {
  data = new Float32Array(ROOMY);
  private at: [number, number] = [0, 0];
  shots = 0;
  beams = 0;
  bangs = 0;
  rocks = 0;
  clouds = 0;
  index() {
    const d = this.data;
    let o = HEAD;
    for (const s of [0, 1] as const) {
      this.at[s] = o;
      o += SHIP + CELLS * 4 + d[o + 20] * 8 + d[o + 21] + d[o + 22] * 8;
    }
    this.shots = o;
    this.beams = o + d[4] * 8;
    this.bangs = this.beams + d[5] * 6;
    this.rocks = this.bangs + d[6] * 7;
    this.clouds = this.rocks + d[1] * 3;
  }
  get t() {
    return this.data[0];
  }
  get end() {
    return this.data[3];
  }
  get apart() {
    return this.data[7];
  }
  ship(s: 0 | 1): ShipNow {
    const d = this.data;
    const o = this.at[s];
    return {
      x: d[o],
      y: d[o + 1],
      cos: d[o + 2],
      sin: d[o + 3],
      way: d[o + 4],
      flip: d[o + 5],
      used: [d[o + 6], d[o + 7], d[o + 8], d[o + 9]],
      cx: d[o + 10],
      cy: d[o + 11],
      vx: d[o + 12],
      vy: d[o + 13],
      reach: d[o + 14],
      silent: d[o + 15],
      worth: d[o + 16],
      course: Number.isNaN(d[o + 17]) ? null : [d[o + 17], d[o + 18]],
      agility: d[o + 19],
      units: d[o + 20],
      wires: d[o + 21],
      crew: d[o + 22],
      focus: d[o + 23],
    };
  }
  cells(s: 0 | 1) {
    return this.at[s] + SHIP;
  }
  units(s: 0 | 1) {
    return this.at[s] + SHIP + CELLS * 4;
  }
  wires(s: 0 | 1) {
    return this.units(s) + this.data[this.at[s] + 20] * 8;
  }
  crew(s: 0 | 1) {
    return this.wires(s) + this.data[this.at[s] + 21];
  }
}
