import { BufferAttribute, BufferGeometry, Color } from "three";

export const FX = { still: 0, level: 1, count: 2, glow: 3, recoil: 4, lamp: 5, flame: 6, line: 7, fins: 8, spin: 9, core: 10 } as const;

export type Mark = {
  cell: number;
  part: number;
  fx: number;
  value: number;
  room: [number, number, number, number] | null;
};

const paint = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let c = paint.get(hex);
  if (!c) {
    const k = new Color(hex);
    c = [k.r, k.g, k.b];
    paint.set(hex, c);
  }
  return c;
}

type V = [number, number, number];

export class Clay {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  room: number[] = [];
  tag: number[] = [];
  mark: Mark = { cell: -1, part: -1, fx: 0, value: 0, room: null };

  with(change: Partial<Mark>, draw: () => void) {
    const was = this.mark;
    this.mark = { ...was, ...change };
    draw();
    this.mark = was;
  }

  tri(a: V, b: V, c: V, na: V, nb: V, nc: V, hex: string) {
    const [r, g, bl] = rgb(hex);
    const m = this.mark;
    const room = m.room ?? [0, 0, -1, -1];
    this.pos.push(...a, ...b, ...c);
    this.nor.push(...na, ...nb, ...nc);
    for (let i = 0; i < 3; i++) {
      this.col.push(r, g, bl);
      this.room.push(...room);
      this.tag.push(m.cell, m.part, m.fx, m.value);
    }
  }

  quad(a: V, b: V, c: V, d: V, n: V, hex: string) {
    this.tri(a, b, c, n, n, n, hex);
    this.tri(a, c, d, n, n, n, hex);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, hex: string, bevel = 0.02) {
    const b = Math.min(bevel, w / 2, h / 2, d / 2);
    const [X, Y, Z] = [w / 2, h / 2, d / 2];
    const at = (sx: number, sy: number, sz: number, ax: number): V => [
      x + sx * (X - (ax === 0 ? 0 : b)),
      y + sy * (Y - (ax === 1 ? 0 : b)),
      z + sz * (Z - (ax === 2 ? 0 : b)),
    ];
    const S = [-1, 1];
    for (const s of S) {
      this.face([at(s, -1, -1, 0), at(s, 1, -1, 0), at(s, 1, 1, 0), at(s, -1, 1, 0)], [s, 0, 0], hex);
      this.face([at(-1, s, -1, 1), at(-1, s, 1, 1), at(1, s, 1, 1), at(1, s, -1, 1)], [0, s, 0], hex);
      this.face([at(-1, -1, s, 2), at(1, -1, s, 2), at(1, 1, s, 2), at(-1, 1, s, 2)], [0, 0, s], hex);
    }
    if (b <= 0) return;
    const k = Math.SQRT1_2;
    for (const s of S)
      for (const t of S) {
        this.face([at(s, t, -1, 0), at(s, t, 1, 0), at(s, t, 1, 1), at(s, t, -1, 1)], [s * k, t * k, 0], hex);
        this.face([at(s, -1, t, 0), at(s, 1, t, 0), at(s, 1, t, 2), at(s, -1, t, 2)], [s * k, 0, t * k], hex);
        this.face([at(-1, s, t, 1), at(1, s, t, 1), at(1, s, t, 2), at(-1, s, t, 2)], [0, s * k, t * k], hex);
      }
  }

  face(p: V[], n: V, hex: string) {
    const [a, b, c, d] = p;
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const dot = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (dot >= 0) this.quad(a, b, c, d, n, hex);
    else this.quad(d, c, b, a, n, hex);
  }

  tube(from: V, to: V, r0: number, r1: number, hex: string, seg = 14, caps = true) {
    const ax: V = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const len = Math.hypot(...ax) || 1;
    const d: V = [ax[0] / len, ax[1] / len, ax[2] / len];
    const up: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let u = cross(up, d);
    const ul = Math.hypot(...u);
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v = cross(d, u);
    const ring = (i: number): V => {
      const t = (i / seg) * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      return [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
    };
    const put = (o: V, n: V, r: number): V => [o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r];
    const slope = (r0 - r1) / len;
    const tilt = (n: V): V => {
      const q: V = [n[0] + d[0] * slope, n[1] + d[1] * slope, n[2] + d[2] * slope];
      const l = Math.hypot(...q);
      return [q[0] / l, q[1] / l, q[2] / l];
    };
    for (let i = 0; i < seg; i++) {
      const [n0, n1] = [ring(i), ring(i + 1)];
      const [a, b, c, e] = [put(from, n0, r0), put(from, n1, r0), put(to, n1, r1), put(to, n0, r1)];
      const [t0, t1] = [tilt(n0), tilt(n1)];
      this.tri(a, b, c, t0, t1, t1, hex);
      this.tri(a, c, e, t0, t1, t0, hex);
      if (caps) {
        const back: V = [-d[0], -d[1], -d[2]];
        if (r1 > 0) this.tri(to, e, c, d, d, d, hex);
        if (r0 > 0) this.tri(from, b, a, back, back, back, hex);
      }
    }
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, hex: string, seg = 12, rings = 8, from = 0, to = 1) {
    const at = (i: number, j: number): [V, V] => {
      const th = (from + (to - from) * (j / rings)) * Math.PI;
      const ph = (i / seg) * Math.PI * 2;
      const n: V = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const q: V = [n[0] / rx, n[1] / ry, n[2] / rz];
      const l = Math.hypot(...q);
      return [
        [x + n[0] * rx, y + n[1] * ry, z + n[2] * rz],
        [q[0] / l, q[1] / l, q[2] / l],
      ];
    };
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) {
        const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.tri(a[0], b[0], c[0], a[1], b[1], c[1], hex);
        this.tri(a[0], c[0], d[0], a[1], c[1], d[1], hex);
      }
  }

  ring(x: number, y: number, z: number, r: number, thick: number, hex: string, seg = 16) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const b = ((i + 1) / seg) * Math.PI * 2;
      this.tube([x + Math.cos(a) * r, y + Math.sin(a) * r, z], [x + Math.cos(b) * r, y + Math.sin(b) * r, z], thick, thick, hex, 6, false);
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("aColor", new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute("aRoom", new BufferAttribute(new Float32Array(this.room), 4));
    g.setAttribute("aTag", new BufferAttribute(new Float32Array(this.tag), 4));
    return g;
  }
}
