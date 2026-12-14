/** An office fills the Works' existing controls. The shelf stays put through
 * inspecting a fitting, choosing another, and drafting a room. */
import { type Decor } from "@sequoia-leaf/core/interiors.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { keyed } from "@sequoia-leaf/kit/keyboard.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { WORKS_KEYS } from "../keymap.ts";
import { selectSlot, shownIn, showTools, toolSlot } from "../ui/dock.ts";
import { $, button, iconButton, yardIcon } from "../ui/parts.ts";
import { fittingSlot } from "./card.ts";

const quick: readonly Decor[] = [
  "chair",
  "lamp",
  "desk",
  "bookcase",
  "fern",
  "sofa",
  "rug",
  "table",
  "bed",
  "cat",
  "gramophone",
  "terminal",
];

type Choice = "Rooms" | "Build" | "Decorate" | "Paint" | "Remove" | Decor;

interface Actions {
  choose(id: Choice): void;
  leave: () => void;
  back: () => void;
  fit: () => void;
  company: () => void;
}

export function controls(life: Scope, personal: boolean, actions: Actions) {
  const title = el("b", "k-name hq-name");
  const owner = el("span", "k-s k-dim hq-owner");
  const back = iconButton("wood sm", icon("back"), "Back", actions.back);
  const leave = button("wood sm", [yardIcon("town"), el("span", "", {}, "Leave")], actions.leave);
  leave.setAttribute("aria-label", "Leave");
  tip(back, "Back", "Walk to the previous room.");
  tip(leave, "Leave", "Back to your yard.");
  const strip = $("visit");
  strip.replaceChildren(back, el("div", "who", {}, title, owner), leave);
  strip.hidden = false;

  const name = personal ? "Companies" : "Company";
  const company = iconButton("wood indoor", icon("visit"), name, actions.company);
  tip(company, name, personal ? "Your company keys and invitations." : "The company roster.");
  const rooms = iconButton("wood indoor", icon("home"), "Rooms", () => actions.choose("Rooms"));
  tip(rooms, () => WORKS_KEYS.titled("Rooms", "select"), "Walk to a room, change its shape or choose its finishes.");
  // Two indoor books take the places of the yard and its borders. Keep Map
  // in the corner, and both Notices and the other books where the player left them.
  const books = $("books");
  const bare = books.querySelector('[data-toggle="bare"]');
  books.insertBefore(rooms, bare);
  books.insertBefore(company, bare);
  const fit = button("wood map-out indoor", [el("span", "", {}, "Map")], actions.fit);
  fit.dataset.toggle = "floor";
  tip(fit, () => WORKS_KEYS.titled("Floor map", "map"), "Show the whole floor or come back to your character.");
  $("corner").prepend(fit);
  life.hold(() => {
    strip.hidden = true;
    strip.replaceChildren();
    fit.remove();
    rooms.remove();
    company.remove();
  });

  const slots = new Map<Choice, HTMLButtonElement>();
  function slot(id: Choice, picture: Node, label: string, detail: string, caption: string) {
    const b = toolSlot(label, picture, () => actions.choose(id), {
      selected: false,
      caption: el("span", "k-dim", {}, caption),
    });
    const n = slots.size;
    tip(b, () => keyed(label, WORKS_KEYS.names("tool")[n] ?? null), detail);
    slots.set(id, b);
  }
  slot("Build", icon("hammer"), "Build", "Add a room to this one.", "Build");
  slot("Decorate", yardIcon("print"), "Decorate", "Choose from all the furniture.", "Decor");
  slot("Paint", yardIcon("brush"), "Paint", "Change this room’s floor and walls.", "Paint");
  slot("Remove", yardIcon("spade"), "Remove", "Right-click does the same.", "Clear");
  for (const id of quick)
    slots.set(
      id,
      fittingSlot(id, () => actions.choose(id)),
    );
  const buttons = [...slots.values()];
  showTools(buttons);
  $("tools").scrollLeft = 0;
  return {
    title,
    owner,
    back,
    fit(whole: boolean) {
      fit.setAttribute("aria-pressed", String(whole));
      fit.classList.toggle("down", whole);
    },
    pick(n: number) {
      buttons[n]?.click();
    },
    mark(id: string | null, editing: boolean) {
      let active;
      for (const [key, b] of slots) {
        const on = key === id;
        selectSlot(b, on);
        b.disabled = editing;
        if (on) active = b;
      }
      if (active) shownIn($("tools"), active);
      back.disabled = editing || back.dataset.hall === "true";
      rooms.classList.toggle("down", id === "Rooms");
      rooms.setAttribute("aria-pressed", String(id === "Rooms"));
      company.classList.toggle("down", id === "Company");
      rooms.disabled = company.disabled = editing;
    },
  };
}
