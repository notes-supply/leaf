import { createEffect, createSignal, For, Match, onCleanup, onMount, Show, Switch } from "solid-js";
import * as game from "../game";
import { type Aim, begin, type Kind, people, type Problem, type Range, spec } from "../rules";
import { type Pictures, pictures } from "../scene/portrait";
import { Stage } from "../scene/stage";

const shots: Pictures = pictures();
const phone = () => window.innerWidth < 860;

declare global {
  interface Window {
    stage?: Stage;
    game?: typeof game;
  }
}

export function App() {
  let canvas!: HTMLCanvasElement;
  let app!: HTMLDivElement;
  const [frame, setFrame] = createSignal(0);
  const [stage, setStage] = createSignal<Stage>();

  onMount(() => {
    const s = new Stage(canvas);
    setStage(s);
    game.openStage(s);
    window.stage = s;
    window.game = game;
    let then = performance.now();
    let id = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - then) / 1000);
      s.frames.push(now - then);
      if (s.frames.length > 4000) s.frames.shift();
      then = now;
      measure(s);
      game.tick(dt);
      s.frame(dt);
      setFrame((n) => n + 1);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    onCleanup(() => cancelAnimationFrame(id));
  });

  let measured = "";
  function measure(s: Stage) {
    const key = `${window.innerWidth}x${window.innerHeight}:${game.phase()}:${game.tab()}:${game.last() ? 1 : 0}`;
    const inset = { l: 0, t: 0, r: 0, b: 0 };
    if (key === measured && s.canvas.dataset.settled === "1") return;
    for (const el of app.querySelectorAll<HTMLElement>("[data-edge]")) {
      const b = el.getBoundingClientRect();
      const edge = el.dataset.edge as "l" | "t" | "r" | "b";
      if (edge === "l") inset.l = Math.max(inset.l, b.right);
      if (edge === "r") inset.r = Math.max(inset.r, window.innerWidth - b.left);
      if (edge === "t") inset.t = Math.max(inset.t, b.bottom);
      if (edge === "b") inset.b = Math.max(inset.b, window.innerHeight - b.top);
    }
    s.inset = inset;
    measured = key;
  }

  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; zoom: number; x: number; y: number; px: number; py: number } | null = null;
  const down = (e: PointerEvent) => {
    if (e.button === 1) {
      fingers.set(-1, { x: e.clientX, y: e.clientY });
      return;
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()];
      const s = stage();
      game.leave();
      if (s) pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: s.zoom, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, px: s.panX, py: s.panY };
      return;
    }
    game.press(e.clientX, e.clientY);
  };
  const move = (e: PointerEvent) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = stage();
    if (pinch && s && fingers.size === 2) {
      const [a, b] = [...fingers.values()];
      s.zoom = Math.max(0.7, Math.min(3.5, (pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d));
      s.panX = pinch.px - ((a.x + b.x) / 2 - pinch.x) / s.scale;
      s.panY = pinch.py + ((a.y + b.y) / 2 - pinch.y) / s.scale;
      return;
    }
    if (!pinch) game.glide(e.clientX, e.clientY, fingers.size > 0);
  };
  const up = (e: PointerEvent) => {
    const had = fingers.delete(e.pointerId);
    if (pinch) {
      if (fingers.size === 0) pinch = null;
      return;
    }
    if (had) game.lift(e.clientX, e.clientY);
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const s = stage();
    if (!s) return;
    s.zoom = Math.max(0.7, Math.min(3.5, s.zoom * Math.exp(-e.deltaY * 0.0012)));
    if (s.zoom < 1.04 && e.deltaY > 0) s.panX = s.panY = 0;
  };
  const key = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const cmd = e.ctrlKey || e.metaKey;
    if (cmd && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) game.redo();
      else game.undo();
    } else if (cmd && e.key.toLowerCase() === "y") game.redo();
    else if (e.key === "Delete" || e.key === "Backspace") game.removePicked();
    else if (e.key === "Escape") {
      game.setTool({ is: "hand" });
      game.setPicked(null);
    } else if (e.key === " " && game.phase() === "fight") {
      e.preventDefault();
      game.setPaused(!game.paused());
    } else if (e.key.toLowerCase() === "r" && !cmd && game.phase() === "build") game.rotate();
    helm(e, true);
  };
  const held = new Set<string>();
  const helm = (e: KeyboardEvent, down: boolean) => {
    const dir = { w: "up", arrowup: "up", s: "down", arrowdown: "down", a: "left", arrowleft: "left", d: "right", arrowright: "right" }[e.key.toLowerCase()];
    if (!dir || game.phase() !== "fight" || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (down) held.add(dir);
    else held.delete(dir);
    game.steer(Number(held.has("right")) - Number(held.has("left")), Number(held.has("down")) - Number(held.has("up")));
  };
  const keyUp = (e: KeyboardEvent) => helm(e, false);
  onMount(() => {
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", keyUp);
    onCleanup(() => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", keyUp);
    });
  });

  createEffect(() => {
    game.phase();
    held.clear();
    const s = stage();
    if (s) {
      s.zoom = 1;
      s.panX = s.panY = 0;
    }
  });

  const grab = (kind: Kind, e: PointerEvent) => {
    const t = game.tool();
    const same = t.is === "part" && t.kind === kind;
    const start = { x: e.clientX, y: e.clientY };
    let out = false;
    const el = e.currentTarget as HTMLElement;
    if (e.pointerType === "mouse") e.preventDefault();
    el.releasePointerCapture?.(e.pointerId);
    const on = (m: PointerEvent) => {
      if (!out && Math.hypot(m.clientX - start.x, m.clientY - start.y) > 9) {
        out = true;
        if (!same) game.setTool({ is: "part", kind });
      }
      if (out) game.glide(m.clientX, m.clientY, true);
    };
    const off = (m: PointerEvent) => {
      window.removeEventListener("pointermove", on);
      window.removeEventListener("pointerup", off);
      window.removeEventListener("pointercancel", off);
      if (m.type === "pointerup" && out && document.elementFromPoint(m.clientX, m.clientY) === canvas) {
        game.lift(m.clientX, m.clientY);
        game.setTool({ is: "hand" });
      } else if (!out) game.setTool({ is: "part", kind });
    };
    window.addEventListener("pointermove", on);
    window.addEventListener("pointerup", off);
    window.addEventListener("pointercancel", off);
  };

  return (
    <div class="app" ref={app} data-phase={game.phase()} data-tab={game.tab()}>
      <canvas ref={canvas} aria-label="Your ship and the rival" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => game.leave()} onWheel={wheel} onContextMenu={(e) => e.preventDefault()} />
      <Show when={stage()}>{(s) => <Tags stage={s()} frame={frame()} />}</Show>
      <Switch>
        <Match when={game.phase() === "build"}>
          <Top />
          <div class="dock" data-edge={phone() ? "b" : undefined}>
            <Hint />
            <nav class="tabs">
              <For each={["build", "crew", "rival"] as const}>
                {(t) => (
                  <button type="button" aria-pressed={game.tab() === t} onClick={() => game.setTab(t)}>
                    {{ build: "Parts", crew: `Crew ${game.design().crew.length}`, rival: "Rival" }[t]}
                  </button>
                )}
              </For>
            </nav>
            <Tray grab={grab} />
            <Side />
          </div>
        </Match>
        <Match when={game.phase() === "fight"}>
          <Show when={!game.free() && game.clock() < 14}>
            <p class="learn">{phone() ? "Tap open space to fly there. Tap a rival part to aim at it." : "Click open space to fly there, or steer with W A S D. Click a rival part to aim at it."}</p>
          </Show>
          <Show when={frame() && stage()?.split ? stage() : undefined}>{(s) => <Radar stage={s()} frame={frame()} />}</Show>
          <Fighting />
        </Match>
        <Match when={game.phase() === "after"}>
          <After />
        </Match>
      </Switch>
      <Show when={game.note()}>
        <p class="note" role="status">
          {game.note()}
        </p>
      </Show>
    </div>
  );
}

