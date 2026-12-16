/** A Factory is another yard to build on. Only travelling through the wall and
 * deciding where a layout should go are specific to this machine. */
import {
  cleanName,
  factoriesOf,
  type Factory,
  factoryId,
  type FactoryPlan,
  factoryPrice,
  factoryQuote,
  factorySize,
  floorPlan,
  floorSize,
  isFactory,
  KIND_INFO,
  NONE,
  piecesOf,
  PRINT_NAMES,
  savedFactory,
  shellPrice,
  yardAt,
} from "@sequoia-leaf/factory";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { coinsText } from "@sequoia-leaf/kit/say.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import type { Art } from "../art/index.ts";
import { yardSfx } from "../sound.ts";
import { builds, S, toolHooks } from "../state.ts";
import { setTool } from "../tools.ts";
import { coins, doNow } from "../yard.ts";
import { nameWords } from "../yours.ts";
import { openToolBox } from "./code.ts";
import { showFactoryRates } from "./factory-rates.ts";
import { feed } from "./notes.ts";
import { $, button, when, yardIcon } from "./parts.ts";
import { thumb } from "./thumb.ts";

export async function enterMill(id: number, port: number): Promise<void> {
  const { stepIn } = await import("../outposts/through.ts");
  await stepIn(id, port);
}
export async function leaveMill(port?: number): Promise<void> {
  const { stepOut } = await import("../outposts/through.ts");
  await stepOut(port);
}

function floorName(f: Factory): string {
  return savedFactory(f.yard, f.plan)?.name || KIND_INFO[f.yard.kind[f.tile] ?? NONE]?.name || "Factory";
}

export function millName(): string | null {
  const f = S.world.inside;
  return f ? floorName(f) : null;
}

/** Keep the two sides of the line one press apart while building in the yard.
 * The shortcut belongs to this visit and goes away with the shell or the yard. */
export function millBar(art: Art, fitFloor: () => void): () => void {
  let last = 0;
  const words = el("span");
  const back = button("wood sm", [icon("back"), words], () => {
    if (S.world.inside) void leaveMill();
    else if (last) void enterMill(last, -1);
  });
  const label = el("span", "", {}, "Save", el("span", "mill-detail", { text: " layout" }));
  const save = button("sm", [yardIcon("projects"), label], saveLayout);
  save.setAttribute("aria-label", "Save layout");
  const name = el("span");
  const place = el("span", "k-gold");
  const here = el("span", "mill-here k-plaque k-s", {}, name, place);
  let where = "";
  tip(
    back,
    () => words.textContent ?? "",
    () => where,
  );
  tip(save, "Save layout", () => "Use your line in another Factory.");
  const rates = button("wood sm", ["Rates"], () => showFactoryRates(art, last));
  tip(rates, "Factory rates", () => "See power, hourly deliveries and the cost of more copies.");
  const fit = button("wood sm", ["Fit"], fitFloor);
  tip(fit, "Fit the floor", () => "See all four walls. Space does the same.");
  const bar = el("div", "mill-bar", {}, back, here, fit, rates, save);
  $("bar").prepend(bar);
  return when(
    () => S.site + "/" + (last ? S.home.rev : 0),
    () => {
      const w = S.world;
      const f = w.inside ?? (last ? yardAt(S.home, -last)?.inside : null);
      if (!f || (!w.inside && f.yard !== w)) {
        bar.hidden = true;
        last = 0;
        return;
      }
      last = factoryId(f);
      const inside = !!w.inside;
      bar.hidden = false;
      bar.classList.toggle("mill-outside", !inside);
      back.dataset.toggle = "factory-" + last;
      words.textContent = inside ? "Outside" : "Inside";
      back.setAttribute("aria-label", words.textContent);
      here.hidden = inside;
      name.textContent = floorName(f);
      place.textContent = positionOf(f);
      where = inside
        ? "Return to the yard. Changes here are already saved."
        : "Back to " + floorName(f) + " · " + titleOf(f);
    },
  );
}

function positionOf({ yard, tile }: Factory): string {
  return (tile % yard.land.w) + ", " + Math.floor(tile / yard.land.w);
}

function titleOf(f: Factory): string {
  return nameWords(f.yard.site) + " · " + positionOf(f);
}

