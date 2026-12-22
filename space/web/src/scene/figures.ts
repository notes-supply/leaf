import { BackSide, BoxGeometry, DynamicDrawUsage, FrontSide, GLSL3, InstancedBufferAttribute, InstancedMesh, Matrix4, type Object3D, ShaderMaterial } from "three";
import { COMMON } from "./shade";
import { COLS, skins, slotOf } from "./skins";

const MAX = 700;
const U = 0.84 / 19;

function material(outline: boolean) {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    side: outline ? BackSide : FrontSide,
    uniforms: { uSkins: { value: skins() } },
    vertexShader: /* glsl */ `
      in vec4 aSkin;
      in vec3 aDims;
      in vec4 aLight;
      out vec2 vUv;
      out vec3 vLight;
      flat out vec4 vSkin;
      flat out vec3 vDims;
      void main() {
        vSkin = aSkin;
        vDims = aDims;
        float w = aDims.x, h = aDims.y, d = aDims.z;
        vec3 p = position + 0.5;
        vec3 q = position - 0.0;
        vec2 uv;
        if (normal.z > 0.5) uv = vec2(d + p.x * w, d + (1.0 - p.y) * h);
        else if (normal.z < -0.5) uv = vec2(2.0 * d + w + (1.0 - p.x) * w, d + (1.0 - p.y) * h);
        else if (normal.x < -0.5) uv = vec2(p.z * d, d + (1.0 - p.y) * h);
        else if (normal.x > 0.5) uv = vec2(d + w + (1.0 - p.z) * d, d + (1.0 - p.y) * h);
        else if (normal.y > 0.5) uv = vec2(d + p.x * w, p.z * d);
        else uv = vec2(d + w + p.x * w, p.z * d);
        vUv = uv;
        mat3 m = mat3(instanceMatrix);
        vec3 n = normalize(m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))));
        float key = max(0.0, dot(n, normalize(vec3(-0.3, 0.86, 0.42))));
        float front = max(0.0, n.z);
        vLight = aLight.rgb * (0.34 + 0.62 * key + 0.34 * front);
        vec4 at = instanceMatrix * vec4(position, 1.0);
        ${outline ? `vec3 e = vec3(length(m[0]), length(m[1]), length(m[2])); at = instanceMatrix * vec4(position * (1.0 + ${(U * 1.5).toFixed(5)} / e), 1.0);` : ""}
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uSkins;
      in vec2 vUv;
      in vec3 vLight;
      flat in vec4 vSkin;
      flat in vec3 vDims;
      out vec4 outColor;
      ${COMMON}
      void main() {
        ${
          outline
            ? "outColor = vec4(0.012, 0.015, 0.02, 1.0);"
            : `vec3 base;
        if (vSkin.x < 0.0) base = vSkin.yzw;
        else {
          float slot = vSkin.x;
          vec2 at = vec2(mod(slot, ${COLS}.0), floor(slot / ${COLS}.0)) * 64.0 + vSkin.yz + clamp(vUv, vec2(0.01), vec2(2.0 * (vDims.x + vDims.z) - 0.01, vDims.y + vDims.z - 0.01));
          vec3 c = texelFetch(uSkins, ivec2(at), 0).rgb;
          base = pow(c, vec3(2.2));
        }
        outColor = vec4(srgb(film(base * vLight * 1.35)), 1.0);`
        }
      }`,
  });
}

type V = [number, number, number];

export type Body = {
  x: number;
  y: number;
  z: number;
  facing: number;
  tilt: number;
  who: number;
  side: number;
  pose: "stand" | "walk" | "climb" | "work" | "hammer" | "hose" | "lie" | "dead";
  beat: number;
  thin: boolean;
  light: V;
};

const root = new Matrix4();
const m = new Matrix4();
const t = new Matrix4();

