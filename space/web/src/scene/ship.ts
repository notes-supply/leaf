import { Group, Mesh } from "three";
import { cells, type Design, H, type Kind, outward, type Report, size, spec, W } from "../rules";
import { Clay, FX, type Of } from "./clay";
import { model, type Side } from "./models";
import { LINES_FROM, type Paints, paints, SLOTS } from "./shade";

export type Coat = { hull: Of; dark: Of; trim: Of };
export const COATS: Coat[] = [
  { hull: "hull0", dark: "dark0", trim: "trim0" },
  { hull: "hull1", dark: "dark1", trim: "trim1" },
];

const USE: Record<Kind, Of> = {
  reactor: "wallB",
  battery: "wallB",
  engine: "wallB",
  helm: "wallHelm",
  cannon: "wallGuns",
  long_gun: "wallGuns",
  burner: "wallGuns",
  rack: "wallGuns",
  scatter: "wallGuns",
  dust: "wallGuns",
  magazine: "wallGuns",
  radiator: "wallB",
  water: "wallB",
  cabin: "wallLiving",
  air: "wallLiving",
};

const FLOOR = 0.08;
const DEEP = -1.04;

export type ShipMesh = { group: Group; mesh: Mesh; paints: Paints; calm(): void; dispose(): void };

export function grid(design: Design): Int16Array {
  const room = new Int16Array(W * H).fill(-1);
  for (const [x, y] of design.plates) if (x >= 0 && y >= 0 && x < W && y < H) room[y * W + x] = 1000;
  design.rooms.forEach((r, i) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) room[y * W + x] = i;
  });
  return room;
}

type At = (x: number, y: number) => number;

export function finSide(at: At, x: number, y: number): Side {
  const clear = (px: number, py: number) => at(px, py) < 0 && at(px, py + 1) < 0;
  if (at(x, y - 1) < 0) return "up";
  if (at(x, y + 2) < 0) return "down";
  if (clear(x - 1, y)) return "left";
  if (clear(x + 1, y)) return "right";
  return at(x - 1, y) < 0 || at(x - 1, y + 1) < 0 ? "left" : "right";
}

