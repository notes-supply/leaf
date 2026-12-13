import { PAGES } from "@sequoia-leaf/core/page-errors.ts";

import { watchTab } from "./freeze.ts";
import { guard, ownFile } from "./guard.ts";

const FILES = 'link[rel~="stylesheet"][href], script[src]:not([data-guard])';

/** The address of one of the page's own files, or null: for anything else, and for a file from another origin. */
function addressOf(el: Element): string | null {
  if (!el.matches(FILES)) return null;
  const address = el instanceof HTMLLinkElement ? el.href : el instanceof HTMLScriptElement ? el.src : "";
  return ownFile(address, location.origin) ? address : null;
}

const own = (): { readonly el: Element; readonly address: string }[] =>
  [...document.querySelectorAll(FILES)].flatMap((el) => {
    const address = addressOf(el);
    return address === null ? [] : [{ el, address }];
  });

const me = document.currentScript;
const named = me?.dataset["page"];

const root = document.documentElement;
watchTab();

guard({
  page: PAGES.find((p) => p === named) ?? null,
  version: me?.dataset["version"] ?? "",
  build: me?.dataset["build"] ?? "",
  path: location.pathname,
  agent: navigator.userAgent,
  events: window,
  tab: () => {
    try {
      return sessionStorage;
    } catch {
      return null;
    }
  },
  assetOf: (target) => (target instanceof Element ? addressOf(target) : null),
  assets: () => own().map((file) => file.address),
  unloaded: () =>
    own()
      .filter((file) => file.el instanceof HTMLLinkElement && file.el.sheet === null)
      .map((file) => file.address),
  hide: () => {
    root.style.visibility = "hidden";
  },
  show: (line) => {
    const said = document.createElement("p");
    said.textContent = line;
    said.style.cssText = "margin:0;padding:24px;font:16px/1.4 system-ui,sans-serif;color:#e9e3d3";
    const body = document.body ?? root.appendChild(document.createElement("body"));
    body.replaceChildren(said);
    body.style.cssText = "margin:0;background:#1d1b24";
    root.style.visibility = "";
  },
  refetch: (url) => fetch(url, { cache: "reload", credentials: "same-origin", signal: AbortSignal.timeout(5_000) }),
  reload: () => {
    location.reload();
  },
  send: (path, init) => fetch(path, init),
});
