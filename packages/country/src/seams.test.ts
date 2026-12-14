/**
 * Outposts' seams (`seams.ts`, the outpost rule's version 6): every outpost gate of the repository's world comes out with
 * its seam tiles, each reached from the house, at the richness of its road from the capital; the land record keeps them;
 * a gatherer on one finishes the load `SEAMS` names; and no home's land changes.
 */
import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import * as F from "@sequoia-leaf/factory";
import { must } from "@sequoia-leaf/factory/test/yards.ts";
import { readWorld, townWays } from "@sequoia-leaf/world";
import { readGrey } from "@sequoia-leaf/world/png";

import { homeRule, richAt } from "./rule.ts";
import { SEAMS_BY_HOUSE, seamsLaid } from "./seams.ts";
import { type HomeParts, landOr } from "./site.ts";
import { gateRule, gateSeams, type WorldGround, worldSiteGround } from "./world.ts";

const data = (f: string) => fileURLToPath(import.meta.resolve(`@sequoia-leaf/world/data/${f}`));
const world = readWorld(readFileSync(data("world.json"), "utf8"));
const ground: WorldGround = {
  size: world.size,
  ground: readGrey(readFileSync(data("ground.png"))).bytes,
  height: readGrey(readFileSync(data("height.png"))).bytes,
  sites: readGrey(readFileSync(data("sites.png"))).bytes,
};
const gates = world.sites.flatMap((site, place) => (site.kind === "outpost" ? [{ site, place }] : []));
/** The `k`th outpost gate. */
function gate(k: number): (typeof gates)[number] {
  const g = gates[k];
  if (g === undefined) throw new Error(`no gate ${k}`);
  return g;
}

/** An outpost gate's land as made now, or a failure saying why not. */
function made(gate: (typeof gates)[number]): HomeParts {
  const parts = landOr(worldSiteGround(ground, gate.site, gate.place), gateRule(world, gate.site));
  if ("refused" in parts) throw new Error(`site ${gate.site.id}: ${parts.refused}`);
  return parts;
}

