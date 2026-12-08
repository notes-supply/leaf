export type Tone = "plain" | "number" | "mend" | "physical" | "magic" | "true";
export interface Piece {
  readonly tone: Tone;
  readonly text: string;
}

const NUMBER = /[+-]?\d+(?:\.\d+)?(?:%\/s|%|s\b|rd\b|-hex\b)?/y;
const WORD = /[A-Za-z']+/y;
const MENDS = new Set(["heal", "heals", "shield", "shields"]);
const KINDS: Readonly<Record<string, Tone>> = { physical: "physical", magic: "magic", true: "true" };

export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let plain = "";
  let mendNext = false;
  const flush = (): void => {
    if (plain) out.push({ tone: "plain", text: plain });
    plain = "";
  };
  let at = 0;
  while (at < text.length) {
    NUMBER.lastIndex = at;
    const n = NUMBER.exec(text);
    const startsWord = at > 0 && /[A-Za-z]/.test(text[at - 1] ?? "");
    if (n && !startsWord && /\d/.test(n[0])) {
      flush();
      out.push({ tone: mendNext ? "mend" : "number", text: n[0] });
      mendNext = false;
      at += n[0].length;
      continue;
    }
    WORD.lastIndex = at;
    const w = WORD.exec(text);
    if (w) {
      const word = w[0];
      const kind = KINDS[word.toLowerCase()];
      if (kind) {
        flush();
        out.push({ tone: kind, text: word });
      } else {
        plain += word;
        if (MENDS.has(word.toLowerCase())) mendNext = true;
      }
      at += word.length;
      continue;
    }
    if (text[at] === ".") mendNext = false;
    plain += text[at] ?? "";
    at++;
  }
  flush();
  return out;
}
