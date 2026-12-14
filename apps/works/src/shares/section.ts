/**
 * The Shares section, on a splitter's shares' own card: for each way that sends things out, its share
 * (a field to type a whole number in, and a button each side of it to step it), what that is of a
 * round (the field and "of 6" after it) and what it comes to a minute of a full line ("No belt" for a
 * way nothing takes from); one press back to sending in turn;
 * and a switch for what a way that cannot take its thing does. What it shows and asks is `shares.ts`.
 *
 * Every change is one command: a step is sent as it is pressed, a number typed when Enter is pressed
 * or the field is left. While a number is typed the other rows say what it would make of them. A
 * number that is no share turns the field coral and changes nothing; Enter on it shakes the field and
 * says why, and Escape drops what was typed and leaves the card up (`ui/typed.ts`).
 *
 * Mounting it (`ui/shares.ts` does): its `node` is a block of the card, and `show` is called with
 * each new view. The section is one element for as long as it is up, so what is typed stays: the card
 * is not drawn again while it is `busy`.
 */
import { SHARE_MOST, sideName } from "@sequoia-leaf/factory";
import { el, replay } from "@sequoia-leaf/kit/dom.ts";
import { perMinuteNode } from "@sequoia-leaf/kit/say.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { typedField } from "../ui/typed.ts";
import { SHARES_ID } from "./names.ts";
import { aMinute, type Each, eachOf, NOT_A_SHARE, refusal, roundOf, type SharesView, withShare } from "./shares.ts";

export interface SharesSection {
  readonly node: HTMLElement;
  /** What it shows from now on. A number being typed stays as the player has it. */
  show(view: SharesView): void;
  /** Whether a field is typed in: nothing under it is drawn again meanwhile. */
  busy(): boolean;
  close(): void;
}

/** A way's row: its field and steps, and what it says of its share. */
interface Row {
  readonly way: number;
  readonly input: HTMLInputElement;
  readonly less: HTMLButtonElement;
  readonly more: HTMLButtonElement;
  readonly of: HTMLElement;
  readonly rate: HTMLElement;
}

/** What a way that sends nothing says in place of a share. */
const NONE = { shut: "Shut", in: "Takes things in", sends: "" } as const;

/** What the rows list of a view: they are made again only when this differs. */
const shapeOf = (v: SharesView): string => JSON.stringify([v.sides, v.ways.map((w) => w.state), v.ask === null]);

