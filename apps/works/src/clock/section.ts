/**
 * The Clock section, on a clock's own card: a slider, a percent field, and a field for each thing the
 * piece takes and makes a minute. Changing any one sets all the others as it is changed, with what
 * the piece draws and the slots it uses beside them; the yard is asked once, when the change is
 * finished (`ClockView.set`). What it shows and means is `clock.ts`; a field's sum is `ratio.ts`.
 *
 * Mounting it (`ui/clocks.ts` does, for the clock's card while it is up): its `node` is a block of the
 * card (`{ body: section.node }`), and `show` is called with each new view. The section is one element
 * for as long as it is up, so what is typed and held stay: the card is not drawn again while it is
 * `busy`, and is drawn again through `kept`, which gives the slider its focus back.
 *
 * A field at rest shows its number (`shown`); typed in, it shows the sum that says it exactly
 * (`typed`). Text that is no sum, or a clock the yard would refuse, turns the field coral and
 * changes nothing; Enter on it shakes the field and says the rules' why, and Escape drops what was
 * typed and leaves the card up. On a touch screen the slider gives its place to the signs a number
 * pad lacks while a field is typed in.
 *
 * The slider snaps to whole percents and holds within `HOLD_PX` of its marks. A drag, or a key held,
 * is shown as it goes and sent when it is let go; a double click, or the 100% button, is 100.
 *
 * Match, at the end of the first group's rule, sets each piece that waited in the last minute to what
 * it did (`match.ts`), all of them as one change. With nothing to set it stands dimmed with why as
 * its title, and pressed, says why as any refusal is said.
 *
 * The section's own element has the id `CLOCK_ID`, its percent field `PERCENT_ID` and its Match
 * button `MATCH_ID` (`names.ts`, with the class of the button that opens the clock's own card): the
 * names another module points at it by, which stay as they are whatever the clock is.
 */
import { CLOCK_MOST, SLOT_POINTS } from "@sequoia-leaf/factory";
import { lastVia, thing } from "@sequoia-leaf/kit/card.ts";
import { layer } from "@sequoia-leaf/kit/dialog.ts";
import { el, icon, replay } from "@sequoia-leaf/kit/dom.ts";
import { exact, PER_MINUTE, whole } from "@sequoia-leaf/kit/say.ts";
import { type Scope, scope } from "@sequoia-leaf/kit/scope.ts";

import { yardSfx } from "../sound.ts";
import { yardIcon } from "../ui/parts.ts";
import {
  clockFor,
  type ClockView,
  floor,
  FULL,
  type Gate,
  HOLDS,
  judge,
  type Matching,
  matching,
  MOST_SLOTS,
  pointed,
  reach,
  type Reading,
  reading,
  shared,
  slotsAt,
  stepped,
  used,
} from "./clock.ts";
import { CLOCK_ID, MATCH_ID, PERCENT_ID } from "./names.ts";
import { asNumber, type Ratio, ratio, same, shown, sum, typed } from "./ratio.ts";

/** How near a hold the pointer is held to it, in CSS pixels each side. */
const HOLD_PX = 5;
/** The signs a field takes that a number pad has no key for. */
const SIGNS = ["/", "*", "-", "+", "(", ")"] as const;
/** What the slider's keys step by; Shift makes it ten times. */
const STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 10,
  PageDown: -10,
};

export interface ClockSection {
  readonly node: HTMLElement;
  /** What it shows from now on. A change being made stays as the player has it. */
  show(view: ClockView): void;
  /** Whether a field is typed in or the slider is held: nothing under it is drawn again meanwhile. */
  busy(): boolean;
  /** Draws what holds the section again (`draw`), the slider keeping the keyboard. */
  kept(draw: () => void): void;
  close(): void;
}

/** A field: what it reads of a clock, and the clock a number typed in it asks for. */
interface Field {
  readonly input: HTMLInputElement;
  readonly says: (clock: Ratio | null, r: Reading) => Ratio | null;
  readonly asks: (typed: Ratio, r: Reading) => Ratio | null;
}