function Radar(p: { stage: Stage; frame: number }) {
  const size = 112;
  let canvas!: HTMLCanvasElement;
  createEffect(() => {
    p.frame;
    const c = p.stage.chart();
    const g = canvas.getContext("2d");
    if (!c || !g) return;
    const k = (size * 2) / (c.span * 2);
    const at = (x: number, y: number): [number, number] => [size + (x - c.cx) * k, size + (y - c.cy) * k];
    g.clearRect(0, 0, size * 2, size * 2);
    g.fillStyle = "#4b565d";
    for (const [x, y, r] of c.rocks) {
      g.beginPath();
      g.arc(...at(x, y), r * k, 0, 7);
      g.fill();
    }
    if (c.a.course) {
      g.strokeStyle = "#e4ecef88";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(...at(c.a.x, c.a.y));
      g.lineTo(...at(...c.a.course));
      g.stroke();
      g.beginPath();
      g.arc(...at(...c.a.course), 7, 0, 7);
      g.stroke();
    }
    for (const [s, hex] of [
      [c.b, "#ff6a52"],
      [c.a, "#e4ecef"],
    ] as const) {
      const [x, y] = at(s.x, s.y);
      const [dx, dy] = [s.cos * s.way, s.sin * s.way];
      g.fillStyle = hex;
      g.beginPath();
      g.moveTo(x + dx * 13, y + dy * 13);
      g.lineTo(x - dx * 9 - dy * 8, y - dy * 9 + dx * 8);
      g.lineTo(x - dx * 9 + dy * 8, y - dy * 9 - dx * 8);
      g.fill();
    }
  });
  const go = (e: PointerEvent) => {
    const c = p.stage.chart();
    if (!c) return;
    const b = canvas.getBoundingClientRect();
    const k = b.width / (c.span * 2);
    game.flyTo(c.cx + (e.clientX - b.left - b.width / 2) / k, c.cy + (e.clientY - b.top - b.height / 2) / k);
  };
  return <canvas class="radar" ref={canvas} width={size * 2} height={size * 2} style={{ top: `${p.stage.seam - size / 2}px` }} aria-label="Map of the fight. Tap to fly there." onPointerDown={go} />;
}