const odd = (x: number, y: number, s: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

export function buildShip(design: Design, report: Report, coat: Coat): ShipMesh {
  const k = new Clay();
  const room = grid(design);
  const at: At = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : room[y * W + x]);
  const rects = design.rooms.map((r) => [r.x, H - r.y - r.h, r.x + r.w, H - r.y] as [number, number, number, number]);
  const uses = design.rooms.map((r) => {
    const score = new Map<Of, number>();
    for (const p of design.parts) {
      if (p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h) score.set(USE[p.kind], (score.get(USE[p.kind]) ?? 0) + spec[p.kind].w * spec[p.kind].h);
    }
    return [...score].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "wallB";
  });
  const right = new Set(report.doors.filter((d) => !d.down).map((d) => d.y * W + d.x));
  const below = new Set(report.doors.filter((d) => d.down).map((d) => d.y * W + d.x));
  const busy = new Set<number>();
  const filled = new Set(design.parts.flatMap((p) => cells(p).map(([x, y]) => y * W + x)));
  const ladders = new Set<number>();
  for (const d of report.doors) {
    if (!d.down) continue;
    const under = at(d.x, d.y + 1);
    for (let y = d.y + 1; at(d.x, y) === under && y < H; y++) ladders.add(y * W + d.x);
  }
  for (const p of design.parts) {
    if (spec[p.kind].mount === "facing_out") {
      const [dx, dy] = outward(p);
      for (const [x, y] of cells(p)) for (let i = 1; i <= 2; i++) busy.add((y + dy * i) * 64 + x + dx * i);
    }
    if (p.kind === "radiator") {
      const s = finSide(at, p.x, p.y);
      for (const [x, y] of cells(p)) busy.add((y + (s === "up" ? -1 : s === "down" ? 1 : 0)) * 64 + x + (s === "left" ? -1 : s === "right" ? 1 : 0));
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const here = at(x, y);
      if (here < 0) continue;
      const cell = y * W + x;
      const Y = H - y - 1;
      if (here === 1000) {
        k.with({ cell }, () => plate(k, x, Y, y, at));
        continue;
      }
      const rect = rects[here];
      k.with({ cell, room: rect }, () => inside(k, x, y, Y, here, at, uses[here], right, below, design.rooms[here]));
      if (!filled.has(cell)) k.with({ cell, room: rect }, () => fitting(k, x, y, Y, at(x, y + 1) !== here, below.has(cell) || (y > 0 && below.has(cell - W)), ladders.has(cell)));
      k.with({ cell }, () => hull(k, x, y, at, coat, busy));
    }

  for (const d of report.doors) {
    if (!d.down) continue;
    const under = at(d.x, d.y + 1);
    for (let y = d.y + 1; at(d.x, y) === under && y < H; y++) {
      const Y = H - y - 1;
      k.with({ cell: y * W + d.x, room: rects[under] }, () => {
        for (const s of [0.32, 0.68]) k.box(d.x + s, Y + 0.5, -0.94, 0.035, 1, 0.06, "steel", 0.008);
        for (let i = 0; i < 5; i++) k.box(d.x + 0.5, Y + 0.1 + i * 0.2, -0.92, 0.36, 0.03, 0.05, "yellow", 0.006);
      });
    }
  }

  report.routes.slice(0, SLOTS - LINES_FROM).forEach((r, i) => {
    const off = { power: 0, heat: -0.12, charges: 0.12 }[r.flow] + ((i % 3) - 1) * 0.03;
    const thick = { power: 0.02, heat: 0.036, charges: 0.042 }[r.flow];
    const of: Of = r.flow === "heat" ? "coolant" : r.flow;
    const z = -0.95 + (i % 4) * 0.02;
    const mid = (c: number): [number, number] => [(c % W) + 0.5 + off, H - Math.floor(c / W) - 0.26 + off * 0.7];
    for (let s = 0; s + 1 < r.path.length; s++) {
      const [ax, ay] = mid(r.path[s]);
      const [bx, by] = mid(r.path[s + 1]);
      const run = (cell: number, x0: number, y0: number, x1: number, y1: number, v: number) =>
        k.with({ cell, part: LINES_FROM + i, fx: FX.line, value: v, room: rects[room[cell]] }, () => {
          const flat = Math.abs(x1 - x0) > Math.abs(y1 - y0);
          const pad = thick;
          k.box((x0 + x1) / 2, (y0 + y1) / 2, z, flat ? Math.abs(x1 - x0) + pad * 2 : thick * 2, flat ? thick * 2 : Math.abs(y1 - y0) + pad * 2, thick * 2, of, thick * 0.6);
        });
      run(r.path[s], ax, ay, (ax + bx) / 2, (ay + by) / 2, s);
      run(r.path[s + 1], (ax + bx) / 2, (ay + by) / 2, bx, by, s + 0.5);
    }
  });

  design.parts.forEach((p, i) => {
    const s = spec[p.kind];
    const [w, h] = size(p.kind, p.turn);
    const first = p.y * W + p.x;
    const Y = H - p.y - h;
    const grounded = at(p.x, p.y + h) !== at(p.x, p.y);
    const turn = s.mount === "facing_out" ? p.turn : 0;
    k.with({ cell: first, part: i, room: rects[room[first]] ?? null }, () => {
      const side = finSide(at, p.x, p.y);
      k.turned(turn, s.w, s.h, p.x, Y, () => model(k, p.kind, side, grounded && turn % 2 === 0 ? FLOOR : 0.02));
      if (!grounded) {
        k.box(p.x + w / 2, Y + 0.015, -0.62, w * 0.94, 0.05, 0.72, "iron", 0.012);
        for (const sx of [-1, 1]) k.box(p.x + w / 2 + sx * w * 0.42, Y - 0.08, -0.82, 0.05, 0.2, 0.34, "iron", 0.012);
      }
    });
  });
  k.outside();

  const p = paints();
  const mesh = new Mesh(k.geometry(), p.material);
  mesh.frustumCulled = false;
  const group = new Group();
  group.add(mesh);
  for (const q of design.parts) for (const [x, y] of cells(q)) p.soft[(y * W + x) * 4 + 2] = 255;
  const calm = () => {
    for (let c = 0; c < W * H; c++) {
      p.cells.set([0, 1, 1, room[c] < 0 ? 1 : 8], c * 4);
      p.soft[c * 4] = p.soft[c * 4 + 1] = 0;
    }
    design.parts.forEach((q, i) => {
      p.parts.set([1, 0, 0, 1], i * 4);
      p.parts.set([1, 0, 0, q.kind === "burner" || q.kind === "engine" ? 0.12 : 0.9], (SLOTS + i) * 4);
    });
    report.routes.forEach((_, i) => {
      if (LINES_FROM + i < SLOTS) p.parts.set([1, 0.6, 0, 0], (LINES_FROM + i) * 4);
    });
    p.push();
  };
  calm();
  return {
    group,
    mesh,
    paints: p,
    calm,
    dispose() {
      mesh.geometry.dispose();
      p.dispose();
    },
  };
}

function inside(k: Clay, x: number, y: number, Y: number, here: number, at: At, low: Of, right: Set<number>, below: Set<number>, r: Design["rooms"][number]) {
  const cell = y * W + x;
  const bottom = at(x, y + 1) !== here;
  const top = at(x, y - 1) !== here;
  if (bottom) {
    k.quad([x, Y, DEEP], [x + 1, Y, DEEP], [x + 1, Y + 0.42, DEEP], [x, Y + 0.42, DEEP], [0, 0, 1], low);
    k.quad([x, Y + 0.42, DEEP], [x + 1, Y + 0.42, DEEP], [x + 1, Y + 1, DEEP], [x, Y + 1, DEEP], [0, 0, 1], "wallA");
    k.box(x + 0.5, Y + 0.43, DEEP + 0.025, 1, 0.05, 0.05, "grey", 0.012);
    k.with({ fx: FX.trim }, () => k.box(x + 0.5, Y + FLOOR + 0.035, DEEP + 0.03, 0.8, 0.022, 0.02, "cyan", 0));
  } else k.quad([x, Y, DEEP], [x + 1, Y, DEEP], [x + 1, Y + 1, DEEP], [x, Y + 1, DEEP], [0, 0, 1], "wallA");
  if (x > r.x) k.box(x, Y + 0.5, DEEP + 0.035, 0.075, 1, 0.07, "wallB", 0.02);
  if (bottom) {
    const deck = (cx: number, w: number) => {
      k.box(cx, Y + FLOOR / 2, DEEP / 2, w, FLOOR, -DEEP, "deck", 0);
      k.box(cx, Y + FLOOR / 2, 0.012, w, FLOOR, 0.03, "grey", 0.01);
    };
    if (below.has(cell)) {
      deck(x + 0.1, 0.2);
      deck(x + 0.9, 0.2);
      k.box(x + 0.5, Y + FLOOR / 2, DEEP + 0.07, 0.62, FLOOR, 0.14, "deck", 0);
      for (const s of [0.215, 0.785]) k.box(x + s, Y + FLOOR / 2, -0.45, 0.03, FLOOR + 0.02, 0.9, "yellow", 0.004);
    } else deck(x + 0.5, 1);
  }
  if (top) {
    const open = y > 0 && below.has(cell - W);
    if (open) for (const s of [0.1, 0.9]) k.box(x + s, Y + 0.975, DEEP / 2, 0.2, 0.05, -DEEP, "wallB", 0);
    else {
      k.box(x + 0.5, Y + 0.975, DEEP / 2, 1, 0.05, -DEEP, "wallB", 0);
      k.pipe([[x, Y + 0.88, -0.86], [x + 1, Y + 0.88, -0.86]], 0.045, "steel", 8);
      k.pipe([[x, Y + 0.9, -0.74], [x + 1, Y + 0.9, -0.74]], 0.024, "copper", 6);
      k.box(x + 0.5, Y + 0.9, -0.8, 0.05, 0.14, 0.24, "grey", 0.01);
      const a = Math.max(x, r.x + 0.28);
      const b = Math.min(x + 1, r.x + r.w - 0.28);
      k.with({ fx: FX.lamp }, () => k.box((a + b) / 2, Y + 0.93, -0.34, b - a, 0.035, 0.09, "lamp", 0));
      k.box((a + b) / 2, Y + 0.952, -0.34, b - a, 0.03, 0.17, "grey", 0.008);
    }
  }
  for (const s of [-1, 1]) {
    if (at(x + s, y) === here) continue;
    const door = s > 0 ? right.has(cell) : right.has(cell - 1);
    const wx = x + 0.5 + s * 0.465;
    if (door) {
      k.box(wx, Y + 0.94, DEEP / 2, 0.07, 0.12, -DEEP, "wallB", 0);
      k.box(wx, Y + 0.45, DEEP + 0.07, 0.09, 0.9, 0.14, "hazard", 0.012);
      k.box(wx, Y + 0.87, DEEP / 2, 0.09, 0.05, -DEEP, "grey", 0.01);
      k.with({ fx: FX.trim }, () => k.box(wx - s * 0.045, Y + 0.87, DEEP / 2, 0.012, 0.022, 0.5, "green", 0));
    } else k.box(wx, Y + 0.5, DEEP / 2, 0.07, 1, -DEEP, "wallB", 0);
  }
}

function fitting(k: Clay, x: number, y: number, Y: number, bottom: boolean, hatch: boolean, ladder: boolean) {
  if (ladder || hatch) return;
  const pick = Math.floor(odd(x, y, 5) * 11);
  const z = DEEP + 0.03;
  if (bottom && (pick === 0 || pick === 1)) {
    for (const s of [0.27, 0.73]) {
      k.box(x + s, Y + 0.46, z + 0.09, 0.4, 0.74, 0.2, "wallB", 0.02);
      k.box(x + s, Y + 0.68, z + 0.2, 0.22, 0.03, 0.02, "black", 0);
      k.box(x + s, Y + 0.63, z + 0.2, 0.22, 0.03, 0.02, "black", 0);
      k.box(x + s + 0.12, Y + 0.44, z + 0.2, 0.025, 0.12, 0.03, "steel", 0.006);
    }
  } else if (bottom && pick === 2) {
    k.box(x + 0.34, Y + 0.25, z + 0.2, 0.46, 0.32, 0.36, "olive", 0.03);
    k.box(x + 0.34, Y + 0.25, z + 0.385, 0.3, 0.05, 0.015, "black", 0);
    k.box(x + 0.76, Y + 0.21, z + 0.17, 0.3, 0.25, 0.3, "grey", 0.03);
    k.box(x + 0.36, Y + 0.53, z + 0.18, 0.34, 0.22, 0.3, "grey", 0.03);
  } else if (pick === 3 || pick === 4) {
    k.tube([x + 0.5, Y + 0.6, z - 0.02], [x + 0.5, Y + 0.6, z + 0.05], 0.27, 0.27, "iron", 20);
    k.tube([x + 0.5, Y + 0.6, z + 0.04], [x + 0.5, Y + 0.6, z + 0.06], 0.2, 0.2, "glass", 20);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.tube([x + 0.5 + Math.cos(a) * 0.235, Y + 0.6 + Math.sin(a) * 0.235, z + 0.05], [x + 0.5 + Math.cos(a) * 0.235, Y + 0.6 + Math.sin(a) * 0.235, z + 0.07], 0.016, 0.012, "steel", 6);
    }
  } else if (pick === 5) {
    k.box(x + 0.5, Y + 0.62, z + 0.03, 0.56, 0.36, 0.06, "grey", 0.02);
    k.with({ fx: FX.trim }, () => k.box(x + 0.4, Y + 0.64, z + 0.065, 0.28, 0.24, 0.01, "screen", 0));
    for (let i = 0; i < 3; i++) k.box(x + 0.66, Y + 0.54 + i * 0.09, z + 0.07, 0.07, 0.04, 0.02, i === 1 ? "orange" : "iron", 0.006);
    k.pipe([[x + 0.3, Y + 0.44, z + 0.02], [x + 0.3, Y + 0.2, z + 0.02], [x + 0.1, Y + 0.14, z + 0.02]], 0.02, "black", 6);
  } else if (pick === 6) {
    for (const s of [0.3, 0.44]) k.pipe([[x + s, Y + 0.04, z + 0.05], [x + s, Y + 0.96, z + 0.05]], 0.038, s < 0.4 ? "steel" : "copper", 8);
    k.box(x + 0.37, Y + 0.3, z + 0.06, 0.3, 0.06, 0.1, "iron", 0.012);
    k.tube([x + 0.3, Y + 0.6, z + 0.1], [x + 0.3, Y + 0.6, z + 0.15], 0.1, 0.1, "red", 12);
  } else if (pick === 7) {
    k.box(x + 0.5, Y + 0.6, z + 0.015, 0.7, 0.44, 0.03, "grey", 0.012);
    for (let i = 0; i < 5; i++) k.box(x + 0.5, Y + 0.44 + i * 0.08, z + 0.035, 0.58, 0.035, 0.02, "black", 0.004);
  }
}

