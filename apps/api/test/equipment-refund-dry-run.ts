/* https://github.com/notes-supply/leaf/blob/main/docs/yard-gate.md
// leaf-dry: play_state works_lands -> yards yardsOwed studiesPaid finished partPaid coinsOwed emptyStudyYards emptyStudies unreadable
*/
import { Database } from "bun:sqlite";

import * as F from "@sequoia-leaf/factory";
import { payback, payIn } from "@sequoia-leaf/factory/did.ts";
import { isRecord } from "@sequoia-leaf/factory/fields.ts";
import { REASON } from "@sequoia-leaf/factory/reasons.ts";
import { equipmentStudies, retiredGood } from "@sequoia-leaf/factory/retired.ts";

import { landsOf } from "../src/world/land.ts";

const path = process.argv[2];
if (!path) throw new Error("Missing snapshot");
const db = new Database(path, { readonly: true });
const land = db.query<{ body: string }, [string]>("SELECT body FROM works_lands WHERE id = ?");
const totals = {
  yards: 0,
  yardsOwed: 0,
  studiesPaid: 0,
  finished: 0,
  partPaid: 0,
  coinsOwed: 0,
  emptyStudyYards: 0,
  emptyStudies: 0,
  unreadable: 0,
};
for (const { state } of db
  .query<{ state: string }, []>("SELECT state FROM play_state WHERE game = 'works'")
  .iterate()) {
  totals.yards++;
  const lands = landsOf(state, new Map(F.landsNamed(state).map((id) => [id, land.get(id)?.body ?? ""])));
  const y = F.decode(state, lands);
  if (!y) {
    totals.unreadable++;
    continue;
  }
  const studies = equipmentStudies(y.retired);
  if (!studies && !y.retired.depot) {
    const raw: unknown = JSON.parse(state);
    const line: unknown[] = isRecord(raw) && Array.isArray(raw.line) ? raw.line : [];
    const kept = line.filter((id) => typeof id !== "string" || !retiredGood(id));
    if (line.length === kept.length) continue;
    if (payback(y) || JSON.stringify(kept) !== JSON.stringify(y.line.map((g) => F.GOALS[g]?.id)))
      throw new Error("Removing an empty study changed the refund or the remaining line");
    totals.emptyStudyYards++;
    totals.emptyStudies += line.length - kept.length;
    continue;
  }
  const coins = payback(y);
  const pending = F.decode(F.encode(y), lands);
  if (!pending || !coins || payIn(pending).find((c) => c.reason === REASON.equipment)?.amount !== coins)
    throw new Error("The pending refund did not survive a save");
  const paid = F.decode(F.encode(pending), lands);
  if (!paid || payback(paid)) throw new Error("A paid yard is still owed a refund");
  totals.yardsOwed++;
  totals.studiesPaid += studies;
  totals.finished += y.retired.done.filter(retiredGood).length;
  totals.partPaid += Object.keys(y.retired.got).filter(retiredGood).length;
  totals.coinsOwed += coins;
}
db.close();
console.log(JSON.stringify(totals));
if (totals.unreadable) process.exitCode = 1;
