/** Trusted input in a top-level page or its full-screen, same-origin game frame. */
/* oxlint-disable no-await-in-loop -- each input depends on what the last one did */
import { writeFileSync } from "node:fs";

import { CONTROLS } from "../src/keys.ts";
import { startup } from "./journey-start.ts";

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
  | ["away", number]
  | ["tap", number, number, number?]
  | ["glide" | "pinch", number, number, number, number]
  | ["move" | "down" | "up" | "size" | "phone", number, number]
  | ["hoverAt" | "key" | "keyDown" | "keyUp" | "shot", string]
  | ["wheel", number, number, number];

const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const frame =
  "new Promise(ok => win.requestAnimationFrame(() => ok(!document.querySelector('dialog[open],[role=alertdialog]:not([hidden])'))))";
const pressable = CONTROLS + ", input, textarea, label[for]";

// In the page, let a sliding card finish before asking what a second press would hit.
// Ignore decorations and looping animations. A card going away cancels its transition.
const secondPress = `(async () => {
  const paint = () => new Promise(ok => win.requestAnimationFrame(ok));
  await paint();
  const buttons = ${JSON.stringify(pressable)};
  const moving = document.getAnimations().filter(a => {
    const el = a.effect?.target;
    return el && a.playState === "running" && Number.isFinite(a.effect.getComputedTiming().endTime)
      && (el.matches(buttons) || el.querySelector(buttons))
      && a.effect.getKeyframes().some(k => k.transform || k.translate || k.left || k.top || k.height || k.width);
  });
  await Promise.allSettled(moving.map(a => a.finished));
  await paint();
  const hit = window.repeatPress ? window.repeatPress() : "missed pointerdown";
  delete window.repeatPress;
  return hit;
})()`;

export const button = (label: string, root = "button") =>
  `[...document.querySelectorAll(${JSON.stringify(root)})].filter(e => e.offsetWidth && (e.innerText.trim() === ${JSON.stringify(label)} || e.getAttribute('aria-label') === ${JSON.stringify(label)})).at(-1)`;

export const centre = (element: string) => `(() => {
  const b = ${element};
  const r = b?.getBoundingClientRect();
  if (!r) return null;
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  return b.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
})()`;

type Witness = (event: PointerEvent) => void;

/** Install in the test browser before a game can swallow an immediate second
 * press in window capture. Record the actual target even for a blocked press. */
export function watchPresses(): void {
  const frame: Window & { journeyDown?: Witness | null } = window;
  frame.journeyDown = null;
  window.addEventListener("pointerdown", (e) => frame.journeyDown?.(e), true);
}

// The driver moves the pointer before pressing, so record the actual press
// in capture, after hover and before the game can close or redraw the card.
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
    const witness = (e: PointerEvent) => {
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
    };
    const frame: Window & { journeyDown?: Witness | null } = view;
    if (frame.journeyDown === undefined)
      doc.addEventListener("pointerdown", witness, { capture: true, signal: listen.signal });
    else {
      frame.journeyDown = witness;
      listen.signal.addEventListener("abort", () => {
        frame.journeyDown = null;
      });
    }
  }
}

export class Journey {
  private inWorks = false;
  get inside() {
    return this.inWorks;
  }
  set inside(entered: boolean) {
    if (entered) startup?.stop();
    this.inWorks = entered;
  }
  // Software rendering on a shared runner proves outcomes, not frame budgets.
  // The runner still bounds the whole visit, including a blocked renderer.
  readonly timed: boolean;
  private title = "open";
  private actions = 0;
  private started = 0;
  private lastInput = "";
  private sent = 0;
  private wait = "";
  private since = 0;
  private readonly failures: string[] = [];

  private pressed = false;
  private down?: { x: number; y: number };

  private readonly evaluate: (expr: string) => Promise<unknown>;
  private readonly run: (step: Input) => Promise<void>;
  private readonly error: () => string | undefined;

  constructor(
    evaluate: Journey["evaluate"],
    run: Journey["run"],
    error: Journey["error"],
    timed = !process.env.GITHUB_ACTIONS,
  ) {
    this.evaluate = evaluate;
    this.run = run;
    this.error = error;
    this.timed = timed;
  }

  private check(): void {
    const error = this.error();
    if (error) throw Error(`${this.title}: ${error}`);
  }

  private waiting(what: string): void {
    if (this.wait === what) return;
    this.wait = what;
    this.since = Date.now();
    const row = process.env.LEAF_JOURNEY_ROW;
    if (row) writeFileSync(row, this.progress());
  }

  private progress(): string {
    const input = this.sent ? ` | ${this.lastInput} +${Date.now() - this.sent}ms` : "";
    return `${this.title}${input} | ${this.wait}`;
  }

