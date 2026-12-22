import { Color, Group, Mesh, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { begin, cells, type Design, H, type Kind, outward, type Report, size, spec, W } from "../rules";
import { Bits } from "./bits";
import { type Body, Crew } from "./figures";
import { BEAM, FLASH, Haze, PLUME, SMOKE, SPARK } from "./haze";
import { Ink } from "./ink";
import { Reading } from "./reading";
import { LINES_FROM, type Paints, paints, SLOTS } from "./shade";
import { buildPart, buildShip, COATS, finSide, grid, type ShipMesh } from "./ship";
import { Rocks, Sky } from "./sky";

export type Side = 0 | 1;
type Pose = { x: number; y: number; cos: number; sin: number; way: number; flip: number; cx: number; cy: number };
type Hull = { design: Design; report: Report; mesh: ShipMesh; group: Group; inner: Group; ink: Ink; under: Ink; box: { left: number; right: number; top: number; bottom: number }; recoil: Float32Array; cells: Int16Array; pose: Pose };
type Streak = { x0: number; y0: number; x1: number; y1: number; age: number; life: number; thick: number; tint: [number, number, number] };
type View = { x: number; y: number; s: number; l: number; t: number; w: number; h: number; fresh: boolean };
export type Inset = { l: number; t: number; r: number; b: number };

const KINDS = begin.parts.map((p) => p.kind);
const PIVOT = -0.5;

function extent(d: Design) {
  let [left, right, top, bottom] = [W, 0, H, 0];
  const grow = (x: number, y: number, w: number, h: number) => {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
  };
  for (const r of d.rooms) grow(r.x, r.y, r.w, r.h);
  for (const [x, y] of d.plates) grow(x, y, 1, 1);
  return right > left ? { left, right, top, bottom } : { left: 5, right: 11, top: 4, bottom: 8 };
}

export class Stage {
  private gl: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(17, 1, 1, 4000);
  private sky: Sky;
  private rocks: Rocks;
  private crew: Crew;
  private bits: Bits;
  haze: Haze;
  private world: Ink;
  hulls: [Hull | null, Hull | null] = [null, null];
  mode: "build" | "fight" = "build";
  inset: Inset = { l: 0, t: 0, r: 0, b: 0 };
  now = new Reading();
  was = new Reading();
  alpha = 1;
  live = false;
  zoom = 1;
  panX = 0;
  panY = 0;
  paint: ((stage: Stage) => void) | null = null;
  pick: [number, number] = [-9, -9];
  split = false;
  private views: [View, View] = [
    { x: 0, y: 0, s: 30, l: 0, t: 0, w: 1, h: 1, fresh: true },
    { x: 0, y: 0, s: 30, l: 0, t: 0, w: 1, h: 1, fresh: true },
  ];
  private held: { key: string; mesh: Mesh; look: Paints } | null = null;
  private slide = 0;
  private time = 0;
  private streaks: Streak[] = [];
  private beats = new Map<string, { x: number; y: number; beat: number }>();
  private size = { w: 1, h: 1 };
  private motes = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), s: Math.random() }));
  frames: number[] = [];

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.gl.setClearColor(new Color("#05070a"));
    this.gl.autoClear = false;
    this.sky = new Sky(this.scene);
    this.rocks = new Rocks(this.scene);
    this.crew = new Crew(this.scene);
    this.bits = new Bits(this.scene);
    this.haze = new Haze(this.scene);
    this.world = new Ink(this.scene, 20, true);
  }

  get card() {
    const g = this.gl.getContext();
    const ext = g.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(g.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h || (w === this.size.w && h === this.size.h)) return;
    this.size = { w, h };
    this.gl.setSize(w, h, false);
  }

  setShip(side: Side, design: Design, report: Report) {
    const old = this.hulls[side];
    if (old) {
      old.inner.remove(old.mesh.group);
      old.mesh.dispose();
    }
    const mesh = buildShip(design, report, COATS[side]);
    const group = old?.group ?? new Group();
    const inner = old?.inner ?? new Group();
    if (!old) {
      this.scene.add(group);
      group.add(inner);
    }
    inner.add(mesh.group);
    this.hulls[side] = {
      design,
      report,
      mesh,
      group,
      inner,
      ink: old?.ink ?? new Ink(inner, 12, true),
      under: old?.under ?? new Ink(inner, -1, false),
      box: extent(design),
      recoil: new Float32Array(design.parts.length),
      cells: grid(design),
      pose: old?.pose ?? { x: side ? 30 : 0, y: 0, cos: 1, sin: 0, way: side ? -1 : 1, flip: 0, cx: W / 2, cy: H / 2 },
    };
  }

  calm() {
    this.live = false;
    this.clear();
    this.rocks.set([]);
    for (const h of this.hulls) h?.mesh.calm();
  }

  clear() {
    this.haze.clear();
    this.bits.clear();
    this.streaks.length = 0;
    this.beats.clear();
  }

  setOut() {
    for (const v of this.views) v.fresh = this.slide > 0.5;
    const r = this.now;
    this.rocks.set(Array.from({ length: r.data[1] }, (_, i) => [r.data[r.rocks + i * 3], r.data[r.rocks + i * 3 + 1], r.data[r.rocks + i * 3 + 2]]));
  }

  private rest(side: Side, h: Hull): Pose {
    const cx = (h.box.left + h.box.right) / 2;
    const cy = (h.box.top + h.box.bottom) / 2;
    if (side === 0) return { x: cx - W / 2, y: cy - H / 2, cos: 1, sin: 0, way: 1, flip: 0, cx, cy };
    return { x: W / 2 + 7 + (h.box.right - h.box.left) / 2, y: 0, cos: 1, sin: 0, way: -1, flip: 0, cx, cy };
  }

  private sailing(side: Side): Pose {
    const [p, q] = [this.was.ship(side), this.now.ship(side)];
    const a = this.alpha;
    const mix = (u: number, v: number) => u + (v - u) * a;
    const [c, s] = [mix(p.cos, q.cos), mix(p.sin, q.sin)];
    const l = Math.hypot(c, s) || 1;
    const turning = q.flip > 0 && p.flip > 0;
    const flip = turning ? mix(p.flip, q.flip) : q.flip;
    const way = turning && p.way !== q.way ? (flip > 0.5 ? p.way : q.way) : q.way;
    return { x: mix(p.x, q.x), y: mix(p.y, q.y), cos: c / l, sin: s / l, way, flip, cx: q.cx, cy: q.cy };
  }

  frame(dt: number) {
    this.resize();
    this.time += dt;
    this.slide += ((this.mode === "fight" ? 1 : 0) - this.slide) * (1 - Math.exp(-dt * 6));
    if (Math.abs(this.slide - (this.mode === "fight" ? 1 : 0)) < 0.004) this.slide = this.mode === "fight" ? 1 : 0;
    const k = this.slide;
    for (const side of [0, 1] as const) {
      const h = this.hulls[side];
      if (!h) continue;
      const a = this.rest(side, h);
      const b = this.live ? this.sailing(side) : a;
      const mix = (u: number, v: number) => u + (v - u) * k;
      const [c, s] = [mix(a.cos, b.cos), mix(a.sin, b.sin)];
      const l = Math.hypot(c, s) || 1;
      h.pose = { x: mix(a.x, b.x), y: mix(a.y, b.y), cos: c / l, sin: s / l, way: k > 0.5 ? b.way : a.way, flip: b.flip, cx: a.cx, cy: a.cy };
      const p = h.pose;
      h.group.position.set(p.x, -p.y, PIVOT);
      h.group.rotation.z = Math.atan2(-p.sin, p.cos);
      h.inner.rotation.y = p.flip > 0 ? (p.flip > 0.5 ? (1 - p.flip) * Math.PI : -p.flip * Math.PI) * p.way * (p.flip > 0.5 ? 1 : -1) * -1 : 0;
      h.inner.scale.set(p.way, 1, 1);
      h.mesh.group.position.set(-p.cx, p.cy - H, -PIVOT);
      for (const i of [h.ink, h.under]) i.mesh.position.copy(h.mesh.group.position);
      const u = h.mesh.paints.material.uniforms;
      u.uTime.value = this.time;
      u.uPick.value = this.pick[side];
      if (this.live) this.feed(side, h, dt);
      this.people(side, h, dt);
      this.plumes(side, h, dt);
    }
    if (this.live) this.flights(dt);
    this.haze.frame(dt, this.time);
    this.bits.frame(dt);
    this.aim(dt);
    this.drift();
    this.paint?.(this);
    for (const h of this.hulls) {
      h?.ink.flush();
      h?.under.flush();
    }
    this.world.flush();
    this.crew.flush();
    this.bits.flush();
    this.haze.flush();
    this.gl.setScissorTest(true);
    for (const v of this.split ? this.views : [this.views[0]]) {
      const y = this.size.h - v.t - v.h;
      this.gl.setViewport(v.l, y, v.w, v.h);
      this.gl.setScissor(v.l, y, v.w, v.h);
      this.look(v);
      this.sky.aim(v.x, v.y, v.s, v.w, v.h, this.gl.getPixelRatio());
      this.gl.clear();
      this.gl.render(this.scene, this.camera);
    }
  }

  private look(v: View) {
    const c = this.camera;
    c.aspect = v.w / v.h;
    const dist = v.h / v.s / 2 / Math.tan((c.fov * Math.PI) / 360);
    c.position.set(v.x, v.y, dist);
    c.near = Math.max(1, dist - 24);
    c.far = dist + 40;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  private aim(dt: number) {
    const { w, h } = this.size;
    const free = { l: this.inset.l, t: this.inset.t, w: Math.max(80, w - this.inset.l - this.inset.r), h: Math.max(80, h - this.inset.t - this.inset.b) };
    const [mine, foe] = this.hulls;
    const reach = (q: Hull) => Math.hypot(q.box.right - q.box.left, q.box.bottom - q.box.top) / 2 + 1.4;
    const go = (v: View, x: number, y: number, s: number, l: number, t: number, vw: number, vh: number, rate: number) => {
      const ease = v.fresh ? 1 : 1 - Math.exp(-dt * rate);
      v.fresh = false;
      v.s += (s - v.s) * ease;
      v.x += (x - v.x) * ease;
      v.y += (y - v.y) * ease;
      v.l = l;
      v.t = t;
      v.w = vw;
      v.h = vh;
    };
    if (this.mode === "build" || !mine || !foe) {
      this.split = false;
      const s = Math.min(free.w / (W + 0.8), free.h / (H + 0.8)) * this.zoom;
      const ox = (free.l + free.w / 2 - w / 2) / s;
      const oy = (free.t + free.h / 2 - h / 2) / s;
      go(this.views[0], -ox + this.panX, oy + this.panY, s, 0, 0, w, h, 14);
      return;
    }
    const [a, b] = [mine.pose, foe.pose];
    const [ra, rb] = [reach(mine), reach(foe)];
    const x0 = Math.min(a.x - ra, b.x - rb);
    const x1 = Math.max(a.x + ra, b.x + rb);
    const y0 = Math.min(a.y - ra, b.y - rb);
    const y1 = Math.max(a.y + ra, b.y + rb);
    const s = Math.min(free.w / (x1 - x0), free.h / (y1 - y0));
    const narrow = free.w < 620;
    this.split = narrow && (this.split ? s < 13.4 : s < 12.4);
    if (this.split) {
      const half = free.h / 2;
      for (const [i, q, r] of [
        [1, foe, rb],
        [0, mine, ra],
      ] as [Side, Hull, number][]) {
        const v = this.views[i];
        const top = i === 1 ? free.t : free.t + half + 1;
        const sc = Math.min(free.w / (2 * r + 1), half / (2 * r - 1)) * this.zoom;
        const lead = i === 0 ? 1.5 : -1.5;
        go(v, q.pose.x + (Math.sign(b.x - a.x) * lead), -q.pose.y, sc, 0, top, w, half - 1, 7);
      }
      return;
    }
    const most = Math.min(64, free.h / 13);
    const sc = Math.min(most, s) * this.zoom;
    const ox = (free.l + free.w / 2 - w / 2) / sc;
    const oy = (free.t + free.h / 2 - h / 2) / sc;
    go(this.views[0], (x0 + x1) / 2 - ox + this.panX, -(y0 + y1) / 2 + oy + this.panY, sc, 0, 0, w, h, this.live && this.now.t < 40 ? 9 : 5);
    this.views[1].fresh = true;
  }

  private drift() {
    if (this.mode !== "fight") return;
    for (const v of this.split ? this.views : [this.views[0]]) {
      const [w, h] = [v.w / v.s + 6, v.h / v.s + 6];
      for (const m of this.motes) {
        const deep = 0.55 + m.z * 0.75;
        const wrap = (a: number, span: number) => ((((a % span) + span) % span) - span / 2);
        const x = v.x + wrap(m.x * w * 7 - v.x * deep, w);
        const y = v.y + wrap(m.y * h * 7 - v.y * deep, h);
        const r = (0.018 + 0.03 * m.s) * (28 / v.s);
        this.haze.put(x, y, m.z * 3 - 2.6, r, 0, 0, r, FLASH, 0, 0, [0.55, 0.62, 0.7], 0.2 + 0.4 * m.s);
      }
    }
  }

  hold(kind: Kind | null, x = 0, y = 0, turn = 0, ok = true) {
    const h = this.hulls[0];
    if (!h) return;
    const at = (a: number, b: number) => (a < 0 || b < 0 || a >= W || b >= H ? -1 : h.cells[b * W + a]);
    const side = kind === "radiator" ? finSide(at, x, y) : "right";
    const key = kind ? `${kind}:${turn}:${side}` : "";
    if (this.held && this.held.key !== key) {
      h.inner.remove(this.held.mesh);
      this.held.mesh.geometry.dispose();
      this.held.look.dispose();
      this.held = null;
    }
    if (!kind) return;
    if (!this.held) {
      const look = paints();
      look.parts.set([1, 0, 0, 1], 0);
      look.parts.set([1, 0, 0, 0.9], SLOTS * 4);
      look.push();
      look.material.transparent = true;
      look.material.uniforms.uGhost.value = 0.86;
      const mesh = new Mesh(buildPart(kind, side, turn).geometry(), look.material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      h.inner.add(mesh);
      this.held = { key, mesh, look };
    }
    const tall = size(kind, turn)[1];
    const p = h.pose;
    this.held.mesh.position.set(x - p.cx, p.cy - y - tall, -PIVOT + 0.08);
    this.held.look.material.uniforms.uTime.value = this.time;
    if (ok) this.held.look.material.uniforms.uTint.value.set(1, 0.5, 0.15, 0.1);
    else this.held.look.material.uniforms.uTint.value.set(1, 0.12, 0.06, 0.55);
  }

  private lit(side: Side, x: number, y: number): [number, number, number] {
    if (!this.live) return [1.1, 1.14, 1.18];
    const c = Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)));
    const f = this.now.data[this.now.cells(side) + c * 4 + 3];
    if (Math.floor(f / 2) % 2 === 1) return [1.9, 0.8, 0.3];
    if (f % 2 === 1) return [1.15, 1.12, 1.05];
    if (Math.floor(f / 8) % 2 === 1) return [1.1, 1.14, 1.18];
    const beat = 0.78 + 0.22 * Math.sin(this.time * 4.2);
    return [0.62 * beat, 0.13, 0.12];
  }

  private feed(side: Side, h: Hull, dt: number) {
    const r = this.now;
    const d = r.data;
    const p = h.mesh.paints;
    const c0 = r.cells(side);
    const ship = r.ship(side);
    p.cells.set(d.subarray(c0, c0 + W * H * 4));
    for (let c = 0; c < W * H; c++) {
      const o = c0 + c * 4;
      p.soft[c * 4] = Math.min(255, d[o] * 0.6375);
      const f = d[o + 3];
      const burning = Math.floor(f / 2) % 2 === 1;
      p.soft[c * 4 + 1] = burning ? 255 : 0;
      if (f % 2 === 1) p.soft[c * 4 + 2] = 0;
      if (burning && Math.random() < dt * 16) {
        const [wx, wy] = this.toWorld(side, (c % W) + 0.5, Math.floor(c / W) + 0.75);
        this.haze.flame(wx, wy);
        if (Math.random() < 0.4) this.haze.puff(wx, wy + 0.4, 0, 1.3, [0.1, 0.095, 0.09], 0.6, 1.3, 0.55);
      }
      if (Math.floor(f / 4) % 2 === 1 && d[o + 2] > 0.12 && Math.random() < dt * 14 * d[o + 2]) {
        const out = this.outward(h, c);
        const [wx, wy] = this.toWorld(side, (c % W) + 0.5 + out[0] * 0.7, Math.floor(c / W) + 0.5 + out[1] * 0.7);
        const [dx, dy] = this.turn(side, out[0], out[1]);
        this.haze.puff(wx, wy, dx * 7 + ship.vx, dy * 7 - ship.vy, [0.75, 0.8, 0.85], 0.5, 0.5, 0.35);
      }
    }
    const u0 = r.units(side);
    for (let i = 0; i < ship.units; i++) {
      const o = u0 + i * 8;
      const q = h.design.parts[i];
      const [hp, state, temp, load, level, , share, busy] = d.subarray(o, o + 8);
      h.recoil[i] *= Math.exp(-dt * 7);
      const stores = spec[q.kind].stores > 0 || spec[q.kind].charges > 0;
      p.parts.set([hp, state, temp, load], i * 4);
      const glow = state !== 0 ? 0 : q.kind === "reactor" ? 0.35 + busy * 0.65 : q.kind === "burner" ? 0.12 + busy * 1.0 : q.kind === "engine" ? ship.used[q.turn] * share : share;
      p.parts.set([stores ? level : load, h.recoil[i], 0, glow], (SLOTS + i) * 4);
      const [w, tall] = size(q.kind, q.turn);
      const at = () => this.toWorld(side, q.x + Math.random() * w, q.y + Math.random() * tall * 0.6);
      if (state === 1 && Math.random() < dt * 6) {
        const [wx, wy] = at();
        this.haze.puff(wx, wy, 0, 1, [0.09, 0.09, 0.09], 0.55, 1.1, 0.6);
        if (Math.random() < 0.3) this.haze.sparks(wx, wy, 5, 0, 0, 3);
      }
      if (state === 3 && Math.random() < dt * 9) {
        const [wx, wy] = at();
        this.haze.puff(wx, wy, 0, 1.7, [0.8, 0.82, 0.84], 0.4, 0.6, 0.4);
      }
    }
    const w0 = r.wires(side);
    for (let i = 0; i < ship.wires && LINES_FROM + i < SLOTS; i++) {
      const cut = d[w0 + i] >= 0;
      p.parts.set([cut ? 0 : 1, 0.6, 0, 0], (LINES_FROM + i) * 4);
      if (cut && Math.random() < dt * 5) {
        const c = d[w0 + i];
        const [wx, wy] = this.toWorld(side, (c % W) + 0.5, Math.floor(c / W) + 0.26);
        if (h.report.routes[i]?.flow === "heat") this.haze.puff(wx, wy, 0, 0.6, [0.7, 0.85, 0.9], 0.35, 0.7, 0.4);
        else this.haze.sparks(wx, wy, 5, 0, 0, 3.5);
      }
    }
    p.push();
  }

  private outward(h: Hull, c: number): [number, number] {
    const [x, y] = [c % W, Math.floor(c / W)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, 1],
    ] as [number, number][]) {
      const [a, b] = [x + dx, y + dy];
      if (a < 0 || b < 0 || a >= W || b >= H || h.cells[b * W + a] < 0) return [dx, dy];
    }
    return [1, 0];
  }

  private plumes(side: Side, h: Hull, dt: number) {
    const ship = this.live ? this.now.ship(side) : null;
    h.design.parts.forEach((q, i) => {
      if (q.kind !== "engine") return;
      let k = 0.05;
      if (ship) {
        const o = this.now.units(side) + i * 8;
        k = this.now.data[o + 1] === 0 ? Math.max(0.06, ship.used[q.turn] * this.now.data[o + 6]) : 0;
      }
      if (k < 0.02) return;
      const [ox, oy] = outward(q);
      const [w, tall] = size(q.kind, q.turn);
      const long = 0.8 + 5.4 * k;
      const [x0, y0] = this.toWorld(side, q.x + w / 2 + ox * 1.6, q.y + tall / 2 + oy * 1.6);
      const [dx, dy] = this.turn(side, ox, oy);
      const flick = 0.94 + 0.06 * Math.sin(this.time * 47 + i * 2);
      this.haze.put(x0 + (dx * long) / 2, y0 + (dy * long) / 2, -0.5, (dx * long * flick) / 2, (dy * long * flick) / 2, -dy * 0.8, dx * 0.8, PLUME, i, 0, [0.35, 0.66, 1], Math.min(1, 0.4 + k * 1.1));
    });
    if (!ship) return;
    for (let t = 0; t < 4; t++) {
      if (ship.used[t] < 0.3 || Math.random() > dt * 26 * ship.used[t]) continue;
      if (h.design.parts.some((q) => q.kind === "engine" && q.turn === t)) continue;
      const [dx, dy] = [
        [-1, 0],
        [0, 1],
        [1, 0],
        [0, -1],
      ][t];
      const b = h.box;
      const along = Math.random() < 0.5 ? 0.12 : 0.88;
      const lx = dx ? (dx < 0 ? b.left - 0.5 : b.right + 0.5) : b.left + (b.right - b.left) * along;
      const ly = dy ? (dy < 0 ? b.top - 0.5 : b.bottom + 0.5) : b.top + (b.bottom - b.top) * along;
      const [wx, wy] = this.toWorld(side, lx, ly);
      const [vx, vy] = this.turn(side, dx, dy);
      this.haze.puff(wx, wy, vx * 9 + ship.vx, vy * 9 - ship.vy, [0.8, 0.86, 0.92], 0.55, 0.35, 0.3);
    }
  }

  private people(side: Side, h: Hull, dt: number) {
    const draw = (key: string, who: number, x: number, y: number, set: Partial<Body>) => {
      const last = this.beats.get(key) ?? { x, y, beat: who * 1.7 };
      const moved = Math.hypot(x - last.x, y - last.y);
      last.beat += moved * 8 + dt * (set.pose === "walk" || set.pose === "climb" ? 0 : 6);
      last.x = x;
      last.y = y;
      this.beats.set(key, last);
      const [wx, wy] = this.toWorld(side, x + 0.5, y + 1 - 0.08);
      const p = h.pose;
      const facing = (set.facing ?? 1) * p.way;
      this.crew.put({ x: wx, y: wy, z: -0.2 - ((who * 7) % 5) * 0.035, tilt: Math.atan2(-p.sin, p.cos), who, side, pose: "stand", beat: last.beat, thin: false, light: this.lit(side, x, y), ...set, facing });
    };
    if (h.pose.flip > 0.22 && h.pose.flip < 0.78) return;
    if (this.live) {
      const r = this.now;
      const d = r.data;
      const o0 = r.crew(side);
      const p0 = this.was.crew(side);
      const c0 = r.cells(side);
      const count = r.ship(side).crew;
      for (let i = 0; i < count; i++) {
        const [o, q] = [o0 + i * 8, p0 + i * 8];
        const [px, py] = [this.was.data[q], this.was.data[q + 1]];
        const jump = Math.hypot(d[o] - px, d[o + 1] - py) > 0.8;
        const x = jump ? d[o] : px + (d[o] - px) * this.alpha;
        const y = jump ? d[o + 1] : py + (d[o + 1] - py) * this.alpha;
        const [hp, task, atWork, facing, climbing] = d.subarray(o + 2, o + 7);
        const moving = Math.hypot(d[o] - px, d[o + 1] - py) > 0.01;
        let pose: Body["pose"] = "stand";
        if (hp <= 0) pose = "dead";
        else if (moving) pose = climbing ? "climb" : "walk";
        else if (atWork) pose = task === 2 || task === 5 ? "hammer" : task === 3 ? "climb" : task === 4 ? "hose" : task === 6 ? "lie" : "work";
        const [wx, wy] = this.toWorld(side, x + 0.5 + 0.38 * facing, y + 0.5);
        if (pose === "hose" && Math.random() < dt * 30) {
          const [dx, dy] = this.turn(side, facing, 0);
          this.haze.puff(wx, wy, dx * 2.4, dy * 2.4, [0.85, 0.9, 0.92], 0.42, 0.5, 0.5);
        }
        if ((pose === "hammer" || (pose === "climb" && !moving)) && Math.random() < dt * 9) this.haze.sparks(wx, wy, 4, 0, 0, 2.4);
        const c = Math.min(H - 1, Math.max(0, Math.round(d[o + 1]))) * W + Math.min(W - 1, Math.max(0, Math.round(d[o])));
        draw(`${side}:${i}`, h.design.crew[i].who, x, y, { pose, facing, thin: d[c0 + c * 4 + 2] < 0.3 });
      }
      return;
    }
    if (side === 1) return;
    const g = h.cells;
    const cabins = h.design.parts.filter((p) => p.kind === "cabin");
    h.design.crew.forEach((c, i) => {
      const post = c.post === undefined || c.post === null ? undefined : h.design.parts.find((p) => p.id === c.post);
      const home = post ?? cabins[Math.floor(i / 2)] ?? h.design.parts[0];
      if (!home) return;
      let x = home.x + Math.floor(size(home.kind, home.turn)[0] / 2);
      let y = home.y;
      while (y + 1 < H && g[(y + 1) * W + x] === g[y * W + x]) y++;
      let pose: Body["pose"] = post ? "work" : "stand";
      let facing = 1;
      if (!post) {
        const room = g[y * W + x];
        let [lo, hi] = [x, x];
        while (lo > 0 && g[y * W + lo - 1] === room) lo--;
        while (hi < W - 1 && g[y * W + hi + 1] === room) hi++;
        if (hi > lo) {
          const t = (this.time * (0.7 / (hi - lo)) + i * 0.77) % 2;
          const eased = Math.min(1, Math.max(0, (t < 1 ? t : 2 - t) * 1.6 - 0.3));
          x = lo + (hi - lo) * eased;
          pose = eased > 0.001 && eased < 0.999 ? "walk" : "stand";
          facing = t < 1 ? 1 : -1;
        }
      }
      draw(`${side}:b${c.who}`, c.who, x, y, { pose, facing });
    });
  }

  private flights(dt: number) {
    const r = this.now;
    const d = r.data;
    const ahead = (this.alpha - 1) * 0.05;
    for (let i = 0; i < d[4]; i++) {
      const o = r.shots + i * 8;
      const [kind, side, x, y, vx, vy] = d.subarray(o, o + 8);
      const [wx, wy] = [x + vx * ahead, -(y + vy * ahead)];
      const v = Math.hypot(vx, vy) || 1;
      const [ux, uy] = [vx / v, -vy / v];
      const a = Math.atan2(uy, ux);
      const hue: [number, number, number] = side === 0 ? [0.45, 0.8, 1] : [1, 0.42, 0.24];
      if (kind === 0) this.haze.line(wx - ux * 5, wy - uy * 5, wx, wy, 0.13, BEAM, hue, 1);
      else if (kind === 1) {
        this.bits.put(1, wx, wy, 0, a, 0.42, 0.2, 0.2, [0.16, 0.15, 0.14], 0);
        this.haze.line(wx - ux * 1.9, wy - uy * 1.9, wx - ux * 0.1, wy - uy * 0.1, 0.09, SPARK, [1, 0.62, 0.28], 0.9);
      } else if (kind === 2) {
        this.bits.put(1, wx, wy, 0, a, 0.7, 0.16, 0.16, [0.55, 0.57, 0.58]);
        this.bits.put(1, wx + ux * 0.38, wy + uy * 0.38, 0, a, 0.14, 0.12, 0.12, [0.7, 0.2, 0.04]);
        this.bits.put(0, wx - ux * 0.26, wy - uy * 0.26, 0, a, 0.16, 0.4, 0.03, [0.16, 0.17, 0.18]);
        this.haze.put(wx - ux * 0.75, wy - uy * 0.75, 0, -ux * 0.42, -uy * 0.42, uy * 0.16, -ux * 0.16, PLUME, i, 0, [1, 0.6, 0.3], 0.9);
        if (Math.random() < dt * 55) this.haze.puff(wx - ux * 0.6, wy - uy * 0.6, -ux, -uy, [0.42, 0.43, 0.45], 0.4, 0.9, 0.4);
      } else this.haze.line(wx - ux * 0.5, wy - uy * 0.5, wx, wy, 0.04, SPARK, [1, 0.8, 0.45], 1);
    }
    for (let i = 0; i < d[5]; i++) {
      const o = r.beams + i * 6;
      const [side, x0, y0, x1, y1, power] = d.subarray(o, o + 6);
      if (side >= 2) {
        this.haze.line(x0, -y0, x1, -y1, 0.05, SPARK, [1, 0.8, 0.42], 0.9);
        continue;
      }
      const hue: [number, number, number] = side === 0 ? [0.25, 0.95, 0.62] : [1, 0.26, 0.12];
      this.haze.line(x0, -y0, x1, -y1, 0.16 + 0.34 * power, BEAM, hue, 0.35 + 0.65 * power, 0.15, i);
      this.haze.put(x1, -y1, 0.4, 0.5 + power * 0.5, 0, 0, 0.5 + power * 0.5, FLASH, 0, 0, hue, 0.7 * power + 0.1);
      if (Math.random() < dt * 40 * power) this.haze.sparks(x1, -y1, 3, 0, 0, 5);
    }
    for (let i = 0; i < d[2]; i++) {
      const o = r.clouds + i * 4;
      const [x, y, rad, age] = d.subarray(o, o + 4);
      const fade = Math.min(1, age * 3) * Math.min(1, (13 - age) / 4);
      for (let j = 0; j < 5; j++) {
        const t = j * 1.26 + this.time * 0.06 * (j % 2 ? 1 : -1);
        const far = j === 0 ? 0 : rad * 0.42;
        const q = rad * (0.62 + 0.1 * (j % 3));
        this.haze.put(x + Math.cos(t) * far, -y + Math.sin(t) * far, 0.7, q, 0, 0, q, SMOKE, i * 3.7 + j * 0.61, 0, [0.4, 0.37, 0.33], 0.62 * fade);
      }
    }
    let live = 0;
    for (const s of this.streaks) {
      s.age += dt;
      if (s.age > s.life) continue;
      this.streaks[live++] = s;
      const f = 1 - s.age / s.life;
      this.haze.line(s.x0, s.y0, s.x1, s.y1, s.thick * f, BEAM, s.tint, f, 0.25);
    }
    this.streaks.length = live;
  }

  bangs(r: Reading) {
    const d = r.data;
    for (let i = 0; i < d[6]; i++) {
      const o = r.bangs + i * 7;
      const [kind, side, x0, y0, x1, y1, big] = d.subarray(o, o + 7);
      const ship = r.ship(side as Side);
      if (kind === 0) {
        this.streaks.push({ x0, y0: -y0, x1, y1: -y1, age: 0, life: 0.4, thick: 0.24, tint: side === 1 ? [0.45, 0.8, 1] : [1, 0.42, 0.24] });
        const l = Math.hypot(x1 - x0, y1 - y0) || 1;
        this.haze.sparks(x0, -y0, 22, (x0 - x1) / l, -(y0 - y1) / l, 8);
        this.haze.sparks(x1, -y1, 14, (x1 - x0) / l, -(y1 - y0) / l, 9);
        this.haze.flash(x0, -y0, 1.3);
        this.bits.scrap(x0, -y0, 7, 5, ship.vx, -ship.vy);
      } else if (kind === 1) {
        this.haze.burst(x0, -y0, Math.min(2.4, big / 1.5), ship.vx, -ship.vy);
        this.bits.scrap(x0, -y0, Math.round(5 + big * 5), 3 + big * 2, ship.vx, -ship.vy);
      } else if (kind === 2) this.haze.sparks(x0, -y0, 4, 0, 0, 4);
      else if (kind === 3) this.haze.burst(x0, -y0, 0.55);
      else if (kind === 4) {
        this.haze.burst(x0, -y0, 0.45);
        for (let j = 0; j < 5; j++) this.haze.puff(x0, -y0, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, [0.32, 0.3, 0.27], 0.8, 1.2, 0.6);
      } else if (kind >= 10) {
        const gun = KINDS[kind - 10] as Kind;
        const h = this.hulls[side as Side];
        const at = h?.design.parts.findIndex((p) => p.id === x1) ?? -1;
        if (!h || at < 0) continue;
        h.recoil[at] = 1;
        const [ox, oy] = outward(h.design.parts[at]);
        const [dx, dy] = this.turn(side as Side, ox, oy);
        const out = gun === "long_gun" ? 1.5 : gun === "rack" ? 0.4 : 1.1;
        const [mx, my] = [x0 + dx * out, -y0 + dy * out];
        this.haze.flash(mx, my, gun === "long_gun" ? 1.7 : 1.2, gun === "long_gun" ? [0.5, 0.8, 1] : [1, 0.72, 0.4]);
        for (let j = 0; j < (gun === "rack" ? 9 : 5); j++) this.haze.puff(mx, my, dx * (2 + j) + ship.vx, dy * (2 + j) - ship.vy, [0.45, 0.45, 0.45], 0.5, 0.7, 0.4);
        this.haze.sparks(mx, my, 9, dx, dy, 8);
      }
    }
  }

  turn(side: Side, dx: number, dy: number): [number, number] {
    const p = this.hulls[side]?.pose;
    if (!p) return [dx, -dy];
    const x = dx * p.way;
    return [x * p.cos - dy * p.sin, -(x * p.sin + dy * p.cos)];
  }

  toWorld(side: Side, x: number, y: number): [number, number] {
    const p = this.hulls[side]?.pose;
    if (!p) return [x, -y];
    const [dx, dy] = [(x - p.cx) * p.way, y - p.cy];
    return [p.x + dx * p.cos - dy * p.sin, -(p.y + dx * p.sin + dy * p.cos)];
  }

  private viewAt(px: number, py: number): View {
    if (!this.split) return this.views[0];
    const v = this.views[1];
    return py >= v.t && py < v.t + v.h ? v : this.views[0];
  }

  private ray = new Raycaster();
  private plane = new Plane(new Vector3(0, 0, 1), 0);
  at(clientX: number, clientY: number): { side: Side | null; x: number; y: number; wx: number; wy: number } {
    const b = this.canvas.getBoundingClientRect();
    const [px, py] = [clientX - b.left, clientY - b.top];
    const v = this.viewAt(px, py);
    this.look(v);
    this.ray.setFromCamera(new Vector2(((px - v.l) / v.w) * 2 - 1, 1 - ((py - v.t) / v.h) * 2), this.camera);
    const at = new Vector3();
    this.ray.ray.intersectPlane(this.plane, at);
    const [wx, wy] = [at.x, -at.y];
    const inside = (side: Side) => {
      const p = this.hulls[side]?.pose;
      if (!p) return { x: 0, y: 0 };
      const [rx, ry] = [wx - p.x, wy - p.y];
      return { x: p.cx + (rx * p.cos + ry * p.sin) * p.way, y: p.cy - rx * p.sin + ry * p.cos };
    };
    if (this.mode === "build") return { side: 0, ...inside(0), wx, wy };
    for (const side of [1, 0] as const) {
      const h = this.hulls[side];
      const q = inside(side);
      const [cx, cy] = [Math.floor(q.x), Math.floor(q.y)];
      if (h && cx >= 0 && cy >= 0 && cx < W && cy < H && h.cells[cy * W + cx] >= 0) return { side, ...q, wx, wy };
    }
    return { side: null, x: 0, y: 0, wx, wy };
  }

  private toScreen(v: View, x: number, y: number): [number, number] {
    return [v.l + v.w / 2 + (x - v.x) * v.s, v.t + v.h / 2 - (y - v.y) * v.s];
  }

  screen(side: Side, x: number, y: number): [number, number] {
    const [wx, wy] = this.toWorld(side, x, y);
    return this.toScreen(this.split ? this.views[side] : this.views[0], wx, wy);
  }

  crown(side: Side, tall = 50): [number, number] {
    const h = this.hulls[side];
    if (!h) return [0, 0];
    const v = this.split ? this.views[side] : this.views[0];
    const r = Math.hypot(h.box.right - h.box.left, h.box.bottom - h.box.top) / 2;
    const [sx, sy] = this.toScreen(v, h.pose.x, -h.pose.y);
    const up = Math.abs(h.pose.cos) * (h.box.bottom - h.box.top) * 0.5 + Math.abs(h.pose.sin) * (h.box.right - h.box.left) * 0.5;
    const lift = Math.min(r, up) + 1.2;
    return [Math.max(v.l + 90, Math.min(v.l + v.w - 90, sx)), Math.max(v.t + tall + 8, Math.min(v.t + v.h - 20, sy - lift * v.s))];
  }

  point(x: number, y: number): [number, number] {
    return this.toScreen(this.views[0], x, -y);
  }

  course() {
    if (!this.live) return null;
    const s = this.now.ship(0);
    return s.course;
  }

  mark(x: number, y: number) {
    const p = 1 / this.views[0].s;
    this.world.ring(x, -y, 0.7, 2 * p, "#e9f3f6", 0.9, 0.6);
    this.world.disc(x, -y, 3 * p, "#e9f3f6", 0.9, 0.6);
    const h = this.hulls[0];
    if (h) this.world.line(h.pose.x, -h.pose.y, x, -y, 1.4 * p, "#e9f3f6", 0.3, 0.6);
  }

  get seam() {
    return this.views[0].t;
  }

  charges() {
    if (!this.live) return null;
    const h = this.hulls[0];
    let n = 0;
    let any = false;
    h?.design.parts.forEach((p, i) => {
      if (p.kind !== "magazine") return;
      any = true;
      n += Math.round(this.now.data[this.now.units(0) + i * 8 + 4] * spec.magazine.charges);
    });
    return any ? n : null;
  }

  chart() {
    if (!this.live) return null;
    const r = this.now;
    const [a, b] = [r.ship(0), r.ship(1)];
    const rocks = Array.from({ length: r.data[1] }, (_, i) => [r.data[r.rocks + i * 3], r.data[r.rocks + i * 3 + 1], r.data[r.rocks + i * 3 + 2]] as [number, number, number]);
    const [cx, cy] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    const span = Math.max(34, Math.hypot(a.x - b.x, a.y - b.y) * 0.5 + 24);
    return { a, b, rocks, cx, cy, span };
  }

  get scale() {
    return this.views[0].s;
  }

  static covers = cells;
}
