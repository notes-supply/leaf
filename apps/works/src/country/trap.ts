// The pony trap on the country, where a ride has it (`Seen`), through the world's camera: close in, the yard's own
// trap (`art/trap.ts`) facing the way it heads in sixteen ways, its wheels turning as it rolls, its legs in step and
// its driver on the bench; further out, where the art would be too small to read, a marker: riding, a drop pointing
// the way it goes, pulsing; standing, a still mark of a trap. Drawn over the ground and under the names, with a soft shadow; nothing off the frame.

import type { Painter } from "@sequoia-leaf/kit/painter.ts";
import { type Body, type Dir, FOOT_X, FOOT_Y, POSE, posed } from "@sequoia-leaf/kit/skin.ts";
import { makeCanvas, type Pt } from "@sequoia-leaf/kit/util.ts";
import type { Seen } from "@sequoia-leaf/world/ride";

import { TILE } from "../art/belts.ts";
import { postArt } from "../art/post.ts";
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
import { S } from "../state.ts";
import { type Camera, inWorld, toScreen } from "../view/camera.ts";
import { storage } from "../view/storage.ts";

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
/** A cell of the atlas, in art pixels, and where the trap's spot (the ground under its middle) is in it: room over it for a founder's banner (`BANNER_TOP`) on a slanted side. */
const [CELL_W, CELL_H, SPOT_X, SPOT_Y] = [40, 58, 20, 48];
/** The fewest CSS pixels to an art pixel at which the trap reads (about 28 across); fewer, the marker instead. */
const READS = 0.75;
/** The marker's square in CSS pixels (its drop about 16 long and 11 across), and the square its pulse fills. */
const [MARK, PULSE] = [20, 36];
/** Seconds between one pulse of a riding marker and the next. */
const BEAT = 1.4;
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

/**
 * The trap's two layers for each face and moment, as its atlas draws them (slanted on a slope, turned over to its left
 * side), plain or a founder's: the same for every driver, so made once, as a face is first drawn, and drawn from for
 * every figure after.
 */
const CELLS: (Layers | undefined)[] = [];
function cellOf(face: Face, k: number, row: number, founder: boolean): Layers {
  const at = (founder ? FACES.length * MOMENTS * SPOKES : 0) + k * MOMENTS * SPOKES + row;
  const kept = CELLS[at];
  if (kept !== undefined) return kept;
  const [moment, turned] = [row % MOMENTS, row >= MOMENTS];
  const picture: Layers =
    face.view === "front"
      ? trapFront(moment, turned, founder)
      : face.view === "back"
        ? trapBack(moment, turned, founder)
        : trapSide(moment, turned, founder);
  const shown =
    face.slope === 0 ? picture : { under: slanted(picture.under, face.slope), over: slanted(picture.over, face.slope) };
  const made = face.left ? { under: mirror(shown.under), over: mirror(shown.over) } : shown;
  CELLS[at] = made;
  return made;
}

/** One face's cells (each moment and place of the spokes: a column of the atlas) drawn into `g` at `x` across, its driver sitting between the trap's two layers; a founder's trap. */
function faceInto(
  g: CanvasRenderingContext2D,
  x: number,
  k: number,
  driver: Body | null,
  founder: boolean,
  post = false,
): void {
  const face = FACES[k];
  if (face === undefined) return;
  const s = seat(face);
  const sitting = driver === null ? undefined : posed(driver, s.dir, POSE.sit);
  for (let row = 0; row < MOMENTS * SPOKES; row++) {
    const { under, over } = cellOf(face, k, row, founder);
    const [ox, oy] = [x + SPOT_X, row * CELL_H + SPOT_Y];
    g.drawImage(under.c, ox - under.ax, oy - under.ay);
    if (sitting) g.drawImage(sitting, ox + s.x - FOOT_X, oy - s.up - FOOT_Y);
    g.drawImage(over.c, ox - over.ax, oy - over.ay);
    if (post) {
      // The hind rail, clear of the driver, clacking on each step.
      const crab = postArt().crabs[row % 2];
      if (crab)
        g.drawImage(
          crab,
          ox + (face.view === "side" ? (face.left ? 8 : -19) : 0),
          oy - (face.view === "side" ? 16 - Math.round(13 * face.slope) : 22),
        );
    }
  }
}