function Tags(p: { stage: Stage; frame: number }) {
  const place = (side: 0 | 1, x: number, y: number) => {
    p.frame;
    const [a, b] = p.stage.screen(side, x, y);
    return `translate(${a.toFixed(1)}px, ${b.toFixed(1)}px)`;
  };
  const crown = (side: 0 | 1) => {
    p.frame;
    const lines = Math.min(phone() ? 2 : 3, game.labels().filter((l) => l.side === side).length);
    const [a, b] = p.stage.crown(side, (game.silent()[side] > 0.4 ? (phone() ? 66 : 82) : 0) + lines * 26);
    return `translate(${a.toFixed(1)}px, ${b.toFixed(1)}px)`;
  };
  const pins = () => {
    const l = game.last();
    if (!l || game.phase() === "fight") return [];
    if (game.phase() === "build" && (l.won || !game.marks())) return [];
    return l.story.causes.map((c) => c[0]);
  };
  return (
    <div class="tags">
      <Show when={game.phase() === "fight"}>
        <For each={[0, 1] as const}>
          {(side) => (
            <div class="calls" data-side={side} style={{ transform: crown(side) }}>
              <div>
                <Show when={game.silent()[side] > 0.4}>
                  <p class="silent">
                    <b>{Math.max(0, Math.ceil(10 - game.silent()[side]))}</b>
                    {side === 0 ? "Your guns are silent" : "Rival guns are silent"}
                  </p>
                </Show>
                <For each={game.labels().filter((l) => l.side === side).slice(phone() ? -2 : -3)}>
                  {(l) => (
                    <p class="call" data-tone={l.tone}>
                      {l.text}
                    </p>
                  )}
                </For>
              </div>
            </div>
          )}
        </For>
        <Show when={p.stage.split}>
          <hr style={{ top: `${game.seam(p.stage, p.frame)}px` }} />
        </Show>
      </Show>
      <For each={pins()}>
        {(e, i) => (
          <span class="pin" data-won={game.last()?.won === true} style={{ transform: place(e.side, e.x, e.y) }}>
            <b>{i() + 1}</b>
          </span>
        )}
      </For>
    </div>
  );
}

const plural = (n: number, name: string) => `${n} ${name.toLowerCase()}${n === 1 || name.endsWith("defence") ? "" : "s"}`;

