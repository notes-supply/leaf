import { cut, deck, link, pick, point, refresh, register, settle, thing } from "../src/card.ts";
import { el } from "../src/dom.ts";
import { scope } from "../src/scope.ts";
import { tip } from "../src/tip.ts";

const pressed = { n: 0 };

register("gem", (id) =>
  id === "amber"
    ? {
        name: "Amber",
        tag: "Finished item",
        glance: "Adds 15 attack to its holder",
        stats: [
          { label: "Attack", value: "15", ref: "stat:attack" },
          { label: "Speed", value: "1.1", hint: "Attacks a second." },
        ],
        sections: [
          {
            s: "says",
            label: "Effect",
            lines: [{ text: "Kin figures holding it strike first.", refs: ["trait:kin"] }],
          },
          {
            s: "sum",
            label: "Attack",
            rows: [
              { label: "Figure", value: "40" },
              { label: "Kin", value: "+15", ref: "trait:kin" },
            ],
            total: "55",
          },
        ],
      }
    : null,
);
const lines = (n: number): { text: string }[] =>
  Array.from({ length: n }, (_, i) => ({ text: `Line ${i + 1} of what it says.` }));

register("note", (id) =>
  id === "longer"
    ? { name: "Longer Note", sections: [{ s: "says", label: "Lines", lines: lines(30) }] }
    : id === "dock"
      ? {
          name: "Loading dock",
          tag: "Holds 0 of 200 for the next cart.",
          sections: [{ s: "says", lines: lines(40) }],
          actions: [{ label: "Buy a cart", on: () => undefined }],
        }
      : id === "tall"
        ? {
            name: "Long Note",
            glance: "A card too long to fit whole beside it",
            sections: [
              {
                s: "says",
                label: "Lines",
                lines: lines(14),
              },
            ],
          }
        : null,
);
register("stat", (id) => (id === "attack" ? { name: "Attack 15", glance: "Damage a hit does before armour" } : null));
register("trait", (id) => (id === "kin" ? { name: "Kin", glance: "Kin strike first" } : null));
const cargo = { count: 1 };
register("line", () => ({
  name: "Belt",
  actions: cargo.count
    ? [
        {
          label: "Clear this line",
          ask: { again: "Clear 1 item?", price: 0 },
          on: () => cargo.count--,
        },
      ]
    : [],
}));

const plain = el("span", "k-chip", { id: "plain" }, "Purse 1,200");
tip(plain, "Purse", "Coins you carry.");
const act = el("button", "k-btn wood", { id: "act", type: "button", onclick: () => pressed.n++ }, "Reroll");
tip(act, "Reroll", "New figures on the stall.");
const gem = thing("gem:amber");
gem.id = "gem";
const low = thing("gem:amber");
low.id = "low";
low.style.cssText = "position: fixed; left: 40%; bottom: 60px;";
const corners = ["tl", "tr", "bl", "br"].map((id) => {
  const b = el("button", "k-btn wood sm corner", { id, type: "button" }, id);
  tip(b, `Corner ${id}`, "Its tip stays inside the window and off the button.");
  return b;
});
const floor = thing("trait:kin");
floor.id = "floor";
const tall = thing("note:tall");
tall.id = "tall";
const mid = thing("note:longer");
mid.id = "mid";
const dock = thing("note:dock");
dock.id = "dock";
const retipped = el("span", "k-chip", { id: "retipped" }, "Retip me");
tip(retipped, "Old", "Before");
tip(retipped, "New", "After");
const helped = el("span", "k-chip", { id: "helped", "aria-describedby": "help" }, "Helped");
tip(helped, "Helped", "It has words of its own too.");
const help = el("span", "", { id: "help", hidden: true }, "Words of its own.");
const inner = thing("stat:attack");
inner.id = "inner";
const outer = el("span", "k-chip", { id: "outer" }, "Kin, with ", inner);
link(outer, "trait:kin");
document.body.append(plain, act, gem, low, ...corners, floor, tall, mid, dock, retipped, helped, help, outer);

function clearOf(card: DOMRect, of: DOMRect): boolean {
  const inside = card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight;
  const apart = card.left >= of.right || card.right <= of.left || card.top >= of.bottom || card.bottom <= of.top;
  return inside && apart;
}

function say(): string {
  const o = deck.open;
  const node = document.querySelector<HTMLElement>(".k-info:not(.peek)");
  const name = node?.querySelector(".k-name")?.textContent ?? "";
  const how = o ? (o.pinned ? "pinned" : o.glance ? "glance" : "passing") : "none";
  const sheet = node?.classList.contains("sheet") ? ` sheet-${node.classList.contains("top") ? "top" : "bottom"}` : "";
  const active = document.activeElement;
  const focus = active && node?.contains(active) ? "card" : active?.id || "body";
  const from = o?.from instanceof Element ? o.from.getBoundingClientRect() : null;
  const clear = node && from ? (clearOf(node.getBoundingClientRect(), from) ? "yes" : "no") : "-";
  const back = o && o.stack.length > 1 ? " back" : "";
  return `${how}${name ? ` ${name}` : ""}${sheet}${back} focus=${focus} pressed=${pressed.n} clear=${clear}`;
}

