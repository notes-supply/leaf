import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { TRAIL } from "@sequoia-leaf/town/map/map.ts";

import { button, centre } from "../../../packages/kit/tools/journey.ts";

const before = (line: string, name: string): [string, string] => [line, `performance.mark("${name}"); ${line}`];
const after = (line: string, name: string): [string, string] => [line, `${line} performance.mark("${name}");`];

export function markEntry(tree: string, rtt: number, discord = false, behind = false): void {
  const probe = (file: string, edits: [string, string][]) => {
    const path = join(tree, "apps/works/src", file);
    let source = readFileSync(path, "utf8");
    for (const [at, text] of edits) {
      if (source.split(at).length !== 2) throw Error(`Cannot time ${file} at ${at}`);
      source = source.replace(at, text);
    }
    writeFileSync(path, source);
  };
  const journal = "journal?.requests ?? Layer.empty,";
  probe("../../api/test/play.ts", [
    [
      journal,
      `${journal}
    HttpRouter.middleware((serve) => Effect.gen(function* () {
      const { url } = yield* HttpServerRequest.HttpServerRequest;
      const path = url.split("?")[0];
      if (path.startsWith("/play/") && (path.endsWith(".png") || path.includes(".worker-") || path.endsWith("/"))) console.error(Date.now(), path);
      if (${rtt} && !path.startsWith("/test/")) yield* Effect.promise(() => Bun.sleep(${rtt}));
      return yield* serve;
    }), { global: true }),`,
    ],
  ]);
  if (behind) {
    probe("../../api/test/play.ts", [
      [
        "const leaf = testLeaf(",
        'import { Tripwire } from "../src/memory.ts"; const memory = new Tripwire(0); const leaf = testLeaf(',
      ],
      [
        "    mojang: mojang.service,",
        `    mojang: mojang.service,
      memory,
      meter: ({ game, kind, behind, simulated, worked, waited }) => {
        if (ahead && game === "works") console.error("yard job", JSON.stringify({
          kind, behind, simulated, worked, waited, ...memory.play.counts(), rss: process.memoryUsage.rss(),
          peakKiB: process.resourceUsage().maxRSS, jobs: memory.play.jobs()
        }));
      },`,
      ],
    ]);
    probe("../../api/src/play/games.ts", [
      [
        "const from = yard.tick;",
        'const from = yard.tick; if (!command && now - yard.at > 10_000) console.error("opening ticks", clockOf(yard, now) - LEAD - from);',
      ],
    ]);
    probe("main.ts", [
      ["import { builds, eyeX, eyeY, S }", "import { builds, eyeX, eyeY, S, toPage }"],
      [
        "opening.firstFrame = performance.now();",
        `opening.firstFrame = performance.now();
        window.entryTile = () => {
          const [x,y] = S.world.land.depot;
          return toPage((x + 3.5) * TILE, (y + 3.5) * TILE);
        };`,
      ],
    ]);
    probe("yard.ts", [
      [
        'if (take()) go({ do: "took" });',
        'if (take()) { go({ do: "took" }); performance.mark("fresh", { detail: { ...reads.last, take: performance.now() - start } }); }',
      ],
      ["void link.leaf.send(", 'if (act.do !== "collect") performance.mark("sent"); void link.leaf.send('],
      [
        "  namesHeard(done);",
        `  namesHeard(done);
        if (done.some(d => d.command.do !== "collect" && "notes" in d.answer)) performance.mark("answered");`,
      ],
    ]);
  }
  if (!behind)
    probe("../../town/src/main.ts", [
      ["showPicture(ctx, small);", "showPicture(ctx, small); window.townPicture ??= performance.now();"],
    ]);
  if (discord) {
    const client = join(tree, "packages/kit/src/call.ts");
    const origin = "new URL(outside.href()).origin";
    const source = readFileSync(client, "utf8");
    if (source.includes(origin))
      writeFileSync(client, source.replace(origin, '"https://1576204968619417712.discordsays.com"'));
    const judging = "const judging: Fetcher = async (url, init) => {";
    probe("../../api/test/play.ts", [
      [
        "    log: journal?.record ?? printLog,",
        '    logLevel: "Info", log: line => { if (line.message === "call_open") console.error("call_open", JSON.stringify(line.annotations)); },',
      ],
      ["  fakeBackend,", "  discordOf, linkedAccountOf, fakeBackend,"],
      [
        "    publicDir,",
        '    publicDir, activity: { clientId: "1576204968619417712", clientSecret: Redacted.make("test"), origin },',
      ],
      [
        judging,
        `
        const id = discordOf(tester.id);
        backend.discordAccounts[id] = () => Response.json(linkedAccountOf(tester.id, tester.name));
        backend.members = () => Response.json({ guild_rank: tester.rank });
        ${judging}
        if (!seeding && (url.startsWith("https://discord.com/api/") || url.includes("/internal/leaf/"))) await Bun.sleep(${rtt});
        if (url.endsWith("/oauth2/token")) return Response.json({access_token: "test"});
        if (url.endsWith("/users/@me")) return Response.json({id, username: tester.name});
      `,
      ],
    ]);
    return;
  }
  probe("main.ts", [
    after("async function boot(): Promise<Page | null> {", "boot"),
    before('const where = await openLeaf("works");', "sign"),
    before("if (where === null) return null;", "signed"),
    before("if (!me) return null;", "yard"),
    before("art = await openArt(S.world.land, held);", "paint"),
    after("art = await openArt(S.world.land, held);", "art"),
    before("paceDrawing(frame, links);", "loop"),
    ["const first = new OpeningGap();", "const first = new OpeningGap(); window.entryGap = first;"],
    ["let told = false;", "let told = false; const frames = [];"],
    [
      "function frame(now: number, dt: number, hidden: boolean): void {",
      "function frame(now: number, dt: number, hidden: boolean): void { if (told) frames.push(now);",
    ],
    ["if (told || !pictured) return;", "if (told || !pictured) return; opening.nearIn ??= performance.now();"],
    [
      "opening.firstFrame = performance.now();",
      `opening.firstFrame = performance.now();
      window.entryView = () => ({ ...opening, frames, shader: floorOn(stage.on.p).readyIn, renderer: stage.on.p.renderer });`,
    ],
  ]);
  probe("art/index.ts", [
    after("const m = yield* makeMachines();", "machines"),
    after("const sorter = sorterTops(makePlain());", "items"),
    ["shade: rootShade(),", 'shade: (performance.mark("trees"), rootShade()),'],
  ]);
  probe("art/arm.ts", [
    before("const strokes: Pose[][] = [];", "arms"),
    after("const ends = ARM_DISTANCES.length;", "strokes"),
  ]);
  probe("country-behind.ts", [
    after("const { world } = country;", "capital"),
    before(
      "const looks = await makeLooks(p, world, held, first?.region.size === SIZE ? first.pictures : undefined, links);",
      "towns",
    ),
    after(
      "const looks = await makeLooks(p, world, held, first?.region.size === SIZE ? first.pictures : undefined, links);",
      "terrain",
    ),
    after("lay(looks);", "landed"),
    ["joined.over(p, corner);", "joined.over(p, corner); if (ready) window.countryAt ??= performance.now();"],
  ]);
}

