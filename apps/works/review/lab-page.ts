/**
 * The movement lab on the country's review page (`window.country.lab`): a scene of `lab-scenes.ts`
 * played on the page itself, a frame at a time, each frame stepped and drawn by the page's own frame
 * (`frameOf`) with a length the lab gives, while the browser's own frames do nothing. So a clip of a
 * scene is the same frames at any speed of screenshot, and the same in every browser.
 *
 *     await country.lab.start(name)   // you at the scene's start, the ground painted, the page held
 *     country.lab.next(1 / 60)        // a frame: the scene's seconds so far, or -1 once it is over
 */
import { fromCountry } from "../src/origin.ts";
import type { Page } from "./country-handles.ts";
import { type Judged, scenesOf } from "./lab-scenes.ts";
import { headOf } from "./lab.ts";

/** What the lab asks of the page's other handles. */
interface Around {
  call(): Promise<string>;
  settled(): Promise<void>;
}

export function labHandles(page: Page, around: Around) {
  const { me } = page;
  const state: { judged: Judged | null; t: number; next: number } = { judged: null, t: 0, next: 0 };
  /** Whatever the scene does before the frame ending at `to` (its seconds). */
  const act = (to: number): void => {
    const acts = state.judged?.scene.acts.toSorted((a, b) => a.at - b.at) ?? [];
    for (let a = acts[state.next]; a !== undefined && a.at <= to + 1e-9; a = acts[++state.next]) {
      if (a.steer) page.input.scripted = a.steer[0] === 0 && a.steer[1] === 0 ? null : { x: a.steer[0], y: a.steer[1] };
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
    async start(name: string): Promise<string> {
      page.frames.held = false;
      // A scene left part played (another started over it) leaves nothing held: no keys, no way, no scene.
      page.input.scripted = null;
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
    next(dt: number): number {
      const judged = state.judged;
      if (judged === null) return -1;
      act(state.t + dt);
      state.t += dt;
      page.frameOf(dt, state.t * 1000);
      if (state.t < judged.scene.seconds - 1e-9) return state.t;
      page.input.scripted = null;
      page.frames.held = false;
      state.judged = null;
      return -1;
    },
  };
}