const RIM: [number, number][] = [
  [0, 0.0],
  [0.045, 0.1],
  [0.3, 0.1],
  [0.44, -0.06],
  [0.44, -1.12],
];
const OCT = Math.tan(Math.PI / 8);

function hull(k: Clay, x: number, y: number, at: At, coat: Coat, busy: Set<number>) {
  const solid = (dx: number, dy: number) => at(x + dx, y + dy) >= 0;
  const Y = H - y - 1;
  const sides: { n: [number, number]; t: [number, number] }[] = [
    { n: [1, 0], t: [0, 1] },
    { n: [0, 1], t: [-1, 0] },
    { n: [-1, 0], t: [0, -1] },
    { n: [0, -1], t: [1, 0] },
  ];
  sides.forEach(({ n, t }, s) => {
    if (solid(n[0], -n[1])) return;
    const mid = [x + 0.5 + n[0] * 0.5, Y + 0.5 + n[1] * 0.5];
    const stretch = (sign: number) => {
      const [tx, ty] = [t[0] * sign, t[1] * sign];
      if (solid(n[0] + tx, -(n[1] + ty))) return -1;
      if (solid(tx, -ty)) return 0;
      return OCT;
    };
    const [a, b] = [stretch(-1), stretch(1)];
    const point = (o: number, z: number, end: number, sign: number): [number, number, number] => {
      const along = sign * (0.5 + o * end);
      return [mid[0] + n[0] * o + t[0] * along, mid[1] + n[1] * o + t[1] * along, z];
    };
    const paint = (i: number, seed: number): Of => (i === 0 ? "black" : i === 1 ? (seed > 0.86 ? coat.trim : coat.hull) : i === 2 ? coat.dark : coat.hull);
    const tone = odd(x, y, s);
    for (let i = 0; i + 1 < RIM.length; i++) {
      const [[o0, z0], [o1, z1]] = [RIM[i], RIM[i + 1]];
      const [du, dz] = [o1 - o0, z1 - z0];
      const l = Math.hypot(du, dz);
      const nn: [number, number, number] = [(n[0] * -dz) / l, (n[1] * -dz) / l, du / l];
      if (i === 0) nn[0] = -n[0] * 0.8, nn[1] = -n[1] * 0.8, nn[2] = 0.6;
      k.quad(point(o0, z0, a, -1), point(o0, z0, b, 1), point(o1, z1, b, 1), point(o1, z1, a, -1), nn, paint(i, tone));
      if (b === OCT) {
        const c = [mid[0] + t[0] * 0.5, mid[1] + t[1] * 0.5];
        const p = (o: number, z: number): [number, number, number] => [c[0] + n[0] * o + t[0] * o * OCT, c[1] + n[1] * o + t[1] * o * OCT, z];
        const q = (o: number, z: number): [number, number, number] => [c[0] + t[0] * o + n[0] * o * OCT, c[1] + t[1] * o + n[1] * o * OCT, z];
        const m = [(n[0] + t[0]) * Math.SQRT1_2, (n[1] + t[1]) * Math.SQRT1_2];
        k.quad(p(o0, z0), q(o0, z0), q(o1, z1), p(o1, z1), [(m[0] * -dz) / l, (m[1] * -dz) / l, du / l], i === 0 ? "black" : i === 2 ? coat.dark : coat.hull);
      }
    }
    const taken = busy.has((y - n[1]) * 64 + x + n[0]);
    if (!taken && a >= 0 && b >= 0) greeble(k, x, y, s, mid, n, t, coat, tone);
    if (b < 0) {
      const e = [x + n[0], y - n[1]];
      const clear = !busy.has(e[1] * 64 + e[0]);
      const c = [mid[0] + t[0] * 0.5, mid[1] + t[1] * 0.5];
      if (clear) {
        const reach = 1.0;
        const pts: [number, number][] = [
          [c[0], c[1]],
          [c[0] - t[0] * reach, c[1] - t[1] * reach],
          [c[0] - t[0] * reach + n[0] * 0.44, c[1] - t[1] * reach + n[1] * 0.44],
          [c[0] + n[0] * reach - t[0] * 0.44, c[1] + n[1] * reach - t[1] * 0.44],
          [c[0] + n[0] * reach, c[1] + n[1] * reach],
        ];
        k.prism(pts, -1.05, 0.13, coat.hull, 0.05);
        const g: [number, number][] = pts.map(([px, py]) => {
          const [gx, gy] = [c[0] - t[0] * 0.36 + n[0] * 0.36, c[1] - t[1] * 0.36 + n[1] * 0.36];
          return [gx + (px - gx) * 0.58, gy + (py - gy) * 0.58];
        });
        k.prism(g, 0.1, 0.16, coat.dark, 0.025);
      }
    }
  });
}

