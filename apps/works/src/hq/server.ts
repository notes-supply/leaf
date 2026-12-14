/** The page keeps only the last building Leaf returned. It never writes a room
 * to browser storage. At the same revision Leaf can send an empty reply. */
import {
  type Colleague,
  type CompanyKey,
  type CompanyOrder,
  DAMAGE,
  DECOR,
  DOORS,
  type Fitting,
  FIXTURES,
  FLOORS,
  type Headquarters,
  LIMITS,
  type OfficeOrder,
  type Room,
  ROOMS,
  SEALS,
  validSize,
  type Visit,
  WALLS,
} from "@sequoia-leaf/core/interiors.ts";
import { readPlayerName } from "@sequoia-leaf/kit/name.ts";
import { type Answer, ask, isRecord } from "@sequoia-leaf/kit/net.ts";

import { refreshClaims } from "../country/claims.ts";

const address = "/v1/game/world/companies";
const listed = (a: readonly string[], v: unknown) => typeof v === "string" && a.includes(v);
const number = (v: unknown) => typeof v === "number" && Number.isSafeInteger(v);

function fitting(v: unknown): v is Fitting {
  return (
    isRecord(v) &&
    listed(DECOR, v.kind) &&
    number(v.x) &&
    number(v.y) &&
    typeof v.turned === "boolean" &&
    typeof v.on === "boolean"
  );
}

function opening(v: unknown) {
  return isRecord(v) && number(v.x) && number(v.y) && number(v.span);
}
function room(v: unknown, i: number): v is Room {
  return (
    isRecord(v) &&
    listed(ROOMS, v.kind) &&
    (v.mounts === undefined ||
      (Array.isArray(v.mounts) &&
        v.mounts.every((m: unknown) => isRecord(m) && listed(FIXTURES, m.kind) && number(m.x)))) &&
    (v.mosaic === undefined ||
      (Array.isArray(v.mosaic) &&
        v.mosaic.every(
          (line: unknown) => Array.isArray(line) && line.every((t: unknown) => t === null || listed(FLOORS, t)),
        ))) &&
    (v.name === undefined || typeof v.name === "string") &&
    listed(DOORS, v.door) &&
    listed(FLOORS, v.floor) &&
    listed(WALLS, v.wall) &&
    (v.seal === undefined || listed(SEALS, v.seal)) &&
    isRecord(v.plot) &&
    number(v.plot.x) &&
    number(v.plot.y) &&
    number(v.plot.level) &&
    typeof v.plot.w === "number" &&
    typeof v.plot.h === "number" &&
    validSize({ w: v.plot.w, h: v.plot.h }) &&
    opening(v.entry) &&
    typeof v.shut === "boolean" &&
    typeof v.parent === "number" &&
    Number.isSafeInteger(v.parent) &&
    (i === 0 ? v.parent === -1 : v.parent >= 0 && v.parent < i) &&
    Array.isArray(v.items) &&
    v.items.every(fitting) &&
    Array.isArray(v.damage) &&
    v.damage.every((f: unknown) => listed(DAMAGE, f))
  );
}

export function building(v: unknown): v is Headquarters {
  return (
    isRecord(v) &&
    number(v.id) &&
    number(v.rev) &&
    typeof v.founder === "string" &&
    (v.personal === undefined ||
      (isRecord(v.personal) &&
        number(v.personal.tier) &&
        Array.isArray(v.personal.offices) &&
        v.personal.offices.every(number))) &&
    isRecord(v.building) &&
    Array.isArray(v.building.rooms) &&
    v.building.rooms.length > 0 &&
    v.building.rooms.length <= LIMITS.rooms &&
    v.building.rooms.every(room) &&
    (v.building.stored === undefined ||
      (Array.isArray(v.building.stored) &&
        v.building.stored.length <= LIMITS.stored &&
        v.building.stored.every((r: unknown) => room(r, 0)))) &&
    (v.building.links === undefined ||
      (Array.isArray(v.building.links) &&
        v.building.links.every((l: unknown) => isRecord(l) && number(l.a) && number(l.b) && opening(l.entry)))) &&
    Array.isArray(v.roster) &&
    v.roster.every((p: unknown) => isRecord(p) && typeof p.player === "string" && typeof p.joined === "boolean")
  );
}

function key(v: unknown): v is CompanyKey {
  return (
    isRecord(v) && number(v.id) && typeof v.founder === "string" && listed(["founder", "employee", "invited"], v.role)
  );
}

export async function keys(): Promise<CompanyKey[] | null> {
  const { status, body } = await ask(address);
  return status === 200 && isRecord(body) && Array.isArray(body.companies) && body.companies.every(key)
    ? body.companies
    : null;
}

export type Reply = { hq: Headquarters | null; here?: readonly Colleague[] } | { code: string; message: string };

function colleague(v: unknown): v is Colleague {
  return isRecord(v) && typeof v.player === "string" && number(v.room) && number(v.x) && number(v.y);
}

export async function together(id: number, rev: number, spot: Visit): Promise<Reply> {
  const result = await ask(address + "/" + id + "/visit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rev, ...spot }),
  });
  const reply = answer(result);
  const { body } = result;
  if ("hq" in reply && isRecord(body) && Array.isArray(body.here) && body.here.every(colleague))
    return { ...reply, here: body.here };
  return reply;
}

function answer({ status, body }: Answer): Reply {
  if (isRecord(body)) {
    if (status === 200 && (body.hq === null || building(body.hq))) return { hq: body.hq };
    if (typeof body.code === "string" && typeof body.message === "string")
      return { code: body.code, message: body.message };
  }
  return { code: "offline", message: "Can’t reach headquarters. Check your connection." };
}

export async function open(id: number, rev = 0) {
  return answer(await ask(address + "/" + id + "?differs=" + rev));
}

export async function onPlot(order: OfficeOrder) {
  return post("/v1/game/world/office", order);
}

export async function send(order: CompanyOrder) {
  return post(address, order);
}

async function post(url: string, order: CompanyOrder | OfficeOrder) {
  return answer(
    await ask(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(order),
    }),
  );
}

export interface Neighbour {
  readonly player: string;
  readonly name: string;
  readonly site: number;
}
export async function neighbours(): Promise<Neighbour[] | null> {
  const body = await refreshClaims();
  if (!isRecord(body) || !Array.isArray(body.claims)) return null;
  const seen = new Set<string>();
  const people: Neighbour[] = [];
  for (const entry of body.claims) {
    if (
      !isRecord(entry) ||
      typeof entry.player !== "string" ||
      seen.has(entry.player) ||
      typeof entry.site !== "number"
    )
      continue;
    seen.add(entry.player);
    people.push({ player: entry.player, site: entry.site, name: readPlayerName(entry).name ?? "Site " + entry.site });
  }
  return people.toSorted((a, b) => a.name.localeCompare(b.name));
}
