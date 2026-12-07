import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { playerId } from "@sequoia-leaf/core";

import { API_POLICY } from "../src/http/headers.ts";
import { CALL_PAGE_POLICY, entryPage, PAGE_POLICY } from "../src/http/pages.ts";
import { fakeBackend, sessionOf, testLeaf } from "./support.ts";

const alice = playerId("10000000-0000-0000-0000-000000000001");

/** Built pages as `bun build` leaves them: an index and its hashed script and styles, for each app. */
let publicDir: string;

beforeAll(() => {
  publicDir = mkdtempSync(join(tmpdir(), "leaf-pages-"));
  for (const app of ["town", "works", "battler"]) {
    mkdirSync(join(publicDir, app));
    writeFileSync(
      join(publicDir, app, "index.html"),
      `<!doctype html><link rel="stylesheet" href="./index-78k15kx1.css"><script src="./index-meamkakx.js"></script>`,
    );
    writeFileSync(join(publicDir, app, "index-meamkakx.js"), `console.log("${app}")`);
    writeFileSync(join(publicDir, app, "index-78k15kx1.css"), "body { margin: 0 }");
    // A part of the page, fetched when it is needed, as `bun build --splitting` names it.
    writeFileSync(join(publicDir, app, "main-yxtpzszz.js"), "void 0");
    // A font the styles take in, which the build names by its hash too.
    writeFileSync(join(publicDir, app, "inter-variable-fxjyg8gv.woff2"), "wOF2");
  }
  writeFileSync(join(publicDir, "guard.js"), "void 0");
});

afterAll(() => {
  rmSync(publicDir, { recursive: true, force: true });
});

function leafServing(dir: string | undefined, gzipPages = false) {
  const { fetcher } = fakeBackend({ "alice-token": () => Response.json(sessionOf(alice, "Alice")) });
  return testLeaf({ now: 0 }, fetcher, { publicDir: dir, gzipPages }).app();
}

