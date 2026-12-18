import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readGrey } from "../tools/png.ts";
import { fileText } from "./make.ts";
import { along, edgeLength, ESTATE_YARD, HEIGHT_STEP, SIZE, WIDTH, type WorldFile } from "./world.ts";

// The world as it opened on 2026-12-10 (main at 2210db88) and what the estates added to it. The world is live, so the
// estates only add: this proves it against the files as they opened, pinned here by their SHA-256 (or, with
// WORLD_WAS=<folder of those files>, against the files themselves).
const DATA = process.env.WORLD_DATA ?? join(import.meta.dir, "../data");
const WAS = process.env.WORLD_WAS;
/** How many of each the world had as it opened. */
const OPENED = { nodes: 414, edges: 434, sites: 188 } as const;
/** SHA-256 of what opened: world.json's text; sites.png's bytes; ground.png's and height.png's off the estates and their lanes. */
const PINNED = {
  world: "122a374c14835e0cf0db794c3da67943eebed2bfd2638b501114f3598c6efe3f",
  sites: "802d66c6f9665bff53b113d900e859717143ec8a5fb51088775b32a8553d9c9d",
  ground: "297bbb470a18e618f40ceef0f4607e7937b9e09ba63e42fdcf65886533ea624c",
  height: "c0e72cb20eb16dd7ebc4b2ca36545450618225319030733428baaf38216fd07b",
} as const;

const sha = (b: Uint8Array | string): string => createHash("sha256").update(b).digest("hex");
const file: WorldFile = JSON.parse(readFileSync(join(DATA, "world.json"), "utf8"));
const grey = (folder: string, f: string): Uint8Array => readGrey(readFileSync(join(folder, f))).bytes;
const [sites, ground, height] = ["sites.png", "ground.png", "height.png"].map((f) => grey(DATA, f));
const Q = SIZE / HEIGHT_STEP;
const added = file.sites.slice(OPENED.sites);

/** The tiles the estates and their lanes may change: an estate's own, and a lane's verge (2.5 tiles about its line). */
const touched = (() => {
  const on = new Uint8Array(SIZE * SIZE);
  for (let t = 0; t < on.length; t++) if ((sites?.[t] ?? 0) > OPENED.sites) on[t] = 1;
  const r = WIDTH.lane / 2 + 1.5;
  for (const e of file.edges.slice(OPENED.edges))
    for (let d = 0, l = edgeLength(e); d <= l; d += 0.25) {
      const p = along(e, d);
      for (let y = Math.floor(p.y - r); y <= p.y + r; y++)
        for (let x = Math.floor(p.x - r); x <= p.x + r; x++)
          if (Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) < r) on[y * SIZE + x] = 1;
    }
  return on;
})();
/** The height texels an estate levels: those whose middles lie on it. */
const levelled = Uint8Array.from({ length: Q * Q }, (_, k) => {
  const [i, j] = [k % Q, Math.floor(k / Q)];
  return (sites?.[(j * HEIGHT_STEP + 2) * SIZE + i * HEIGHT_STEP + 2] ?? 0) > OPENED.sites ? 1 : 0;
});
const off = (bytes: Uint8Array | undefined, mask: Uint8Array): Uint8Array =>
  Uint8Array.from(bytes ?? [], (b, t) => (mask[t] === 1 ? 0 : b));

/** What opened, read back from the files now: the estates and what they added taken out again. */
const opened = {
  world: fileText({
    ...file,
    // Use the capital's opening name for the byte comparison. Every other town field stays pinned.
    towns: file.towns.map((t) => (t.id === 0 && t.name === "Guild City" ? { ...t, name: "Guild Town" } : t)),
    nodes: file.nodes.slice(0, OPENED.nodes),
    edges: file.edges.slice(0, OPENED.edges),
    sites: file.sites.slice(0, OPENED.sites),
  }),
  sites: Uint8Array.from(sites ?? [], (o) => (o > OPENED.sites ? 0 : o)),
  ground: off(ground, touched),
  height: off(height, levelled),
};

describe("the estates added to the live world", () => {
  it("change nothing that opened: world.json's lines, sites.png's sites, and the ground and heights off the estates and their lanes", () => {
    expect(file.towns.find((t) => t.id === 0)?.name).toBe("Guild City");
    const now = {
      world: sha(opened.world),
      sites: sha(opened.sites),
      ground: sha(opened.ground),
      height: sha(opened.height),
    };
    if (WAS !== undefined) {
      const was = {
        world: sha(readFileSync(join(WAS, "world.json"), "utf8")),
        sites: sha(grey(WAS, "sites.png")),
        ground: sha(off(grey(WAS, "ground.png"), touched)),
        height: sha(off(grey(WAS, "height.png"), levelled)),
      };
      expect(now).toEqual(was);
    }
    expect(now).toEqual(PINNED);
  });

  it("are new home sites after the old, each holding the whole guild land, on land no site had", () => {
    expect(added.length).toBeGreaterThanOrEqual(12);
    added.forEach((s, k) => {
      expect(s.id).toBe(OPENED.sites + k);
      expect(s.kind).toBe("home");
      expect(s.node).toBeGreaterThanOrEqual(OPENED.nodes);
      expect(s.yard.w >= ESTATE_YARD.w && s.yard.h >= ESTATE_YARD.h).toBe(true);
    });
    // Each new lane runs from a node that was there to a new estate's gate.
    for (const e of file.edges.slice(OPENED.edges)) {
      expect(e.kind).toBe("lane");
      expect(e.a).toBeLessThan(OPENED.nodes);
      expect(added.some((s) => s.node === e.b)).toBe(true);
    }
  });
});
