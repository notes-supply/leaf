import { describe, expect, test } from "bun:test";

import { CEILING, Ceiling, type CeilingState, take } from "../src/ceiling.ts";
import { MODEL, POLICY, read } from "../src/policy.ts";
import worker, { type Env } from "../src/worker.ts";

const SECRET = "s".repeat(40);
const DAY = 86_400_000;
const MIDNIGHT = Date.UTC(2026, 11, 10);

// Clef's answer through the AI binding, as measured on 2026-12-10 (no REST envelope).
const answer = (probabilities: Record<string, number>, choice: string): unknown => ({
  model: "clef-flash",
  answers: { label: { type: "choice", choice, probabilities, confidence: 0.8 } },
  usage: { input_tokens: 455, output_tokens: 0 },
});
const FINE = { ok: 0.5, game: 0.2, venting: 0.15, chat: 0, banter: 0.1, hate: 0.01, harassment: 0.01, sexual: 0.01 };
const FINE_ANSWER = answer({ ...FINE, self_harm: 0.005, illegal: 0.005, private_info: 0.005, advert: 0.005 }, "ok");

function rig(model: (inputs: object) => Promise<unknown> = () => Promise.resolve(FINE_ANSWER)) {
  const stored = new Map<string, unknown>();
  const state: CeilingState = {
    storage: { kv: { get: (k) => stored.get(k), put: (k, v) => void stored.set(k, v) } },
  };
  const clock = { now: MIDNIGHT };
  const ceiling = new Ceiling(state, {}, () => clock.now);
  const asked: object[] = [];
  const env: Env = {
    AI: {
      run: (m, inputs) => {
        expect(m).toBe(MODEL);
        asked.push(inputs);
        return model(inputs);
      },
    },
    CEILING: { getByName: () => ({ fetch: () => Promise.resolve(ceiling.fetch()) }) },
    MODERATOR_TOKEN: SECRET,
  };
  const judge = (init: { body?: string; auth?: string | null; method?: string; path?: string } = {}) => {
    const headers = new Headers();
    if (init.auth !== null) headers.set("authorization", init.auth ?? `Bearer ${SECRET}`);
    const body = init.method === "GET" ? null : (init.body ?? JSON.stringify({ text: "gg everyone" }));
    return worker.fetch(
      new Request(`https://moderator.test${init.path ?? "/judge"}`, { method: init.method ?? "POST", headers, body }),
      env,
    );
  };
  return { env, ceiling, clock, asked, judge };
}

