import { el } from "./dom.ts";

export interface Choice<Id extends string> {
  readonly id: Id;
  readonly name: string;
  readonly sub?: string;
}

export interface ChoicesOf<Id extends string> {
  readonly kind: "tabs" | "radio";
  readonly name: string;
  readonly chosen: Id;
  readonly row?: string;
  readonly look?: string;
  readonly page?: Pick<Element, "setAttribute">;
  readonly choose: (id: Id) => void;
}

export interface Choices<Id extends string> {
  readonly el: HTMLElement;
  select(id: Id): void;
  focus(): void;
}

const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };
const DOWN_THE_LIST: Readonly<Record<string, number>> = { ...STEPS, ArrowUp: -1, ArrowDown: 1 };

export function stepped<Id extends string>(
  ids: readonly Id[],
  at: Id,
  key: string,
  kind: ChoicesOf<Id>["kind"],
): Id | null {
  const step = (kind === "radio" ? DOWN_THE_LIST : STEPS)[key];
  if (step === undefined || ids.length === 0) return null;
  const i = Math.max(0, ids.indexOf(at));
  return ids[(i + step + ids.length) % ids.length] ?? null;
}

export function choices<Id extends string>(items: readonly Choice<Id>[], of: ChoicesOf<Id>): Choices<Id> {
  const tabs = of.kind === "tabs";
  const base = `k-${of.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const idOf = (id: Id): string => `${base}-${id}`;
  const controls = new Map(
    items.map((c) => [
      c.id,
      c.sub === undefined
        ? el("button", `k-btn ${of.look ?? ""}`.trim(), {
            type: "button",
            id: idOf(c.id),
            role: tabs ? "tab" : "radio",
            text: c.name,
          })
        : el(
            "button",
            `k-btn k-two ${of.look ?? ""}`.trim(),
            { type: "button", id: idOf(c.id), role: tabs ? "tab" : "radio" },
            el("span", "", { text: c.name }),
            el("span", "k-sub", { text: c.sub }),
          ),
    ]),
  );
  const pressed = (at: EventTarget | null): Choice<Id> | undefined =>
    items.find((c) => controls.get(c.id) === at) ??
    items.find((c) => typeof Node === "function" && at instanceof Node && controls.get(c.id)?.contains(at));
  let chosen = of.chosen;
  const select = (id: Id): void => {
    chosen = id;
    for (const [at, b] of controls) {
      b.setAttribute(tabs ? "aria-selected" : "aria-checked", String(at === id));
      b.tabIndex = at === id ? 0 : -1;
    }
    of.page?.setAttribute("aria-labelledby", idOf(id));
  };
  const pick = (id: Id): void => {
    if (id === chosen) return;
    select(id);
    controls.get(id)?.focus();
    of.choose(id);
  };
  const row = el(
    "div",
    `k-tabs ${of.row ?? ""}`.trim(),
    {
      role: tabs ? "tablist" : "radiogroup",
      "aria-label": of.name,
      onclick: (e: Event) => {
        const hit = pressed(e.target);
        if (hit) pick(hit.id);
      },
      onkeydown: (e: Event) => {
        const next =
          "key" in e && typeof e.key === "string"
            ? stepped(
                items.map((c) => c.id),
                chosen,
                e.key,
                of.kind,
              )
            : null;
        if (next === null) return;
        e.preventDefault();
        pick(next);
      },
    },
    ...controls.values(),
  );
  if (tabs) of.page?.setAttribute("role", "tabpanel");
  select(chosen);
  return {
    el: row,
    select,
    focus: () => controls.get(chosen)?.focus({ preventScroll: true }),
  };
}
