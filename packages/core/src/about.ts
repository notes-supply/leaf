export type Row = Readonly<Record<string, string | number | boolean | null>> & { readonly id: string };

export interface Who {
  readonly at: string;
  readonly present: readonly Row[];
  readonly resting: readonly Row[];
  readonly gone: readonly Row[];
}

const ABOUT_LISTS = ["present", "resting", "gone"] as const;
type ListName = (typeof ABOUT_LISTS)[number];

interface ListChange {
  readonly drop?: readonly string[];
  readonly add?: readonly (readonly [number, Row])[];
  readonly put?: readonly Row[];
}

export interface AboutChange {
  readonly at: string;
  readonly lists: Partial<Readonly<Record<ListName, ListChange>>>;
}

const lostField = (before: Row, after: Row): boolean => Object.keys(before).some((key) => !Object.hasOwn(after, key));

function kept(before: readonly Row[], after: readonly Row[]): Map<number, number> {
  const was = new Map<string, { readonly i: number; readonly row: Row }>();
  for (const [i, row] of before.entries()) if (!was.has(row.id)) was.set(row.id, { i, row });
  const both: { readonly j: number; readonly i: number }[] = [];
  for (const [j, row] of after.entries()) {
    const there = was.get(row.id);
    if (there !== undefined && !lostField(there.row, row)) both.push({ j, i: there.i });
  }
  const ends: number[] = [];
  const back: number[] = [];
  const placeOf = (n: number | undefined): number => (n === undefined ? -1 : (both[n]?.i ?? -1));
  for (const [n, { i }] of both.entries()) {
    let low = placeOf(ends.at(-1)) < i ? ends.length : 0;
    let high = ends.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (placeOf(ends[mid]) < i) low = mid + 1;
      else high = mid;
    }
    back[n] = ends[low - 1] ?? -1;
    ends[low] = n;
  }
  const pairs = new Map<number, number>();
  for (let n = ends.at(-1) ?? -1; n >= 0; n = back[n] ?? -1) {
    const pair = both[n];
    if (pair) pairs.set(pair.j, pair.i);
  }
  return pairs;
}

function changedFields(before: Row, after: Row): Row | null {
  const fields = Object.entries(after).filter(([key, value]) => before[key] !== value);
  return fields.length === 0 ? null : { ...Object.fromEntries(fields), id: after.id };
}

export function listChange(before: readonly Row[], after: readonly Row[]): ListChange | undefined {
  const pairs = kept(before, after);
  const stays = new Set(pairs.values());
  const drop = before.filter((_, i) => !stays.has(i)).map((row) => row.id);
  const add: (readonly [number, Row])[] = [];
  const put: Row[] = [];
  for (const [j, row] of after.entries()) {
    const i = pairs.get(j);
    const was = i === undefined ? undefined : before[i];
    if (was === undefined) {
      add.push([j, row]);
      continue;
    }
    const fields = changedFields(was, row);
    if (fields !== null) put.push(fields);
  }
  if (drop.length === 0 && add.length === 0 && put.length === 0) return undefined;
  return {
    ...(drop.length > 0 ? { drop } : {}),
    ...(add.length > 0 ? { add } : {}),
    ...(put.length > 0 ? { put } : {}),
  };
}

export function aboutChange(before: Who, after: Who): AboutChange {
  const lists: Partial<Record<ListName, ListChange>> = {};
  for (const name of ABOUT_LISTS) {
    const change = listChange(before[name], after[name]);
    if (change) lists[name] = change;
  }
  return { at: after.at, lists };
}

export function applyList(before: readonly Row[], change: ListChange | undefined): Row[] | null {
  const ids = new Set(before.map((row) => row.id));
  if (ids.size !== before.length) return null;
  if (change === undefined) return [...before];
  const drop = new Set(change.drop ?? []);
  const put = new Map((change.put ?? []).map((row) => [row.id, row]));
  if ([...drop].some((id) => !ids.has(id))) return null;
  if ([...put.keys()].some((id) => !ids.has(id) || drop.has(id))) return null;
  const stayed: Row[] = [];
  for (const row of before) {
    const fields = put.get(row.id);
    if (drop.has(row.id)) ids.delete(row.id);
    else stayed.push(fields === undefined ? row : { ...row, ...fields });
  }
  return withAdded(stayed, change.add ?? [], ids);
}

function withAdded(stayed: readonly Row[], add: readonly (readonly [number, Row])[], ids: Set<string>): Row[] | null {
  const list: Row[] = [];
  let next = 0;
  for (const [at, row] of add) {
    if (!Number.isInteger(at) || at < list.length || ids.has(row.id)) return null;
    while (list.length < at) {
      const each = stayed[next++];
      if (each === undefined) return null;
      list.push(each);
    }
    list.push(row);
    ids.add(row.id);
  }
  return list.concat(stayed.slice(next));
}

export function applyAbout(before: Who, change: AboutChange): Who | null {
  const present = applyList(before.present, change.lists.present);
  const resting = applyList(before.resting, change.lists.resting);
  const gone = applyList(before.gone, change.lists.gone);
  return present && resting && gone ? { at: change.at, present, resting, gone } : null;
}

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const plain = (v: unknown): v is string | number | boolean | null =>
  v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

function readRow(v: unknown): Row | null {
  if (!record(v) || typeof v.id !== "string") return null;
  const fields: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(v)) {
    if (!plain(value)) return null;
    fields[key] = value;
  }
  return { ...fields, id: v.id };
}

function readRows(v: unknown): Row[] | null {
  if (!Array.isArray(v)) return null;
  const rows = v.map(readRow);
  if (!rows.every((row) => row !== null)) return null;
  const read = rows.filter((row) => row !== null);
  return new Set(read.map((row) => row.id)).size === read.length ? read : null;
}

export function readWho(v: unknown): Who | null {
  if (!record(v) || typeof v.at !== "string") return null;
  const present = readRows(v.present);
  const resting = readRows(v.resting);
  const gone = readRows(v.gone);
  return present && resting && gone ? { at: v.at, present, resting, gone } : null;
}

function readListChange(v: unknown): ListChange | null {
  if (!record(v)) return null;
  const drop = v.drop === undefined ? [] : v.drop;
  const put = v.put === undefined ? [] : readRows(v.put);
  const add = v.add === undefined ? [] : v.add;
  if (!Array.isArray(drop) || !drop.every((id) => typeof id === "string") || put === null) return null;
  if (!Array.isArray(add)) return null;
  const added: [number, Row][] = [];
  for (const each of add) {
    const row = Array.isArray(each) && each.length === 2 ? readRow(each[1]) : null;
    if (row === null || typeof each[0] !== "number") return null;
    added.push([each[0], row]);
  }
  return { drop: drop.filter((id) => typeof id === "string"), add: added, put };
}

export function readAboutChange(v: unknown): AboutChange | null {
  if (!record(v) || typeof v.at !== "string" || !record(v.lists)) return null;
  const lists: Partial<Record<ListName, ListChange>> = {};
  for (const name of ABOUT_LISTS) {
    const each = v.lists[name];
    if (each === undefined) continue;
    const change = readListChange(each);
    if (change === null) return null;
    lists[name] = change;
  }
  return { at: v.at, lists };
}
