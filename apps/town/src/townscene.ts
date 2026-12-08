import { keepText, keptText } from "@sequoia-leaf/kit/keep.ts";
import { member } from "@sequoia-leaf/kit/live.ts";
import { bake, type Body, type Look, paintSkin } from "@sequoia-leaf/kit/skin.ts";
import { clamp, type Ctx, dist, must, pick, type Pt } from "@sequoia-leaf/kit/util.ts";
import { FOLK, folk, KEEPER } from "@sequoia-leaf/town/folk.ts";
import { BOX_FULL, roomInBox } from "@sequoia-leaf/town/mail.ts";
import { BOUNDS, KEEPERS, piece, place, TOWN, TRAIL } from "@sequoia-leaf/town/map/map.ts";
import type { PlaceId } from "@sequoia-leaf/town/map/rows.ts";

import { initAbout } from "./aboutui.ts";
import {
  face,
  freeSeat,
  goToSeat,
  hop,
  makeActor,
  makeFolk,
  placeFolk,
  rouse,
  say,
  seatFree,
  stepActor,
  stepFolk,
  stop,
  walkAlong,
  walkTo,
  wayTo,
} from "./actors.ts";
import { stood, stoodAt } from "./apart.ts";
import type { CampArt } from "./campart.ts";
import { cameByGate, hasGate } from "./countrygate.ts";
import { makeApart } from "./crowd.ts";
import { doorwayOf, inGateway } from "./doorways.ts";
import { makeSceneBuffers } from "./draw-helpers.ts";
import { drawPicture, drawWords, type Picture, sizeBuffers } from "./draw.ts";
import { beginEvents, stepEvents } from "./events.ts";
import { whenOutsideDoor } from "./faces.ts";
import { initFolkArt } from "./folkart.ts";
import { updateFx } from "./fx.ts";
import { type Actor, after, changed, G, hooks, SEATS, show } from "./game.ts";
import { type GameId, isGame, type Toward, worksWaiting } from "./games.ts";
import { gpuCanvas } from "./gpu.ts";
import { GROUND, NEAR, paintBackdrop, paintGroundSliced, paintNear, SKYLINE } from "./ground.ts";
import { closeGuide, flushWhenPlaying, initGuide, maybeStartGuide } from "./guide.ts";
import { guild } from "./guild.ts";
import { closeCard, closePanel, refreshFace, setFace, setHammer, showCard } from "./hud.ts";
import { ask, mine, town as kept } from "./leaf.ts";
import { compose, notLinked } from "./letter.ts";
import { inTownLine } from "./news.ts";
import {
  aboutLine,
  knownRanks,
  leafNow,
  livePlayers,
  meetLive,
  othersInTown,
  putAway,
  roomNow,
  stepPlayers,
  stirred,
  touched,
} from "./players.ts";
import { type TownHandles, townHandles } from "./review.ts";
import { placeOf } from "./screen.ts";
import { drawSkyLights } from "./skylight.ts";
import type { Sprites } from "./sprites.ts";
import type { Scene, Stage } from "./stage.ts";
import { makeTouch } from "./touch.ts";
import { crabAt, lightTable, openDoor, props, stepTown, thingName, touchThing, twinkleAll } from "./town.ts";
import { allLights, buildTownSliced, crabsStanding, drawGlows, drawStrings, drawWater } from "./townart.ts";
import { fadeAt, makeTownDoors, walkBack, walkThrough } from "./towndoors.ts";
import { initUI, openPanel, showArrival, townDock } from "./ui.ts";
import { isVisitor, stepVisitors, worksTools } from "./visitors.ts";

const WORKS = piece("works");
const FIRE = piece("fire");

const THRESHOLD = WORKS.y + 1;
const STROLL = 64;
const STEP_IN = 15;

const bodyOf = (look: Look): Body => bake(paintSkin(look));

const CAMERA = { left: BOUNDS.x, w: BOUNDS.w, top: BOUNDS.y - 72, bottom: BOUNDS.y + BOUNDS.h + 24 } as const;
const STOOD = "town.stood.v1";

// In seconds.
export const FOUND_FOR = 3;

function locate(a: Actor): void {
  show.found = { a, until: G.t + FOUND_FOR, glide: null };
}

function inView(p: Pt, focus: Pt): boolean {
  const { w: vw, h: vh } = G.view;
  const { left, w, top, bottom } = CAMERA;
  const x = vw > w ? left + (w - vw) / 2 : clamp(focus.x - vw / 2, left, left + w - vw);
  const y = vh > bottom - top ? top + (bottom - top - vh) / 2 : clamp(focus.y - vh / 2, top, bottom - vh);
  return p.x > x + 10 && p.x < x + vw - 10 && p.y > y + 16 && p.y < y + vh - 28;
}

