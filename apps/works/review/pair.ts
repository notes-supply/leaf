/**
 * A tier-2 pair of the Works: the same views at two commits, side by side at native size.
 *
 *     bun apps/works/review/pair.ts <left-ref> <right-ref> [out-dir] [--size WxH] [--yard <stage>] [--serve <side>=<flags>]...
 *
 * Each ref is checked out in a worktree of its own (`git worktree add --detach`), installed, its pages
 * built with its own world data, and played on a play server of its own (`apps/api/test/play.ts --world
 * 14`, Tester with a mid yard placed on a home site of the capital as the claim route places it, and each
 * neighbour's on theirs), one ref after the other. The kit's drive
 * (`packages/kit/tools/drive.ts`, this checkout's) looks at each view through the page's own hook
 * (`worksCountryAt`) and the wheel, and takes a picture. Worktrees, builds and servers go when it ends,
 * however it ends; the pictures stay in `out-dir` (under `TMPDIR`, or `~/.cache`, unless given):
 * `left/<view>.png`, `right/<view>.png` and `sheet-<view>.png`, each sheet captioned with the refs, the
 * view, its scale and the browser's WebGL renderer. `--sites 188,193` adds each of those sites (as this checkout's world
 * has them) whole, and its north side close enough for hedgerows, on the desktop and on a phone: the same place on both sides, so a site one side lacks
 * shows what lay there before it. Fetch a pull request's head first
 * (`git fetch origin +pull/633/head:refs/remotes/origin/pr/633`). `--serve right="--crowd 22 --riders 20"` gives a
 * side's play server more flags (each ref's own server knows only its own). It is a heavy run: start it under a
 * memory cap and a slot, as the project's rules say. `--yard large` stages Tester's yard as that staged yard
 * (`packages/factory/test/yards.ts`) instead, on the first home site that fits it (`fits`), the capital's first.
 */
/* oxlint-disable no-await-in-loop -- one ref after the other, and a server waited on until it answers */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { fits, yardNeeds } from "@sequoia-leaf/country";
import { isStage, type Stage, staged, STAGES } from "@sequoia-leaf/factory/test/yards.ts";

const args = process.argv.slice(2);
const sizeAt = args.indexOf("--size");
const yardAt = args.indexOf("--yard");
const yardGiven = yardAt >= 0 ? (args.splice(yardAt, 2)[1] ?? "") : "mid";
if (!isStage(yardGiven)) throw new Error(`--yard: one of ${STAGES.join(", ")}`);
const yardStage: Stage = yardGiven;
const [W = 1440, H = 900] = (sizeAt >= 0 ? (args.splice(sizeAt, 2)[1] ?? "") : "1440x900").split("x").map(Number);
const sitesAt = args.indexOf("--sites");
/** Sites looked at whole, close in, besides the views every pair has. */
const closeIn = sitesAt < 0 ? [] : (args.splice(sitesAt, 2)[1] ?? "").split(",").map(Number);
/** More flags for a side's play server, as `--serve left=...` or `--serve right=...`. */
const serve: Record<"left" | "right", string[]> = { left: [], right: [] };
for (let at = args.indexOf("--serve"); at >= 0; at = args.indexOf("--serve")) {
  const [side = "", ...rest] = (args.splice(at, 2)[1] ?? "").split("=");
  if (side !== "left" && side !== "right") throw new Error("--serve left=<flags> or --serve right=<flags>");
  serve[side].push(
    ...rest
      .join("=")
      .split(" ")
      .filter((f) => f !== ""),
  );
}
const [leftRef = "", rightRef = "", outGiven] = args;
if (leftRef === "" || rightRef === "" || !(W > 0 && H > 0))
  throw new Error(
    "Usage: bun apps/works/review/pair.ts <left-ref> <right-ref> [out-dir] [--size WxH] [--serve <side>=<flags>]...",
  );

