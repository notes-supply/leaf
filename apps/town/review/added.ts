export const FOLDER = "apps/town/notes";
export const BEFORE = "apps/town/src/notes.json";

export interface Added {
  readonly sha: string;
  readonly at: number;
}

function git(cwd: string, ...args: string[]): string {
  const out = Bun.spawnSync(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  if (!out.success) throw new Error(`git ${args.join(" ")}: ${out.stderr.toString()}`);
  return out.stdout.toString();
}

function* commits(log: string): Generator<{ added: Added; lines: string[] }> {
  for (const part of log.split(/^(?=commit [0-9a-f]{40} \d+$)/m)) {
    const [head = "", ...lines] = part.split("\n");
    const at = /^commit ([0-9a-f]{40}) (\d+)$/.exec(head);
    if (at) yield { added: { sha: at[1] ?? "", at: Number(at[2]) * 1000 }, lines };
  }
}

export function addedBy(cwd: string): Map<string, Added> {
  const out = new Map<string, Added>();
  const before = git(cwd, "log", "--reverse", "--format=commit %H %ct", "-p", "--", BEFORE);
  for (const { added, lines } of commits(before))
    for (const line of lines) {
      const id = line.startsWith("+") ? /"id": "([^"]+)"/.exec(line)?.[1] : undefined;
      if (id !== undefined && !out.has(id)) out.set(id, added);
    }
  const files = git(
    cwd,
    "log",
    "--reverse",
    "--no-renames",
    "--diff-filter=A",
    "--format=commit %H %ct",
    "--name-only",
    "--",
    FOLDER,
  );
  for (const { added, lines } of commits(files))
    for (const line of lines) {
      const id =
        line.startsWith(`${FOLDER}/`) && line.endsWith(".json") ? line.slice(FOLDER.length + 1, -5) : undefined;
      if (id !== undefined && !out.has(id)) out.set(id, added);
    }
  return out;
}

export const unrecorded = (ids: readonly string[], added: ReadonlyMap<string, Added>): string[] =>
  ids.filter((id) => !added.has(id));
