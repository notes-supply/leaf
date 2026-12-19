import type { Front, Store } from "./kind.ts";
import * as locations from "./shops/list.ts";
export const PLACES = { ...locations };
export type { Store } from "./kind.ts";
const shops = Object.values(PLACES).toSorted((a, b) => a.address - b.address);
export const addresses = shops.filter((s) => !s.districts);
export const civic = addresses.filter((s) => s.green);
export const publications = new Map(
  shops.flatMap((s) =>
    s.rooms.flatMap((r) => r.furniture.flatMap(([kind]) => (kind.print ? [[kind.print.id, kind.print] as const] : []))),
  ),
);
export const regional = shops.filter((s) => s.districts);
export const shopsOf = (kind: string) => regional.filter((s) => !s.districts?.length || s.districts.includes(kind));
export const STORES = addresses.toSorted((a, b) => a.order - b.order).map((s) => s.id);
export const isStore = (v: unknown): v is Store => typeof v === "string" && Object.hasOwn(PLACES, v);
export const floorAt = (id: Store, n: number) => PLACES[id].rooms[n] ?? PLACES[id].rooms[0];
export const actorAt = (id: Store, n: number) => floorAt(id, n).person;
export const hostName = (id: Store, n: number) => actorAt(id, n).name;

export const workshop = {
  id: "garage",
  name: "West Gate Garage",
  site: [-41, 2, 6, 4],
  counter: [10, 10],
  host: "Winnie",
  look: {
    top: "#416661",
    trim: "#f5b95e",
    detail: "belt",
    style: "cap",
    sleeves: "short",
    hair: "#542a1f",
    light: "#a35d3b",
  },
} as const;
const walls = {
  terrace: {},
  cottage: { detached: true },
  mill: { industrial: true, wing: "right", roof: "tile" },
  tower: { tower: true, masonry: true, dial: true, antenna: true },
  [workshop.id]: { roof: "slate", bay: true },
} satisfies Record<string, Front>;
export type Use = Store | keyof typeof walls;
export const frontOf = (id: Use): Front => (isStore(id) ? PLACES[id].front : walls[id]);
export const uses: readonly Use[] = [
  ...STORES.filter((id) => !PLACES[id].green),
  ...(Object.keys(walls) as (keyof typeof walls)[]),
  ...regional.map((s) => s.id),
  ...civic.map((s) => s.id),
];
export const frontage = { row: "terrace", small: "cottage", tower: "tower", plant: "mill" } as const;
