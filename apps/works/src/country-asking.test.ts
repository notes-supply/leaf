/**
 * How the page asks Leaf for the plan's parts (`country.ts`): an ask that got no answer is asked again
 * at once, then after `AGAIN_MS`; and Leaf is held only to beginning its answer by the kit's deadline,
 * never to finishing it: a part's bytes take as long as the line takes.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { pretend } from "@sequoia-leaf/kit/net.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";

import { AGAIN_MS, fetchBytes, leafNet, type PartsNet } from "./country.ts";

const undo: (() => void)[] = [];
afterEach(() => {
  for (const u of undo.splice(0)) u();
});

describe("asking Leaf for a part", () => {
  test("an ask that got no answer is asked again at once, the first time; after that, after AGAIN_MS", async () => {
    const asked: number[] = [];
    const waits: number[] = [];
    const answers = ["fail", "fail", "bytes"];
    const net: PartsNet = {
      get: () => {
        asked.push(waits.length);
        return answers.shift() === "bytes"
          ? Promise.resolve(new Response(new Uint8Array([7])))
          : Promise.reject(new Error("aborted"));
      },
      after: (ms, fn) => {
        waits.push(ms);
        fn();
      },
    };
    expect(await fetchBytes(net, "/plan/x/waters")).toEqual(new Uint8Array([7]));
    // Three asks: the second at once (no wait before it), the third after AGAIN_MS.
    expect([asked, waits]).toEqual([[0, 0, 1], [AGAIN_MS]]);
  });

  test("Leaf is held to beginning its answer by the deadline, not to finishing it: bytes coming steadily for longer than the deadline still come", async () => {
    // Leaf answers at once, and its bytes come in five pieces, 30 ms apart: three deadlines in all, none silent for one.
    const server = Bun.serve({
      port: 0,
      fetch: () =>
        new Response(
          new ReadableStream({
            async start(c) {
              for (let k = 1; k <= 5; k++) {
                c.enqueue(new Uint8Array([k]));
                // oxlint-disable-next-line no-await-in-loop -- a piece at a time, as a slow line gives them
                await Bun.sleep(30);
              }
              c.close();
            },
          }),
        ),
    });
    undo.push(() => void server.stop(true));
    undo.push(pretend({ deadline: 50 }));
    const life = scope();
    undo.push(() => life.close());
    const got = await leafNet(life).get(`http://127.0.0.1:${server.port}/plan/x/waters`);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
  });

  test("bytes that stop coming for longer than the deadline are let go (a stalled download), and asked again as any that did not come", async () => {
    // Leaf answers, sends a piece, and goes silent for good.
    const server = Bun.serve({
      port: 0,
      fetch: () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array([1]));
            },
          }),
        ),
    });
    undo.push(() => void server.stop(true));
    undo.push(pretend({ deadline: 50 }));
    const life = scope();
    undo.push(() => life.close());
    const began = performance.now();
    const got = await leafNet(life).get(`http://127.0.0.1:${server.port}/plan/x/waters`);
    const read = await got
      .arrayBuffer()
      .then(() => "read")
      .catch(() => "let go");
    expect(read).toBe("let go");
    expect(performance.now() - began).toBeLessThan(1_000);
  });

  test("Leaf that has not begun to answer by the deadline is let go", async () => {
    const server = Bun.serve({
      port: 0,
      fetch: async () => {
        await Bun.sleep(300);
        return new Response("late");
      },
    });
    undo.push(() => void server.stop(true));
    undo.push(pretend({ deadline: 50 }));
    const life = scope();
    undo.push(() => life.close());
    const began = performance.now();
    const asked = await leafNet(life)
      .get(`http://127.0.0.1:${server.port}/plan/x/waters`)
      .then(() => "answered")
      .catch(() => "let go");
    expect(asked).toBe("let go");
    expect(performance.now() - began).toBeLessThan(250);
  });
});
