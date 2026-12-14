/** Trusted input in a top-level page or its full-screen, same-origin game frame. */
/* oxlint-disable no-await-in-loop -- each input depends on what the last one did */
import { writeFileSync } from "node:fs";

import { CONTROLS } from "../src/keys.ts";

/** Before the first input the runner still owns the startup deadline. */
export function starting(stage: string): void {
  const row = process.env.LEAF_JOURNEY_ROW;
  if (row) writeFileSync(row + (process.env.LEAF_JOURNEY_ENGINE ? ".starting" : ".serving"), stage);
}

export async function townUrl(url: string): Promise<string> {
  if (url !== "-") return url;
  starting("waiting for the staged yard");
  const town = await Bun.stdin.text();
  if (!town) throw Error("No staged Town to open");
  starting("loading Town");
  return town;
}

export type Input =
  | ["tap", number, number, number?]
  | ["glide" | "pinch", number, number, number, number]
  | ["move" | "down" | "up" | "size" | "phone", number, number]
  | ["hoverAt" | "key" | "keyDown" | "keyUp" | "shot", string]
  | ["wheel", number, number, number];

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const frame =
  "new Promise(ok => win.requestAnimationFrame(() => ok(!document.querySelector('dialog[open],[role=alertdialog]:not([hidden])'))))";

export const button = (label: string, root = "button") =>
  `[...document.querySelectorAll(${JSON.stringify(root)})].filter(e => e.offsetWidth && (e.innerText.trim() === ${JSON.stringify(label)} || e.getAttribute('aria-label') === ${JSON.stringify(label)})).at(-1)`;

export const centre = (element: string) => `(() => {
  const b = ${element};
  const r = b?.getBoundingClientRect();
  if (!r) return null;
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  return b.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
})()`;

// Run in the browser. The driver moves the pointer before pressing, so record the actual
// press in capture, after hover and before the game can close or redraw the card.
function arm(controls: string): void {
  const top: Window & { repeatPress?: () => { x: number; y: number; swap: string } | null } = window;
  const target = (el: Element | null) => {
    const b = el?.closest<HTMLElement>(controls);
    if (!b || b.closest(':disabled,[inert],[aria-disabled="true"]')) return null;
    const name = (b.getAttribute("aria-label") || b.innerText || b.title || b.id).trim().replace(/\s+/g, " ");
    const what = b.dataset.toggle ?? b.dataset.ref ?? b.dataset.tool ?? b.dataset.book ?? b.getAttribute("href") ?? "";
    return { b, name, what };
  };
  const listen = new AbortController();
  delete top.repeatPress;
  for (const doc of [document, document.querySelector<HTMLIFrameElement>("iframe.door-frame")?.contentDocument]) {
    const view = doc?.defaultView;
    if (!doc || !view) continue;
    doc.addEventListener(
      "pointerdown",
      (e) => {
        if (!e.isTrusted) return;
        listen.abort();
        const { clientX: x, clientY: y } = e;
        const before = target(e.target instanceof view.Element ? e.target : null);
        top.repeatPress = () => {
          const hit = document.elementFromPoint(x, y);
          const after = target(
            hit instanceof HTMLIFrameElement ? (hit.contentDocument?.elementFromPoint(x, y) ?? null) : hit,
          );
          if (!after) return null;
          // A rebuilt toggle must still act on the same thing on the same card.
          if (
            before &&
            before.what === after.what &&
            (before.b === after.b ||
              (before.b.dataset.toggle && after.b.dataset.toggle) ||
              (before.name === after.name && (before.name || before.what)))
          )
            return null;
          const from = before?.name || before?.what || before?.b.tagName || "the view";
          return { x, y, swap: `${from} → ${after.name || after.what || after.b.tagName}` };
        };
      },
      { capture: true, signal: listen.signal },
    );
  }
}

export class Journey {
  inside = false;
  private title = "open";
  private actions = 0;
  private started = 0;
  private readonly failures: string[] = [];

  private pressed = 0;
  private down?: { x: number; y: number };

  private readonly evaluate: (expr: string) => Promise<unknown>;
  private readonly run: (step: Input) => Promise<void>;
  private readonly error: () => string | undefined;

  constructor(evaluate: Journey["evaluate"], run: Journey["run"], error: Journey["error"]) {
    this.evaluate = evaluate;
    this.run = run;
    this.error = error;
  }

  private check(): void {
    const error = this.error();
    if (error) throw Error(`${this.title}: ${error}`);
  }