function finishArrival(view: ReturnType<typeof kept>, showLetter: boolean, player: Actor): void {
  void (async () => {
    await ask({ do: "welcome", cursor: guild.told() });
    if (view.arrival.mail.length > 0 && !roomInBox(mine().letters)) hooks.feed(BOX_FULL, "coral");
  })();
  G.home = true;
  beginEvents();
  twinkleAll();
  const returning = showLetter ? "You are home." : "Back again.";
  const greet = view.arrival.first ? "Welcome to Guild Town. Mind the crabs." : returning;
  let tries = 0;
  const tellHowMany = (): void => {
    if (othersInTown() === null && tries++ < 12) return after(0.5, tellHowMany);
    hooks.feed(`${greet} ${inTownLine(othersInTown() ?? 0)}`, "leaf");
  };
  tellHowMany();
  const nearest = G.folk
    .filter((a) => !a.away && a.doing !== "asleep")
    .toSorted((a, b) => dist(a.x, a.y, player.x, player.y) - dist(b.x, b.y, player.x, player.y))
    .slice(0, 2);
  nearest.forEach((a, i) => {
    after(0.5 + i * 0.6, () => {
      if (!a.seat && !a.moving && a.lift === 0) face(a, player.x, player.y);
      hop(a);
      say(a, pick(a.folk?.t.greets ?? ["hi!"], Math.random()), 2.4);
    });
  });
  changed();
  after(showLetter ? 0.45 : 0, () => void maybeStartGuide(view, player.id));
}

function openProfile(): void {
  if (G.panel === "profile") closePanel();
  else openPanel("profile");
}

export interface Town extends Scene {
  arrive(): void;
  readonly backdrop: { sky: HTMLCanvasElement; near: HTMLCanvasElement };
  goIn(id: GameId, toward?: Toward): void;
  readonly handles: TownHandles;
}

function townPicture(
  painted: { sky: HTMLCanvasElement; ground: HTMLCanvasElement; near: HTMLCanvasElement },
  bufs: Pick<ReturnType<typeof makeSceneBuffers>, "others" | "people">,
): Picture {
  return {
    sky: painted.sky,
    skyAt: { x: SKYLINE.worldX, y: SKYLINE.worldY - SKYLINE.horizon },
    ground: painted.ground,
    groundAt: { x: GROUND.x, y: GROUND.y },
    near: painted.near,
    nearAt: { x: NEAR.x, y: NEAR.y },
    props,
    others: bufs.others,
    people: bufs.people,
    lights: allLights,
    beyond: drawSkyLights,
    under: drawWater,
    over: drawStrings,
    glows: drawGlows,
  };
}

