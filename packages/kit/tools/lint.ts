import { copyFileSync } from "node:fs";
import { join } from "node:path";

import { count, type Counts, holdToBase } from "./ratchet.ts";

const root = join(import.meta.dir, "..", "..", "..");

const HELD = new Set(["raw-browser", "module-let"]);

interface Diagnostic {
  readonly code: string;
  readonly message: string;
  readonly severity: string;
  readonly filename: string;
  readonly help?: string;
  readonly labels: readonly { readonly span: { readonly line: number; readonly column: number } }[];
}

export function isDiagnostics(x: unknown): x is { diagnostics: Diagnostic[] } {
  return typeof x === "object" && x !== null && "diagnostics" in x && Array.isArray(x.diagnostics);
}

const RULES = [".oxlintrc.json", "packages/kit/tools/lint-rules.mjs"];

function lint(at: string): { held: Counts; other: Diagnostic[]; hits: number } {
  if (at !== root) for (const f of RULES) copyFileSync(join(root, f), join(at, f));
  const run = Bun.spawnSync([join(root, "node_modules", ".bin", "oxlint"), "--type-aware", "-f", "json"], {
    cwd: at,
    stdout: "pipe",
    stderr: "inherit",
  });
  const out: unknown = JSON.parse(run.stdout.toString());
  if (!isDiagnostics(out)) throw new Error("oxlint said something other than its diagnostics");
  const held: Counts = {};
  const other: Diagnostic[] = [];
  for (const d of out.diagnostics) {
    const rule = d.code.replace(/^[\w-]+\((.+)\)$/, "$1");
    if (HELD.has(rule)) count(held, rule, d.filename);
    else other.push(d);
  }
  return { held, other, hits: out.diagnostics.length };
}

if (import.meta.main) {
  const { held, other, hits } = lint(root);
  for (const d of other) {
    const at = d.labels[0]?.span;
    console.error(`${d.filename}:${at?.line ?? 0}:${at?.column ?? 0}  ${d.code}  ${d.message}`);
    if (d.help) console.error(`  ${d.help}`);
  }
  const kept = await holdToBase(
    "lint",
    held,
    (at) => lint(at).held,
    (rule, file, moved) => [rule, moved(file)],
  );
  // Style rules warn (.oxlintrc.json): they are printed, and fail nothing.
  if (other.some((d) => d.severity !== "warning") || !kept) process.exit(1);
  console.log(`Lint: nothing new, in ${hits} hits held to the base branch's.`);
}