function at(selector: string): { x: number; y: number } | null {
  const r = document.querySelector(selector)?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

const pinnedMiddle = (): HTMLElement | null => document.querySelector<HTMLElement>(".k-info.pinned .k-info-mid");

function keeps(how: "refresh" | "settle"): string {
  const before = pinnedMiddle();
  if (!before) return "no card";
  before.scrollTop = before.scrollHeight;
  const was = before.scrollTop;
  if (how === "refresh") refresh();
  else settle();
  const after = document.querySelector<HTMLElement>(".k-info.pinned");
  return `shortened=${(after?.style.maxHeight ?? "") !== ""} scrolled=${was > 0} kept=${pinnedMiddle()?.scrollTop === was}`;
}

/** Whether the pinned card's buttons are in the window, and its middle cut short and saying so. */
function reach(): string {
  const card = document.querySelector<HTMLElement>(".k-info.pinned");
  const b = card?.querySelector(".k-info-acts .k-btn")?.getBoundingClientRect();
  if (!card || !b) return "no buttons";
  const on = b.top >= 0 && b.bottom <= innerHeight;
  const more = pinnedMiddle()?.classList.contains("more") ?? false;
  return `buttons=${on ? "on" : "off"} cut=${cut(card) ? "yes" : "no"} more=${more ? "yes" : "no"}`;
}

/** A wheel over the pinned card's head: its middle scrolls, and nothing under the card hears it. */
function wheelHead(): string {
  const head = document.querySelector(".k-info.pinned .k-info-head");
  const m = pinnedMiddle();
  if (!head || !m) return "no card";
  const was = m.scrollTop;
  const e = new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true });
  head.dispatchEvent(e);
  return `scrolled=${m.scrollTop > was ? "yes" : "no"} held=${e.defaultPrevented ? "yes" : "no"}`;
}

const attr = (selector: string, name: string): string => document.querySelector(selector)?.getAttribute(name) ?? "none";

const pointAt = (ref: string | null, x = 0, y = 0): string => {
  point(ref, x, y, 20, 20);
  return ref ?? "nothing";
};

const pickAt = (ref: string, x: number, y: number): string => {
  pick(ref, x, y, 20, 20);
  return ref;
};

function pointed(): string {
  const o = deck.open;
  const box = o?.at;
  const how = o ? (o.pinned ? "pinned" : o.glance ? "glance" : "passing") : "none";
  return box && "x" in box && "y" in box ? `${how} at ${String(box.x)},${String(box.y)}` : how;
}

function bar(px: string | null): string {
  if (px === null) document.documentElement.style.removeProperty("--sheet-floor");
  else document.documentElement.style.setProperty("--sheet-floor", px);
  return `bar ${px ?? "as the page sets it"}`;
}

// A card goes away to reveal a tool. Its picture, press feedback and
// long-press tip must stay at rest throughout a quick second press.
function swap(): void {
  deck.close();
  document.getElementById("swap")?.remove();
  const tool = el("button", "k-btn wood", { id: "swap", type: "button" }, "Cart stop");
  tip(tool, "Cart stop", "A stop for a cart.");
  const remove = el(
    "button",
    "k-btn coral",
    { id: "swap", type: "button", onclick: () => remove.replaceWith(tool) },
    "Remove",
  );
  const events: string[] = [];
  for (const kind of ["pointerdown", "pointerup", "click"]) tool.addEventListener(kind, () => events.push(kind));
  document.body.append(remove);
  const resting = getComputedStyle(remove).borderTopWidth;
  Object.assign(window, {
    toolState: () => {
      const style = getComputedStyle(tool);
      if (!events.length && style.filter !== "none") return "highlighted";
      return [style.borderTopWidth === resting ? "up" : "down", deck.open ? "tip" : "clear", ...events].join(" ");
    },
  });
}

function question(): void {
  document.getElementById("swap")?.remove();
  pickAt("line:1", 185, 550);
  const b = document.querySelector<HTMLElement>(".k-info-acts button");
  Object.assign(window, {
    loadState: () => (cargo.count ? (b?.isConnected ? b.innerText.trim() : "button replaced") : "empty"),
    buttonState: () => {
      if (!b?.isConnected) return "gone";
      const style = getComputedStyle(b);
      return [
        b.getAttribute("aria-disabled") ?? "ready",
        style.getPropertyValue("--f") === style.getPropertyValue("--k-f-btn-off") ? "dim" : "lit",
      ].join(" ");
    },
  });
}

function leave(): void {
  deck.close();
  const b = el("button", "k-btn wood", { id: "swap", type: "button" }, "Leave");
  b.addEventListener("click", () => {
    b.textContent = b.textContent === "Leave" ? "Discard?" : "Left";
  });
  document.body.append(b);
  b.focus();
  b.click(); // Escape invokes the same button.
}

async function ready(selector: string): Promise<void> {
  const b = document.querySelector<HTMLElement>(selector);
  if (!b) throw new Error("Missing button");
  const label = b.innerText;
  if (b.getAttribute("aria-disabled") === "true")
    await new Promise<void>((resolve) => {
      const stop = scope().observe(b, { attributeFilter: ["aria-disabled"] }, () => {
        if (b.getAttribute("aria-disabled") === "true") return;
        stop();
        resolve();
      });
    });
  if (!b.isConnected || b.innerText !== label) throw new Error("The question went away before it lit up");
}

Object.assign(window, {
  tips: {
    say,
    at,
    keeps,
    reach,
    wheelHead,
    attr,
    point: pointAt,
    pick: pickAt,
    pointed,
    bar,
    swap,
    question,
    leave,
    ready,
  },
});
