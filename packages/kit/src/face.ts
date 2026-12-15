import { add, asking, asksAgain, el, icon, replay, say, type Spend } from "./dom.ts";

export type Ref = string;

export interface Chip {
  readonly label?: string;
  readonly text: string;
  readonly icon?: Node | null;
  readonly count?: string;
  readonly lit?: boolean;
  readonly ref?: Ref;
  readonly hint?: string;
}

export interface Stat {
  readonly label: string;
  readonly value: string;
  /** Link a name inside the value when the row itself has no action. */
  readonly mentions?: readonly Mention[];
  readonly mark?: "raised" | "lowered" | "cracked";
  readonly ref?: Ref;
  readonly hint?: string;
}

export interface Block {
  readonly title?: string;
  readonly note?: string | Node;
  readonly body?: string | Node;
  /** Let the actions scroll before cutting a diagram into separate views.
   * "from-top" keeps its introduction and the diagram in the same view. */
  readonly together?: boolean | "from-top";
  readonly line?: boolean;
  readonly lit?: boolean;
}

export interface Entry {
  readonly ref: Ref;
  readonly lit?: boolean;
  readonly tag?: string;
  readonly count?: string;
  readonly note?: string | Node;
  readonly from?: Ref;
  readonly locked?: string;
  readonly icon?: Node | null;
  readonly name?: string;
}

interface Things {
  readonly label?: string;
  readonly things: readonly Entry[];
  /** Show the empty state in the same row as the last thing that left. */
  readonly empty?: string;
  readonly look?: "list" | "lines" | "icons" | "tiles";
}

export interface Row extends Things {
  readonly label: string;
}

export interface Action {
  readonly label?: string;
  /** A reversible control keeps this identity on its card when its label changes. */
  readonly toggle?: string;
  readonly icon?: Node | null;
  readonly look?: string;
  readonly lit?: boolean;
  readonly off?: boolean;
  /** Keep its space without accepting a press or opening a reason. */
  readonly disabled?: boolean;
  /** Inputs for this action that must stay with its button when the rest of the card scrolls. */
  readonly controls?: Node;
  readonly after?: Node | null;
  readonly hint?: string;
  readonly about?: string;
  // The first press only changes the button's words to `again`; a second press does it, while the card stays on show at that price (`Deck.confirms`).
  readonly ask?: { readonly again: string; readonly price: number };
  readonly on: (button: HTMLButtonElement) => void;
}

/** A pick from one set, with the reset first. A short set fits as a row of slots. */
export interface Setting {
  readonly label: string;
  readonly options: readonly {
    readonly label: string;
    readonly ref?: Ref;
    readonly icon: Node;
    readonly lit: boolean;
    readonly hint: string;
    readonly about: string;
    readonly on: () => void;
  }[];
}

export interface Line {
  readonly text: string;
  readonly refs?: readonly Ref[];
}

export interface SumRow {
  readonly label: string;
  readonly value: string;
  readonly ref?: Ref;
}

export type Section =
  | { readonly s: "says"; readonly label?: string; readonly lines: readonly Line[] }
  | { readonly s: "sum"; readonly label?: string; readonly rows: readonly SumRow[]; readonly total: string }
  | {
      readonly s: "table";
      readonly label?: string;
      readonly cols: readonly string[];
      readonly rows: readonly (readonly string[])[];
    }
  | (Things & { readonly s: "things" });

export interface Description {
  readonly name: string;
  readonly member?: true;
  readonly named?: Node;
  readonly icon?: Node | null;
  readonly tag?: string | Node;
  readonly glance?: string;
  readonly brief?: string;
  /** Names in this card's own sentences. Only these words in its tag, glance and blocks open entries. */
  readonly mentions?: readonly Mention[];
  readonly aside?: Node | string | null;
  readonly chips?: readonly Chip[];
  /** What is wrong with it and what to do: first, straight under its status, above its numbers and rows. */
  readonly trouble?: readonly Block[];
  readonly stats?: readonly (Stat | string)[];
  readonly sections?: readonly Section[];
  readonly blocks?: readonly Block[];
  readonly rows?: readonly Row[];
  readonly setting?: Setting;
  readonly actions?: readonly Action[];
  readonly coming?: Promise<unknown>;
}