const repo = resolve(import.meta.dir, "..", "..", "..");
const git = (...a: string[]): string => {
  const done = Bun.spawnSync(["git", "-C", repo, ...a], { stderr: "pipe" });
  if (done.exitCode !== 0) throw new Error(`git ${a.join(" ")}: ${done.stderr.toString()}`);
  return done.stdout.toString().trim();
};
const sides = [
  { side: "left", ref: leftRef, sha: git("rev-parse", "--verify", `${leftRef}^{commit}`) },
  { side: "right", ref: rightRef, sha: git("rev-parse", "--verify", `${rightRef}^{commit}`) },
] as const;
const tmp = process.env["TMPDIR"] ?? join(homedir(), ".cache");
const out = resolve(outGiven ?? join(tmp, `works-pair-${sides[0].sha.slice(0, 8)}-${sides[1].sha.slice(0, 8)}`));
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync(join(tmp, "works-pair-build-"));
const env = { ...process.env, TMPDIR: scratch, BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0" };

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
interface WorldData {
  readonly towns: readonly {
    readonly id: number;
    readonly kind: string;
    readonly name: string;
    readonly square: Box;
  }[];
  readonly sites: readonly (Box & {
    readonly id: number;
    readonly name: string;
    readonly kind: string;
    readonly town: number;
    readonly yard: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
    readonly gate: { readonly x: number; readonly y: number };
  })[];
  readonly features: readonly (Box & { readonly kind: string })[];
}
/**
 * A named view: the window, and the world point looked at at the step nearest `scale` (screen pixels a tile; 0
 * furthest out), or none: `open` is the page as it opens, a member with a home on their yard at the yard's step.
 */
interface View {
  readonly name: string;
  readonly what: string;
  readonly w: number;
  readonly h: number;
  readonly ratio: number;
  readonly look?: { readonly x: number; readonly y: number; readonly scale: number };
}

const middle = (b: Box): { x: number; y: number } => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const PHONE = { w: 412, h: 915, ratio: 2.625 } as const;

/** The sites `--sites` names, as this checkout's world has them. */
function closeInSites(): WorldData["sites"] {
  if (closeIn.length === 0) return [];
  const here: WorldData = JSON.parse(readFileSync(join(repo, "packages/world/data/world.json"), "utf8"));
  return here.sites.filter((s) => closeIn.includes(s.id));
}

/** Each `--sites` site whole, and its north side close enough for its hedgerows (8 screen pixels a tile), desktop and phone. */
function closeInViews(desk: Omit<View, "name" | "what" | "look">): View[] {
  const made: View[] = [];
  for (const s of closeInSites()) {
    const fit = (v: { w: number; h: number; ratio: number }): number =>
      Math.min((0.85 * v.w * v.ratio) / s.w, (0.85 * v.h * v.ratio) / s.h);
    const north = { x: s.yard.x + s.yard.w / 2, y: (s.y + s.yard.y) / 2 };
    for (const [prefix, size] of [
      ["", desk],
      ["phone-", PHONE],
    ] as const) {
      made.push(
        Object.assign(
          { name: `${prefix}site-${s.id}`, what: `${s.name} whole`, look: { ...middle(s), scale: fit(size) } },
          size,
        ),
      );
      made.push(
        Object.assign(
          {
            name: `${prefix}site-${s.id}-hedge`,
            what: `${s.name}'s north side, hedgerows`,
            look: { ...north, scale: 8 * size.ratio },
          },
          size,
        ),
      );
    }
  }
  return made;
}

function views(world: WorldData, home: number): View[] {
  const capital = world.towns.find((t) => t.kind === "capital") ?? world.towns[0];
  const harbour = world.towns.find((t) => t.kind === "harbour");
  const site = world.sites.find((s) => s.id === home);
  if (capital === undefined || harbour === undefined || site === undefined)
    throw new Error("no capital, harbour or home site");
  const sq = middle(harbour.square);
  const quay = world.features
    .filter((f) => f.kind === "quay")
    .map(middle)
    .toSorted((a, b) => Math.hypot(a.x - sq.x, a.y - sq.y) - Math.hypot(b.x - sq.x, b.y - sq.y))[0];
  const desk = { w: W, h: H, ratio: 1 };
  const homestead = { x: site.gate.x, y: site.yard.y + 22 };
  const whole = Math.min((PHONE.w * PHONE.ratio) / site.w, (PHONE.h * PHONE.ratio) / site.h);
  return [
    { name: "open", what: `as it opens: your yard on ${site.name}`, ...desk },
    { name: "phone-open", what: `as it opens: your yard on ${site.name}`, ...PHONE },
    // The homestead lies by the gate at the top of the yard's box (`stampOn`): its whole, and its north-west corner close in.
    { name: "yard", what: `your yard's land on ${site.name}`, ...desk, look: { ...homestead, scale: 16 } },
    {
      name: "phone-yard-edge",
      what: `your yard's north-west edge on ${site.name}`,
      ...PHONE,
      look: { x: homestead.x - 22, y: homestead.y - 16, scale: 16 },
    },
    { name: "map", what: "the whole map, furthest out", ...desk, look: { x: 2048, y: 2048, scale: 0 } },
    { name: "capital", what: `${capital.name}'s square`, ...desk, look: { ...middle(capital.square), scale: 4 } },
    {
      name: "capital-16",
      what: `${capital.name}'s square close in`,
      ...desk,
      look: { ...middle(capital.square), scale: 16 },
    },
    { name: "harbour", what: `${harbour.name}'s quay`, ...desk, look: { ...(quay ?? sq), scale: 8 } },
    {
      name: "phone-capital",
      what: `${capital.name}'s square`,
      ...PHONE,
      look: { ...middle(capital.square), scale: 4 },
    },
    { name: "phone-home", what: `home site ${site.name} whole`, ...PHONE, look: { ...middle(site), scale: whole } },
    ...closeInViews(desk),
  ];
}

/**
 * Where Tester's yard is staged: a mid yard on the capital's first free home site; any other on the first home site,
 * the capital's first and then each town's in the map's order, that fits it, as the page would offer it.
 */
function homeFor(world: WorldData): number | { readonly town: number } {
  if (yardStage === "mid") return { town: 0 };
  const need = yardNeeds(staged(yardStage));
  const order = world.towns.flatMap((t) => world.sites.filter((s) => s.kind === "home" && s.town === t.id));
  const site = order.find((s) => fits(s, need));
  if (site === undefined) throw new Error(`no home site fits a ${yardStage} yard (${need.w} by ${need.h})`);
  return site.id;
}

/** A port nothing on this machine listens on now. */
function freePort(): number {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data: () => undefined } });
  const { port } = probe;
  probe.stop(true);
  return port;
}

