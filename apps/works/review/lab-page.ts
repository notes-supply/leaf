/**
 * The movement lab on the country's review page (`window.country.lab`): a scene of `lab-scenes.ts`
 * played on the page itself, a frame at a time, each frame stepped and drawn by the page's own frame
 * (`frameOf`) with a length the lab gives, while the browser's own frames do nothing. So a clip of a
 * scene is the same frames at any speed of screenshot, and the same in every browser.
 *
 *     await country.lab.start(name)   // you at the scene's start, the ground painted, the page held
 *     country.lab.next(1 / 60)        // a frame: the scene's seconds so far, or -1 once it is over
 *     country.lab.free()              // or: the page's own frames go on from the start, its first keys held
 *
 * A scene's finger is told to the page as a phone tells it, by pointer events on the picture, put
 * down low in the middle of the screen where a thumb rests: so the page's own finger steers.
 */
import { fromCountry } from "../src/origin.ts";
import type { Page } from "./country-handles.ts";
import { type Judged, scenesOf } from "./lab-scenes.ts";
import { headOf, type Pt } from "./lab.ts";

/** The finger a scene puts down: its pointer, as a phone's first touch. */
const TOUCH = 7;

/** A finger's pointer event of `type` at `at` (CSS pixels) on the picture, at the scene's moment `when` (seconds): the scene's clock, as Bun's lab tells it (`lab.ts`). */
function touch(page: Page, type: string, at: Pt, when: number): void {
  const e = new PointerEvent(type, {
    pointerId: TOUCH,
    pointerType: "touch",
    isPrimary: true,
    clientX: at.x,
    clientY: at.y,
  });
  Object.defineProperty(e, "timeStamp", { value: when * 1000 });
  page.canvas.dispatchEvent(e);
}

/** What the lab asks of the page's other handles. */
interface Around {
  call(): Promise<string>;
  settled(): Promise<void>;
}

export function labHandles(page: Page, around: Around) {
  const { me } = page;
  const state: { judged: Judged | null; t: number; next: number; finger: Pt | null } = {
    judged: null,
    t: 0,
    next: 0,
    finger: null,
  };
  /** The scene's finger put down, moved to `f` (CSS pixels from where it went down) or lifted (null), at the scene's moment `when`. */
  const finger = (f: Pt | null, when: number): void => {
    const was = state.finger;
    if (f === null) {
      if (was) touch(page, "pointerup", was, when);
      state.finger = null;
      return;
    }
    const at = { x: innerWidth / 2 + f.x, y: innerHeight * 0.7 + f.y };
    touch(page, was ? "pointermove" : "pointerdown", at, when);
    state.finger = at;
  };
  /** Whatever the scene does before the frame ending at `to` (its seconds). */
  const act = (to: number): void => {
    const acts = state.judged?.scene.acts.toSorted((a, b) => a.at - b.at) ?? [];
    for (let a = acts[state.next]; a !== undefined && a.at <= to + 1e-9; a = acts[++state.next]) {
      if (a.steer) page.input.scripted = a.steer[0] === 0 && a.steer[1] === 0 ? null : { x: a.steer[0], y: a.steer[1] };
      if (a.finger !== undefined) finger(a.finger, a.at);
      if (a.tap) me.tap(fromCountry(a.tap.x, a.tap.y));
      if (a.call) me.call();
      if (a.along)
        me.trap?.driveAlong(
          page.solid,
          a.along.map((q) => fromCountry(q.x, q.y)),
          Number.POSITIVE_INFINITY,
        );
    }
  };
  return {
    scenes: (): string[] => scenesOf(page.region, page.solid).map((j) => j.scene.name),
    /** A scene as it is played: where it starts and what it does (the country's pixels), for a script that plays it elsewhere. */
    scene: (name: string) => scenesOf(page.region, page.solid).find((j) => j.scene.name === name)?.scene ?? null,
    async start(name: string): Promise<string> {
      page.frames.held = false;
      // A scene left part played (another started over it) leaves nothing held: no keys, no way, no scene.
      page.input.scripted = null;
      finger(null, state.t);
      state.judged = null;
      me.halt();
      const judged = scenesOf(page.region, page.solid).find((j) => j.scene.name === name) ?? null;
      if (judged === null) return "no such scene";
      const { start, trap } = judged.scene;
      me.put(fromCountry(start.x, start.y));
      if (trap) {
        await around.call();
        const spot = fromCountry(start.x, start.y);
        const t = me.trap;
        t?.put(spot.x, spot.y);
        if (t) t.head = headOf(judged.scene.acts);
      }
      await around.settled();
      Object.assign(state, { judged, t: 0, next: 0 });
      page.frames.held = true;
      return "ready";
    },
    /** The page's own frames go on from where the scene starts, its first keys held (to time real frames, `country.time`). */
    free(): void {
      const s = state.judged?.scene.acts.find((a) => a.steer !== undefined)?.steer;
      page.input.scripted = s ? { x: s[0], y: s[1] } : null;
      state.judged = null;
      page.frames.held = false;
    },
    next(dt: number): number {
      const judged = state.judged;
      if (judged === null) return -1;
      act(state.t + dt);
      state.t += dt;
      page.frameOf(dt, state.t * 1000);
      if (state.t < judged.scene.seconds - 1e-9) return state.t;
      page.input.scripted = null;
      finger(null, state.t);
      page.frames.held = false;
      state.judged = null;
      return -1;
    },
  };
}