export type Part = "head" | "glance" | "trouble" | "chips" | "stats" | "sections" | "blocks" | "rows" | "actions";

const hasRow = (r: Row): boolean => r.things.length > 0 || !!r.empty;

const PARTS: readonly (readonly [Part, (d: Description, pinned: boolean) => boolean])[] = [
  ["trouble", (d) => (d.trouble?.length ?? 0) > 0],
  ["chips", (d) => (d.chips?.length ?? 0) > 0],
  ["stats", (d) => (d.stats?.length ?? 0) > 0],
  ["sections", (d) => (d.sections?.length ?? 0) > 0],
  ["blocks", (d) => (d.blocks?.length ?? 0) > 0],
  ["rows", (d) => d.rows?.some(hasRow) ?? false],
  ["actions", (d, pinned) => pinned && ((d.actions?.length ?? 0) > 0 || (d.setting?.options.length ?? 0) > 0)],
];

export function partsOf(d: Description, pinned: boolean, glance = false): Part[] {
  const head: Part[] = d.glance ? ["head", "glance"] : ["head"];
  return glance ? head : [...head, ...PARTS.filter(([, has]) => has(d, pinned)).map(([p]) => p)];
}

export const deep = (d: Description, pinned = false): boolean =>
  Boolean(d.icon) || partsOf(d, pinned).some((p) => p !== "head" && p !== "glance");

export const SAID = "said";

export const said = (name: string, glance = ""): Ref => `${SAID}:${JSON.stringify([name, glance])}`;

export function saidOf(id: string): Description | null {
  try {
    const v: unknown = JSON.parse(id);
    if (!Array.isArray(v) || typeof v[0] !== "string" || typeof v[1] !== "string") return null;
    return v[1] ? { name: v[0], glance: v[1] } : { name: v[0] };
  } catch {
    return null;
  }
}

export interface Hands {
  describe(ref: Ref): Description | null;
  link(target: HTMLElement, ref: Ref, opts?: { readonly acts?: boolean }): void;
  follow(ref: Ref, from: HTMLElement): void;
  act(a: Action, button: HTMLButtonElement): void;
  back(): void;
  close(): void;
}

export interface Face {
  readonly pinned: boolean;
  readonly sheet: boolean;
  readonly glance: boolean;
  readonly back: boolean;
  readonly card: Ref;
}

export const actionSpend = (card: Ref, a: Action): Spend => ({
  on: `${card}|${a.label ?? ""}`,
  price: a.ask?.price ?? 0,
});

const WHOLE = 2;
function fit(art: Node, box: number, most = 1): Node {
  if (art instanceof HTMLElement && art.classList.contains("k-i")) {
    art.style.setProperty("--s", String(most));
    return art;
  }
  if (!(art instanceof HTMLCanvasElement)) return art;
  const c = document.createElement("canvas");
  c.width = art.width;
  c.height = art.height;
  c.getContext("2d")?.drawImage(art, 0, 0);
  c.className = "k-px";
  const side = Math.max(art.width, art.height, 1);
  const scale = side > box + WHOLE ? box / side : Math.min(most, Math.max(1, Math.floor(box / side)));
  c.style.width = `calc(var(--u) * ${art.width * scale})`;
  c.style.height = `calc(var(--u) * ${art.height * scale})`;
  return c;
}

const prose = (v: string | Node, d: Description, h: Hands): (string | Node)[] =>
  typeof v === "string" && d.mentions?.length ? phraseOf(h, v, d.mentions).drawn : [v];

const tagLook = (v: string | Node): string =>
  /[.?!]$/.test(typeof v === "string" ? v : (v.textContent ?? "")) ? "k-d" : "k-dim";

const noteOf = (note: string | Node | undefined, cls: string): Node | null =>
  note === undefined ? null : typeof note === "string" ? el("span", cls, { text: note }) : note;