function run(cmd: string[], cwd: string): string {
  const done = Bun.spawnSync(cmd, { cwd, env, stdout: "pipe", stderr: "pipe" });
  if (done.exitCode !== 0)
    throw new Error(
      `${cmd.join(" ")} in ${cwd} failed:\n${done.stdout.toString()}\n${done.stderr.toString()}`.slice(-4000),
    );
  return done.stdout.toString();
}

/** The visible button whose first line is `text`, if any. */
const button = (text: string): string =>
  `[...document.querySelectorAll("button")].find((b) => b.innerText.trim().split("\\n")[0] === ${JSON.stringify(text)} && b.getBoundingClientRect().width > 0)`;
/** A page from before #629 opens on the yard with a Map button, which shows the country; today's one view has none. */
const MAP = `(() => { const b = ${button("Map")}; b?.click(); return b ? "pressed Map" : "one view"; })()`;
const READY =
  "new Promise((ok, bad) => { const t0 = Date.now(); const t = setInterval(() => { if (typeof worksCountryAt === 'function') { clearInterval(t); ok('ready'); } else if (Date.now() - t0 > 60000) { clearInterval(t); bad(new Error('worksCountryAt never came: is the world open?')); } }, 200); })";
const RENDERER =
  "(() => { const webgl = document.createElement('canvas').getContext('webgl2'); if (!webgl) return 'no WebGL2'; const e = webgl.getExtension('WEBGL_debug_renderer_info'); return { renderer: e ? webgl.getParameter(e.UNMASKED_RENDERER_WEBGL) : webgl.getParameter(webgl.RENDERER) }; })()";

interface Taken {
  readonly renderer: string;
  readonly scales: Map<string, number>;
}