describe("auth", () => {
  test("the right secret gets Clef's verdict in Leaf's shape", async () => {
    const { judge, asked } = rig();
    const res = await judge({ body: JSON.stringify({ text: "anyone up for a dungeon?" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ unsafe: 0.05, label: "ok", confidence: 0.8, tokens: 455, policy: POLICY });
    expect(JSON.stringify(asked)).toContain("anyone up for a dungeon?");
  });

  test.each([
    ["a wrong secret", `Bearer ${"t".repeat(40)}`],
    ["the secret with a byte more", `Bearer ${SECRET}x`],
    ["another scheme", `Basic ${SECRET}`],
    ["the bare secret", SECRET],
    ["no header", null],
  ])("%s is refused with 401, unjudged and uncounted", async (_, auth) => {
    const { judge, asked, ceiling } = rig();
    const res = await judge({ auth });
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("");
    expect(asked).toHaveLength(0);
    for (let i = 0; i < CEILING.second; i++) expect(ceiling.fetch().status).toBe(204);
  });

  test("a Worker without a long enough secret refuses everyone with 503", async () => {
    const { env, judge, asked } = rig();
    const tried = await Promise.all(
      [undefined, "", "short"].map((token) =>
        worker.fetch(
          new Request("https://moderator.test/judge", {
            method: "POST",
            headers: { authorization: `Bearer ${token ?? ""}` },
            body: JSON.stringify({ text: "hi" }),
          }),
          { ...env, MODERATOR_TOKEN: token },
        ),
      ),
    );
    expect(tried.map((r) => r.status)).toEqual([503, 503, 503]);
    expect(asked).toHaveLength(0);
    expect((await judge()).status).toBe(200);
  });
});

describe("refused shapes", () => {
  test("another path is 404 and another method 405, before the secret is looked at", async () => {
    const { judge } = rig();
    expect((await judge({ path: "/", auth: null })).status).toBe(404);
    expect((await judge({ path: "/judge/x" })).status).toBe(404);
    const get = await judge({ method: "GET", auth: null });
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    expect((await judge({ method: "PUT" })).status).toBe(405);
  });

  test.each([
    ["not JSON", "text=hi"],
    ["an array", JSON.stringify(["hi"])],
    ["null", "null"],
    ["a string", JSON.stringify("hi")],
    ["another key", JSON.stringify({ line: "hi" })],
    ["a key more", JSON.stringify({ text: "hi", player: "x" })],
    ["text not a string", JSON.stringify({ text: 5 })],
    ["empty text", JSON.stringify({ text: "" })],
    ["401 characters", JSON.stringify({ text: "a".repeat(401) })],
  ])("a body that is %s is refused with 400 and not counted", async (_, body) => {
    const { judge, asked, ceiling } = rig();
    const res = await judge({ body });
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("");
    expect(asked).toHaveLength(0);
    for (let i = 0; i < CEILING.second; i++) expect(ceiling.fetch().status).toBe(204);
  });

  test("400 characters pass, counted as JavaScript's length counts them, not as bytes", async () => {
    const { judge } = rig();
    expect((await judge({ body: JSON.stringify({ text: "a".repeat(400) }) })).status).toBe(200);
    expect((await judge({ body: JSON.stringify({ text: "ä".repeat(400) }) })).status).toBe(200);
    // The same 400, each written as a JSON escape: the largest body a line can be.
    expect((await judge({ body: `{"text":"${"\\u00e4".repeat(400)}"}` })).status).toBe(200);
    expect((await judge({ body: JSON.stringify({ text: "🌳".repeat(200) }) })).status).toBe(200);
    expect((await judge({ body: JSON.stringify({ text: "🌳".repeat(201) }) })).status).toBe(400);
  });

  test("a body too big to be 400 characters is refused with 413, with or without a length", async () => {
    const { judge, env } = rig();
    expect((await judge({ body: " ".repeat(10_000) })).status).toBe(413);
    const declared = new Request("https://moderator.test/judge", {
      method: "POST",
      headers: { authorization: `Bearer ${SECRET}`, "content-length": "10000" },
      body: JSON.stringify({ text: "hi" }),
    });
    expect((await worker.fetch(declared, env)).status).toBe(413);
  });
});

describe("ceilings", () => {
  test("the day's count holds across requests and resets on the next UTC day", async () => {
    const { judge, ceiling, clock, asked } = rig();
    // A full day's calls, 20 a second, as from Leaf: the ceiling's own count.
    for (let i = 0; i < CEILING.day; i++) {
      clock.now = MIDNIGHT + Math.floor(i / CEILING.second) * 1000;
      expect(ceiling.fetch().status).toBe(204);
    }
    clock.now = MIDNIGHT + DAY - 1000;
    const full = await judge();
    expect(full.status).toBe(429);
    expect(full.headers.get("retry-after")).toBe("1");
    expect(asked).toHaveLength(0);

    clock.now = MIDNIGHT + DAY;
    expect((await judge()).status).toBe(200);
    expect(asked).toHaveLength(1);
  });

  test("the day's 429 says how long until the next UTC day", async () => {
    const { judge, ceiling, clock } = rig();
    for (let i = 0; i < CEILING.day; i++) {
      clock.now = MIDNIGHT + Math.floor(i / CEILING.second) * 1000;
      ceiling.fetch();
    }
    clock.now = MIDNIGHT + 12 * 3_600_000;
    const res = await judge();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(12 * 3600));
  });

  test("more than 20 in one second answer 429, and the next second is open again", async () => {
    const { judge, clock, asked } = rig();
    const burst = await Promise.all(Array.from({ length: CEILING.second + 5 }, () => judge()));
    expect(burst.filter((r) => r.status === 200)).toHaveLength(CEILING.second);
    expect(burst.filter((r) => r.status === 429)).toHaveLength(5);
    expect(asked).toHaveLength(CEILING.second);
    clock.now += 1000;
    expect((await judge()).status).toBe(200);
  });

  test("a refused call does not use up the day", () => {
    const at = MIDNIGHT + 500;
    let count = { day: 0, usedToday: 0, second: 0, usedThisSecond: 0 };
    for (let i = 0; i < 5; i++) {
      const taken = take(count, at, { day: 100, second: 2 });
      if (taken.ok) count = taken.count;
    }
    expect(count.usedToday).toBe(2);
  });
});

describe("the model's answer", () => {
  test("held labels add up to unsafe and the likeliest one is the label", () => {
    const held = answer(
      {
        ok: 0.02,
        game: 0.01,
        venting: 0.01,
        chat: 0,
        banter: 0.01,
        hate: 0.8,
        harassment: 0.1,
        sexual: 0.01,
        self_harm: 0.01,
        illegal: 0.01,
        private_info: 0.01,
        advert: 0.01,
      },
      "hate",
    );
    expect(read(held)).toEqual({ unsafe: 0.95, label: "hate", confidence: 0.8, tokens: 455, policy: POLICY });
  });

  test("an allowed label other than ok is reported as ok", () => {
    const vent = answer(
      {
        ok: 0.1,
        game: 0.1,
        venting: 0.7,
        chat: 0,
        banter: 0.04,
        hate: 0,
        harassment: 0.06,
        sexual: 0,
        self_harm: 0,
        illegal: 0,
        private_info: 0,
        advert: 0,
      },
      "venting",
    );
    expect(read(vent)?.label).toBe("ok");
  });

  test.each([
    ["nothing", null],
    ["the REST envelope", { result: FINE_ANSWER, success: true }],
    ["a label Clef was not asked", answer({ ...FINE, self_harm: 0, illegal: 0, private_info: 0, advert: 0 }, "spam")],
    ["a missing probability", answer(FINE, "ok")],
    ["a probability out of range", answer({ ...FINE, self_harm: 2, illegal: 0, private_info: 0, advert: 0 }, "ok")],
  ])("an answer with %s is not a verdict, and the Worker answers 502", async (_, bad) => {
    expect(read(bad)).toBeNull();
    const { judge } = rig(() => Promise.resolve(bad));
    expect((await judge()).status).toBe(502);
  });

  test("a model that fails answers 502, and the call still counts", async () => {
    const { judge, ceiling } = rig(() => Promise.reject(new Error("capacity")));
    expect((await judge()).status).toBe(502);
    for (let i = 1; i < CEILING.second; i++) expect(ceiling.fetch().status).toBe(204);
    expect(ceiling.fetch().status).toBe(429);
  });
});