/** A row and its index share the same name and picture. Resolve them only once. */
function entryFace(h: Hands, ref: Ref, opts: Pick<Entry, "name" | "icon">) {
  const d = opts.name !== undefined && opts.icon !== undefined ? null : h.describe(ref);
  return { name: opts.name ?? d?.name ?? ref, icon: opts.icon ?? d?.icon ?? null };
}

export function thingOf(
  h: Hands,
  ref: Ref,
  opts: Omit<Entry, "ref" | "from" | "locked"> & { readonly bare?: boolean } = {},
): HTMLElement {
  const { name, icon: art } = entryFace(h, ref, opts);
  const t = el(
    "span",
    `k-thing${opts.lit ? " lit" : ""}${opts.bare ? " bare" : ""}`,
    opts.bare ? { "aria-label": name } : {},
    art ? el("span", "k-thing-pic", {}, fit(art, 12)) : null,
    opts.bare ? null : el("span", "k-thing-name", { text: name }),
    opts.count ? el("b", "k-thing-count", { text: opts.count }) : null,
    noteOf(opts.note, "k-thing-note k-s k-dim"),
    opts.tag ? el("span", "k-thing-tag k-info-tagged", { text: opts.tag }) : null,
  );
  h.link(t, ref);
  return t;
}

export const chipName = (c: Chip): string =>
  `${c.text}${c.count ? ` ${c.count}` : ""}${c.label ? `, ${c.label.toLowerCase()}` : ""}`;

function chipOf(c: Chip, h: Hands): HTMLElement {
  const face = el(
    "span",
    `k-chip${c.lit ? " lit" : ""}`,
    {},
    c.icon ? fit(c.icon, 12) : null,
    c.text,
    c.count ? el("b", "k-info-count", { text: c.count }) : null,
  );
  const ref = c.ref ?? (c.hint ? said(c.text, c.hint) : null);
  const box = el(
    ref ? "button" : "span",
    "k-info-chip",
    ref ? { type: "button", "aria-label": chipName(c) } : {},
    c.label ? el("span", "k-label", { text: c.label }) : null,
    face,
  );
  if (ref) h.link(box, ref);
  return box;
}

function statOf(s: Stat, h: Hands): HTMLElement {
  const tone = s.mark === "raised" ? "k-leafy" : s.mark === "cracked" ? "k-coral k-cracked" : s.mark ? "k-coral" : "";
  const ref = s.ref ?? (s.hint ? said(s.label, s.hint) : null);
  const box = el(
    ref ? "button" : "span",
    "k-info-stat",
    ref ? { type: "button" } : {},
    el("span", "k-label", { text: s.label }),
    s.mentions && !ref
      ? el("b", tone, {}, ...phraseOf(h, s.value, s.mentions).drawn)
      : el("b", tone, { text: s.value }),
  );
  if (ref) h.link(box, ref);
  return box;
}

function blockOf(b: Block, d: Description, h: Hands): HTMLElement {
  const title = b.title ? el("b", "k-info-title", { text: b.title }) : null;
  const note = b.note ? el("span", "k-info-note", {}, b.note) : null;
  const body = b.body === undefined ? null : el("div", "k-read k-info-body", {}, ...prose(b.body, d, h));
  if (b.line) return el("div", `k-info-block line${b.lit ? " lit" : ""}`, {}, title, body, note);
  return el(
    "div",
    `k-info-block${b.lit ? " lit" : ""}${b.together ? " together" : ""}${b.together === "from-top" ? " from-top" : ""}`,
    {},
    title || note ? el("div", "k-info-bhead", {}, title, note) : null,
    body,
  );
}

function tileOf(e: Entry, h: Hands): HTMLElement {
  const { name, icon: art } = entryFace(h, e.ref, e);
  const tile = el(
    "span",
    `k-slot k-info-tile${e.lit ? " lit" : ""}${e.locked ? " locked" : ""}`,
    {},
    el("span", "k-info-tile-pic", {}, art ? fit(art, 24) : null),
    el("span", "k-s k-info-tile-name", { text: name }),
    e.locked ? icon("lock") : noteOf(e.note, "k-s"),
    e.tag ? el("span", "k-info-tagged corner", { text: e.tag }) : null,
  );
  if (!e.locked) h.link(tile, e.ref);
  return tile;
}

