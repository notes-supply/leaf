import { describe, expect, test } from "bun:test";

import { pretend } from "@sequoia-leaf/kit/net.ts";

import { onClaims, refreshClaims } from "../country/claims.ts";
import { gateHolder, heardWorld, leafCalls, outpostsOpen, REFUSED } from "./calls.ts";

/** Leaf answering each ask as `answer` says for its path and method, the asks kept. */
function leaf(answer: (path: string, method: string) => readonly [number, unknown]): {
  asked: { path: string; method: string; body: string }[];
  done: () => void;
} {
  const asked: { path: string; method: string; body: string }[] = [];
  const done = pretend({
    fetch: (input, init) => {
      const [path, method] = [input, init?.method ?? "GET"];
      asked.push({ path, method, body: typeof init?.body === "string" ? init.body : "" });
      const [status, body] = answer(path, method);
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    },
  });
  return { asked, done };
}

const shut = { claims: [], outposts: [], my_outposts: { outposts: [], price: 50_000, open: false } };
const open = {
  claims: [],
  outposts: [{ site: 91, player: "p-1", name: "Fernhollow", rev: 3 }],
  my_outposts: { outposts: [], price: 50_000, open: true },
};

describe("Leaf's outposts, as the page asks them", () => {
  test("a gate taken just before the press shows its holder until freed, even if an old read arrives last", async () => {
    const old = Promise.withResolvers<Response>();
    let reads = 0;
    const off = onClaims(heardWorld);
    const restore = pretend({
      fetch: (_path, init) => {
        if (init?.method === "POST") return Promise.resolve(Response.json({ code: "taken" }, { status: 409 }));
        if (++reads === 1) return old.promise;
        return Promise.resolve(Response.json(reads === 2 ? open : { ...open, outposts: [] }));
      },
    });
    try {
      const late = refreshClaims();
      expect(await leafCalls.take(91, 50_000)).toEqual({ is: "gone", holder: "Fernhollow" });
      expect(gateHolder(91)).toBe("Fernhollow");
      await refreshClaims();
      expect(gateHolder(91)).toBeNull();
      old.resolve(Response.json(open));
      await late;
      expect(gateHolder(91)).toBeNull();
    } finally {
      restore();
      off();
    }
  });

  test("Leaf's open in the world's answer is what lights outposts; an answer without my_outposts changes nothing", () => {
    heardWorld(shut);
    expect(outpostsOpen()).toBe(false);
    heardWorld(open);
    expect(outpostsOpen()).toBe(true);
    heardWorld({ claims: [] });
    expect(outpostsOpen()).toBe(true);
    heardWorld(shut);
    expect(outpostsOpen()).toBe(false);
  });

  test("a take sends the site and the price shown; a gate held meanwhile names its holder as Leaf now says, Leaf's shut is closed, every other refusal one plain line", async () => {
    const ok = leaf(() => [200, { outposts: [{ site: 92, since: 1 }], price: 150_000, open: true }]);
    expect(await leafCalls.take(92, 50_000)).toEqual({ is: "taken" });
    expect(ok.asked).toEqual([
      { path: "/v1/game/world/outposts", method: "POST", body: JSON.stringify({ site: 92, price: 50_000 }) },
    ]);
    ok.done();
    const taken = leaf((path) =>
      path === "/v1/game/world" ? [200, open] : [409, { code: "taken", message: "Somebody holds it" }],
    );
    expect(await leafCalls.take(91, 50_000)).toEqual({ is: "gone", holder: "Fernhollow" });
    taken.done();
    const closed = leaf(() => [409, { code: "outposts_shut", message: "Shut" }]);
    expect(await leafCalls.take(92, 50_000)).toEqual({ is: "closed" });
    closed.done();
    const message = "Finish the tier 7 commission to take your next outpost";
    const early = leaf(() => [409, { code: "not_yet", message }]);
    expect(await leafCalls.take(92, 150_000)).toEqual({ is: "refused", why: `${message}.` });
    early.done();
    for (const code of Object.keys(REFUSED).filter((c) => c !== "taken" && c !== "outposts_shut")) {
      const no = leaf(() => [409, { code }]);
      // oxlint-disable-next-line no-await-in-loop -- one refusal at a time: each answer is Leaf till it is done
      expect(await leafCalls.take(92, 50_000)).toEqual({ is: "refused", why: REFUSED[code] ?? "" });
      no.done();
    }
    const bad = leaf(() => [400, { code: "invalid_outpost", message: "Bad" }]);
    expect(await leafCalls.take(92, 50_000)).toEqual({ is: "failed" });
    bad.done();
  });

  test("a give-up deletes the site, and says Leaf's refusal in its line", async () => {
    const ok = leaf(() => [200, { outposts: [], price: 50_000, open: true }]);
    expect(await leafCalls.release(92)).toEqual({ is: "released" });
    expect(ok.asked[0]).toEqual({ path: "/v1/game/world/outposts/92", method: "DELETE", body: "" });
    ok.done();
    const no = leaf(() => [409, { code: "not_bare", message: "Something stands" }]);
    expect(await leafCalls.release(92)).toEqual({ is: "refused", why: REFUSED.not_bare ?? "" });
    no.done();
  });
});
