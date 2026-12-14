/**
 * Naming blueprints on the page. While Save (or Save yard) asks which place to keep something in,
 * the line over the dock has a field to name it, its placeholder what the first empty place would
 * call it (`savedName`). For a blueprint in hand, Rename beside the bin puts it down and names it in
 * place: the line's words become a field with its name, Save and Cancel. Enter saves and Escape
 * cancels; putting anything else in hand cancels too. A field takes no more characters than a name
 * may have (the rules' `PRINT_NAMES.most`, counted as a player counts them), and says how many are
 * left once only a few are. What is kept is what the rules clean it to, on the copy and on Leaf
 * (`namePrint`), and the page shows the name Leaf answers with (`hearNames`, in `yard.ts`). A name is
 * only ever set as text. What is typed in a field is the field's, never the Works' keys (`typing`,
 * in `input.ts`). A visit names nothing: it holds no blueprint, there is no Rename, and `doNow`
 * refuses.
 *
 * A field is one element while it is up, put back each time the line is drawn again (`keepTyping`),
 * so what is typed and where the caret is stay.
 */
import { cleanName, cutName, defaultName, nameLength, PRINT_NAMES, printName } from "@sequoia-leaf/factory";
import { el } from "@sequoia-leaf/kit/dom.ts";
import { whole } from "@sequoia-leaf/kit/say.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import { saveIn } from "../plans.ts";
import { yardSfx } from "../sound.ts";
import { handSession, moveHand, S, toolHooks } from "../state.ts";
import { doNow } from "../yard.ts";
import { button, iconButton, yardIcon } from "./parts.ts";

/** A field says how many characters are left once this few or fewer are. */
const NEAR = 5;

/** A name's field: what is typed, and how many characters are left. */
interface Field {
  readonly input: HTMLInputElement;
  readonly left: HTMLElement;
}

/** A blueprint being named in place: its place, what holds it, the line's words in its stead, its field, and why a name was not kept. */
interface Renaming {
  readonly slot: number;
  readonly life: Scope;
  readonly box: HTMLElement;
  readonly field: Field;
  readonly why: HTMLElement;
}

/** Save's field while Save asks where: what holds it, the field, and its box on the line with the line's words before it. */
interface Saving {
  readonly life: Scope;
  readonly field: Field;
  readonly box: HTMLElement;
  readonly words: HTMLElement;
}

/** What is up: a blueprint being named in place, and Save's field, each with what holds it. */
const up: { renaming: Renaming | null; saving: Saving | null } = {
  renaming: null,
  saving: null,
};

/** The name of the blueprint in a place, as the page's copy has it: for the line, with it in hand. */
export const heldName = (slot: number): string => printName(S.world, slot);

/** The place being named in place, or -1. */
export const renaming = (): number => up.renaming?.slot ?? -1;

/** Cuts what is typed to as many characters as a name may have, and says how many are left once few are. */
function fit({ input, left }: Field): void {
  if (nameLength(input.value) > PRINT_NAMES.most) input.value = cutName(input.value);
  const n = PRINT_NAMES.most - nameLength(input.value);
  left.textContent = n <= NEAR ? `${whole(n)} left` : "";
}

/** Whether an input method is still putting a word together. */
const composing = (e: Event): boolean => typeof InputEvent !== "undefined" && e instanceof InputEvent && e.isComposing;