function entryOf(e: Entry, look: Row["look"], h: Hands): HTMLElement {
  if (look === "tiles") return tileOf(e, h);
  if (look === "icons") {
    const art = e.icon ?? h.describe(e.ref)?.icon ?? null;
    const s = el("span", `k-slot k-info-icon${e.lit ? " lit" : ""}`, {}, art ? fit(art, 12) : null);
    h.link(s, e.ref);
    return s;
  }
  const t = thingOf(h, e.ref, e);
  if (!e.from) return t;
  const other = h.describe(e.from);
  const pre = el(
    "span",
    "k-info-with",
    { "aria-label": other?.name ?? e.from },
    other?.icon ? fit(other.icon, 12) : null,
  );
  h.link(pre, e.from);
  return el("span", `k-info-make${e.lit ? " lit" : ""}`, {}, pre, el("span", "k-dim k-pix", { text: "→" }), t);
}

/** Long rows keep their pictures and notes. The index opens the same card as a name in the row. */
function rowIndex(label: string, things: readonly { ref: Ref; name: string }[], h: Hands): HTMLElement {
  const choices = things.toSorted((a, b) => a.name.localeCompare(b.name));
  const pick = el(
    "select",
    "k-select",
    {
      "aria-label": label,
      "data-focus": `index:${label}`,
      onkeydown: (e) => e.stopPropagation(),
      onchange: () => h.follow(pick.value, pick),
    },
    el("option", "", { value: "", text: `${label} (${choices.length})`, selected: true, disabled: true }),
    ...choices.map((c) => el("option", "", { value: c.ref, text: c.name })),
  );
  return el("div", "k-select-box k-info-index", {}, pick, icon("down"));
}

function rowOf({ label, things, look, empty }: Things, h: Hands): HTMLElement {
  const listed =
    look === "lines" && label && things.length >= 8 ? things.map((e) => ({ ...e, ...entryFace(h, e.ref, e) })) : null;
  return el(
    "div",
    `k-info-row k-look-${look ?? "list"}`,
    {},
    !label
      ? null
      : listed
        ? rowIndex(label, listed, h)
        : el(look === "lines" ? "div" : "span", "k-label", { text: label }),
    el(
      "div",
      "k-info-things",
      {},
      !things.length && empty ? el("span", "k-thing k-dim", { text: empty }) : null,
      ...(listed ?? things).map((e) => entryOf(e, look, h)),
    ),
    ...things.flatMap((e) =>
      look === "tiles" && e.locked
        ? [
            el(
              "div",
              "k-read k-dim k-info-how",
              {},
              el("b", "", { text: `${e.name ?? h.describe(e.ref)?.name ?? e.ref}: ` }),
              e.locked,
            ),
          ]
        : [],
    ),
  );
}

const actionLook = (a: Action): string =>
  a.look === "slot" ? `k-slot k-info-pin${a.lit ? " lit" : ""}` : `k-btn ${a.look ?? "wood sm"}${a.off ? " off" : ""}`;

const actionFace = (a: Action): (Node | string | null)[] =>
  a.look === "slot" ? [a.icon ? fit(a.icon, 12) : null] : [a.icon ?? null, a.label || null, a.after ?? null];

export function actionName(a: Action, ask: string | null): string | null {
  if (a.look === "slot") return ask ?? a.label ?? a.hint ?? null;
  return a.label || a.after ? null : (ask ?? a.hint ?? null);
}

function sayWhyOff(b: HTMLElement, why: string): void {
  replay(b, "shake");
  say(why);
  const row = b.parentElement;
  const line = row?.querySelector(".k-why");
  if (line) line.textContent = why;
  else row?.append(el("p", "k-coral k-why", { text: why }));
}

/** A question changes the words on the button that asked it. Keep the same
 * hit target, focus, hint and handler until the card itself needs new data. */
