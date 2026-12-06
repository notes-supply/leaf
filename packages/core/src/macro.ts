/**
 * What a build-time macro gave (`import … with { type: "macro" }`), or a plain word that it never
 * ran. Bun writes a macro's answer into the file that calls it as it transpiles the file; with
 * macros off it drops the import and leaves the call, which then fails as a name never defined,
 * three files from what asked. Bun 1.4.5 turns macros off under a runtime plugin, and keeps a file
 * so transpiled in its shared transpiler cache (`~/.cache/bun/@t@`), keyed by the file's text alone,
 * for every later run on the machine, in any checkout.
 */

/** What `made` gives: a call of the macro `name`, which must have been written in as the file was transpiled. */
export function fromMacro<T>(name: string, made: () => T): T {
  try {
    return made();
  } catch (cause) {
    if (!(cause instanceof ReferenceError)) throw cause;
    throw new Error(
      `The macro ${name} did not run as this file was transpiled, so it was built without it. ` +
        "Bun turns macros off under a runtime plugin, and keeps such a build in its transpiler cache " +
        "(~/.cache/bun/@t@) for every later run: run again with BUN_RUNTIME_TRANSPILER_CACHE_PATH=0, " +
        "as Leaf's test runner does.",
      { cause },
    );
  }
}
