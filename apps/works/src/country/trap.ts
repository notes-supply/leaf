// The pony trap on the country, where a ride has it (`Seen`), through the world's camera: close in, the yard's own
// trap (`art/trap.ts`) facing the way it heads in sixteen ways, its wheels turning as it rolls, its legs in step and
// its driver on the bench; far out, a small marker pointing the way it goes. Drawn over the ground and under the
// names, with a soft shadow; nothing at all when it is off the frame.
import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { type Body, type Dir, FOOT_X, FOOT_Y, POSE, posed } from "@sequoia-leaf/kit/skin.ts";
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";
import type { Seen } from "@sequoia-leaf/world/ride";

import { TILE } from "../art/belts.ts";
import {
  IDLE,
  type Layers,
  mirror,
  ROLL,
  SLANT,
  slanted,
  trapBack,
  trapFront,
  trapSide,
  TURNS_A_SECOND,
} from "../art/trap.ts";
import { type Camera, inWorld, toScreen } from "../view/camera.ts";

/** A way it faces: which picture, slanted how far (`slanted`: down the screen for a slope above 0), turned over to its left side. */
interface Face {
  readonly view: "side" | "front" | "back";
  readonly slope: number;
  readonly left: boolean;
}
const side = (slope: number, left: boolean): Face => ({ view: "side", slope, left });
const [FRONT, BACK]: Face[] = [
  { view: "front", slope: 0, left: false },
  { view: "back", slope: 0, left: false },
];
/** The sixteen ways it faces, from east round by south (the way a heading turns on the screen). */
const FACES: readonly Face[] = [
  side(0, false),
  side(0.5, false),
  side(1, false),
  FRONT,
  FRONT,
  FRONT,
  side(1, true),
  side(0.5, true),
  side(0, true),
  side(-0.5, true),
  side(-1, true),
  BACK,
  BACK,
  BACK,
  side(-1, false),
  side(-0.5, false),
].map((f) => f ?? side(0, false));
/** Moments drawn (at rest, the trot's two halves, idle) and the spokes' two places. */
const [MOMENTS, SPOKES] = [4, 2];
/** A cell of the atlas, in art pixels, and where the trap's spot (the ground under its middle) is in it. */
const [CELL_W, CELL_H, SPOT_X, SPOT_Y] = [40, 44, 20, 34];
/** Below this many screen pixels a tile it is too small to read: the marker instead. */
const MARK_BELOW = 8;
/** Art pixels rolled between one place of the spokes and the next (a wheel of radius 5, four spokes), and the most changes a second. */
const SPOKE_ROLL = (2 * Math.PI * 5) / 8;
const SPOKES_A_SECOND = 12;

/** The driver's seat, by the way the picture faces: across from the spot and up from it, in art pixels; and which way they face. */
function seat(face: Face): { x: number; up: number; dir: Dir } {
  if (face.view === "front") return { x: -4, up: 9, dir: 0 };
  if (face.view === "back") return { x: 4, up: 8, dir: 3 };
  // The right side's seat is 8 behind the spot; a slanted picture moves each column with the slant (`slanted`).
  const up = 6 - Math.round(-8 * SLANT * face.slope);
  return face.left ? { x: 8, up, dir: 1 } : { x: -8, up, dir: 2 };
}

/** Every face, moment and place of the spokes in one canvas, its driver sitting between the trap's two layers. */
function atlas(driver: Body | null): HTMLCanvasElement {
  const { c, g } = makeCanvas(CELL_W * FACES.length, CELL_H * MOMENTS * SPOKES);
  FACES.forEach((face, k) =>
    Array.from({ length: MOMENTS * SPOKES }, (_, row) => {
      const [moment, turned] = [row % MOMENTS, row >= MOMENTS];
      const picture: Layers =
        face.view === "front"
          ? trapFront(moment, turned)
          : face.view === "back"
            ? trapBack(moment, turned)
            : trapSide(moment, turned);
      const slant = (l: Layers): Layers =>
        face.slope === 0 ? l : { under: slanted(l.under, face.slope), over: slanted(l.over, face.slope) };
      const shown = slant(picture);
      const { under, over } = face.left ? { under: mirror(shown.under), over: mirror(shown.over) } : shown;
      const [ox, oy] = [k * CELL_W + SPOT_X, row * CELL_H + SPOT_Y];
      g.drawImage(under.c, ox - under.ax, oy - under.ay);
      const s = seat(face);
      const sitting = driver === null ? undefined : posed(driver, s.dir, POSE.sit);
      if (sitting) g.drawImage(sitting, ox + s.x - FOOT_X, oy - s.up - FOOT_Y);
      g.drawImage(over.c, ox - over.ax, oy - over.ay);
    }),
  );
  return c;
}

