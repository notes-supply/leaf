import { el } from "./dom.ts";

const sheets = { where: "all" };
export const sheetsWhere = (query: string): void => {
  sheets.where = query;
};
export const sheetScreen = (): boolean => window.matchMedia(sheets.where).matches;

const probes = new Map<string, HTMLElement>();

export function length(name: string): number {
  const had = probes.get(name);
  const probe = had?.isConnected ? had : el("div", "k-probe", { "aria-hidden": "true" });
  if (probe !== had) {
    probe.style.height = `var(${name}, 0px)`;
    document.body.append(probe);
    probes.set(name, probe);
  }
  return probe.getBoundingClientRect().height;
}

export function fitHead(card: HTMLElement): boolean {
  const head = card.querySelector<HTMLElement>(".k-info-head");
  const last = head?.lastElementChild;
  if (!head || !last) return false;
  // A short description fits beside the picture. Beyond two lines on a sheet, give it the
  // full width of the scrolling middle so the head cannot push the actions off the bottom.
  const tag = head.querySelector<HTMLElement>(".k-info.sheet .k-info-tag.k-d");
  const middle = tag && card.querySelector(".k-info-mid");
  const moved = tag !== null && middle !== null && tag.offsetHeight > 2 * parseFloat(getComputedStyle(tag).lineHeight);
  if (moved) middle.prepend(tag);
  const cramped = (): boolean => last.getBoundingClientRect().right > head.getBoundingClientRect().right + 1;
  if (!cramped()) return moved;
  head.classList.add("tight");
  if (cramped() && head.querySelector(".k-info-back")) head.classList.add("tighter");
  return true;
}
