/**
 * Isolate renderer work at four or sixteen pixels a tile in a disposable profiling build. A full frame before
 * and after the omissions gives the control. Never publish this build.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function stages(tree: string, detail: boolean, px: number): string[] {
  const skip = (file: string, name: string, call: string) => {
    const path = join(tree, "apps/works/src", file + ".ts");
    const text = readFileSync(path, "utf8");
    if (text.split(call).length !== 2) throw Error(`Expected one ${name} draw in ${file}`);
    const test = `!Reflect.get(window, "withoutStages")?.has("${name}")`;
    writeFileSync(path, text.replace(call, `if (${test}) ${call}`));
  };
  skip("country-behind", "ground", "if (ready) inWorld(p, corner, (_, cam, w, h) => v.draw(cam, w, h));");
  skip("country-behind", "sites", "joined.over(p, corner);");
  if (px === 16) {
    skip("scene", "floor", "floorLayer(f, hands, others, stills, live);");
    skip("scene", "standing", "standingLayer(f, others);");
    skip("scene", "dusk", "lamplight(g, f.dusk, W, H, lights, lit, S.t, corner.x, laid);");
    skip("scene", "marks", "marksLayer(f);");
    skip("scene", "border", "overYard(g, w, cx, cy, W, H, S.borders, plotAsked(w));");
    if (detail) {
      skip("view/country", "fill", "if (!this.complete) {");
      skip("scene", "own", "if (!deck) f.floor.prepare?.(view, hands);");
      skip("scene", "own", "f.floor.lay(view, hands);");
      skip("scene", "neighbours", "layNeighbours(\n    g,");
      skip("scene", "shades", "drawShades(g, f.art, (tree) => treeShows(tree, f.w), cx, cy, W, H);");
      skip("scene", "under", "standUnder(art, land, (n) => L.owned[n] !== true,");
      skip("scene", "trunks", "trunks();");
      skip("lamplight", "wash", "g.from(dusk, 0, 0, W, H, 0, 0);");
    }
    return omissionsFor(detail, px);
  }
  skip("country/marks", "band", "drawPass(gl, m.band, view, m.split.band);");
  skip("country/marks", "plain", "drawPass(gl, m.plain, view, m.split.plain);");
  skip("far", "tiles", "country.frame(g, { s: TILE * z, c, w: view[0], h: view[1] }, performance.now());");
  skip("far", "neighbours", "if (P >= 2 && near.length + neighbours.length > 0)");
  skip("far", "own", "g.from(onCard(g, plan, pic), 0, 0, pic.width, pic.height, dx, dy);");
  skip("scene", "dusk", "g.rect(0, 0, W, H, DUSK_COLOUR, (DUSK[3] ?? 0) * duskAt(TILE * z));");
  skip("scene", "marks", "drawPlanMarks(g, w, dx, dy);");
  skip("scene", "labels", "inFrame(() => drawCountryNames(g, at));");
  skip("scene", "traffic", "inFrame(() => drawCountryTop(g, at));");
  return omissionsFor(detail, px);
}

export function omissionsFor(detail: boolean, px: number): string[] {
  if (px === 16)
    return [
      "full",
      "ground",
      "sites",
      "floor",
      "standing",
      "dusk",
      "border",
      "marks",
      ...(detail ? ["fill", "own", "neighbours", "shades", "under", "trunks", "wash"] : []),
      "floor+standing+dusk",
      "again",
    ];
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
