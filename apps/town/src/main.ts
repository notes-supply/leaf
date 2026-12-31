import { pick as pickCard, point } from "@sequoia-leaf/kit/card.ts";
import { unit } from "@sequoia-leaf/kit/dom.ts";
import { dwell } from "@sequoia-leaf/kit/dwell.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { readMirrors } from "@sequoia-leaf/kit/mirrors.ts";
import { paced } from "@sequoia-leaf/kit/pace.ts";
import type { CallOpening } from "@sequoia-leaf/kit/report.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { unlock } from "@sequoia-leaf/kit/sound.ts";
import { fontsReady } from "@sequoia-leaf/kit/text.ts";
import { tipAt, tipOff, tipTo } from "@sequoia-leaf/kit/tip.ts";
import { clamp, must, type Pt } from "@sequoia-leaf/kit/util.ts";

import { stepAbout } from "./aboutui.ts";
import { walkAlong, walkLeft } from "./actors.ts";
import { makeCampArt } from "./campart.ts";
import { makeCamp } from "./campscene.ts";
import { makeCampUi } from "./campui.ts";
import { closeChat, openChat, talkOpen } from "./chat.ts";
import { collectionOpen, onCollectionShut } from "./collection.ts";
import { askedFor, crittersOpen, onCrittersShut, openCritters } from "./critters/screen.ts";
import { goIn } from "./doors.ts";
import { resetDuskCache } from "./draw-helpers.ts";
import { canvasAt, drawIris, resetDrawBuffers, showPicture, worldAt } from "./draw.ts";
import { follow } from "./follow.ts";
import { clearFx } from "./fx.ts";
import { G, type Going, hooks, show, toPage } from "./game.ts";
import { doorFor, GAMES } from "./games.ts";
import { worldPress } from "./gesture.ts";
import { dropGpuCache, setGpuLost, yieldTask } from "./gpu.ts";
import { makeGrove } from "./grovescene.ts";
import { guideAway, setHeadingAway } from "./guide.ts";
import { guild } from "./guild.ts";
import { closeCard, closePanel, covered, dirtyCovered, hush, initHud, tickHud } from "./hud.ts";
import { TOWN_KEYS } from "./keymap.ts";
import { here, keepTold, onTown, openCamp, town as kept, troubleCard, visiting, whoseCamp } from "./leaf.ts";
import { nameMembers } from "./members.ts";
import { leafNow, onStage } from "./players.ts";
import { lookFromOutside } from "./review.ts";
import { darkOf, inGame, irisRadius, mayAct, next, type Place, placeOf, takesWalk } from "./screen.ts";
import { startSettings } from "./settings.ts";
import { makeSpritesSliced, type Sprites } from "./sprites.ts";
import type { Bound, Hover, Scene, Stage, Steer, Stood } from "./stage.ts";
import { listenKeys } from "./townkeys.ts";
import { makeTown } from "./townscene.ts";

// In milliseconds.
const REST = 400;
const toWorld = (pageX: number, pageY: number): Pt => worldAt(pageX * G.view.dpr, pageY * G.view.dpr);

