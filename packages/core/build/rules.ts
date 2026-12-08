import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { GameId } from "../src/play.ts";
import { rulesVersions as versionsOf } from "../src/version.ts";

const ROOT = join(import.meta.dir, "..", "..", "..");

function read(path: string): string | null {
  try {
    return readFileSync(join(ROOT, path), "utf8");
  } catch {
    return null;
  }
}

export const rulesVersions = (): Readonly<Record<GameId, string>> => versionsOf(read);