/** Every face, moment and place of the spokes in one canvas (`faceInto`, a face a column). */
function atlas(driver: Body | null, founder: boolean, post: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(CELL_W * FACES.length, CELL_H * MOMENTS * SPOKES);
  for (let k = 0; k < FACES.length; k++) faceInto(g, k * CELL_W, k, driver, founder, post);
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
uniform float beat;
/** The mark's colour (yours gold, another member's cream), and whether it pulses (only yours). */
uniform vec3 tint;
uniform float pulse;
out vec4 colour;
const vec3 GOLD = vec3(0.96, 0.73, 0.37);
const vec3 RIM = vec3(0.1, 0.06, 0.12);
float box(vec2 p, vec2 c, vec2 size) {
  vec2 q = abs(p - c) - size;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
float bar(vec2 p, vec2 a, vec2 b, float w) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - w;
}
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
    // In the mark's own units: its square 2 across, the quad alpha times wider (room for the pulse).
    vec2 p = (at - 0.5) * 2.0 * alpha;
    if (beat < 0.0) {
      // Standing: a still mark of a trap from the side, gold with a dark rim, the same whichever way it faces: its
      // seat and back over a tall wheel, its shafts reaching out ahead.
      vec2 hub = p - vec2(-0.2, 0.28);
      float seat = min(box(p, vec2(-0.2, -0.22), vec2(0.42, 0.16)), box(p, vec2(-0.56, -0.5), vec2(0.08, 0.3)));
      float d = min(min(length(hub) - 0.46, seat - 0.04), bar(p, vec2(0.2, -0.16), vec2(0.92, 0.08), 0.08));
      if (d > 0.12) discard;
      bool rim = d > -0.06 || abs(length(hub) - 0.46) < 0.06 || length(hub) < 0.11;
      colour = vec4(rim ? RIM : tint, 1.0);
      return;
    }
    // Riding: a drop pointing the way it heads, crisp-edged with a dark rim, nodding ahead: its round back behind
    // (centred at -0.25, 0.55 across) and its point ahead (at 0.84), cut where its sides meet the round. At a dozen
    // pixels a drop reads the way it goes at any heading; an arrow's three near-equal corners do not.
    vec2 q = vec2(cos(heading) * p.x + sin(heading) * p.y, -sin(heading) * p.x + cos(heading) * p.y);
    q.x -= 0.14 * sin(beat * 6.2832);
    float back = length(q - vec2(-0.25, 0.0)) - 0.55;
    float ahead = max((abs(q.y) - (0.84 - q.x) * 0.58445) * 0.86336, 0.02752 - q.x);
    float inside = min(back, ahead);
    // Its rim one screen pixel wide however large it is drawn, so it reads on fields and woods alike: the square's
    // units to a pixel, asked before any branch a pixel takes on its own.
    float onePixel = fwidth(p.x);
    if (inside <= 0.0) {
      colour = vec4(inside > -onePixel ? RIM : tint, 1.0);
      return;
    }
    if (pulse < 0.5) discard;
    // The pulse: a gold ring with a dark edge, swelling from the drop to the quad's edge and fading as it goes.
    float ring = abs(length(p) - mix(0.9, alpha - 0.12, beat));
    if (ring > 0.12) discard;
    float a = 1.0 - beat;
    colour = vec4((ring > 0.05 ? RIM : GOLD) * a, a);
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
const drawn: { atlas: HTMLCanvasElement | null; driver: Body | null | undefined; founder: boolean; post: boolean } = {
  atlas: null,
  driver: undefined,
  post: false,
  founder: false,
};

function shader(gl: WebGL2RenderingContext, p: WebGLProgram, type: number, src: string): void {
  const s = gl.createShader(type);
  if (s === null) throw new Error("no shader");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (gl.getShaderParameter(s, gl.COMPILE_STATUS) !== true) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
  gl.attachShader(p, s);
}
function onCard(gl: WebGL2RenderingContext, driver: Body | null, founder: boolean, post: boolean): OnCard {
  const kept = cards.get(gl);
  const same = drawn.driver === driver && drawn.founder === founder && drawn.post === post;
  if (kept !== undefined && same) return kept;
  if (!same || drawn.atlas === null)
    [drawn.atlas, drawn.driver, drawn.founder, drawn.post] = [atlas(driver, founder, post), driver, founder, post];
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
  storage(gl).buffers.trap = 32;
  storage(gl).textures.trap = drawn.atlas.width * drawn.atlas.height * 4;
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

/** Whether the art, at its own scale (16 art pixels a tile), reads on a screen showing `screen` CSS pixels a tile; if not, the marker. */
export const artReads = (screen: number): boolean => screen / TILE >= READS;

/**
 * Draws the trap into a frame `w` by `h` pixels seen through `cam`, `now` seconds on any clock (its idle moments and
 * pulse), on a screen showing `screen` CSS pixels a tile; `driver`, the member's own figure on its bench (none: the
 * bench empty), a `founder`'s trap flying the founder's banner. Art or marker goes by the screen, which changes only with the zoom's step: the frame may be drawn
 * coarser than the screen (the page resting, a device drawing art pixels only, a lowered budget), so its own pixels
 * (`cam.scale` a tile) only size what is drawn.
 */
export function drawTrapOn(
  gl: WebGL2RenderingContext,
  cam: Camera,
  w: number,
  h: number,
  seen: Seen,
  now: number,
  screen: number,
  driver: Body | null = null,
  founder = false,
  post = false,
): void {
  const [fx, fy] = toScreen(cam, w, h, seen.x, seen.y);
  const [sx, sy] = [Math.round(fx), Math.round(fy)];
  const far = !artReads(screen);
  // The frame's pixels to an art pixel (the art at its own scale), and to a CSS pixel.
  const [px, css] = [far ? 0 : Math.max(1, Math.round(cam.scale / TILE)), cam.scale / screen];
  const reach = far ? PULSE * css : CELL_W * px;
  if (sx < -reach || sy < -reach || sx > w + reach || sy > h + reach) return;
  const c = onCard(gl, driver, founder, post);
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
    gl.uniform3f(c.at("tint"), 0.96, 0.73, 0.37);
    gl.uniform1f(c.at("pulse"), 1);
    gl.uniform1f(c.at("heading"), seen.heading);
    // Riding, the drop, a ring swelling out from it and fading as it nods the way it goes; standing, the still mark.
    gl.uniform1f(c.at("beat"), seen.speed > 0.05 ? (now / BEAT) % 1 : -1);
    gl.uniform1f(c.at("alpha"), PULSE / MARK);
    const r = Math.round((PULSE / 2) * css);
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

/** The trap where a ride has it, drawn into the painter's frame in world tiles (`inWorld`), the picture's corner at `corner`; a `founder`'s flies the banner. */
export function drawTrap(
  p: Painter,
  corner: Pt,
  seen: Seen,
  now: number,
  driver: Body | null = null,
  founder = false,
  post = false,
): void {
  // CSS pixels a tile on the screen, as the world's camera has it (`worldCamera`).
  const screen = (S.view.z / S.view.dpr) * TILE;
  inWorld(p, corner, (gl, cam, w, h) => drawTrapOn(gl, cam, w, h, seen, now, screen, driver, founder, post));
}

/**
 * Another member's mark far out, its square in CSS pixels (yours is `MARK`, pulsing): still and cream, its drop about 9
 * across and 13 long at every far step.
 */
const OTHER_MARK = 16;
/** The most other members' figures a card keeps; past it, the one drawn longest ago is made over for another. */
const DRIVERS_KEPT = 32;

/**
 * A figure on the trap's bench as a card keeps it, made a face (a column of the atlas) at a time, outside the frame's
 * drawing: whose look (null, the empty bench), its texture, how many of its faces are made, and the frame it was last
 * drawn or waited for in.
 */
interface Figure {
  body: Body | null;
  /** On a founder's trap (`founderBanner`). */
  founder: boolean;
  readonly art: WebGLTexture;
  faces: number;
  used: number;
}
/** Whether a figure has every face made, and may be drawn. */
const ready = (f: Figure | null | undefined): f is Figure => f !== null && f !== undefined && f.faces === FACES.length;

/** What other members' traps need on a card: a program of their own, its quad and its inputs found once, and their figures. */
interface Riding {
  readonly program: WebGLProgram;
  readonly quad: WebGLVertexArrayObject;
  readonly loc: Readonly<
    Record<
      "art" | "size" | "mode" | "rect" | "cell" | "alpha" | "heading" | "beat" | "tint" | "pulse",
      WebGLUniformLocation | null
    >
  >;
  /** The empty bench, drawn for a rider till the plain figure is made. */
  readonly bench: Figure;
  /** The plain figure everybody waits in (`SKINS.plain`), drawn for a rider till their own is made. */
  plain: Figure | null;
  /** Each rider's own figure by whose it is: their look coming later is made again into the same texture. */
  readonly drivers: Map<string, Figure>;
  /** One face is drawn here at a time, then made into a figure's texture. */
  readonly column: { readonly c: HTMLCanvasElement; readonly g: CanvasRenderingContext2D };
  /** Frames drawn, for which figure was drawn longest ago. */
  frame: number;
}
const ridingCards = new WeakMap<WebGL2RenderingContext, Riding>();

/** A figure's texture, the atlas's size, none of its faces made yet. */
function figureOn(gl: WebGL2RenderingContext, body: Body | null, founder = false): Figure {
  const art = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, art);
  const [aw, ah] = [CELL_W * FACES.length, CELL_H * MOMENTS * SPOKES];
  storage(gl).buffers.riders = 32;
  storage(gl).textures.figures += aw * ah * 4;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, aw, ah, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return { body, founder, art, faces: 0, used: 0 };
}

/** The figure's next face drawn into the column, and made into its texture there. */
function bakeFace(gl: WebGL2RenderingContext, c: Riding, f: Figure): void {
  const { c: column, g } = c.column;
  g.clearRect(0, 0, column.width, column.height);
  faceInto(g, 0, f.faces, f.body, f.founder);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, f.art);
  // Colours with their alpha multiplied in, as the painter blends; the card's own setting put back after.
  const premultiplied = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) === true;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, f.faces * CELL_W, 0, gl.RGBA, gl.UNSIGNED_BYTE, column);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiplied);
  f.faces++;
}

