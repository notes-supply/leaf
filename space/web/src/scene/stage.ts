import { AmbientLight, Color, Group, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { begin, type Design, H, type Kind, people, type Report, spec, W } from "../rules";
import { type Body, Clayworks, person, rgb } from "./figures";
import { Ink } from "./ink";
import { Reading } from "./reading";
import { LINES_FROM, SLOTS, SPACE } from "./shade";
import { buildShip, COATS, grid, type ShipMesh } from "./ship";
import { Smoke } from "./smoke";

export type Side = 0 | 1;
type Hull = { design: Design; report: Report; mesh: ShipMesh; group: Group; ink: Ink; under: Ink; box: { left: number; right: number; top: number; bottom: number }; recoil: Float32Array };
type Streak = { x0: number; y0: number; x1: number; y1: number; age: number; life: number; thick: number; hex: string };
export type Inset = { l: number; t: number; r: number; b: number };

const KINDS = begin.parts.map((p) => p.kind);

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
  return right > left ? { left, right, top, bottom } : { left: 3, right: 9, top: 4, bottom: 11 };
}

export class Stage {
  private gl: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(15, 1, 1, 2000);
  private clay: Clayworks;
  private world: Ink;
  smoke = new Smoke();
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
  private cam = { x: -6, y: 0, s: 20, set: false };
  private slide = 0;
  private time = 0;
  private streaks: Streak[] = [];
  private beats = new Map<string, { x: number; y: number; beat: number }>();
  private size = { w: 1, h: 1 };
  private stars = Array.from({ length: 170 }, () => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random(), s: Math.random() }));
  private motes = Array.from({ length: 190 }, () => ({ x: Math.random(), y: Math.random() * 2 - 1, z: Math.random(), s: Math.random() }));
  private gapShown = 9;
  frames: number[] = [];

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.gl.setClearColor(new Color(SPACE));
    this.scene.add(new AmbientLight());
    this.clay = new Clayworks(this.scene);
    this.world = new Ink(this.scene, 20, false);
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
    this.camera.aspect = w / h;
  }

  setShip(side: Side, design: Design, report: Report) {
    const old = this.hulls[side];
    if (old) {
      old.group.remove(old.mesh.group);
      old.mesh.dispose();
    }
    const mesh = buildShip(design, report, COATS[side]);
    const group = old?.group ?? new Group();
    if (!old) this.scene.add(group);
    group.add(mesh.group);
    const box = extent(design);
    this.hulls[side] = {
      design,
      report,
      mesh,
      group,
      ink: old?.ink ?? new Ink(group, 12, true),
      under: old?.under ?? new Ink(group, -1, false),
      box,
      recoil: new Float32Array(design.parts.length),
    };
  }

  calm() {
    this.live = false;
    this.smoke.clear();
    this.streaks.length = 0;
    this.beats.clear();
    for (const h of this.hulls) h?.mesh.calm();
  }

  private shipX(side: Side, lx: number) {
    const front = this.front(side);
    return side === 0 ? lx - front : this.gapShown + front - lx;
  }

  private front(side: Side) {
    const h = this.hulls[side];
    if (!h) return W;
    return side === 0 ? W + (h.box.right - W) * this.slide : h.box.right;
  }

  private middle(side: Side) {
    const h = this.hulls[side];
    if (!h) return H / 2;
    const own = (h.box.top + h.box.bottom) / 2;
    return side === 0 ? H / 2 + (own - H / 2) * this.slide : own;
  }

  private across(x: number) {
    const gap = this.live ? this.now.gap : this.gapShown;
    if (x <= 0) return x;
    if (x >= gap) return this.gapShown + x - gap;
    return (x * this.gapShown) / gap;
  }

  private shipY(side: Side) {
    if (!this.live) return 0;
    const a = this.was.ship(side).y;
    const b = this.now.ship(side).y;
    return a + (b - a) * this.alpha;
  }

  frame(dt: number) {
    this.resize();
    this.time += dt;
    this.slide += ((this.mode === "fight" ? 1 : 0) - this.slide) * (1 - Math.exp(-dt * 7));
    if (Math.abs(this.slide - (this.mode === "fight" ? 1 : 0)) < 0.002) this.slide = this.mode === "fight" ? 1 : 0;
    const [mine, foe] = this.hulls;
    const usable = { w: Math.max(80, this.size.w - this.inset.l - this.inset.r), h: Math.max(80, this.size.h - this.inset.t - this.inset.b) };
    let want = { x: 0, y: 0, s: 20 };
    const fw = foe ? foe.box.right - foe.box.left : 0;
    if (this.mode === "build") {
      const s = Math.min(usable.h / (H + 1), usable.w / (W + 0.6));
      const wide = usable.w / s;
      this.gapShown += (8 - this.gapShown) * (1 - Math.exp(-dt * 6));
      const both = W + 8 + fw + 2;
      const x = wide >= both ? -W + both / 2 - 1 : Math.min(-W / 2 + Math.max(0, wide - W - 1) * 0.42, 6);
      want = { x, y: 0, s };
      if (wide < W + 8) want.x = -W / 2;
    } else if (mine && foe) {
      const mw = mine.box.right - mine.box.left;
      const tall = Math.max(mine.box.bottom - mine.box.top, foe.box.bottom - foe.box.top) + 6;
      const real = this.live ? this.was.gap + (this.now.gap - this.was.gap) * this.alpha : 34;
      const least = this.size.w < 700 ? 18 : 44;
      const margin = this.size.w < 700 ? 3 : 6;
      const spare = usable.w / least - mw - fw - margin;
      const room = Math.max(4.5, spare);
      const shown = real <= room ? real : Math.min(room, 4.5 + (room - 4.5) * (0.25 + (0.75 * (real - 5)) / 47));
      this.gapShown += (shown - this.gapShown) * (1 - Math.exp(-dt * 5));
      const wide = mw + fw + this.gapShown + margin;
      const s = Math.min(usable.w / wide, usable.h / tall);
      want = { x: (this.gapShown + fw - mw) / 2, y: 0, s };
    }
    want.s *= this.zoom;
    want.x += this.panX;
    want.y += this.panY;
    const ease = this.cam.set ? 1 - Math.exp(-dt * (this.mode === "fight" ? 4 : 8)) : 1;
    this.cam.set = true;
    this.cam.x += (want.x - this.cam.x) * ease;
    this.cam.y += (want.y - this.cam.y) * ease;
    this.cam.s += (want.s - this.cam.s) * ease;
    const s = this.cam.s;
    const ox = (this.inset.r - this.inset.l) / 2 / s;
    const oy = (this.inset.t - this.inset.b) / 2 / s;
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const dist = this.size.h / s / 2 / tan;
    this.camera.position.set(this.cam.x + ox, this.cam.y + oy, dist);
    this.camera.near = Math.max(1, dist - 30);
    this.camera.far = dist + 60;
    this.camera.updateProjectionMatrix();

    for (const side of [0, 1] as const) {
      const h = this.hulls[side];
      if (!h) continue;
      const y = this.shipY(side);
      if (side === 0) h.group.position.set(-this.front(0), this.middle(0) - H - y, 0);
      else h.group.position.set(this.gapShown + this.front(1), this.middle(1) - H - y, 0);
      h.group.scale.set(side === 0 ? 1 : -1, 1, 1);
      h.mesh.paints.material.uniforms.uTime.value = this.time;
      h.mesh.paints.material.uniforms.uPick.value = this.pick[side];
      h.mesh.paints.material.uniforms.uDim.value = side === 1 && this.mode === "build" ? 0.62 : 1;
      if (this.live) this.feed(side, h, dt);
      this.people(side, h, dt);
    }
    this.sky(dt);
    if (this.live) this.flights(dt);
    this.smoke.frame(dt, this.clay);
    this.paint?.(this);
    for (const h of this.hulls) {
      h?.ink.flush();
      h?.under.flush();
    }
    this.world.flush();
    this.clay.flush();
    this.gl.render(this.scene, this.camera);
  }

  private feed(side: Side, h: Hull, dt: number) {
    const r = this.now;
    const d = r.data;
    const p = h.mesh.paints;
    const c0 = r.cells(side);
    p.cells.set(d.subarray(c0, c0 + W * H * 4));
    for (let c = 0; c < W * H; c++) {
      const o = c0 + c * 4;
      p.soft[c * 4] = Math.min(255, d[o] * 0.6375);
      const burning = Math.floor(d[o + 3] / 2) % 2 === 1;
      p.soft[c * 4 + 1] = burning ? 255 : 0;
      const x = (c % W) + 0.5;
      const y = H - Math.floor(c / W) - 0.8;
      if (burning && Math.random() < dt * 22) {
        const [wx, wy] = this.toWorld(side, x, H - y);
        this.smoke.flame(wx, wy);
      }
      if (Math.floor(d[o + 3] / 4) % 2 === 1 && d[o + 2] > 0.15 && Math.random() < dt * 9 * d[o + 2]) {
        const out = this.outward(h, c);
        const [wx, wy] = this.toWorld(side, x + out[0] * 0.6, H - y - 0.3 + out[1] * 0.6);
        this.smoke.puff(wx, wy, out[0] * 5 * (side ? -1 : 1), -out[1] * 5, "#e8eeee", 0.26, 0.5);
      }
    }
    const ship = r.ship(side);
    const u0 = r.units(side);
    const pushing = Math.min(1, Math.abs(ship.vy) / 5 + 0.45);
    for (let i = 0; i < ship.units; i++) {
      const o = u0 + i * 8;
      const kind = h.design.parts[i].kind;
      const [hp, state, temp, load, level, , share, busy] = d.subarray(o, o + 8);
      h.recoil[i] *= Math.exp(-dt * 7);
      const stores = spec[kind].stores > 0 || spec[kind].charges > 0;
      p.parts.set([hp, state, temp, load], i * 4);
      p.parts.set([stores ? level : load, h.recoil[i], state === 0 ? share * pushing : 0, state === 0 ? (kind === "reactor" ? 0.25 + busy * 0.75 : share) : 0], (SLOTS + i) * 4);
      if (state === 1 && Math.random() < dt * 5) {
        const s = spec[kind];
        const q = h.design.parts[i];
        const [wx, wy] = this.toWorld(side, q.x + Math.random() * s.w, q.y + 0.2);
        this.smoke.puff(wx, wy, 0, 1.1, "#4f4a46", 0.22, 0.9);
      }
      if (state === 3 && Math.random() < dt * 7) {
        const s = spec[kind];
        const q = h.design.parts[i];
        const [wx, wy] = this.toWorld(side, q.x + Math.random() * s.w, q.y + 0.1);
        this.smoke.puff(wx, wy, 0, 1.6, "#e6e2d8", 0.2, 0.6);
      }
    }
    const w0 = r.wires(side);
    for (let i = 0; i < ship.wires && LINES_FROM + i < SLOTS; i++) {
      const cut = d[w0 + i] >= 0;
      p.parts.set([cut ? 0 : 1, 0.6, 0, 0], (LINES_FROM + i) * 4);
      if (cut && h.report.routes[i]?.flow === "power" && Math.random() < dt * 5) {
        const c = d[w0 + i];
        const [wx, wy] = this.toWorld(side, (c % W) + 0.5, Math.floor(c / W) + 0.3);
        this.smoke.sparks(wx, wy, 4);
      }
    }
    p.push();
  }

  private outward(h: Hull, c: number): [number, number] {
    const g = grid(h.design);
    const [x, y] = [c % W, Math.floor(c / W)];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, 1],
    ] as [number, number][]) {
      const [a, b] = [x + dx, y + dy];
      if (a < 0 || b < 0 || a >= W || b >= H || g[b * W + a] < 0) return [dx, dy];
    }
    return [1, 0];
  }

  private people(side: Side, h: Hull, dt: number) {
    const flip = side === 0 ? 1 : -1;
    const draw = (key: string, who: number, x: number, y: number, set: Partial<Body>, lit: boolean, hp: number) => {
      const p = people[who];
      const last = this.beats.get(key) ?? { x, y, beat: who * 1.7 };
      const moved = Math.hypot(x - last.x, y - last.y);
      last.beat += moved * 9 + dt * (set.pose === "walk" || set.pose === "climb" ? 0 : 7);
      last.x = x;
      last.y = y;
      this.beats.set(key, last);
      const [wx, wy] = this.toWorld(side, x + 0.5, y + 1);
      this.clay.light = lit ? [1.12, 1.03, 0.88] : [0.24, 0.31, 0.42];
      const trade = p.guns >= p.machines && p.guns >= p.flying ? "guns" : p.machines >= p.flying ? "machines" : "flying";
      person(this.clay, { x: wx, y: wy + 0.07, z: -0.16 - ((who * 7) % 5) * 0.03, flip, facing: 1, look: p.look, trade, side, pose: "stand", beat: last.beat, thin: false, hp, ...set });
    };
    if (this.live) {
      const r = this.now;
      const d = r.data;
      const ship = r.ship(side);
      const o0 = r.crew(side);
      const p0 = this.was.crew(side);
      const cells = r.cells(side);
      for (let i = 0; i < ship.crew; i++) {
        const o = o0 + i * 8;
        const q = p0 + i * 8;
        const px = this.was.data[q];
        const py = this.was.data[q + 1];
        const jump = Math.hypot(d[o] - px, d[o + 1] - py) > 0.8;
        const x = jump ? d[o] : px + (d[o] - px) * this.alpha;
        const y = jump ? d[o + 1] : py + (d[o + 1] - py) * this.alpha;
        const [hp, task, atWork, facing, climbing] = d.subarray(o + 2, o + 7);
        const c = Math.min(H - 1, Math.max(0, Math.round(d[o + 1]))) * W + Math.min(W - 1, Math.max(0, Math.round(d[o])));
        const flags = d[cells + c * 4 + 3];
        const lit = Math.floor(flags / 8) % 2 === 1 || Math.floor(flags / 2) % 2 === 1;
        const moving = Math.hypot(d[o] - px, d[o + 1] - py) > 0.01;
        let pose: Body["pose"] = "stand";
        if (hp <= 0) pose = "dead";
        else if (moving) pose = climbing ? "climb" : "walk";
        else if (atWork) pose = task === 2 || task === 5 ? "hammer" : task === 3 ? "climb" : task === 4 ? "hose" : task === 6 ? "lie" : "work";
        if (pose === "hose" && Math.random() < dt * 24) {
          const [wx, wy] = this.toWorld(side, x + 0.5 + 0.35 * facing, y + 0.55);
          this.smoke.puff(wx, wy, facing * flip * 1.6, 0.1, "#eef2f0", 0.16, 0.4);
        }
        if (pose === "hammer" && Math.random() < dt * 5) {
          const [wx, wy] = this.toWorld(side, x + 0.5 + 0.25 * facing, y + 0.5);
          this.smoke.sparks(wx, wy, 3);
        }
        const airless = d[cells + c * 4 + 2] < 0.3;
        draw(`${side}:${i}`, h.design.crew[i].who, x, y, { pose, facing, thin: airless }, lit, hp);
      }
      return;
    }
    const g = grid(h.design);
    const cabins = h.design.parts.filter((p) => p.kind === "cabin");
    h.design.crew.forEach((c, i) => {
      const post = c.post === undefined || c.post === null ? undefined : h.design.parts.find((p) => p.id === c.post);
      const home = post ?? cabins[Math.floor(i / 2)] ?? h.design.parts[0];
      if (!home) return;
      let x = home.x + Math.floor(spec[home.kind].w / 2);
      let y = home.y;
      while (y + 1 < H && g[(y + 1) * W + x] === g[y * W + x]) y++;
      let pose: Body["pose"] = post ? "work" : "stand";
      let facing = 1;
      if (!post) {
        const room = g[y * W + x];
        let lo = x;
        let hi = x;
        while (lo > 0 && g[y * W + lo - 1] === room) lo--;
        while (hi < W - 1 && g[y * W + hi + 1] === room) hi++;
        if (hi > lo) {
          const span = hi - lo;
          const t = (this.time * 0.35 + i * 0.77) % 2;
          const k = t < 1 ? t : 2 - t;
          const eased = Math.min(1, Math.max(0, k * 1.6 - 0.3));
          x = lo + span * eased;
          pose = eased > 0.001 && eased < 0.999 ? "walk" : "stand";
          facing = t < 1 ? 1 : -1;
        }
      }
      draw(`${side}:b${c.who}`, c.who, x, y, { pose, facing }, true, 100);
    });
  }

  private sky(dt: number) {
    const s = this.cam.s;
    const [w, h] = [this.size.w / s, this.size.h / s];
    const cx = this.camera.position.x;
    const cy = this.camera.position.y;
    const speed = this.mode === "fight" ? 0.055 : 0.012;
    this.clay.light = [1, 1, 1];
    for (const st of this.stars) {
      st.y -= dt * speed * (0.4 + st.z);
      if (st.y < -1) st.y += 2;
      const size = (0.05 + 0.09 * st.s * st.z) * (20 / s) * 0.9;
      this.clay.brick(cx + st.x * w * 0.62, cy + st.y * h * 0.62, -9, size, size * (this.mode === "fight" ? 2.2 : 1), size, 0, st.s > 0.8 ? "#b9c3c4" : "#6d8395", 0);
    }
  }

  private flights(dt: number) {
    const r = this.now;
    const d = r.data;
    const k = this.clay;
    k.light = [1, 1, 1];
    const ahead = (this.alpha - 1) * 0.05;
    for (let i = 0; i < d[4]; i++) {
      const o = r.shots + i * 8;
      const [kind, , x, y, vx, vy] = d.subarray(o, o + 8);
      const wx = this.across(x + vx * ahead);
      const wy = -(y + vy * ahead);
      const squash = this.gapShown / Math.max(1, r.gap);
      const a = Math.atan2(-vy, vx * squash);
      if (kind === 0) {
        const back = this.across(x + vx * (ahead - 0.03));
        this.world.line(back, wy + vy * 0.03, wx, wy, 0.16, "#fff3c4", 1, 0.2);
      } else if (kind === 1) {
        k.ball(wx, wy, 0, 0.21, 0.21, 0.21, "#2b3235");
        k.ball(wx + Math.cos(a) * 0.08, wy + Math.sin(a) * 0.08, 0.06, 0.17, 0.17, 0.17, "#c99a3c");
        if (Math.random() < dt * 30) this.smoke.puff(wx, wy, 0, 0, "#aab4b8", 0.14, 0.35);
      } else if (kind === 2) {
        k.brick(wx, wy, 0, 0.6, 0.2, 0.2, a, "#e8e4d6");
        k.brick(wx + Math.cos(a) * 0.34, wy + Math.sin(a) * 0.34, 0, 0.16, 0.16, 0.16, a, "#c2432a");
        k.brick(wx - Math.cos(a) * 0.26, wy - Math.sin(a) * 0.26, 0, 0.14, 0.38, 0.1, a, "#c2432a");
        if (Math.random() < dt * 60) this.smoke.puff(wx - Math.cos(a) * 0.4, wy - Math.sin(a) * 0.4, -Math.cos(a), -Math.sin(a), "#dfe3e0", 0.2, 0.55);
      } else k.brick(wx, wy, 0, 0.22, 0.07, 0.07, a, "#ffd873", 0);
    }
    for (let i = 0; i < d[5]; i++) {
      const o = r.beams + i * 6;
      const [side, x0, y0, x1, y1, power] = d.subarray(o, o + 6);
      const [ax, bx] = [this.across(x0), this.across(x1)];
      if (side >= 2) {
        this.world.line(ax, -y0, bx, -y1, 0.05, "#ffe08a", 0.9, 0.2);
        continue;
      }
      const thick = 0.1 + 0.34 * power;
      const w = Math.sin(this.time * 60) * 0.02;
      this.world.line(ax, -y0, bx, -y1, thick * 2.1, "#e4572a", 0.5, 0.18);
      this.world.line(ax, -y0 + w, bx, -y1 + w, thick, "#ffb26a", 1, 0.2);
      if (Math.random() < dt * 40) this.smoke.sparks(bx, -y1, 2, side === 0 ? -1 : 1);
    }
    const dust = r.dust;
    const n = Math.min(this.motes.length, Math.floor(dust * 110));
    for (let i = 0; i < n; i++) {
      const m = this.motes[i];
      const x = ((m.x + this.time * 0.02 * (m.s - 0.5)) % 1) * this.gapShown;
      k.lump(x, m.y * 9 + Math.sin(this.time * 0.6 + i) * 0.3, (m.z - 0.5) * 2, 0.08 + m.s * 0.2, i + this.time * 0.4, rgb(i % 3 ? "#b59a72" : "#8f7a5c"), 0.6);
    }
    let live = 0;
    for (const s of this.streaks) {
      s.age += dt;
      if (s.age > s.life) continue;
      this.streaks[live++] = s;
      const f = 1 - s.age / s.life;
      this.world.line(s.x0, s.y0, s.x1, s.y1, s.thick * f, s.hex, f, 0.22);
    }
    this.streaks.length = live;
  }

  bangs(r: Reading) {
    const d = r.data;
    for (let i = 0; i < d[6]; i++) {
      const o = r.bangs + i * 7;
      const [kind, side, x0, y0, x1, y1, size] = d.subarray(o, o + 7);
      const [ax, bx] = [this.across(x0), this.across(x1)];
      if (kind === 0) {
        this.streaks.push({ x0: ax, y0: -y0, x1: bx, y1: -y1, age: 0, life: 0.45, thick: 0.3, hex: "#ffe9a8" });
        this.smoke.sparks(ax, -y0, 12, side === 0 ? 1 : -1);
        this.smoke.sparks(bx, -y1, 6);
        this.smoke.scrap(ax, -y0, 5, 0.7);
      } else if (kind === 1) this.smoke.burst(ax, -y0, Math.min(2.6, size / 1.5));
      else if (kind === 2) this.smoke.sparks(ax, -y0, 3);
      else if (kind === 3) this.smoke.burst(ax, -y0, 0.55);
      else if (kind >= 10) {
        const gun = KINDS[kind - 10] as Kind;
        const h = this.hulls[side as Side];
        const at = h?.design.parts.findIndex((p) => p.id === x1) ?? -1;
        if (h && at >= 0) h.recoil[at] = 1;
        const dir = side === 0 ? 1 : -1;
        if (gun === "rack") for (let j = 0; j < 6; j++) this.smoke.puff(ax, -y0 + 0.3, 0, 2.5, "#e4e2d8", 0.34, 0.6);
        else {
          const reach = gun === "long_gun" ? 1.4 : 0.9;
          for (let j = 0; j < (gun === "cannon" ? 7 : 3); j++) this.smoke.puff(ax + dir * reach, -y0, dir * (2 + j * 0.8), 0, gun === "cannon" ? "#d8d2c4" : "#fff0c0", 0.3, 0.4);
          this.smoke.sparks(ax + dir * reach, -y0, 7, dir);
        }
      }
    }
  }

  toWorld(side: Side, x: number, y: number): [number, number] {
    return [this.shipX(side, x), this.middle(side) - y - this.shipY(side)];
  }

  private ray = new Raycaster();
  private plane = new Plane(new Vector3(0, 0, 1), 0.2);
  at(px: number, py: number): { side: Side; x: number; y: number; wx: number; wy: number } {
    const b = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((px - b.left) / b.width) * 2 - 1, 1 - ((py - b.top) / b.height) * 2), this.camera);
    const v = new Vector3();
    this.ray.ray.intersectPlane(this.plane, v);
    const side: Side = v.x > this.gapShown / 2 ? 1 : 0;
    const front = this.front(side);
    const x = side === 0 ? v.x + front : this.gapShown + front - v.x;
    return { side, x, y: this.middle(side) - v.y - this.shipY(side), wx: v.x, wy: v.y };
  }

  screen(side: Side, x: number, y: number): [number, number] {
    const [wx, wy] = this.toWorld(side, x, y);
    const v = new Vector3(wx, wy, 0).project(this.camera);
    const b = this.canvas.getBoundingClientRect();
    return [((v.x + 1) / 2) * b.width, ((1 - v.y) / 2) * b.height];
  }

  get scale() {
    return this.cam.s;
  }
}
