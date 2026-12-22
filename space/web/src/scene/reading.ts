import { H, W } from "../rules";

export const ROOMY = 16000;
const HEAD = 8;
const SHIP = 12;
const CELLS = W * H;

export class Reading {
  data = new Float32Array(ROOMY);
  at: [number, number] = [0, 0];
  shots = 0;
  beams = 0;
  bangs = 0;
  index() {
    const d = this.data;
    let o = HEAD;
    for (const s of [0, 1] as const) {
      this.at[s] = o;
      o += SHIP + CELLS * 4 + d[o + 8] * 8 + d[o + 9] + d[o + 10] * 8;
    }
    this.shots = o;
    this.beams = o + d[4] * 8;
    this.bangs = this.beams + d[5] * 6;
  }
  get t() {
    return this.data[0];
  }
  get gap() {
    return this.data[1];
  }
  get dust() {
    return this.data[2];
  }
  get end() {
    return this.data[3];
  }
  ship(s: 0 | 1) {
    const d = this.data;
    const o = this.at[s];
    return { y: d[o], vy: d[o + 1], push: d[o + 2], mass: d[o + 3], front: d[o + 4], middle: d[o + 5], silent: d[o + 6], worth: d[o + 7], units: d[o + 8], wires: d[o + 9], crew: d[o + 10], focus: d[o + 11] };
  }
  cells(s: 0 | 1) {
    return this.at[s] + SHIP;
  }
  units(s: 0 | 1) {
    return this.at[s] + SHIP + CELLS * 4;
  }
  wires(s: 0 | 1) {
    return this.units(s) + this.data[this.at[s] + 8] * 8;
  }
  crew(s: 0 | 1) {
    return this.wires(s) + this.data[this.at[s] + 9];
  }
}
