// Talk in a live room: what a line may be, and the skeleton the later gates compare. Pure: Leaf's
// live layer runs these on every line before it is queued for the moderator.

/** Why a line, or a use of an item, was not shown to anyone else. One closed set: the page words each. */
export const HELD = [
  "closed",
  "members_only",
  "muted",
  "slow_down",
  "too_long",
  "link",
  "barred",
  "unkind",
  "resting",
  // A use of an item (live version 5): they hold none of it, or used it too lately (`until` says when they may again).
  "not_held",
  "waiting",
] as const;
export type Held = (typeof HELD)[number];

/** A line said in a room, as every page in it is told it (`said`) and a joiner reads it (`welcome.lines`). */
export interface Line {
  readonly n: number;
  readonly player: string;
  readonly name: string;
  readonly text: string;
  readonly at: number;
}

/** The longest line the moderator Worker judges, in UTF-16 code units: a line over it is `too_long` whatever `most` says. */
export const MOST_UNITS = 400;

export interface Rate {
  readonly rate: number;
  readonly burst: number;
}

/** The `talk` tuning: everything that decides who may talk and what is held. Changed at runtime by staff. */
export interface TalkData {
  readonly open: boolean;
  readonly who: "everyone" | "members";
  /** The most graphemes a line may have. */
  readonly most: number;
  /** Lines a second, and at once, for one player. */
  readonly pace: Rate;
  /** The same line (by its skeleton) again from one player within this is `slow_down`. */
  readonly same: { readonly seconds: number };
  /** Lines a second, and at once, for one room. */
  readonly room: Rate;
  /** A verdict at or over this is `unkind`. */
  readonly hold_at: number;
  readonly cache: { readonly size: number; readonly hours: number };
  /** Moderator calls a UTC day: for all players, and for one. */
  readonly day: { readonly calls: number; readonly each: number };
  /** `count` strikes within `minutes` mute for `mute_minutes`, four times longer each repeat that UTC day. */
  readonly strikes: { readonly count: number; readonly minutes: number; readonly mute_minutes: number };
  /** What a joiner is told of the room's lines: the last `lines` within `minutes`. */
  readonly history: { readonly lines: number; readonly minutes: number };
  readonly keep_days: number;
  /** Words held whatever the moderator says, compared by skeleton (`fold`): write them plainly. */
  readonly barred: readonly string[];
}

export const STRIKING: ReadonlySet<string> = new Set(["hate", "harassment", "sexual", "self_harm"]);

export const TALK_DEFAULT: TalkData = {
  open: false,
  who: "everyone",
  most: 200,
  pace: { rate: 0.5, burst: 4 },
  same: { seconds: 30 },
  room: { rate: 4, burst: 12 },
  hold_at: 0.5,
  cache: { size: 5000, hours: 24 },
  day: { calls: 15_000, each: 400 },
  strikes: { count: 3, minutes: 10, mute_minutes: 10 },
  history: { lines: 20, minutes: 5 },
  keep_days: 30,
  // prettier-ignore
  barred: ["nigger", "nigga", "faggot", "kike", "tranny", "wetback", "raghead", "chingchong"],
};

/** How much longer each strike mute on one UTC day is than the one before. */
export const MUTE_GROWTH = 4;

/** A strike mute's length: `mute_minutes`, four times longer for each earlier one that day. */
export const muteMinutes = (data: TalkData, earlierToday: number): number =>
  data.strikes.mute_minutes * MUTE_GROWTH ** Math.max(0, earlierToday);

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

// A joiner is kept only between two pictographs, where it makes one emoji of them (a family, a job).
const UNSEEN =
  /(?<!\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])?)\u200D|\u200D(?!\p{Extended_Pictographic})|(?!\u200D)[\p{Cc}\p{Cf}\u115F\u1160\u3164\uFFA0\u2800]/gu;

export type Tidied =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly why: "too_long" | "empty" };

/** A line as it is shown: NFKC, no control or invisible characters, runs of space as one, at most `most` graphemes. */
export function tidy(text: string, most: number): Tidied {
  const shown = text.normalize("NFKC").replace(/\s+/g, " ").replace(UNSEEN, "").replace(/ {2,}/g, " ").trim();
  if (shown === "") return { ok: false, why: "empty" };
  if (shown.length > MOST_UNITS) return { ok: false, why: "too_long" };
  let count = 0;
  for (const _ of graphemes.segment(shown)) if (++count > most) return { ok: false, why: "too_long" };
  return { ok: true, text: shown };
}

