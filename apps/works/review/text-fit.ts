import type { linkFit as CheckLinks } from "./link-fit.ts";

/** The subject can move or sit behind the sheet. Only the fixed bars
 * bound a scrolling card. Resolve the safe area lengths in the page. */
export function cardRoom(card: HTMLElement, redraw?: () => void) {
  const r = card.getBoundingClientRect();
  const kind = card.dataset.kitCard?.split(":")[0];
  const panes = [card, ...card.querySelectorAll<HTMLElement>(".k-info-mid")];
  const scrolls = panes.some((p) => p.scrollHeight > p.clientHeight + 2);
  let clipped = Math.max(0, -r.top, -r.left, r.right - innerWidth, r.bottom - innerHeight);
  let spare = 0;
  let reset = 0;
  if (card.classList.contains("sheet")) {
    const gap = document.createElement("div");
    gap.style.cssText =
      "position:fixed;visibility:hidden;top:var(--sheet-top,0px);bottom:max(var(--floor,var(--sheet-floor,0px)),var(--over-key,0px))";
    if (card.matches("body:is(.far,.abroad) > :not(.top)"))
      gap.style.top = "max(var(--sheet-top,0px),var(--sideb,0px))";
    card.append(gap);
    const available = gap.getBoundingClientRect();
    const gutter = 2 * parseFloat(getComputedStyle(gap).getPropertyValue("--u"));
    gap.remove();
    clipped = Math.max(clipped, available.top - r.top, r.bottom - available.bottom);
    if (scrolls) spare = Math.max(0, available.height - r.height - gutter);
  } else if (scrolls) {
    let bottom = innerHeight;
    for (const hud of document.querySelectorAll("#dock, #hand, #side button, #cat, #abroad")) {
      const b = hud.getBoundingClientRect();
      // The line reserved for the next message stays clear even while quiet.
      if (b.bottom <= r.bottom || b.right <= r.left || b.left >= r.right) continue;
      if (hud.id === "hand" || getComputedStyle(hud).visibility === "visible") bottom = Math.min(bottom, b.top);
    }
    // Floating cards leave a four-pixel edge at the window or the next bar.
    spare = Math.max(0, bottom - r.bottom - 4);
  }
  for (const pane of panes) {
    clipped = Math.max(clipped, pane.scrollWidth - pane.clientWidth);
    if (pane.scrollHeight > pane.clientHeight + 1) {
      const start = pane.scrollTop;
      // These samples share a single frame. Deliver the scroll before
      // reading the cue and section labels, then restore the opening view.
      const move = (top: number) => {
        pane.scrollTop = top;
        pane.dispatchEvent(new Event("scroll"));
      };
      if (/^(scroll|auto)$/.test(getComputedStyle(pane).overflowY)) move(pane.scrollHeight);
      clipped = Math.max(clipped, pane.scrollHeight - pane.clientHeight - pane.scrollTop);
      // At the last row a section label must not straddle the header.
      const edge = pane.getBoundingClientRect().top;
      for (const label of pane.querySelectorAll(".k-info-row > .k-label")) {
        if (getComputedStyle(label).visibility !== "visible") continue;
        const { top, bottom } = label.getBoundingClientRect();
        clipped = Math.max(clipped, Math.min(edge - top, bottom - edge));
      }
      if (redraw && pane.matches(".k-info-mid")) {
        // A live update must leave the last row where the player put it.
        const last = pane.scrollTop;
        redraw();
        const next = card.querySelector<HTMLElement>(".k-info-mid");
        reset = Math.max(0, last - (next?.scrollTop ?? 0));
        if (next) next.scrollTop = start;
      } else move(start);
    }
  }
  return { kind, spare, clipped, reset };
}

/** Runs in the photographed page, after its fonts are ready. Keep the report
 * structural. Never put words from the page into a picture log. */
