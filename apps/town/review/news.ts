// Production only. The history replay has a separate read-only entry point,
// gets no webhook and cannot mark a note.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { type Note, NOTES, patiently } from "../src/notes.ts";
import { addedBy } from "./added.ts";
import { confirm, eligible, type Entry, type Packet, postOf, prepare, publish, type Receipt } from "./news-queue.ts";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`news.ts needs ${name}`);
  return v;
}

if (env("GITHUB_REF") !== "refs/heads/main") throw new Error("Only main delivers news");
const repo = env("GITHUB_REPOSITORY");
const headers = { Authorization: `Bearer ${env("GH_TOKEN")}`, Accept: "application/vnd.github+json" };
const api = `https://api.github.com/repos/${repo}`;
const file = join(env("RUNNER_TEMP"), "news.json");
const hooks = ["NEWS_WEBHOOK", "NEWS_WEBHOOK_2", "NEWS_WEBHOOK_3"];
const added = addedBy(process.cwd());
const notes = new Map(NOTES.map((n) => [n.id, n]));

function git(...args: string[]) {
  const r = Bun.spawnSync(["git", ...args]);
  if (!r.success) throw new Error("Cannot read main history");
  return r.stdout.toString().trim();
}
function sha(id: string) {
  const commit = added.get(id)?.sha;
  if (!commit) throw new Error(`No introduction commit for ${id}`);
  return commit;
}
function output(key: string, value: string | number) {
  appendFileSync(env("GITHUB_OUTPUT"), `${key}=${value}\n`);
}
async function request(url: string, body?: object) {
  const response = await patiently(
    () =>
      fetch(url, {
        headers,
        signal: AbortSignal.timeout(20_000),
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      }),
    Bun.sleep,
    Date.now,
  );
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return response;
}

// A successful Release can mean a hold, a skipped image or just a successful
// notification to Flux. The town page carries the actual deployed Git SHA.
async function liveBuild(): Promise<string> {
  const run = process.env["RELEASE_RUN"];
  let expected = "";
  if (run) {
    const { jobs } = (await (await request(`${api}/actions/runs/${run}/jobs`)).json()) as {
      jobs: { steps: { name: string; conclusion: string }[] }[];
    };
    if (jobs.some((j) => j.steps.some((s) => s.name === "Tell the cluster" && s.conclusion === "success")))
      expected = env("RELEASE_SHA");
  }
  const end = Date.now() + 180_000;
  do {
    try {
      // oxlint-disable-next-line no-await-in-loop -- Wait for the deployed pages and a healthy writer together.
      const [page, writer] = await Promise.all(
        ["/play/town/", "/healthz"].map(async (path) => {
          const reply = await fetch("https://leaf.seqwawa.com" + path, {
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(8000),
          });
          return reply.ok ? reply.text() : "";
        }),
      );
      const build = page?.match(/\bdata-build="([a-f0-9]{40})"/)?.[1];
      if (
        build &&
        writer &&
        (JSON.parse(writer) as { status: string }).status === "ok" &&
        Bun.spawnSync(["git", "merge-base", "--is-ancestor", build, "HEAD"]).success &&
        (!expected || Bun.spawnSync(["git", "merge-base", "--is-ancestor", expected, build]).success)
      )
        return build;
    } catch {
      // The writer can be between pods.
    }
    // oxlint-disable-next-line no-await-in-loop -- The next probe is for a newer release state.
    await Bun.sleep(5000);
  } while (Date.now() < end);
  throw new Error("Could not verify the live build. No note was marked.");
}

