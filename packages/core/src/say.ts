const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const THOUSANDTHS = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

const rounded = (v: number, places: number): number => {
  const by = 10 ** places;
  return (Math.sign(v) * Math.round(Math.abs(v) * by)) / by + 0;
};

export const whole = (v: number): string => WHOLE.format(rounded(v, 0));

export function num(v: number): string {
  const tenth = rounded(v, 1);
  return Math.abs(tenth) >= 10 || Number.isInteger(tenth) ? whole(tenth) : tenth.toFixed(1);
}

// A value that must not be rounded to a tenth.
export const exact = (v: number): string => THOUSANDTHS.format(rounded(v, 3));

/**
 * Power as a read-out says it: from 1,000 up a whole number, below it at most one decimal, with
 * separators. Every read-out of power says it so; where a player works a piece's power out (a clock's
 * card, the power book) it is said to the thousandth it is kept in (`exact`).
 */
export function powerText(v: number): string {
  const tenth = rounded(v, 1);
  return Math.abs(tenth) >= 1000 || Number.isInteger(tenth) ? whole(tenth) : tenth.toFixed(1);
}

export const aMinute = (v: number): string => `${num(v)} a minute`;

export const PER_MINUTE = "/min";

export function perMinute(v: number | readonly [number, number], of = ""): string {
  const [lo, hi] = typeof v === "number" ? [num(v), num(v)] : [num(v[0]), num(v[1])];
  return `${lo === hi ? lo : `${lo}–${hi}`}${of === "" ? "" : ` ${of}`} ${PER_MINUTE}`;
}

export const coinsText = (v: number): string => (rounded(v, 0) === 1 ? "1 Coin" : `${whole(v)} Coins`);

export const tilesText = (v: number): string => (rounded(v, 0) === 1 ? "1 tile" : `${whole(v)} tiles`);

export function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (minutes < 1) return "under 1 min";
  if (hours < 1) return `${minutes} min`;
  if (hours >= 100 || minutes % 60 === 0) return `${whole(hours)} h`;
  return `${hours} h ${minutes % 60} min`;
}

export function timeText(seconds: number): string {
  if (Math.round(seconds) < 60) return `${num(seconds)} s`;
  const all = Math.round(seconds);
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  if (h > 0) return m === 0 ? `${h} h` : `${h} h ${m} min`;
  return s === 0 ? `${m} min` : `${m} min ${s} s`;
}