// prettier-ignore
const LOOKS: Readonly<Record<string, string>> = {
  // Digits and signs written for letters.
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "6": "g", "7": "t", "8": "b", "9": "g",
  "@": "a", "$": "s", "€": "e",
  // Cyrillic.
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x",
  ѕ: "s", і: "i", ј: "j", ԁ: "d", ӏ: "l", һ: "h", ԛ: "q", ԝ: "w", ү: "y", ь: "b", г: "r", п: "n",
  // Greek.
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
  ω: "w", μ: "u", γ: "y",
  // Latin letters outside a to z, and small capitals.
  ı: "i", ɩ: "i", ł: "l", ø: "o", đ: "d", ŋ: "n", ß: "ss", æ: "ae", œ: "oe", ɡ: "g",
  ᴀ: "a", ʙ: "b", ᴄ: "c", ᴅ: "d", ᴇ: "e", ɢ: "g", ʜ: "h", ɪ: "i", ᴊ: "j", ᴋ: "k", ʟ: "l", ᴍ: "m",
  ɴ: "n", ᴏ: "o", ᴘ: "p", ʀ: "r", ꜱ: "s", ᴛ: "t", ᴜ: "u", ᴠ: "v", ᴡ: "w", ʏ: "y", ᴢ: "z",
};

/** The letters a to z a text spells, with look-alikes and digits read as letters, everything else dropped. */
function letters(text: string): string {
  let out = "";
  // `!` and `|` are an i only before a letter or digit: after one they are punctuation.
  const plain = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[!|](?=[\p{L}\p{N}])/gu, "i");
  for (const c of plain) {
    const read = LOOKS[c] ?? (c >= "a" && c <= "z" ? c : "");
    out += read;
  }
  return out;
}

const once = (spelt: string): string => spelt.replace(/(.)\1+/g, "$1");

/**
 * A line's skeleton: its letters (`letters`) with every run of one letter as one. Two lines that
 * differ only in case, spacing, separators, repeats, look-alikes or digits for letters share it.
 */
export const fold = (text: string): string => once(letters(text));

/** The skeletons of barred words, as `barred` compares them. */
export const barredSet = (words: readonly string[]): ReadonlySet<string> =>
  new Set(words.map(fold).filter((s) => s !== ""));

// The longest stretch of neighbouring words read as one, in letters: spaced-out words are rejoined up to it.
const MOST_JOINED = 24;

/**
 * Whether a line says a barred word: a word, or neighbouring words run together (so "n i g" or
 * "nig ger" is read whole), whose skeleton is a barred one, or one with an `s` or `z` after it.
 * Words are compared whole, never as part of a longer one, so a word that holds one is not barred.
 */
export function barredIn(text: string, barred: ReadonlySet<string>): boolean {
  if (barred.size === 0) return false;
  const words = text
    .split(/\s+/)
    .map(letters)
    .filter((w) => w !== "");
  for (let from = 0; from < words.length; from++) {
    let joined = "";
    for (let to = from; to < words.length; to++) {
      joined += words[to];
      if (joined.length > MOST_JOINED) break;
      const skeleton = once(joined);
      if (barred.has(skeleton) || (/[sz]$/.test(skeleton) && barred.has(skeleton.slice(0, -1)))) return true;
    }
  }
  return false;
}

// Top-level domains a link is written with. Those that are words, too, count only written against the name.
const NAMES = "com|net|org|io|xyz|ly|de|uk|biz|cc|ws|gd|eu|nl|pl|ca";
const WORDS = "gg|gl|fr|ai|tv|ru|sh|me|co|to|be|us|so|app|dev|link|shop|store|club|live|fun|top|info|online|site";
const LINKS = [
  /\b(?:https?|ftp)\s*:\s*\/\s*\//,
  /\bwww\s*\./,
  new RegExp(`\\b[a-z0-9][a-z0-9-]{0,62}\\.(?:${NAMES}|${WORDS})\\b`),
  new RegExp(`\\b[a-z0-9][a-z0-9-]{0,62}\\s*\\.\\s*(?:${NAMES})\\b`),
  /\b\d{1,3}(?:\s*\.\s*\d{1,3}){3}\b/,
];
const INVITES = ["discordgg", "discordcominvite", "discordappcominvite"];

/** Whether a line holds a link or an invite, however it is spaced or spelt: `(dot)`, full stops of other scripts, look-alikes. */
export function hasLink(text: string): boolean {
  const plain = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u3002\uff61\u2024\u2e33]/g, ".")
    .replace(/\s*[([{]\s*(?:dot|\.)\s*[)\]}]\s*/g, ".")
    .replace(new RegExp(`\\s+dot\\s+(?=(?:${NAMES})\\b)`, "g"), ".");
  if (LINKS.some((link) => link.test(plain))) return true;
  const skeleton = letters(text);
  return INVITES.some((invite) => skeleton.includes(invite));
}
