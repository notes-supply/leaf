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
  const cramped = (): boolean => last.getBoundingClientRect().right > head.getBoundingClientRect().right + 1;
  if (!cramped()) return false;
  head.classList.add("tight");
  if (cramped() && head.querySelector(".k-info-back")) head.classList.add("tighter");
  return true;
}