function matches(f: Factory, plan: FactoryPlan): boolean {
  if (f.version !== plan.version) return false;
  const print = floorPlan(f, "", false)?.print;
  if (!print) return false;
  const { pieces, clocks } = plan.print;
  return (
    print.pieces.length === pieces.length &&
    pieces.every((v, n) => print.pieces[n] === v) &&
    print.clocks?.length === clocks?.length &&
    (!clocks || clocks.every((v, n) => print.clocks?.[n] === v))
  );
}

const check = (text: string, change: () => void) => {
  const box = el("input", "", { type: "checkbox", onchange: change });
  const label = el("label", "mill-check", {}, box, text);
  return { box, label };
};
const issue = () => el("div", "say bad", { role: "status" });
const warn = (host: HTMLElement, why: string): void => {
  host.textContent = why;
  yardSfx.no();
};
const spent = (n: number) => (n > 0 ? coinsText(n) : n < 0 ? coinsText(-n) + " back" : "No cost");

function saveLayout(): void {
  const w = S.world;
  const f = w.inside;
  if (!f) return;
  const prior = savedFactory(w, f.plan);
  const plan = floorPlan(f, "", !!prior);
  const name = prior?.name ?? "Factory " + (w.factoryPlans.length + 1);
  openToolBox("Save layout", (life, close) => {
    const cancel = button("wood sm", ["Close"], close);
    if (!plan)
      return [
        el("p", "", { text: "Build your first line here, then save it to place more copies." }),
        el("div", "k-row end", {}, cancel),
      ];
    const field = el("input", "k-field", {
      type: "text",
      "aria-label": "Layout name",
      value: name,
      maxlength: PRINT_NAMES.most,
    });
    life.on(field, "focus", () => field.select());
    const shown = el("div", "k-row", {}, thumb(piecesOf(plan.print.pieces, plan.print.clocks)), field);
    const refusal = issue();
    const bill = el("div", "k-s k-dim", { role: "status" });
    const details = el("details", "mill-copies");
    const toggle = el("summary", "", { text: "Update other copies" });
    const others = prior ? factoriesOf(w).filter((o) => o !== f && o.plan === prior.id) : [];
    const separate = check("Save as a new layout", update);
    // A copy left behind on an earlier revision, or changed by hand, deserves an
    // individual choice. Bulk updates only tick copies still matching the saved line.
    const rows = others.map((o) => {
      const changed = !prior || !matches(o, prior);
      const row = check(titleOf(o), update);
      if (changed)
        row.label.append(
          el("small", "k-s k-gold", { text: o.version !== prior?.version ? "v" + o.version : "Edited" }),
        );
      return { f: o, changed, ...row };
    });
    const alike = rows.filter((row) => !row.changed);
    if (prior && prior.version !== f.version) separate.box.checked = true;
    const selected = () => (separate.box.checked ? [] : rows.filter((r) => r.box.checked).map((r) => r.f));
    const all = check(alike.length === rows.length ? "All copies" : "All unchanged copies", () => {
      for (const row of alike) row.box.checked = all.box.checked;
      update();
    });
    all.label.hidden = alike.length < 2;
    details.append(toggle, all.label, ...rows.map((r) => r.label));
    let price = 0;
    const save = button("sm", ["Save"], () => {
      const title = cleanName(field.value);
      if (!title) return warn(refusal, "Give this layout a name.");
      const targets = selected();
      const did = doNow({
        do: "saveFactory",
        name: title,
        version: separate.box.checked ? 0 : (prior?.version ?? 0),
        update: targets.map(factoryId),
        price,
      });
      if ("refused" in did) return warn(refusal, did.why);
      close();
      yardSfx.plan();
      feed(
        targets.length
          ? "Saved " +
              title +
              " and updated " +
              targets.length +
              " other " +
              (targets.length === 1 ? "copy." : "copies.")
          : "Saved " + title + ".",
      );
      toolHooks.changed();
    });
    function update(): void {
      if (!plan) return;
      const chosen = selected();
      const n = chosen.length;
      const quote = factoryQuote(w, plan, chosen);
      price = quote.price ?? 0;
      details.hidden = rows.length === 0 || separate.box.checked;
      const same = alike.filter((row) => row.box.checked).length;
      all.box.checked = same === alike.length;
      all.box.indeterminate = same > 0 && same < alike.length;
      toggle.textContent = "Update other copies (" + n + "/" + rows.length + ")";
      refusal.textContent = quote.why ?? (price > coins() ? "Not enough Coins for these copies." : "");
      save.disabled = !!refusal.textContent;
      bill.textContent = n
        ? spent(price) + " · Updates " + n + (n === 1 ? " copy" : " copies") + " and clears Undo."
        : others.length
          ? "Only this Factory changes. The other copies keep running."
          : "Place copies from Factory → Saved layouts.";
    }
    update();
    return [
      shown,
      ...(prior ? [separate.label] : []),
      details,
      bill,
      refusal,
      el("div", "k-row end", {}, cancel, save),
    ];
  });
}

