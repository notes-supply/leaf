/** The phone's More button borrows the actual books from the bar. Their actions,
 * tips, badges and keyboard controls stay with them, even as the yard changes. */
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { forControl } from "@sequoia-leaf/kit/keys.ts";
import { guardSheet } from "@sequoia-leaf/kit/repeat.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { WORKS_KEYS } from "../keymap.ts";
import { coversMoved } from "./covers.ts";
import { $, iconButton } from "./parts.ts";
import { PHONE } from "./screens.ts";

export function bookDrawer(gear: HTMLElement, keep: readonly HTMLElement[]) {
  const host = $("books");
  const other = [...host.children, gear].filter((b): b is HTMLElement => b instanceof HTMLElement && !keep.includes(b));
  for (const b of other) b.dataset.drawer = b.getAttribute("aria-label") ?? "";

  const drawer = el("div", "k-tip", { id: "book-drawer", role: "group", "aria-label": "More", hidden: true });
  const button = iconButton("wood pip", icon("more"), "More", () => {
    if (opened) opened.close();
    else open();
    sfx.tap();
  });
  button.id = "more-books";
  button.dataset.toggle = "more-books";
  button.setAttribute("aria-controls", drawer.id);
  button.setAttribute("aria-expanded", "false");
  tip(button, "More");
  host.append(button, drawer);

  // A full book can slide a new control under the opening finger, for
  // example a node of the research tree. Protect just that spot once.
  const phone = matchMedia(PHONE);
  scope().on(host, "click", () => {
    if (!phone.matches || !drawer.hidden) return;
    const sheet = document.querySelector<HTMLElement>(".k-settings-scrim:not([hidden])") ?? $("panel");
    if (sheet.hidden) return;
    const frame = sheet.querySelector(".k-panel") ?? sheet;
    void Promise.allSettled(frame.getAnimations().map((a) => a.finished)).then(() => guardSheet(sheet));
  });

  let opened: Scope | null = null;
  function open(): void {
    const life = scope();
    opened = life;
    const home = $("corner").querySelector(".home-out");
    // Restore each button to the very same slot on dismissal or rotation.
    for (const b of home ? [home, ...other] : other) {
      const place = document.createComment("");
      b.before(place);
      drawer.append(b);
      life.hold(() => place.replaceWith(b));
    }
    const show = (up: boolean) => {
      button.classList.toggle("down", up);
      button.setAttribute("aria-expanded", String(up));
      drawer.hidden = !up;
      coversMoved();
    };
    life.hold(() => {
      opened = null;
      show(false);
    });
    show(true);
    drawer.scrollTop = 0;
    const dismiss = () => {
      if (drawer.contains(document.activeElement)) button.focus({ preventScroll: true });
      life.close();
    };
    life.on(
      window,
      "pointerdown",
      (e) => {
        if (e.target instanceof Node && !drawer.contains(e.target) && !button.contains(e.target)) life.close();
      },
      { capture: true },
    );
    life.on(
      drawer,
      "click",
      (e) => {
        // The reversible borders switch stays under the finger.
        if (e.target instanceof Element && e.target.closest("button:not([data-toggle=borders])")) dismiss();
      },
      { capture: true },
    );
    life.on(
      window,
      "keydown",
      (e) => {
        if (forControl(e)) return;
        const act = WORKS_KEYS.of(e);
        if (!act) return;
        if (act.id === "back") {
          e.preventDefault();
          e.stopPropagation();
        }
        dismiss();
      },
      { capture: true },
    );
    life.on(phone, "change", dismiss);
  }
  return { button, other };
}
