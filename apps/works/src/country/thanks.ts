import { isRecord } from "@sequoia-leaf/kit/net.ts";

export interface Plaque {
  readonly name: string;
  readonly text: string;
  /** The site its member holds now, if any. */
  readonly site: number | null;
}
export interface Thanks {
  readonly title: string;
  readonly from: string;
  readonly plaques: readonly Plaque[];
}

export function readThanks(v: unknown): Thanks | null {
  if (!isRecord(v) || typeof v.title !== "string" || typeof v.from !== "string" || !Array.isArray(v.plaques))
    return null;
  const plaques: Plaque[] = [];
  for (const p of v.plaques) {
    if (
      !isRecord(p) ||
      typeof p.name !== "string" ||
      typeof p.text !== "string" ||
      (p.site !== undefined &&
        p.site !== null &&
        (typeof p.site !== "number" || !Number.isSafeInteger(p.site) || p.site < 0))
    )
      return null;
    plaques.push({ name: p.name, text: p.text, site: p.site ?? null });
  }
  return { title: v.title, from: v.from, plaques };
}

type Part = "title" | "name" | "text" | "from";
export type PrintedLine = { kind: Part; words: string };
type Fits = (text: string, bold: boolean) => boolean;

function linesOf(words: string, bold: boolean, fits: Fits) {
  const lines: string[] = [];
  let row = "";
  for (const token of words.match(/\r\n|[\r\n]|[^\S\r\n]+|\S+/gu) ?? []) {
    if (token[0] === "\r" || token[0] === "\n") {
      lines.push(row + token);
      row = "";
      continue;
    }
    if (fits(row + token, bold) || (row && /^\s+$/u.test(token))) {
      row += token;
      continue;
    }
    if (row) lines.push(row);
    row = token;
    if (fits(row, bold)) continue;
    row = "";
    for (const { segment } of new Intl.Segmenter().segment(token)) {
      if (row && !fits(row + segment, bold)) {
        lines.push(row);
        row = "";
      }
      row += segment;
    }
  }
  if (row) lines.push(row);
  return lines;
}
export function sheets(board: Thanks, index: number, height: number, fits: Fits) {
  const plaque = board.plaques[index];
  if (!plaque) return [];
  const pages: PrintedLine[][] = [];
  let page: PrintedLine[] = [];
  const place = (kind: Part, words: string) => {
    const rows = linesOf(words, kind === "name" || kind === "title", fits);
    if (
      page.length &&
      height > 1 &&
      ((kind === "name" && page.length + rows.length >= height) ||
        (kind === "from" && page.length + rows.length > height))
    )
      page = [];
    for (const words of rows) {
      if (page.length >= height) page = [];
      if (!page.length) pages.push(page);
      page.push({ kind, words });
    }
  };
  if (index === 0) place("title", board.title);
  place("name", plaque.name);
  place("text", plaque.text);
  if (index === board.plaques.length - 1) place("from", board.from);
  return pages;
}
