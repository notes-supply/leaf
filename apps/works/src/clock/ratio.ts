/**
 * Whole-number fractions, for a clock that is exact: 37.5 a minute and 100/3 percent are kept as
 * they are, never as a rounded decimal. And the sums a field takes ("45/2", "120/140*100",
 * "(30+15)/2"), worked out as fractions.
 *
 * Nothing of the page or the rules is here: `clock.ts` says what a clock means.
 */

/** A fraction in lowest terms, its denominator above 0. */
export interface Ratio {
  readonly n: bigint;
  readonly d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const rest = x % y;
    x = y;
    y = rest;
  }
  return x;
}

/** `n` over `d` in lowest terms. Nothing is over 0. */
export function ratio(n: bigint | number, d: bigint | number = 1): Ratio {
  const top = BigInt(n);
  const under = BigInt(d);
  if (under === 0n) throw new RangeError("A fraction over 0");
  const by = gcd(top, under) * (under < 0n ? -1n : 1n);
  return { n: top / by, d: under / by };
}

export const plus = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.d + b.n * a.d, a.d * b.d);
export const minus = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.d - b.n * a.d, a.d * b.d);
export const times = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.n, a.d * b.d);
/** `a` over `b`, or null over 0. */
export const over = (a: Ratio, b: Ratio): Ratio | null => (b.n === 0n ? null : ratio(a.n * b.d, a.d * b.n));
/** Below 0 where `a` is the lesser, above where it is the greater, 0 where they are the same. */
export function compare(a: Ratio, b: Ratio): number {
  const by = a.n * b.d - b.n * a.d;
  return by < 0n ? -1 : by > 0n ? 1 : 0;
}
export const same = (a: Ratio, b: Ratio): boolean => a.n === b.n && a.d === b.d;
/** A fraction as a number, for where it is drawn: never for what is kept. */
export const asNumber = (r: Ratio): number => Number(r.n) / Number(r.d);

/** A fraction as the two whole numbers a command takes, or null where either is too large to be one exactly. */
export function pair(r: Ratio): readonly [n: number, d: number] | null {
  const safe = BigInt(Number.MAX_SAFE_INTEGER);
  return r.n > safe || r.n < -safe || r.d > safe ? null : [Number(r.n), Number(r.d)];
}

// ---------- sums ----------

/** What a field's text comes to: a fraction; nothing yet (more typed may finish it); or not a sum. */
export type Sum =
  { readonly ok: true; readonly value: Ratio } | { readonly ok: false; readonly why: "unfinished" | "bad" };

/** No sum a player types is longer. */
const LONGEST = 40;
/** A number (its point a point or a comma, as a number pad may have either), a sign or a bracket, after any spaces. */
const TOKEN = /\s*(\d+(?:[.,]\d*)?|[.,]\d+|[-+*/()])/y;

type Got = Ratio | "unfinished" | "bad";
interface Tokens {
  readonly list: readonly string[];
  at: number;
}

/** A sum's numbers, signs and brackets in order, or null where anything else is in it. */
function tokens(text: string): string[] | null {
  const list: string[] = [];
  let end = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(text); m; m = TOKEN.exec(text)) {
    list.push(m[1] ?? "");
    end = TOKEN.lastIndex;
  }
  return text.slice(end).trim() === "" ? list : null;
}

/** Digits with a point as a fraction: "37.5" is 75/2. */
function decimal(text: string): Ratio {
  const [whole = "", after = ""] = text.replace(",", ".").split(".");
  return ratio(BigInt(`${whole}${after}`), 10n ** BigInt(after.length));
}

function atom(t: Tokens): Got {
  const tok = t.list[t.at];
  if (tok === undefined) return "unfinished";
  t.at++;
  if (tok === "-" || tok === "+") {
    const v = atom(t);
    return typeof v === "string" || tok === "+" ? v : ratio(-v.n, v.d);
  }
  if (tok !== "(") return /\d/.test(tok) ? decimal(tok) : "bad";
  const inside = added(t);
  if (typeof inside === "string") return inside;
  const close = t.list[t.at];
  if (close === undefined) return "unfinished";
  t.at++;
  return close === ")" ? inside : "bad";
}

/** One level of a sum: parts joined by either of two signs, worked from the left. */
function joined(
  t: Tokens,
  part: (t: Tokens) => Got,
  signs: string,
  join: (a: Ratio, b: Ratio, sign: string) => Got,
): Got {
  let left = part(t);
  for (let sign = t.list[t.at]; typeof left !== "string" && sign !== undefined && signs.includes(sign);) {
    t.at++;
    const right = part(t);
    if (typeof right === "string") return right;
    left = join(left, right, sign);
    sign = t.list[t.at];
  }
  return left;
}

// Over 0 is nothing yet: "45/0" is on its way to "45/0.5".
const byOrOver = (a: Ratio, b: Ratio, sign: string): Got => (sign === "*" ? times(a, b) : (over(a, b) ?? "unfinished"));
const plusOrMinus = (a: Ratio, b: Ratio, sign: string): Got => (sign === "+" ? plus(a, b) : minus(a, b));
const multiplied = (t: Tokens): Got => joined(t, atom, "*/", byOrOver);
function added(t: Tokens): Got {
  return joined(t, multiplied, "+-", plusOrMinus);
}

/**
 * What a field's text comes to. Digits, a point or a comma, `+ - * /` and brackets, with spaces
 * anywhere between; anything else is not a sum. The answer is exact: "100/3" is a third of 100.
 */
export function sum(text: string): Sum {
  const list = text.length > LONGEST ? null : tokens(text);
  if (list === null) return { ok: false, why: "bad" };
  const t: Tokens = { list, at: 0 };
  const value = added(t);
  if (typeof value === "string") return { ok: false, why: value };
  return t.at < list.length ? { ok: false, why: "bad" } : { ok: true, value };
}

// ---------- saying a fraction ----------

/** After digits that go on. */
export const MORE = "…";
/** A fraction is shown to this many decimals, and to fewer once its whole part is long: this many digits in all. */
const PLACES = 4;
const DIGITS = 7;

function digits(r: Ratio): { readonly text: string; readonly ends: boolean } {
  const below = r.n < 0n;
  const n = below ? -r.n : r.n;
  const whole = String(n / r.d);
  const most = Math.min(PLACES, Math.max(1, DIGITS - whole.length));
  let left = n % r.d;
  let after = "";
  for (let i = 0; i < most && left !== 0n; i++) {
    left *= 10n;
    after += String(left / r.d);
    left %= r.d;
  }
  return { text: `${below ? "-" : ""}${whole}${after === "" ? "" : `.${after}`}`, ends: left === 0n };
}

/**
 * A fraction as a field shows it at rest: all its digits where they end within four decimals
 * ("37.5"), else its first four and the mark that they go on ("33.3333…"). The digits are the
 * fraction's own, cut, never rounded up.
 */
export function shown(r: Ratio): string {
  const { text, ends } = digits(r);
  return ends ? text : `${text}${MORE}`;
}

/** A fraction as it is typed to say it exactly: its digits where `shown` gives them all, else one number over another ("100/3"). */
export function typed(r: Ratio): string {
  const { text, ends } = digits(r);
  return ends ? text : `${r.n}/${r.d}`;
}
