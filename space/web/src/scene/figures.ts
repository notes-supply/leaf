import { BoxGeometry, type BufferGeometry, CapsuleGeometry, Color, DynamicDrawUsage, GLSL3, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, type Object3D, ShaderMaterial } from "three";

const material = () =>
  new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: /* glsl */ `
      in vec4 aPaint;
      out vec4 vPaint;
      out vec3 vN;
      void main() {
        vPaint = aPaint;
        vN = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));
        gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      in vec4 vPaint;
      in vec3 vN;
      out vec4 outColor;
      vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      void main() {
        float key = max(0.0, dot(normalize(vN), normalize(vec3(-0.35, 0.75, 0.6))));
        outColor = vec4(vPaint.rgb * mix(1.0, 0.42 + 0.78 * key, vPaint.a), 1.0);
        outColor.rgb = srgb(outColor.rgb);
      }`,
  });

type V = [number, number, number];
const tone = new Map<string, V>();
export function rgb(hex: string): V {
  let c = tone.get(hex);
  if (!c) {
    const k = new Color(hex);
    c = [k.r, k.g, k.b];
    tone.set(hex, c);
  }
  return c;
}

class Batch {
  mesh: InstancedMesh;
  paint: InstancedBufferAttribute;
  n = 0;
  constructor(
    geo: BufferGeometry,
    readonly max: number,
    into: Object3D,
  ) {
    this.mesh = new InstancedMesh(geo, material(), max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.paint = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.paint.setUsage(DynamicDrawUsage);
    geo.setAttribute("aPaint", this.paint);
    this.mesh.frustumCulled = false;
    into.add(this.mesh);
  }
  put(m: ArrayLike<number>, c: V, light: V, solid: number) {
    if (this.n >= this.max) return;
    this.mesh.instanceMatrix.array.set(m, this.n * 16);
    this.paint.array.set([c[0] * light[0], c[1] * light[1], c[2] * light[2], solid], this.n * 4);
    this.n++;
  }
  flush() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.paint.needsUpdate = true;
    this.n = 0;
  }
}

const m = new Float32Array(16);

export class Clayworks {
  private balls: Batch;
  private rods: Batch;
  private bricks: Batch;
  private lumps: Batch;
  light: V = [1, 1, 1];
  private from: V = [0, 0, 0];
  private by = 1;
  grow(x: number, y: number, z: number, by: number) {
    this.from = [x, y, z];
    this.by = by;
  }
  private fit() {
    if (this.by === 1) return;
    for (let i = 0; i < 12; i++) if (i % 4 !== 3) m[i] *= this.by;
    for (let i = 0; i < 3; i++) m[12 + i] = this.from[i] + (m[12 + i] - this.from[i]) * this.by;
  }
  constructor(into: Object3D) {
    this.balls = new Batch(new IcosahedronGeometry(1, 2), 900, into);
    this.rods = new Batch(new CapsuleGeometry(1, 1, 3, 8), 900, into);
    this.bricks = new Batch(new BoxGeometry(1, 1, 1), 1200, into);
    this.lumps = new Batch(new IcosahedronGeometry(1, 0), 900, into);
  }
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, hex: string) {
    m.fill(0);
    m[0] = rx;
    m[5] = ry;
    m[10] = rz;
    m[12] = x;
    m[13] = y;
    m[14] = z;
    m[15] = 1;
    this.fit();
    this.balls.put(m, rgb(hex), this.light, 1);
  }
  rod(a: V, b: V, r: number, hex: string) {
    const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d) || 0.001;
    const y: V = [d[0] / len, d[1] / len, d[2] / len];
    const up: V = Math.abs(y[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let x: V = [y[1] * up[2] - y[2] * up[1], y[2] * up[0] - y[0] * up[2], y[0] * up[1] - y[1] * up[0]];
    const xl = Math.hypot(...x);
    x = [x[0] / xl, x[1] / xl, x[2] / xl];
    const z: V = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    m.set([x[0] * r, x[1] * r, x[2] * r, 0, y[0] * len, y[1] * len, y[2] * len, 0, z[0] * r, z[1] * r, z[2] * r, 0]);
    m.set([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1], 12);
    this.fit();
    this.rods.put(m, rgb(hex), this.light, 1);
  }
  brick(x: number, y: number, z: number, w: number, h: number, d: number, turn: number, hex: string, solid = 1) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    m.set([c * w, s * w, 0, 0, -s * h, c * h, 0, 0, 0, 0, d, 0, x, y, z, 1]);
    this.fit();
    this.bricks.put(m, rgb(hex), this.light, solid);
  }
  lump(x: number, y: number, z: number, r: number, turn: number, color: V, solid = 1) {
    const [c, s] = [Math.cos(turn) * r, Math.sin(turn) * r];
    m.set([c, s, 0, 0, -s, c, 0, 0, 0, 0, r, 0, x, y, z, 1]);
    this.lumps.put(m, color, this.light, solid);
  }
  flush() {
    for (const b of [this.balls, this.rods, this.bricks, this.lumps]) b.flush();
  }
}