function Top() {
  const r = game.report;
  const over = () => r().price > r().cap;
  return (
    <header class="top" data-edge="t">
      <input class="name" aria-label="Ship name" maxLength={24} value={game.design().name} onChange={(e) => game.apply([{ do: "name", name: e.currentTarget.value }])} />
      <div class="price" data-over={over()}>
        <span>
          <b>{r().price}</b> of {r().cap}
        </span>
        <i>
          <em style={{ width: `${Math.min(100, (r().price / r().cap) * 100)}%` }} />
        </i>
      </div>
      <div class="gauges">
        <Gauge name="Power" have={r().makes} need={r().draws} />
        <Show when={r().soaks > 0 && r().warms > r().sheds} fallback={<Gauge name="Cooling" have={r().sheds} need={r().warms} />}>
          <span class="gauge" data-short={r().soaks / (r().warms - r().sheds) < 45}>
            Cooling lasts <b>{Math.min(999, Math.round(r().soaks / (r().warms - r().sheds)))}</b> s
          </span>
        </Show>
        <Show when={r().charges > 0 && r().spends > 0}>
          <span class="gauge" data-short={r().charges / r().spends < 40}>
            Charges last <b>{Math.round(r().charges / r().spends)}</b> s
          </span>
        </Show>
        <span class="gauge" title="Engine push for its weight">
          Speed <b>{r().push.toFixed(1)}</b>
        </span>
      </div>
      <div class="acts">
        <button type="button" class="plain" disabled={!game.past().length} onClick={game.undo} aria-label="Undo">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 8h8a4 4 0 0 1 0 8H8M4 8l4-4M4 8l4 4" /></svg>
        </button>
        <button type="button" class="plain" disabled={!game.future().length} onClick={game.redo} aria-label="Redo">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 8H8a4 4 0 0 0 0 8h4M16 8l-4-4M16 8l-4 4" /></svg>
        </button>
        <button type="button" class="go" disabled={!r().flies} onClick={() => game.fight()}>
          Fight {game.foe().design.name}
        </button>
      </div>
    </header>
  );
}

function Gauge(p: { name: string; have: number; need: number }) {
  return (
    <span class="gauge" data-short={p.need > p.have + 0.05}>
      {p.name} <b>{Math.round(p.have)}</b> needs {Math.round(p.need)}
    </span>
  );
}

const NEEDS: Partial<Record<Problem["what"], Kind[]>> = {
  no_power: ["reactor"],
  no_engine: ["engine"],
  no_weapon: ["cannon", "long_gun", "burner", "rack"],
  part_no_charges: ["magazine"],
  part_no_cooling: ["radiator", "water"],
  no_helm: ["helm"],
};

export function wanted(): Kind[] {
  const list = game.report().problems;
  if (list.some((p) => p.what === "no_rooms")) return [];
  const p = list.find((q) => q.stops) ?? list.find((q) => q.what === "part_no_cooling" || q.what === "no_helm");
  return (p && NEEDS[p.what]) ?? [];
}

function words(p: Problem): string {
  const part = game.nameOf(game.design(), p.part);
  const r = game.report();
  return {
    no_rooms: "Drag on the grid to draw a room.",
    no_power: "Nothing makes power. Place a reactor.",
    no_engine: "It cannot move. Place an engine on the left side.",
    no_weapon: "It cannot shoot. Place a gun on the right side.",
    no_helm: "Without a cockpit it only drifts. Place one.",
    loose: "This room does not touch the ship.",
    loose_armour: "Some armour does not touch the ship.",
    part_no_power: `${part} has no power line.`,
    part_no_charges: `${part} needs charges. Place a magazine.`,
    part_no_cooling: `Nothing cools the ${part.toLowerCase()}. Place a radiator or a coolant tank.`,
    part_blocked: `Something is in front of the ${part.toLowerCase()}. It needs open space.`,
    too_dear: `It costs ${r.price - r.cap} too much.`,
    short_of_power: "It needs more power than it makes, so its guns load slower.",
    line_lost: "A line has no way through.",
  }[p.what];
}

