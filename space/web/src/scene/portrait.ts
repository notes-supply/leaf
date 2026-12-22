import { Color, Group, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { begin, type Checked, type Kind, people, spec } from "../rules";
import { Crew } from "./figures";
import { paints, SLOTS } from "./shade";
import { buildPart, buildShip, COATS } from "./ship";

export type Pictures = { parts: Record<string, string>; ships: string[]; faces: string[] };

export function pictures(): Pictures {
  const canvas = document.createElement("canvas");
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  gl.setClearColor(new Color("#000"), 0);
  const camera = new PerspectiveCamera(16, 1, 0.1, 200);
  const shoot = (scene: Scene, w: number, h: number, cx: number, cy: number, tall: number, turn = 0.42, lift = 0.22, z = -0.4) => {
    gl.setSize(w, h, false);
    camera.aspect = w / h;
    const dist = tall / 2 / Math.tan((camera.fov * Math.PI) / 360);
    camera.position.set(cx + Math.sin(turn) * dist, cy + Math.sin(lift) * dist, Math.cos(turn) * Math.cos(lift) * dist);
    camera.lookAt(cx, cy, z);
    camera.updateProjectionMatrix();
    gl.render(scene, camera);
    return canvas.toDataURL("image/webp", 0.92);
  };
  const parts: Record<string, string> = {};
  const wides: Partial<Record<Kind, [number, number, number]>> = { cannon: [0, 3, 1], long_gun: [0, 5.4, 1], burner: [0, 2.5, 1], engine: [-0.8, 2, 2], scatter: [0, 1.4, 1], dust: [0, 1.3, 1], radiator: [0, 2.7, 2] };
  for (const p of begin.parts) {
    const scene = new Scene();
    const k = buildPart(p.kind as Kind, "right");
    const look = paints();
    look.parts.set([1, 0, 0, 1], 0);
    look.parts.set([1, 0, 0, 1], SLOTS * 4);
    look.push();
    const mesh = new Mesh(k.geometry(), look.material);
    scene.add(mesh);
    const s = spec[p.kind];
    const [x0, x1, tall] = wides[p.kind] ?? [0, s.w, s.h];
    parts[p.kind] = shoot(scene, 144, 104, (x0 + x1) / 2, tall / 2, Math.max(tall * 1.16, ((x1 - x0) * 1.06) / 1.38), -0.42, 0.24);
    mesh.geometry.dispose();
    look.dispose();
  }
  const ships = begin.stock.map((f: Checked) => {
    const scene = new Scene();
    const s = buildShip(f.design, f.report, COATS[1]);
    const g = new Group();
    g.add(s.group);
    g.scale.x = -1;
    scene.add(g);
    const xs = f.design.rooms.flatMap((r) => [r.x, r.x + r.w]).concat(f.design.plates.flatMap(([x]) => [x, x + 1]));
    const ys = f.design.rooms.flatMap((r) => [r.y, r.y + r.h]).concat(f.design.plates.flatMap(([, y]) => [y, y + 1]));
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const url = shoot(scene, 208, 128, -(l + r) / 2, begin.h - (t + b) / 2, Math.max(b - t + 2, (r - l + 3) / 1.62), 0, 0);
    s.dispose();
    return url;
  });
  const faces = people.map((_, who) => {
    const scene = new Scene();
    const k = new Crew(scene);
    k.put({ x: 0, y: 0, z: 0, tilt: 0, facing: 1, who, side: 0, pose: "stand", beat: 0, thin: false, light: [1.15, 1.18, 1.22] });
    k.flush();
    return shoot(scene, 96, 96, 0.0, 0.6, 0.58, 0.12, 0.06, 0);
  });
  gl.dispose();
  gl.forceContextLoss();
  return { parts, ships, faces };
}
