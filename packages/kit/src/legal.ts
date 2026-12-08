import { el } from "./dom.ts";

export const LEGAL_LINKS = [
  { word: "Privacy", url: "https://legal.notes.supply/games/leaf/privacy" },
  { word: "Terms", url: "https://legal.notes.supply/games/leaf/terms" },
] as const;

export function legalLinks(open?: (url: string) => void): HTMLElement {
  return el(
    "nav",
    "k-settings-legal",
    { "aria-label": "Privacy and terms" },
    ...LEGAL_LINKS.map(({ word, url }) =>
      el("a", "", {
        href: url,
        target: "_blank",
        rel: "noopener",
        text: word,
        onclick: open
          ? (e: Event) => {
              e.preventDefault();
              open(url);
            }
          : null,
      }),
    ),
  );
}
