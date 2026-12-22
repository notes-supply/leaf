import { Color, Group, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { type Checked, type Kind, begin, people, spec } from "../rules";
import { Clayworks, person } from "./figures";
import { paints } from "./shade";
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
    return canvas.toDataURL("image/webp", 0.9);
  };
  const parts: Record<string, string> = {};
  for (const p of begin.parts) {
    const scene = new Scene();
    const k = buildPart(p.kind as Kind, "right");
    const look = paints();
    look.parts.set([1, 0, 0, 1], 0);
    look.parts.set([1, 0, 0, 1], 128 * 4);
    look.push();
    const mesh = new Mesh(k.geometry(), look.material);
    scene.add(mesh);
    const s = spec[p.kind];
    const wide = p.kind === "cannon" ? 3 : p.kind === "long_gun" ? 5.4 : p.kind === "burner" ? 2.6 : p.kind === "radiator" ? 2.2 : s.w;
    const tall = p.kind === "engine" ? 2.7 : s.h;
    const cy = p.kind === "engine" ? 0.65 : s.h / 2;
    parts[p.kind] = shoot(scene, 132, 108, wide / 2, cy, Math.max(tall * 1.22, (wide * 1.12) / 1.22), p.kind === "long_gun" ? 0.5 : 0.4);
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
    const url = shoot(scene, 176, 176, -(l + r) / 2, begin.h - (t + b) / 2, Math.max(b - t, r - l) + 3.4, 0, 0);
    s.dispose();
    return url;
  });
  const faces = people.map((p, who) => {
    const scene = new Scene();
    const k = new Clayworks(scene);
    k.light = [1.15, 1.08, 0.98];
    const trade = p.guns >= p.machines && p.guns >= p.flying ? "guns" : p.machines >= p.flying ? "machines" : "flying";
    person(k, { x: 0, y: 0, z: 0, flip: 1, facing: 1, look: p.look, trade, side: 0, pose: "stand", beat: who, thin: false, hp: 100 });
    k.flush();
    return shoot(scene, 96, 96, 0.02, 0.68, 0.6, 0.62, 0.06, 0);
  });
  gl.dispose();
  gl.forceContextLoss();
  return { parts, ships, faces };
}
