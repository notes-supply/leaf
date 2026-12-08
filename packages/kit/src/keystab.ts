import { el, icon } from "./dom.ts";
import {
  bindName,
  caught,
  keyboard,
  type KeyCap,
  type KeyLine,
  type KeyList,
  layoutOf,
  LAYOUTS,
  type Moved,
} from "./keyboard.ts";
import { heldAgain } from "./keys.ts";
import { sfx } from "./sound.ts";

export interface Waiting {
  readonly id: string;
  readonly nth: number;
  readonly does: string;
  readonly was: string | null;
}

export interface Heard {
  readonly taken: boolean;
  readonly prevent: boolean;
  readonly say?: { readonly text: string; readonly bad: boolean };
}

const capKey = (id: string, nth: number): string => `cap:${id}:${nth}`;

const movedSays = (moved: readonly Moved[]): string =>
  moved.map((m) => `${bindName(m.bind)} was on ${m.from}.`).join(" ");

export class Waiter {
  readonly #keys: KeyList;
  #slot: Waiting | null = null;
  #put: string | null = null;

  constructor(keys: KeyList) {
    this.#keys = keys;
  }

  get slot(): Waiting | null {
    return this.#slot;
  }

  wait(slot: Waiting): string {
    this.#slot = slot;
    return `Press a key for ${slot.does}. ${slot.was === null ? "Escape leaves it empty." : `Escape keeps ${slot.was}.`}`;
  }

  stop(): void {
    this.#slot = null;
  }