function greeble(k: Clay, x: number, y: number, s: number, mid: number[], n: [number, number], t: [number, number], coat: Coat, tone: number) {
  const place = (along: number, out: number): [number, number] => [mid[0] + t[0] * along + n[0] * out, mid[1] + t[1] * along + n[1] * out];
  const block = (along: number, out: number, z: number, wide: number, tall: number, deep: number, of: Of, bevel = 0.02) => {
    const [cx, cy] = place(along, out);
    k.box(cx, cy, z, Math.abs(t[0]) * wide + Math.abs(n[0]) * tall, Math.abs(t[1]) * wide + Math.abs(n[1]) * tall, deep, of, bevel);
  };
  const pick = Math.floor(odd(x, y, s + 11) * 9);
  block(0, 0.175, 0.112, 0.84, 0.13, 0.03, tone > 0.5 ? coat.dark : coat.hull, 0.012);
  if (pick === 0) {
    block(-0.1, 0.5, -0.5, 0.46, 0.16, 0.5, coat.dark, 0.04);
    for (let i = 0; i < 4; i++) block(-0.25 + i * 0.1, 0.59, -0.5, 0.04, 0.04, 0.4, "black", 0);
  } else if (pick === 1) {
    block(0.1, 0.49, -0.4, 0.3, 0.12, 0.4, "iron", 0.03);
    const [ax, ay] = place(0.1, 0.55);
    const [bx, by] = place(0.1, 0.72);
    k.tube([ax, ay, -0.4], [bx, by, -0.4], 0.07, 0.11, "gun", 10, false);
  } else if (pick === 2) {
    const [ax, ay] = place(-0.2, 0.44);
    const [bx, by] = place(-0.2, 1.15);
    k.tube([ax, ay, -0.5], [bx, by, -0.5], 0.03, 0.012, "steel", 6);
    const [cx, cy] = place(0.0, 0.44);
    const [dx, dy] = place(0.0, 0.86);
    k.tube([cx, cy, -0.62], [dx, dy, -0.62], 0.022, 0.012, "steel", 6);
    block(-0.1, 0.48, -0.55, 0.4, 0.08, 0.3, coat.dark, 0.02);
  } else if (pick === 3) {
    const [cx, cy] = place(0, 0.45);
    k.ball(cx, cy, -0.45, 0.15, 0.15, 0.15, "glass", 12, 8);
    block(0, 0.46, -0.45, 0.4, 0.06, 0.4, "iron", 0.015);
  } else if (pick === 4) {
    for (const z of [-0.25, -0.75]) {
      const [ax, ay] = place(-0.36, 0.55);
      const [bx, by] = place(0.36, 0.55);
      k.tube([ax, ay, z], [bx, by, z], 0.022, 0.022, "steel", 6);
      for (const a of [-0.36, 0.36]) {
        const [px, py] = place(a, 0.44);
        const [qx, qy] = place(a, 0.55);
        k.tube([px, py, z], [qx, qy, z], 0.022, 0.022, "steel", 6);
      }
    }
  } else if (pick === 5) {
    block(0, 0.48, -0.6, 0.72, 0.1, 0.66, coat.hull, 0.035);
    block(0, 0.55, -0.6, 0.4, 0.06, 0.4, coat.dark, 0.02);
  } else if (pick === 6) {
    block(0.2, 0.175, 0.13, 0.05, 0.05, 0.03, s === 1 ? "green" : "ember", 0);
    block(-0.18, 0.47, -0.5, 0.3, 0.08, 0.3, "iron", 0.02);
  }
}

