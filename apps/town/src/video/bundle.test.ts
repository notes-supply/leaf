import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { NEXUS_OPENS } from "@sequoia-leaf/raid/content/releases.ts";
import { Canvas } from "skia-canvas";

const ROOT = join(import.meta.dir, "..", "..", "..", "..");
const dir = mkdtempSync(join(tmpdir(), "leaf-render-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function skin(colour: string): string {
  const c = new Canvas(64, 64);
  const g = c.getContext("2d");
  g.fillStyle = colour;
  g.fillRect(0, 0, 64, 64);
  return c.toBufferSync("png").toString("base64");
}

test("the renderer the image ships draws a person in their own skin, and nobody once they are taken off", async () => {
  const flags = /bun build apps\/town\/src\/video\/main\.ts ([\s\S]*?)\n {2}&&/.exec(
    readFileSync(join(ROOT, "Dockerfile"), "utf8"),
  );
  const args = (flags?.[1] ?? "")
    .replaceAll("\\", " ")
    .replaceAll("'", "")
    .replace("/app/render", dir)
    .trim()
    .split(/\s+/);
  expect(args).toContain(dir);
  const built = Bun.spawnSync(["bun", "build", "apps/town/src/video/main.ts", ...args], {
    cwd: ROOT,
    stdout: "ignore",
  });
  expect(built.exitCode).toBe(0);
  const who = { figure: "suit", id: "10000000-0000-4000-8000-000000000001", name: "Plainface" };
  const nexus = { id: "nexus", from: "", until: "", headliner: null, called: [] };
  const notes = [{ t: "pull", prize: "figure:suit", rarity: "Druid", have: 1, top: 3 }];
  const roll = (id: string, cast: object[], skins: Record<string, string>) =>
    JSON.stringify({
      id,
      want: "still",
      roll: { at: NEXUS_OPENS, pool: "nexus", people: [{ ...nexus, cast }], skins, notes },
    });
  const lines = [
    roll("red", [who], { [who.id]: skin("#c02020") }),
    roll("blue", [who], { [who.id]: skin("#2020c0") }),
    roll("nobody", [], {}),
  ];
  const run = Bun.spawn(["bun", join(dir, "main.js")], {
    cwd: dir,
    stdin: new Blob([`${lines.join("\n")}\n`]),
    stdout: "pipe",
    env: {
      ...process.env,
      LEAF_VIDEO_FONTS: join(ROOT, "packages/kit/src/fonts"),
      LEAF_VIDEO_KEPT: join(dir, "kept"),
      LEAF_VIDEO_SCRATCH: dir,
    },
  });
  const said = (await new Response(run.stdout).text())
    .trim()
    .split("\n")
    .map((line): unknown => JSON.parse(line));
  expect(said).toEqual([
    { ready: true },
    ...["red", "blue", "nobody"].map((id) => ({ id, file: join(dir, `${id}.png`) })),
  ]);
  const drawn = ["red", "blue", "nobody"].map((id) => Bun.hash(readFileSync(join(dir, `${id}.png`))));
  expect(new Set(drawn).size).toBe(3);
}, 30_000);
