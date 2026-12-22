import { Group, Mesh } from "three";
import { cells, type Design, type Flow, H, type Kind, type Report, spec, W } from "../rules";
import { Clay, FX } from "./clay";
import { C, model, type Side } from "./models";
import { LINES_FROM, type Paints, paints } from "./shade";

export type Coat = { hull: string; belly: string; cut: string; flag: string };
export const COATS: Coat[] = [
  { hull: "#e9e4d2", belly: "#c2432a", cut: "#f3efe0", flag: "#dfa32c" },
  { hull: "#d79a2b", belly: "#2f3b3e", cut: "#ecb84a", flag: "#c2432a" },
];

const WALLS: Record<string, [string, string]> = {
  guns: ["#d9cdb4", "#9c5242"],
  machines: ["#cfd6c4", "#587c68"],
  living: ["#ddd0ae", "#a8763a"],
  helm: ["#cdd5d6", "#4a708a"],
  stores: ["#cbc8bb", "#6f7072"],
};
const USE: Record<Kind, keyof typeof WALLS> = {
  reactor: "machines",
  battery: "machines",
  engine: "machines",
  helm: "helm",
  cannon: "guns",
  long_gun: "guns",
  burner: "guns",
  rack: "guns",
  scatter: "guns",
  dust: "guns",
  magazine: "stores",
  radiator: "machines",
  water: "stores",
  cabin: "living",
  air: "living",
};
export const FLOWS: Record<Flow, string> = { power: "#f2c230", heat: "#6fc3d8", charges: "#d0644a" };

const FLOOR = 0.07;
const DEEP = -1.02;
const SKIN = 0.17;

export type ShipMesh = {
  group: Group;
  mesh: Mesh;
  paints: Paints;
  calm(): void;
  dispose(): void;
};

export function grid(design: Design): Int16Array {
  const room = new Int16Array(W * H).fill(-1);
  for (const [x, y] of design.plates) if (x >= 0 && y >= 0 && x < W && y < H) room[y * W + x] = 1000;
  design.rooms.forEach((r, i) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) room[y * W + x] = i;
  });
  return room;
}

export function finSide(at: (x: number, y: number) => number, x: number, y: number): Side {
  const clear = (px: number, py: number) => at(px, py) < 0 && at(px, py + 1) < 0;
  if (clear(x - 1, y)) return "left";
  if (clear(x + 1, y)) return "right";
  if (at(x, y - 1) < 0) return "up";
  if (at(x, y + 2) < 0) return "down";
  return at(x - 1, y) < 0 || at(x - 1, y + 1) < 0 ? "left" : "right";
}

function shift(k: Clay, x: number, y: number, draw: () => void) {
  const from = k.pos.length;
  draw();
  for (let i = from; i < k.pos.length; i += 3) {
    k.pos[i] += x;
    k.pos[i + 1] += y;
  }
  for (let i = (from / 3) * 4; i < k.tag.length; i += 4) if (k.tag[i + 2] === FX.flame) k.tag[i + 3] += y;
}

