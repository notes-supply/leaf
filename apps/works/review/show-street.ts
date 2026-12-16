// bun apps/works/review/show-street.ts <offline.html>
import { readFileSync } from "node:fs";

import { SIZE } from "@sequoia-leaf/world";
import { buildCity, REDWOOD } from "@sequoia-leaf/world/city";
import { readGrey } from "@sequoia-leaf/world/png";
const get = (name: string) =>
  readGrey(readFileSync(new URL(`../../../packages/world/data/${name}.png`, import.meta.url))).bytes;
const ground = get("ground"),
  sites = get("sites");
const lots = Array.from(buildCity(ground, sites));
const side = 1568,
  x = REDWOOD.x - 955,
  y = REDWOOD.y - 747;
const packed: number[] = [];
let n = 0,
  last = 0;
for (let v = y; v < y + side; v++)
  for (let u = x; u < x + side; u++) {
    const i = u + v * SIZE,
      b = ground[i] ?? 0;
    const k = sites[i] ? 255 : b === 208 || (b >= 224 && (b & 15) === 3) ? b : b & 15;
    if ((k !== last || n === 255) && n) {
      packed.push(n, last);
      n = 0;
    }
    last = k;
    n++;
  }
packed.push(n, last);
const survey = {
  x,
  y,
  side,
  lots,
  start: process.argv[3],
  floor: Number(process.argv[4]) || 0,
  stage: Number(process.argv[5]) || 0,
  ground: Buffer.from(packed).toString("base64"),
};
const dest = process.argv[2];
if (!dest) throw new Error("Pass an .html path");
const built = await Bun.build({
  entrypoints: [import.meta.dir + "/city-walk.ts"],
  minify: true,
  target: "browser",
  format: "iife",
});
if (!built.success || !built.outputs[0]) throw new Error(built.logs.map((m) => m.message).join("\n"));
const kit = readFileSync(import.meta.dir + "/../../../packages/kit/src/kit.css", "utf8").match(
  /:root\s*\{[^}]+\}/,
)?.[0];
if (!kit) throw new Error("Missing kit styles");
const style = readFileSync(import.meta.dir + "/../src/city/walk.css", "utf8");
const font = readFileSync(import.meta.dir + "/../../../packages/kit/src/fonts/minecraft-regular.woff2").toString(
  "base64",
);
await Bun.write(
  dest,
  `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Minecraft;src:url(data:font/woff2;base64,${font})}
${kit}
${style}
main{position:relative;overflow:hidden;border-radius:var(--radius);height:584px}
canvas{display:block;width:100%;height:100%;image-rendering:pixelated}
footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;font-size:13px;gap:12px;padding-top:10px;color:var(--muted-foreground);line-height:1.55}
footer nav{display:flex;gap:6px;flex-wrap:wrap}footer select,footer button{font:inherit;color:var(--foreground);background:var(--secondary);border:1px solid var(--border);border-radius:var(--radius);padding:5px 9px;white-space:nowrap;cursor:pointer}
</style><main><canvas></canvas></main><footer><span>WASD or tap to walk. E to interact.</span><nav><select aria-label="Building era" id="age"><option value="0">Timber</option><option value="1">Brick</option><option value="2">Electric</option><option value="3">Star</option></select><button id="return">West Gate</button><button id="inn">Guest room</button><button id="garden">Glasshouse</button><button id="clock">Clockworks</button></nav></footer>
<script>const survey=${JSON.stringify(survey)};${await built.outputs[0].text()}</script>`,
);