/** The rider's own figure for `body` on their trap (a founder's or not), to be made: the one kept for them (started again if their look has come since), or the one drawn longest ago made over. */
function figureFor(gl: WebGL2RenderingContext, c: Riding, id: string, body: Body, founder: boolean): Figure {
  const kept = c.drivers.get(id);
  if (kept !== undefined && kept.body === body && kept.founder === founder) return kept;
  let f = kept;
  if (f === undefined && c.drivers.size >= DRIVERS_KEPT) {
    let oldest = "";
    let at = Infinity;
    for (const [whose, d] of c.drivers) {
      if (d.used >= at) continue;
      oldest = whose;
      at = d.used;
    }
    f = c.drivers.get(oldest);
    c.drivers.delete(oldest);
  }
  if (f === undefined) f = figureOn(gl, body, founder);
  f.body = body;
  f.founder = founder;
  f.faces = 0;
  f.used = c.frame;
  c.drivers.set(id, f);
  return f;
}

function ridingOn(gl: WebGL2RenderingContext): Riding {
  const kept = ridingCards.get(gl);
  if (kept !== undefined) return kept;
  const program = gl.createProgram();
  shader(gl, program, gl.VERTEX_SHADER, VS);
  shader(gl, program, gl.FRAGMENT_SHADER, FS);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) throw new Error(gl.getProgramInfoLog(program) ?? "");
  const quad = gl.createVertexArray();
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(program, name);
  const loc = {
    art: at("art"),
    size: at("size"),
    mode: at("mode"),
    rect: at("rect"),
    cell: at("cell"),
    alpha: at("alpha"),
    heading: at("heading"),
    beat: at("beat"),
    tint: at("tint"),
    pulse: at("pulse"),
  };
  const column = makeCanvas(CELL_W, CELL_H * MOMENTS * SPOKES);
  const made: Riding = {
    program,
    quad,
    loc,
    bench: figureOn(gl, null),
    plain: null,
    drivers: new Map(),
    column,
    frame: 0,
  };
  ridingCards.set(gl, made);
  return made;
}

