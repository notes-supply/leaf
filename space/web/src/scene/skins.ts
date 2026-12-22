import { DataTexture, NearestFilter, RGBAFormat } from "three";
import { people, type Person } from "../rules";

export const COLS = 8;
const PX = 64;
type C = [number, number, number];
const hex = (h: string): C => [Number.parseInt(h.slice(1, 3), 16), Number.parseInt(h.slice(3, 5), 16), Number.parseInt(h.slice(5, 7), 16)];
const SKIN = ["#e9bd9c", "#8d5b3d", "#c68e62", "#f1cdb0", "#5f3d2a", "#d8a57d"].map(hex);
const HAIR = ["#241c1a", "#6e4327", "#c39a45", "#8e3a22", "#b9b6ad", "#3e2b20", "#15181c"].map(hex);
const EYES = ["#3a5f7d", "#4b3423", "#4f6b3a", "#2f2f35"].map(hex);
export type Trade = "guns" | "machines" | "flying";
export const tradeOf = (p: Person): Trade => (p.guns >= p.machines && p.guns >= p.flying ? "guns" : p.machines >= p.flying ? "machines" : "flying");
const TRADE: Record<Trade, C> = { guns: hex("#dd6a1f"), machines: hex("#2f9aa6"), flying: hex("#3f69c4") };

function paint(data: Uint8Array, wide: number, slot: number, who: number, side: number, helmet: boolean) {
  const p = people[who];
  const ox = (slot % COLS) * PX;
  const oy = Math.floor(slot / COLS) * PX;
  let seed = who * 977 + side * 31 + 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const put = (x: number, y: number, c: C, vary = 0.05) => {
    const k = 1 + (rnd() * 2 - 1) * vary;
    const o = ((oy + y) * wide + ox + x) * 4;
    data[o] = Math.min(255, c[0] * k);
    data[o + 1] = Math.min(255, c[1] * k);
    data[o + 2] = Math.min(255, c[2] * k);
    data[o + 3] = 255;
  };
  const fill = (x: number, y: number, w: number, h: number, c: C, vary = 0.05) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, vary);
  };
  const dim = (c: C, k: number): C => [c[0] * k, c[1] * k, c[2] * k];
  const skin = SKIN[(p.look * 5) % SKIN.length];
  const hair = HAIR[(p.look * 3) % HAIR.length];
  const eye = EYES[p.look % EYES.length];
  const suit: C = side === 0 ? hex("#79848c") : hex("#3b3a3c");
  const dark: C = side === 0 ? hex("#3b444b") : hex("#1f2022");
  const black = hex("#17191c");
  const mark = side === 0 ? TRADE[tradeOf(p)] : hex("#a82c20");

  if (helmet) {
    const shell: C = side === 0 ? hex("#dfe3e4") : hex("#55585a");
    fill(0, 0, 32, 16, shell, 0.03);
    for (const x of [0, 8, 16, 24]) {
      fill(x, 14, 8, 2, dark, 0.04);
      fill(x, 9, 8, 1, mark, 0.03);
    }
    fill(9, 10, 6, 4, hex("#0d1b24"), 0.04);
    fill(8, 10, 1, 4, dark);
    fill(15, 10, 1, 4, dark);
    fill(6, 10, 2, 3, hex("#0d1b24"), 0.04);
    fill(16, 10, 2, 3, hex("#0d1b24"), 0.04);
    put(10, 11, hex("#9fd3e6"), 0);
    put(11, 11, hex("#5d93a8"), 0);
    put(10, 12, hex("#4a7688"), 0);
    fill(11, 1, 2, 6, mark, 0.03);
  } else {
    fill(0, 0, 32, 16, skin, 0.03);
    fill(8, 0, 8, 8, hair, 0.09);
    const style = p.look % 5;
    const down = [4, 2, 6, 3, 5][style];
    for (const x of [0, 16]) for (let i = 0; i < 8; i++) fill(x + i, 8, 1, Math.min(8, down + ((x === 0 ? i < 4 : i > 3) ? 2 : 0) - (style === 1 ? 1 : 0)), hair, 0.09);
    fill(24, 8, 8, Math.min(8, down + 2), hair, 0.09);
    for (let i = 0; i < 8; i++) fill(8 + i, 8, 1, [2, 1, 2, 1, 3][style] + (i === 0 || i === 7 ? 1 : 0) + (style === 4 && i < 3 ? 1 : 0), hair, 0.09);
    put(9, 12, [236, 238, 238], 0);
    put(10, 12, eye, 0);
    put(13, 12, eye, 0);
    put(14, 12, [236, 238, 238], 0);
    for (const x of [9, 10, 13, 14]) put(x, 11, dim(hair, 0.9), 0.05);
    put(11, 13, dim(skin, 0.86));
    put(12, 13, dim(skin, 0.86));
    put(11, 14, dim(skin, 0.68));
    put(12, 14, dim(skin, 0.68));
    if (p.look % 4 === 1) {
      fill(8, 13, 8, 3, hair, 0.1);
      put(11, 14, dim(skin, 0.6));
      put(12, 14, dim(skin, 0.6));
      fill(4, 13, 4, 3, hair, 0.1);
      fill(16, 13, 4, 3, hair, 0.1);
    }
  }

  fill(16, 16, 24, 16, suit, 0.045);
  fill(16, 20, 24, 1, dark);
  for (const x of [20, 32]) {
    fill(x + 1, 21, 1, 8, dark);
    fill(x + 6, 21, 1, 8, dark);
  }
  fill(23, 21, 2, 8, dim(suit, 0.82));
  fill(21, 23, 2, 2, mark, 0.03);
  fill(25, 23, 2, 1, hex("#e8eaea"), 0);
  fill(16, 29, 24, 1, black);
  put(23, 29, hex("#c8a35a"), 0);
  put(24, 29, hex("#c8a35a"), 0);
  fill(33, 22, 6, 5, dark, 0.05);
  fill(35, 23, 2, 2, mark, 0.03);

  const limb = (u: number, v: number, leg: boolean) => {
    fill(u, v, 16, 16, suit, 0.045);
    if (leg) {
      fill(u, v + 8, 16, 2, dark);
      fill(u, v + 12, 16, 4, black, 0.08);
      fill(u, v + 15, 16, 1, hex("#50575c"));
      fill(u + 8, v, 4, 4, black);
    } else {
      fill(u, v + 4, 16, 2, mark, 0.03);
      fill(u, v + 9, 16, 1, dark);
      fill(u, v + 13, 16, 3, black, 0.08);
      fill(u + 4, v, 4, 4, mark, 0.03);
      fill(u + 8, v, 4, 4, black);
    }
  };
  limb(0, 16, true);
  limb(16, 48, true);
  limb(40, 16, false);
  limb(32, 48, false);
}

export const slotOf = (who: number, side: number, helmet: boolean) => who * 4 + side * 2 + (helmet ? 1 : 0);

let made: DataTexture | null = null;
export function skins(): DataTexture {
  if (made) return made;
  const total = people.length * 4;
  const wide = COLS * PX;
  const tall = Math.ceil(total / COLS) * PX;
  const data = new Uint8Array(wide * tall * 4);
  for (let who = 0; who < people.length; who++) for (const side of [0, 1]) for (const helmet of [false, true]) paint(data, wide, slotOf(who, side, helmet), who, side, helmet);
  made = new DataTexture(data as Uint8Array<ArrayBuffer>, wide, tall, RGBAFormat);
  made.minFilter = made.magFilter = NearestFilter;
  made.needsUpdate = true;
  return made;
}
