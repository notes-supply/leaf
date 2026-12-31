export type Entry = Awaited<ReturnType<typeof finish>>;

type View = {
  frames: number[];
  firstFrame: number;
  nearIn: number;
  renderer: string;
  shader: number | null;
};

type Page = Window & {
  entryView?: () => View;
  entryGap?: { longest: number; parts: string };
  countryAt?: number;
  townPicture?: number;
};

const frame = () => document.querySelector<HTMLIFrameElement>(".door-frame");
const works = (): Page | null =>
  location.pathname.startsWith("/play/works/") ? window : (frame()?.contentWindow ?? null);
const belt = '#dock [aria-label="Belt"]';
const selected = belt + '[aria-pressed="true"]';
let townHit = 0;
let go = 0;
let inside = 0;
let hit = 0;
let picked = 0;
let pressed = false;

function until<T>(why: string, test: () => T | null): Promise<T> {
  const end = performance.now() + 30000;
  return new Promise((resolve, reject) => {
    function tryFrame() {
      const value = test();
      if (value !== null) resolve(value);
      else if (performance.now() > end) {
        const d = works()?.document ?? document;
        const seen = [
          "#arrival:not([hidden])",
          "#dock",
          "#letter:not([hidden])",
          "#banner",
          belt,
          selected,
          ".way-home",
          ".door-frame",
        ].filter((s) => d.querySelector(s));
        reject(Error("Timed out waiting for " + why + " on " + d.location.pathname + " with " + seen.join(", ")));
      } else requestAnimationFrame(tryFrame);
    }
    tryFrame();
  });
}

function aim(w: Page, selector: string) {
  const target = w.document.querySelector(selector);
  if (!target) return null;
  const r = target.getBoundingClientRect();
  const x = Math.round(r.x + r.width / 2);
  const y = Math.round(r.y + r.height / 2);
  if (!target.contains(w.document.elementFromPoint(x, y))) return null;
  if (w !== window && document.elementFromPoint(x, y) !== frame()) return null;
  return { x, y };
}

async function button(point: () => { x: number; y: number } | null, label: string, skip?: () => unknown) {
  let prev: ReturnType<typeof point> = null;
  const target = await until(label, () => {
    if (skip?.()) return false;
    if (label === "The Works" && document.getElementById("arrival")) return null;
    const p = point();
    const stable = p && p.x === prev?.x && p.y === prev.y;
    prev = p;
    if (!p || !stable) return null;
    if (label === "Go in") {
      window.addEventListener(
        "click",
        (e) => {
          if (e.isTrusted) go = performance.now();
        },
        { capture: true, once: true },
      );
    }
    return p;
  });
  return target || null;
}

async function fromTown() {
  await until("Town to open", () => {
    const page = works();
    return page?.entryView && !frame()?.inert ? page : null;
  });
  inside = performance.now();
}

async function tool() {
  const w = await until("the first yard picture", () => {
    const page = works();
    return page?.entryView && !page.document.body.matches(".visiting,.on-map,.off-site") ? page : null;
  });
  const point = await until("Belt in the yard", () => aim(w, belt));
  hit = performance.now();
  const dock = w.document.querySelector("#dock");
  if (!dock) throw Error("No dock");
  dock.addEventListener(
    "click",
    (e) => {
      const slot = w.document.querySelector(belt);
      if (e.isTrusted && slot && e.composedPath().includes(slot)) pressed = true;
    },
    { capture: true, once: true },
  );
  const change = new MutationObserver(() => {
    if (!w.document.querySelector(selected)) return;
    picked = performance.now();
    change.disconnect();
  });
  change.observe(dock, { attributes: true, childList: true, subtree: true });
  return point;
}

function resource(r: PerformanceEntry): r is PerformanceResourceTiming {
  return "responseEnd" in r && "transferSize" in r;
}

async function town(ready: () => boolean) {
  await until("Town to take input", () => ((window as Page).townPicture && ready()) || null);
  townHit = performance.now();
}

