/** Start both shaders before asking the driver for their result. LINK_STATUS covers a failed compile too. */
import type { Scope } from "./scope.ts";

export function link(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
  parallel = false,
): WebGLProgram | null {
  // Enable parallel linking before the compile commands enter the driver's queue.
  if (parallel) gl.getExtension("KHR_parallel_shader_compile");
  const program = gl.createProgram();
  if (!program) return null;
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return program;
}

/** With parallel compilation, asking for LINK_STATUS early waits for the graphics driver on the page thread. */
export async function compiled(gl: WebGL2RenderingContext, program: WebGLProgram, sc: Scope): Promise<void> {
  const ext = gl.getExtension("KHR_parallel_shader_compile");
  if (!ext) return;
  await new Promise<void>((done) => {
    const finish = sc.hold(done);
    const poll = (): void => {
      if (gl.isContextLost() || gl.getProgramParameter(program, ext.COMPLETION_STATUS_KHR)) finish();
      else sc.frame(poll);
    };
    gl.flush();
    sc.frame(poll);
  });
}
