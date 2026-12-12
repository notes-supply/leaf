import { deliver, everyPage, type Note, NOTES, patiently, type Post, postsOf, toPost } from "../src/notes.ts";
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

function recordSince(): number {
  const first = git("log", "--reverse", "--format=%ct", `-S${RECORDS}`, "--", WORKFLOW).split("\n")[0] ?? "";
  if (first === "") throw new Error("news.ts: no commit of the workflow keeps a record. Is the history fetched?");
  return Number(first) * 1000;
}

const API = `https://api.github.com/repos/${env("GITHUB_REPOSITORY")}`;
const HEADERS = {
  Authorization: `Bearer ${env("GH_TOKEN")}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};
const CHANNEL = env("NAME");
const DRY = process.argv.includes("--dry");
// The day's digest run (17:00 UTC, or by hand): the notes not posted at once go out together.
const DIGEST = process.env["DIGEST"] === "true";
const PAGE = 100;
const contextOf = (id: string): string => `news/${CHANNEL}/${id}`;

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
const from = process.env["SINCE"] ? Date.parse(process.env["SINCE"]) : Number.NEGATIVE_INFINITY;
if (Number.isNaN(from)) throw new Error("news.ts: SINCE is not a time");
const due = toPost(NOTES, {
  now: Date.now(),
  since: recordSince(),
  from,
  merged: (id) => added.get(id)?.at ?? Number.NEGATIVE_INFINITY,
  taken: () => false,
});
// Off the digest run only a "post": "now" note can go out; with none due, no mark is read.
const sendable = DIGEST ? due : due.filter((n) => n.post === "now");
if (sendable.length === 0) {
  console.log(`${CHANNEL}: ${due.length} due, none posts before the digest; nothing read or posted.`);
  process.exit(0);
}
const lost = unrecorded(
  sendable.map((n) => n.id),
  added,
);
if (lost.length > 0) {
  for (const id of lost) console.log(`::error::No commit is known to have added the note ${id}: nothing is posted.`);
  process.exit(1);
}
const shas = [...new Set(sendable.flatMap((n) => added.get(n.id)?.sha ?? []))];
const taken = new Set<string>();
for (const sha of shas) {
  // oxlint-disable-next-line no-await-in-loop -- one read at a time, as GitHub asks of automated clients
  for (const context of await marked(sha)) taken.add(context);
}
const untaken = sendable.filter((n) => !taken.has(contextOf(n.id)));
const posts = postsOf(untaken, DIGEST);
const waiting = due.length - sendable.length;

if (DRY) {
  const would = posts.map((p) => p.notes.map((n) => n.id).join(" + ")).join(", ") || "none";
  console.log(
    `${CHANNEL}: ${due.length} due, ${sendable.length - untaken.length} marked taken, ${waiting} waiting for the digest; would post ${posts.length} (${would}).`,
  );
  for (const p of posts) console.log(JSON.stringify(p.message, null, 2));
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
async function keep(n: Note): Promise<boolean> {
  const sha = added.get(n.id)?.sha;
  const res = await github(`${API}/statuses/${sha}`, {
    method: "POST",
    body: JSON.stringify({ state: "success", context: contextOf(n.id), description: "Posted to Discord" }),
  }).catch(() => null);
  return res?.ok === true;
}

const { took, left, unmarked } = await deliver(posts, send, keep);
console.log(
  `${CHANNEL}: took ${took.length} in ${posts.length} posts (${took.join(", ") || "none"}); left ${left.length}; ${waiting} wait for the digest.`,
);
for (const id of left)
  console.log(`::error::${CHANNEL} did not take the note ${id}; the next run that posts it tries it again.`);
for (const id of unmarked)
  console.log(`::error::${CHANNEL} took the note ${id}, but it could not be marked; the next run may post it again.`);
process.exitCode = left.length + unmarked.length > 0 ? 1 : 0;
