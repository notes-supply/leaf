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