export function entrySteps(url: string, door: boolean, shots: boolean, ms: number, behind = false): unknown[][] {
  const steps: unknown[][] = [];
  for (const cache of behind ? ["cold"] : ["cold", "warm"]) {
    steps.push(["navigate", url]);
    if (door) {
      steps.push([
        "eval",
        `entry.town(() => ${centre(button("Into town"))} || (window.town?.mayAct() && ${centre(button("The Works"))}))`,
      ]);
      steps.push([
        "tapIf",
        `entry.button(() => ${centre(button("Into town"))}, "Into town", () => !document.getElementById("arrival"))`,
      ]);
      const arrived = `window.town?.me().x === ${TRAIL.in.x} && window.town.me().y === ${TRAIL.in.y}`;
      steps.push(
        ["tapAt", `entry.button(() => (${arrived}) ? ${centre(button("The Works"))} : null, "The Works")`],
        ["tapAt", `entry.button(() => ${centre(button("Go in"))}, "Go in")`],
      );
      steps.push(["eval", "entry.fromTown()"]);
    }
    steps.push(["tapAt", "entry.tool()"]);
    if (behind) steps.push(["tapAt", "window.entryTile()"]);
    steps.push(["eval", `entry.finish("${cache}", ${ms}, ${behind})`]);
    if (door && shots && cache === "cold") steps.push(["shot", "ui-entry"]);
  }
  return steps;
}
