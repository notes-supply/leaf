import { expect, test } from "bun:test";

import { waitForPlay } from "./stage.ts";

const output = (...text: string[]) =>
  new ReadableStream<Uint8Array>({
    start(stream) {
      for (const chunk of text) stream.enqueue(new TextEncoder().encode(chunk));
      stream.close();
    },
  });

test("the server must finish seeding before the first page check, even on a listening port", async () => {
  const calls: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      calls.push(request.method);
      return new Response(null, { status: new URL(request.url).pathname === "/play/town/" ? 200 : 404 });
    },
  });
  const base = server.url.origin;
  const { signal } = new AbortController();
  try {
    expect(waitForPlay(output("Leaf is playing at another address"), base, "/play/town/", signal)).rejects.toThrow(
      "stopped",
    );
    expect(calls).toEqual([]);

    const ready = () => output("Leaf is play", "ing at " + base + "/play/town/\n");
    await waitForPlay(ready(), base, "/play/town/", signal);
    expect(calls).toEqual(["HEAD"]);
    expect(waitForPlay(ready(), base, "/play/missing/", signal)).rejects.toThrow("404");
  } finally {
    await server.stop(true);
  }
});

test("the startup deadline still stops a silent server", async () => {
  const controller = new AbortController();
  const silent = new ReadableStream<Uint8Array>();
  const check = waitForPlay(silent, "http://127.0.0.1", "/play/town/", controller.signal);
  controller.abort();
  expect(await check.catch((error: unknown) => error)).toBeInstanceOf(Error);
  expect(silent.locked).toBe(false);
});
