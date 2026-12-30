import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { PAGES } from "@sequoia-leaf/core/page-errors.ts";

// A tab can open just before a release. Age a file from its replacement,
// even if that file has been current for weeks.
const SESSION = 8 * 60 * 60 * 1000;
const RELEASES = 64;
const HISTORY = "retired.json";
const HASHED = /^[\w.-]+-[0-9a-z]{8}\.(?:js|css|woff2|png)$/;

interface Retired {
  since: number;
  releases: number;
  entry: boolean;
}

/** A late import can load several chunks, including shared index-*.js files.
 * Only the entry points named directly in the HTML are already loaded in
 * every open tab. Keep those too for one rollout, for a tab halfway in. */
export function keepPages(previous: string, current: string, now: number): void {
  const index = join(previous, HISTORY);
  const old: Record<string, Retired> = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : {};
  const kept: Record<string, Retired> = {};
  for (const page of ["", ...PAGES]) {
    const dir = join(previous, page);
    if (!existsSync(dir)) continue;
    const html = page ? readFileSync(join(dir, "index.html"), "utf8") : "";
    for (const file of readdirSync(dir, { withFileTypes: true })) {
      if (!file.isFile() || !HASHED.test(file.name)) continue;
      const path = join(page, file.name);
      if (existsSync(join(current, path))) continue;
      const retired = old[path];
      if (retired && (retired.entry || now - retired.since >= SESSION || retired.releases >= RELEASES)) continue;
      kept[path] = {
        since: retired?.since ?? now,
        releases: (retired?.releases ?? 0) + 1,
        entry:
          !page ||
          html.includes(`src="./${file.name}"`) ||
          (file.name.endsWith(".css") && html.includes(`href="./${file.name}"`)),
      };
      copyFileSync(join(previous, path), join(current, path));
    }
  }
  writeFileSync(join(current, HISTORY), JSON.stringify(kept));
}

if (import.meta.main) {
  const [previous, current] = process.argv.slice(2);
  if (!previous || !current) throw Error("Give the previous and current public folders");
  keepPages(previous, current, Date.now());
}