function requests(clock: Performance, start: number) {
  return [...clock.getEntriesByType("navigation"), ...clock.getEntriesByType("resource")].filter(resource).map((r) => ({
    path: new URL(r.name).pathname,
    start: Math.round(r.fetchStart - start),
    end: Math.round(r.responseEnd - start),
    bytes: r.transferSize,
  }));
}

function townTiming() {
  const nav = performance.getEntriesByType("navigation").find(resource);
  const picture = (window as Page).townPicture;
  if (!nav || !picture || !townHit) throw Error("Missing Town opening");
  return {
    picture: Math.round(picture - nav.fetchStart),
    hit: Math.round(townHit - nav.fetchStart),
    requests: requests(performance, nav.fetchStart),
  };
}

async function finish(cache: string, ms: number, behind = false) {
  const w = works();
  if (!w?.entryView || (w !== window && !go)) throw Error("Missed the trusted press");
  await until("Belt selected", () => (pressed && picked) || null);
  const clock = w.performance;
  const nav = clock.getEntriesByType("navigation").find(resource);
  if (!nav) throw Error("No navigation timing");
  const offset = clock.timeOrigin - performance.timeOrigin;
  const start = go || nav.fetchStart;
  const at = (name: string) => {
    const mark = clock.getEntriesByName(name)[0];
    if (!mark) throw Error("Missing " + name);
    return mark.startTime;
  };
  await until("country drawn", () => (w.countryAt && performance.now() - picked >= ms) || null);
  if (behind) await until("the server to accept the belt", () => clock.getEntriesByName("answered")[0] ?? null);
  const view = w.entryView();
  const first = Math.max(view.firstFrame, inside - offset);
  const frames = view.frames.filter((t) => t >= first && t <= (behind ? clock.now() : picked - offset + ms));
  const gaps = frames.slice(1).map((t, i) => Math.round((t - (frames[i] ?? t)) * 10) / 10);
  if (!gaps.length) throw Error("No running frames");
  if (!w.document.hasFocus() || !w.document.querySelector("script[data-guard]") || view.shader === null)
    throw Error("Missing focus, guard or floor link");
  const scripts = clock
    .getEntriesByType("resource")
    .filter(resource)
    .filter((r) => r.responseEnd <= at("boot") && r.name.endsWith(".js"));
  const page = Math.max(nav.responseEnd, ...scripts.map((s) => s.responseEnd));
  const result = {
    handoff: go ? offset - go : 0,
    fetch: page - nav.fetchStart,
    parse: at("boot") - page,
    init: at("sign") - at("boot"),
    sign: at("signed") - at("sign"),
    yard: at("yard") - at("signed"),
    context: at("paint") - at("yard"),
    art: at("art") - at("paint"),
    arms: at("strokes") - at("arms"),
    machines: at("machines") - at("paint"),
    items: at("items") - at("machines"),
    trees: at("trees") - at("items"),
    ui: at("loop") - at("art"),
    shader: view.shader,
    draw: view.nearIn - at("loop"),
    picture: view.firstFrame - nav.fetchStart,
    capital: at("capital") - nav.fetchStart,
    towns: at("towns") - nav.fetchStart,
    terrain: at("terrain") - nav.fetchStart,
    landed: at("landed") - nav.fetchStart,
    country: (w.countryAt ?? 0) - nav.fetchStart,
    door: inside ? inside - start : 0,
    hit: hit - start,
    press: picked - start,
    ...(behind && {
      sent: at("sent") - start,
      answered: at("answered") - start,
      roundTrip: at("answered") - at("sent"),
    }),
    fps: (gaps.length * 1000) / gaps.reduce((sum, gap) => sum + gap, 0),
    slow: gaps.filter((gap) => gap > 50).length,
    worst: Math.max(...gaps),
  };
  return {
    entry: go ? "door" : "direct",
    cache,
    town: go ? townTiming() : undefined,
    requests: requests(clock, nav.fetchStart),
    renderer: view.renderer,
    screen: [w.innerWidth, w.innerHeight, w.devicePixelRatio],
    js: scripts.reduce((sum, s) => sum + s.transferSize, 0),
    stalls: gaps.flatMap((gap, i) => (gap > 50 ? [{ at: Math.round((frames[i] ?? 0) - nav.fetchStart), gap }] : [])),
    longest: w.entryGap?.parts,
    ...(behind && {
      refreshes: clock.getEntriesByName("fresh", "mark").map((mark) => ({
        at: Math.round(mark.startTime - start),
        frame: gaps[frames.findIndex((t) => t > mark.startTime) - 1],
        cost: mark instanceof PerformanceMark ? mark.detail : undefined,
      })),
    }),
    ...Object.fromEntries(Object.entries(result).map(([k, v]) => [k, Math.round(v * 10) / 10])),
  };
}