/** The same shelf places a copy or swaps the inside of a standing Factory. A price
 * always belongs to the revision and the exact operation the member sees. */
export function showLayouts(id?: number): void {
  const y = S.world;
  const f = id === undefined ? null : yardAt(S.home, -id)?.inside;
  if (id !== undefined && f?.yard !== y) return;
  const k = f ? y.kind[f.tile] : builds(S.tool) ? S.tool : NONE;
  if (k === undefined || !isFactory(k)) return;
  const size = factorySize(k);
  if (!size) return;
  const plans = y.factoryPlans.filter((p) => p.kind === k && (!f || p.walls === f.walls));
  openToolBox(f ? "Replace layout" : "Saved layouts", (_life, close) => {
    const cancel = button("wood sm", ["Close"], close);
    if (!plans.length)
      return [
        el("p", "", {
          text:
            "Place this " + size.side + "×" + size.side + " Factory, step inside and save a layout to find it here.",
        }),
        el("div", "k-row end", {}, cancel),
      ];
    const list = el("div", "k-col mill-plans");
    const bill = el("div", "k-s k-dim");
    const refusal = issue();
    const rows = new Map<FactoryPlan, HTMLButtonElement>();
    let selected = plans.find((p) => p.id === (f?.plan ?? S.factoryPlan?.id)) ?? plans[0];
    let price = 0;
    const use = button("sm", [f ? "Replace" : "Place"], () => {
      if (!selected) return;
      if (f) {
        const did = doNow({
          do: "fitFactory",
          factory: factoryId(f),
          plan: selected.id,
          version: selected.version,
          price,
        });
        if ("refused" in did) return warn(refusal, did.why);
        close();
        yardSfx.plan();
        feed("Fitted " + selected.name + ".");
        toolHooks.changed();
      } else {
        close();
        S.factoryPlan = selected;
        setTool(selected.kind);
      }
    });
    const forget = button("wood sm", ["Forget"], () => {
      if (!selected) return;
      const plan = selected;
      openToolBox("Forget " + plan.name + "?", (_hold, back) => {
        const error = issue();
        return [
          el("p", "", { text: "All placed copies keep their machines and goods." }),
          error,
          el(
            "div",
            "k-row",
            {},
            button("sm", ["Forget layout"], () => {
              const did = doNow({ do: "forgetFactory", plan: plan.id, version: plan.version });
              if ("refused" in did) return warn(error, did.why);
              if (S.factoryPlan?.id === plan.id) S.factoryPlan = null;
              back();
              toolHooks.changed();
            }),
            button("wood sm", ["Keep"], back),
          ),
        ];
      });
    });
    function choose(plan: FactoryPlan): void {
      selected = plan;
      for (const [p, row] of rows) row.setAttribute("aria-pressed", String(p === plan));
      const quote = f ? factoryQuote(y, plan, [f]) : { price: factoryPrice(y, plan), why: null };
      price = quote.price ?? 0;
      const why = quote.why ?? (price > coins() ? "Not enough Coins for these machines." : "");
      use.disabled = !!why;
      const shell = shellPrice(y, plan.kind);
      bill.textContent = f
        ? spent(price) + " · Keeps the shell and belts outside. Clears Undo."
        : spent(price) + " · " + spent(shell) + " for the shell + " + spent(price - shell) + " inside.";
      refusal.textContent = why;
    }
    for (const plan of plans) {
      const pieces = piecesOf(plan.print.pieces, plan.print.clocks);
      const room = floorSize(k, plan.walls);
      const row = button(
        "wood sm",
        [
          thumb(pieces),
          el("span", "", { text: plan.name }),
          el("span", "k-s k-dim", {
            text: (room ? room.w + "×" + room.h + " · " : "") + pieces.length + " pieces · v" + plan.version,
          }),
        ],
        () => choose(plan),
      );
      rows.set(plan, row);
      list.append(row);
    }
    if (selected) choose(selected);
    return [list, bill, refusal, el("div", "k-row end", {}, forget, cancel, use)];
  });
}