export class Crew {
  private solid: InstancedMesh;
  private edge: InstancedMesh;
  private skin = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private dims = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage);
  private glow = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private n = 0;
  constructor(into: Object3D) {
    const make = (outline: boolean) => {
      const g = new BoxGeometry(1, 1, 1);
      g.setAttribute("aSkin", this.skin);
      g.setAttribute("aDims", this.dims);
      g.setAttribute("aLight", this.glow);
      const mesh = new InstancedMesh(g, material(outline), MAX);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      into.add(mesh);
      return mesh;
    };
    this.solid = make(false);
    this.edge = make(true);
    this.edge.instanceMatrix = this.solid.instanceMatrix;
  }

  private box(joint: V, swing: number, out: number, offset: V, size: V, skin: [number, number, number, number], dims: V, light: V) {
    if (this.n >= MAX) return;
    m.copy(root).multiply(t.makeTranslation(...joint));
    if (swing) m.multiply(t.makeRotationX(swing));
    if (out) m.multiply(t.makeRotationZ(out));
    m.multiply(t.makeTranslation(...offset)).multiply(t.makeScale(...size));
    m.toArray(this.solid.instanceMatrix.array, this.n * 16);
    this.skin.array.set(skin, this.n * 4);
    this.dims.array.set(dims, this.n * 3);
    this.glow.array.set([...light, 1], this.n * 4);
    this.n++;
  }

  put(b: Body) {
    const lying = b.pose === "lie" || b.pose === "dead";
    const slot = slotOf(b.who, b.side, b.thin);
    const s = Math.sin(b.beat);
    const bob = b.pose === "walk" ? Math.abs(Math.cos(b.beat)) * U * 0.7 : 0;
    root.makeTranslation(b.x, b.y + bob, b.z).multiply(t.makeRotationZ(b.tilt));
    if (lying) {
      root.multiply(t.makeTranslation(-9 * U * b.facing, (b.pose === "lie" ? 5.2 : 2) * U, 0)).multiply(t.makeRotationZ((-Math.PI / 2) * b.facing)).multiply(t.makeRotationY(b.facing * 0.5));
    } else {
      const away = b.pose === "work" || b.pose === "hammer" || b.pose === "climb" ? 0.86 : b.pose === "walk" ? 0.86 : 0.5;
      root.multiply(t.makeRotationY(b.facing * away));
    }
    let [armL, armR, legL, legR, head] = [0.06, -0.06, 0, 0, 0];
    if (b.pose === "walk") [armL, armR, legL, legR] = [s * 0.8, -s * 0.8, -s * 0.85, s * 0.85];
    else if (b.pose === "climb") [armL, armR, legL, legR] = [-2.5 + s * 0.4, -2.5 - s * 0.4, -0.35 - s * 0.4, -0.35 + s * 0.4];
    else if (b.pose === "work") [armL, armR, head] = [-1.15 + s * 0.07, -1.2 - s * 0.07, 0.1];
    else if (b.pose === "hammer") [armL, armR, legL, head] = [-1.25 - Math.max(0, Math.sin(b.beat * 1.4)) * 1.1, -0.9, 0.12, 0.14];
    else if (b.pose === "hose") [armL, armR, legL, legR] = [-1.35, -1.25, 0.16, -0.16];
    else if (b.pose === "stand") [armL, armR] = [s * 0.05, -s * 0.05];
    const l = b.light;
    this.box([1 * U, 5 * U, 0], legL, 0, [0, -2.5 * U, 0], [2 * U, 5 * U, 2.6 * U], [slot, 16, 48, 0], [4, 12, 4], l);
    this.box([-1 * U, 5 * U, 0], legR, 0, [0, -2.5 * U, 0], [2 * U, 5 * U, 2.6 * U], [slot, 0, 16, 0], [4, 12, 4], l);
    this.box([0, 5 * U, 0], 0, 0, [0, 3 * U, 0], [4 * U, 6 * U, 3 * U], [slot, 16, 16, 0], [8, 12, 4], l);
    this.box([3 * U, 10.4 * U, 0], armL, 0.04, [0, -2.4 * U, 0], [2 * U, 6 * U, 2.5 * U], [slot, 32, 48, 0], [4, 12, 4], l);
    this.box([-3 * U, 10.4 * U, 0], armR, -0.04, [0, -2.4 * U, 0], [2 * U, 6 * U, 2.5 * U], [slot, 40, 16, 0], [4, 12, 4], l);
    this.box([0, 11 * U, 0], head, 0, [0, 4 * U, 0.3 * U], [8 * U, 8 * U, 8 * U], [slot, 0, 0, 0], [8, 8, 8], l);
    if (b.pose === "hammer") {
      this.box([3 * U, 10.4 * U, 0], armL, 0.04, [0, -5.4 * U, 3 * U], [1 * U, 1.2 * U, 6 * U], [-1, 0.2, 0.22, 0.24], [1, 1, 1], l);
      this.box([3 * U, 10.4 * U, 0], armL, 0.04, [0, -5.4 * U, 6 * U], [1.6 * U, 3.4 * U, 1.6 * U], [-1, 0.75, 0.26, 0.05], [1, 1, 1], l);
    }
    if (b.pose === "hose") {
      this.box([0, 8 * U, 0], 0, 0, [2 * U, 0, 4.6 * U], [2.4 * U, 5 * U, 2.4 * U], [-1, 0.62, 0.03, 0.02], [1, 1, 1], l);
      this.box([0, 8 * U, 0], 0, 0, [2 * U, 2.2 * U, 7 * U], [1 * U, 1 * U, 4 * U], [-1, 0.03, 0.03, 0.03], [1, 1, 1], l);
    }
  }

  flush() {
    for (const mesh of [this.solid, this.edge]) mesh.count = this.n;
    this.solid.instanceMatrix.needsUpdate = true;
    this.skin.needsUpdate = this.dims.needsUpdate = this.glow.needsUpdate = true;
    this.n = 0;
  }
}
