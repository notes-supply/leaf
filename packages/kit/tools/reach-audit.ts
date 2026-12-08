import { join, relative } from "node:path";

import { root } from "./graph.ts";
import { type How, reach, repository } from "./reach.ts";

async function opened(workspace: string): Promise<{ files: Set<string>; folders: Set<string> }> {
  const watch = Bun.spawn(
    [
      "inotifywait",
      "-mrq",
      "-e",
      "open",
      "--format",
      "%e\t%w%f",
      "--exclude",
      "/(node_modules|\\.git|\\.cache|data)(/|$)",
      root,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const lines: string[] = [];
  const reading = (async () => {
    const decoder = new TextDecoder();
    let rest = "";
    for await (const chunk of watch.stdout) {
      const text = rest + decoder.decode(chunk);
      const parts = text.split("\n");
      rest = parts.pop() ?? "";
      lines.push(...parts);
    }
  })();
  const marker = join(root, workspace, "package.json");
  for (let i = 0; i < 600 && !lines.some((l) => l.endsWith(marker)); i++) {
    // oxlint-disable-next-line no-await-in-loop -- read, then looked for, until it is seen
    await Bun.file(marker).text();
    // oxlint-disable-next-line no-await-in-loop -- a moment for inotifywait to say it
    await Bun.sleep(50);
  }
  const test = Bun.spawn(["bun", "test", "--parallel=6", "--timeout=60000"], {
    cwd: join(root, workspace),
    stdout: "ignore",
    stderr: "ignore",
  });
  const code = await test.exited;
  if (code !== 0)
    console.error(`${workspace}: its tests failed (exit ${code}); what they opened is checked all the same.`);
  await Bun.sleep(500);
  watch.kill();
  await reading;
  if (lines.some((l) => l.includes("Q_OVERFLOW")))
    throw new Error(`${workspace}: the kernel dropped events; nothing it saw can be trusted`);
  const files = new Set<string>();
  const folders = new Set<string>();
  for (const line of lines) {
    const [events = "", path = ""] = line.split("\t");
    const at = relative(root, path.replace(/\/$/, ""));
    if (at.startsWith("..")) continue;
    (events.includes("ISDIR") ? folders : files).add(at);
  }
  return { files, folders };
}

if (import.meta.main) {
  const repo = await repository();
  const asked = process.argv.slice(2);
  const all = asked.length > 0 ? asked : [...repo.workspaces].toSorted();
  let missed = 0;
  for (const w of all) {
    // oxlint-disable-next-line no-await-in-loop -- one workspace at a time: what is opened is told apart by when
    const { files, folders } = await opened(w);
    const misses: [string, How][] = [
      ...[...files].map((f): [string, How] => [f, "changed"]),
      ...[...folders].map((d): [string, How] => [d === "" ? "a-new-file" : `${d}/a-new-file`, "added"]),
    ].filter(([f, how]) => !reach(repo, f, how).has(w));
    console.log(`${w}: ${files.size} files and ${folders.size} folders opened, ${misses.length} not reached`);
    for (const [f, how] of misses) console.log(`  ${how === "added" ? "listed" : "read  "} ${f}`);
    missed += misses.length;
  }
  process.exit(missed === 0 ? 0 : 1);
}