export function showQuestion(b: HTMLButtonElement, a: Action, card: Ref): void {
  if (!a.ask) return;
  const spend = actionSpend(card, a);
  const ask = asking(spend) ? a.ask.again : null;
  b.classList.toggle("asking", ask !== null);
  const name = actionName(a, ask);
  if (name === null) b.removeAttribute("aria-label");
  else b.setAttribute("aria-label", name);
  b.replaceChildren(asksAgain(spend, actionFace(a), a.ask.again));
}

function actionOf(a: Action, card: Ref, h: Hands): HTMLElement {
  const why = a.off === true && a.about !== undefined && a.about !== "" ? a.about : null;
  const press = (): void => (why === null ? h.act(a, b) : sayWhyOff(b, why));
  const b: HTMLButtonElement = el(
    "button",
    actionLook(a),
    { type: "button", "aria-label": actionName(a, null), disabled: a.disabled, onclick: press },
    ...(a.ask ? [] : actionFace(a)),
  );
  if (a.ask) showQuestion(b, a, card);
  if (a.toggle) b.dataset.toggle = JSON.stringify([card, a.toggle]);
  if (a.hint && !a.disabled) h.link(b, said(a.hint, a.about ?? ""), { acts: true });
  return b;
}

/** The picture opens the selected entry for reading. Only the list changes the setting. */
function settingOf({ label, options }: Setting, card: Ref, h: Hands): HTMLElement[] {
  const first = options[0];
  if (!first) return [];
  if (options.length <= 7) return options.map((a) => actionOf({ ...a, label: a.hint, look: "slot" }, card, h));
  const current = options.find((a) => a.lit) ?? first;
  const choices = [first, ...options.slice(1).toSorted((a, b) => a.label.localeCompare(b.label))];
  const pick = el(
    "select",
    "k-select",
    {
      "aria-label": label,
      "data-focus": `setting:${label}`,
      onkeydown: (e) => e.stopPropagation(),
      onchange: () => {
        const next = choices[Number(pick.value)];
        // The next print confirms the change. A refusal keeps the old value.
        pick.value = String(choices.indexOf(current));
        if (next && next !== current) next.on();
      },
    },
    ...choices.map((a, i) => el("option", "", { value: String(i), text: a.label, selected: a === current })),
  );
  const ref = current.ref ?? said(current.label, current.about);
  return [
    el(
      "div",
      "k-info-setting",
      {},
      el("span", "k-label", { text: label }),
      thingOf(h, ref, { bare: true, name: current.label, icon: current.icon }),
      el("div", "k-select-box k-info-index", {}, pick, icon("down")),
    ),
  ];
}

const WORDLY = /[\p{L}\p{N}]/u;
const LONGER = /^ \p{Lu}/u;

function wholeAt(text: string, name: string, taken: readonly { at: number; end: number }[]): number {
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const end = at + name.length;
    const whole = !WORDLY.test(text[at - 1] ?? "") && !WORDLY.test(text[end] ?? "") && !LONGER.test(text.slice(end));
    if (whole && taken.every((t) => end <= t.at || at >= t.end)) return at;
  }
  return -1;
}

export type Mention = { readonly ref: Ref; readonly name: string };

export function namedIn(
  text: string,
  named: readonly Mention[],
): {
  readonly parts: readonly (string | { readonly ref: Ref; readonly text: string })[];
  readonly after: readonly Ref[];
} {
  const taken: { at: number; end: number; ref: Ref }[] = [];
  const found = new Set<number>();
  const longestFirst = named.map((n, i) => ({ ...n, i })).toSorted((a, b) => b.name.length - a.name.length);
  for (const n of longestFirst) {
    if (!n.name) continue;
    for (let at = wholeAt(text, n.name, taken); at >= 0; at = wholeAt(text, n.name, taken)) {
      taken.push({ at, end: at + n.name.length, ref: n.ref });
      found.add(n.i);
    }
  }
  const parts: (string | { ref: Ref; text: string })[] = [];
  const end = taken
    .toSorted((a, b) => a.at - b.at)
    .reduce((from, t) => {
      parts.push(text.slice(from, t.at), { ref: t.ref, text: text.slice(t.at, t.end) });
      return t.end;
    }, 0);
  parts.push(text.slice(end));
  return { parts: parts.filter((p) => p !== ""), after: named.filter((_, i) => !found.has(i)).map((n) => n.ref) };
}

