import { browserOf, type FreezeReport, type PageReport, PAGES } from "@sequoia-leaf/core/page-errors.ts";

import { Scope } from "./scope.ts";
import { inTown } from "./shell.ts";
import { startWorker } from "./worker.ts";

const names = new Map<string, FreezeReport["press"]>([
  ["Map", "map"],
  ["Yard", "yard"],
  ["Go", "go"],
  ["Go home", "go"],
  ["Home", "home"],
  ["Build here", "build"],
  ["Back to town", "town"],
  ["The Works", "works"],
  ["Go in", "works"],
  ["Close", "close"],
]);

/** No raw key, label or target crosses the boundary. */
export function action(label: string): FreezeReport["press"] {
  return names.get(label) ?? (label.startsWith("Take for ") ? "take" : "button");
}

function pageOf(doc: Document): PageReport | null {
  const script = doc.querySelector<HTMLScriptElement>("script[data-guard]");
  const page = PAGES.find((p) => p === script?.dataset["page"]);
  if (!page || !script) return null;
  const { version, build } = script.dataset;
  return { page, version: version ?? "", browser: browserOf(navigator.userAgent), ...(build && { build }) };
}

function view(doc: Document, { page }: PageReport): FreezeReport["view"] {
  if (page !== "works") return page;
  const classes = doc.body?.classList;
  return classes?.contains("c-picking") ? "gates" : classes?.contains("on-map") ? "map" : "yard";
}

/** One worker for the whole tab. It must outlive the game's frame when Town takes it down. */
export function watchTab(): void {
  // Discord embeds Town itself. Only the game behind Town's door shares its parent's worker.
  if (inTown()) return;
  const top = pageOf(document);
  if (!top) return;
  const scope = new Scope();
  const worker = startWorker(
    "../freeze",
    scope,
    () => {},
    () => scope.close(),
  );
  if (!worker) return;
  let last: FreezeReport = { ...top, kind: "freeze", press: "open", view: view(document, top), presses: 0 };
  const beat = () => worker.send(document.hidden ? null : last);
  function listen(doc: Document, page: PageReport) {
    const realm = doc.defaultView;
    if (!realm) return;
    const events = new Scope();
    const record = (press: FreezeReport["press"]) => {
      last = { ...page, kind: "freeze", view: view(doc, page), press, presses: Math.min(1_000_000, last.presses + 1) };
      beat();
    };
    // These listeners belong to the frame's document. Holding them in the top scope would retain old yards.
    events.on(
      doc,
      "pointerdown",
      (e) => {
        const b = e.target instanceof realm.Element ? e.target.closest("button") : null;
        record(b ? action(b.getAttribute("aria-label") ?? b.textContent.trim()) : "board");
      },
      { capture: true },
    );
    events.on(
      doc,
      "keydown",
      (e) => {
        if (!e.repeat && !(e.target instanceof realm.Element && e.target.closest("input,textarea,[contenteditable]")))
          record("key");
      },
      { capture: true },
    );
    events.on(doc, "wheel", () => record("wheel"), { passive: true, capture: true });
  }
  listen(document, top);
  scope.on(
    document,
    "load",
    (e) => {
      if (!(e.target instanceof HTMLIFrameElement) || !e.target.classList.contains("door-frame")) return;
      const doc = e.target.contentDocument;
      const page = doc && pageOf(doc);
      if (doc && page) listen(doc, page);
    },
    { capture: true },
  );
  scope.on(document, "visibilitychange", beat);
  scope.on(window, "pagehide", () => worker.send(null));
  scope.on(window, "pageshow", beat);
  scope.every(1000, () => {
    if (document.hidden) return;
    // The press may have opened a different view. Sample it without retaining a closed frame.
    const doc = document.querySelector<HTMLIFrameElement>("iframe.door-frame")?.contentDocument ?? document;
    const page = doc === document ? top : pageOf(doc);
    if (page) last = { ...last, ...page, view: view(doc, page) };
    beat();
  });
  beat();
}
