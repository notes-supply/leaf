import { type Clayworks, rgb } from "./figures";

type Bit = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  spin: number;
  turn: number;
  age: number;
  life: number;
  r0: number;
  r1: number;
  drag: number;
  a: [number, number, number];
  b: [number, number, number];
  solid: number;
  brick: boolean;
  hex: string;
};

const r = (n = 1) => (Math.random() * 2 - 1) * n;

export class Smoke {
  private bits: Bit[] = [];
  private add(b: Partial<Bit> & { x: number; y: number }) {
    if (this.bits.length > 1100) this.bits.shift();
    this.bits.push({ z: 0.1, vx: 0, vy: 0, spin: r(4), turn: r(3), age: 0, life: 1, r0: 0.1, r1: 0.3, drag: 1.5, a: [1, 1, 1], b: [0.3, 0.3, 0.3], solid: 1, brick: false, hex: "#888", ...b });
  }
  burst(x: number, y: number, size: number) {
    const n = Math.round(8 + size * 9);
    for (let i = 0; i < n; i++) {
      const t = Math.random() * Math.PI * 2;
      const v = (1.2 + Math.random() * 4.2) * size;
      const hot = i < n * 0.55;
      this.add({
        x,
        y,
        z: 0.15 + Math.random() * 0.3,
        vx: Math.cos(t) * v * (hot ? 0.6 : 1),
        vy: Math.sin(t) * v * (hot ? 0.6 : 1),
        drag: 5,
        life: hot ? 0.28 + Math.random() * 0.25 : 0.6 + Math.random() * 0.7,
        r0: hot ? 0.34 * size : 0.12,
        r1: hot ? 0.02 : 0.34 * size,
        a: hot ? rgb("#ffd27a") : rgb("#6d6660"),
        b: hot ? rgb("#d9481c") : rgb("#4d5560"),
        solid: hot ? 0 : 0.8,
      });
    }
    this.scrap(x, y, Math.round(4 + size * 6), size);
  }
  scrap(x: number, y: number, n: number, size = 1, hexes = ["#8d979a", "#d9cdb4", "#4c5457", "#c2432a"]) {
    for (let i = 0; i < n; i++) {
      const t = Math.random() * Math.PI * 2;
      const v = 2 + Math.random() * 6 * size;
      this.add({ x, y, z: r(0.5), vx: Math.cos(t) * v, vy: Math.sin(t) * v, drag: 0.5, life: 1.6 + Math.random() * 1.6, r0: 0.05 + Math.random() * 0.12, r1: 0.02, brick: true, spin: r(12), hex: hexes[i % hexes.length] });
    }
  }
  sparks(x: number, y: number, n: number, dx = 0) {
    for (let i = 0; i < n; i++)
      this.add({ x, y, z: 0.2, vx: dx * 4 + r(4), vy: r(4) + 1, drag: 2, life: 0.18 + Math.random() * 0.25, r0: 0.055, r1: 0.01, a: rgb("#fff0b8"), b: rgb("#e8892a"), solid: 0 });
  }
  puff(x: number, y: number, vx: number, vy: number, hex: string, size: number, life: number) {
    this.add({ x: x + r(0.08), y: y + r(0.08), z: 0.1 + r(0.2), vx: vx + r(0.3), vy: vy + r(0.3), drag: 1.2, life: life * (0.7 + Math.random() * 0.6), r0: size * 0.4, r1: size, a: rgb(hex), b: rgb("#4b6072"), solid: 0.7 });
  }
  flame(x: number, y: number) {
    this.add({ x: x + r(0.3), y: y + r(0.1), z: -0.1 + r(0.15), vx: r(0.2), vy: 1.1 + Math.random() * 0.6, drag: 0.2, life: 0.35 + Math.random() * 0.25, r0: 0.17, r1: 0.02, a: rgb("#ffc44d"), b: rgb("#cf3d17"), solid: 0.1 });
  }
  frame(dt: number, k: Clayworks) {
    let n = 0;
    k.light = [1, 1, 1];
    for (const b of this.bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      this.bits[n++] = b;
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow;
      b.vy *= slow;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      const t = b.age / b.life;
      const size = b.r0 + (b.r1 - b.r0) * Math.sqrt(t);
      if (b.brick) k.brick(b.x, b.y, b.z, size * 2, size * 1.3, size, b.turn, b.hex);
      else {
        const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
        k.lump(b.x, b.y, b.z, size * fade, b.turn, [b.a[0] + (b.b[0] - b.a[0]) * t, b.a[1] + (b.b[1] - b.a[1]) * t, b.a[2] + (b.b[2] - b.a[2]) * t], b.solid);
      }
    }
    this.bits.length = n;
  }
  clear() {
    this.bits.length = 0;
  }
}