  // The deadline belongs outside the renderer. A blocked input dispatch cannot start a page timer.
  private async bounded<T>(work: Promise<T>, ms: number, reason: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        work,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error(`${this.title}: ${this.error() || reason}`)), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  // A request already in flight has the page's AbortSignal. Use its answer or abort,
  // without racing it against another deadline in the driver.
  async read(expression: string, ms: number | "request" = 2000, reason = "no answer in 2 seconds"): Promise<unknown> {
    this.check();
    const win = this.inside ? "document.querySelector('iframe.door-frame').contentWindow" : "window";
    const work = this.evaluate(`(win => (document => (${expression}))(win.document))(${win})`);
    const value = await (ms === "request" ? work : this.bounded(work, ms, reason));
    this.check();
    return value;
  }

  async until(what: string, expression: string, ms = 6000): Promise<void> {
    const until = Date.now() + ms;
    // The press already got a frame. Give a loading document its own deadline, including the read itself.
    while (!(await this.read(`Boolean(${expression})`, Math.max(1, until - Date.now()), `expected ${what}`))) {
      if (Date.now() >= until) throw Error(`${this.title}: expected ${what}`);
      await Bun.sleep(65);
    }
  }

  async point(expression: string): Promise<{ x: number; y: number }> {
    // A canvas can resize while the previous action settles. Aim afterwards.
    await this.settle();
    const p = await this.read(expression);
    if (!record(p) || typeof p.x !== "number" || typeof p.y !== "number") throw Error(`${this.title}: no target`);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  // Let the row's own waits cover animations and server replies. Check before the next
  // input moves the pointer, and at the end of the row even if it ends in a press.
  private async settle(): Promise<void> {
    if (!this.pressed) return;
    const left = this.pressed + 280 - Date.now();
    this.pressed = 0;
    if (left > 0) await Bun.sleep(left);
    const changed = await this.bounded(
      this.evaluate(
        `new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => {
          ok(window.repeatPress ? window.repeatPress() : "missed pointerdown");
          delete window.repeatPress;
        })))`,
      ),
      2000,
      `second-press check stalled after input ${this.actions}`,
    );
    if (changed === null) return;
    if (
      !record(changed) ||
      typeof changed.swap !== "string" ||
      typeof changed.x !== "number" ||
      typeof changed.y !== "number"
    )
      throw Error(`${this.title}: missed pointerdown`);
    const key = `${this.title} | ${changed.swap}`;
    const where = `at ${changed.x},${changed.y}`;
    console.error("New second press:", key, where);
    this.fail(`${changed.swap} ${where}`);
  }

  async input(...step: Input): Promise<void> {
    this.check();
    await this.settle();
    const [kind, x, y] = step;
    if (kind === "tap" || kind === "down")
      await this.bounded(
        this.evaluate(`(${arm.toString()})(${JSON.stringify(CONTROLS + ", input, textarea, label[for]")})`),
        2000,
        `could not arm pointer before input ${this.actions + 1}`,
      );
    if (kind === "down") this.down = { x, y };
    this.actions++;
    await this.bounded(
      (async () => {
        await this.run(step);
        if ((await this.read(frame)) !== true) throw Error(`${this.title}: unexpected dialog or frame loss`);
      })(),
      2000,
      `no frame in 2 seconds after ${step[0]}`,
    );
    if (kind === "tap" || (kind === "up" && this.down?.x === x && this.down.y === y)) this.pressed = Date.now();
  }

  async press(label: string, selector = button(label)): Promise<void> {
    await this.settle();
    const aim = centre(selector);
    await this.until(`reachable ${label}`, aim);
    const p = await this.point(aim);
    await this.input("tap", p.x, p.y);
  }

  async picture(name: string): Promise<void> {
    if (process.env.LEAF_JOURNEY_PICTURES) await this.run(["shot", name]);
  }

  async rows(rows: readonly (readonly [string, () => Promise<void>])[]): Promise<void> {
    for (const [title, act] of rows) {
      this.started ||= Date.now();
      this.title = title;
      const progress = process.env.LEAF_JOURNEY_ROW;
      if (progress) await Bun.write(progress, title);
      console.log(
        `${process.env.LEAF_JOURNEY_ENGINE ?? ""} +${((Date.now() - this.started) / 1000).toFixed(1)}s ${title}`,
      );
      await act();
      await this.settle();
      this.check();
    }
  }

  // Keep the road home and exit test running after a wrong view.
  fail(message: string): void {
    this.failures.push(`${this.title}: ${message}`);
  }

  finish(): void {
    this.check();
    if (this.failures.length) throw Error(this.failures.join("\n"));
    console.log(`${this.actions} trusted inputs, ${((Date.now() - this.started) / 1000).toFixed(1)}s`);
  }
}