/** A number typed in a field, as a clock: one the yard takes; one it refuses, with the rules' why and the slots it would use; or nothing yet. */
type Asked =
  | { readonly is: "fits"; readonly clock: Ratio }
  | { readonly is: "unfinished" }
  | { readonly is: "refused"; readonly why: string | null; readonly needs: number };

const at = (percent: number): string => String(percent / CLOCK_MOST);
const placed = (node: HTMLElement, percent: number): HTMLElement => {
  node.style.setProperty("--at", at(percent));
  return node;
};

const cell = (cls: string, ...kids: (Node | string | null)[]): HTMLElement => el("span", cls, {}, ...kids);

const gateOf = (g: Gate): string | boolean | null => (g.open ? true : g.by);
/** What the rows list of a view: they are made again only when this differs. */
const shapeOf = (v: ClockView): string =>
  JSON.stringify([
    reading(v, null).totals.map((t) => [t.label, t.ref]),
    v.pieces.map((p) => [p.draws !== null, p.gives !== null]),
    gateOf(v.under),
    gateOf(v.above),
    v.set === null,
  ]);

/** Why Match has nothing to set, for one piece or several: said as its title, and on the line when it is pressed. */
function matchWhy(m: Exclude<Matching, { is: "to" }>, pieces: number): string {
  if (m.is === "counting") return "Still counting what arrives and what is taken";
  if (m.is === "none") return "Nothing arrived and nothing was taken in the last minute";
  return pieces === 1 ? "It did not wait in the last minute" : "None of them waited in the last minute";
}

/** One side of 100 while it is locked, a row as the others are: the side, and where its number would be, what opens it, by its name behind a lock. Nothing where nothing is said to open it. */
function lockedRow(label: string, gate: Gate): Node[] {
  if (gate.open || gate.by === null) return [];
  const opens = el("b", "clk-val", {}, icon("lock"), thing(gate.by));
  return [el("div", "clk-wide clk-locked", {}, cell("clk-what", label), opens)];
}

