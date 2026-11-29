/** A depth-ordered list in world coordinates. Keep each instance until its pose, position or
 * opacity changes. A moving camera changes the origin uniform only. */
export interface Picture {
  c: HTMLCanvasElement;
  x: number;
  y: number;
  a: number;
  k: number;
}

export const BOX_BYTES = 32;
export function boxArray(gl: WebGL2RenderingContext, buffer: WebGLBuffer): WebGLVertexArrayObject {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, BOX_BYTES, 0);
  gl.vertexAttribPointer(1, 4, gl.UNSIGNED_SHORT, false, BOX_BYTES, 16);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_SHORT, true, BOX_BYTES, 24);
  for (let k = 0; k < 3; k++) {
    gl.enableVertexAttribArray(k);
    gl.vertexAttribDivisor(k, 1);
  }
  return vao;
}

export class Pictures {
  readonly buffer: WebGLBuffer;
  readonly vao: WebGLVertexArrayObject;
  readonly #pics: (HTMLCanvasElement | undefined)[] = [];
  #floats = new Float32Array(0);
  #shorts = new Uint16Array(0);
  #turn = -1;

  constructor(gl: WebGL2RenderingContext) {
    this.buffer = gl.createBuffer();
    this.vao = boxArray(gl, this.buffer);
  }

  get bytes(): number {
    return this.#floats.byteLength;
  }

  update(
    gl: WebGL2RenderingContext,
    list: readonly Picture[],
    turn: number,
    place: (c: HTMLCanvasElement) => { x: number; y: number },
  ): void {
    if (list.length * 8 > this.#floats.length) {
      this.#floats = new Float32Array(8 * 2 ** Math.ceil(Math.log2(list.length)));
      this.#shorts = new Uint16Array(this.#floats.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.bytes, gl.DYNAMIC_DRAW);
      this.#turn = -1;
    }
    if (this.#turn !== turn) this.#pics.length = 0;
    this.#turn = turn;
    let first = list.length;
    let end = 0;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      if (!d) continue;
      const s = i * 16 + 8,
        f = i * 8;
      const u = this.#shorts,
        v = this.#floats;
      const changed = this.#pics[i] !== d.c;
      if (changed) {
        const at = place(d.c);
        this.#pics[i] = d.c;
        u[s] = at.x;
        u[s + 1] = at.y;
        u[s + 2] = d.c.width;
        u[s + 3] = d.c.height;
      }
      const w = (u[s + 2] ?? 0) * d.k;
      const alpha = Math.round(d.a * 65535);
      if (!changed && v[f] === d.x && v[f + 1] === d.y && v[f + 2] === w && u[s + 7] === alpha) continue;
      v[f] = d.x;
      v[f + 1] = d.y;
      v[f + 2] = w;
      v[f + 3] = (u[s + 3] ?? 0) * d.k;
      u[s + 4] = u[s + 5] = u[s + 6] = u[s + 7] = alpha;
      first = Math.min(first, i);
      end = i + 1;
    }
    if (end > first) gl.bufferSubData(gl.ARRAY_BUFFER, first * BOX_BYTES, this.#floats, first * 8, (end - first) * 8);
  }
}
