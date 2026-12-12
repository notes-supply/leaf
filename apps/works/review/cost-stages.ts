/**
 * Isolate renderer work at four pixels a tile in a disposable profiling build. A full frame before
 * and after the omissions gives the control. Never publish this build.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function stages(tree: string, detail: boolean): string[] {
  const skip = (file: string, name: string, call: string) => {
    const path = join(tree, "apps/works/src", file + ".ts");
    const text = readFileSync(path, "utf8");
    if (text.split(call).length !== 2) throw Error(`Expected one ${name} draw in ${file}`);
    const test = `!Reflect.get(window, "withoutStages")?.has("${name}")`;
    writeFileSync(path, text.replace(call, `if (${test}) ${call}`));
  };
  skip("country-behind", "ground", "if (ready) inWorld(p, corner, (_, cam, w, h) => v.draw(cam, w, h));");
  skip("country-behind", "sites", "joined.over(p, corner);");
  skip("country/marks", "band", "drawPass(gl, m.band, view, m.split.band);");
  skip("country/marks", "plain", "drawPass(gl, m.plain, view, m.split.plain);");
  skip("far", "tiles", "country.frame(g, { s: TILE * z, c, w: view[0], h: view[1] }, performance.now());");
  skip("far", "neighbours", "if (P >= 2 && near.length + neighbours.length > 0)");
  skip("far", "own", "g.from(onCard(g, plan, pic), 0, 0, pic.width, pic.height, dx, dy);");
  skip("scene", "dusk", "g.rect(0, 0, W, H, DUSK_COLOUR, (DUSK[3] ?? 0) * duskAt(TILE * z));");
  skip("scene", "marks", "drawPlanMarks(g, w, dx, dy);");
  skip("scene", "labels", "inFrame(() => drawCountryNames(g, at));");
  skip("scene", "traffic", "inFrame(() => drawCountryTop(g, at));");
  return omissionsFor(detail);
}

export function omissionsFor(detail: boolean): string[] {
  return detail
    ? [
        "land",
        "land+neighbours",
        "land+own",
        "land+dusk",
        "land+marks",
        "land+labels",
        "land+traffic",
        "ground",
        "ground+band",
        "ground+plain",
        "land+again",
      ]
    : ["full", "ground", "sites", "tiles", "dusk", "land", "all", "again"];
}
