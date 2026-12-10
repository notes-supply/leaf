// Runs the note writer's prompt over merged pull requests (note-writer-eval.json) and prints, for
// each, whether it would have written a note and the note, with the tokens and the cost. Needs an
// Anthropic credential (Workload Identity Federation in CI, or `ant auth login`), gh, and origin/main
// with its history. At most 58 asks a run, two a pull request when a note fails the checks.
//   bun apps/town/review/note-writer-eval.ts [--model claude-haiku-5-5] [number ...]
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
  if (written.reading.kind === "note") side.wrote += 1;
  tally.input += written.tokens.input;
  tally.output += written.tokens.output;
  console.log(`\n## #${n} (had ${had}): ${title}\n\n${describe(written, model)}`);
}
const cost = costOf(model, { input: tally.input, output: tally.output });
console.log(
  `\n${model}: wrote a note for ${tally.noted.wrote} of ${tally.noted.of} that had one, and ${tally.none.wrote} of ${tally.none.of} that had none; ${asked.count} asks, $${cost.toFixed(4)}`,
);
