import { device, member } from "./live.ts";
import { ask, isRecord, put } from "./net.ts";
import { timedTask } from "./scope.ts";

export type Place = "town" | "camp" | "works" | "table" | "grove" | "country";

export interface CampOwner {
  id: string;
  name: string;
}

interface Spot {
  readonly place: Place;
  readonly camp: string | null;
}

export interface Present {
  id: string;
  name: string;
  place: Place;
  camp: CampOwner | null;
  rank: string | null;
  guest: boolean;
  live: boolean | null;
  since: number | null;
  acted: number | null;
}

export interface Resting {
  id: string;
  name: string;
  place: Place;
  camp: CampOwner | null;
  seen: number;
  guest: boolean;
}

export const EVERY = 30_000;

const PLACES: readonly Place[] = ["town", "camp", "works", "table", "grove", "country"];
export const isPlace = (v: unknown): v is Place => PLACES.some((p) => p === v);

function campOf(row: Record<string, unknown>): CampOwner | null {
  const { place, camp_owner: id, camp_owner_name: name } = row;
  return place === "camp" && typeof id === "string" && id !== "" && typeof name === "string" && name !== ""
    ? { id, name }
    : null;
}

export function readPresent(v: unknown): Present[] {
  if (!isRecord(v) || !Array.isArray(v.present)) return [];
  const out: Present[] = [];
  for (const p of v.present) {
    if (!isRecord(p) || typeof p.id !== "string" || typeof p.username !== "string" || !isPlace(p.place)) continue;
    const since = typeof p.since === "string" ? Date.parse(p.since) : NaN;
    const acted = typeof p.acted_at === "string" ? Date.parse(p.acted_at) : NaN;
    out.push({
      id: p.id,
      name: p.username,
      place: p.place,
      camp: campOf(p),
      rank: typeof p.rank === "string" ? p.rank : null,
      guest: p.guest === true,
      live: typeof p.live === "boolean" ? p.live : null,
      since: Number.isFinite(since) ? since : null,
      acted: Number.isFinite(acted) ? acted : null,
    });
  }
  return out;
}

export function readResting(v: unknown, list: "resting" | "gone" = "resting"): Resting[] {
  const rows = isRecord(v) ? v[list] : null;
  if (!Array.isArray(rows)) return [];
  const out: Resting[] = [];
  for (const r of rows) {
    if (!isRecord(r) || typeof r.id !== "string" || typeof r.username !== "string" || !isPlace(r.place)) continue;
    const seen = typeof r.seen_at === "string" ? Date.parse(r.seen_at) : NaN;
    if (!Number.isFinite(seen)) continue;
    out.push({ id: r.id, name: r.username, place: r.place, camp: campOf(r), seen, guest: r.guest === true });
  }
  return out;
}

let at: Spot | null = null;
let staying: boolean | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const ears = new Set<(present: readonly Present[], resting: readonly Resting[], gone: readonly Resting[]) => void>();
type Linked = { readonly is: "in"; readonly place: Place | null } | { readonly is: "out" } | { readonly is: "letGo" };
let linked: Linked = { is: "out" };
const roomed = (): Place | null => (linked.is === "in" ? linked.place : null);
let newest = -Infinity;

function heard(body: unknown): void {
  const made = isRecord(body) && typeof body.at === "string" ? Date.parse(body.at) : NaN;
  if (made < newest) return;
  if (Number.isFinite(made)) newest = made;
  const present = readPresent(body);
  const resting = readResting(body);
  const gone = readResting(body, "gone");
  for (const fn of ears) fn(present, resting, gone);
}

async function send(telling = false, asking = false): Promise<void> {
  if (at === null || !member() || linked.is === "letGo") return;
  const roomKeeps = at.place === roomed() && !telling;
  if (roomKeeps && !asking) return;
  const on = device();
  const a = roomKeeps
    ? await ask("/v1/game/presence")
    : await put("/v1/game/presence", {
        place: at.place,
        ...(at.camp === null ? {} : { camp_owner: at.camp }),
        ...(staying === null ? {} : { stay: staying }),
        ...(on === null ? {} : { device: on }),
      });
  if (a.status === 200) heard(a.body);
}

export function here(place: Place | null, camp: string | null = null): void {
  if (!member()) return;
  const to = place === null ? null : { place, camp: place === "camp" ? camp : null };
  const moved = to?.place !== at?.place || to?.camp !== at?.camp;
  at = to;
  timer ??= setInterval(
    timedTask("presence", () => void send()),
    EVERY,
  );
  if (moved && to !== null) void send(false, true);
}

export function stay(on: boolean): void {
  if (on === staying) return;
  staying = on;
  if (member() && at !== null) void send(true);
}

export function inRoom(kind: string | null): void {
  if (kind !== null) linked = { is: "in", place: isPlace(kind) ? kind : null };
  else if (linked.is === "in") linked = { is: "out" };
}

export function letGo(): void {
  linked = { is: "letGo" };
}

export function askAgain(): void {
  if (roomed() !== null && roomed() === at?.place) void send(false, true);
}

export function askNow(): Promise<void> {
  return send(false, true);
}

export function heardAbout(who: unknown): void {
  if (who === undefined) askAgain();
  else if (roomed() !== null && roomed() === at?.place) heard(who);
}

export function forgetPresence(): void {
  at = null;
  staying = null;
  linked = { is: "out" };
  newest = -Infinity;
  if (timer !== null) clearInterval(timer);
  timer = null;
}

export function hearPresent(
  fn: (present: readonly Present[], resting: readonly Resting[], gone: readonly Resting[]) => void,
): () => void {
  ears.add(fn);
  return () => ears.delete(fn);
}
