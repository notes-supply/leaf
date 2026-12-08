import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BEFORE = "apps/town/src/notes.json";
const FOLDER = "apps/town/notes";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function notesById(text: string, where: string): Map<string, unknown> {
  const listed: unknown = JSON.parse(text);
  if (!Array.isArray(listed)) throw new Error(`${where} is not a list of notes`);
  const out = new Map<string, unknown>();
  for (const note of listed) {
    const id = isRecord(note) ? note.id : undefined;
    if (typeof id !== "string" || !/^[a-z0-9-]+$/.test(id))
      throw new Error(
        `${where}: a note without an id of lower-case letters, digits and dashes: ${JSON.stringify(note)}`,
      );
    out.set(id, note);
  }
  return out;
}

export interface Moved {
  readonly written: readonly string[];
  readonly conflicts: readonly string[];
}

export function moveNotes(root: string, base: ReadonlyMap<string, unknown> | null): Moved {
  const incoming = notesById(readFileSync(join(root, BEFORE), "utf8"), BEFORE);
  const writes: [string, unknown][] = [];
  const conflicts: string[] = [];
  for (const [id, note] of incoming) {
    const path = `${FOLDER}/${id}.json`;
    if (!existsSync(join(root, path))) {
      writes.push([path, note]);
      continue;
    }
    const now: unknown = JSON.parse(readFileSync(join(root, path), "utf8"));
    const was = base?.get(id);
    if (Bun.deepEquals(note, now) || (was !== undefined && Bun.deepEquals(note, was))) continue;
    if (was !== undefined && Bun.deepEquals(now, was)) writes.push([path, note]);
    else conflicts.push(id);
  }
  if (conflicts.length > 0) return { written: [], conflicts };
  for (const [path, note] of writes) writeFileSync(join(root, path), `${JSON.stringify(note, null, 2)}\n`);
  rmSync(join(root, BEFORE));
  const written = writes.map(([path]) => path);
  if (written.length > 0) Bun.spawnSync([process.execPath, "fmt", ...written], { cwd: root, stdout: "ignore" });
  return { written, conflicts };
}

function git(root: string, ...args: string[]): string | null {
  const out = Bun.spawnSync(["git", ...args], { cwd: root, stdout: "pipe", stderr: "pipe" });
  return out.success ? out.stdout.toString().trim() : null;
}

function baseCommit(root: string): string | null {
  const given = process.argv.indexOf("--base");
  if (given >= 0) return process.argv[given + 1] ?? null;
  const branch = git(root, "rev-parse", "-q", "--verify", "REBASE_HEAD") ?? "HEAD";
  return git(root, "merge-base", branch, "origin/main");
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..", "..", "..");
  if (!existsSync(join(root, BEFORE))) {
    console.log(`No ${BEFORE}: nothing to move.`);
    process.exit(0);
  }
  const sha = baseCommit(root);
  const text = sha === null ? null : git(root, "show", `${sha}:${BEFORE}`);
  const base = text === null ? null : notesById(text, `${sha}'s ${BEFORE}`);
  const { written, conflicts } = moveNotes(root, base);
  if (conflicts.length > 0) {
    console.error(
      [
        `Changed on main and on this branch, differently: ${conflicts.join(", ")}.`,
        `Put each right in ${FOLDER}/<id>.json and take it out of ${BEFORE}, then run this again. Nothing was written.`,
        base === null ? `(Where the branch was cut is not known: give it with --base <commit>.)` : "",
      ]
        .filter((line) => line !== "")
        .join("\n"),
    );
    process.exit(1);
  }
  console.log(
    written.length === 0
      ? `Every note in ${BEFORE} already had its file as it should be; the file is gone.`
      : `Wrote ${written.join(", ")}. ${BEFORE} is gone; git add the files.`,
  );
}
