import { BoxGeometry, CylinderGeometry, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedMesh, Matrix4, type Object3D, Quaternion, ShaderMaterial, Vector3 } from "three";
import { COMMON, SUN } from "./shade";

const MAX = 700;
type Scrap = { p: Vector3; v: Vector3; q: Quaternion; spin: Vector3; size: Vector3; age: number; life: number; tint: [number, number, number] };
const TINTS: [number, number, number][] = [
  [0.5, 0.52, 0.54],
  [0.12, 0.14, 0.16],
  [0.28, 0.3, 0.32],
  [0.62, 0.22, 0.05],
];

export class Bits {
  private meshes: InstancedMesh[] = [];
  private paint: InstancedBufferAttribute[] = [];
  private n = [0, 0];
  private scraps: Scrap[] = [];
  constructor(into: Object3D) {
    const mat = new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: { uSun: { value: SUN } },
      vertexShader: /* glsl */ `
        in vec4 aPaint; out vec4 vPaint; out vec3 vN; out vec3 vW;
        void main() {
          vPaint = aPaint;
          mat3 m = mat3(instanceMatrix);
          vN = normalize(m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))));
          vec4 w = instanceMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        in vec4 vPaint; in vec3 vN; in vec3 vW; out vec4 outColor; uniform vec3 uSun;
        ${COMMON}
        void main() {
          vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
          vec3 c = vPaint.rgb * (vec3(2.5, 2.4, 2.2) * max(0.0, dot(n, uSun)) + vec3(0.05, 0.06, 0.08));
          c += vec3(0.6) * ggx(n, v, uSun, 0.38) + vPaint.rgb * vPaint.a;
          outColor = vec4(srgb(film(c)), 1.0);
        }`,
    });
    const tube = new CylinderGeometry(0.5, 0.5, 1, 12);
    tube.rotateZ(-Math.PI / 2);
    for (const g of [new BoxGeometry(1, 1, 1), tube]) {
      const paint = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
      g.setAttribute("aPaint", paint);
      const mesh = new InstancedMesh(g, mat, MAX);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      into.add(mesh);
      this.meshes.push(mesh);
      this.paint.push(paint);
    }
  }
  private m = new Matrix4();
  private q = new Quaternion();
  private z = new Vector3(0, 0, 1);
  put(shape: 0 | 1, x: number, y: number, z: number, turn: number, w: number, h: number, d: number, tint: [number, number, number], glow = 0) {
    this.place(shape, this.m.compose(new Vector3(x, y, z), this.q.setFromAxisAngle(this.z, turn), new Vector3(w, h, d)), tint, glow);
  }
  private place(shape: 0 | 1, m: Matrix4, tint: [number, number, number], glow: number) {
    const i = this.n[shape];
    if (i >= MAX) return;
    m.toArray(this.meshes[shape].instanceMatrix.array, i * 16);
    this.paint[shape].array.set([...tint, glow], i * 4);
    this.n[shape]++;
  }
  scrap(x: number, y: number, n: number, v = 4, vx = 0, vy = 0) {
    for (let i = 0; i < n; i++) {
      if (this.scraps.length > 420) this.scraps.shift();
      const t = Math.random() * 6.28;
      const k = (0.2 + Math.random()) * v;
      const s = 0.05 + Math.random() * 0.16;
      this.scraps.push({
        p: new Vector3(x, y, Math.random() - 0.6),
        v: new Vector3(vx + Math.cos(t) * k, vy + Math.sin(t) * k, (Math.random() - 0.5) * 1.5),
        q: new Quaternion().random(),
        spin: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9),
        size: new Vector3(s * (0.6 + Math.random() * 1.6), s * (0.4 + Math.random()), s * 0.3),
        age: 0,
        life: 3 + Math.random() * 5,
        tint: TINTS[i % TINTS.length],
      });
    }
  }
  frame(dt: number) {
    const turn = new Quaternion();
    let n = 0;
    for (const s of this.scraps) {
      s.age += dt;
      if (s.age > s.life) continue;
      this.scraps[n++] = s;
      s.p.addScaledVector(s.v, dt);
      turn.set((s.spin.x * dt) / 2, (s.spin.y * dt) / 2, (s.spin.z * dt) / 2, 1).normalize();
      s.q.multiply(turn);
      const k = Math.min(1, (s.life - s.age) * 1.5);
      this.place(0, this.m.compose(s.p, s.q, s.size.clone().multiplyScalar(k)), s.tint, 0);
    }
    this.scraps.length = n;
  }
  flush() {
    this.meshes.forEach((mesh, i) => {
      mesh.count = this.n[i];
      mesh.instanceMatrix.needsUpdate = true;
      this.paint[i].needsUpdate = true;
      this.n[i] = 0;
    });
  }
  clear() {
    this.scraps.length = 0;
  }
}
