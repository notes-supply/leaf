export interface Golden {
  readonly id: string;
  readonly says: string;
  readonly hashes: string;
}

const SEP = " | ";
export const goldenLine = (g: Golden): string => [g.id, g.says, g.hashes].join(SEP);
export const goldensText = (goldens: readonly Golden[]): string => goldens.map((g) => `${goldenLine(g)}\n`).join("");
export function goldensIn(text: string): Golden[] {
  const out: Golden[] = [];
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const [id = "", says = "", hashes = ""] = line.split(SEP);
    out.push({ id, says, hashes });
  }
  return out;
}

export function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (ArrayBuffer.isView(v)) return v;
  if (typeof v !== "object" || v === null) return v;
  return Object.fromEntries(
    Object.entries(v)
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, x]) => [k, canonical(x)]),
  );
}

export class Hash {
  readonly #sha = new Bun.CryptoHasher("sha1");
  add(v: unknown): this {
    this.#sha.update(JSON.stringify(canonical(v)));
    return this;
  }
  short(): string {
    return this.#sha.digest("hex").slice(0, 12);
  }
}
export const hashOf = (...parts: readonly unknown[]): string =>
  parts.reduce<Hash>((h, part) => h.add(part), new Hash()).short();

function hashesBy(hashes: string): Map<string, string> {
  const by = new Map<string, string>();
  const words = hashes.split(" ");
  for (let at = 0; at + 1 < words.length; at += 2) by.set(words[at] ?? "", words[at + 1] ?? "");
  return by;
}

export function changes(was: readonly Golden[], now: readonly Golden[]): string[] {
  const before = new Map(was.map((g) => [g.id, g] as const));
  const ids = new Set(now.map((g) => g.id));
  const out: string[] = [];
  for (const g of now) {
    const b = before.get(g.id);
    if (b === undefined) out.push(`+ ${goldenLine(g)}`);
    else if (b.says !== g.says) out.push(`  ${g.id}: ${b.says} -> ${g.says}`);
    else if (b.hashes !== g.hashes) {
      const old = hashesBy(b.hashes);
      const names = [...hashesBy(g.hashes)].filter(([name, h]) => old.get(name) !== h).map(([name]) => name);
      out.push(`  ${g.id}: ${g.says} (${names.join(" and ")} ${names.length === 1 ? "differs" : "differ"})`);
    }
  }
  out.push(...was.filter((g) => !ids.has(g.id)).map((g) => `- ${goldenLine(g)}`));
  return out;
}

export function tell(name: string, was: readonly Golden[], now: readonly Golden[]): void {
  const diff = changes(was, now);
  const shown = diff.slice(0, 40);
  const more = diff.length - shown.length;
  const head = `${name}: ${now.length}, ${diff.length === 0 ? "all as written" : `${diff.length} differ`}.`;
  console.log([head, ...shown, ...(more > 0 ? [`  and ${more} more`] : [])].join("\n"));
}