const SKINS = ["#e8b896", "#8a5a3c", "#c98f64", "#f0c9a8", "#6b4530", "#d9a47c"];
const HAIR = ["#2a211d", "#7a4a26", "#c9a24b", "#9a3a22", "#d8d2c4", "#4a3426", "#1f2a33"];
const TRADES = { guns: "#d9992a", machines: "#2f8a86", flying: "#e9e4d6" };

export type Body = {
  x: number;
  y: number;
  z: number;
  flip: number;
  facing: number;
  look: number;
  trade: keyof typeof TRADES;
  side: number;
  pose: "stand" | "walk" | "climb" | "work" | "hammer" | "hose" | "lie" | "dead";
  beat: number;
  thin: boolean;
  hp: number;
};

export function person(k: Clayworks, b: Body) {
  k.grow(b.x, b.y, b.z, 1.16);
  figure(k, b);
  k.grow(0, 0, 0, 1);
}

function figure(k: Clayworks, b: Body) {
  const skin = SKINS[(b.look * 5) % SKINS.length];
  const hair = HAIR[(b.look * 3) % HAIR.length];
  const coat = TRADES[b.trade];
  const slacks = b.side === 0 ? "#34424c" : "#4a3a34";
  const collar = b.side === 0 ? "#f1ecdd" : "#b5412b";
  const f = b.facing * b.flip;
  if (b.pose === "lie" || b.pose === "dead") {
    const y = b.y + (b.pose === "lie" ? 0.24 : 0.12);
    const at = (d: number, up: number, z: number): V => [b.x + d * f, y + up, b.z + z];
    k.rod(at(-0.3, 0, 0), at(-0.08, 0, 0.02), 0.05, slacks);
    k.rod(at(-0.3, 0, 0.1), at(-0.08, 0, 0.1), 0.05, slacks);
    k.ball(b.x + 0.06 * f, y + 0.02, b.z + 0.05, 0.17, 0.1, 0.12, coat);
    k.rod(at(0.12, 0.02, 0.14), at(-0.06, b.pose === "dead" ? -0.04 : 0.06, 0.18), 0.04, coat);
    if (b.thin) {
      k.ball(b.x + 0.31 * f, y + 0.05, b.z + 0.04, 0.155, 0.15, 0.155, "#dfe5e2");
      k.ball(b.x + 0.35 * f, y + 0.08, b.z + 0.11, 0.1, 0.09, 0.1, "#24323a");
      return;
    }
    k.ball(b.x + 0.3 * f, y + 0.04, b.z + 0.04, 0.125, 0.115, 0.12, skin);
    k.ball(b.x + 0.34 * f, y + 0.06, b.z + 0.02, 0.125, 0.12, 0.125, hair);
    return;
  }
  const s = Math.sin(b.beat);
  const c = Math.cos(b.beat);
  const bob = b.pose === "walk" ? Math.abs(c) * 0.025 : b.pose === "stand" || b.pose === "work" ? Math.sin(b.beat * 0.3) * 0.006 : 0;
  const Y = b.y + bob;
  const at = (d: number, up: number, z: number): V => [b.x + d * f, Y + up, b.z + z];
  const lean = b.pose === "walk" ? 0.03 : b.pose === "hammer" || b.pose === "hose" ? 0.05 : 0;
  const stride = b.pose === "walk" ? 0.13 * s : 0;
  const lift = b.pose === "climb" ? 0.09 * s : 0;
  const hipL = at(-0.01, 0.27, 0.06);
  const hipR = at(-0.01, 0.27, -0.06);
  const footL = at(stride, 0.045 + Math.max(0, b.pose === "walk" ? c * 0.05 : lift), 0.07);
  const footR = at(-stride, 0.045 + Math.max(0, b.pose === "walk" ? -c * 0.05 : -lift), -0.07);
  k.rod(hipL, footL, 0.05, slacks);
  k.rod(hipR, footR, 0.05, slacks);
  k.ball(footL[0] + 0.03 * f, footL[1] - 0.01, footL[2], 0.075, 0.042, 0.05, "#1d2326");
  k.ball(footR[0] + 0.03 * f, footR[1] - 0.01, footR[2], 0.075, 0.042, 0.05, "#1d2326");
  k.ball(b.x + lean * 0.5 * f, Y + 0.385, b.z, 0.125, 0.165, 0.14, coat);
  k.ball(b.x + lean * f, Y + 0.53, b.z, 0.115, 0.05, 0.125, collar);
  const shL = at(lean + 0.01, 0.47, 0.13);
  const shR = at(lean + 0.01, 0.47, -0.13);
  let handL: V;
  let handR: V;
  const swing = b.pose === "walk" ? 0.12 * s : 0;
  if (b.pose === "climb") {
    handL = at(0.1, 0.62 + 0.1 * s, 0.05);
    handR = at(0.1, 0.62 - 0.1 * s, -0.12);
  } else if (b.pose === "hammer") {
    const blow = Math.max(0, Math.sin(b.beat * 1.4));
    handL = at(0.17 + 0.06 * (1 - blow), 0.4 + blow * 0.32, 0.12);
    handR = at(0.2, 0.36, -0.08);
    k.rod(handL, [handL[0] + (0.1 - blow * 0.12) * f, handL[1] + 0.1 + blow * 0.06, handL[2]], 0.017, "#6d4a30");
    k.brick(handL[0] + (0.12 - blow * 0.13) * f, handL[1] + 0.12 + blow * 0.07, handL[2], 0.1, 0.055, 0.055, blow * f, "#9aa3a5");
  } else if (b.pose === "hose") {
    handL = at(0.2, 0.38, 0.1);
    handR = at(0.17, 0.33, -0.05);
    k.rod(at(0.1, 0.2, 0.14), at(0.1, 0.38, 0.14), 0.055, "#c2432a");
    k.rod(handL, at(0.3, 0.4, 0.08), 0.022, "#1d2326");
  } else if (b.pose === "work") {
    handL = at(0.2, 0.42 + 0.025 * s, 0.09);
    handR = at(0.2, 0.44 - 0.025 * s, -0.09);
  } else {
    handL = at(0.02 - swing, 0.27, 0.16);
    handR = at(0.02 + swing, 0.27, -0.16);
  }
  k.rod(shL, handL, 0.042, coat);
  k.rod(shR, handR, 0.042, coat);
  k.ball(...handL, 0.044, 0.044, 0.044, skin);
  k.ball(...handR, 0.044, 0.044, 0.044, skin);
  const hx = b.x + (lean + 0.015) * f;
  const hy = Y + 0.665;
  if (b.thin) {
    k.ball(hx, hy + 0.01, b.z, 0.16, 0.16, 0.16, "#dfe5e2");
    k.ball(hx + 0.075 * f, hy + 0.01, b.z + 0.07, 0.1, 0.095, 0.1, "#24323a");
    k.rod(at(-0.13, 0.32, -0.03), at(-0.13, 0.5, -0.03), 0.06, "#8d979a");
    return;
  }
  k.ball(hx, hy, b.z, 0.125, 0.13, 0.125, skin);
  k.ball(hx + 0.12 * f, hy - 0.005, b.z + 0.025, 0.028, 0.024, 0.026, skin);
  for (const z of [0.075, 0.0]) k.ball(hx + (0.1 - (z > 0.05 ? 0.012 : 0)) * f, hy + 0.028, b.z + z + 0.022, 0.014, 0.02, 0.014, "#1a1c1e");
  switch (b.look % 7) {
    case 0:
      k.ball(hx - 0.02 * f, hy + 0.045, b.z, 0.135, 0.11, 0.135, hair);
      k.ball(hx - 0.13 * f, hy + 0.07, b.z, 0.06, 0.06, 0.06, hair);
      break;
    case 1:
      k.ball(hx - 0.01 * f, hy + 0.06, b.z, 0.136, 0.095, 0.136, "#c2432a");
      k.ball(hx - 0.01 * f, hy + 0.17, b.z, 0.035, 0.035, 0.035, "#f1ecdd");
      break;
    case 2:
      k.ball(hx - 0.035 * f, hy + 0.03, b.z, 0.135, 0.13, 0.14, hair);
      k.ball(hx - 0.08 * f, hy - 0.08, b.z, 0.08, 0.13, 0.13, hair);
      break;
    case 3:
      k.ball(hx - 0.015 * f, hy + 0.065, b.z, 0.135, 0.085, 0.135, "#34424c");
      k.brick(hx + 0.13 * f, hy + 0.06, b.z, 0.13, 0.018, 0.2, 0, "#1d2326");
      break;
    case 4:
      k.ball(hx + 0.035 * f, hy - 0.075, b.z + 0.01, 0.105, 0.085, 0.115, hair);
      break;
    case 5:
      k.ball(hx - 0.02 * f, hy + 0.05, b.z, 0.15, 0.12, 0.15, hair);
      k.ball(hx - 0.02 * f, hy + 0.12, b.z, 0.13, 0.09, 0.13, hair);
      break;
    default:
      k.ball(hx - 0.025 * f, hy + 0.045, b.z, 0.134, 0.105, 0.134, hair);
      k.rod([hx + 0.05 * f, hy + 0.05, b.z + 0.125], [hx - 0.1 * f, hy + 0.05, b.z + 0.1], 0.02, "#dfa32c");
  }
}
