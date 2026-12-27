/**
 * The renderer as its own process, which Leaf starts beside itself (`apps/api/src/discord/videos.ts`) so drawing and
 * encoding never run on the game's thread. It reads one roll, picture or match's clip a line on stdin and
 * answers each on stdout, in order:
 * `{ "id", "file" }` naming the video or picture it wrote, or `{ "id", "error" }`.
 *
 * `LEAF_VIDEO_KEPT` is where clips are kept, `LEAF_VIDEO_SCRATCH` where its answers are written (Leaf reads and
 * deletes them), `LEAF_VIDEO_FONTS` where the game's fonts are, `LEAF_VIDEO_MOST` the most bytes of clips kept.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { readBanners, readNotes } from "@sequoia-leaf/pulls/wire.ts";

import { drawOffPage } from "./canvas.ts";
import { type Picture, readPicture } from "./critters.ts";
import { type FightAsk, readFight } from "./fight.ts";
import { type RatesPicture, readRates } from "./rates.ts";
import { makeRenderer, type Roll } from "./render.ts";

const env = (name: string, otherwise: string): string => process.env[name] ?? otherwise;
const root = join(import.meta.dir, "..", "..", "..", "..");

/**
 * Which drawings these are: the bundle Leaf runs (`render.js`) or, run from source, every file that draws. A clip
 * kept by other drawings is never shown.
 */
function artVersion(): string {
  const hash = createHash("sha256");
  if (Bun.main.endsWith(".js")) hash.update(readFileSync(Bun.main));
  else
    for (const dir of [
      "apps/town/src",
      "packages/kit/src",
      "packages/figures/src",
      "packages/town/src",
      "packages/raid/src",
      "packages/pulls/src",
    ])
      for (const file of readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).toSorted())
        if (file.endsWith(".ts") && !file.endsWith(".test.ts")) hash.update(readFileSync(join(root, dir, file)));
  return hash.digest("hex").slice(0, 16);
}

drawOffPage(process.env.LEAF_VIDEO_FONTS);
const scratch = env("LEAF_VIDEO_SCRATCH", "/tmp/leaf-videos");
const renderer = await makeRenderer({
  kept: env("LEAF_VIDEO_KEPT", join(root, "data", "videos")),
  scratch,
  art: artVersion(),
  most: Number(env("LEAF_VIDEO_MOST", String(1024 ** 3))),
});

type Asked =
  | { readonly id: string; readonly want: "video" | "still"; readonly roll: Roll }
  | { readonly id: string; readonly want: "picture"; readonly picture: Picture | RatesPicture }
  | { readonly id: string; readonly want: "fight"; readonly fight: FightAsk };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
/** What Leaf asks for, read as Leaf writes it (`apps/api/src/discord/videos.ts`). */
function readAsked(v: unknown): Asked | null {
  if (!isRecord(v) || typeof v.id !== "string") return null;
  if (v.want === "picture") {
    const picture = readPicture(v.picture) ?? readRates(v.picture);
    return picture === null ? null : { id: v.id, want: "picture", picture };
  }
  if (v.want === "fight") {
    const fight = readFight(v.fight);
    return fight === null ? null : { id: v.id, want: "fight", fight };
  }
  if (v.want !== "video" && v.want !== "still") return null;
  const roll = v.roll;
  if (!isRecord(roll) || typeof roll.at !== "number" || typeof roll.pool !== "string" || !Array.isArray(roll.people))
    return null;
  const notes = readNotes(roll.notes);
  const people = readBanners({ banners: roll.people });
  const skins: Record<string, string> = {};
  if (isRecord(roll.skins))
    for (const [id, png] of Object.entries(roll.skins)) if (typeof png === "string") skins[id] = png;
  return notes === null || people === null
    ? null
    : { id: v.id, want: v.want, roll: { at: roll.at, pool: roll.pool, people, skins, notes } };
}

const say = (answer: unknown): void => void process.stdout.write(`${JSON.stringify(answer)}\n`);
say({ ready: true });
for await (const line of console) {
  if (line.trim() === "") continue;
  let id = "";
  try {
    const asked = readAsked(JSON.parse(line));
    if (asked === null) throw new Error("Not a roll, a picture or a fight");
    id = asked.id;
    const bytes =
      asked.want === "picture"
        ? await renderer.picture(asked.picture)
        : asked.want === "fight"
          ? await renderer.fight(asked.fight)
          : asked.want === "video"
            ? await renderer.video(asked.roll)
            : await renderer.still(asked.roll);
    const file = join(scratch, `${id}.${asked.want === "video" || asked.want === "fight" ? "mp4" : "png"}`);
    await Bun.write(file, bytes);
    say({ id, file });
  } catch (e) {
    say({ id, error: e instanceof Error ? e.message : String(e) });
  }
}