export function sharesSection(first: SharesView): SharesSection {
  const life = scope();
  const made = life.turns();
  const s: {
    view: SharesView;
    /** The shares a number being typed asks for, shown at once; null for the view's own. */
    draft: Each | null;
    /** The row typed in since it was last entered. */
    dirty: Row | null;
    shape: string;
    rows: Row[];
  } = { view: first, draft: null, dirty: null, shape: "", rows: [] };

  const turns = el("button", "k-btn wood sm shr-turns", { type: "button", text: "In turn" });
  const holds = el("button", "k-btn sm", { type: "button", text: "Hold the line" });
  const passes = el("button", "k-btn sm", { type: "button", text: "Pass it on" });
  const blocked = el("div", "shr-blocked shr-wide", { role: "group", "aria-label": "A blocked way" }, holds, passes);
  const head = el("div", "shr-head shr-wide", {}, el("div", "k-label", { text: "Ways out" }), turns);
  const rows = el("div", "shr-rows");
  const node = el("div", "shr", { id: SHARES_ID }, rows);

  const may = (): boolean => s.view.ask !== null;
  const now = (): Each => s.draft ?? eachOf(s.view);

  /**
   * Asks the yard for shares, unless they are what it shows already: its own, or sending in turn, the
   * 1 each that turns are read as, passed on. So the number a field shows typed again, or the switch
   * pressed where it stands, changes nothing.
   */
  function send(each: Each, spill: boolean): void {
    const v = s.view;
    const own = eachOf(v);
    s.draft = null;
    if (spill === v.spill && each.every((n, w) => n === own[w])) return paint();
    v.ask?.(each, spill);
    paint();
  }

  /** What a row's field asks for as it stands: shares the yard takes; why not; or nothing yet. */
  function askedOf(r: Row): { readonly each: Each } | { readonly why: string } | null {
    const text = r.input.value.trim();
    if (text === "") return null;
    const each = withShare(eachOf(s.view), r.way, /^\d{1,2}$/.test(text) ? Number(text) : -1);
    const why = refusal(each);
    return why === null ? { each } : { why };
  }

  function typedIn(r: Row): void {
    s.dirty = r;
    const asked = askedOf(r);
    r.input.classList.toggle("bad", asked !== null && "why" in asked);
    s.draft = asked !== null && "each" in asked ? asked.each : null;
    paint();
  }

  /** Enter in a field: what it asks for is sent, or the field shakes and says why. A finger's field is put away. */
  function entered(r: Row): void {
    const asked = s.dirty === r ? askedOf(r) : null;
    if (s.dirty === r && (asked === null || "why" in asked)) {
      r.input.classList.add("bad");
      replay(r.input, "shake");
      return s.view.refuse(asked?.why ?? NOT_A_SHARE);
    }
    s.dirty = null;
    if (asked && "each" in asked) send(asked.each, s.view.spill);
    r.input.blur();
  }

  /** A step, from the row's share: a number typed in it and not yet entered is what it steps from. */
  function step(r: Row, by: number): void {
    const typed = s.dirty === r ? askedOf(r) : null;
    const from = typed && "each" in typed ? typed.each : eachOf(s.view);
    const each = withShare(from, r.way, (from[r.way] ?? 0) + by);
    const why = refusal(each);
    if (why !== null) return s.view.refuse(why);
    s.dirty = null;
    r.input.classList.remove("bad");
    send(each, s.view.spill);
  }

  /** The rows, made again only when what they list differs: a way that sends has a field, one that does not says why. */
  function build(shape: string): void {
    const own = made(shape);
    s.rows = [];
    const cells: Node[] = [head];
    for (const [way, w] of s.view.ways.entries()) {
      const name = sideName(s.view.sides[way] ?? 0);
      const what = el("span", "shr-what", { text: name });
      if (!w.sends) {
        cells.push(what, el("span", "shr-none", { text: NONE[w.state] }));
        continue;
      }
      const input = el("input", "k-field shr-field", {
        type: "text",
        inputmode: "numeric",
        maxlength: 2,
        "aria-label": `${name}, share`,
        autocomplete: "off",
        enterkeyhint: "done",
      });
      const less = el("button", "k-btn slate shr-by", { type: "button", "aria-label": `${name}: one less`, text: "−" });
      const more = el("button", "k-btn slate shr-by", { type: "button", "aria-label": `${name}: one more`, text: "+" });
      const r: Row = { way, input, less, more, of: el("b", "shr-of"), rate: el("b", "shr-rate") };
      typedField(own, input, {
        entered: () => input.select(),
        typed: () => typedIn(r),
        done: () => entered(r),
        dropped: () => (s.dirty = null),
        left() {
          input.classList.remove("bad");
          const asked = s.dirty === r ? askedOf(r) : null;
          s.dirty = null;
          if (asked && "each" in asked && node.isConnected) send(asked.each, s.view.spill);
          else s.draft = null;
          paint();
        },
      });
      // A step leaves the field its focus where it has it, and so a phone's keyboard as it is.
      for (const [b, by] of [
        [less, -1],
        [more, 1],
      ] as const) {
        own.on(b, "mousedown", (e) => e.preventDefault());
        own.on(b, "click", () => step(r, by));
      }
      s.rows.push(r);
      cells.push(what, el("span", "shr-step", {}, less, input, more), el("span", "shr-data", {}, r.of, r.rate));
    }
    cells.push(el("i", "shr-rule shr-wide"), el("div", "k-label shr-wide", { text: "A blocked way" }), blocked);
    rows.replaceChildren(...cells);
  }

  /** Everything the section shows, from the view and the number being typed: in place, so nothing moves and what is typed stays. */
  function paint(): void {
    const v = s.view;
    const each = now();
    for (const r of s.rows) {
      const share = each[r.way] ?? 0;
      if (s.dirty !== r) r.input.value = String(share);
      r.input.readOnly = !may();
      // The field is the share, and what follows it what that is of: "[1] of 6".
      r.of.textContent = `of ${roundOf(each)}`;
      // A way nothing takes from says so where the rest say what they get a minute.
      const led = v.ways[r.way]?.led === true;
      r.rate.replaceChildren(led ? perMinuteNode(aMinute(v, share, each)) : "No belt");
      r.rate.classList.toggle("none", !led);
      // A step that would leave no way a share, or take one past the most, is not there to press.
      r.less.disabled = !may() || refusal(withShare(each, r.way, share - 1)) !== null;
      r.more.disabled = !may() || share >= SHARE_MOST;
    }
    node.classList.toggle("ro", !may());
    turns.disabled = !may() || !v.set;
    for (const [b, on] of [
      [holds, !v.spill],
      [passes, v.spill],
    ] as const) {
      b.classList.toggle("slate", !on);
      b.setAttribute("aria-pressed", String(on));
      b.disabled = !may();
    }
  }

  life.on(turns, "click", () => {
    s.draft = null;
    s.view.ask?.(null, false);
  });
  life.on(holds, "click", () => send(eachOf(s.view), false));
  life.on(passes, "click", () => send(eachOf(s.view), true));

  function show(view: SharesView): void {
    s.view = view;
    if (s.dirty === null) s.draft = null;
    const shape = shapeOf(view);
    if (shape !== s.shape && !busy()) {
      s.shape = shape;
      build(shape);
    }
    paint();
  }

  const busy = (): boolean => s.rows.some((r) => r.input === document.activeElement);
  show(first);
  return { node, show, busy, close: () => life.close() };
}
