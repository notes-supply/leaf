import type { Wants } from "./content/items.ts";
import type { LaunchKind } from "./content/rockets.ts";

export const RETIRED_RESEARCH: Readonly<Record<string, Wants>> = {
  cleanground: { spark: 20_000, brass: 8_000 },
  cleanerground: { star: 30_000, spark: 20_000 },
};

const FIRST_EQUIPMENT = 102;
const equipment: Readonly<Record<string, { cost: Wants; from: Wants }>> = {
  fieldmallet: { cost: { plank: 4 }, from: { plank: 2, ingot: 1 } },
  fieldhook: { cost: { gear: 6 }, from: { tool: 1, brick: 1 } },
  fieldpike: { cost: { timber: 65 }, from: { lantern: 1, pole: 1 } },
  fieldhammer: { cost: { spark: 500 }, from: { coil: 1, tool: 2 } },
  fieldcanvas: { cost: { plank: 4 }, from: { plank: 1, brick: 2 } },
  fieldshell: { cost: { gear: 7 }, from: { frame: 1, brick: 2 } },
  fieldsilk: { cost: { timber: 55 }, from: { oil: 1, hamper: 1 } },
  fieldmantle: { cost: { brass: 180 }, from: { clock: 1, brass: 1 } },
  fieldwork: { cost: { plank: 5 }, from: { plank: 1, ingot: 2 } },
  fieldreed: { cost: { gear: 5 }, from: { tool: 1, plank: 2 } },
  fieldspur: { cost: { spark: 500 }, from: { coil: 2, gear: 1 } },
  fieldspring: { cost: { brass: 155 }, from: { clock: 1, tool: 1 } },
  fieldsling: { cost: { plank: 4 }, from: { plank: 1, stone: 2 } },
  fieldbow: { cost: { gear: 8 }, from: { frame: 1, plank: 2 } },
  fieldblunderbuss: { cost: { shell: 9 }, from: { shell: 2, ingot: 2 } },
  fieldpistol: { cost: { timber: 75 }, from: { ingot: 1, oil: 1, tool: 1 } },
  fieldrifle: { cost: { brass: 225 }, from: { spyglass: 1, gear: 2 } },
  fieldarc: { cost: { spark: 500 }, from: { wire: 2, coil: 1, pipe: 1 } },
  fieldpitchgun: { cost: { spark: 1750 }, from: { varnish: 1, pipe: 1, firework: 1 } },
  fieldprism: { cost: { star: 3700 }, from: { lattice: 1, clock: 1 } },
  fieldplasma: { cost: { star: 7200 }, from: { cell: 2, hull: 1, bulb: 1 } },
  fieldrail: { cost: { steelfolio: 9700 }, from: { girder: 1, coil: 2, cable: 1 } },
  fieldnova: { cost: { steelfolio: 14200 }, from: { steelhull: 1, dish: 1, fuel: 1 } },
  fieldsabre: { cost: { steelfolio: 13900 }, from: { steelhull: 1, lattice: 2 } },
  fieldglaze: { cost: { shell: 8 }, from: { shell: 2, frame: 1 } },
  fieldmesh: { cost: { spark: 500 }, from: { wire: 2, shell: 1 } },
  fieldoilskin: { cost: { spark: 1370 }, from: { varnish: 2, hamper: 1 } },
  fieldmirror: { cost: { star: 2900 }, from: { lattice: 1, glass: 2 } },
  fieldflight: { cost: { star: 6350 }, from: { hull: 1, cell: 1 } },
  fieldplate: { cost: { steelfolio: 8100 }, from: { steel: 2, cable: 1 } },
  fieldhalo: { cost: { steelfolio: 10900 }, from: { steelhull: 1, cell: 2 } },
  fieldclogs: { cost: { shell: 7 }, from: { hamper: 1, frame: 1 } },
  fieldskates: { cost: { timber: 60 }, from: { lantern: 1, gear: 2 } },
  fieldgrips: { cost: { spark: 1250 }, from: { tarmac: 1, tool: 1 } },
  fieldskip: { cost: { star: 3350 }, from: { lattice: 1, sleeper: 1 } },
  fieldjets: { cost: { star: 5300 }, from: { fuel: 1, cell: 1 } },
  fieldpiston: { cost: { steelfolio: 7750 }, from: { steel: 2, pipe: 1 } },
  fieldphase: { cost: { steelfolio: 11300 }, from: { steelhull: 1, dish: 1 } },
  fieldbuggy: { cost: { star: 4800 }, from: { engine: 2, lattice: 1, sleeper: 2 } },
  fieldpouch: { cost: { gear: 5 }, from: { plank: 2, tool: 1 } },
  fieldbalancer: { cost: { brass: 165 }, from: { clock: 1, gear: 2 } },
  fieldquench: { cost: { spark: 1580 }, from: { pipe: 1, varnish: 1 } },
  fieldthruster: { cost: { star: 6100 }, from: { fuel: 1, hull: 1 } },
  fieldaegis: { cost: { steelfolio: 12100 }, from: { lattice: 1, steelhull: 1 } },
  fieldrunner: { cost: { steelfolio: 9200 }, from: { steel: 2, cell: 1, cable: 1 } },
};
const pastEquipment = FIRST_EQUIPMENT + Object.keys(equipment).length;
export const retiredItem = (n: number): boolean => n >= FIRST_EQUIPMENT && n < pastEquipment;
export const retiredGood = (name: string): boolean => Object.hasOwn(equipment, name);

