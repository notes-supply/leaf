/** Trusted input in a top-level page or its full-screen, same-origin game frame. */
/* oxlint-disable no-await-in-loop -- each input depends on what the last one did */
export type Input =
  | ["tap", number, number, number?]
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

export class Journey {
  inside = false;
  private title = "open";
  private actions = 0;
  private started = Date.now();
  private readonly failures: string[] = [];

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
  private async bounded<T>(work: Promise<T>, ms = 2000, reason = "no frame in 2 seconds"): Promise<T> {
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

  async read(expression: string, ms = 2000, reason = "no answer in 2 seconds"): Promise<unknown> {
    this.check();
    const win = this.inside ? "document.querySelector('iframe.door-frame').contentWindow" : "window";
    const value = await this.bounded(
      this.evaluate(`(win => (document => (${expression}))(win.document))(${win})`),
      ms,
      reason,
    );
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
    const p = await this.read(expression);
    if (!record(p) || typeof p.x !== "number" || typeof p.y !== "number") throw Error(`${this.title}: no target`);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  async input(...step: Input): Promise<void> {
    this.check();
    this.actions++;
    await this.bounded(
      (async () => {
        await this.run(step);
        if ((await this.read(frame)) !== true) throw Error(`${this.title}: unexpected dialog or frame loss`);
      })(),
      2000,
      `no frame in 2 seconds after ${step[0]}`,
    );
  }

  async press(label: string, selector = button(label)): Promise<void> {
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
      this.title = title;
      const progress = process.env.LEAF_JOURNEY_ROW;
      if (progress) await Bun.write(progress, title);
      console.log(
        `${process.env.LEAF_JOURNEY_ENGINE ?? ""} +${((Date.now() - this.started) / 1000).toFixed(1)}s ${title}`,
      );
      await act();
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