function Hint() {
  const first = () => {
    const list = game.report().problems;
    return list.find((p) => p.stops) ?? list[0];
  };
  const bare = () => game.report().flies && game.design().crew.length === 0;
  const pick = game.picked;
  const part = () => {
    const k = pick();
    return k?.is === "part" ? game.design().parts.find((p) => p.id === k.id) : undefined;
  };
  const room = () => {
    const k = pick();
    return k?.is === "room" ? game.design().rooms.find((p) => p.id === k.id) : undefined;
  };
  const lines = () => {
    const p = part();
    return p ? game.report().routes.filter((r) => r.a === p.id || r.b === p.id) : [];
  };
  const l = () => game.last();
  const turns = () => {
    const t = game.tool();
    return t.is === "part" && spec[t.kind].mount === "facing_out";
  };
  const missing = () => {
    const f = first();
    return f?.stops ? words(f) : null;
  };
  const about = () => {
    const h = game.hover();
    if (h) return h;
    const t = game.tool();
    if (t.is === "part") return `${spec[t.kind].name}. ${spec[t.kind].does}`;
    if (t.is === "plate") return "Drag to add armour. Tap armour to take it off.";
    if (t.is === "line") return "Drag from one part to another to join them.";
    if (t.is === "erase") return "Tap a part, armour or an empty room to remove it.";
    return null;
  };
  return (
    <div class="hint" data-edge={phone() ? "b" : undefined}>
      <Switch>
        <Match when={part()}>
          {(p) => (
            <div class="card">
              <p>
                <b>{spec[p().kind].name}</b> {spec[p().kind].does} Drag it to move it.
              </p>
              <Show when={lines().length}>
                <ul class="lines">
                  <For each={lines()}>
                    {(r) => {
                      const other = () => game.nameOf(game.design(), r.a === p().id ? r.b : r.a);
                      return (
                        <li data-flow={r.flow}>
                          {{ power: "Power", heat: "Cooling", charges: "Charges" }[r.flow]}: {other().toLowerCase()}
                          <button type="button" class="tiny" aria-label={`Remove the line to the ${other().toLowerCase()}`} onClick={() => game.apply([{ do: "unlink", a: r.a, b: r.b }])}>
                            ×
                          </button>
                        </li>
                      );
                    }}
                  </For>
                </ul>
              </Show>
              <div class="row">
                <Show when={spec[p().kind].mount === "facing_out"}>
                  <button type="button" class="plain wide" onClick={game.rotate}>
                    Turn
                  </button>
                </Show>
                <button type="button" class="plain wide" onClick={() => game.setTool({ is: "line" })}>
                  Add a line
                </button>
                <button type="button" class="plain wide" onClick={game.removePicked}>
                  Remove
                </button>
              </div>
            </div>
          )}
        </Match>
        <Match when={room()}>
          {(r) => (
            <div class="card">
              <p>
                <b>
                  Room {r().w} by {r().h}
                </b>{" "}
                Drag its walls to resize it.
              </p>
              <div class="row">
                <button type="button" class="plain wide" onClick={game.removePicked}>
                  Remove room
                </button>
              </div>
            </div>
          )}
        </Match>
        <Match when={about()}>
          {(t) => (
            <div class="card">
              <p>{t()}</p>
              <Show when={missing()}>
                <p class="need">{missing()}</p>
              </Show>
              <Show when={(turns() && !game.hover()) || game.tool().is === "erase"}>
                <div class="row">
                  <Show when={turns()}>
                    <button type="button" class="plain wide" onClick={game.rotate}>
                      Turn it
                    </button>
                  </Show>
                  <Show when={game.tool().is === "erase" && game.design().rooms.length}>
                    <button type="button" class="plain wide" onClick={game.startOver}>
                      Remove everything
                    </button>
                  </Show>
                </div>
              </Show>
            </div>
          )}
        </Match>
        <Match when={first()?.stops ? first() : undefined}>{(p) => <p class="need">{words(p())}</p>}</Match>
        <Match when={l() && !l()?.won && game.marks()}>
          <Told />
        </Match>
        <Match when={bare()}>
          <p>Nobody is aboard. Place bunks and hire crew to load faster and fix what breaks.</p>
        </Match>
        <Match when={first()}>{(p) => <p>{words(p())}</p>}</Match>
        <Match when={true}>
          <p>Ready to fly. Drag a part to move it.</p>
        </Match>
      </Switch>
      <Show when={l()}>
        <button type="button" class="plain wide marks" aria-pressed={game.marks()} onClick={() => game.setMarks(!game.marks())}>
          {game.marks() ? "Hide the last fight" : "Show the last fight"}
        </button>
      </Show>
    </div>
  );
}

