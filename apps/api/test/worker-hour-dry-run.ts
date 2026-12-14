// ./leaf gate HEAD --dry worker-hour compares one hour in the isolated gate, with only totals leaving the Job.
// leaf-dry: play_state play_postcards works_lands awards world_regions world_homes world_outposts standings town_orders town_built town_gifts coins coin_entries -> yards accepted compared slices unreadable errors text check dueAt awards standing postcard gifts built coins
import { workerHour } from "./worker-tend-dry-run.ts";

const file = process.argv[2];
if (!file) throw new Error("Missing snapshot path");
const { code, report } = await workerHour(file);
console.log(JSON.stringify(report));
process.exitCode = code;
