/** Projects belong to whoever owns the launches. A funded stage keeps one count per
 * rocket, by name. A completed stage keeps only its key, even if its price changes. */
import { type Flight, type Project, PROJECTS, type Stage, STAGES } from "./content/projects.ts";
import { type Rocket, rocketOpen, ROCKETS_N, rocketSet } from "./launch.ts";
import { goal, GOALS, item, type Open } from "./tables.ts";

type Counts = Record<string, number>;
export interface ProjectBook {
  readonly stages: Record<string, Counts | null>;
  /** Commissions already in hand, in line or partly supplied when a gate opened. */
  readonly continued?: readonly string[];
}

export interface ProjectOwner {
  readonly projects: ProjectBook | null;
}

export const hasProjectKey = (owner: ProjectOwner, key: string): boolean => owner.projects?.stages[key] === null;
export const nextStage = (owner: ProjectOwner, p: Project): Stage | undefined =>
  p.stages.find((s) => !hasProjectKey(owner, s.key));

/** What the pad actually takes for a flight, including any extra freight. */
export function flightRocket(f: Flight): Rocket {
  const r = f.cargo ? rocketSet(item(f.cargo.sets)) : ROCKETS_N.find((rocket) => rocket.id === f.rocket);
  if (!r) throw Error(`No rocket for ${f.rocket}`);
  return r;
}

/** All the ways to leave a project dark are here, before a command may spend a Coin. */
export function projectWait(owner: ProjectOwner & { readonly open: Open }, p: Project, stage: Stage): string | null {
  if (!owner.projects || owner.open.tier < p.tier) return `Reach tier ${p.tier} first`;
  if (nextStage(owner, p) !== stage || owner.projects.stages[stage.key] !== undefined) return "Check the stage again";
  for (const id of stage.needs ?? []) {
    const g = goal(id);
    if (!owner.open.done[g]) return `Finish ${GOALS[g]?.title} first`;
  }
  for (const f of stage.flights) {
    const r = ROCKETS_N.find((rocket) => rocket.id === f.rocket);
    if (!r || !rocketOpen(owner.open, r.n)) return `Research ${r?.name.toLowerCase()}s first`;
  }
  return null;
}

/** Open only the pads still needed for a special load. Ordinary flights still count
 * as usual, including for research. This runs on changes to what is open, never per tick. */
export function withProjects(open: Open, book: ProjectBook | null): Open {
  if (!book) return open;
  let { slots, rockets } = open;
  const gates = new Map<string, string>();
  for (const s of STAGES) {
    const sent = book.stages[s.key];
    if (sent === null) {
      slots += s.slots ?? 0;
      continue;
    }
    if (s.gate && !open.done[goal(s.gate)] && !book.continued?.includes(s.gate)) gates.set(s.gate, s.name);
    if (sent)
      for (const f of s.flights) if (f.cargo && (sent[f.rocket] ?? 0) < f.count) rockets |= 1 << flightRocket(f).n;
  }
  return { ...open, gates, slots, rockets };
}

/** Called only after a real pad has consumed the whole load. A flight can bolt on
 * just one part. The last of a special load parks all pads set to it together. */
export function fitFlight(book: ProjectBook, rocket: Rocket): boolean {
  for (const s of STAGES) {
    const sent = book.stages[s.key];
    if (!sent) continue;
    for (const f of s.flights) {
      if (flightRocket(f) !== rocket || (sent[f.rocket] ?? 0) >= f.count) continue;
      const n = (sent[f.rocket] ?? 0) + 1;
      sent[f.rocket] = n;
      if (n < f.count) return false;
      if (s.flights.every((q) => sent[q.rocket] === q.count)) book.stages[s.key] = null;
      return true;
    }
  }
  return false;
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** A commission that was open before Projects stays open, including a queued one. */
export function newBook(raw?: Record<string, unknown>): ProjectBook {
  const continued = STAGES.flatMap(({ gate }) =>
    gate &&
    (raw?.hand === gate ||
      (Array.isArray(raw?.queue) && raw.queue.includes(gate)) ||
      (record(raw?.got) && Object.hasOwn(raw.got, gate)))
      ? [gate]
      : [],
  );
  return continued.length ? { stages: {}, continued } : { stages: {} };
}

/** Unknown stages or cargo must not disappear on a round trip through an older Leaf. */
export function readProjects(v: unknown): ProjectBook | null {
  if (!record(v) || !record(v.stages)) return null;
  const stages: ProjectBook["stages"] = {};
  for (const p of PROJECTS) {
    for (const s of p.stages) {
      const row = v.stages[s.key];
      if (row === undefined) break;
      if (row === null) {
        stages[s.key] = null;
        continue;
      }
      if (!record(row) || Object.keys(row).length !== s.flights.length) return null;
      const counts: Counts = {};
      for (const f of s.flights) {
        const n = row[f.rocket];
        if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > f.count) return null;
        counts[f.rocket] = n;
      }
      stages[s.key] = counts;
      break;
    }
  }
  if (Object.keys(stages).length !== Object.keys(v.stages).length) return null;
  if (v.continued === undefined) return { stages };
  if (!Array.isArray(v.continued) || !v.continued.every((id): id is string => typeof id === "string")) return null;
  return { stages, continued: v.continued };
}