/**
 * Other members on their rides, as a page keeps them each frame: where each is and whose, nearest first in `order`;
 * `driverOf` their look (null while it is made), asked only of a rider drawn close in on the frame, and `plain` the
 * look everybody waits in.
 */
export interface Riders {
  readonly seen: readonly Seen[];
  readonly ids: readonly string[];
  driverOf(i: number): Body | null;
  plain(): Body | null;
  /** Whether a rider is a founder: their trap flies the founder's banner. */
  founder(i: number): boolean;
  readonly order: Int32Array;
  /** How many of `order` to draw. */
  count: number;
}

/**
 * Other members' traps, as `drawTrapOn` draws yours but making nothing in the drawing: close in each with its own
 * figure on the bench once it is made, the plain figure till then, the bench empty before that; far out a small still
 * cream drop the way it goes. After the drawing, figures are made ahead till `until` (ms, `performance.now`), a face at
 * the least: the empty bench, then the plain figure, then the nearest rider drawn close in still waiting for theirs.
 */
export function drawRidersOn(
  gl: WebGL2RenderingContext,
  cam: Camera,
  w: number,
  h: number,
  riders: Riders,
  now: number,
  screen: number,
  until: number,
): void {
  if (riders.count === 0) return;
  const c = ridingOn(gl);
  c.frame++;
  const { loc } = c;
  const far = !artReads(screen);
  const px = far ? 0 : Math.max(1, Math.round(cam.scale / TILE));
  const css = cam.scale / screen;
  const reach = far ? OTHER_MARK * css : CELL_W * px;
  gl.viewport(0, 0, w, h);
  gl.useProgram(c.program);
  gl.bindVertexArray(c.quad);
  gl.activeTexture(gl.TEXTURE0);
  // A texture of its own bound even where none is read (the marker): left with the painter's, the card may refuse
  // to draw at all, that texture being the one the frame is drawn into.
  gl.bindTexture(gl.TEXTURE_2D, c.bench.art);
  gl.uniform1i(loc.art, 0);
  gl.uniform2f(loc.size, w, h);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  // The nearest rider drawn close in whose own figure is not made, their look, and whether their trap is a founder's.
  let want = -1;
  let wanted: Body | null = null;
  let wantedFounder = false;
  const aw = CELL_W * FACES.length;
  const ah = CELL_H * MOMENTS * SPOKES;
  for (let n = 0; n < riders.count; n++) {
    const i = riders.order[n] ?? 0;
    const seen = riders.seen[i];
    if (seen === undefined) continue;
    const sx = Math.round((seen.x - cam.x) * cam.scale + w / 2);
    const sy = Math.round((seen.y - cam.y) * cam.scale + h / 2);
    if (sx < -reach || sy < -reach || sx > w + reach || sy > h + reach) continue;
    // Close in, their own figure on the bench, asked only now: made, else the plain one, else the empty bench.
    let art: WebGLTexture | null = null;
    if (!far) {
      const body = riders.driverOf(i);
      const founder = riders.founder(i);
      const own = c.drivers.get(riders.ids[i] ?? "");
      if (own !== undefined && own.body === body && own.founder === founder && ready(own)) {
        own.used = c.frame;
        art = own.art;
      } else {
        if (want < 0 && body !== null) {
          want = i;
          wanted = body;
          wantedFounder = founder;
        }
        art = ready(c.plain) ? c.plain.art : ready(c.bench) ? c.bench.art : null;
      }
    }
    // Far out, or close in before even the empty bench is made: the drop.
    if (art === null) {
      const r = Math.round((OTHER_MARK / 2) * css);
      gl.uniform1i(loc.mode, 2);
      gl.uniform3f(loc.tint, 1, 0.94, 0.8);
      gl.uniform1f(loc.pulse, 0);
      gl.uniform1f(loc.heading, seen.heading);
      gl.uniform1f(loc.beat, seen.speed > 0.05 ? 0 : -1);
      gl.uniform1f(loc.alpha, 1);
      gl.uniform4f(loc.rect, sx - r, sy - r, 2 * r, 2 * r);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      continue;
    }
    gl.bindTexture(gl.TEXTURE_2D, art);
    // Its face, or the two it crosses between (`blendOf`), and the moment of its legs and spokes (`stepOf`).
    const f = (((seen.heading / (Math.PI / 8)) % FACES.length) + FACES.length) % FACES.length;
    const fa = Math.floor(f) % FACES.length;
    const fb = (fa + 1) % FACES.length;
    const cross = FACES[fa]?.view !== FACES[fb]?.view;
    const t = Math.min(1, Math.max(0, (f - Math.floor(f) - 0.3) / 0.4));
    const near = faceOf(seen.heading);
    const sideOn = (FACES[cross ? (t < 0.5 ? fa : fb) : near]?.view ?? "side") === "side";
    gl.uniform1i(loc.mode, 1);
    gl.uniform1f(loc.alpha, 1);
    const shw = (sideOn ? 34 : 22) * px;
    const shh = (sideOn ? 7 : 8) * px;
    gl.uniform4f(loc.rect, sx - shw / 2, sy - shh / 2 - px, shw, shh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const rolled = seen.wheel * TILE;
    const fast = (seen.speed * TILE) / ROLL > TURNS_A_SECOND;
    const moment =
      seen.speed > 0.05
        ? 1 + ((fast ? Math.floor(now * TURNS_A_SECOND) : Math.floor(rolled / ROLL)) % 2)
        : now % 3.1 < 0.45
          ? IDLE
          : 0;
    const spun = (seen.speed * TILE) / SPOKE_ROLL > SPOKES_A_SECOND;
    const turned = (spun ? Math.floor(now * SPOKES_A_SECOND) : Math.floor(rolled / SPOKE_ROLL)) % 2 === 1;
    const row = moment + (turned ? MOMENTS : 0);
    gl.uniform1i(loc.mode, 0);
    gl.uniform4f(loc.rect, sx - SPOT_X * px, sy - SPOT_Y * px, CELL_W * px, CELL_H * px);
    for (let k = 0; k < (cross && t > 0 && t < 1 ? 2 : 1); k++) {
      const face = cross ? (t <= 0 ? fa : t >= 1 ? fb : k === 0 ? fa : fb) : near;
      gl.uniform1f(loc.alpha, cross && t > 0 && t < 1 ? (k === 0 ? 1 - t : t) : 1);
      gl.uniform4f(loc.cell, (face * CELL_W) / aw, (row * CELL_H) / ah, CELL_W / aw, CELL_H / ah);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  // After the drawing, one figure made ahead, a face at a time while the frame's share lasts, a face at the least:
  // the empty bench, then the plain figure, then the nearest rider close in still waiting; made, it is drawn next frame.
  const plain = riders.plain();
  if (c.plain === null && plain !== null) c.plain = figureOn(gl, plain);
  const making = !ready(c.bench)
    ? c.bench
    : c.plain !== null && !ready(c.plain)
      ? c.plain
      : want >= 0 && wanted !== null
        ? figureFor(gl, c, riders.ids[want] ?? "", wanted, wantedFounder)
        : null;
  if (making === null) return;
  do bakeFace(gl, c, making);
  while (!ready(making) && performance.now() < until);
}