export function textFit(
  research: boolean,
  linkFit: typeof CheckLinks,
  measureCard: typeof cardRoom,
  root: Element = document.body,
) {
  const surfaces = ".k-info, .k-panel, .k-paper, .k-say, .c-dock, .here-card, .k-plaque, .k-tip, [role=dialog]";
  const cards = surfaces + ", .k-card, .goal, .study-step, .road-tier, .study-ribbon, .study-tools";
  const findings = new Map<string, number>();
  const steps = new Set<string>();
  const details = new Set<string>();
  const range = document.createRange();
  const tolerance = 0.5 / devicePixelRatio;
  let lines = 0;
  type Piece = {
    left: number;
    top: number;
    right: number;
    bottom: number;
    field: string;
    mark: boolean;
    owner: Element;
  };
  const note = (what: string, by: number) => {
    if (by > tolerance) findings.set(what, Math.max(Math.ceil(by * 10) / 10, findings.get(what) ?? 0));
  };
  let links = 0;
  // Measure the actual SVG in page coordinates, including off-screen steps
  // on the same paper. Ignore dormant cross-tier links until they light up.
  function checkLinks(root: Element) {
    const paper = root.querySelector(".study-chart .study-paper");
    const graph = paper?.querySelector("svg");
    const matrix = graph?.getScreenCTM();
    if (!paper || !graph || !matrix || !graph.clientWidth) return;
    const boxes = [...paper.querySelectorAll<HTMLElement>("[data-step],.study-lock")].map((b) => {
      const { left, right, top, bottom } = b.getBoundingClientRect();
      return { id: b.dataset.step ?? "lock", left, right, top, bottom };
    });
    const ink = [...graph.querySelectorAll("path")].filter((p) => getComputedStyle(p).stroke !== "none");
    const paths = ink.map((path) => {
      const d = path.getAttribute("d") ?? "";
      return d
        .slice(1)
        .split(" L")
        .map((pair) => {
          const [x, y] = pair.split(" ").map(Number);
          return new DOMPoint(x, y).matrixTransform(matrix);
        });
    });
    links += paths.length;
    const gap = Math.min(8, matrix.a / 3, matrix.d / 3);
    for (const bad of linkFit(boxes, paths, gap)) note("link " + bad, 1);
  }
  function check(root: Element) {
    checkLinks(root);
    for (const name of root.querySelectorAll<HTMLElement>(".study-chart .study-name")) {
      if (getComputedStyle(name).visibility !== "visible") continue;
      const id = name.closest<HTMLElement>("[data-step]")?.dataset.step;
      note(
        "partial study name " + id,
        Math.max(name.scrollWidth - name.clientWidth, name.scrollHeight - name.clientHeight),
      );
    }
    // Separate scroll surfaces. Check all their contents, even a card or
    // branch a long way beyond the viewport, in its own coordinate space.
    const seen = new Map<Element, Piece[]>();
    const put = (el: Element, rect: DOMRect, mark: boolean) => {
      if (!rect.width || !rect.height) return;
      const card = el.closest<HTMLElement>(cards);
      if (!card || getComputedStyle(el).visibility !== "visible") return;
      const id =
        card.dataset.step ?? card.dataset.research ?? card.querySelector<HTMLElement>("[data-goal]")?.dataset.goal;
      const field = [card, id, el.parentElement === card ? null : el.parentElement, el]
        .filter(Boolean)
        .map((part) => (part instanceof Element ? (part.classList[0] ?? part.localName) : part))
        .join(".");
      const box = card.getBoundingClientRect();
      const scale = card.offsetWidth ? box.width / card.offsetWidth : 1;
      // Font leading differs between engines. Use the em inside each range
      // rectangle, not the extra ascent/descent reserved above and below it.
      const leading = mark ? 0 : Math.max(0, rect.height - parseFloat(getComputedStyle(el).fontSize) * scale) / 2;
      const p: Piece = {
        left: rect.left,
        top: rect.top + leading,
        right: rect.right,
        bottom: rect.bottom - leading,
        field,
        mark,
        owner: el,
      };
      let surface: Element = card;
      for (let a: Element | null = el; a; a = a.parentElement) {
        const style = getComputedStyle(a);
        if (style.opacity === "0") return;
        const bounds = a.getBoundingClientRect();
        // A deliberately shortened label is painted only up to the ellipsis.
        if (style.textOverflow === "ellipsis" || Number(style.webkitLineClamp) > 0) {
          p.right = Math.min(p.right, bounds.right);
          p.bottom = Math.min(p.bottom, bounds.bottom);
          if (p.right <= p.left || p.bottom <= p.top) return;
        }
        // The middle of a hover card is cropped until pinned. Both there
        // and in a scrolling reading pane the words must still fit across.
        if (a.matches(".k-info-mid, .study-reading")) {
          note(field + " outside reading width", Math.max(bounds.left - p.left, p.right - bounds.right));
          surface = a;
          break;
        }
        if (a.matches(".study-chart,.road-bands") || /auto|scroll/.test(style.overflow)) {
          surface = a;
          break;
        }
        if (a.matches(cards + ", button, .k-chip, .k-btn")) {
          // A button's frame is painted over its edge. Its label needs
          // the space inside the frame, including on read-only badges.
          const inset = !mark && a.matches(".k-btn") ? parseFloat(style.borderInlineWidth) * scale : 0;
          const outside = Math.max(
            bounds.left + inset - p.left,
            p.right + inset - bounds.right,
            bounds.top - p.top,
            p.bottom - bounds.bottom,
          );
          // Keep walking to its own scroll surface. Content past that
          // surface's edge cannot collide with the card's fixed buttons.
          note(field + " outside " + (a.classList[0] ?? a.localName), outside);
        }
        if (a.matches(surfaces)) {
          surface = a;
          break;
        }
      }
      const others = seen.get(surface) ?? [];
      for (const q of others) {
        if (mark && (q.mark || el.contains(q.owner))) continue;
        const across = Math.min(p.right, q.right) - Math.max(p.left, q.left);
        if (across > tolerance)
          note(field + " overlaps " + q.field, Math.min(across, Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)));
      }
      others.push(p);
      seen.set(surface, others);
      if (!mark) lines++;
    };
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode(); text; text = walk.nextNode()) {
      const el = text.parentElement;
      const value = text.textContent ?? "";
      if (!el || !value.trim() || el.closest("script, style, option, [hidden]")) continue;
      range.setStart(text, value.length - value.trimStart().length);
      range.setEnd(text, value.trimEnd().length);
      // Chromium returns both the original and the shortened end of a
      // clamped line. It's one run at exactly the same origin. Two different
      // text nodes at that origin must still fail.
      const runs = [...range.getClientRects()];
      for (const [i, r] of runs.entries()) {
        if (
          i > 0 &&
          runs.slice(0, i).some((other) => other.left === r.left && other.top === r.top && other.width >= r.width) &&
          Number(getComputedStyle(el).webkitLineClamp) > 0
        )
          continue;
        put(el, r, false);
      }
    }
    // A neighbouring button can hide a line even when the button itself
    // has no words. Its own caption belongs inside it.
    for (const mark of root.querySelectorAll("button, input, select, .study-status > .k-i, .study-pic > *, .study-dot"))
      put(mark, mark.getBoundingClientRect(), true);
  }
  check(root);
  for (const card of document.querySelectorAll<HTMLElement>(".k-info.pinned")) {
    const { kind, spare, clipped, reset } = measureCard(card);
    if (spare > 1) note(kind + " scrolls with room to spare", spare);
    if (clipped > 1) note(kind + " clipped", clipped);
    if (reset > 1) note(kind + " loses its last row on refresh", reset);
  }
  // A short card may scroll its instructions. Never shrink a sentence to label size.
  for (const body of document.querySelectorAll(
    '.k-info.pinned[data-kit-card^="tile:"] :is(.k-info-glance, .k-info-body, .said, .k-info-tag)',
  )) {
    if (!body.getClientRects().length || !body.textContent?.trim()) continue;
    const style = getComputedStyle(body);
    note("piece text below body size", parseFloat(style.getPropertyValue("--t-m")) - parseFloat(style.fontSize));
  }
  // The refund sits beside Remove. No other action shares the last row.
  for (const actions of document.querySelectorAll('.k-info.pinned[data-kit-card^="tile:"] .k-info-acts')) {
    const remove = actions.querySelector("button.coral:last-of-type");
    if (!remove?.firstChild) continue;
    const bar = remove.getBoundingClientRect();
    note("Remove shares a row", actions.getBoundingClientRect().width - bar.width);
    const refund = remove.querySelector(".k-cur");
    if (refund) {
      range.selectNodeContents(remove.firstChild);
      note("refund below Remove", range.getBoundingClientRect().right - refund.getBoundingClientRect().left);
    }
  }
  // A member must be able to see all the outlets around the same tile.
  for (const tile of document.querySelectorAll(".k-info.pinned .ways > canvas")) {
    const diagram = tile.parentElement;
    const room = diagram?.closest(".k-info-mid");
    if (!room || !diagram) continue;
    note("ways taller than the reading pane", diagram.getBoundingClientRect().height - room.clientHeight);
    if (diagram.matches(".splitter")) {
      // Some short sheets have room only for the outlets. If any action
      // fits below them, the member should be able to turn the piece.
      const actions = [...room.querySelectorAll(".k-info-acts button")];
      const rotate = actions.find((b) => b.textContent?.trim() === "Rotate");
      const fold = room.getBoundingClientRect().bottom;
      if (rotate && actions.some((b) => b.getBoundingClientRect().bottom <= fold))
        note("Rotate below the fold", rotate.getBoundingClientRect().bottom - fold);
    }
    const a = tile.getBoundingClientRect();
    for (const b of diagram.querySelectorAll(".k-btn")) {
      const r = b.getBoundingClientRect();
      const width = Math.min(a.right, r.right) - Math.max(a.left, r.left);
      const height = Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top);
      note("outlet covers its tile", Math.min(width, height));
    }
  }
  // A grade on the second row must not cover the actions just above it with its hint.
  const hand = document.querySelector("#hand:has(.grades.nudged)");
  const coach = document.querySelector("#coach:not([hidden])");
  if (hand && coach && getComputedStyle(coach).visibility === "visible")
    note("grade hint covers the hand", coach.getBoundingClientRect().bottom - hand.getBoundingClientRect().top);
  // At phone widths a floating card can span the whole top row. A strip
  // left over a button still takes presses even if its label is hidden.
  const pinned = document.querySelector(".k-info.pinned:not(.sheet)")?.getBoundingClientRect();
  if (pinned && pinned.width >= innerWidth - 8) {
    for (const bar of document.querySelectorAll("#purse, #power, #yard-history")) {
      const b = bar.getBoundingClientRect();
      note("card cuts " + bar.id, Math.min(pinned.top - b.top, b.bottom - pinned.top));
    }
  }
  // The whole Close button has to clear the yard, including its edges.
  const close = document.querySelector("#panel.full:not([hidden]) > .k-head > button:last-child");
  if (close && innerWidth < 660 && innerHeight > 500) {
    const r = close.getBoundingClientRect();
    for (const b of document.querySelectorAll('#top button, #top [role="button"]')) {
      const a = b.getBoundingClientRect();
      const w = Math.min(r.right, a.right) - Math.max(r.left, a.left);
      const h = Math.min(r.bottom, a.bottom) - Math.max(r.top, a.top);
      note("Close over a yard control", Math.min(w, h));
    }
  }
  const tier = document.querySelector<HTMLSelectElement>(".study-tier");
  if (research && tier) {
    const start = tier.value;
    const change = (v: string) => {
      tier.value = v;
      tier.dispatchEvent(new Event("change"));
    };
    // Visit each reached tier and each unique study, including its whole
    // reading pane. No Study, Take or purchase button is pressed.
    for (const option of tier.options) {
      if (!/^\d+$/.test(option.value)) continue;
      change(option.value);
      const view = document.querySelector(".study-view");
      if (!view) throw new Error("Missing research tree");
      check(view);
      for (const node of view.querySelectorAll<HTMLButtonElement>("[data-step]")) {
        const id = node.dataset.step;
        if (!id || steps.has(id)) continue;
        steps.add(id);
        node.click();
        if (view.querySelector("path.distant:is(.toward,.next)")) checkLinks(view);
        const detail = document.querySelector<HTMLElement>(".study-detail");
        if (detail?.dataset.research !== id) throw new Error("Study did not open: " + id);
        details.add(id);
        check(detail);
        const more = detail.querySelector<HTMLButtonElement>(".study-more");
        if (more && more.offsetWidth) {
          more.click();
          const reading = detail.querySelector<HTMLElement>(".study-reading");
          if (!reading?.offsetHeight) throw Error("The reading pane did not open: " + id);
          const cue = detail.querySelector<HTMLElement>(".k-info-cue");
          if (reading.scrollHeight > reading.clientHeight + 2 !== Boolean(cue?.offsetHeight))
            throw Error("The study should say when there is more to scroll to: " + id);
          check(detail);
          more.click();
        }
      }
      // The continuous tree lays out every reached tier together. Check the
      // shrinking and growing labels all the way from Fit to reading size.
      // Older revisions draw only one tier, so keep visiting those in turn.
      const sheet = view.querySelector(".study-paper");
      const closer = document.querySelector<HTMLButtonElement>('.study-scale[aria-label="Zoom in"]');
      if (sheet && closer && view.querySelector(".study-chart")) {
        change("all");
        for (let i = 0; i < 16; i++) {
          check(view);
          const before = sheet.getBoundingClientRect().width;
          closer.click();
          if (sheet.getBoundingClientRect().width === before) break;
        }
        if (!sheet.classList.contains("named")) throw new Error("Could not zoom in to read the tree");
        break;
      }
    }
    change(start);
    if (!steps.size) throw new Error("No studies checked");
  }
  return {
    textFit: `${innerWidth}x${innerHeight}`,
    lines,
    links,
    steps: steps.size,
    details: details.size,
    findings: Object.fromEntries(findings),
  };
}
