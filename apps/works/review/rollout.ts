/** LEAF_JOURNEY_ROLL=1 ./leaf journeys --home. Two real writers in turn on one disposable
 * database. Lose a reply after commit and keep the retry outstanding through a Map press. */
import type { Journey } from "../../../packages/kit/tools/journey.ts";

export const recording = `{
  if (window !== top) {
    const s = window.releaseRecord = { saved: [] };
    window.WebSocket = class extends window.WebSocket {
      constructor(...args) {
        super(...args);
        this.addEventListener("open", () => { if (s.down) s.back = true; else s.live = true; });
        this.addEventListener("close", e => { if (e.code === 1012) s.down = true; });
      }
    };
    const request = window.fetch;
    window.fetch = async (...args) => {
      const reply = await request(...args);
      if (!reply.ok || new URL(reply.url).pathname !== "/v1/game/play/works") return reply;
      if (args[1]?.method !== "POST") {
        if (s.saved.length === 2) s.read = true;
        return reply;
      }
      const builds = JSON.parse(args[1].body).commands.filter(c => c.do === "build");
      if (!builds.length) return reply;
      const {results} = await reply.clone().json();
      for (const {id} of builds) {
        if (!results?.some(r => r.id === id && !r.refused)) throw Error("Build was refused");
        if (!s.first) {
          s.first = id;
          await new Promise(resolve => s.lose = resolve);
          throw TypeError("Reply lost at writer shutdown");
        }
        s.saved.push(id);
      }
      return reply;
    };
  }
}`;

export async function crossRelease(j: Journey): Promise<number> {
  const s = "win.releaseRecord";
  const belt = "win.worksPieces('Belt').length";
  await j.until("Leaf connected and the yard in place", `${s}?.live && win.worksPieces`);
  const x = Math.round(960 - 3 * Number(await j.read("win.worksScreenAt(1,0).x-win.worksScreenAt(0,0).x")));
  const before = Number(await j.read(belt));
  await j.press("Belt");
  await j.input("tap", x, 520);
  await j.until("old writer kept the first belt", `${s}.first`);
  await j.input("key", "Escape");
  process.send?.("replace");
  await j.until("writer stopped", `${s}.down`);
  await j.press("Belt");
  await j.input("tap", x, 424);
  await j.until("second belt while the writer is down", `${belt} === ${before + 2}`);
  await j.input("key", "Escape");
  await j.press("Back to town");
  await j.until("warn before leaving behind an edit", 'document.querySelector("#feed .k-toast.coral")');
  await Bun.sleep(400);
  await j.picture("unsaved");
  await j.until("live room back", `${s}.back`, 20000);
  await Bun.sleep(100);
  await j.input("key", "n");
  await j.until("Map while the first answer is outstanding", 'document.body.classList.contains("on-map")');
  await j.picture("map");
  await j.read(`(${s}.lose(), true)`);
  await j.until("replacement confirmed both presses, then sent the yard", `${s}.read`, 12000);
  if (!(await j.read(`${s}.saved[0] === ${s}.first && ${s}.saved[1] !== ${s}.first`)))
    j.fail("The retry must keep its identity and the second press must have its own");
  return before + 2;
}
