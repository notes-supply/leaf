import { BufferGeometry, Color, InterleavedBuffer, InterleavedBufferAttribute } from "three";

export const FX = { still: 0, level: 1, count: 2, glow: 3, recoil: 4, lamp: 5, line: 7, fins: 8, core: 10, trim: 11 } as const;
export const MAT = { paint: 0, metal: 1, dark: 2, wall: 3, deck: 4, light: 5, screen: 6, glass: 7, hazard: 8, cloth: 9 } as const;

type Stuff = [hex: string, mat: number, rough: number, metal: number];
export const STUFF = {
  hull0: ["#c9ced1", MAT.paint, 0.48, 0.12],
  trim0: ["#e06a1c", MAT.paint, 0.5, 0.1],
  dark0: ["#343b41", MAT.paint, 0.5, 0.25],
  hull1: ["#5b5f60", MAT.paint, 0.5, 0.3],
  trim1: ["#a3271d", MAT.paint, 0.5, 0.15],
  dark1: ["#26292b", MAT.paint, 0.5, 0.3],
  armour: ["#6a7278", MAT.paint, 0.55, 0.45],
  steel: ["#9aa3a8", MAT.metal, 0.34, 1],
  iron: ["#565e64", MAT.metal, 0.42, 1],
  gun: ["#3c4247", MAT.metal, 0.38, 1],
  copper: ["#c07a48", MAT.metal, 0.32, 1],
  brass: ["#c8a35a", MAT.metal, 0.35, 1],
  black: ["#1b2024", MAT.dark, 0.62, 0],
  grey: ["#3a4349", MAT.dark, 0.6, 0.1],
  white: ["#d5dadb", MAT.paint, 0.45, 0.05],
  orange: ["#e06a1c", MAT.paint, 0.5, 0.05],
  yellow: ["#d8a51d", MAT.paint, 0.55, 0.05],
  red: ["#b3261c", MAT.paint, 0.5, 0.05],
  olive: ["#5d6650", MAT.paint, 0.6, 0.1],
  hazard: ["#d8a51d", MAT.hazard, 0.55, 0.05],
  deck: ["#59626a", MAT.deck, 0.5, 0.6],
  wallA: ["#a9b3b8", MAT.wall, 0.58, 0.05],
  wallB: ["#4a555d", MAT.wall, 0.55, 0.15],
  wallGuns: ["#5b4640", MAT.wall, 0.55, 0.15],
  wallLiving: ["#7d6f5c", MAT.wall, 0.62, 0.05],
  wallHelm: ["#3f5563", MAT.wall, 0.55, 0.15],
  lamp: ["#e8f3ff", MAT.light, 1, 0],
  cyan: ["#4fd6e6", MAT.light, 1, 0],
  amber: ["#ffb03a", MAT.light, 1, 0],
  green: ["#5fe08a", MAT.light, 1, 0],
  plasma: ["#8fdcff", MAT.light, 1, 0],
  ember: ["#ff7a2a", MAT.light, 1, 0],
  screen: ["#53d3e0", MAT.screen, 0.2, 0],
  screenAmber: ["#ffb03a", MAT.screen, 0.2, 0],
  glass: ["#0d1418", MAT.glass, 0.08, 0],
  algae: ["#3f8f46", MAT.light, 1, 0],
  cloth: ["#5c6b76", MAT.cloth, 0.95, 0],
  sheet: ["#c9cfd1", MAT.cloth, 0.95, 0],
  blanket: ["#8c4a2b", MAT.cloth, 0.95, 0],
  power: ["#e9b62c", MAT.dark, 0.5, 0],
  coolant: ["#6db7c9", MAT.dark, 0.4, 0.2],
  charges: ["#c9563c", MAT.dark, 0.5, 0.1],
} satisfies Record<string, Stuff>;
export type Of = keyof typeof STUFF;

const known = new Map<Of, number[]>();
function stuff(of: Of): number[] {
  let s = known.get(of);
  if (!s) {
    const [hex, mat, rough, metal] = STUFF[of];
    const c = new Color(hex);
    s = [c.r, c.g, c.b, mat, rough, metal];
    known.set(of, s);
  }
  return s;
}

export type Mark = { cell: number; part: number; fx: number; value: number; room: [number, number, number, number] | null };
type V = [number, number, number];
const STRIDE = 20;

export class Clay {
  data = new Float32Array(STRIDE * 24000);
  n = 0;
  mark: Mark = { cell: -1, part: -1, fx: 0, value: 0, room: null };

  with(change: Partial<Mark>, draw: () => void) {
    const was = this.mark;
    this.mark = { ...was, ...change };
    draw();
    this.mark = was;
  }

