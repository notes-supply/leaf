import { describe, expect, it } from "bun:test";

import { barredIn, barredSet, fold, hasLink, MOST_UNITS, muteMinutes, TALK_DEFAULT, tidy } from "./talk.ts";

// Written with escapes so the invisible characters these tests are about can be seen here.
const ZWSP = "\u200B";
const ZWNJ = "\u200C";
const WORD_JOINER = "\u2060";
const SOFT_HYPHEN = "\u00AD";
const HANGUL_FILLER = "\u3164";
const ZWJ = "\u200D";

const barred = barredSet(TALK_DEFAULT.barred);
const isBarred = (text: string) => barredIn(text, barred);

describe("tidy", () => {
  it("collapses spaces and line breaks and trims the ends", () => {
    expect(tidy("  hello \n\t  there  ", 200)).toEqual({ ok: true, text: "hello there" });
  });

  it("drops zero-width, control and filler characters", () => {
    const text = `he${ZWSP}l${ZWNJ}l${WORD_JOINER}o${SOFT_HYPHEN}\u0007 ${HANGUL_FILLER}there`;
    expect(tidy(text, 200)).toEqual({ ok: true, text: "hello there" });
  });

  it("keeps the joiner inside an emoji and drops it between letters", () => {
    const family = `👨${ZWJ}👩${ZWJ}👧`;
    expect(tidy(`a${ZWJ}b ${family}`, 200)).toEqual({ ok: true, text: `ab ${family}` });
  });

  it("writes wide and styled letters as plain ones (NFKC)", () => {
    expect(tidy("ｈｅｌｌｏ 𝐰𝐨𝐫𝐥𝐝", 200)).toEqual({ ok: true, text: "hello world" });
  });

  it("refuses a line of nothing but space and invisible characters", () => {
    expect(tidy(` ${ZWSP}${HANGUL_FILLER} \n`, 200)).toEqual({ ok: false, why: "empty" });
  });

  it("counts graphemes, so an emoji of several code points is one", () => {
    const family = `👨${ZWJ}👩${ZWJ}👧`;
    expect(tidy(family.repeat(3), 3).ok).toBe(true);
    expect(tidy(family.repeat(4), 3)).toEqual({ ok: false, why: "too_long" });
  });

  it("refuses a line longer than the moderator judges, whatever the grapheme count", () => {
    const marks = `a${"\u0301".repeat(MOST_UNITS + 1)}`;
    expect(tidy(marks, 200)).toEqual({ ok: false, why: "too_long" });
  });
});

describe("fold", () => {
  it("gives one skeleton for case, spacing, separators and repeats", () => {
    const skeleton = fold("hello");
    for (const text of ["HELLO", "h e l l o", "h.e-l_l*o", "heeeeelllllooooo", "H-E-L-L-O!!!"]) {
      expect(fold(text)).toBe(skeleton);
    }
  });

  it("reads digits and signs written for letters", () => {
    expect(fold("h3ll0")).toBe(fold("hello"));
    expect(fold("$tup1d")).toBe(fold("stupid"));
    expect(fold("@ss")).toBe(fold("ass"));
    expect(fold("n!ce")).toBe(fold("nice"));
  });

  it("reads look-alike letters of other scripts, accents and small capitals", () => {
    expect(fold("hеllо")).toBe(fold("hello")); // Cyrillic е and о
    expect(fold("ηέλλο")).not.toBe(fold("hello"));
    expect(fold("héllö")).toBe(fold("hello"));
    expect(fold("ʜᴇʟʟᴏ")).toBe(fold("hello"));
    expect(fold("ⓗⓔⓛⓛⓞ")).toBe(fold("hello"));
  });

  it("drops zero-width characters", () => {
    expect(fold(`he${ZWSP}l${ZWNJ}lo`)).toBe(fold("hello"));
  });
});

describe("barredIn", () => {
  it("holds a barred word", () => {
    expect(isBarred("you are a faggot")).toBe(true);
  });

  it("holds it spaced out, or split across words", () => {
    expect(isBarred("you f a g g o t")).toBe(true);
    expect(isBarred("you fag got")).toBe(true);
    expect(isBarred("you f.a.g.g.o.t")).toBe(true);
  });

  it("holds it with letters repeated", () => {
    expect(isBarred("faaaaggggooottt")).toBe(true);
  });

  it("holds it in look-alike letters and digits", () => {
    expect(isBarred("fаggоt")).toBe(true); // Cyrillic а and о
    expect(isBarred("f4gg0t")).toBe(true);
    expect(isBarred("ᶠaggot".normalize("NFKC"))).toBe(true);
  });

  it("holds it with zero-width characters inside", () => {
    expect(isBarred(`fa${ZWSP}gg${ZWNJ}ot`)).toBe(true);
  });

  it("holds it as a plural", () => {
    expect(isBarred("faggots")).toBe(true);
  });

  it("does not hold a word that only holds a barred one, or words that only run together into one", () => {
    expect(isBarred("scunthorpe and the kikeriki rooster")).toBe(false);
    expect(isBarred("big gerbil")).toBe(false);
    expect(isBarred("that was a good game")).toBe(false);
  });

  it("reads staff's words as written, through the same fold", () => {
    const words = barredSet(["Hoo-Ligan"]);
    expect(barredIn("h0011gan", words)).toBe(false);
    expect(barredIn("h o o l i g a n", words)).toBe(true);
  });

  it("holds nothing when nothing is barred", () => {
    expect(barredIn("faggot", new Set())).toBe(false);
  });
});

describe("hasLink", () => {
  it("finds addresses, bare domains and IP addresses", () => {
    for (const text of [
      "see https://example.org/x",
      "go to www.example.net",
      "free stuff at scam.xyz now",
      "join play.wynncraft.com",
      "lol.gg",
      "connect to 192.168.0.1",
    ])
      expect([text, hasLink(text)]).toEqual([text, true]);
  });

  it("finds them spaced out, with (dot), other scripts' full stops, wide letters and zero-width characters", () => {
    for (const text of [
      "google . com",
      "google (dot) com",
      "google [.] com",
      "google dot com",
      "google。com",
      "ｇｏｏｇｌｅ．ｃｏｍ",
      `goo${ZWSP}gle.com`,
      "https : // x",
    ])
      expect([text, hasLink(text)]).toEqual([text, true]);
  });

  it("finds Discord invites however they are written", () => {
    for (const text of ["discord.gg/abc", "d i s c o r d . g g / abc", "DISCORD gg/abc", "discord.com/invite/abc"])
      expect([text, hasLink(text)]).toEqual([text, true]);
  });

  it("does not take ordinary chat for a link", () => {
    for (const text of [
      "gg",
      "that was close. gg",
      "ok. gl hf",
      "e.g. this one",
      "i.e. that one",
      "3.5 stars",
      "on version 1.20.4",
      "lol. fr fr",
      "ok. me too",
      "dot com bubble",
    ])
      expect([text, hasLink(text)]).toEqual([text, false]);
  });
});

describe("muteMinutes", () => {
  it("is four times longer for each strike mute earlier that day", () => {
    expect([0, 1, 2].map((n) => muteMinutes(TALK_DEFAULT, n))).toEqual([10, 40, 160]);
  });
});