export function buildShip(design: Design, report: Report, coat: Coat): ShipMesh {
  const k = new Clay();
  const room = grid(design);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : room[y * W + x]);
  const rects = design.rooms.map((r) => [r.x, H - r.y - r.h, r.x + r.w, H - r.y] as [number, number, number, number]);
  const uses = design.rooms.map((r) => {
    const score: Record<string, number> = {};
    for (const p of design.parts) {
      if (p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h) {
        const s = spec[p.kind];
        score[USE[p.kind]] = (score[USE[p.kind]] ?? 0) + s.w * s.h;
      }
    }
    return Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "living";
  });
  const right = new Set(report.doors.filter((d) => !d.down).map((d) => d.y * W + d.x));
  const below = new Set(report.doors.filter((d) => d.down).map((d) => d.y * W + d.x));
  const rows = [...room.keys()].filter((c) => room[c] >= 0).map((c) => Math.floor(c / W));
  const low = Math.max(...rows, 0);
  const high = Math.min(...rows, H);
  const line = high + (low - high + 1) * 0.62;

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const here = at(x, y);
      if (here < 0) continue;
      const cell = y * W + x;
      const Y = H - y - 1;
      if (here === 1000) {
        k.with({ cell }, () => plate(k, x, Y, at, y));
        continue;
      }
      const rect = rects[here];
      const [upper, lower] = WALLS[uses[here]];
      const bottom = at(x, y + 1) !== here;
      const top = at(x, y - 1) !== here;
      k.with({ cell, room: rect }, () => {
        if (bottom) {
          k.face([[x, Y, DEEP], [x + 1, Y, DEEP], [x + 1, Y + 0.46, DEEP], [x, Y + 0.46, DEEP]], [0, 0, 1], lower);
          k.face([[x, Y + 0.46, DEEP], [x + 1, Y + 0.46, DEEP], [x + 1, Y + 1, DEEP], [x, Y + 1, DEEP]], [0, 0, 1], upper);
          k.box(x + 0.5, Y + 0.47, DEEP + 0.02, 1, 0.035, 0.03, C.cream, 0);
        } else {
          k.face([[x, Y, DEEP], [x + 1, Y, DEEP], [x + 1, Y + 1, DEEP], [x, Y + 1, DEEP]], [0, 0, 1], upper);
        }
        const hatch = below.has(cell);
        const deck = "#7d7668";
        if (bottom) {
          if (hatch) {
            for (const s of [0.09, 0.91]) k.box(x + s, Y + FLOOR / 2, DEEP / 2, 0.18, FLOOR, -DEEP, deck, 0);
            k.box(x + 0.5, Y + FLOOR / 2, DEEP + 0.1, 0.66, FLOOR, 0.2, deck, 0);
          } else k.box(x + 0.5, Y + FLOOR / 2, DEEP / 2, 1, FLOOR, -DEEP, deck, 0);
        }
        if (top) {
          const over = y > 0 && below.has(cell - W);
          if (over) for (const s of [0.09, 0.91]) k.box(x + s, Y + 0.98, DEEP / 2, 0.18, 0.04, -DEEP, "#b9b5a5", 0);
          else k.box(x + 0.5, Y + 0.98, DEEP / 2, 1, 0.04, -DEEP, "#b9b5a5", 0);
        }
        for (const s of [-1, 1]) {
          const other = at(x + s, y);
          if (other === here) continue;
          const door = s > 0 ? right.has(cell) : right.has(cell - 1);
          const wx = x + 0.5 + s * 0.47;
          if (door) {
            k.box(wx, Y + 0.93, DEEP / 2, 0.06, 0.14, -DEEP, upper, 0);
            k.box(wx, Y + 0.45, DEEP + 0.06, 0.1, 0.84, 0.12, C.mustard, 0.01);
            k.box(wx, Y + 0.87, DEEP / 2, 0.1, 0.06, -DEEP, C.mustard, 0.01);
          } else {
            k.box(wx, Y + 0.5, DEEP / 2, 0.06, 1, -DEEP, upper, 0);
          }
        }
        if (top) {
          const r = design.rooms[here];
          const n = Math.max(1, Math.floor(r.w / 3 + 0.5));
          const gap = r.w / n;
          for (let i = 0; i < n; i++) {
            const lx = r.x + (i + 0.5) * gap;
            if (lx >= x && lx < x + 1) k.with({ fx: FX.lamp }, () => k.box(Math.min(lx, x + 0.75), Y + 0.93, -0.42, 0.44, 0.06, 0.16, "#f2e6bf", 0.01));
          }
        }
      });
      const hull = y >= line ? coat.belly : coat.hull;
      k.with({ cell }, () => skin(k, x, Y, y, at, hull, coat));
    }

  for (const d of report.doors) {
    if (!d.down) continue;
    const under = at(d.x, d.y + 1);
    for (let y = d.y + 1; at(d.x, y) === under && y < H; y++) {
      const Y = H - y - 1;
      k.with({ cell: y * W + d.x, room: rects[under] }, () => {
        for (const s of [0.3, 0.7]) k.box(d.x + s, Y + 0.5, -0.93, 0.04, 1, 0.05, C.mustard, 0);
        for (let i = 0; i < 4; i++) k.box(d.x + 0.5, Y + 0.14 + i * 0.25, -0.92, 0.4, 0.04, 0.05, C.mustard, 0);
      });
    }
  }

  report.routes.slice(0, 64).forEach((r, i) => {
    const off = { power: 0.0, heat: -0.13, charges: 0.13 }[r.flow] + ((i % 3) - 1) * 0.035;
    const thick = { power: 0.028, heat: 0.05, charges: 0.055 }[r.flow];
    const z = -0.97 + (i % 4) * 0.015;
    const mid = (c: number): [number, number] => [(c % W) + 0.5 + off, H - Math.floor(c / W) - 0.28 + off * 0.8];
    for (let s = 0; s + 1 < r.path.length; s++) {
      const [ax, ay] = mid(r.path[s]);
      const [bx, by] = mid(r.path[s + 1]);
      const half = [(ax + bx) / 2, (ay + by) / 2];
      const run = (cell: number, x0: number, y0: number, x1: number, y1: number, v: number) =>
        k.with({ cell, part: LINES_FROM + i, fx: FX.line, value: v, room: rects[room[cell]] }, () =>
          k.box((x0 + x1) / 2, (y0 + y1) / 2, z, Math.abs(x1 - x0) + thick * 2, Math.abs(y1 - y0) + thick * 2, thick * 2, FLOWS[r.flow], 0),
        );
      run(r.path[s], ax, ay, half[0], half[1], s);
      run(r.path[s + 1], half[0], half[1], bx, by, s + 0.5);
    }
  });

  design.parts.forEach((p, i) => {
    const s = spec[p.kind];
    const first = p.y * W + p.x;
    const Y = H - p.y - s.h;
    const grounded = at(p.x, p.y + s.h) !== at(p.x, p.y);
    k.with({ cell: first, part: i, room: rects[room[first]] ?? null }, () => {
      const side = finSide(at, p.x, p.y);
      shift(k, p.x, Y, () => model(k, p.kind, side, grounded ? FLOOR : 0.02));
      if (!grounded) k.box(p.x + s.w / 2, Y + 0.0, -0.6, s.w * 0.9, 0.05, 0.7, C.steel, 0.01);
    });
  });
  outside(k, design);

  const tops = [...room.keys()].filter((c) => room[c] >= 0 && room[c] < 1000 && Math.floor(c / W) === high);
  const perch = tops.find((c) => !design.parts.some((p) => p.kind === "rack" && c % W === p.x) && !design.parts.some((p) => p.kind === "radiator" && c % W === p.x));
  if (perch !== undefined) {
    const x = (perch % W) + 0.35;
    const y = H - high + SKIN;
    k.with({ cell: perch }, () => {
      k.tube([x, y, -0.5], [x, y + 1.5, -0.5], 0.05, 0.025, C.pale, 6);
      k.box(x + 0.32, y + 1.32, -0.5, 0.6, 0.28, 0.02, coat.flag, 0);
      k.tube([x - 0.22, y + 0.9, -0.5], [x + 0.22, y + 0.9, -0.5], 0.02, 0.02, C.pale, 5);
    });
  }

  const p = paints();
  const mesh = new Mesh(k.geometry(), p.material);
  mesh.frustumCulled = false;
  const group = new Group();
  group.add(mesh);
  const calm = () => {
    for (let c = 0; c < W * H; c++) p.cells.set([0, 1, 1, room[c] < 0 ? 1 : 8], c * 4);
    p.soft.fill(0);
    design.parts.forEach((q, i) => {
      p.parts.set([1, 0, 0, 1], i * 4);
      p.parts.set([1, 0, 0, 0.8], (128 + i) * 4);
    });
    report.routes.forEach((_, i) => {
      if (LINES_FROM + i < 128) p.parts.set([1, 0.6, 0, 0], (LINES_FROM + i) * 4);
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

function outside(k: Clay, design: Design) {
  const touched = new Set(design.parts.flatMap((p) => cells(p)).map(([x, y]) => y * W + x));
  void touched;
  for (let i = 0; i < k.pos.length / 3; i += 3) {
    const t = (i / 1) * 4;
    if (k.room[t] >= k.room[t + 2]) continue;
    let out = 0;
    for (let v = 0; v < 3; v++) {
      const [x, y] = [k.pos[(i + v) * 3], k.pos[(i + v) * 3 + 1]];
      const r = (i + v) * 4;
      if (x < k.room[r] - 0.02 || x > k.room[r + 2] + 0.02 || y < k.room[r + 1] - 0.02 || y > k.room[r + 3] + 0.02) out++;
    }
    if (out >= 2) for (let v = 0; v < 3; v++) k.room[(i + v) * 4 + 2] = k.room[(i + v) * 4] - 1;
  }
}

function skin(k: Clay, x: number, Y: number, y: number, at: (x: number, y: number) => number, hull: string, coat: Coat) {
  const open = (dx: number, dy: number) => at(x + dx, y + dy) < 0;
  const deep = -DEEP + 0.12;
  const z = -deep / 2 + 0.03;
  const t = SKIN;
  const rim = (cx: number, cy: number, w: number, h: number) => {
    k.box(cx, cy, z, w, h, deep, hull, 0);
    k.box(cx, cy, 0.045, w, h, 0.03, coat.cut, 0);
  };
  if (open(-1, 0)) rim(x - t / 2, Y + 0.5, t, 1);
  if (open(1, 0)) rim(x + 1 + t / 2, Y + 0.5, t, 1);
  if (open(0, -1)) rim(x + 0.5, Y + 1 + t / 2, 1, t);
  if (open(0, 1)) rim(x + 0.5, Y - t / 2, 1, t);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      if (!open(sx, 0) || !open(0, sy)) continue;
      const cx = x + (sx > 0 ? 1 : 0);
      const cy = Y + (sy < 0 ? 1 : 0);
      const seg = 5;
      const from = sx > 0 ? (sy < 0 ? 0 : -Math.PI / 2) : sy < 0 ? Math.PI / 2 : Math.PI;
      for (let i = 0; i < seg; i++) {
        const a = from + (i / seg) * (Math.PI / 2);
        const b = from + ((i + 1) / seg) * (Math.PI / 2);
        const [ca, sa, cb, sb] = [Math.cos(a) * t, Math.sin(a) * t, Math.cos(b) * t, Math.sin(b) * t];
        k.tri([cx, cy, 0.06], [cx + ca, cy + sa, 0.06], [cx + cb, cy + sb, 0.06], [0, 0, 1], [0, 0, 1], [0, 0, 1], coat.cut);
        const m = (a + b) / 2;
        k.face([[cx + ca, cy + sa, 0.06], [cx + cb, cy + sb, 0.06], [cx + cb, cy + sb, -deep], [cx + ca, cy + sa, -deep]], [Math.cos(m), Math.sin(m), 0], hull);
      }
    }
}

function plate(k: Clay, x: number, Y: number, at: (x: number, y: number) => number, y: number) {
  const l = at(x - 1, y) >= 0 ? 0 : 0.05;
  const r = at(x + 1, y) >= 0 ? 0 : 0.05;
  const u = at(x, y - 1) >= 0 ? 0 : 0.05;
  const d = at(x, y + 1) >= 0 ? 0 : 0.05;
  k.box(x + 0.5 + (l - r) / 2, Y + 0.5 + (d - u) / 2, -0.48, 1 - l - r, 1 - u - d, 1.08, "#6d7a80", 0.05);
  k.box(x + 0.5, Y + 0.5, 0.07, 0.72, 0.72, 0.05, "#7f8d92", 0.03);
  for (const [px, py] of [
    [0.22, 0.22],
    [0.78, 0.22],
    [0.22, 0.78],
    [0.78, 0.78],
  ])
    k.tube([x + px, Y + py, 0.08], [x + px, Y + py, 0.13], 0.05, 0.035, "#aab4b4", 6);
}

export function buildPart(kind: Kind, side: Side): Clay {
  const k = new Clay();
  k.with({ part: 0 }, () => model(k, kind, side, FLOOR));
  return k;
}
