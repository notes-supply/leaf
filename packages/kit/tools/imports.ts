import { built, entries, type Graph, root, typed } from "./graph.ts";
import { byWord, type Counts, holdToBaseline, type Rekey } from "./ratchet.ts";

const RULES = ["core", "factory", "raid", "town", "pulls", "land", "country"].map((r) => `packages/${r}`);

const REVIEW_CODE = new Set(["apps/town/src/review.ts"]);

const isReview = (f: string): boolean => f.split("/").includes("review") || REVIEW_CODE.has(f);
const isTest = (f: string): boolean =>
  f.endsWith(".test.ts") || f.split("/").includes("test") || f === "packages/raid/src/testkit.ts";
const home = (f: string): string => f.split("/").slice(0, 2).join("/");

function walk(from: readonly string[], next: (f: string) => string[]): Map<string, string | null> {
  const before = new Map<string, string | null>(from.map((f) => [f, null]));
  for (const f of before.keys()) for (const t of next(f)) if (!before.has(t)) before.set(t, f);
  return before;
}

export function loops(g: Graph): string[][] {
  const next = (f: string): string[] => (g.get(f) ?? []).filter((e) => e.eager).map((e) => e.to);
  const reach = new Map([...g.keys()].map((f) => [f, [...walk(next(f), next).keys()]]));
  const loop = ([f, r]: [string, string[]]): string[] => r.filter((t) => reach.get(t)?.includes(f)).toSorted();
  const groups = [...reach].filter(([f, r]) => r.includes(f)).map(loop);
  return [...new Map(groups.map((group) => [group.join(" "), group])).values()];
}

function intoReview(g: Graph, from: readonly string[]): [string, string[]][] {
  const before = walk(from, (f) => (g.get(f) ?? []).map((e) => e.to));
  const way = (f: string | null | undefined): string[] => (f ? [...way(before.get(f)), f] : []);
  const into = (f: string): string[] => (g.get(f) ?? []).map((e) => e.to).filter(isReview);
  return [...before.keys()].flatMap((f) => into(f).map((t): [string, string[]] => [`${f} -> ${t}`, [...way(f), t]]));
}

export async function findings(at = root): Promise<{ found: Counts; ways: string[] }> {
  const found: Counts = {};
  const mark = (group: string, key: string): void => void ((found[group] ??= {})[key] = 1);
  const judge = (from: string, to: string): void => {
    const edge = `${from} -> ${to}`;
    if (from.startsWith("apps/") && to.startsWith("apps/") && home(from) !== home(to)) mark("app-to-app", edge);
    if (from.startsWith("packages/kit/") && to.startsWith("apps/")) mark("kit-to-app", edge);
    if (RULES.some((r) => from.startsWith(`${r}/`)) && !isTest(from) && /^(apps|packages\/(kit|figures))\//.test(to))
      mark("rule-package", edge);
  };
  const ways: string[] = [];
  const builds = await Promise.all(entries(at).map(async (entry) => ({ entry, g: await built(entry, at) })));
  for (const { entry, g } of builds) {
    for (const group of loops(g)) mark("cycle", group.join(" "));
    for (const [from, edges] of g) for (const { to } of edges) judge(from, to);
    for (const [edge, way] of intoReview(g, entry.from)) {
      mark("review", `${entry.name}: ${edge}`);
      ways.push(`${entry.name}: ${way.join(" -> ")}`);
    }
  }
  for (const project of await typed(at)) {
    for (const [from, to] of project.edges) judge(from, to);
    const rules = RULES.find((r) => project.config.startsWith(`${r}/`));
    if (rules && project.files.some((f) => f.endsWith("/lib.dom.d.ts")))
      mark("rule-package", `${rules} reads lib.dom.d.ts`);
  }
  return { found, ways };
}

const rekey: Rekey = (group, key, moved) =>
  group === "cycle" ? [group, key.split(" ").map(moved).toSorted().join(" ")] : byWord(group, key, moved);

if (import.meta.main) {
  const { found, ways } = await findings();
  if (!holdToBaseline("imports", found, "bun run imports", rekey)) {
    for (const way of ways) console.error(`review code reached: ${way}`);
    process.exit(1);
  }
  const n = Object.values(found).reduce((sum, keys) => sum + Object.keys(keys).length, 0);
  console.log(`Imports: nothing new; ${n} held to the baseline.`);
}
