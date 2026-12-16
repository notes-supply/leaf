/** Where each program's inputs are, fixed before it links, so that nothing waits on the link to ask. */
export const INPUTS = [
  "corner",
  "placed",
  "shape",
  "tile",
  "geo",
  "what",
  "stand",
  "box",
  "wash",
  "edge",
  "which",
  "hatched",
] as const;

/** A program sent to the card to be made, not waited for (`CountryView.ready`). */
export function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type);
    if (s === null) continue;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  INPUTS.forEach((name, at) => gl.bindAttribLocation(p, at, name));
  gl.linkProgram(p);
  return p;
}

type Locations = (name: string) => WebGLUniformLocation | null;
const locations = new WeakMap<WebGLProgram, Locations>();

/** Our programs link once. Ask on first use, after the link, and keep even an input the shader left out. */
export function uniforms(gl: WebGL2RenderingContext, p: WebGLProgram): Locations {
  const known = locations.get(p);
  if (known) return known;
  const found = new Map<string, WebGLUniformLocation | null>();
  const at: Locations = (name) => {
    const held = found.get(name);
    if (held !== undefined) return held;
    const where = gl.getUniformLocation(p, name);
    found.set(name, where);
    return where;
  };
  locations.set(p, at);
  return at;
}