async function discord(cache: string, rtt: number) {
  const app = document.createElement("iframe");
  app.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
  const user = { id: "1000000000000000001", username: "tester", discriminator: "0", avatar: null, public_flags: 0 };
  const commands: string[] = [];
  const receive = (e: MessageEvent) => {
    if (e.source !== app.contentWindow || e.origin !== location.origin || !Array.isArray(e.data)) return;
    const [op, request] = e.data;
    const answer = (message: object) =>
      setTimeout(() => app.contentWindow?.postMessage([1, message], location.origin), rtt);
    if (op === 0) {
      commands.push("READY");
      answer({
        cmd: "DISPATCH",
        evt: "READY",
        nonce: null,
        data: {
          v: 1,
          user,
          config: {
            cdn_host: "cdn.discordapp.com",
            api_endpoint: "//discord.com/api",
            environment: "production",
          },
        },
      });
    } else if (op === 1 && (request.cmd === "AUTHORIZE" || request.cmd === "AUTHENTICATE")) {
      commands.push(request.cmd);
      const data =
        request.cmd === "AUTHORIZE"
          ? { code: "test" }
          : {
              access_token: "test",
              user,
              scopes: ["identify"],
              expires: "",
              application: { id: "1576204968619417712", name: "Leaf", description: "" },
            };
      answer({ cmd: request.cmd, evt: null, nonce: request.nonce, data });
    }
  };
  window.addEventListener("message", receive);
  try {
    const start = performance.now();
    app.src = "/?frame_id=f-1&instance_id=i-1&platform=desktop";
    document.body.replaceChildren(app);
    const page = await until("Discord Town", () => {
      const w: (Page & { town?: { mayAct(): boolean } }) | null = app.contentWindow;
      if (!w?.townPicture) return null;
      const into = w.document.querySelector<HTMLButtonElement>("#arrival button");
      const control = into ?? (w.town?.mayAct() ? w.document.querySelector("#dock button") : null);
      if (!control) return null;
      const box = control.getBoundingClientRect();
      return control.contains(w.document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) ? w : null;
    });
    const input = performance.now() - start;
    const offset = page.performance.timeOrigin - performance.timeOrigin - start;
    const paths = requests(page.performance, -offset);
    if (paths.some((r) => r.path.startsWith("/play/town/discord-sdk-")))
      await until(
        "Town opening report",
        () => requests(page.performance, -offset).find((r) => r.path === "/v1/game/page-errors") ?? null,
      );
    const exchange = paths.filter((r) => r.path === "/v1/activity/sign-in").length;
    if (
      exchange !== (cache === "cold" ? 1 : 0) ||
      commands.join() !== (cache === "cold" ? "READY,AUTHORIZE,AUTHENTICATE" : "READY")
    )
      throw Error("Unexpected exchange " + commands.join());
    return {
      entry: "discord",
      cache,
      screen: [innerWidth, innerHeight, devicePixelRatio],
      picture: Math.round(offset + (page.townPicture ?? 0)),
      hit: Math.round(input),
      commands,
      requests: paths,
    };
  } finally {
    window.removeEventListener("message", receive);
  }
}

Object.assign(window, { entry: { discord, town, button, fromTown, tool, finish } });