/** Only the names supplied by the speaker can become links. Keep the sentence's own words. */
export function phraseOf(h: Hands, text: string, named: readonly Mention[]) {
  const { parts, after } = namedIn(text, named);
  const drawn = parts.map((p) => {
    if (typeof p === "string") return p;
    const link = el("span", "k-named", { text: p.text });
    h.link(link, p.ref);
    return link;
  });
  return { drawn, after };
}

function lineOf(l: Line, h: Hands): HTMLElement {
  const named = (l.refs ?? []).map((ref) => ({ ref, name: h.describe(ref)?.name ?? "" }));
  const { drawn, after } = phraseOf(h, l.text, named);
  return el("p", "k-read k-info-line", {}, ...drawn, ...after.map((r) => thingOf(h, r)));
}

export function tableLines(cols: readonly string[], rows: readonly (readonly string[])[]): string[][] {
  const n = Math.max(1, cols.length, ...rows.map((r) => r.length));
  return [cols, ...rows].map((r) => Array.from({ length: n }, (_, i) => r[i] ?? ""));
}

const tableRow = (cells: readonly string[], heads: boolean): HTMLElement =>
  el(
    "div",
    "k-info-trow",
    { role: "row" },
    ...cells.map((c, j) =>
      el("span", `${heads ? "k-label" : ""}${j === 0 ? " first" : ""}`.trim(), {
        role: heads ? "columnheader" : "cell",
        text: c,
      }),
    ),
  );

function sumRowOf(r: SumRow, h: Hands): HTMLElement {
  const label = el("span", r.ref ? "k-named" : "", { text: r.label });
  if (r.ref) h.link(label, r.ref);
  return el("div", "k-info-sum-row", {}, label, el("b", "", { text: r.value }));
}

function sectionOf(s: Section, h: Hands): HTMLElement {
  const label = s.label ? el("span", "k-label", { text: s.label }) : null;
  switch (s.s) {
    case "says":
      return el("div", "k-info-sec says", {}, label, ...s.lines.map((l) => lineOf(l, h)));
    case "sum":
      return el(
        "div",
        "k-info-sec sum",
        {},
        label,
        ...s.rows.map((r) => sumRowOf(r, h)),
        el("div", "k-info-sum-row total", {}, el("span", ""), el("b", "", { text: s.total })),
      );
    case "table": {
      const [heads = [], ...rows] = tableLines(s.cols, s.rows);
      const grid = el("div", "k-info-table", { role: "table", "aria-label": s.label ?? null }, tableRow(heads, true));
      add(grid, ...rows.map((r) => tableRow(r, false)));
      const n = heads.length;
      grid.style.gridTemplateColumns = n > 1 ? `minmax(0, 1fr) repeat(${n - 1}, auto)` : "minmax(0, 1fr)";
      return el("div", "k-info-sec", {}, label, grid);
    }
    case "things":
      return rowOf(s, h);
  }
}

function headOf(d: Description, f: Face, small: boolean, h: Hands): HTMLElement {
  const back = f.back
    ? el(
        "button",
        "k-btn icon plum sm k-info-back",
        { type: "button", "aria-label": "Back", onclick: () => h.back() },
        icon("back"),
      )
    : null;
  const x = f.pinned
    ? el(
        "button",
        "k-btn wood icon sm k-info-x",
        { type: "button", "aria-label": "Close", onclick: () => h.close() },
        icon("close"),
      )
    : small
      ? null
      : el("span", "k-btn wood icon sm k-info-x unseen", { "aria-hidden": "true" }, icon("close"));
  return el(
    "div",
    "k-info-head",
    {},
    back,
    d.icon && !small ? el("span", "k-slot k-info-pic", {}, fit(d.icon, 40, 2)) : null,
    el(
      "div",
      "k-info-main",
      {},
      el(
        "div",
        "k-info-who",
        {},
        d.name ? el("b", d.member ? "k-name member" : "k-name", {}, d.named ?? d.name) : null,
        d.tag === undefined ? null : el("div", `${tagLook(d.tag)} k-info-tag`, {}, ...prose(d.tag, d, h)),
      ),
      d.aside ? el("span", "k-info-aside", {}, d.aside) : null,
    ),
    x,
  );
}