export async function makeTown(
  sprites: Sprites,
  campArt: CampArt,
  stage: Stage,
  pause: () => Promise<void>,
): Promise<Town> {
  G.now = leafNow();
  hooks.deeds = () => guild.deeds();
  guild.followRoom({ room: roomNow, ranks: knownRanks, stirred });
  const ground = await paintGroundSliced(pause);
  await pause();
  await buildTownSliced(sprites, must(ground.getContext("2d"), "ground"), pause);
  await pause();
  const sky = paintBackdrop();
  await pause();
  const near = paintNear(hasGate() ? piece("country-gate") : null);
  gpuCanvas(ground);
  gpuCanvas(sky);
  gpuCanvas(near);
  await pause();
  const standing = crabsStanding();

  const me = guild.me();
  const player = makeActor(me, bodyOf(me.look), TRAIL.out.x, TRAIL.out.y, true);
  player.id = member()?.id ?? "";
  player.alpha = 0;
  G.player = player;
  await pause();
  initFolkArt(campArt);
  const cinfy = makeFolk(folk("cinfy"), KEEPERS.counter.x, KEEPERS.counter.y);
  placeFolk(cinfy);
  G.cinfy = cinfy;
  const bufs = makeSceneBuffers(standing, player, cinfy, livePlayers, worksTools);
  const pic = townPicture({ sky, ground, near }, bufs);
  G.folk = FOLK.filter((t) => t.job !== "counter" && t.job !== "calls").map((t) => {
    const a = makeFolk(t, FIRE.x, FIRE.y);
    placeFolk(a);
    return a;
  });

  const skin = new Image();
  skin.addEventListener("load", () => {
    whenOutsideDoor(() => {
      try {
        player.body = bake(skin);
        refreshFace();
      } catch {}
    });
  });
  skin.src = me.skin;

  initUI(sprites, campArt);
  initGuide(() => stage.now().at === "playing");
  setFace(openProfile);

  initAbout(locate);

  let door: { readonly game: GameId; readonly phase: "walking" | "in" | "out" } | null = null;
  let jumped = false;
  function putAt(x: number, y: number): void {
    player.x = x;
    player.y = y;
    jumped = true;
  }

  function doorTo(next: typeof door): void {
    const was = door;
    door = next;
    const stepping = (d: typeof door): boolean => d !== null && d.game === "works" && d.phase !== "walking";
    player.speed = stepping(next) ? STEP_IN : STROLL;
    if (stepping(next) !== stepping(was)) openDoor(stepping(next));
  }

  function halt(): void {
    stop(player);
    doorTo(null);
    show.dest = null;
  }

  function visit(id: PlaceId): void {
    openPanel(id);
    const pl = place(id);
    if (G.near === id) {
      if (!player.seat) player.dir = pl.face;
      return;
    }
    halt();
    walkTo(player, pl.stand, () => {
      player.dir = pl.face;
    });
  }
  hooks.visit = visit;

  function through(id: GameId, toward?: Toward): void {
    if (!stage.goInside(id, doorwayOf(id), toward)) {
      doorTo(null);
      return;
    }
    doorTo({ game: id, phase: "in" });
    show.dest = null;
    closePanel();
    closeCard();
    closeGuide(true);
    const walk = walkThrough(id, THRESHOLD);
    if (walk === null) lightTable(true);
    else {
      player.dir = walk.dir;
      walkAlong(player, [walk.to]);
    }
  }

  function comeOut(id: "works" | "country", snap = false): void {
    const walk = walkBack(id, THRESHOLD);
    putAt(walk.from.x, walk.from.y);
    player.dir = walk.dir;
    walkAlong(player, [walk.to]);
    if (snap) stage.snap();
  }

  function goIn(id: GameId, toward?: Toward): void {
    if (!G.home || door?.phase === "in") return;
    closeGuide(true);
    if (id === "table") {
      if (player.seat?.at === "table") {
        through(id);
        return;
      }
      const seat =
        SEATS.find((s) => s.at === "table" && seatFree(s, player) && s.yours) ??
        SEATS.find((s) => s.at === "table" && seatFree(s, player));
      if (seat) {
        halt();
        doorTo({ game: id, phase: "walking" });
        goToSeat(
          player,
          seat,
          () => freeSeat(player, "table"),
          () => {
            through(id);
          },
        );
        return;
      }
    }
    const pl = place(id);
    halt();
    doorTo({ game: id, phase: "walking" });
    walkTo(player, id === "country" && inGateway(player) ? { x: player.x, y: player.y } : pl.stand, () => {
      player.dir = pl.face;
      through(id, toward);
    });
  }

  function meet(who: Actor): void {
    if (who.dozing !== null) {
      showCard(who);
      return;
    }
    if (meetLive(who)) return;
    hop(who);
    if (isVisitor(who)) {
      if (!who.seat && !who.moving) face(who, player.x, player.y);
      showCard(who, aboutLine(who));
      return;
    }
    const t = who.folk?.t;
    if (who === cinfy) say(who, pick(KEEPER.taps, Math.random()));
    else if (t) {
      rouse(who);
      if (!who.seat && who.lift === 0) face(who, player.x, player.y);
      say(who, pick(t.greets, Math.random()), 2);
    }
    showCard(who);
  }

  const awake = (): boolean => stage.mayAct();

  addEventListener("pagehide", () => {
    const now = stage.now();
    const here = placeOf(now) === "town" && (now.at === "playing" || now.at === "dawn");
    keepText(STOOD, here ? stood(player, Date.now()) : null, "tab");
  });

  const everyone = (): Actor[] => [player, ...G.visitors, ...livePlayers()];
  const standApart = makeApart(TOWN, () => pic.people());

  const doors = makeTownDoors(goIn);

  const touch = makeTouch({
    ground: TOWN,
    doors: () => doors,
    people: () => pic.people(),
    greet: meet,
    own(x, y) {
      const crab = crabAt(x, y);
      if (crab) return touchThing(thingName("crab", crab.n));
      if (!touchThing(thingName("water", x, y))) return touchThing(thingName("lights", x, y));
      const pond = doors.find((d) => d.id === "pond");
      if (pond) touch.go(pond);
      return true;
    },
    ownAt(x, y) {
      const crab = crabAt(x, y);
      return crab ? { id: `crab:${crab.n}`, box: { x: crab.x - 6, y: crab.y - 8, w: 12, h: 9 }, tip: null } : null;
    },
    props: () => props,
    touch: (p, x, y) => void touchThing(thingName(p.kind, x, y)),
    sky: (x, y) => touchThing(thingName("sky", x, y)),
    awake,
    halt,
  });

  function cameFromCamp(): void {
    halt();
    putAt(TRAIL.out.x, TRAIL.out.y);
    player.dir = 0;
    player.alpha = 0;
    player.say = "";
    walkTo(player, TRAIL.back, () => {
      player.dir = 0;
    });
    townDock();
    setFace(openProfile);
    setHammer(null);
    const nearest = G.folk
      .filter((a) => !a.away && !a.seat && a.doing !== "asleep" && dist(a.x, a.y, TRAIL.back.x, TRAIL.back.y) < 90)
      .toSorted((a, b) => dist(a.x, a.y, TRAIL.back.x, TRAIL.back.y) - dist(b.x, b.y, TRAIL.back.x, TRAIL.back.y))[0];
    if (nearest)
      after(0.9, () => {
        if (!nearest.moving) face(nearest, player.x, player.y);
        hop(nearest);
        say(nearest, pick(nearest.folk?.t.greets ?? ["hi!"], Math.random()), 2);
      });
  }

  const town: Town = {
    backdrop: { sky: pic.sky, near: pic.near },
    goIn,
    bounds: CAMERA,

    resize(w, h) {
      sizeBuffers(w, h);
    },

    focus() {
      if (door?.phase === "in") return doorwayOf(door.game);
      if (show.guide) return show.guide.at;
      const found = show.found;
      if (found?.glide === true) {
        const there = found.a.seat ?? found.a;
        return { x: there.x, y: there.y - 12 };
      }
      const at = player.seat ?? player;
      return { x: at.x, y: at.y - 12 };
    },

    step(dt, steer) {
      G.t += dt;
      stepActor(player, dt);
      touch.step(dt, steer);
      stepPlayers(player, dt, jumped);
      jumped = false;
      stepActor(cinfy, dt);
      const walkers = bufs.walkers();
      stepVisitors(dt, bufs.awake());
      stepFolk(dt, walkers);
      standApart(dt);
      stepTown(dt, walkers);
      stepEvents();
      const found = show.found;
      if (found && (G.t >= found.until || found.a.away)) show.found = null;
      else if (found && found.glide === null) {
        const at = player.seat ?? player;
        found.glide = !inView(found.a.seat ?? found.a, { x: at.x, y: at.y - 12 });
      }
      if (G.home) guild.step(dt);
      updateFx(dt);

      const fade = door === null || door.phase === "walking" ? null : fadeAt(door.game, player.y, THRESHOLD);
      if (fade !== null) player.alpha = fade;
      const out = door?.game === "table" ? player.seat?.at !== "table" : player.path.length === 0;
      if (door?.phase === "out" && out) doorTo(null);
      if (awake() && door === null && player.seat?.at === "table") through("table");
    },

    draw: () => drawPicture(pic),
    words(ctx: Ctx, px: number) {
      drawWords(ctx, px, pic.people());
    },

    tap(x, y, finger) {
      touched();
      return touch.tap(x, y, finger);
    },
    point: touch.point,
    act() {
      if (G.panel && isGame(G.panel)) hooks.go({ to: "game", game: G.panel });
      else touch.act();
    },

    back: () => putAway(),

    key: () => false,
    drag: () => undefined,
    release: () => undefined,
    cancel: () => undefined,

    cameBack(id) {
      doorTo({ game: id, phase: "out" });
      if (id === "table") {
        lightTable(false);
        return;
      }
      comeOut(id);
    },

    wayOut(to) {
      halt();
      closePanel();
      closeCard();
      return to === "camp" ? [...wayTo(player, TRAIL.way), { ...TRAIL.out }] : [];
    },
    nightFrom: 46,
    putAway: () => void closeGuide(true),
    putOn(_to, from) {
      if (from === "camp") cameFromCamp();
      flushWhenPlaying();
    },

    arrive() {
      const view = kept();
      const letter = compose(view.arrival, guild.news(), [notLinked(member()), worksWaiting(view.doors)]);
      const was = stoodAt(keptText(STOOD, "tab"), Date.now());
      if (cameByGate()) comeOut("country", true);
      else if (was && !TOWN.footBlocked(was.x, was.y)) {
        putAt(was.x, was.y);
        player.dir = was.dir;
        stage.snap();
      } else
        after(0.35, () => {
          walkTo(player, TRAIL.in, () => {
            player.dir = 0;
          });
        });
      const begin = (): void => finishArrival(view, letter.show, player);
      if (letter.show) showArrival(letter, begin);
      else {
        document.getElementById("arrival")?.remove();
        begin();
      }
    },

    handles: townHandles({
      player,
      cinfy,
      visit,
      halt,
      putAt,
      walk: (x, y) => {
        touch.walk(x, y);
      },
      snap: () => {
        stage.snap();
      },
      everyone,
    }),
  };
  return town;
}
