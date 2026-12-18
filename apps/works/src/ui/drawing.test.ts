import { expect, test } from "bun:test";

import * as F from "@sequoia-leaf/factory";
import { gearName } from "@sequoia-leaf/factory/field.ts";
import { bareLand } from "@sequoia-leaf/factory/test/land.ts";

import { S } from "../state.ts";
import { ownPace } from "./flow.ts";
import { printOf } from "./prints.ts";
import { tileRef } from "./refs.ts";
import { makerTile } from "./relations.ts";

test("the machine found from a drawing lists the order ahead of its usual job, without starting it", () => {
  const w = F.create({ land: bareLand(32, 22, [], [28, 18]), tier: 5, seed: 3 });
  const field = gearName("blunderbuss");
  const product = F.item(field);
  const rec = F.RECIPE[product];
  if (!rec) throw Error("No design");
  w.done.push(F.goal(field));
  F.reopen(w);
  S.world = w;
  for (const x of [8, 10]) expect(F.build(w, rec.by, x, 9, 0, Infinity).ok).toBe(true);
  w.lit.fill(1);
  w.powered = true;
  F.changed(w);
  const full = F.at(w, 8, 9),
    spare = F.at(w, 10, 9);
  F.put(w.holders, F.holderOf(w, full), F.item("plank"));
  const at = makerTile(w, product);
  expect(at).toBe(spare);
  S.brought = { tile: at, at: 0, card: true, drawing: product };
  const page = printOf(tileRef(at));
  if (page?.card !== "standing" || !page.flow) throw Error("No machine");
  expect(page.flow.out).toBe(product);
  expect(page.flow.parts.map((p) => [p.item, p.need, p.have, p.perMinute])).toEqual(
    rec.from.map((p, i) => [p, rec.need[i] ?? 1, 0, null]),
  );
  expect(ownPace([{ label: "Makes", value: "" }], page.flow)[0]).toMatchObject({ label: "One order" });
  expect(w.set[at]).toBe(F.NONE);
  expect(w.holders.count[F.holderOf(w, full)]).toBe(1);
  expect(F.setRecipe(w, 10, 9, product)).toBeNull();
  S.brought = null;
  const first = rec.from[0];
  if (first === undefined) throw Error("Missing material");
  F.put(w.holders, F.holderOf(w, at), first, rec.need[0]);
  expect(F.status(w, at)).toMatchObject({ trouble: false, missing: rec.from.slice(1) });
  expect(printOf(tileRef(at))).toMatchObject({ flow: { out: product, waiting: true } });
});