type Mark = { context: string; description: string; state: string; createdAt: string };
const marks = new Map<string, Mark>();
async function readMarks(ids: string[]) {
  // Read a month of busy days without one REST request per note per landing.
  const commits = [...new Set(ids.map(sha))];
  const [owner, name] = repo.split("/");
  for (let i = 0; i < commits.length; i += 40) {
    const fields = commits
      .slice(i, i + 40)
      .map(
        (commit, j) =>
          `c${j}:object(oid:"${commit}"){... on Commit{status{contexts{context description state createdAt}}}}`,
      )
      .join("\n");
    const query = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${fields}}}`;
    // oxlint-disable-next-line no-await-in-loop -- Page through GitHub in order.
    const response = await request("https://api.github.com/graphql", { query, variables: { owner, name } });
    // oxlint-disable-next-line no-await-in-loop -- Only a complete record may permit a new post.
    const result = (await response.json()) as {
      errors?: unknown;
      data: { repository: Record<string, { status: { contexts: Mark[] } | null }> };
    };
    if (result.errors) throw new Error("Incomplete delivery history");
    for (const c of Object.values(result.data.repository))
      for (const m of c.status?.contexts ?? []) {
        if (m.state === "SUCCESS" && m.context.startsWith("news/")) marks.set(m.context, m);
      }
  }
}
async function mark(id: string, context: string, description: string) {
  await request(`${api}/statuses/${sha(id)}`, { state: "success", context, description });
  marks.set(context, { context, description, state: "SUCCESS", createdAt: new Date().toISOString() });
}
function receipt(channel: string, n: Note): Receipt {
  if (marks.has(`news/${channel}/${n.id}`)) return "sent";
  return marks.get(`news/attempt/${channel}/${n.id}`)?.description === "sending" ? "sending" : "missing";
}

async function saved(id: string) {
  if (!/^\d+$/.test(id)) throw new Error("Invalid news archive");
  const response = await request(`${api}/actions/artifacts/${id}/zip`);
  const zip = join(env("RUNNER_TEMP"), `news-${id}.zip`);
  await Bun.write(zip, response);
  const read = Bun.spawnSync(["unzip", "-p", zip, "news.json"]);
  if (!read.success) throw new Error("Cannot read saved news");
  return JSON.parse(read.stdout.toString()) as Packet[];
}

async function compose() {
  const live = await liveBuild();
  const now = Date.now();
  const history = new Set(git("rev-list", live).split("\n"));
  const start = git("log", "--reverse", "--format=%ct", "--diff-filter=A", "--", "apps/town/review/news-queue.ts");
  const switched = Number(start.split("\n")[0]) * 1000;
  const candidates = eligible(NOTES, switched, now, (id) => history.has(sha(id)));
  await readMarks(candidates.map((n) => n.id));
  const channels = hooks.filter((h) => process.env[`${h}_ON`] === "true");
  const waiting: Entry[] = [];
  const archives = new Set<string>();
  for (const note of candidates.toReversed()) {
    const missing = channels.filter((channel) => receipt(channel, note) !== "sent");
    if (!missing.length) continue;
    const packet = marks.get("news/packet/" + note.id);
    if (packet) {
      archives.add(packet.description);
      continue;
    }
    const key = "news/live/" + note.id;
    const seen = marks.get(key);
    // oxlint-disable-next-line no-await-in-loop -- Record the first verified landing before waiting.
    if (!seen) await mark(note.id, key, live);
    waiting.push({
      note,
      channels: missing,
      live: seen ? Date.parse(seen.createdAt) : now,
      held: marks.has("news/held/" + note.id),
    });
  }
  const packets: Packet[] = [];
  const claimed = new Set<string>();
  for (const archive of archives) {
    // oxlint-disable-next-line no-await-in-loop -- Finish a previously prepared post before writing any new one.
    const prior = await saved(archive).catch(() => {
      console.error(`::error::Cannot read news archive ${archive}. Its notes stay reserved.`);
      process.exitCode = 1;
      return [];
    });
    for (const packet of prior) {
      if (!packet.ids.some((id) => marks.get("news/packet/" + id)?.description === archive)) continue;
      if (packet.ids.some((id) => claimed.has(id))) continue;
      if (
        packet.channels.some((ch) => channels.includes(ch) && packet.ids.some((id) => !marks.has(`news/${ch}/${id}`)))
      )
        packets.push(packet);
      for (const id of packet.ids) claimed.add(id);
    }
  }
  const { deliveries, defer, wake } = await prepare(
    waiting.filter((e) => !claimed.has(e.note.id)),
    now,
    undefined,
    process.env["CATCH_UP"] === "true" && !waiting.some((e) => e.held),
  );
  for (const note of defer) {
    // oxlint-disable-next-line no-await-in-loop -- Save the decision separately from a webhook receipt.
    await mark(note.id, "news/held/" + note.id, "Count with the next headline or at midnight UTC");
  }
  for (const delivery of deliveries) packets.push(delivery.packet);
  if (wake !== null) output("wake", wake);
  if (packets.length) {
    writeFileSync(file, JSON.stringify(packets));
    output("ready", "true");
  }
  console.log(
    `Verified ${live.slice(0, 9)}. ${packets.length} posts ready.${wake ? ` Next check ${new Date(wake).toISOString()}.` : ""}`,
  );
}

async function send() {
  const packets = JSON.parse(readFileSync(file, "utf8")) as Packet[];
  const ids = packets.flatMap((p) => p.ids);
  await readMarks(ids);
  const archive = env("ARCHIVE");
  for (const id of ids) {
    // oxlint-disable-next-line no-await-in-loop -- Save the whole batch before the first webhook.
    if (!marks.has("news/packet/" + id)) await mark(id, "news/packet/" + id, archive);
  }
  // Each webhook advances independently, even if a neighbour refuses a post.
  await Promise.all(
    hooks.map(async (channel) => {
      const url = process.env[channel];
      if (!url) return;
      const hook = new URL(url);
      hook.searchParams.set("wait", "true");
      for (const packet of packets) {
        if (!packet.channels.includes(channel)) continue;
        try {
          // oxlint-disable-next-line no-await-in-loop -- Keep each channel in release order.
          await publish(
            postOf(packet, notes),
            (n) => receipt(channel, n),
            (n, state) =>
              state === "sent"
                ? mark(n.id, `news/${channel}/${n.id}`, "Posted to Discord")
                : mark(n.id, `news/attempt/${channel}/${n.id}`, state),
            async (post) => {
              const res = await fetch(hook, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(post.message),
                signal: AbortSignal.timeout(15_000),
              });
              const status = await confirm(res, packet);
              if (res.ok && "content" in packet.message)
                console.log(
                  `Confirmed ${channel}, ${packet.ids.length} notes, ${packet.message.content.length} characters.`,
                );
              return status;
            },
          );
        } catch {
          console.error(
            `::error::Check ${channel} delivery of ${packet.ids.join(", ")}. Its saved post and delivery marks are retained.`,
          );
          process.exitCode = 1;
        }
      }
    }),
  );
}
if (process.argv[2] === "prepare") await compose();
else if (process.argv[2] === "send") await send();
else throw new Error("Expected prepare or send");
