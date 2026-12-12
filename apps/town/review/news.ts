import {
  deliver,
  digestSent,
  everyPage,
  type Note,
  NOTES,
  patiently,
  planRun,
  type Post,
  toPost,
} from "../src/notes.ts";
import { addedBy, unrecorded } from "./added.ts";

const WORKFLOW = ".github/workflows/news.yml";
const RECORDS = "statuses: write";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`news.ts needs ${name}`);
  return v;
}
function git(...args: string[]): string {
  const out = Bun.spawnSync(["git", ...args]);
  if (!out.success) throw new Error(`git ${args.join(" ")}: ${out.stderr.toString()}`);
  return out.stdout.toString();
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The commit that began the record, and when: each channel's day marks are on it, so every run finds them. */
function recordStart(): { sha: string; at: number } {
  const first = git("log", "--reverse", "--format=%H %ct", `-S${RECORDS}`, "--", WORKFLOW).split("\n")[0] ?? "";
  const [sha = "", at = ""] = first.split(" ");
  if (sha === "") throw new Error("news.ts: no commit of the workflow keeps a record. Is the history fetched?");
  return { sha, at: Number(at) * 1000 };
}

const API = `https://api.github.com/repos/${env("GITHUB_REPOSITORY")}`;
const HEADERS = {
  Authorization: `Bearer ${env("GH_TOKEN")}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};
const CHANNEL = env("NAME");
const DRY = process.argv.includes("--dry");
// Started by hand to send the digest, even before 17:00 UTC.
const FORCED = process.env["DIGEST"] === "true";
const PAGE = 100;
const contextOf = (id: string): string => `news/${CHANNEL}/${id}`;
const dayContext = (day: string): string => `news/${CHANNEL}/digest/${day}`;

// GitHub refuses a burst of reads (its secondary rate limit): each is asked in turn and waits out a refusal.
const github = (url: string, init: RequestInit = {}): Promise<Response> =>
  patiently(() => fetch(url, { ...init, headers: HEADERS }), Bun.sleep, Date.now);

async function statusesOf(sha: string, page: number): Promise<readonly unknown[]> {
  const res = await github(`${API}/commits/${sha}/statuses?per_page=${PAGE}&page=${page}`);
  const list: unknown = res.ok ? await res.json() : null;
  if (!Array.isArray(list)) throw new Error(`news.ts: the statuses of ${sha} did not read (${res.status})`);
  return list;
}
async function marked(sha: string): Promise<ReadonlySet<string>> {
  const list = await everyPage((page) => statusesOf(sha, page), PAGE);
  return new Set(
    list.flatMap((s: unknown) =>
      isRecord(s) && s.state === "success" && typeof s.context === "string" ? [s.context] : [],
    ),
  );
}

const added = addedBy(process.cwd());
const record = recordStart();
const from = process.env["SINCE"] ? Date.parse(process.env["SINCE"]) : Number.NEGATIVE_INFINITY;
if (Number.isNaN(from)) throw new Error("news.ts: SINCE is not a time");
const now = Date.now();
const due = toPost(NOTES, {
  now,
  since: record.at,
  from,
  merged: (id) => added.get(id)?.at ?? Number.NEGATIVE_INFINITY,
  taken: () => false,
});

// The day marks are the newest statuses on the record's commit (3 a day), so its first page holds today's.
async function sent(day: string): Promise<boolean> {
  return (await statusesOf(record.sha, 1)).some(
    (s) => isRecord(s) && s.state === "success" && s.context === dayContext(day),
  );
}
async function takenOf(notes: readonly Note[]): Promise<ReadonlySet<string>> {
  const lost = unrecorded(
    notes.map((n) => n.id),
    added,
  );
  if (lost.length > 0) {
    for (const id of lost) console.log(`::error::No commit is known to have added the note ${id}: nothing is posted.`);
    process.exit(1);
  }
  const contexts = new Set<string>();
  for (const sha of new Set(notes.flatMap((n) => added.get(n.id)?.sha ?? []))) {
    // oxlint-disable-next-line no-await-in-loop -- one read at a time, as GitHub asks of automated clients
    for (const context of await marked(sha)) contexts.add(context);
  }
  return new Set(notes.filter((n) => contexts.has(contextOf(n.id))).map((n) => n.id));
}

const plan = await planRun(due, { now, forced: FORCED, sent, taken: takenOf });
const { posts, waiting } = plan;
const digest = plan.day === null ? "no digest" : `the digest of ${plan.day}`;

if (DRY) {
  const would = posts.map((p) => p.notes.map((n) => n.id).join(" + ")).join(", ") || "none";
  console.log(
    `${CHANNEL}: ${due.length} due, ${digest}, ${plan.had} marked taken, ${waiting} waiting; would post ${posts.length} (${would}).`,
  );
  for (const p of posts) console.log(JSON.stringify(p.message, null, 2));
  process.exit(0);
}
if (posts.length === 0) {
  console.log(`${CHANNEL}: ${due.length} due, ${digest}, ${waiting} waiting; nothing to post.`);
  process.exit(0);
}

const WEBHOOK = new URL(env("WEBHOOK"));
WEBHOOK.searchParams.set("wait", "true");

async function send(p: Post): Promise<number> {
  const answer = await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(p.message),
    signal: AbortSignal.timeout(15_000),
  }).then(
    (res) => res.status,
    () => 0,
  );
  await Bun.sleep(1000);
  return answer;
}
async function mark(sha: string, context: string, description: string): Promise<boolean> {
  const res = await github(`${API}/statuses/${sha}`, {
    method: "POST",
    body: JSON.stringify({ state: "success", context, description }),
  }).catch(() => null);
  return res?.ok === true;
}
const keep = (n: Note): Promise<boolean> => mark(added.get(n.id)?.sha ?? "", contextOf(n.id), "Posted to Discord");

const { took, left, unmarked } = await deliver(posts, send, keep);
const day = digestSent(plan, left);
const dayKept = day === null || (await mark(record.sha, dayContext(day), "The day's digest, posted to Discord"));
console.log(
  `${CHANNEL}: ${digest}; took ${took.length} in ${posts.length} posts (${took.join(", ") || "none"}); left ${left.length}; ${waiting} wait.`,
);
if (!dayKept)
  console.log(
    `::error::${CHANNEL} had the digest of ${day}, but the day could not be marked; a later run that day may send another.`,
  );
for (const id of left)
  console.log(`::error::${CHANNEL} did not take the note ${id}; the next run that posts it tries it again.`);
for (const id of unmarked)
  console.log(`::error::${CHANNEL} took the note ${id}, but it could not be marked; the next run may post it again.`);
process.exitCode = left.length + unmarked.length > 0 || !dayKept ? 1 : 0;