function Told() {
  const l = () => game.last();
  const d = () => (l()?.won ? l()?.theirs : l()?.mine) ?? game.design();
  return (
    <ol class="told">
      <For each={l()?.story.causes}>
        {(c, i) => (
          <li>
            <button type="button" disabled={game.phase() !== "after"} onClick={() => game.watch(c[0].t - 40)}>
              <b>{i() + 1}</b>
              <span>
                {game.chain(c, d())[0]}
                <For each={game.chain(c, d()).slice(1)}>{(t) => <small>{t}</small>}</For>
                <Show when={l()?.tips[i()]}>{(tip) => <em>{tip()}</em>}</Show>
              </span>
              <time>{Math.floor(c[0].t / 20)} s</time>
            </button>
          </li>
        )}
      </For>
    </ol>
  );
}

function Tray(p: { grab: (k: Kind, e: PointerEvent) => void }) {
  const tools = [
    { is: "room", name: "Room", does: "Drag on the grid to draw a room. 3 for each square.", price: "3" },
    { is: "plate", name: "Armour", does: "Solid plate outside the hull. Stops bolts, takes shells. Heavy. 8 for each square.", price: "8" },
    { is: "line", name: "Line", does: "Drag from one part to another: power, cooling or charges.", price: "free" },
    { is: "erase", name: "Remove", does: "Tap a part, armour or an empty room to remove it.", price: "" },
  ] as const;
  let strip: HTMLDivElement | undefined;
  createEffect(() => {
    const k = wanted()[0];
    if (!k || !phone() || !strip) return;
    const el = strip.querySelector<HTMLElement>(`[data-kind="${k}"]`);
    if (el) strip.scrollTo({ left: el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  });
  const on = (is: string, kind?: Kind) => {
    const t = game.tool();
    return t.is === is && (t.is !== "part" || t.kind === kind);
  };
  const empty = () => game.report().problems.some((q) => q.what === "no_rooms");
  return (
    <div class="tray" ref={strip} data-edge={phone() ? undefined : "l"}>
      <For each={tools}>
        {(t) => (
          <button type="button" class="tile tool" aria-pressed={on(t.is)} data-want={t.is === "room" && empty()} onClick={() => game.setTool({ is: t.is })} onPointerEnter={(e) => e.pointerType === "mouse" && game.setHover(`${t.name}. ${t.does}`)} onPointerLeave={() => game.setHover(null)}>
            <Glyph is={t.is} />
            <span>{t.name}</span>
            <small>{t.price}</small>
          </button>
        )}
      </For>
      <For each={begin.parts}>
        {(s) => (
          <button
            type="button"
            class="tile"
            data-kind={s.kind}
            aria-pressed={on("part", s.kind)}
            data-want={wanted().includes(s.kind)}
            disabled={s.kind === "helm" && game.design().parts.some((q) => q.kind === "helm")}
            onPointerDown={(e) => p.grab(s.kind, e)}
            onKeyDown={(e) => e.key === "Enter" && game.setTool({ is: "part", kind: s.kind })}
            onPointerEnter={(e) => e.pointerType === "mouse" && game.setHover(`${s.name}. ${s.does}`)}
            onPointerLeave={() => game.setHover(null)}
          >
            <img src={shots.parts[s.kind]} alt="" draggable={false} />
            <span>{s.name}</span>
            <small>{s.price}</small>
          </button>
        )}
      </For>
    </div>
  );
}

function Glyph(p: { is: "room" | "plate" | "line" | "erase" }) {
  return (
    <svg class="glyph" viewBox="0 0 66 54" aria-hidden="true">
      <Switch>
        <Match when={p.is === "room"}>
          <path d="M15 9h36l6 6v24l-6 6H15l-6-6V15z" fill="#c9ced1" />
          <rect x="15" y="15" width="36" height="24" fill="#39434a" />
          <rect x="19" y="17" width="28" height="3" fill="#e8f3ff" />
          <rect x="15" y="35" width="36" height="4" fill="#59626a" />
        </Match>
        <Match when={p.is === "plate"}>
          <path d="M20 6h11v42H20l-5-5V11z" fill="#6a7278" />
          <path d="M35 6h11l5 5v32l-5 5H35z" fill="#8a939a" />
        </Match>
        <Match when={p.is === "line"}>
          <path d="M12 40h20V14h22" fill="none" stroke="#0a0e11" stroke-width="8" />
          <path d="M12 40h20V14h22" fill="none" stroke="#f2c230" stroke-width="4" />
          <circle cx="12" cy="40" r="6" fill="#f2c230" stroke="#0a0e11" stroke-width="2.5" />
          <circle cx="54" cy="14" r="6" fill="#f2c230" stroke="#0a0e11" stroke-width="2.5" />
        </Match>
        <Match when={p.is === "erase"}>
          <path d="M20 14l26 26M46 14L20 40" stroke="#ff5a42" stroke-width="6" />
        </Match>
      </Switch>
    </svg>
  );
}

function Pips(p: { name: string; n: number }) {
  return (
    <span class="pips" data-none={p.n === 0}>
      {p.name}
      <i>{"●".repeat(p.n)}</i>
    </span>
  );
}

function Side() {
  const aboard = (who: number) => game.design().crew.find((h) => h.who === who);
  const post = (who: number) => {
    const h = aboard(who);
    if (!h) return "";
    if (h.post === undefined || h.post === null) return "Repairs";
    return `At the ${game.nameOf(game.design(), h.post).toLowerCase()}`;
  };
  const list = people.map((q, who) => ({ q, who }));
  const free = () => game.report().beds - game.design().crew.length;
  const chosen = (who: number) => {
    const k = game.picked();
    return k?.is === "crew" && k.who === who;
  };
  return (
    <aside class="side" data-edge={phone() ? undefined : "r"}>
      <section class="rivals">
        <h2>
          Rival <small>{begin.stock.length}, easiest first</small>
        </h2>
        <div class="list">
          <For each={begin.stock}>
            {(f, i) => {
              const o = () => game.record()[f.design.name];
              return (
                <button type="button" class="rival" aria-pressed={game.rival() === i()} onClick={() => game.setRival(i())}>
                  <img src={shots.ships[i()]} alt="" draggable={false} />
                  <span>
                    <b>{f.design.name}</b>
                    <small>{sums(f.design)}</small>
                  </span>
                  <Show when={o()}>
                    {(r) => (
                      <em data-won={r().won === true} data-old={r().ship !== game.ship()}>
                        {r().won ? "Beaten" : r().won === false ? "Lost" : "Nobody won"}
                      </em>
                    )}
                  </Show>
                </button>
              );
            }}
          </For>
        </div>
      </section>
      <section class="crew">
        <h2>
          Crew <small>{free() > 0 ? `${plural(free(), "free bed")}` : game.report().beds ? "No free bed" : "Place bunks first"}</small>
        </h2>
        <div class="list">
          <For each={list}>
            {({ q, who }) => (
              <div class="hand" data-aboard={!!aboard(who)} data-chosen={chosen(who)}>
                <button
                  type="button"
                  class="who"
                  disabled={!aboard(who) && free() <= 0}
                  onClick={() => {
                    if (aboard(who)) {
                      game.setTool({ is: "hand" });
                      game.setPicked(chosen(who) ? null : { is: "crew", who });
                      if (!chosen(who)) return;
                      game.say(`Tap a gun, the cockpit or a reactor to post ${q.name} there.`);
                    } else game.apply([{ do: "hire", who }]);
                  }}
                >
                  <img src={shots.faces[who]} alt="" draggable={false} />
                  <span>
                    <b>{q.name}</b>
                    <small>
                      <Pips name="Guns" n={q.guns} />
                      <Pips name="Repair" n={q.machines} />
                      <Pips name="Helm" n={q.flying} />
                    </small>
                  </span>
                  <em>{aboard(who) ? post(who) : free() > 0 ? `Hire ${q.price}` : "Needs a bunk"}</em>
                </button>
                <Show when={aboard(who)}>
                  <span class="moves">
                    <button type="button" class="tiny" onClick={() => game.apply([{ do: "let_go", who }])}>
                      Let go
                    </button>
                    <Show when={aboard(who)?.post != null}>
                      <button type="button" class="tiny" onClick={() => game.apply([{ do: "post", who, part: null }])}>
                        Put on repairs
                      </button>
                    </Show>
                  </span>
                </Show>
              </div>
            )}
          </For>
        </div>
      </section>
    </aside>
  );
}

function sums(d: (typeof begin.stock)[number]["design"]) {
  const count: Record<string, number> = {};
  for (const p of d.parts) if (spec[p.kind].weapon) count[spec[p.kind].name] = (count[spec[p.kind].name] ?? 0) + 1;
  const guns = Object.entries(count).map(([n, k]) => plural(k, n));
  return `${guns.join(", ")}, ${{ close: "comes close", middle: "keeps its distance", far: "stays far" }[d.orders.range]}`;
}

function Choose<T extends string>(p: { name: string; list: [T, string][]; now: T; pick: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{p.name}</legend>
      <For each={p.list}>
        {([v, n]) => (
          <button type="button" aria-pressed={p.now === v} onClick={() => p.pick(v)}>
            {n}
          </button>
        )}
      </For>
    </fieldset>
  );
}

const RANGES: [Range, string][] = [
  ["close", "Close"],
  ["middle", "Middle"],
  ["far", "Far"],
];
const AIMS: [Aim, string][] = [
  ["guns", "Guns"],
  ["power", "Power"],
  ["engines", "Engines"],
  ["crew", "Crew"],
];

function Fighting() {
  return (
    <footer class="orders" data-edge="b">
      <Choose name={game.free() ? "You are flying it" : `${game.distance()} apart, keep`} list={RANGES} now={game.free() ? ("" as Range) : game.design().orders.range} pick={game.setRange} />
      <Choose name={game.aimed() === null ? "Shoot at" : `Shooting at the ${game.nameOf(game.foe().design, game.aimed()).toLowerCase()}`} list={AIMS} now={game.aimed() === null ? game.design().orders.aim : ("" as Aim)} pick={game.setAim} />
      <fieldset>
        <legend>
          {Math.floor(game.clock())} s
          <Show when={game.charges() !== null}>
            <span data-low={(game.charges() ?? 99) < 8}>{game.charges()} charges left</span>
          </Show>
        </legend>
        <button type="button" aria-pressed={game.paused()} onClick={() => game.setPaused(!game.paused())}>
          {game.paused() ? "Go on" : "Pause"}
        </button>
        <For each={[1, 2, 4]}>
          {(n) => (
            <button type="button" aria-pressed={!game.paused() && game.speed() === n} onClick={() => { game.setPaused(false); game.setSpeed(n); }}>
              {n}×
            </button>
          )}
        </For>
      </fieldset>
      <button type="button" class="plain wide" onClick={() => game.order({ do: "give_up", side: 0 })}>
        Give up
      </button>
    </footer>
  );
}

function After() {
  const l = () => game.last();
  const title = () => (l()?.won ? `You beat ${l()?.rival} in ${Math.round(l()?.seconds ?? 0)} s` : l()?.won === false ? `${l()?.rival} beat you in ${Math.round(l()?.seconds ?? 0)} s` : "Nobody won");
  const next = () => begin.stock.findIndex((f) => !game.record()[f.design.name]?.won);
  return (
    <section class="after" data-edge={phone() ? "b" : "r"} data-won={l()?.won === true}>
      <h1>{title()}</h1>
      <Show when={l()?.story.causes.length} fallback={<p>No gun was silenced for ten seconds.</p>}>
        <p>{l()?.won ? "What silenced their guns" : "What silenced your guns"}</p>
        <Told />
      </Show>
      <label class="scrub">
        Watch it again
        <input type="range" min="0" max={game.length()} value={game.clock() * 20} onInput={(e) => { game.setPaused(true); game.seek(e.currentTarget.valueAsNumber); }} onChange={() => game.setPaused(false)} />
      </label>
      <div class="row">
        <button type="button" class="go" onClick={game.change}>
          Change the ship
        </button>
        <Show when={l()?.won && next() >= 0}>
          <button
            type="button"
            class="plain wide"
            onClick={() => {
              game.setRival(next());
              game.fight();
            }}
          >
            Fight {begin.stock[next()].design.name}
          </button>
        </Show>
        <button type="button" class="plain wide" onClick={() => game.fight()}>
          Fight {l()?.rival} again
        </button>
      </div>
    </section>
  );
}