describe("an outpost's seams", () => {
  it("on every outpost gate of the world: each thing's seam tiles all laid, each reached from the house, and every tile in the ground a seam", () => {
    expect(gates).toHaveLength(28);
    for (const gate of gates) {
      const at = gateSeams(world, gate.site);
      const parts = made(gate);
      const rich = parts.rich ?? new Uint8Array(parts.w * parts.h);
      const laid = seamsLaid(parts, parts.deposit, rich, parts.depot);
      const want = at.tiles.reduce((n, [, k]) => n + k, 0);
      expect([gate.site.id, laid.tiles, laid.reached]).toEqual([gate.site.id, Object.fromEntries(at.tiles), want]);
      // Four starter seams of each thing on the house's plot (a hill's two star crystal), every one within its power.
      const starters = at.tiles.reduce((n, [, k]) => n + Math.min(SEAMS_BY_HOUSE, k), 0);
      expect([gate.site.id, laid.starters, laid.powered]).toEqual([gate.site.id, starters, starters]);
      // No bed of ordinary tiles: every tile in the ground a seam of the gate's richness.
      let ordinary = 0;
      for (let i = 0; i < parts.w * parts.h; i++) {
        if ((parts.deposit[i] ?? F.NONE) === F.NONE) continue;
        if ((rich[i] ?? 0) > 0) expect(rich[i]).toBe(at.rich);
        else ordinary++;
      }
      expect([gate.site.id, ordinary]).toEqual([gate.site.id, 0]);
    }
  });

  it("is as rich as its gate's road from the capital's square: 20 up to 1,800 road tiles, 30 up to 2,300, 40 beyond", () => {
    expect([richAt(0), richAt(1800), richAt(1801), richAt(2300), richAt(2301), richAt(null)]).toEqual([
      20, 20, 30, 30, 40, 40,
    ]);
    const by = gates.map((g) => gateSeams(world, g.site).rich);
    expect([20, 30, 40].map((r) => by.filter((b) => b === r).length)).toEqual([6, 16, 6]);
    // The capital's four outposts hold stone and coal, as open country's.
    const capital = world.towns.findIndex((t) => t.kind === "capital");
    for (const { site } of gates) {
      const tiles = townWays(world, site.node)[capital] ?? null;
      expect(gateSeams(world, site).road).toEqual(tiles === null ? null : Math.round(tiles));
    }
    const theirs = gates.filter((g) => g.site.town === capital).map((g) => gateSeams(world, g.site));
    expect(theirs.map((t) => [t.kind, t.tiles])).toEqual(
      Array.from({ length: 4 }, () => [
        "metropolis",
        [
          ["stone", 16],
          ["coal", 16],
        ],
      ]),
    );
  });

  it("is kept by the land record: read back, the same richness tile by tile, and the record the same text again", () => {
    const parts = made(gate(12));
    const text = F.landText(parts);
    const land = F.landFromRecord(text, "seams");
    expect(land?.rich).toEqual(parts.rich);
    expect(text).toContain('"rich":');
    if (land === null || land.rich === undefined) throw new Error("the record does not read back");
    expect(F.landText({ ...parts, rich: land.rich })).toBe(text);
    // A land that says 1 for an ordinary tile (`Land.rich`) writes the same record: 1 is kept as none, and it reads back.
    const ones = Uint8Array.from(parts.rich ?? [], (r) => (r === 0 ? 1 : r));
    expect(F.landText({ ...parts, rich: ones })).toBe(text);
    expect(F.landFromRecord(F.landText({ ...parts, rich: ones }), "ones")?.rich).toEqual(parts.rich);
    // And one with no seam at all, every tile 1, writes no richness.
    expect(F.landText({ ...parts, rich: new Uint8Array(parts.w * parts.h).fill(1) })).not.toContain('"rich"');
  });

  it("an old record, made before seams, reads as a land with none and writes back byte for byte the same", () => {
    const dir = fileURLToPath(new URL("../../factory/review/golden/lands", import.meta.url));
    const name = "415129578089abee53d7b1993fd2a1b5a42c25df95234eea10ae5d8085997fbf.txt";
    const body = readFileSync(`${dir}/${name}`, "utf8");
    const land = F.landFromRecord(body, name);
    expect(land).not.toBeNull();
    expect(land?.rich).toBeUndefined();
    expect(createHash("sha256").update(body).digest("hex")).toBe(name.replace(".txt", ""));
    expect(body).not.toContain('"rich"');
    // A record whose richness is no seam's size is no record: a layer of 25 every tile, as no writer makes it.
    const parts = made(gate(0));
    const raw: unknown = JSON.parse(F.landText(parts));
    const run = [25];
    for (let v = parts.w * parts.h - 1; ; v = Math.floor(v / 0x80)) {
      run.push(v >= 0x80 ? (v % 0x80) | 0x80 : v);
      if (v < 0x80) break;
    }
    if (typeof raw !== "object" || raw === null) throw new Error("a record that is no object");
    const odd = JSON.stringify({ ...raw, rich: F.toBase64(Uint8Array.from(run)) });
    expect(F.landFromRecord(odd, "odd")).toBeNull();
  });

  it("a gatherer stood on a seam made by the house finishes the load SEAMS names for its thing and size", () => {
    const hill = gates.find((g) => gateSeams(world, g.site).kind === "hills") ?? gate(0);
    const at = gateSeams(world, hill.site);
    const text = F.landText(made(hill));
    const land = F.landFromRecord(text, "hill");
    if (land === null) throw new Error("the record does not read back");
    const y = F.create({ land, tier: F.TIERS.length, seed: 1 });
    y.done = [...F.ALL_GOALS];
    F.reopen(y);
    y.open = { ...y.open, depot: 10_000 };
    F.changed(y);
    // A crystal seam: both of a hill's lie by the house, within its power.
    const i = Array.from(land.deposit.keys()).find(
      (j) => land.deposit[j] === F.item("crystal") && (land.rich?.[j] ?? 0) > 0,
    );
    if (i === undefined) throw new Error("no crystal seam");
    const [x, z] = [i % land.w, Math.floor(i / land.w)];
    must(y, { do: "build", kind: "gatherer", x, y: z, dir: 0, grade: 4 });
    const r = F.holderOf(y, F.at(y, x, z));
    const load = F.item(F.SEAMS.loads.crystal[at.rich]);
    let finished = F.NONE;
    for (let t = 0; t < 20_000 && finished === F.NONE; t++) {
      F.step(y);
      finished = y.holders.out[r] ?? F.NONE;
    }
    expect(finished).toBe(load);
  });

  it("leaves every home's land as it was: the land of a new yard on every eighth home site of the world, hashed", () => {
    const hash = createHash("sha256");
    world.sites
      .filter((s) => s.kind === "home")
      .forEach((site, k) => {
        if (k % 8 !== 0) return;
        const parts = landOr(worldSiteGround(ground, site, world.sites.indexOf(site)), homeRule(null));
        hash.update(`${site.id}\n${"refused" in parts ? parts.refused : F.landText(parts)}\n`);
      });
    expect(hash.digest("hex")).toBe("0c649bfc112baa817b5a3ff1becddc5d8e422e0e9c30a8a24f9843e50e48d464");
  }, 60_000);
});
