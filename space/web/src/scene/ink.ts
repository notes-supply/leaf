import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, GLSL3, Mesh, type Object3D, ShaderMaterial } from "three";

const MAX = 6000;
const memo = new Map<string, [number, number, number]>();

export class Ink {
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 4);
  private n = 0;
  private geo = new BufferGeometry();
  mesh: Mesh;
  constructor(into: Object3D, order = 10, through = true) {
    this.geo.setAttribute("position", new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    this.geo.setAttribute("aInk", new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    this.mesh = new Mesh(
      this.geo,
      new ShaderMaterial({
        glslVersion: GLSL3,
        transparent: true,
        depthTest: !through,
        depthWrite: false,
        side: 2,
        vertexShader: "in vec4 aInk; out vec4 v; void main() { v = aInk; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "precision highp float; in vec4 v; out vec4 outColor; vec3 srgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }\nvoid main() { outColor = vec4(srgb(v.rgb), v.a); }",
      }),
    );
    this.mesh.renderOrder = order;
    this.mesh.frustumCulled = false;
    into.add(this.mesh);
  }
  private put(x: number, y: number, z: number, c: [number, number, number], a: number) {
    if (this.n >= MAX) return;
    this.pos.set([x, y, z], this.n * 3);
    this.col.set([c[0], c[1], c[2], a], this.n * 4);
    this.n++;
  }
  tri(a: [number, number], b: [number, number], c: [number, number], z: number, hex: string, alpha: number) {
    let k = memo.get(hex);
    if (!k) {
      const q = new Color(hex);
      k = [q.r, q.g, q.b];
      memo.set(hex, k);
    }
    this.put(a[0], a[1], z, k, alpha);
    this.put(b[0], b[1], z, k, alpha);
    this.put(c[0], c[1], z, k, alpha);
  }
  rect(x: number, y: number, w: number, h: number, hex: string, alpha = 1, z = 0.1) {
    this.tri([x, y], [x + w, y], [x + w, y + h], z, hex, alpha);
    this.tri([x, y], [x + w, y + h], [x, y + h], z, hex, alpha);
  }
  frame(x: number, y: number, w: number, h: number, t: number, hex: string, alpha = 1, z = 0.1) {
    this.rect(x - t, y - t, w + 2 * t, t, hex, alpha, z);
    this.rect(x - t, y + h, w + 2 * t, t, hex, alpha, z);
    this.rect(x - t, y, t, h, hex, alpha, z);
    this.rect(x + w, y, t, h, hex, alpha, z);
  }
  line(x0: number, y0: number, x1: number, y1: number, t: number, hex: string, alpha = 1, z = 0.1) {
    const [dx, dy] = [x1 - x0, y1 - y0];
    const l = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [(-dy / l) * t * 0.5, (dx / l) * t * 0.5];
    this.tri([x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], z, hex, alpha);
    this.tri([x0 + nx, y0 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny], z, hex, alpha);
  }
  disc(x: number, y: number, r: number, hex: string, alpha = 1, z = 0.1, seg = 18) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const b = ((i + 1) / seg) * Math.PI * 2;
      this.tri([x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(b) * r, y + Math.sin(b) * r], z, hex, alpha);
    }
  }
  ring(x: number, y: number, r: number, t: number, hex: string, alpha = 1, z = 0.1, part = 1) {
    const seg = 28;
    for (let i = 0; i < seg * part; i++) {
      const a = Math.PI / 2 - (i / seg) * Math.PI * 2;
      const b = Math.PI / 2 - ((i + 1) / seg) * Math.PI * 2;
      this.line(x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(b) * r, y + Math.sin(b) * r, t, hex, alpha, z);
    }
  }
  flush() {
    this.geo.setDrawRange(0, this.n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aInk.needsUpdate = true;
    this.n = 0;
  }
}
