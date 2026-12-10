/**
 * The towns' orders in pictures, at one ref (this checkout as it stands): a town's board card with its bar, carts on
 * the road and arriving at the square, and a loading dock carrying a good its town is not asking for, on a desktop and
 * on a phone.
 *
 *     bun apps/works/review/towns.ts [out-dir]
 *
 * The pages are built and played on a play server of this checkout's (`apps/api/test/play.ts --world 14`): Tester with
 * a study yard (past tier 2's commission) on the first home site that fits it, the neighbours on theirs, and every yard sending to Saltby with its
 * carts spread along the road, three neighbours having given toward Saltby's order and Tester's second dock sending
 * stone (`stage-orders.ts`). The kit's drive (`packages/kit/tools/drive.ts`) looks and takes each picture. A heavy run:
 * start it under a memory cap and a slot, as the project's rules say. The server and build go when it ends.
 */
/* oxlint-disable no-await-in-loop -- a server waited on until it answers */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { fits, yardNeeds } from "@sequoia-leaf/country";
import { staged as stagedYard } from "@sequoia-leaf/factory/test/yards.ts";
import type { Site } from "@sequoia-leaf/world";

const repo = resolve(import.meta.dir, "..", "..", "..");
const tmp = process.env["TMPDIR"] ?? join(homedir(), ".cache");
const out = resolve(process.argv[2] ?? join(tmp, "works-towns"));
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync(join(tmp, "works-towns-build-"));
const env = { ...process.env, TMPDIR: scratch, BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0" };
const DESK = { w: 1440, h: 900, ratio: 1 } as const;
const PHONE = { w: 412, h: 915, ratio: 2.625 } as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
interface WorldData {
  readonly towns: readonly { readonly name: string; readonly square: Box; readonly node: number }[];
  readonly nodes: readonly (readonly [number, number])[];
}

const field = (v: unknown, k: string): unknown => (typeof v === "object" && v !== null ? Reflect.get(v, k) : undefined);

type WorldSites = { readonly towns: readonly { readonly id: number }[]; readonly sites: readonly Site[] };

function freePort(): number {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data: () => undefined } });
  const { port } = probe;
  probe.stop(true);
  return port;
}
function run(cmd: string[]): void {
  const done = Bun.spawnSync(cmd, { cwd: repo, env, stdout: "pipe", stderr: "pipe" });
  if (done.exitCode !== 0) throw new Error(`${cmd.join(" ")} failed:\n${done.stderr.toString()}`.slice(-4000));
}

const READY =
  "new Promise((ok, bad) => { const t0 = Date.now(); const t = setInterval(() => { if (typeof worksTownCard === 'function') { clearInterval(t); ok('ready'); } else if (Date.now() - t0 > 60000) { clearInterval(t); bad(new Error('worksTownCard never came: is the world open?')); } }, 200); })";

