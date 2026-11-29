/** Each sag is one ordered run of physical art pixels. The points and ends stay on the card as
 * the glint travels, including repeated points where two runs cross. */
import { type Painter, rgba } from "@sequoia-leaf/kit/painter.ts";
import { compiled, link } from "@sequoia-leaf/kit/program.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import type { Pt } from "@sequoia-leaf/kit/util.ts";

import type { Box } from "./art/ground.ts";
import type { Line } from "./wires.ts";

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 aPoint;
layout(location=1) in vec2 aEnd;
uniform vec4 uView;
uniform vec2 uCorner;
uniform float uPhase;
uniform float uScale;
uniform vec4 uGlint;
out vec4 vColour;
void main() {
  ivec2 pos = ivec2(aEnd - uView.xy + uCorner);
  uint h = uint(pos.x) * 374761393u ^ uint(pos.y) * 668265263u ^ (9u * 1442695041u);
  h = (h ^ (h >> 13u)) * 1274126177u;
  h ^= h >> 16u;
  float spot = floor(fract(uPhase + float(h) / 4294967296.0) * aPoint.w);
  vColour = abs(aPoint.z - spot) < 2.0 ? uGlint : vec4(vec3(42,21,25) / 255.0 * 0.6, 0.6);
  vec2 p = aPoint.xy + 0.5 - uView.xy;
  gl_Position = vec4(p * uView.zw + vec2(-1, 1), 0, 1);
  gl_PointSize = uScale;
}`;
const fragment = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 colour;
void main() { colour = vColour; }`;

export class WirePoints {
  #lines: readonly Line[] | null = null;
  #count = 0;
  get bytes(): number {
    return this.#count * 12;
  }
  readonly #buffer: WebGLBuffer;
  readonly #vao: WebGLVertexArrayObject;
  readonly #view: WebGLUniformLocation | null;
  readonly #corner: WebGLUniformLocation | null;
  readonly #phase: WebGLUniformLocation | null;
  readonly #scale: WebGLUniformLocation | null;
  readonly #glint: WebGLUniformLocation | null;

  static async open(card: WebGL2RenderingContext, sc: Scope): Promise<WirePoints | null> {
    const program = link(card, vertex, fragment, true);
    if (!program) return null;
    await compiled(card, program, sc);
    if (card.isContextLost() || !card.getProgramParameter(program, card.LINK_STATUS)) {
      card.deleteProgram(program);
      return null;
    }
    return new WirePoints(card, program);
  }

  readonly card: WebGL2RenderingContext;
  readonly program: WebGLProgram;
  private constructor(card: WebGL2RenderingContext, program: WebGLProgram) {
    this.card = card;
    this.program = program;
    this.#buffer = card.createBuffer();
    this.#vao = card.createVertexArray();
    this.#view = card.getUniformLocation(program, "uView");
    this.#corner = card.getUniformLocation(program, "uCorner");
    this.#phase = card.getUniformLocation(program, "uPhase");
    this.#scale = card.getUniformLocation(program, "uScale");
    this.#glint = card.getUniformLocation(program, "uGlint");
  }

  #upload(lines: readonly Line[]): void {
    const card = this.card;
    this.#lines = lines;
    this.#count = lines.reduce((sum, line) => sum + line.xs.length, 0);
    const points = new Int16Array(this.#count * 6);
    let at = 0;
    for (const line of lines) {
      for (let i = 0; i < line.xs.length; i++) {
        points[at++] = line.xs[i] ?? 0;
        points[at++] = line.ys[i] ?? 0;
        points[at++] = i;
        points[at++] = line.xs.length - 1;
        points[at++] = line.xs[0] ?? 0;
        points[at++] = line.ys[0] ?? 0;
      }
    }
    card.bindBuffer(card.ARRAY_BUFFER, this.#buffer);
    card.bufferData(card.ARRAY_BUFFER, points, card.STATIC_DRAW);
    card.vertexAttribPointer(0, 4, card.SHORT, false, 12, 0);
    card.vertexAttribPointer(1, 2, card.SHORT, false, 12, 8);
    card.enableVertexAttribArray(0);
    card.enableVertexAttribArray(1);
  }

  draw(g: Painter, lines: readonly Line[], view: Box, corner: Pt, phase: number, colour: string): void {
    if (lines.length === 0) return;
    const card = this.card;
    g.pass(() => {
      card.bindVertexArray(this.#vao);
      if (this.#lines !== lines) this.#upload(lines);
      card.useProgram(this.program);
      card.uniform4f(this.#view, view.x, view.y, 2 / view.w, -2 / view.h);
      card.uniform2f(this.#corner, corner.x, corner.y);
      card.uniform1f(this.#phase, phase % 1);
      card.uniform1f(this.#scale, g.scale);
      const tint = rgba(colour);
      card.uniform4f(this.#glint, tint[0] * 0.6, tint[1] * 0.6, tint[2] * 0.6, 0.6);
      card.drawArrays(card.POINTS, 0, this.#count);
      g.sent.batches++;
      g.sent.boxes += this.#count;
    });
  }
}
