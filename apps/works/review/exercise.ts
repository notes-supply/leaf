/** The five-minute profile uses the normal signed-in page. User Timing marks make each action
 * recognizable in both browsers' native profilers. Hide the tab between 115 and 235 seconds. */
import { BELT, type Yard } from "@sequoia-leaf/factory";
import { scope } from "@sequoia-leaf/kit/scope.ts";

interface Probe {
  free(): { x: number; y: number };
  jump(ms: number): void;
  undo(): string | null;
  research(): string | null;
  sample(scene: "still" | "pan" | "far" | "rest", ms: number): Promise<unknown>;
}

export async function exercise(probe: Probe, w: Yard, works: NonNullable<Window["works"]>) {
  const start = performance.now();
  const results: { action: string; at: number; ms: number; result: unknown }[] = [];
  const check = async (s: number, action: string, f: () => unknown): Promise<void> => {
    await new Promise<void>((done) => scope().after(Math.max(0, start + s * 1000 - performance.now()), done));
    performance.mark(action);
    const at = performance.now();
    const result = await f();
    results.push({ action, at: at - start, ms: performance.now() - at, result });
  };
  const free = probe.free();
  const tile = w.kind.indexOf(BELT);
  if (tile < 0) throw new Error("Stage a yard with a belt and room for a blueprint");
  const x = tile % w.land.w,
    y = Math.floor(tile / w.land.w);
  const spare = w.kind.indexOf(BELT, tile + 1);
  if (spare >= 0) {
    await check(5, "recover belt", () =>
      works.act({ do: "remove", x: spare % w.land.w, y: Math.floor(spare / w.land.w) }),
    );
  }
  await check(10, "build", () => works.act({ do: "build", kind: "belt", dir: 0, x: free.x, y: free.y }));
  await check(13, "open card", () => works.card(x, y));
  await check(15, "move card", () => works.look(x, y));
  await check(18, "close card", () => works.close());
  await check(20, "save blueprint", () => works.act({ do: "saveBlueprint", slot: 0, tiles: [tile] }));
  await check(23, "remove", () => works.act({ do: "remove", x, y }));
  await check(26, "place blueprint", () => works.act({ do: "placeBlueprint", slot: 0, turns: 0, x, y }));
  await check(29, "undo", () => probe.undo());
  await check(33, "open research", () => works.open("research"));
  await check(36, "research", () => probe.research());
  await check(39, "close", () => works.close());
  await check(45, "jump 59s", () => probe.jump(59_000));
  await check(49, "jump 8h", () => probe.jump(8 * 3_600_000));
  await check(55, "home", () => works.look(...w.land.depot));
  await check(62, "pan", () => probe.sample("pan", 6000));
  await check(80, "far", () => probe.sample("far", 6000));
  await check(98, "still", () => probe.sample("still", 6000));
  await check(115, "hide tab", () => document.visibilityState);
  await check(235, "show tab", () => document.visibilityState);
  await check(250, "rest", () => probe.sample("rest", 6000));
  await check(300, "end", () => works.state()["differences"]);
  return results;
}