  private vert(p: V, n: V, s: number[]) {
    if ((this.n + 1) * STRIDE > this.data.length) {
      const more = new Float32Array(this.data.length * 2);
      more.set(this.data);
      this.data = more;
    }
    const d = this.data;
    const o = this.n * STRIDE;
    const m = this.mark;
    d[o] = p[0];
    d[o + 1] = p[1];
    d[o + 2] = p[2];
    d[o + 3] = n[0];
    d[o + 4] = n[1];
    d[o + 5] = n[2];
    d[o + 6] = s[0];
    d[o + 7] = s[1];
    d[o + 8] = s[2];
    if (m.room) {
      d[o + 9] = m.room[0];
      d[o + 10] = m.room[1];
      d[o + 11] = m.room[2];
      d[o + 12] = m.room[3];
    } else {
      d[o + 9] = 0;
      d[o + 10] = 0;
      d[o + 11] = -1;
      d[o + 12] = -1;
    }
    d[o + 13] = m.cell;
    d[o + 14] = m.part;
    d[o + 15] = m.fx;
    d[o + 16] = m.value;
    d[o + 17] = s[3];
    d[o + 18] = s[4];
    d[o + 19] = s[5];
    this.n++;
  }

  tri(a: V, b: V, c: V, na: V, nb: V, nc: V, of: Of) {
    const s = stuff(of);
    this.vert(a, na, s);
    this.vert(b, nb, s);
    this.vert(c, nc, s);
  }