  key(e: Pick<KeyboardEvent, "code" | "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey" | "repeat">): Heard {
    if (this.#put !== null && e.code === this.#put && heldAgain(e)) return { taken: true, prevent: true };
    this.#put = null;
    const slot = this.#slot;
    if (!slot) return { taken: false, prevent: false };
    if (heldAgain(e)) return { taken: true, prevent: true };
    const got = caught(e);
    if (got.is === "wait") return { taken: true, prevent: false };
    if (got.is === "refused")
      return {
        taken: true,
        prevent: !e.ctrlKey && !e.metaKey && !e.altKey,
        say: { text: `${got.name} can't be used.`, bad: true },
      };
    if (got.is === "key" && !this.#keys.fits(slot.id, got.bind))
      return {
        taken: true,
        prevent: true,
        say: { text: `${bindName(got.bind)} can't be used for ${slot.does}.`, bad: true },
      };
    this.#slot = null;
    if (got.is === "keep") return { taken: true, prevent: true, say: { text: "", bad: false } };
    this.#put = e.code;
    const moved = this.#keys.put(slot.id, slot.nth, got.bind);
    return { taken: true, prevent: true, say: { text: movedSays(moved), bad: false } };
  }
}

const button = (text: string, key: string, look: string, on: () => void): HTMLElement =>
  el("button", `k-btn sm ${look}`.trim(), { type: "button", "data-key": key, onclick: on }, text);

export const shelf = (name: string, rows: readonly HTMLElement[]): HTMLElement[] => [
  el("div", "k-label k-settings-shelf", { text: name }),
  el("ul", "k-settings-list", {}, ...rows),
];

function keyboardRow(): [HTMLElement, () => void] {
  const pick = el(
    "select",
    "k-select",
    {
      onchange: () => {
        const chosen = layoutOf(pick.value);
        if (chosen) keyboard.choose(chosen);
      },
    },
    ...LAYOUTS.map((l) => el("option", "", { value: l.id, text: l.name })),
  );
  const row = el(
    "label",
    "k-card k-settings-keyboard",
    {},
    el("span", "k-name", { text: "Keyboard" }),
    el("span", "k-select-box", {}, pick, icon("down")),
  );
  const paint = (): void => {
    pick.value = keyboard.layout;
  };
  paint();
  return [row, paint];
}

export class KeysTab {
  readonly #keys: KeyList;
  readonly line = el("p", "k-settings-said", { "aria-live": "polite" });
  #rows: { readonly root: HTMLElement; readonly paint: () => void } | null = null;
  readonly #waiter: Waiter;
  #asking = false;
  readonly #cue: () => void;

  constructor(keys: KeyList, cue: () => void) {
    this.#keys = keys;
    this.#waiter = new Waiter(keys);
    this.#cue = cue;
  }

  draw(keep: (stop: () => void) => void): HTMLElement[] {
    const [board, paintBoard] = keyboardRow();
    const root = el("div", "k-settings-keys");
    const paint = (): void => {
      paintBoard();
      this.#paint(root);
      this.#cue();
    };
    this.#rows = { root, paint };
    paint();
    keep(this.#keys.listen(paint));
    keep(() => {
      this.#rows = null;
      this.#waiter.stop();
      this.#asking = false;
      this.#say("");
    });
    return [board, root];
  }

  #paint(root: HTMLElement): void {
    const had = document.activeElement instanceof HTMLElement ? document.activeElement.dataset["key"] : undefined;
    const shelves = this.#keys.shelves();
    const foot = this.#foot(shelves.some((s) => s.lines.some((l) => l.changed)));
    root.replaceChildren(
      ...shelves.flatMap((s) =>
        shelf(
          s.name,
          s.lines.map((l) => this.#row(l)),
        ),
      ),
      ...foot,
    );
    const wait = this.#waiter.slot;
    if (wait && !root.querySelector(`[data-key="${capKey(wait.id, wait.nth)}"]`)) this.#waiter.stop();
    const now =
      wait &&
      shelves
        .flatMap((s) => s.lines)
        .find((l) => l.id === wait.id)
        ?.caps.find((c) => c.nth === wait.nth);
    if (wait && this.#waiter.slot && now && now.name !== wait.was)
      this.#say(this.#waiter.wait({ ...wait, was: now.name }));
    if (had === undefined) return;
    const line = had.split(":")[1] ?? "";
    const to =
      root.querySelector(`[data-key="${had}"]`) ??
      root.querySelector(`[data-key^="cap:${line}:"]`) ??
      root.querySelector("[data-key^='cap:']");
    if (to instanceof HTMLElement) to.focus({ preventScroll: true });
  }

  #row(line: KeyLine): HTMLElement {
    const none = line.caps.every((c) => c.name === null);
    const reset = line.changed
      ? el(
          "button",
          "k-btn wood sm",
          {
            type: "button",
            "data-key": `reset:${line.id}`,
            "aria-label": `Reset ${line.does}`,
            onclick: () => {
              this.#stopWaiting();
              this.#say(movedSays(this.#keys.reset(line.id)));
            },
          },
          "Reset",
        )
      : null;
    return el(
      "li",
      "k-settings-key",
      {},
      el("span", "k-settings-caps", {}, ...line.caps.map((cap) => this.#cap(line, cap))),
      el("span", "k-settings-does", {}, line.does, none ? el("span", "k-settings-none", { text: " No key" }) : null),
      reset,
    );
  }

  #cap(line: KeyLine, cap: KeyCap): HTMLElement {
    const text = cap.name ?? "";
    const empty = cap.name === null ? " empty" : "";
    if (cap.fixed) return el("kbd", `k-cap fixed${empty}`, { text });
    const wait = this.#waiter.slot;
    const waiting = wait?.id === line.id && wait.nth === cap.nth;
    const b = el(
      "button",
      `k-cap${empty}${waiting ? " waiting" : ""}`,
      {
        type: "button",
        "data-key": capKey(line.id, cap.nth),
        "aria-label": `${cap.does}: ${cap.name ?? "no key"}`,
        onclick: () => {
          this.#waitFor({ id: line.id, nth: cap.nth, does: cap.does, was: cap.name }, b);
        },
      },
      text,
    );
    return b;
  }

  #foot(changed: boolean): HTMLElement[] {
    if (!changed) {
      this.#asking = false;
      return [];
    }
    if (!this.#asking)
      return [
        el(
          "div",
          "k-settings-foot",
          {},
          button("Reset all keys", "all", "wood", () => {
            this.#stopWaiting();
            this.#say("");
            this.#asking = true;
            this.#rows?.paint();
            this.#focus("no");
          }),
        ),
      ];
    const answer = (yes: boolean): void => {
      this.#asking = false;
      this.#say("");
      if (yes) this.#keys.resetAll();
      this.#rows?.paint();
      if (!yes) this.#focus("all");
    };
    return [
      el(
        "div",
        "k-settings-foot",
        {},
        el("span", "k-name", { text: "Reset all keys?" }),
        button("Yes", "yes", "coral", () => answer(true)),
        button("No", "no", "wood", () => answer(false)),
      ),
    ];
  }

  #focus(key: string): void {
    const to = this.#rows?.root.querySelector(`[data-key="${key}"]`);
    if (to instanceof HTMLElement) to.focus({ preventScroll: true });
  }

  #say(text: string, bad = false): void {
    this.line.textContent = text;
    this.line.classList.toggle("bad", bad);
  }

  #waitingCap(): Element | null {
    const wait = this.#waiter.slot;
    return wait ? (this.#rows?.root.querySelector(`[data-key="${capKey(wait.id, wait.nth)}"]`) ?? null) : null;
  }

  #waitFor(wait: Waiting, cap: HTMLElement): void {
    this.#stopWaiting();
    this.#asking = false;
    cap.classList.add("waiting");
    sfx.tap();
    this.#say(this.#waiter.wait(wait));
  }

  #stopWaiting(): void {
    if (!this.#waiter.slot) return;
    this.#waitingCap()?.classList.remove("waiting");
    this.#waiter.stop();
    this.#say("");
  }

  pressed(on: EventTarget | null): void {
    const cap = this.#waitingCap();
    if (this.#waiter.slot && !(on instanceof Node && cap?.contains(on))) this.#stopWaiting();
  }

  take(e: KeyboardEvent): boolean {
    const cap = this.#waitingCap();
    const heard = this.#waiter.key(e);
    if (heard.prevent) e.preventDefault();
    if (!this.#waiter.slot) cap?.classList.remove("waiting");
    if (heard.say) this.#say(heard.say.text, heard.say.bad);
    if (heard.say && !heard.say.bad && heard.say.text !== "") sfx.tap();
    return heard.taken;
  }
}