function pageBox(h: Hover): { x: number; y: number; w: number; h: number } {
  const a = toPage(h.box.x, h.box.y);
  const b = toPage(h.box.x + h.box.w, h.box.y + h.box.h);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

function onGpuReset(): void {
  dropGpuCache();
  resetDrawBuffers();
  resetDuskCache();
}

function watchGpuReset(life: ReturnType<typeof scope>, canvas: HTMLCanvasElement): void {
  life.on(canvas, "contextlost", () => {
    setGpuLost(true);
    onGpuReset();
  });
  life.on(canvas, "contextrestored", () => {
    setGpuLost(false);
    onGpuReset();
  });
  life.on(document, "visibilitychange", () => {
    if (!document.hidden) onGpuReset();
  });
}

async function leavingTown(task: () => Promise<void>): Promise<void> {
  setHeadingAway(true);
  try {
    await task();
  } finally {
    setHeadingAway(false);
  }
}

function followCampLink(go: (g: Going) => void): void {
  const camped = new URLSearchParams(location.search).get("camp");
  if (camped === null) return;
  setHeadingAway(true);
  const goAsked = (): void => {
    if (!G.home) {
      window.setTimeout(goAsked, 250);
      return;
    }
    go({ to: "camp", of: camped });
    setHeadingAway(false);
  };
  goAsked();
}

/** The page asked for by Critters' own address opens on it, once the member is in town. */
function followCrittersLink(sprites: Sprites): void {
  if (!askedFor(location.href)) return;
  const life = scope();
  const open = (): void => {
    if (G.home) openCritters(sprites);
    else life.after(250, open);
  };
  open();
}

export async function boot(opening?: CallOpening): Promise<void> {
  readMirrors();
  await fontsReady();
  const pageLife = scope();
  const pause = (): Promise<void> => yieldTask(pageLife);
  await pause();
  const sprites = await makeSpritesSliced(pause);
  await pause();

  const canvas = must(document.querySelector<HTMLCanvasElement>("#view"), "canvas");
  const ctx = must(canvas.getContext("2d"), "2d context");
  watchGpuReset(pageLife, canvas);
  let wordPx = 2;

  // The camera's aim last frame, as worked out and as followed: a still aim is followed to its nearest world
  // pixel, so the camera comes to rest on one.
  const aimed = { tx: Number.NaN, ty: Number.NaN, gx: Number.NaN, gy: Number.NaN };

  function aim(snap: boolean, dt = 0): void {
    const k = G.view.dpr / G.view.z;
    const vw = G.view.w;
    const vh = G.view.h;
    let fw = vw;
    let fh = vh;
    const box = covered();
    if (box) {
      if (box.under) fh = Math.max(40, box.top * k);
      else fw = Math.max(40, box.left * k);
    }
    const on = scene();
    const at = on.focus();
    const { left = 0, w, top, bottom } = on.bounds;
    let tx = at.x - fw / 2;
    let ty = at.y - fh / 2;
    tx = vw > w + (vw - fw) ? left + (w - vw) / 2 : clamp(tx, left, left + w - fw);
    ty = fh > bottom - top ? top + (bottom - top - fh) / 2 : clamp(ty, top, bottom - fh);
    const jump = snap || !Number.isFinite(aimed.gx) || !Number.isFinite(aimed.gy);
    const gx = jump || tx === aimed.tx ? Math.round(tx) : tx;
    const gy = jump || ty === aimed.ty ? Math.round(ty) : ty;
    if (jump) {
      G.cam.x = gx;
      G.cam.y = gy;
    } else if (dt > 0) {
      G.cam.x = follow(G.cam.x, aimed.gx, gx, dt, G.view.z);
      G.cam.y = follow(G.cam.y, aimed.gy, gy, dt, G.view.z);
    } else return;
    aimed.tx = tx;
    aimed.ty = ty;
    aimed.gx = gx;
    aimed.gy = gy;
  }

  let needResize = false;

  function resize(): void {
    if (screen.at === "inside") {
      needResize = true;
      return;
    }
    needResize = false;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(window.innerWidth * dpr));
    const ch = Math.max(1, Math.round(window.innerHeight * dpr));
    canvas.width = cw;
    canvas.height = ch;
    const asked = Math.floor(Number(new URLSearchParams(location.search).get("zoom")));
    const z = asked > 0 ? asked : Math.max(1, Math.floor(Math.min(cw / 160, ch / 176)));
    G.view = { w: Math.ceil(cw / z), h: Math.ceil(ch / z), z, dpr };
    wordPx = Math.max(1, Math.round(unit() * dpr * (dpr >= 2 ? 0.75 : 1)));
    dirtyCovered();
    scene().resize(G.view.w, G.view.h);
    aim(true);
  }

  let screen: Stood = { at: "playing", place: "town" };
  hooks.accolade = (text) => {
    if (screen.at === "inside" && screen.game === "works" && screen.visit.state() === "inside")
      screen.visit.accolade(text);
    else hooks.feed(text, "gold");
  };
  let heldStill = false;
  let asked = 0;

  const stage: Stage = {
    mayAct: () => G.home && mayAct(screen),
    now: () => screen,
    goInside(game, at, toward) {
      if (!stage.mayAct()) return false;
      const visit = goIn(doorFor(GAMES[game], toward), {
        ready() {
          move(next(screen, { kind: "ready" }));
        },
        news(text, tone) {
          hooks.feed(text, tone);
        },
        back(onTo) {
          move(next(screen, { kind: "back" }));
          if (onTo !== undefined) go({ to: "camp", of: onTo });
        },
      });
      move(next(screen, { kind: "door", game, door: at, visit }));
      return true;
    },
    snap() {
      aim(true);
    },
  };

  const menu = startSettings(scope(), () => letGo());
  initHud(menu.gear());
  const art = makeCampArt(sprites);
  nameMembers(art);
  const town = await makeTown(sprites, art, stage, pause);
  await pause();
  const campUi = makeCampUi(art);
  const camp = makeCamp(sprites, art, stage, town.backdrop, campUi);
  campUi.bind(camp);
  const grove = makeGrove(sprites, art, stage);
  const scenes: Readonly<Record<Place, Scene>> = { town, camp, grove };
  const scene = (): Scene => scenes[placeOf(screen)];

  function move(now: Stood): void {
    const was = screen;
    if (now === was) return;
    screen = now;
    G.where = placeOf(now);
    G.dark = darkOf(now);
    if (now.at === "dusk" && was.at !== "dusk") setOff(now);
    if (was.at === "dusk" && now.at !== "dusk") swap(was);
    const game = inGame(now);
    if (game !== inGame(was)) hush(game);
    const at = game ? null : placeOf(now);
    guild.here(at, at === "camp" ? whoseCamp() : null);
    if (game !== inGame(was)) here();
    onStage(at);
    canvas.hidden = now.at === "inside" && !GAMES[now.game].threshold;
    if (now.at === "inside" && was.at !== "inside") {
      keys.clear();
      press.letGo();
      now.visit.arrived(toPage(now.door.x, now.door.y));
    }
    if (now.at === "opening" && was.at !== "opening") {
      if (needResize) resize();
      scene().cameBack(now.game);
      loop.wake();
    }
  }

  function setOff(off: Extract<Stood, { at: "dusk" }>): void {
    press.newPlace();
    tipOff(TIP);
    const p = G.player;
    const way = scenes[off.from].wayOut(off.to.place);
    if (p) walkAlong(p, way);
  }

  function swap(off: Extract<Stood, { at: "dusk" }>): void {
    keys.clear();
    closePanel();
    closeCard();
    clearFx();
    show.prompt = null;
    show.promptT = 0;
    show.hover = null;
    show.pointed = null;
    show.dest = null;
    scenes[off.from].putAway();
    scenes[off.to.place].putOn(off.to, off.from);
    scene().resize(G.view.w, G.view.h);
    aim(true);
  }

  function walkOff(to: Bound): boolean {
    const was = screen;
    move(next(screen, { kind: "walk", to }));
    return screen !== was;
  }

  function go(g: Going): void {
    const n = ++asked;
    const latest = (): boolean => n === asked;
    if (!G.home) return;
    switch (g.to) {
      case "game":
        if (stage.mayAct() && placeOf(screen) === "town") town.goIn(g.game, g.toward);
        return;
      case "town":
        walkOff({ place: "town" });
        return;
      case "grove":
        if (!takesWalk(screen)) return;
        guideAway();
        closePanel();
        closeCard();
        void leavingTown(async () => {
          const trouble = await grove.open();
          if (trouble === "signedout" || trouble === "unreadable") troubleCard(trouble);
          else if (trouble) hooks.feed("The Grove could not be opened. Try again in a moment.", "coral");
          else if (latest()) walkOff({ place: "grove" });
        });
        return;
      case "camp": {
        guideAway();
        if (g.of === undefined || g.of === member()?.id) {
          if (placeOf(screen) === "camp" && visiting() === null) closePanel();
          else walkOff({ place: "camp", of: null });
          return;
        }
        if (!takesWalk(screen)) return;
        const { of, name } = g;
        void leavingTown(async () => {
          const opened = await openCamp(of, name);
          if (typeof opened === "string") troubleCard(opened);
          else if (!latest() || !walkOff({ place: "camp", of: opened })) opened.play.close();
        });
      }
    }
  }
  hooks.go = go;

  const keys = listenKeys(scope(), {
    away: () => screen.at === "inside" || menu.isOpen || collectionOpen() || crittersOpen(),
    mayAct: () => stage.mayAct(),
    talkOpen,
    openChat,
    closeChat,
    scene,
    settings: () => {
      menu.open();
    },
  });
  let mouse: Pt | null = null;
  const TIP = {};
  const letGo = (): void => {
    keys.clear();
    press.letGo();
  };
  pageLife.on(window, "blur", letGo);
  pageLife.on(document, "pointerdown", unlock, { capture: true });

  function showTip(h: Hover, pinned = false): void {
    const box = pageBox(h);
    if (h.ref) {
      if (pinned) pickCard(h.ref, box.x, box.y, box.w, box.h);
      else point(h.ref, box.x, box.y, box.w, box.h);
      return;
    }
    if (h.tip) tipAt(box, h.tip[0], h.tip[1], TIP, { pin: pinned });
  }

  const press = worldPress(scope(), canvas, {
    down(x, y, finger) {
      tipOff(TIP);
      const at = toWorld(x, y);
      return scene().tap(at.x, at.y, finger);
    },
    drag: (x, y) => scene().drag(toWorld(x, y)),
    release: (x, y) => scene().release(toWorld(x, y), document.elementFromPoint(x, y)),
    cancel: () => scene().cancel(),
    asked(x, y) {
      const h = scene().point(toWorld(x, y));
      if (h) showTip(h, true);
    },
    cleared() {
      scene().point(null);
    },
  });
  let worldDown = false;
  pageLife.on(window, "pointerdown", (e) => (worldDown = e.target === canvas), { capture: true });
  pageLife.on(
    window,
    "click",
    (e) => {
      if (worldDown && e.detail > 0 && e.target !== canvas) {
        e.preventDefault();
        e.stopPropagation();
      }
      worldDown = false;
    },
    { capture: true },
  );
  pageLife.on(canvas, "pointerleave", () => {
    mouse = null;
  });
  pageLife.on(canvas, "pointermove", (e) => {
    mouse = e.pointerType === "mouse" ? { x: e.clientX, y: e.clientY } : null;
  });
  pageLife.on(window, "resize", resize);

  function steering(): Steer {
    const dx = (TOWN_KEYS.isDown(keys, "right") ? 1 : 0) - (TOWN_KEYS.isDown(keys, "left") ? 1 : 0);
    const dy = (TOWN_KEYS.isDown(keys, "down") ? 1 : 0) - (TOWN_KEYS.isDown(keys, "up") ? 1 : 0);
    const toward = press.toward();
    return { dx, dy, toward: toward ? toWorld(toward.x, toward.y) : null };
  }

  const resting = dwell<Hover>({
    ms: REST,
    show: (h) => {
      showTip(h);
    },
    follow: (h) => {
      tipTo(pageBox(h), TIP);
    },
    hide: () => {
      tipOff(TIP);
    },
  });

  function pointing(): void {
    const h = mouse ? scene().point(toWorld(mouse.x, mouse.y)) : null;
    if (!mouse) scene().point(null);
    canvas.style.cursor = h ? "pointer" : "default";
    const box = h ? pageBox(h) : null;
    point(h?.ref ?? null, box?.x ?? 0, box?.y ?? 0, box?.w ?? 0, box?.h ?? 0);
    resting(h?.tip && !h.ref ? h : null, performance.now());
  }

  function tick(dt: number, now = leafNow()): void {
    G.now = now;
    const on = scene();
    on.step(dt, steering());
    const p = G.player;
    move(next(screen, { kind: "tick", dt, near: !p || walkLeft(p) <= on.nightFrom }));
  }

  let small: HTMLCanvasElement | null = null;
  let watcher: ((t: number) => void) | null = null;

  function draw(): void {
    const on = scene();
    small = on.draw();
    showPicture(ctx, small);
    if ((screen.at !== "closing" && screen.at !== "inside") || !GAMES[screen.game].threshold) on.words(ctx, wordPx);
    if (screen.at !== "closing" && screen.at !== "inside" && screen.at !== "opening") return;
    const { x, y } = canvasAt(screen.door.x, screen.door.y);
    const far = Math.hypot(Math.max(x, canvas.width - x), Math.max(y, canvas.height - y));
    drawIris(ctx, x, y, irisRadius(screen, far, G.view.z), G.view.z);
  }

  function frame(_now: number, step: number): void {
    const behindGame = screen.at === "inside" && (canvas.hidden || screen.visit.state() !== "knocking");
    if (behindGame || collectionOpen() || crittersOpen()) {
      loop.stop();
      return;
    }
    const dt = heldStill ? 0 : step;
    if (dt > 0) tick(dt);
    aim(false, dt);
    pointing();
    tickHud(dt);
    stepAbout(dt);
    draw();
    watcher?.(_now);
  }
  const loop = paced(scope(), frame);
  onCollectionShut(() => loop.wake());
  onCrittersShut(() => loop.wake());

  resize();
  followCampLink(go);
  followCrittersLink(sprites);
  town.arrive();
  guild.stay(kept().stay);
  onTown((differs) => {
    if (differs) guild.stay(kept().stay);
  });
  guild.here("town");
  onStage("town");
  keepTold({
    home: () => G.home,
    inCamp: () => screen.at !== "dusk" && placeOf(screen) === "camp",
    inGame: () => inGame(screen) || placeOf(screen) === "grove",
    cursor: () => guild.told(),
  });
  loop.wake();
  if (opening) {
    const check = () => {
      if (small === null || (!stage.mayAct() && !document.querySelector("#arrival:not([hidden]) button")))
        pageLife.frame(check);
      else opening.finish("open");
    };
    pageLife.frame(() => {
      if (small !== null) opening.mark("picture");
      pageLife.frame(check);
    });
  }

  lookFromOutside({
    town,
    camp,
    grove,
    tick,
    draw,
    step(dt) {
      tick(dt);
      aim(false, dt);
    },
    watch(fn) {
      watcher = fn;
    },
    small: () => small,
    snap: () => {
      aim(true);
    },
    stood: () => screen,
    hold: (on) => {
      heldStill = on;
    },
    tap(x, y) {
      scene().tap(x, y, false);
      scene().release({ x, y }, null);
    },
    go,
    critters: () => openCritters(sprites),
  });
}
