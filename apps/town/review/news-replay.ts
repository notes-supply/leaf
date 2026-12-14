// Read only. Use each promoted Release run's finish as the closest historical
// timestamp we have for a landing. Read each note from the revision it landed in.
import { writeFileSync } from "node:fs";

import { messageOf, type Note, noteAt } from "../src/notes.ts";
import { batches, bulletin, discord, fallback, type Landing } from "./bulletin.ts";

function git(...args: string[]) {
  const result = Bun.spawnSync(["git", ...args]);
  if (!result.success) throw new Error("Cannot read the release history");
  return result.stdout.toString().trim();
}
const day = process.env["REPLAY"] ?? "";
const through = process.env["THROUGH"] ?? "";
if (!/^\d{4}-\d\d-\d\d$/.test(day) || !/^[a-f0-9]{40}$/.test(through))
  throw new Error("Give a UTC date and a full main commit");
const history = git(
  "log",
  "--first-parent",
  "--reverse",
  "--format=%H",
  `--since=${day}T00:00:00Z`,
  `--until=${day}T23:59:59Z`,
  through,
).split("\n");

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com/repos/${process.env["GITHUB_REPOSITORY"]}/actions/${path}`, {
    headers: { Authorization: `Bearer ${process.env["GH_TOKEN"]}` },
  });
  if (!res.ok) throw new Error(`Release history: ${res.status}`);
  return (await res.json()) as T;
}

interface Run {
  id: number;
  head_sha: string;
  updated_at: string;
}
const releases = new Map<string, Run>();
for (let page = 1; ; page++) {
  // oxlint-disable-next-line no-await-in-loop -- GitHub paginates these runs.
  const { workflow_runs: runs } = await get<{ workflow_runs: Run[] }>(
    `workflows/release.yml/runs?branch=main&created=${day}&status=success&per_page=100&page=${page}`,
  );
  for (const run of runs.toReversed()) releases.set(run.head_sha, run);
  if (runs.length < 100) break;
}
const landed: Landing[] = [];
const waiting: Note[] = [];
for (const sha of history) {
  const files = git(
    "diff",
    "--name-only",
    "--no-renames",
    "--diff-filter=A",
    sha + "^",
    sha,
    "--",
    "apps/town/notes",
  ).split("\n");
  for (const file of files)
    if (/^apps\/town\/notes\/[a-z0-9-]+\.json$/.test(file))
      waiting.push(JSON.parse(git("show", sha + ":" + file)) as Note);
  const run = releases.get(sha);
  if (!waiting.length || !run) continue;
  // oxlint-disable-next-line no-await-in-loop -- Keep a held note for the first run that promoted it.
  const { jobs } = await get<{ jobs: { steps: { name: string; conclusion: string }[] }[] }>(`runs/${run.id}/jobs`);
  if (!jobs.some((j) => j.steps.some((s) => s.name === "Tell the cluster" && s.conclusion === "success"))) continue;
  for (const note of waiting.splice(0)) landed.push({ note, live: Math.max(noteAt(note), Date.parse(run.updated_at)) });
}
const { due } = batches(landed, Infinity);
console.log(history.length, "commits,", landed.length, "notes,", waiting.length, "still held,", due.length, "posts");
const posts = [];
for (let i = 0; i < due.length; i += 3) {
  posts.push(
    // oxlint-disable-next-line no-await-in-loop -- Three concurrent requests at most.
    ...(await Promise.all(
      due.slice(i, i + 3).map(async ({ at, notes }) => {
        const first = notes[0];
        const time = new Date(at).toISOString();
        if (first?.post === "now") return { time, immediate: messageOf(first) };
        const { text, model, failures, folded } = await bulletin(notes);
        return {
          time,
          notes: notes.map((n) => n.id),
          model,
          failures,
          folded,
          characters: discord(text).content.length,
          text,
          fallback: discord(fallback(notes)).content,
        };
      }),
    )),
  );
}
const report = {
  day,
  through,
  commits: history.length,
  notes: landed.length,
  landings: landed.map(({ live, note }) => [live, note.id]),
  posts,
  wholeFallback: fallback(landed.map((l) => l.note).filter((n) => n.post !== "now")),
};
writeFileSync("news-replay.json", JSON.stringify(report, null, 2));
console.log(posts.filter((p) => "model" in p && p.model).length, "written by the model");