export function clockSection(first: ClockView): ClockSection {
  const life = scope();
  const s: {
    view: ClockView;
    /** The clock a change being made asks for, shown at once; null for the view's own. */
    draft: Ratio | null;
    /** The slots a clock out of reach would need, while it is asked for. */
    wants: number | null;
    /** The pointer holding the slider, and the last whole percent it was at. */
    held: { pointer: number; last: number } | null;
    /** A key of the slider's is down, its change not yet sent. */
    keyed: boolean;
    /** The field typed in since it was last entered. */
    dirty: Field | null;
    shape: string;
    fields: Field[];
    pegs: string;
  } = { view: first, draft: null, wants: null, held: null, keyed: false, dirty: null, shape: "", fields: [], pegs: "" };

  // ---------- the parts that are always there ----------

  const reset = el("button", "k-btn wood sm", { type: "button", text: "100%" });
  const match = el("button", "k-btn sm clk-match", { type: "button", id: MATCH_ID, text: "Match" });
  const head = el("div", "clk-head", {}, el("div", "k-label", { text: "Clock %" }), reset);
  const groove = el("i", "clk-groove");
  const fill = el("i", "clk-fill");
  const low = placed(el("i", "clk-shut low"), 100);
  const high = el("i", "clk-shut high");
  const peg = el("i", "clk-peg");
  const pegs = el("span", "clk-pegs");
  const rail = el(
    "div",
    "clk-rail",
    {},
    groove,
    fill,
    low,
    high,
    ...HOLDS.map((m) => placed(el("i", m < 100 ? "clk-mark half" : m > 100 ? "clk-mark slot" : "clk-mark"), m)),
    pegs,
    peg,
  );
  const pips = Array.from({ length: MOST_SLOTS }, (_, i) => {
    const count = el("span", "clk-count");
    const pip = placed(
      el("span", "clk-pip", {}, el("i", "clk-socket"), icon("lock"), count),
      100 + SLOT_POINTS * (i + 0.5),
    );
    return { pip, count };
  });
  const ticks = el(
    "div",
    "clk-ticks",
    { "aria-hidden": "true" },
    ...HOLDS.map((m) => placed(el("span", "clk-tick", { text: String(m) }), m)),
    ...pips.map((p) => p.pip),
  );
  const slide = el("div", "clk-slide", { role: "slider", tabindex: 0, "aria-label": "Clock" }, rail, ticks);
  const keys = el(
    "div",
    "clk-keys",
    {},
    ...SIGNS.map((sign) => el("button", "k-btn slate sm", { type: "button", tabindex: -1, text: sign })),
  );
  const rows = el("div", "clk-rows");
  const node = el("div", "clk", { id: CLOCK_ID });

  // ---------- fields ----------

  function fieldOf(own: Scope, name: string, says: Field["says"], asks: Field["asks"]): Field {
    const input = el("input", "k-field clk-field", {
      type: "text",
      inputmode: "decimal",
      "aria-label": name,
      autocomplete: "off",
      spellcheck: "false",
      enterkeyhint: "done",
    });
    const f: Field = { input, says, asks };
    const typing: { over: () => void } = { over: () => undefined };
    // A card put away with the field still typed in tells the field nothing: the layer goes with the field's own scope.
    own.hold(() => typing.over());
    own.on(input, "focus", () => {
      const now = says(s.draft ?? shared(s.view), reading(s.view, s.draft));
      input.value = now === null ? "" : typed(now);
      input.select();
      node.classList.toggle("typing", lastVia() === "touch");
      // While it is typed in, the field is what Escape puts away, before the card it is on (`dialog.ts`):
      // what was typed is dropped, and the layer let go first, so the focus is not given back to the field.
      typing.over();
      typing.over = layer(
        () => null,
        () => {
          s.dirty = null;
          typing.over();
          input.blur();
        },
      );
    });
    own.on(input, "input", () => typedIn(f));
    own.on(input, "keydown", (e) => {
      // What is typed in a field is the field's: no key of it reaches the yard.
      e.stopPropagation();
      if (e.key !== "Enter") return;
      entered(f);
      e.preventDefault();
    });
    own.on(input, "blur", () => {
      typing.over();
      node.classList.remove("typing");
      input.classList.remove("bad");
      const asked = s.dirty === f ? askedOf(f) : null;
      s.dirty = null;
      s.wants = null;
      if (asked?.is === "fits" && node.isConnected) send(asked.clock);
      else s.draft = held() ? s.draft : null;
      paint();
    });
    // A phone's keyboard coming up leaves less of the screen: the field typed in stays in view.
    const screen = typeof visualViewport === "undefined" ? null : visualViewport;
    if (screen)
      own.on(screen, "resize", () => {
        if (document.activeElement === input) input.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    return f;
  }

  function askedOf(f: Field): Asked {
    const got = sum(f.input.value);
    if (!got.ok) return got.why === "bad" ? { is: "refused", why: null, needs: 0 } : { is: "unfinished" };
    const clock = f.asks(got.value, reading(s.view, null));
    const verdict = clock === null ? null : judge(s.view, clock);
    if (clock !== null && verdict?.ok) return { is: "fits", clock };
    return verdict && !verdict.ok
      ? { is: "refused", why: verdict.why, needs: verdict.needs }
      : { is: "refused", why: null, needs: 0 };
  }

  /** The slots a refused clock would use, where slots are what it is short of: more than the yard has for these pieces. */
  const short = (needs: number): number | null =>
    s.view.above.open && needs > s.view.slots.free + used(s.view) ? needs : null;

  /** A field's text changed: the clock it asks for is shown in everything else at once. */
  function typedIn(f: Field): void {
    s.dirty = f;
    const asked = askedOf(f);
    f.input.classList.toggle("bad", asked.is === "refused");
    if (asked.is === "fits") s.draft = asked.clock;
    else if (asked.is === "refused") s.draft = null;
    s.wants = asked.is === "refused" ? short(asked.needs) : null;
    paint();
  }

  /** Enter in a field: what it asks for is sent, or the field shakes, with the rules' why where they have one. A finger's field is put away; a keyboard's stays, to be typed over. */
  function entered(f: Field): void {
    const asked = s.dirty === f ? askedOf(f) : null;
    if (asked !== null && asked.is !== "fits") {
      f.input.classList.add("bad");
      replay(f.input, "shake");
      if (asked.is === "refused" && asked.why !== null) s.view.refuse(asked.why);
      else yardSfx.no();
      return;
    }
    if (lastVia() === "touch") return f.input.blur();
    s.dirty = null;
    if (asked) send(asked.clock);
    const now = f.says(s.draft ?? shared(s.view), reading(s.view, s.draft));
    f.input.value = now === null ? "" : typed(now);
    f.input.select();
  }

  // ---------- setting ----------

  const held = (): boolean => s.held !== null || s.keyed;
  const may = (): boolean => s.view.set !== null;

  /** Asks the yard for a clock, shown meanwhile; nothing is asked for the clock every piece has already. */
  function send(clock: Ratio): void {
    const verdict = judge(s.view, clock);
    const own = shared(s.view);
    if (!verdict.ok || (own !== null && same(own, clock))) {
      s.draft = null;
      return paint();
    }
    s.draft = clock;
    paint();
    s.view.set?.(verdict.clock);
  }

  /** A whole percent the slider is put at, kept within what the yard allows; out of reach for slots, what it would need is said. */
  function put(percent: number): number {
    const to = Math.min(reach(s.view), Math.max(floor(s.view), percent));
    s.wants = percent > to ? short(slotsAt(ratio(percent)) * s.view.pieces.length) : null;
    s.draft = ratio(to);
    paint();
    return to;
  }

  function drag(x: number): void {
    const box = rail.getBoundingClientRect();
    if (!s.held || box.width <= 0) return;
    const to = put(pointed((x - box.left) / box.width, HOLD_PX / box.width));
    // A hold is felt as it is reached.
    if (to !== s.held.last && HOLDS.includes(to)) yardSfx.turn();
    s.held.last = to;
  }

  function letGo(sent: boolean): void {
    const clock = s.draft;
    s.held = null;
    s.keyed = false;
    s.wants = null;
    if (sent && clock) send(clock);
    else {
      s.draft = null;
      paint();
    }
  }

  life.on(slide, "pointerdown", (e) => {
    if (!may() || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    slide.setPointerCapture(e.pointerId);
    slide.focus({ preventScroll: true });
    s.held = { pointer: e.pointerId, last: -1 };
    // A press on the peg takes hold of it where it is; anywhere else brings it there.
    if (e.target !== peg) drag(e.clientX);
  });
  life.on(slide, "pointermove", (e) => {
    if (s.held?.pointer === e.pointerId) drag(e.clientX);
  });
  life.on(slide, "pointerup", (e) => {
    if (s.held?.pointer === e.pointerId) letGo(true);
  });
  // A press taken by the browser (a scroll begun on it) or lost sets nothing.
  life.on(slide, "pointercancel", () => s.held && letGo(false));
  life.on(slide, "lostpointercapture", () => s.held && letGo(false));
  life.on(slide, "dblclick", () => may() && send(FULL));
  life.on(slide, "keydown", (e) => {
    const by = STEPS[e.key];
    const end = e.key === "Home" ? floor(s.view) : e.key === "End" ? reach(s.view) : null;
    if (!may() || (by === undefined && end === null)) return;
    // The arrows are the slider's while it has them: the yard's view stays where it is.
    e.preventDefault();
    e.stopPropagation();
    s.keyed = true;
    put(end ?? stepped(s.draft ?? shared(s.view) ?? FULL, (by ?? 0) * (e.shiftKey ? 10 : 1)));
  });
  life.on(slide, "keyup", () => s.keyed && letGo(true));
  life.on(slide, "blur", () => s.keyed && letGo(true));
  life.on(reset, "click", () => send(FULL));
  // Match: each piece that waited to what it did, as one change the yard takes whole or refuses whole; with nothing to set, why.
  life.on(match, "click", () => {
    const v = s.view;
    const m = matching(v);
    const why = m.is === "to" ? v.refusalEach(m.clocks) : matchWhy(m, v.pieces.length);
    if (m.is !== "to" || why !== null) return v.refuse(why ?? "");
    s.draft = null;
    s.wants = null;
    v.setEach?.(m.clocks);
  });
  for (const key of keys.children) {
    // A sign's key leaves the field its focus, and so the keyboard up.
    life.on(key, "mousedown", (e) => e.preventDefault());
    life.on(key, "click", () => {
      const f = s.fields.find((one) => one.input === document.activeElement);
      if (!f) return;
      f.input.setRangeText(key.textContent ?? "", f.input.selectionStart ?? 0, f.input.selectionEnd ?? 0, "end");
      typedIn(f);
    });
  }

  // ---------- drawing ----------

  /** What keeps each row that is read up to date. */
  const read: { rows: ((r: Reading) => void)[] } = { rows: [] };
  const made = life.turns();

  /** A row that is read: its label and a value kept up to date, with a picture before it where it has one. */
  function reads(label: string, value: (r: Reading) => string, before: Node | null = null, cls = ""): Node[] {
    const said = el("span");
    read.rows.push((r) => (said.textContent = value(r)));
    return [cell("clk-what", label), el("b", `clk-val ${cls}`.trim(), {}, before, said)];
  }

  /** How much of the last minute the pieces worked: one number, or from the least to the most; a dash before any of it is counted. */
  function workedSays(): string {
    const worked = s.view.pieces.flatMap((p) => (p.worked === null ? [] : [Math.round(p.worked * 100)]));
    if (worked.length === 0) return "–";
    const [lo, hi] = [Math.min(...worked), Math.max(...worked)];
    return `${lo === hi ? whole(lo) : `${whole(lo)}–${whole(hi)}`}%`;
  }

  /** The rows, made again only when what they list differs: the things, what is drawn or given, the slots, and what is locked. */
  function build(shape: string): void {
    const v = s.view;
    const own = made(shape);
    read.rows = [];
    const clockField = fieldOf(
      own,
      "Clock, percent",
      (clock) => clock,
      (asked) => asked,
    );
    clockField.input.id = PERCENT_ID;
    clockField.input.placeholder = "Mixed";
    s.fields = [clockField];
    const cells: Node[] = [head, clockField.input, el("div", "clk-top", {}, slide, keys)];
    let label = "";
    reading(v, null).totals.forEach((t, i) => {
      // Each group's label says its unit, once for the fields under it; Match stands at the end of the first one's rule.
      if (t.label !== label) {
        label = t.label;
        const text = `${label} ${PER_MINUTE}`;
        cells.push(
          i === 0
            ? el("div", "clk-head clk-wide", {}, el("div", "k-label", { text }), match)
            : el("div", "k-label clk-wide", { text }),
        );
      }
      const f = fieldOf(
        own,
        `${t.label} ${PER_MINUTE}`,
        (_, now) => now.totals[i]?.perMinute ?? null,
        (asked, now) => clockFor(now.totals[i] ?? t, asked),
      );
      s.fields.push(f);
      cells.push(cell("clk-what", thing(t.ref)), f.input);
    });
    cells.push(el("i", "clk-rule clk-wide"));
    if (v.pieces.some((p) => p.draws !== null))
      cells.push(...reads("Draws", (now) => exact(now.draws), yardIcon("bolt")));
    if (v.pieces.some((p) => p.gives !== null))
      cells.push(...reads("Gives", (now) => exact(now.gives), yardIcon("bolt")));
    // Slots are said once the yard may go above 100. Refused for them, the two rows say what the change needs and what there is; else what it uses and leaves.
    const spare = (now: Reading): number => s.view.slots.free + used(s.view) - (s.wants === null ? now.slots : 0);
    if (v.above.open)
      cells.push(
        ...reads("Slots used", (now) => String(s.wants ?? now.slots), null, "clk-slots"),
        ...reads("Slots free", (now) => `${spare(now)} of ${s.view.slots.of}`, null, "clk-slots"),
      );
    cells.push(el("div", "k-label clk-wide", { text: "Last minute" }), ...reads("Worked", workedSays));
    cells.push(...lockedRow("Under 100%", v.under), ...lockedRow("Over 100%", v.above));
    rows.replaceChildren(...cells);
  }

  /** Everything the section shows, from the view and the change being made: in place, so nothing moves and what is typed in stays. */
  function paint(): void {
    const v = s.view;
    const own = shared(v);
    const clock = s.draft ?? own;
    const r = reading(v, s.draft);
    for (const f of s.fields) {
      const now = f.says(clock, r);
      if (f.input !== document.activeElement) f.input.value = now === null ? "" : shown(now);
      // The field with the keyboard keeps what is typed in it. Entered and not typed in since, it says
      // the clock as it now is (an Undo's, a Match's), whole, to be typed over.
      else if (s.dirty !== f) {
        const text = now === null ? "" : typed(now);
        if (f.input.value !== text) {
          f.input.value = text;
          f.input.select();
        }
      }
    }
    for (const row of read.rows) row(r);
    node.classList.toggle("refused", s.wants !== null);
    node.classList.toggle("mixed", clock === null);
    node.classList.toggle("ro", !may());
    node.classList.toggle("slotless", !v.above.open);
    for (const f of s.fields) f.input.readOnly = !may();
    reset.disabled = !may() || (clock !== null && same(clock, FULL));
    const m = matching(v);
    match.hidden = !may();
    match.classList.toggle("off", m.is !== "to");
    match.setAttribute("aria-disabled", String(m.is !== "to"));
    match.title = m.is === "to" ? "" : matchWhy(m, v.pieces.length);
    // The slider: its peg and its gold where the clock is, the stretches it may not go, and a pip for each slot.
    const percent = clock === null ? 100 : asNumber(clock);
    slide.style.setProperty("--at", at(percent));
    const top = reach(v);
    low.hidden = floor(v) < 100;
    placed(high, top).hidden = top >= CLOCK_MOST;
    const each = clock === null ? Math.min(...v.pieces.map((p) => slotsAt(p.clock))) : slotsAt(clock);
    pips.forEach(({ pip, count }, i) => {
      const shut = 100 + SLOT_POINTS * (i + 1) > top;
      pip.className = `clk-pip${shut ? " shut" : i < each ? " used" : ""}`;
      count.textContent = String((i + 1) * v.pieces.length);
    });
    // Pieces that differ: a hollow peg at each one's clock, and none to hold.
    const apart = clock === null ? [...new Set(v.pieces.map((p) => asNumber(p.clock)))] : [];
    if (apart.join() !== s.pegs) {
      s.pegs = apart.join();
      pegs.replaceChildren(...apart.map((p) => placed(el("i", "clk-peg hollow"), p)));
    }
    slide.setAttribute("aria-valuemin", String(floor(v)));
    slide.setAttribute("aria-valuemax", String(top));
    slide.setAttribute("aria-valuenow", String(Math.round(percent)));
    slide.setAttribute("aria-valuetext", clock === null ? "Mixed" : `${shown(clock)}%`);
    slide.setAttribute("aria-disabled", String(!may()));
  }

  function show(view: ClockView): void {
    s.view = view;
    if (!held() && s.dirty === null) s.draft = null;
    const shape = shapeOf(view);
    // The rows are made again only while none of them is typed in or held.
    if (shape !== s.shape && !busy()) {
      s.shape = shape;
      build(shape);
    }
    paint();
  }

  const busy = (): boolean => held() || s.fields.some((f) => f.input === document.activeElement);
  node.append(rows);
  show(first);
  return {
    node,
    show,
    busy,
    kept(draw) {
      const keyboard = document.activeElement === slide;
      draw();
      if (keyboard && slide.isConnected) slide.focus({ preventScroll: true });
    },
    close: () => life.close(),
  };
}
