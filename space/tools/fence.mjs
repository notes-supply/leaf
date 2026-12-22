import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const repo = resolve(root, "..");
const skip = new Set(["node_modules", "target", "dist"]);
const files = (dir) => readdirSync(dir).flatMap((n) => (skip.has(n) ? [] : statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
const outside = [...readdirSync(join(repo, "apps")).map((n) => ["apps", n]), ...readdirSync(join(repo, "packages")).map((n) => ["packages", n])].flatMap(([d, n]) => {
  try {
    return [JSON.parse(readFileSync(join(repo, d, n, "package.json"), "utf8")).name];
  } catch {
    return [];
  }
});
const wrong = [];
for (const file of files(root)) {
  if (!/\.(ts|tsx|mts|js|mjs|css|html|rs|toml|json|sh)$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  const here = relative(repo, file);
  const names = [...text.matchAll(/(?:from|import|import\(|require\(|@import|include_str!\(|include_bytes!\(|include!\(|path\s*=)\s*\(?["']([^"']+)["']/g)].map((m) => m[1]);
  for (const name of names) {
    if (name.startsWith("@sequoia-leaf/") || outside.includes(name)) wrong.push(`${here} takes ${name}`);
    if (/^\.{1,2}\//.test(name) && relative(root, resolve(dirname(file), name)).startsWith("..")) wrong.push(`${here} takes ${name}, outside space/`);
  }
  if (file.endsWith("package.json") && /"(workspace|link|file):/.test(text)) wrong.push(`${here} links another package`);
}
if (wrong.length) {
  console.error(`space/ must not take anything from the rest of the repo:\n${wrong.join("\n")}`);
  process.exit(1);
}
console.log("space/ takes nothing from the rest of the repo");