/** Drives one built page's play server through the views, pictures into `dir`. */
async function drive(base: string, vs: readonly View[], dir: string, site?: string): Promise<Taken> {
  const steps: unknown[] = [
    ["eval", READY],
    ["wait", 3000],
    ["eval", RENDERER],
  ];
  for (const v of vs)
    steps.push(
      ["size", v.w, v.h, v.ratio],
      ["wait", 800],
      ...(v.look
        ? [
            ["eval", MAP],
            ["wait", 500],
            ["eval", `(${JSON.stringify({ view: v.name })})`],
            ["look", `worksCountryAt(${v.look.x}, ${v.look.y})`, v.look.scale],
            ["wait", 2500],
          ]
        : []),
      ["shot", v.name],
    );
  const file = join(scratch, "steps.json");
  writeFileSync(file, JSON.stringify(steps));
  const drove = Bun.spawn(
    ["bun", join(repo, "packages/kit/tools/drive.ts"), base, dir, file, ...(site ? [site] : [])],
    {
      env: { ...env, DRIVE_PORT: String(freePort()) },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [said, err, code] = await Promise.all([
    new Response(drove.stdout).text(),
    new Response(drove.stderr).text(),
    drove.exited,
  ]);
  if (code !== 0) throw new Error(`drive.ts failed:\n${said}\n${err}`.slice(-4000));
  let renderer = "?";
  let view = "";
  const scales = new Map<string, number>();
  for (const line of said.split("\n")) {
    const v: unknown = line.startsWith("{") ? JSON.parse(line) : null;
    if (typeof v !== "object" || v === null) continue;
    if ("renderer" in v) renderer = String(v.renderer);
    if ("view" in v) view = String(v.view);
    if ("scale" in v && typeof v.scale === "number") scales.set(view, v.scale);
  }
  return { renderer, scales };
}

/** Builds one ref and plays it on a server of its own, through the views; everything but the pictures goes after. */
async function take(s: (typeof sides)[number]): Promise<{ vs: View[]; taken: Taken }> {
  const tree = join(scratch, s.side);
  const site = join(scratch, `${s.side}-site`);
  git("worktree", "add", "--detach", tree, s.sha);
  let server: Bun.Subprocess<"ignore", "ignore", "pipe"> | null = null;
  try {
    console.log(`${s.side}: ${s.ref} ${s.sha.slice(0, 8)}: install and build`);
    run(["bun", "install", "--frozen-lockfile"], tree);
    run(["bun", "packages/kit/tools/build-pages.ts", site], tree);
    const port = freePort();
    const base = `http://127.0.0.1:${port}`;
    server = Bun.spawn(["bun", "apps/api/test/play.ts", String(port), site, "--world", "14", ...serve[s.side]], {
      cwd: tree,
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
    await stage("works", [{ yard: yardStage }]);
    const world: WorldData = JSON.parse(readFileSync(join(tree, "packages/world/data/world.json"), "utf8"));
    const made = await stage("world", [{ home: homeFor(world) }]);
    if (typeof made !== "object" || made === null || !("site" in made) || typeof made.site !== "number")
      throw new Error(`no home taken: ${JSON.stringify(made)}`);
    const vs = views(world, made.site);
    console.log(`${s.side}: drive`);
    const taken = await drive(
      `${base}/sign-in?return_to=${encodeURIComponent(`${base}/play/works/?country`)}`,
      vs,
      join(out, s.side),
    );
    return { vs, taken };
  } finally {
    server?.kill();
    await server?.exited;
    git("worktree", "remove", "--force", tree);
    rmSync(site, { recursive: true, force: true });
  }
}

/** A PNG's size from its header. */
function pngSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

try {
  const taken = [];
  // One ref at a time: one server, one browser and one build's memory at once.
  for (const s of sides) taken.push(await take(s));
  const [left, right] = taken;
  if (left === undefined || right === undefined) throw new Error("unreachable");
  const CAPTION = 66;
  const panes = (name: string): string[] =>
    sides.map((s, i) => {
      const t = i === 0 ? left : right;
      const v = t.vs.find((x) => x.name === name);
      const px = t.taken.scales.get(name);
      const at = v?.look
        ? ` (${v.look.x}, ${v.look.y}), ${px === undefined ? "?" : +px.toFixed(3)} screen px a tile,`
        : "";
      return `<figure><figcaption><b>${s.side}: ${esc(s.ref)} ${s.sha.slice(0, 8)}</b><br>${esc(name)}: ${esc(v?.what ?? "")}${at} ${v?.w}x${v?.h} x${v?.ratio}<br>headless Chromium, WebGL: ${esc(t.taken.renderer)}</figcaption><img src="${s.side}/${name}.png"></figure>`;
    });
  const sheetSteps: unknown[] = [];
  const page = left.vs.map((v) => {
    const [a, b] = sides.map((s) => pngSize(join(out, s.side, `${v.name}.png`)));
    sheetSteps.push(
      ["size", (a?.w ?? 0) + (b?.w ?? 0) + 8, CAPTION + Math.max(a?.h ?? 0, b?.h ?? 0), 1],
      ["eval", `show(${JSON.stringify(v.name)})`],
      ["wait", 300],
      ["shot", `sheet-${v.name}`],
    );
    return `<section id="${v.name}" hidden>${panes(v.name).join("")}</section>`;
  });
  writeFileSync(
    join(out, "sheet.html"),
    `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111;color:#eee;font:13px/20px monospace}section{display:flex;gap:8px;align-items:flex-start}section[hidden]{display:none}figure{margin:0}figcaption{height:${CAPTION - 6}px;padding:3px 6px;overflow:hidden;white-space:nowrap}img{display:block;image-rendering:pixelated}</style>${page.join("")}<script>function show(n){for(const s of document.querySelectorAll("section"))s.hidden=s.id!==n;return n}</script>`,
  );
  const file = join(scratch, "sheet-steps.json");
  writeFileSync(file, JSON.stringify(sheetSteps));
  const made = Bun.spawnSync(
    ["bun", join(repo, "packages/kit/tools/drive.ts"), "http://pair.test/sheet.html", out, file, out],
    {
      env: { ...env, DRIVE_PORT: String(freePort()) },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (made.exitCode !== 0) throw new Error(`the sheets did not draw: ${made.stderr.toString()}`);
  rmSync(join(out, "sheet.html"));
  console.log(`Sheets in ${out}: ${left.vs.map((v) => `sheet-${v.name}.png`).join(", ")}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
  git("worktree", "prune");
}