function statsOf(stats: readonly (Stat | string)[], h: Hands): HTMLElement {
  const listed = stats.some((s) => typeof s === "string");
  return el(
    "div",
    `k-info-part k-info-stats${listed ? " listed" : ""}`,
    {},
    ...stats.map((s) => (typeof s === "string" ? el("span", "k-label k-info-over", { text: s }) : statOf(s, h))),
  );
}

function partOf(part: Exclude<Part, "head">, d: Description, f: Face, h: Hands): HTMLElement {
  switch (part) {
    case "glance":
      return el("p", "k-read k-info-glance", {}, ...prose(d.glance ?? "", d, h));
    case "trouble":
      return el("div", "k-info-part k-info-blocks", {}, ...(d.trouble ?? []).map((b) => blockOf(b, d, h)));
    case "chips":
      return el("div", "k-info-part k-info-chips", {}, ...(d.chips ?? []).map((c) => chipOf(c, h)));
    case "stats":
      return statsOf(d.stats ?? [], h);
    case "sections":
      return el("div", "k-info-part k-info-secs", {}, ...(d.sections ?? []).map((s) => sectionOf(s, h)));
    case "blocks":
      return el("div", "k-info-part k-info-blocks", {}, ...(d.blocks ?? []).map((b) => blockOf(b, d, h)));
    case "rows":
      return el("div", "k-info-part k-info-rows", {}, ...(d.rows ?? []).filter(hasRow).map((r) => rowOf(r, h)));
    case "actions":
      return el(
        "div",
        "k-info-part k-info-acts",
        {},
        ...(d.setting ? settingOf(d.setting, f.card, h) : []),
        ...(d.actions ?? []).flatMap((a) => {
          const button = actionOf(a, f.card, h);
          return a.controls ? [a.controls, button] : [button];
        }),
      );
  }
}

/** Keep this just after the scrollable middle so its direction follows the rows. */
export function scrollCue(): HTMLElement {
  return el("span", "k-info-cue k-s", { "aria-hidden": "true" }, icon("down"), "Scroll for more");
}

/**
 * A card: its head at the top, its buttons at the foot, and between them the rest, the one part that
 * scrolls (`MIDDLE`). However short the window, the head and the buttons stay on the card.
 */
export function drawCard(d: Description, f: Face, hands: Hands): HTMLElement {
  // A thing can be an ingredient of itself. On its own card that is a fact, not a way forward.
  const h: Hands = {
    ...hands,
    link: (target, ref, opts) => {
      if (ref !== f.card) hands.link(target, ref, opts);
    },
  };
  const small = f.glance || !deep(d, f.pinned);
  const card = el(
    "div",
    `k-tip k-float k-info${f.pinned ? " pinned" : ""}${f.sheet ? " sheet" : ""}${small ? " glance" : ""}`,
    {
      role: f.pinned ? "dialog" : "tooltip",
      "aria-label": d.name || null,
      tabindex: f.pinned ? -1 : null,
      "data-kit-card": f.pinned ? f.card : null,
    },
  );
  const parts = partsOf(d, f.pinned, f.glance);
  const middle = parts.filter((p) => p !== "head" && p !== "actions").map((p) => partOf(p, d, f, h));
  if (d.name || d.tag !== undefined || f.pinned || f.back) add(card, headOf(d, f, small, h));
  if (middle.length > 0) {
    add(card, el("div", "k-info-mid k-scroll", {}, ...middle));
    if (f.pinned) add(card, scrollCue());
  }
  if (parts.includes("actions")) add(card, partOf("actions", d, f, h));
  return card;
}

/** The part of a card between its head and its buttons. */
export const MIDDLE = ".k-info-mid";