/** A field to type a name in, held by `life`: Enter and Escape do what they are given, and go no further. */
function nameField(
  life: Scope,
  value: string,
  hint: string,
  keys: { readonly enter: () => void; readonly escape: () => void },
): Field {
  const input = el("input", "k-field name", {
    type: "text",
    placeholder: hint,
    "aria-label": "Blueprint name",
    autocomplete: "off",
    spellcheck: "false",
    enterkeyhint: "done",
  });
  input.value = value;
  const field = { input, left: el("span", "left", { "aria-live": "polite" }) };
  // Not while an input method is still putting a word together: it is cut once it has.
  life.on(input, "input", (e) => {
    if (!composing(e)) fit(field);
  });
  life.on(input, "compositionend", () => fit(field));
  life.on(input, "keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter") keys.enter();
    else if (e.key === "Escape") keys.escape();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  // A phone's keyboard coming up leaves less of the screen, and the line, which scrolls, may scroll the field out of view.
  const screen = typeof visualViewport === "undefined" ? null : visualViewport;
  if (screen)
    life.on(screen, "resize", () => {
      if (document.activeElement === input) input.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  fit(field);
  return field;
}

/** Rename, beside the bin, for the blueprint in hand (none in a visit): pressed, it is put down and named in place. */
export function renameButton(slot: number): HTMLElement[] {
  if (S.visiting) return [];
  const b = iconButton("wood sm", yardIcon("pencil"), "Rename this blueprint", () => {
    rename(slot);
  });
  b.dataset.act = "rename";
  tip(b, "Rename this blueprint");
  return [b];
}

/** Puts the blueprint in a place down and names it in place: the line over the dock is a field with its name, which has the focus. */
export function rename(slot: number): void {
  if (S.visiting || !S.world.blueprints[slot]) return;
  moveHand({ do: "unhold" });
  const life = handSession().child();
  const stop = (): void => {
    life.close();
    toolHooks.changed();
  };
  const field = nameField(life, printName(S.world, slot), defaultName(slot), { enter: keepName, escape: stop });
  const save = button("sm", ["Save"], keepName);
  const cancel = button("wood sm", ["Cancel"], stop);
  cancel.setAttribute("aria-label", "Cancel renaming");
  save.dataset.act = "save-name";
  cancel.dataset.act = "cancel-name";
  const why = el("span", "why");
  const box = el("div", "say naming", {}, field.input, field.left, save, cancel, why);
  box.dataset.naming = String(slot);
  up.renaming = { slot, life, box, field, why };
  // Put away with what is in hand (another tool, Save yard): nothing is drawn while the hand moves,
  // as the kit's press-twice waits draw nothing (the line drawn then would open Save's field under a
  // session the move then replaces). Whoever moved the hand draws the line, and so does each frame.
  life.hold(() => {
    if (up.renaming?.life === life) up.renaming = null;
  });
  toolHooks.changed();
  field.input.focus({ preventScroll: true });
  field.input.select();
}

/** Save, or Enter, while a blueprint is named in place: kept as the rules keep it, or why not said beside the field. */
function keepName(): void {
  const r = up.renaming;
  if (!r) return;
  const did = doNow({ do: "namePrint", slot: r.slot, name: cleanName(r.field.input.value) });
  if ("refused" in did) {
    yardSfx.no();
    r.why.textContent = `${did.why}.`;
    return;
  }
  yardSfx.pick();
  r.life.close();
  toolHooks.changed();
}

/** What Save's field says with nothing typed: what the first empty place would call what is kept there. */
function placeholder(): string {
  const empty = Array.from({ length: S.world.open.blueprints }, (_, k) => k).find((k) => !S.world.blueprints[k]);
  return empty === undefined ? "Give it a name" : defaultName(empty);
}

/**
 * Save's field and its box, while Save or Save yard asks where: one of each for as long as it asks,
 * so the field is never moved out of the line before `keepTyping` sees it has the focus. Enter keeps
 * it in the first empty place.
 */
function saving(): Saving {
  const s = up.saving;
  if (s && !s.life.closed) return s;
  const life = handSession().child();
  const field = nameField(life, "", placeholder(), {
    enter: () => {
      const empty = Array.from({ length: S.world.open.blueprints }, (_, k) => k).find((k) => !S.world.blueprints[k]);
      if (empty === undefined) field.input.blur();
      else saveIn(empty, savedName());
    },
    // As Escape does with the yard in hand: a step back, out of asking where.
    escape: () => {
      field.input.blur();
      moveHand({ do: "back", finger: S.finger });
      toolHooks.changed();
    },
  });
  const words = el("span");
  const made = { life, field, words, box: el("span", "say saving", {}, words, field.input, field.left) };
  up.saving = made;
  return made;
}

/** The name typed in Save's field, as the rules keep it, for what Save keeps: none for nothing typed. */
export function savedName(): string | undefined {
  const s = up.saving;
  const name = cleanName(s && !s.life.closed ? s.field.input.value : "");
  return name === "" ? undefined : name;
}

/**
 * The start of the line over the dock: while a blueprint is named in place, its field, Save and
 * Cancel (and why a name was not kept, or what the line says that is wrong); else what the line
 * says, and while Save asks where, Save's field beside it.
 */
export function lineHead(line: { readonly text: string; readonly bad: boolean }): HTMLElement {
  const r = up.renaming;
  if (r) {
    if (line.bad) r.why.textContent = line.text;
    return r.box;
  }
  if (!S.saving) return el("span", line.bad ? "say bad" : "say", { text: line.text });
  // The same box, its words told again: the field in it stays where it is.
  const s = saving();
  s.words.textContent = line.text;
  s.box.className = `say saving${line.bad ? " bad" : ""}`;
  s.box.classList.toggle("marked", S.mark !== null);
  return s.box;
}

/**
 * Puts the line's parts in `hand`, the field being typed in kept typing in: drawn again (a press
 * asking again, a word from the rules), what is typed, where the caret is and the focus stay.
 */
export function keepTyping(hand: HTMLElement, kids: readonly Node[]): void {
  const at = typeof document === "undefined" ? null : document.activeElement;
  const field =
    typeof HTMLInputElement !== "undefined" && at instanceof HTMLInputElement && hand.contains(at) ? at : null;
  const [from, to] = field ? [field.selectionStart, field.selectionEnd] : [null, null];
  hand.replaceChildren(...kids);
  if (!field?.isConnected) return;
  field.focus({ preventScroll: true });
  field.setSelectionRange(from, to);
}