const VS = `#version 300 es
in vec2 corner;
uniform vec4 rect;
uniform vec2 size;
out vec2 at;
void main() {
  at = corner;
  vec2 p = rect.xy + corner * rect.zw;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D art;
uniform vec4 cell;
uniform int mode;
uniform float alpha;
uniform float heading;
out vec4 colour;
void main() {
  if (mode == 0) {
    vec4 c = texture(art, cell.xy + at * cell.zw);
    // The yard's dusk over the art (lamplight's DUSK): half its light, a deep violet under.
    colour = vec4(c.rgb * 0.498 + vec3(16.0, 7.0, 25.0) / 255.0 * c.a, c.a) * alpha;
  } else if (mode == 1) {
    float d = length((at - 0.5) * 2.0);
    float a = 0.32 * (1.0 - smoothstep(0.55, 1.0, d));
    colour = vec4(vec3(0.03, 0.01, 0.06) * a, a);
  } else {
    // An arrow pointing the way it heads, crisp-edged: a gold head with a dark rim.
    vec2 p = (at - 0.5) * 2.0;
    vec2 q = vec2(cos(heading) * p.x + sin(heading) * p.y, -sin(heading) * p.x + cos(heading) * p.y);
    float inside = max(abs(q.y) * 1.1 - (0.75 - q.x) * 0.62, max(-q.x - 0.55, q.x - 0.8));
    if (inside > 0.12) discard;
    vec3 c = inside > -0.06 ? vec3(0.1, 0.06, 0.12) : vec3(0.96, 0.73, 0.37);
    colour = vec4(c, 1.0);
  }
}`;

/** What the trap needs on a card: its program, its quad, and its atlas. */
interface OnCard {
  readonly program: WebGLProgram;
  readonly quad: WebGLVertexArrayObject;
  readonly art: WebGLTexture;
  readonly at: (name: string) => WebGLUniformLocation | null;
}
/** Made on each card the first time the trap is drawn on it (a card lost and restored is a new context). */
const cards = new WeakMap<WebGL2RenderingContext, OnCard>();
const drawn: { atlas: HTMLCanvasElement | null; driver: Body | null | undefined } = { atlas: null, driver: undefined };

function shader(gl: WebGL2RenderingContext, p: WebGLProgram, type: number, src: string): void {
  const s = gl.createShader(type);
  if (s === null) throw new Error("no shader");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (gl.getShaderParameter(s, gl.COMPILE_STATUS) !== true) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
  gl.attachShader(p, s);
}
function onCard(gl: WebGL2RenderingContext, driver: Body | null): OnCard {
  const kept = cards.get(gl);
  if (kept !== undefined && drawn.driver === driver) return kept;
  if (drawn.driver !== driver || drawn.atlas === null) [drawn.atlas, drawn.driver] = [atlas(driver), driver];
  const program = kept?.program ?? gl.createProgram();
  if (kept === undefined) {
    shader(gl, program, gl.VERTEX_SHADER, VS);
    shader(gl, program, gl.FRAGMENT_SHADER, FS);
    gl.linkProgram(program);
    if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) throw new Error(gl.getProgramInfoLog(program) ?? "");
  }
  const quad = kept?.quad ?? gl.createVertexArray();
  if (kept === undefined) {
    gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }
  const art = kept?.art ?? gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, art);
  // Colours with their alpha multiplied in, as the painter blends; the card's own setting put back after.
  const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawn.atlas);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const made: OnCard = { program, quad, art, at: (name) => gl.getUniformLocation(program, name) };
  cards.set(gl, made);
  return made;
}

/** Which of the sixteen ways a heading (radians, east 0, south a quarter turn) faces. */
export const faceOf = (heading: number): number =>
  ((Math.round(heading / (Math.PI / 8)) % FACES.length) + FACES.length) % FACES.length;

