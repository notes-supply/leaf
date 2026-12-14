// Runs the note writer's prompt over merged pull requests (note-writer-eval.json) and prints, for
// each, whether it would have written a note and the note, with the tokens and the cost. Needs an
// Anthropic credential (Workload Identity Federation in CI, or `ant auth login`), gh, and origin/main
// with its history. At most 58 asks a run, two a pull request when a note fails the checks.
//   bun apps/town/review/note-writer-eval.ts [--model claude-haiku-5-5] [number ...]
import { writeFileSync } from "node:fs";

import Anthropic from "@anthropic-ai/sdk";

import list from "./note-writer-eval.json";
import {
  type Ask,
  askClaude,
  changeOf,
  costOf,
  describe,
  MODEL,
  type Model,
  MODELS,
  readVoice,
  writeNote,
} from "./note-writer.ts";

const MOST_ASKS = 58;

const run = (cmd: string[]): string => {
  const ran = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" });
  if (!ran.success) throw new Error(`${cmd.join(" ")}: ${ran.stderr.toString()}`);
  return ran.stdout.toString().trim();
};
const isModel = (m: string): m is Model => m in MODELS;

const args = process.argv.slice(2);
const at = args.indexOf("--model");
const named = at >= 0 ? (args[at + 1] ?? "") : MODEL;
if (!isModel(named)) throw new Error(`--model: one of ${Object.keys(MODELS).join(", ")}`);
const model: Model = named;
const picked = args.filter((a) => /^\d+$/.test(a)).map(Number);

const all = [...list.noted.map((pr) => ({ n: pr, had: "noted" })), ...list.none.map((pr) => ({ n: pr, had: "none" }))];
const asked = { count: 0 };
const claude = askClaude(new Anthropic(), model);
const ask: Ask = async (system, user) => {
  asked.count += 1;
  if (asked.count > MOST_ASKS) throw new Error(`over ${MOST_ASKS} asks`);
  return claude(system, user);
};
const voice = readVoice();
const titles: Record<string, string[]> = list.titles;
function titleCheck(n: number, title: string) {
  return (titles[n] ?? []).filter((term) => !title.toLowerCase().includes(term.toLowerCase()));
}

// Judge each original change on its own base, at its merge time. A merge can
// contain two independent notes. In that case identify which part to judge.
async function replay(day: string, through: string, part: number) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !/^[a-f0-9]{40}$/.test(through) || ![0, 1, 2].includes(part))
    throw new Error("Expected date, main commit and part 0, 1 or 2");
  const history = run([
    "git",
    "log",
    through,
    "--first-parent",
    "--reverse",
    "--format=!%H %ct %s",
    "--name-only",
    "--no-renames",
    "--diff-filter=A",
    `--since=${day}T00:00:00Z`,
    `--until=${day}T23:59:59Z`,
    "--",
    ":(glob)apps/town/notes/*.json",
  ]);
  const rows = history
    .split(/^!/m)
    .filter(Boolean)
    .flatMap((chunk) => {
      const [header = "", ...lines] = chunk.trim().split("\n");
      const [, sha = "", seconds = "", pr = ""] = /^(\w+) (\d+) .*\(#(\d+)\)$/.exec(header) ?? [];
      if (!pr) throw new Error("Cannot find the PR number");
      const files = lines.filter(Boolean);
      return files.map((file) => ({ pr, sha, now: Number(seconds) * 1000, file, multiple: files.length > 1 }));
    });
  const results = [];
  for (const [index, { pr, sha, now, file, multiple }] of rows.entries()) {
    if (index % 3 !== part) continue;
    const { title, body } = JSON.parse(
      run(["gh", "api", `repos/{owner}/{repo}/pulls/${pr}`, "--jq", "{title,body}"]),
    ) as { title: string; body: string | null };
    const scope = multiple
      ? `\nJudge only the change described by this entry in a combined PR: ${run(["git", "show", sha + ":" + file])}`
      : "";
    const change = changeOf(sha + "^", sha, title, (body ?? "") + scope);
    const taken = (id: string) =>
      run(["git", "ls-tree", "--name-only", sha + "^", `apps/town/notes/${id}.json`]) !== "";
    // oxlint-disable-next-line no-await-in-loop -- The same per-job call budget as the regular eval.
    const { reading: r } = await writeNote(change, voice, ask, now, taken);
    results.push({
      pr,
      file,
      kind: r.kind,
      why: r.why,
      ...(r.kind === "note" ? { title: r.note.title, missing: titleCheck(Number(pr), r.note.title) } : {}),
    });
  }
  writeFileSync(`decisions-${part}.json`, JSON.stringify(results, null, 2));
}
if (process.env["REPLAY"]) {
  await replay(process.env["REPLAY"], process.env["THROUGH"] ?? "", Number(process.env["PART"]));
  process.exit(0);
}
const tally = { noted: { wrote: 0, of: 0 }, none: { wrote: 0, of: 0 }, input: 0, output: 0 };

for (const { n, had } of all.filter((pr) => picked.length === 0 || picked.includes(pr.n))) {
  if (asked.count + 2 > MOST_ASKS) break;
  const sha = run(["git", "log", "origin/main", "--format=%H", "-1", "--grep", `(#${n})$`]);
  if (sha === "") throw new Error(`#${n} is not on origin/main`);
  const title = run(["gh", "pr", "view", String(n), "--json", "title", "--jq", ".title"]);
  const body = run(["gh", "pr", "view", String(n), "--json", "body", "--jq", ".body"]);
  // The id is judged taken against the notes as they were before the pull request.
  const taken = (id: string): boolean =>
    run(["git", "ls-tree", "--name-only", `${sha}^`, `apps/town/notes/${id}.json`]) !== "";
  // oxlint-disable-next-line no-await-in-loop -- one ask at a time keeps the output in order
  const written = await writeNote(changeOf(`${sha}^`, sha, title, body), voice, ask, Date.now(), taken);
  const side = had === "noted" ? tally.noted : tally.none;
  side.of += 1;
  if (written.reading.kind === "note") {
    side.wrote += 1;
    const missing = titleCheck(n, written.reading.note.title);
    if (missing.length) console.log(`#${n} title needs the change in plain words: missing ${missing.join(", ")}`);
  }
  tally.input += written.tokens.input;
  tally.output += written.tokens.output;
  console.log(`\n## #${n} (had ${had}): ${title}\n\n${describe(written, model)}`);
}
const cost = costOf(model, { input: tally.input, output: tally.output });
console.log(
  `\n${model}: wrote a note for ${tally.noted.wrote} of ${tally.noted.of} that had one, and ${tally.none.wrote} of ${tally.none.of} that had none; ${asked.count} asks, $${cost.toFixed(4)}`,
);
