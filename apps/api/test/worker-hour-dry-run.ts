// ./leaf gate HEAD --dry worker-hour compares one hour in the isolated gate, with only totals leaving the Job.
// leaf-dry: play_state play_postcards works_lands awards world_regions world_homes world_outposts standings town_orders town_built town_gifts coins coin_entries -> yards accepted compared slices unreadable errors text check dueAt awards standing postcard gifts built coins
import { Schema } from "effect";

import { workerHour } from "./worker-tend-dry-run.ts";

// Three independent readers of one frozen database fit the four-core gate.
// They share no live state. Each replays a whole estate, never part of one.
const READERS = 3;
const file = process.argv[2];
if (!file) throw new Error("Missing snapshot path");
const part = process.argv[3];
if (part !== undefined) {
  const { code, report } = await workerHour(file, Number(part), READERS);
  console.log(JSON.stringify(report));
  process.exitCode = code;
} else {
  const counts = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Int)));
  const totals: Record<string, number> = {};
  const runs = Array.from({ length: READERS }, async (_, index) => {
    const child = Bun.spawn([process.execPath, import.meta.path, file, String(index)], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
    });
    const text = await new Response(child.stdout).text();
    if (await child.exited) process.exitCode = 1;
    return counts(text);
  });
  for (const result of await Promise.all(runs)) {
    for (const [key, count] of Object.entries(result)) totals[key] = (totals[key] ?? 0) + count;
  }
  console.log(JSON.stringify(totals));
}