/** The moment of its legs and the place of its spokes, by how far it has rolled, how fast it goes, and the time. */
export function stepOf(seen: Seen, now: number): { moment: number; turned: boolean } {
  const rolled = seen.wheel * TILE;
  // Faster than the eye can follow a stride or a spoke, they keep their own pace instead of flickering.
  const fast = (seen.speed * TILE) / ROLL > TURNS_A_SECOND;
  const moment =
    seen.speed > 0.05
      ? 1 + ((fast ? Math.floor(now * TURNS_A_SECOND) : Math.floor(rolled / ROLL)) % 2)
      : now % 3.1 < 0.45
        ? IDLE
        : 0;
  const spun = (seen.speed * TILE) / SPOKE_ROLL > SPOKES_A_SECOND;
  const turned = (spun ? Math.floor(now * SPOKES_A_SECOND) : Math.floor(rolled / SPOKE_ROLL)) % 2 === 1;
  return { moment, turned };
}

/** Draws the trap into a frame `w` by `h` device pixels seen through `cam`, `now` seconds on any clock (its idle moments); `driver`, the member's own figure on its bench (none: the bench empty). */
export function drawTrapOn(
  gl: WebGL2RenderingContext,
  cam: Camera,
  w: number,
  h: number,
  seen: Seen,
  now: number,
  driver: Body | null = null,
): void {
  const [fx, fy] = toScreen(cam, w, h, seen.x, seen.y);
  const [sx, sy] = [Math.round(fx), Math.round(fy)];
  const far = cam.scale < MARK_BELOW;
  const px = far ? 0 : Math.max(1, Math.round(cam.scale / TILE));
  const reach = far ? 14 : CELL_W * px;
  if (sx < -reach || sy < -reach || sx > w + reach || sy > h + reach) return;
  const c = onCard(gl, driver);
  gl.viewport(0, 0, w, h);
  gl.useProgram(c.program);
  gl.bindVertexArray(c.quad);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, c.art);
  gl.uniform1i(c.at("art"), 0);
  gl.uniform2f(c.at("size"), w, h);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const quad = (mode: number, x: number, y: number, qw: number, qh: number): void => {
    gl.uniform1i(c.at("mode"), mode);
    gl.uniform4f(c.at("rect"), x, y, qw, qh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  if (far) {
    gl.uniform1f(c.at("heading"), seen.heading);
    const r = Math.round(9 * Math.max(1, w / 1600));
    quad(2, sx - r, sy - r, 2 * r, 2 * r);
    return;
  }
  const faces = blendOf(seen.heading);
  const view = FACES[faces[0]?.face ?? 0]?.view ?? "side";
  // The shadow: long from the side, short end on.
  const [shw, shh] = view === "side" ? [34 * px, 7 * px] : [22 * px, 8 * px];
  gl.uniform1f(c.at("alpha"), 1);
  quad(1, sx - shw / 2, sy - shh / 2 - px, shw, shh);
  const { moment, turned } = stepOf(seen, now);
  const row = moment + (turned ? MOMENTS : 0);
  const [aw, ah] = [CELL_W * FACES.length, CELL_H * MOMENTS * SPOKES];
  for (const { face, weight } of faces) {
    gl.uniform1f(c.at("alpha"), weight);
    gl.uniform4f(c.at("cell"), (face * CELL_W) / aw, (row * CELL_H) / ah, CELL_W / aw, CELL_H / ah);
    quad(0, sx - SPOT_X * px, sy - SPOT_Y * px, CELL_W * px, CELL_H * px);
  }
}

/**
 * The faces drawn for a heading, and how strongly. One, but where the picture changes between a side and the
 * front or back (no drawing lies between them), the two cross over a few degrees either side of where they meet.
 */
export function blendOf(heading: number): { face: number; weight: number }[] {
  const f = (((heading / (Math.PI / 8)) % FACES.length) + FACES.length) % FACES.length;
  const [a, b] = [Math.floor(f) % FACES.length, (Math.floor(f) + 1) % FACES.length];
  const near = faceOf(heading);
  if (FACES[a]?.view === FACES[b]?.view) return [{ face: near, weight: 1 }];
  const t = f - Math.floor(f);
  const w = Math.min(1, Math.max(0, (t - 0.3) / 0.4));
  return w <= 0
    ? [{ face: a, weight: 1 }]
    : w >= 1
      ? [{ face: b, weight: 1 }]
      : [
          { face: a, weight: 1 - w },
          { face: b, weight: w },
        ];
}

/** The trap where a ride has it, drawn into the painter's frame in world tiles (`inWorld`), the picture's corner at `corner`. */
export function drawTrap(p: Painter, corner: Pt, seen: Seen, now: number, driver: Body | null = null): void {
  inWorld(p, corner, (gl, cam, w, h) => drawTrapOn(gl, cam, w, h, seen, now, driver));
}