  quad(a: V, b: V, c: V, d: V, n: V, of: Of) {
    this.tri(a, b, c, n, n, n, of);
    this.tri(a, c, d, n, n, n, of);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, of: Of, bevel = 0.018) {
    const b = Math.min(bevel, w / 2, h / 2, d / 2);
    const [X, Y, Z] = [w / 2, h / 2, d / 2];
    const at = (sx: number, sy: number, sz: number, ax: number): V => [x + sx * (X - (ax === 0 ? 0 : b)), y + sy * (Y - (ax === 1 ? 0 : b)), z + sz * (Z - (ax === 2 ? 0 : b))];
    for (const s of [-1, 1]) {
      this.quad(at(s, -1, -1, 0), at(s, 1, -1, 0), at(s, 1, 1, 0), at(s, -1, 1, 0), [s, 0, 0], of);
      this.quad(at(-1, s, -1, 1), at(-1, s, 1, 1), at(1, s, 1, 1), at(1, s, -1, 1), [0, s, 0], of);
      this.quad(at(-1, -1, s, 2), at(1, -1, s, 2), at(1, 1, s, 2), at(-1, 1, s, 2), [0, 0, s], of);
    }
    if (b <= 0) return;
    const k = Math.SQRT1_2;
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        this.quad(at(s, t, -1, 0), at(s, t, 1, 0), at(s, t, 1, 1), at(s, t, -1, 1), [s * k, t * k, 0], of);
        this.quad(at(s, -1, t, 0), at(s, 1, t, 0), at(s, 1, t, 2), at(s, -1, t, 2), [s * k, 0, t * k], of);
        this.quad(at(-1, s, t, 1), at(1, s, t, 1), at(1, s, t, 2), at(-1, s, t, 2), [0, s * k, t * k], of);
      }
  }

  tube(from: V, to: V, r0: number, r1: number, of: Of, seg = 14, caps = true) {
    const ax: V = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const len = Math.hypot(...ax) || 1;
    const d: V = [ax[0] / len, ax[1] / len, ax[2] / len];
    const up: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let u = cross(up, d);
    const ul = Math.hypot(...u);
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v = cross(d, u);
    const slope = (r0 - r1) / len;
    const sl = Math.hypot(1, slope);
    const rings: { n: V; t: V }[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = ((i + 0.5) / seg) * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      const n: V = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      rings.push({ n, t: [(n[0] + d[0] * slope) / sl, (n[1] + d[1] * slope) / sl, (n[2] + d[2] * slope) / sl] });
    }
    const put = (o: V, n: V, r: number): V => [o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r];
    const back: V = [-d[0], -d[1], -d[2]];
    for (let i = 0; i < seg; i++) {
      const [p, q] = [rings[i], rings[i + 1]];
      const [a, b, c, e] = [put(from, p.n, r0), put(from, q.n, r0), put(to, q.n, r1), put(to, p.n, r1)];
      this.tri(a, b, c, p.t, q.t, q.t, of);
      this.tri(a, c, e, p.t, q.t, p.t, of);
      if (caps) {
        if (r1 > 0) this.tri(to, e, c, d, d, d, of);
        if (r0 > 0) this.tri(from, b, a, back, back, back, of);
      }
    }
  }

  pipe(points: V[], r: number, of: Of, seg = 8) {
    for (let i = 0; i + 1 < points.length; i++) {
      this.tube(points[i], points[i + 1], r, r, of, seg, true);
      if (i > 0) this.ball(...points[i], r * 1.02, r * 1.02, r * 1.02, of, seg, 5);
    }
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, of: Of, seg = 12, rings = 8, from = 0, to = 1) {
    const at = (i: number, j: number): [V, V] => {
      const th = (from + (to - from) * (j / rings)) * Math.PI;
      const ph = (i / seg) * Math.PI * 2;
      const n: V = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const l = Math.hypot(n[0] / rx, n[1] / ry, n[2] / rz);
      return [
        [x + n[0] * rx, y + n[1] * ry, z + n[2] * rz],
        [n[0] / rx / l, n[1] / ry / l, n[2] / rz / l],
      ];
    };
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) {
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.tri(a[0], b[0], c[0], a[1], b[1], c[1], of);
        this.tri(a[0], c[0], d[0], a[1], c[1], d[1], of);
      }
  }

  prism(points: [number, number][], z0: number, z1: number, of: Of, bevel = 0.03) {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]];
      area += a[0] * b[1] - b[0] * a[1];
    }
    const p = area > 0 ? points : [...points].reverse();
    const n = p.length;
    const edge = p.map((a, i) => {
      const b = p[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] as [number, number];
    });
    const inner = p.map((a, i) => {
      const [e, f] = [edge[(i + n - 1) % n], edge[i]];
      const k = 1 + e[0] * f[0] + e[1] * f[1];
      return [a[0] - ((e[0] + f[0]) / Math.max(0.35, k)) * bevel, a[1] - ((e[1] + f[1]) / Math.max(0.35, k)) * bevel] as [number, number];
    });
    for (let i = 1; i + 1 < n; i++) this.tri([...inner[0], z1], [...inner[i], z1], [...inner[i + 1], z1], [0, 0, 1], [0, 0, 1], [0, 0, 1], of);
    const k = Math.SQRT1_2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const e = edge[i];
      this.quad([...p[i], z1 - bevel], [...p[j], z1 - bevel], [...inner[j], z1], [...inner[i], z1], [e[0] * k, e[1] * k, k], of);
      this.quad([...p[i], z0], [...p[j], z0], [...p[j], z1 - bevel], [...p[i], z1 - bevel], [e[0], e[1], 0], of);
    }
  }

  turned(turn: number, w: number, h: number, x: number, y: number, draw: () => void) {
    const from = this.n;
    draw();
    const d = this.data;
    for (let i = from; i < this.n; i++) {
      const o = i * STRIDE;
      const [px, py, nx, ny] = [d[o], d[o + 1], d[o + 3], d[o + 4]];
      const [qx, qy, mx, my] = turn === 1 ? [h - py, px, -ny, nx] : turn === 2 ? [w - px, py, -nx, ny] : turn === 3 ? [py, w - px, ny, -nx] : [px, py, nx, ny];
      d[o] = qx + x;
      d[o + 1] = qy + y;
      d[o + 3] = mx;
      d[o + 4] = my;
      if (d[o + 15] === FX.recoil) d[o + 16] += turn * 10;
    }
  }

  outside() {
    const d = this.data;
    for (let i = 0; i < this.n; i += 3) {
      const t = i * STRIDE;
      if (d[t + 9] >= d[t + 11]) continue;
      let out = 0;
      for (let v = 0; v < 3; v++) {
        const o = (i + v) * STRIDE;
        if (d[o] < d[o + 9] - 0.02 || d[o] > d[o + 11] + 0.02 || d[o + 1] < d[o + 10] - 0.02 || d[o + 1] > d[o + 12] + 0.02) out++;
      }
      if (out >= 2) for (let v = 0; v < 3; v++) d[(i + v) * STRIDE + 11] = d[(i + v) * STRIDE + 9] - 1;
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    const b = new InterleavedBuffer(this.data.slice(0, this.n * STRIDE), STRIDE);
    g.setAttribute("position", new InterleavedBufferAttribute(b, 3, 0));
    g.setAttribute("normal", new InterleavedBufferAttribute(b, 3, 3));
    g.setAttribute("aColor", new InterleavedBufferAttribute(b, 3, 6));
    g.setAttribute("aRoom", new InterleavedBufferAttribute(b, 4, 9));
    g.setAttribute("aTag", new InterleavedBufferAttribute(b, 4, 13));
    g.setAttribute("aMat", new InterleavedBufferAttribute(b, 3, 17));
    return g;
  }
}