function plate(k: Clay, x: number, Y: number, y: number, at: At) {
  const edge = (dx: number, dy: number) => (at(x + dx, y + dy) >= 0 ? 0.012 : 0.03);
  const [l, r, u, d] = [edge(-1, 0), edge(1, 0), edge(0, -1), edge(0, 1)];
  const cx = x + 0.5 + (l - r) / 2;
  const cy = Y + 0.5 + (d - u) / 2;
  const c = 0.16;
  const [w, h] = [(1 - l - r) / 2, (1 - u - d) / 2];
  const cut = (sx: number, sy: number) => (at(x + sx, y) < 0 && at(x, y - sy) < 0 ? c : 0.03);
  const pts: [number, number][] = [];
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]) {
    const q = cut(sx, sy);
    const [a, b]: [number, number][] = [
      [cx + sx * w, cy + sy * (h - q)],
      [cx + sx * (w - q), cy + sy * h],
    ];
    pts.push(...(sx * sy > 0 ? [a, b] : [b, a]));
  }
  k.prism(pts, -1.08, 0.12, "armour", 0.05);
  k.prism(
    pts.map(([px, py]) => [cx + (px - cx) * 0.7, cy + (py - cy) * 0.7]),
    0.1,
    0.16,
    "armour",
    0.03,
  );
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])
    k.tube([cx + sx * 0.37, cy + sy * 0.37, 0.11], [cx + sx * 0.37, cy + sy * 0.37, 0.15], 0.035, 0.028, "iron", 6);
}

export function buildPart(kind: Kind, side: Side, turn = 0): Clay {
  const k = new Clay();
  const s = spec[kind];
  k.with({ part: 0 }, () => k.turned(turn, s.w, s.h, 0, 0, () => model(k, kind, side, FLOOR)));
  return k;
}
