import type { Arm, Fit, Layer, Protection, Slot, Step, Vehicle } from "./kind.ts";
import * as goods from "./list.ts";
import * as positions from "./slots/list.ts";

export const patterns = { ...goods };
export const mounts = { ...positions };
export type { Arm, Slot, Shot, Inks, Vehicle, Motion as Chassis } from "./kind.ts";
export type Product = keyof typeof patterns;
export type Good = (typeof patterns)[Product];
type Wearable = Extract<Good, { slot: Slot }>;
export type Piece = Wearable["id"];
export type VehicleId = Extract<Good, { vehicle: Vehicle }>["id"];
export const designs = Object.values(patterns).toSorted((a, b) => a.order - b.order);
export const products = designs.map((p) => p.id);
export const pieces = designs.flatMap((p) => ("slot" in p ? [p.id] : []));
export const vehicles = designs.flatMap((p) => ("vehicle" in p ? [p.id] : []));
export function unmarkedModel(): VehicleId {
  const match = vehicles.find((id) => patterns[id].vehicle.unmarked);
  if (!match) throw Error("No design for unmarked keys");
  return match;
}
export const isPiece = (id: unknown): id is Piece =>
  typeof id === "string" && Object.hasOwn(patterns, id) && "slot" in patterns[id as Product];
export const isVehicle = (id: unknown): id is VehicleId => vehicles.some((key) => key === id);
export const slotOf = (p: Piece) => patterns[p].slot;
export type GearName = `field${Product}`;
export const gearName = (id: Product): GearName => `field${id}`;
/** The same typed names index goods, recipes and the belt art. */
export function gearTable<T>(of: (id: Product) => T): Record<GearName, T> {
  const values: Partial<Record<GearName, T>> = {};
  for (const id of products) values[gearName(id)] = of(id);
  return values as Record<GearName, T>;
}

type Position = (typeof mounts)[Slot];
export type Outfit = { readonly [K in Slot]: (typeof mounts)[K]["empty"] | Extract<Wearable, { slot: K }>["id"] };
export type Worn = Outfit[Slot];
export const slots = Object.values(mounts).toSorted((a, b) => a.order - b.order);
const first = slots[0];
if (!first) throw Error("No equipment slots");
export const firstSlot = first.id;
const plain = Object.fromEntries(slots.map((s) => [s.id, s.empty])) as Outfit;
export const unarmed = (): Outfit => ({ ...plain });
export function isOutfit(v: unknown): v is Outfit {
  if (!v || typeof v !== "object") return false;
  return slots.every((s) => {
    const id: unknown = Reflect.get(v, s.id);
    return id === s.empty || (isPiece(id) && slotOf(id) === s.id);
  });
}

type HasArm = { fit: { weapon: Arm } };
export type Weapon = Extract<Wearable, HasArm>["id"] | Extract<Position, HasArm>["empty"];
const kit = new Map<Worn, Fit>();
for (const s of slots) kit.set(s.empty, s.fit);
for (const p of pieces) kit.set(p, patterns[p].fit);
export function fitOf(id: Worn): Fit {
  const effects = kit.get(id);
  if (!effects) throw Error("No equipment registered for " + id);
  return effects;
}
export const isWeapon = (id: unknown): id is Weapon => typeof id === "string" && !!kit.get(id as Worn)?.weapon;
export const arms = Object.fromEntries([...kit].flatMap(([k, v]) => (v.weapon ? [[k, v.weapon]] : []))) as Record<
  Weapon,
  Arm
>;

interface Equipped {
  attack: Weapon;
  stats: Protection & Step;
  layers: Layer[];
  appearance: string;
}
const fitted = new WeakMap<Outfit, Equipped>();
/** A change of equipment replaces the outfit. Keep the composed effects with
 * that outfit for the rest of the walk, including its animation frames. */
export function dressed(outfit: Outfit): Equipped {
  const cached = fitted.get(outfit);
  if (cached) return cached;
  let attack: Weapon | undefined, protection: Protection | undefined, step: Step | undefined;
  const layers: Layer[] = [];
  const changes: NonNullable<Fit["adjust"]>[] = [];
  let appearance = "";
  for (const slot of slots) {
    const id = outfit[slot.id],
      f = fitOf(id);
    if (isWeapon(id)) attack = id;
    if (f.lining) protection = f.lining;
    if (f.step) step = f.step;
    if (f.adjust) changes.push(f.adjust);
    if (f.layer) {
      layers.push(f.layer);
      appearance += "/" + id;
    }
  }
  if (!attack || !protection || !step) throw Error("Incomplete starting equipment");
  const stats = { ...protection, ...step };
  for (const change of changes) change(stats);
  const ready = { attack, stats, layers, appearance };
  fitted.set(outfit, ready);
  return ready;
}
