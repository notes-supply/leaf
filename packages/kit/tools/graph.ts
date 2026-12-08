import { join, relative, resolve } from "node:path";

export const root = join(import.meta.dir, "..", "..", "..");

export interface Edge {
  readonly to: string;
  readonly eager: boolean;
}
export type Graph = Map<string, Edge[]>;

function inRepo(at: string, path: string): string | null {
  const from = relative(at, resolve(at, path));
  return /^\.\.|(^|\/)node_modules\/|:/.test(from) ? null : from;
}

export interface Entry {
  readonly name: string;
  readonly target: "browser" | "bun";
  readonly from: readonly string[];
}

const page = (p: string): Entry => ({ name: p.split("/")[1] ?? p, target: "browser", from: [p] });

export function entries(at = root): Entry[] {
  const glob = (pattern: string): string[] => [...new Bun.Glob(pattern).scanSync({ cwd: at })].toSorted();
  const api: Entry = {
    name: "api",
    target: "bun",
    from: ["apps/api/src/main.ts", ...glob("apps/api/migrations/*.ts")],
  };
  return [...glob("apps/*/index.html").map(page), api];
}

export async function built({ from, target }: Entry, at = root): Promise<Graph> {
  const { metafile } = await Bun.build({ entrypoints: from.map((f) => join(at, f)), target, metafile: true });
  if (metafile === undefined) throw new Error(`Bun gave no metafile for ${from.join(", ")}`);
  const g: Graph = new Map();
  for (const [file, { imports }] of Object.entries(metafile.inputs)) {
    const path = inRepo(at, resolve(file));
    const edges = imports.flatMap(({ path: to, kind }) => {
      const where = inRepo(at, resolve(to));
      return where === null ? [] : [{ to: where, eager: kind !== "dynamic-import" }];
    });
    if (path !== null) g.set(path, edges);
  }
  return g;
}

export interface Project {
  readonly config: string;
  readonly files: readonly string[];
  readonly edges: readonly (readonly [from: string, to: string])[];
}

const FILE = /^[^\s<]\S*\.\w+$/;
const BY = /^\s+(?:Imported|Referenced) via .* from file '([^']+)'/;

export function typed(at = root): Promise<Project[]> {
  const configs = [...new Bun.Glob("{apps,packages}/*/tsconfig*.json").scanSync({ cwd: at })].toSorted();
  return Promise.all(
    configs.map(async (config): Promise<Project> => {
      const run = await Bun.$`${process.execPath} check -p ${config} --explainFiles`.cwd(at).quiet().nothrow();
      const said = run.text();
      if (run.exitCode !== 0) {
        const errors = said.match(/^<error [\s\S]*?^<\/error>$/gm) ?? [said, run.stderr.toString()];
        throw new Error(`bun check -p ${config} failed:\n${errors.join("\n")}`);
      }
      const files: string[] = [];
      const edges: [string, string][] = [];
      let to: string | null = null;
      for (const line of said.split("\n")) {
        if (FILE.test(line)) {
          files.push(line);
          to = inRepo(at, line);
        }
        const by = BY.exec(line)?.[1];
        const from = by === undefined ? null : inRepo(at, by);
        if (to !== null && from !== null) edges.push([from, to]);
      }
      if (files.length === 0) throw new Error(`bun check listed nothing for ${config}`);
      return { config, files, edges };
    }),
  );
}