const site = join(scratch, "site");
let server: Bun.Subprocess<"ignore", "ignore", "pipe"> | null = null;
try {
  console.log("build");
  run(["bun", "packages/kit/tools/build-pages.ts", site]);
  const port = freePort();
  const base = `http://127.0.0.1:${port}`;
  server = Bun.spawn(["bun", "apps/api/test/play.ts", String(port), site, "--world", "14"], {
    cwd: repo,
    env,
    stdout: "ignore",
    stderr: "pipe",
  });
  const up = Date.now();
  while (
    !(await fetch(`${base}/play/works/`).then(
      (r) => r.ok,
      () => false,
    ))
  ) {
    if (server.exitCode !== null || Date.now() - up > 90_000)
      throw new Error(`the play server did not come up: ${(await new Response(server.stderr).text()).slice(-2000)}`);
    await Bun.sleep(300);
  }
  const stage = async (game: string, ops: unknown[]): Promise<unknown> => {
    const res = await fetch(`${base}/test/play/${game}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ stage: ops }),
    });
    if (!res.ok) throw new Error(`staging ${game}: ${res.status}`);
    const body: unknown = await res.json();
    return typeof body === "object" && body !== null && "made" in body ? body.made : null;
  };
  // A yard past tier 2's commission, which opens the loading dock, on the first home site that fits it.
  await stage("works", [{ yard: "study" }]);
  const sites: WorldSites = JSON.parse(readFileSync(join(repo, "packages/world/data/world.json"), "utf8"));
  const need = yardNeeds(stagedYard("study"));
  const home = sites.towns
    .flatMap((t) => sites.sites.filter((s) => s.kind === "home" && s.town === t.id))
    .find((s) => fits(s, need));
  if (home === undefined) throw new Error("no home site fits a study yard");
  await stage("world", [{ home: home.id }]);
  const staged = await stage("orders", []);
  console.log(JSON.stringify(staged));
  const saltby = Number(field(staged, "saltby"));
  const jam = field(staged, "stone");
  const [jx, jy] = [Number(field(jam, "x")), Number(field(jam, "y"))];
  const world: WorldData = JSON.parse(readFileSync(join(repo, "packages/world/data/world.json"), "utf8"));
  const town = world.towns[saltby];
  if (town === undefined || !Number.isFinite(jx)) throw new Error(`staging said ${JSON.stringify(staged)}`);
  const sq = { x: town.square.x + town.square.w / 2, y: town.square.y + town.square.h / 2 };
  const steps: unknown[] = [
    ["eval", READY],
    ["wait", 4000],
    ["eval", "JSON.stringify({ carts: worksCarts(), now: Date.now() })"],
  ];
  for (const [prefix, size] of [
    ["", DESK],
    ["phone-", PHONE],
  ] as const) {
    steps.push(
      ["size", size.w, size.h, size.ratio],
      ["wait", 1500],
      // Saltby's square close in: carts standing as their loads come off, and coming in along the road.
      ["look", `worksCountryAt(${sq.x}, ${sq.y + 12})`, 16 * size.ratio],
      ["wait", 3000],
      ["shot", `${prefix}square`],
      ["eval", "JSON.stringify(worksCarts())"],
      // Further out: the carts on the roads into Saltby.
      ["look", `worksCountryAt(${sq.x}, ${sq.y})`, 3 * size.ratio],
      ["wait", 3000],
      ["shot", `${prefix}roads`],
      // Saltby's board card, its bar and its order, from the map's zoom a town is pressed at.
      ["look", `worksCountryAt(${sq.x}, ${sq.y})`, 1 * size.ratio],
      ["wait", 2000],
      ["eval", `worksTownCard(${saltby})`],
      ["wait", 1500],
      ["shot", `${prefix}card`],
      ["eval", "worksTownCard(-1)"],
      // Tester's dock sending stone, pressed: its card says Saltby is not asking for it, so it sells for half.
      ["look", `worksYardTileAt(${jx}, ${jy})`, 24 * size.ratio],
      ["wait", 2000],
      ["tapAt", `worksYardTileAt(${jx}, ${jy})`],
      ["wait", 1500],
      ["shot", `${prefix}dock`],
    );
  }
  const file = join(scratch, "steps.json");
  writeFileSync(file, JSON.stringify(steps));
  console.log("drive");
  const drove = Bun.spawn(
    [
      "bun",
      join(repo, "packages/kit/tools/drive.ts"),
      `${base}/sign-in?return_to=${encodeURIComponent(`${base}/play/works/?country`)}`,
      out,
      file,
    ],
    { env: { ...env, DRIVE_PORT: String(freePort()) }, stdout: "pipe", stderr: "pipe" },
  );
  const [said, err, code] = await Promise.all([
    new Response(drove.stdout).text(),
    new Response(drove.stderr).text(),
    drove.exited,
  ]);
  console.log(said.slice(-3000));
  if (code !== 0) throw new Error(`drive.ts failed:\n${err}`.slice(-4000));
  console.log(`pictures in ${out}`);
} finally {
  server?.kill();
  await server?.exited;
  rmSync(scratch, { recursive: true, force: true });
}