  // The deadline belongs outside the renderer. A blocked input dispatch cannot start a page timer.
  private async bounded<T>(work: Promise<T>, ms: number, reason: string): Promise<T> {
    if (!this.timed) return work;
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
  async read(expression: string, ms: number | "request" = 2000, reason = "reading the page"): Promise<unknown> {
    this.waiting(ms === "request" ? "waiting for the request" : reason);
    this.check();
    const win = this.inside ? "document.querySelector('iframe.door-frame').contentWindow" : "window";
    const work = this.evaluate(`(win => (document => (${expression}))(win.document))(${win})`);
    const value = await (ms === "request" ? work : this.bounded(work, ms, `stalled ${reason}`));
    this.check();
    return value;
  }

  async until(what: string, expression: string, ms = 6000): Promise<void> {
    const until = Date.now() + ms;
    let captured = false;
    // Sample on the game's own frames, checking for browser faults between samples.
    const sample = `Promise.resolve(${expression}).then(value =>
      Boolean(value) || new Promise(ok => win.requestAnimationFrame(() => ok(false))))`;
    while (!(await this.read(sample, Math.max(1, until - Date.now()), `waiting for ${what}`))) {
      if (this.timed && Date.now() >= until) throw Error(`${this.title}: expected ${what}`);
      // A slow synthetic visit can reach the outer watchdog without a
      // thrown error. Keep one view of a stalled control before that happens.
      if (startup && !this.timed && !captured && Date.now() >= until + 3000) {
        captured = true;
        await this.run(["shot", "waiting"]).catch(() => undefined);
      }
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
    this.pressed = false;
    const changed = await this.read(secondPress, 2000, "checking the second press");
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
    await this.send(step, step[0]);
  }

  private async send(step: Input, label: string): Promise<void> {
    this.check();
    await this.settle();
    const [kind, x, y] = step;
    if (kind === "tap" || kind === "down") {
      this.waiting("arming the pointer for " + label);
      await this.bounded(
        this.evaluate(`(${arm.toString()})(${JSON.stringify(pressable)})`),
        2000,
        `could not arm pointer before input ${this.actions + 1}`,
      );
    }
    if (kind === "down") this.down = { x, y };
    const now = Date.now();
    this.lastInput = `input ${++this.actions} ${label}`;
    const gap = this.sent ? ` (${now - this.sent}ms since previous)` : "";
    console.log(`  +${now - this.started}ms ${this.lastInput}${gap}`);
    this.sent = now;
    this.waiting("dispatching " + label);
    await this.bounded(
      (async () => {
        await this.run(step);
        if ((await this.read(frame, 2000, "waiting for a frame without a dialog")) !== true)
          throw Error(`${this.title}: unexpected dialog or frame loss`);
      })(),
      2000 + (kind === "away" ? x : 0),
      `no frame in 2 seconds after ${step[0]}`,
    );
    if (kind === "size" || kind === "phone")
      await this.until(`viewport ${x}×${y}`, `win.innerWidth===${x} && win.innerHeight===${y}`);
    if (kind === "tap" || (kind === "up" && this.down?.x === x && this.down.y === y)) this.pressed = true;
  }

  async press(label: string, selector = button(label)): Promise<void> {
    await this.settle();
    const aim = centre(selector);
    // A visible target can still be moving. After Escape the hand changes
    // height, then the page measures it and puts Fika on the new edge.
    await this.until(
      `reachable, stationary ${label}`,
      `(async () => {
      const sample = () => new Promise(ok => win.requestAnimationFrame(() => ok(${aim})));
      const a = await sample(), b = await sample();
      return a && b && a.x === b.x && a.y === b.y;
    })()`,
    );
    await this.tap(label, await this.point(aim));
  }

  async tap(label: string, at: { x: number; y: number }): Promise<void> {
    await this.send(["tap", at.x, at.y], "tap " + label);
  }

  async picture(name: string, delay = 0): Promise<void> {
    if (!process.env.LEAF_JOURNEY_PICTURES) return;
    if (delay) await Bun.sleep(delay);
    await this.run(["shot", name]);
  }

  async rows(rows: readonly (readonly [string, () => Promise<void>])[]): Promise<void> {
    for (const [title, act] of rows) {
      this.started ||= Date.now();
      this.title = title;
      this.waiting("starting row");
      console.log(
        `${process.env.LEAF_JOURNEY_ENGINE ?? ""} +${((Date.now() - this.started) / 1000).toFixed(1)}s ${title}`,
      );
      try {
        await act();
        await this.settle();
        this.check();
      } catch (error) {
        console.error(`${this.progress()} for ${Date.now() - this.since}ms`);
        if (startup) await this.run(["shot", "failed"]).catch(() => undefined);
        throw error;
      }
    }
  }

  // Keep the road home and exit test running after a wrong view.
  fail(message: string): void {
    this.failures.push(`${this.progress()}: ${message}`);
  }

  finish(): void {
    this.check();
    if (this.failures.length) throw Error(this.failures.join("\n"));
    console.log(`${this.actions} trusted inputs, ${((Date.now() - this.started) / 1000).toFixed(1)}s`);
  }
}