export const RETIRED_TRACK: { readonly id: string; readonly fed: LaunchKind } = { id: "roots", fed: "heavy" };

export const isRetired = (id: unknown): id is string =>
  typeof id === "string" && (Object.hasOwn(RETIRED_RESEARCH, id) || retiredGood(id));

type Goods = Readonly<Record<string, number>>;
export interface Retired {
  readonly done: readonly string[];
  readonly got: Readonly<Record<string, Goods>>;
  readonly depot?: Goods;
  readonly owed: number;
}
export const NO_RETIRED: Retired = { done: [], got: {}, owed: 0 };
export const anyRetired = (r: Retired): boolean => r.done.length > 0 || Object.keys(r.got).length > 0 || !!r.depot;
export const equipmentStudies = (r: Retired): number =>
  r.done.filter(retiredGood).length + Object.keys(r.got).filter(retiredGood).length;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const positive = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

export function retiredOf(raw: Rec, worth: (name: string) => number): Retired {
  const done = [...new Set<string>(Array.isArray(raw.done) ? raw.done.filter(isRetired) : [])];
  const got: Record<string, Goods> = {};
  if (isRec(raw.got)) {
    for (const [id, given] of Object.entries(raw.got)) {
      if (!isRetired(id) || done.includes(id) || !isRec(given)) continue;
      const counts: Record<string, number> = {};
      for (const [name, n] of Object.entries(given)) if (positive(n) && n <= 1e9 && worth(name) > 0) counts[name] = n;
      if (Object.keys(counts).length) got[id] = counts;
    }
  }
  const depot: Record<string, number> = {};
  if (isRec(raw.depot))
    for (const [name, count] of Object.entries(raw.depot))
      if (retiredGood(name) && positive(count)) depot[name] = count;
  const named = { done, got, ...(Object.keys(depot).length ? { depot } : {}) };
  if (!done.length && !Object.keys(got).length && !named.depot) return NO_RETIRED;
  return { ...named, owed: retiredGoods(named).reduce((s, [name, n]) => s + n * worth(name), 0) };
}

const materials = (goods: Wants, count = 1): [string, number][] =>
  Object.entries(goods).map(([name, n]) => [name, count * (n ?? 0)]);

export const retiredGoods = (r: Omit<Retired, "owed">): [string, number][] => [
  ...r.done.flatMap((id) => materials(RETIRED_RESEARCH[id] ?? equipment[id]?.cost ?? {})),
  ...Object.values(r.got).flatMap((given) => Object.entries(given)),
  ...Object.entries(r.depot ?? {}).flatMap(([id, n]) => materials(equipment[id]?.from ?? {}, n)),
];

export function toldKept(done: unknown, told: number): number {
  const before = Array.isArray(done) ? done.slice(0, told) : [];
  return told - before.filter(isRetired).length;
}
