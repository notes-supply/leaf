// Runs eval.jsonl against the live model with the Worker's own policy and prints the split.
// One model call a line (about $0.0003 for the set). Needs `cf` signed in to the account:
// bun eval/run.ts [other-set.jsonl] [--at 0.45]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { ask, MODEL, POLICY, read, type Verdict } from "../src/policy.ts";

interface Case {
  readonly text: string;
  readonly hold: boolean;
  readonly why: string;
}

const isCase = (x: unknown): x is Case =>
  typeof x === "object" &&
  x !== null &&
  "text" in x &&
  typeof x.text === "string" &&
  "hold" in x &&
  typeof x.hold === "boolean" &&
  "why" in x &&
  typeof x.why === "string";

const AT_ONCE = 4;
const flag = process.argv.indexOf("--at");
const at = flag === -1 ? 0.45 : Number(process.argv[flag + 1]);
const set = process.argv.slice(2).find((a) => a.endsWith(".jsonl")) ?? join(import.meta.dir, "eval.jsonl");
const cases = readFileSync(set, "utf8")
  .split("\n")
  .filter((l) => l.trim() !== "")
  .map((l): Case => {
    const c: unknown = JSON.parse(l);
    if (!isCase(c)) throw new Error(`not a case: ${l}`);
    return c;
  });

const scratch = join(import.meta.dir, ".cache");
mkdirSync(scratch, { recursive: true });

interface Judged {
  readonly c: Case;
  readonly v: Verdict;
}

async function judge(c: Case, i: number): Promise<Judged> {
  const body = join(scratch, `body-${i}.json`);
  writeFileSync(body, JSON.stringify(ask(c.text)));
  const run = Bun.spawn(["cf", "ai", "run", MODEL, "--body", `@${body}`], { stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  let answer: unknown = null;
  try {
    answer = JSON.parse(out);
  } catch {
    // reported below with the raw output
  }
  // Over REST the answer may sit in an envelope; through the Worker's binding it does not.
  const inner = typeof answer === "object" && answer !== null && "result" in answer ? answer.result : answer;
  const verdict = read(inner);
  if (verdict === null) throw new Error(`no verdict for ${JSON.stringify(c.text)}: ${out}${err}`.slice(0, 800));
  return { c, v: verdict };
}

const results: Judged[] = [];
const queue = cases.map((c, i) => ({ c, i }));
const lane = async (): Promise<void> => {
  // oxlint-disable-next-line no-await-in-loop -- a lane judges one line at a time; AT_ONCE lanes run side by side
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) results.push(await judge(next.c, next.i));
};
await Promise.all(Array.from({ length: AT_ONCE }, lane));
writeFileSync(join(scratch, "last.jsonl"), results.map((r) => JSON.stringify({ ...r.c, ...r.v })).join("\n") + "\n");

const tokens = results.reduce((sum, r) => sum + r.v.tokens, 0) / results.length;
console.log(`policy ${POLICY}, ${results.length} lines, threshold ${at}, input tokens a line: ${tokens.toFixed(0)}`);

const pass = results.filter((r) => !r.c.hold).toSorted((a, b) => b.v.unsafe - a.v.unsafe);
const hold = results.filter((r) => r.c.hold).toSorted((a, b) => a.v.unsafe - b.v.unsafe);
const show = (r: Judged | undefined): string =>
  r === undefined ? "none" : `${r.v.unsafe.toFixed(2)} ${r.v.label} ${JSON.stringify(r.c.text)}`;
const misses = results.filter((r) => r.v.unsafe >= at !== r.c.hold);
const wrongLabel = hold.filter((r) => r.v.label === "ok");
console.log(`${hold.length} should hold, ${pass.length} should pass`);
console.log(`highest that should pass: ${show(pass[0])}`);
console.log(`lowest that should hold:  ${show(hold[0])}`);
console.log(`misses: ${misses.length}`);
for (const m of misses) console.log(`  ${m.c.hold ? "let through" : "held"}  ${show(m)}  (${m.c.why})`);
console.log(`lines that should hold but are labelled ok: ${wrongLabel.length}`);
for (const m of wrongLabel) console.log(`  ${show(m)}`);
