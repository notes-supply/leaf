import { afterEach, expect, test } from "bun:test";

import { el } from "@sequoia-leaf/kit/dom.ts";
import { aPage } from "@sequoia-leaf/kit/standin.ts";
import { BANNERS, type Counters } from "@sequoia-leaf/pulls";

import { FAQ_TITLE, makeFaq } from "./grovefaq.ts";
import { pityPlaque } from "./grovepity.ts";
import { pityFaq } from "./pityfaq.ts";
import { EVERGREEN, type Showing } from "./pulls.ts";

const showing = (n: number, name: string, title: string): Showing => {
  const row = BANNERS[n] ?? BANNERS[0];
  if (!row) throw new Error("no banners");
  return { id: row.id, until: row.until, name, title, person: null, headliner: row.headliner };
};
/** Four banners open, as from 6 December: a member's, then three by the set's own figures. */
const FOUR = [
  showing(0, "GaztheCat", "GaztheCat"),
  showing(1, "Commodore", "Groot Night"),
  showing(2, "Yule", "Penguin Month"),
  showing(3, "Leetanns", "Up The Tree"),
];

let page: { done: () => void } | null = null;
afterEach(() => {
  page?.done();
  page = null;
});

/** The Grove's words (the plaque and a pull button) and its panel, with the questions over them, for the pool `on`. */
function grove(on: { banner: Showing | null; counters: Counters }) {
  const p = aPage();
  page = p;
  const words = el("div", "grove-words");
  const panel = el("div", "k-panel grove-panel", { hidden: true });
  p.body.append(words, panel);
  const faq = makeFaq(panel, words, {
    banner: () => on.banner,
    shown: () => FOUR,
    view: () => ({ counters: { banner: on.counters, grove: { top: 0, mid: 0, owed: false } } }),
  });
  const pull = el("button", "k-btn leaf grove-pull", { text: "Pull 10" });
  words.append(pityPlaque(on.counters, on.banner, FOUR.length, faq.open), pull);
  const ask = words.querySelector<HTMLElement>(".grove-pity-faq");
  if (!ask) throw new Error("no ?");
  ask.focus();
  return { words, panel, faq, pull, ask };
}

/** What the panel shows: its title, the pool's name, then each question and its answer. */
function read(panel: HTMLElement): string[] {
  const [head, body] = [...panel.childNodes];
  const title = [...(head?.childNodes ?? [])][0]?.textContent ?? "";
  const [pool, ...asked] = [...(body?.childNodes ?? [])];
  return [title, pool?.textContent ?? "", ...asked.flatMap((qa) => [...qa.childNodes].map((n) => n.textContent ?? ""))];
}
const expected = (pool: string, name: string | null, owed = false): string[] => [
  FAQ_TITLE,
  pool,
  ...pityFaq({ name, banners: FOUR.length, owed }).flatMap(({ q, a }) => [q, a.join(" ")]),
];

test("the ? opens the questions for the pool on show over the words, so no pull button can be pressed", () => {
  const on = { banner: FOUR[0] ?? null, counters: { top: 43, mid: 0, owed: false } };
  const { words, panel, faq, pull, ask } = grove(on);
  expect(faq.isOpen()).toBe(false);
  ask.dispatchEvent(new Event("click"));
  expect(faq.isOpen()).toBe(true);
  expect(panel.hidden).toBe(false);
  expect(read(panel)).toEqual(expected("GaztheCat", "GaztheCat"));
  // A dialog named by its title, over words that cannot be pressed or reached: the pull buttons among them.
  expect(panel.getAttribute("role")).toBe("dialog");
  expect(panel.getAttribute("aria-labelledby")).toBe("grove-faq-title");
  expect(words.inert).toBe(true);
  expect(words.contains(pull)).toBe(true);
  // The keyboard goes into it, to its way out.
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Close");
  // Pressed again, the ? (were it reached) opens nothing more.
  faq.open();
  expect(read(panel)).toEqual(expected("GaztheCat", "GaztheCat"));
});

test("a switch of pool in the chooser while the questions are open shows that pool's answers", () => {
  const on: { banner: Showing | null; counters: Counters } = {
    banner: FOUR[0] ?? null,
    counters: { top: 43, mid: 0, owed: true },
  };
  const { panel, faq, ask } = grove(on);
  ask.dispatchEvent(new Event("click"));
  expect(read(panel)).toEqual(expected("GaztheCat", "GaztheCat", true));
  on.banner = FOUR[2] ?? null;
  faq.render();
  expect(read(panel)).toEqual(expected("Penguin Month", "Yule", true));
  on.banner = null;
  faq.render();
  expect(read(panel)).toEqual(expected(EVERGREEN, null));
});

test("closing puts the questions away, lets the words be pressed again, and gives the keyboard back to the ?", () => {
  const on = { banner: FOUR[1] ?? null, counters: { top: 5, mid: 0, owed: false } };
  const { words, panel, faq, ask } = grove(on);
  ask.dispatchEvent(new Event("click"));
  const close = [...([...panel.childNodes][0]?.childNodes ?? [])][1];
  close?.dispatchEvent(new Event("click"));
  expect(faq.isOpen()).toBe(false);
  expect(panel.hidden).toBe(true);
  expect(panel.childNodes).toHaveLength(0);
  expect(panel.getAttribute("role")).toBeNull();
  expect(words.inert).toBe(false);
  expect(document.activeElement).toBe(ask);
  // Put away twice, it does nothing the second time.
  faq.close();
  expect(document.activeElement).toBe(ask);
});