describe("the game's pages, with PUBLIC_DIR set", () => {
  it("lets a page use only what Leaf serves, its inline styles, drawn pictures and built-in font", () => {
    expect(PAGE_POLICY).toBe(
      "default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-src 'self'; frame-ancestors 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'",
    );
  });

  it("answers a HEAD for a page as its GET, with no body: a door in town asks whether its game's page is there", async () => {
    const app = leafServing(publicDir);
    for (const path of ["/play/works/index.html", "/play/works/index.html?at=square", "/play/battler/index.html"]) {
      // oxlint-disable-next-line no-await-in-loop -- one page after another
      const head = await app.request(path, { method: "HEAD" });
      expect([path, head.status]).toEqual([path, 200]);
      expect(head.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
      // oxlint-disable-next-line no-await-in-loop -- as above
      expect(await head.text()).toBe("");
    }
    expect((await app.request("/play/works/nothing.html", { method: "HEAD" })).status).toBe(404);
    // Anything else asked of a page is no route, as ever.
    expect((await app.request("/play/works/index.html", { method: "POST" })).status).toBe(404);
  });

  it("serves each app's page as HTML, with the policy, asked about again each time", async () => {
    const app = leafServing(publicDir);

    for (const page of ["town", "works", "battler"]) {
      // oxlint-disable-next-line no-await-in-loop -- one page after another
      const response = await app.request(`/play/${page}/`);

      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
      expect(response.headers.get("Content-Security-Policy")).toBe(PAGE_POLICY);
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(response.headers.get("Cache-Control")).toBe("no-cache");
      // oxlint-disable-next-line no-await-in-loop -- one page after another
      expect(await response.text()).toContain("./index-meamkakx.js");
    }
    await app.dispose();
  });

  it("lets browsers keep the hashed script, styles and font for a year", async () => {
    const app = leafServing(publicDir);

    const script = await app.request("/play/town/index-meamkakx.js");
    const styles = await app.request("/play/works/index-78k15kx1.css");
    const font = await app.request("/play/battler/inter-variable-fxjyg8gv.woff2");

    expect(await script.text()).toBe('console.log("town")');
    expect(script.headers.get("Content-Type")).toBe("text/javascript; charset=utf-8");
    expect(script.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(styles.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(styles.headers.get("Content-Security-Policy")).toBe(PAGE_POLICY);
    expect([font.headers.get("Content-Type"), font.headers.get("Cache-Control")]).toEqual([
      "font/woff2",
      "public, max-age=31536000, immutable",
    ]);
    await app.dispose();
  });

  it("decides what browsers keep by the path alone, never the query", async () => {
    const app = leafServing(publicDir);

    const answers = await Promise.all(
      ["/play/town/index.html?/index-meamkakx.js", "/play/town/?x=/index-meamkakx.js"].map(async (path) => {
        const response = await app.request(path);
        return [path, response.status, response.headers.get("Cache-Control")];
      }),
    );
    const script = await app.request("/play/town/index-meamkakx.js?v=2");

    expect(answers).toEqual([
      ["/play/town/index.html?/index-meamkakx.js", 200, "no-cache"],
      ["/play/town/?x=/index-meamkakx.js", 200, "no-cache"],
    ]);
    expect(script.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    await app.dispose();
  });

  it("never lets a browser keep a hashed file that is not there", async () => {
    const app = leafServing(publicDir);

    const missing = await app.request("/play/battler/index-zzzzzzzz.css");
    const guard = await app.request("/play/guard.js");

    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe("no-store");
    expect(guard.status).toBe(200);
    expect(guard.headers.get("Cache-Control")).toBe("no-cache");
    await app.dispose();
  });

  it("sends / to the town, and a page's address without its slash to the one with it", async () => {
    const app = leafServing(publicDir);

    const root = await app.request("/");
    const town = await app.request("/play/town");

    expect(root.status).toBe(302);
    expect(root.headers.get("Location")).toBe("/play/town/");
    expect(town.status).toBe(301);
    expect(town.headers.get("Location")).toBe("/play/town/");
    await app.dispose();
  });

  it("answers a file that is not there, and anything outside the directory, with the JSON 404", async () => {
    const app = leafServing(publicDir);

    const answers = await Promise.all(
      ["/play/town/nope.js", "/play/../package.json", "/play/%2e%2e/package.json", "/play/"].map(async (path) => {
        const response = await app.request(path);
        return [path, response.status, await response.json()];
      }),
    );

    expect(answers).toEqual(
      ["/play/town/nope.js", "/play/../package.json", "/play/%2e%2e/package.json", "/play/"].map((path) => [
        path,
        404,
        { code: "not_found", message: "No such route" },
      ]),
    );
    await app.dispose();
  });

  it("still answers the API as before: JSON, and the JSON 404 for a route that does not exist", async () => {
    const app = leafServing(publicDir);

    const me = await app.request("/v1/me", { headers: { Authorization: "Bearer alice-token" } });
    const nope = await app.request("/v1/nope");
    const health = await app.request("/healthz");

    expect(me.headers.get("Content-Type")).toBe("application/json");
    expect(await me.json()).toMatchObject({ player: { id: alice } });
    expect(nope.status).toBe(404);
    expect(await nope.json()).toEqual({ code: "not_found", message: "No such route" });
    expect(await health.json()).toEqual({ status: "ok" });
    await app.dispose();
  });

  it("sends every API answer, errors and the JSON 404 included, with nosniff and a policy that allows nothing", async () => {
    const app = leafServing(publicDir);

    const answers = await Promise.all(
      [
        app.request("/v1/me", { headers: { Authorization: "Bearer alice-token" } }),
        app.request("/v1/me"),
        app.request("/v1/nope"),
        app.request("/healthz"),
        app.request("/openapi.json"),
        app.request("/"),
      ].map(async (answer) => {
        const response = await answer;
        return [response.headers.get("Content-Security-Policy"), response.headers.get("X-Content-Type-Options")];
      }),
    );

    expect(API_POLICY).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(answers).toEqual(Array.from({ length: 6 }, () => [API_POLICY, "nosniff"]));
    await app.dispose();
  });
});

describe("Leaf in a Discord call", () => {
  /** Discord's launch query, as its frame opens Leaf. */
  const LAUNCH = "?instance_id=i-1-gc-2-3&location_id=gc-2-3&launch_id=1&frame_id=f-9&platform=desktop";

  it("lets any page frame a page opened as part of a launch: Discord's phone app frames it from no origin", () => {
    expect(CALL_PAGE_POLICY).toBe(PAGE_POLICY.replace("frame-ancestors 'self'; ", ""));
    expect(CALL_PAGE_POLICY).not.toContain("frame-ancestors");
  });

  it("answers Discord's launch of / with a page that goes on to the town itself, not a redirect Discord's proxy would follow", async () => {
    const app = leafServing(publicDir);

    const entry = await app.request(`/${LAUNCH}`);

    // A redirect is followed by Discord's proxy on its own server, which serves the town at `/`, where
    // the town's relative script and style addresses find nothing: the browser must make the step.
    expect(entry.status).toBe(200);
    expect(entry.headers.get("Location")).toBeNull();
    expect(entry.headers.get("Content-Type")).toContain("text/html");
    const page = await entry.text();
    const to = `/play/town/${LAUNCH}`.replaceAll("&", "&amp;");
    expect(page).toContain(`<meta http-equiv="refresh" content="0; url=${to}">`);
    // The town is then the page Discord frames, and Discord's SDK answers the address it came from: none.
    expect(page).toContain('<meta name="referrer" content="no-referrer">');
    expect(page).not.toContain("<script");
    expect(entry.headers.get("Content-Security-Policy")).toBe(CALL_PAGE_POLICY);
    expect(entry.headers.get("Cache-Control")).toBe("no-store");
    await app.dispose();
  });

  it("puts nothing a launch query says into the page unescaped", () => {
    const page = entryPage(new URLSearchParams({ frame_id: '"><script>alert(1)</script>', instance_id: "i'1" }));
    expect(page).not.toContain("<script");
    expect(page).toContain("frame_id=%22%3E%3Cscript%3Ealert%281%29%3C%2Fscript%3E");
  });

  it("sends / to the town for anything but Discord's launch, framed by Leaf's own pages alone", async () => {
    const app = leafServing(publicDir);

    for (const query of ["", "?frame_id=f-9", "?instance_id=i-1", "?frame_id=&instance_id=i-1"]) {
      // oxlint-disable-next-line no-await-in-loop -- one address after another
      const response = await app.request(`/${query}`);
      expect(response.headers.get("Location")).toBe("/play/town/");
      expect(response.headers.get("Content-Security-Policy")).not.toBe(CALL_PAGE_POLICY);
    }
    await app.dispose();
  });

  it("serves each page opened as part of a launch with the call's policy, and every other page as ever", async () => {
    const app = leafServing(publicDir);
    // As the town carries the launch to a game's frame: Leaf's own words first, Discord's after them.
    const carried = `?of=10000000-0000-0000-0000-000000000002&${LAUNCH.slice(1)}`;
    const paths = [
      `/play/town/${LAUNCH}`,
      `/play/town/?camp=someone&${LAUNCH.slice(1)}`,
      `/play/works/index.html${carried}`,
      `/play/battler/index.html${LAUNCH}`,
      "/play/town/",
      "/play/works/?of=someone",
      "/play/battler/?frame_id=f-9",
      "/play/town/?instance_id=i-1",
      "/play/battler/index-meamkakx.js",
    ];
    const policies = await Promise.all(
      paths.map(async (path) => [path, (await app.request(path)).headers.get("Content-Security-Policy")]),
    );

    expect(policies).toEqual([
      [`/play/town/${LAUNCH}`, CALL_PAGE_POLICY],
      [`/play/town/?camp=someone&${LAUNCH.slice(1)}`, CALL_PAGE_POLICY],
      [`/play/works/index.html${carried}`, CALL_PAGE_POLICY],
      [`/play/battler/index.html${LAUNCH}`, CALL_PAGE_POLICY],
      ["/play/town/", PAGE_POLICY],
      ["/play/works/?of=someone", PAGE_POLICY],
      ["/play/battler/?frame_id=f-9", PAGE_POLICY],
      ["/play/town/?instance_id=i-1", PAGE_POLICY],
      // A script is framed by nothing: its policy says nothing a frame needs.
      ["/play/battler/index-meamkakx.js", PAGE_POLICY],
    ]);
    await app.dispose();
  });

  it("keeps each part of a page built in parts for good, as it keeps a page's script", async () => {
    const app = leafServing(publicDir);

    const part = await app.request("/play/town/main-yxtpzszz.js");

    expect(part.status).toBe(200);
    expect(part.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    await app.dispose();
  });
});

describe("without PUBLIC_DIR", () => {
  it("has no /play and no page at /", async () => {
    const app = leafServing(undefined);

    const answers = await Promise.all(
      ["/", "/play/town/", "/play/town/index-meamkakx.js"].map(async (path) => {
        const response = await app.request(path);
        return [response.status, await response.json()];
      }),
    );

    expect(answers).toEqual([
      [404, { code: "not_found", message: "No such route" }],
      [404, { code: "not_found", message: "No such route" }],
      [404, { code: "not_found", message: "No such route" }],
    ]);
    await app.dispose();
  });
});

describe("the game's pages on a play server (gzipPages)", () => {
  /** A page's script large enough to pack, as a page's is. */
  const big = `console.log(${JSON.stringify("works ".repeat(400))});`;
  const path = "/play/works/index-bigpage1.js";
  beforeAll(() => writeFileSync(join(publicDir, "works", "index-bigpage1.js"), big));

  /** What Leaf sends the big script, asked with `accept` (`gzipPages` as `gz`): its encoding and its text, read whole. */
  async function sent(gz: boolean, accept: string): Promise<[string | null, string]> {
    const app = leafServing(publicDir, gz);
    try {
      const got = await app.request(path, { headers: { "Accept-Encoding": accept } });
      const bytes = new Uint8Array(await got.arrayBuffer());
      const encoding = got.headers.get("content-encoding");
      return [encoding, new TextDecoder().decode(encoding === "gzip" ? Bun.gunzipSync(bytes) : bytes)];
    } finally {
      await app.dispose();
    }
  }

  it("sends a page's script gzipped to a browser that takes gzip, as production's proxy does; as it is to one that does not, and with Leaf's own setting off", async () => {
    const app = leafServing(publicDir, true);
    try {
      const zipped = await app.request(path, { headers: { "Accept-Encoding": "gzip, br" } });
      expect([zipped.status, zipped.headers.get("content-encoding"), zipped.headers.get("vary")]).toEqual([
        200,
        "gzip",
        "accept-encoding",
      ]);
      const bytes = new Uint8Array(await zipped.arrayBuffer());
      expect(bytes.length).toBeLessThan(big.length / 10);
      expect(new TextDecoder().decode(Bun.gunzipSync(bytes))).toBe(big);
      // Still the page's own headers: its type, its year's keeping, its policy.
      expect(zipped.headers.get("content-type")).toContain("javascript");
      expect(zipped.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(zipped.headers.get("content-security-policy")).toBe(PAGE_POLICY);
    } finally {
      await app.dispose();
    }
    // A browser that takes no gzip, and Leaf as production runs it (its proxy packs): the file as it is.
    expect(await Promise.all([sent(true, "identity"), sent(false, "gzip")])).toEqual([
      [null, big],
      [null, big],
    ]);
  });

  it("reads what a browser takes by its tokens and their q: gzip at q=0, or refused by name beside `*`, is plain; gzip at any q above 0, or `*`, is gzipped", async () => {
    const accepts = ["gzip;q=0", "br, gzip; q=0.0", "*, gzip;q=0", "gzip;q=0.5", "*", "deflate, GZIP;q=1"];
    const encodings = await Promise.all(accepts.map(async (a) => ({ a, sent: await sent(true, a) })));
    expect(encodings).toEqual([
      { a: "gzip;q=0", sent: [null, big] },
      { a: "br, gzip; q=0.0", sent: [null, big] },
      { a: "*, gzip;q=0", sent: [null, big] },
      { a: "gzip;q=0.5", sent: ["gzip", big] },
      { a: "*", sent: ["gzip", big] },
      { a: "deflate, GZIP;q=1", sent: ["gzip", big] },
    ]);
  });

  it("sends a small file, and a font already packed, as it is", async () => {
    const app = leafServing(publicDir, true);
    try {
      for (const file of ["/play/works/index-meamkakx.js", "/play/works/inter-variable-fxjyg8gv.woff2"]) {
        // oxlint-disable-next-line no-await-in-loop -- one after another
        const got = await app.request(file, { headers: { "Accept-Encoding": "gzip" } });
        expect([file, got.status, got.headers.get("content-encoding")]).toEqual([file, 200, null]);
      }
    } finally {
      await app.dispose();
    }
  });
});
