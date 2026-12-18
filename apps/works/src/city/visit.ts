import { approach } from "@sequoia-leaf/country/city/range.ts";
import { Walk } from "@sequoia-leaf/country/city/walk.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { heard, note, sfx, tone } from "@sequoia-leaf/kit/sound.ts";

import {
  cameraHooks,
  frameAt,
  framedPoint,
  frameZoom,
  furthestStep,
  holdView,
  restAt,
  restsShown,
  zoomSteps,
} from "../camera.ts";
import { walkingSign } from "../country-behind.ts";
import { relative } from "../figure/you.ts";
import { S, toPage, toYard } from "../state.ts";
import { refreshHud } from "../ui/hud.ts";
import { place } from "../view/camera.ts";
import { city } from "./capital.ts";
import { controls } from "./controls.ts";
import { foley } from "./field-sound.ts";
import { streetLink } from "./network.ts";

const fit = (want: number, minimum = 16) => {
  const stops = restsShown();
  const far = furthestStep();
  const first = Math.max(
    0,
    stops.findIndex((px) => px >= minimum),
  );
  return (
    far +
    Math.max(
      first,
      stops.findLastIndex((px) => px <= want),
    )
  );
};

/** Town uncovers the first picture of the street, or the yard if the map couldn't open. */
export function cityDoor(life: Scope, fromTown: boolean) {
  city.waiting = fromTown;
  const cancel = () => {
    city.waiting = false;
  };
  life.hold(cancel);
  function open(gate?: number) {
    if (!city.streets || city.walk || S.world.inside) return;
    const visit = life.child();
    city.homeZoom = restAt(zoomSteps()).scale >= 8 ? zoomSteps() : 0;
    const feet = city.paint?.feet;
    const site = gate === undefined ? undefined : city.streets.site(gate);
    const landing = site && approach(city.streets, site);
    const walk: Walk = (city.walk = new Walk(
      city.streets,
      {
        step: () => (feet ? feet.step(walk) : sfx.step()),
        pullUp() {},
        bump: () => sfx.knock(),
        aside() {},
      },
      landing ? { x: landing.x / 16, y: landing.y / 16 } : undefined,
    ));
    streetLink.enter(walk, gate);
    const listen = foley(walk);
    let room = walk.room;
    let talking = walk.conversation;
    let heardChime = false;
    let seated = false;
    let driving = false,
      bumps = 0,
      lastImpact = 0;
    document.body.classList.add("on-foot");
    const words = document.querySelector<HTMLCanvasElement>("#words");
    if (words) words.getContext("2d")?.clearRect(0, 0, words.width, words.height);
    refreshHud();
    cameraHooks.remeasure();
    const street = () => relative(walk.focus(S.view.w, S.view.h));
    // Crossing a gate keeps the camera at the same zoom and on the same road.
    let streetZoom = landing ? zoomSteps() : fit(Math.max(16, Math.min(innerWidth / 26, innerHeight / 17, 36)));
    if (!landing) frameAt(streetZoom, street());
    const indoor = (b: { w: number; h: number }) =>
      fit(Math.min((innerWidth - 44) / (b.w + 1), (innerHeight - 126) / (b.h + 2), 64));
    visit.on(window, "resize", () => {
      if (walk.room) frameAt(indoor(walk.room), street());
    });
    const atGate = (range = 33) =>
      !walk.room && !walk.car?.driving && !walk.connecting
        ? walk.gates.find((g) => Math.hypot(g.x - walk.body.x, g.y - walk.body.y) < range)
        : undefined;
    const throughGate = () => {
      const here = atGate();
      if (!here) return;
      visit.close();
      city.enterGate(here.site);
      sfx.knock();
    };
    const sign = (x: number, y: number) =>
      !walk.map && !walk.room && !walk.conversation && !walk.car?.driving ? walkingSign(x, y) : undefined;
    const world = (u: number, v: number) => {
      const { x, y } = framedPoint(u, v);
      const p = toYard(x, y);
      return { x: p.x + place.x * 16, y: p.y + place.y * 16 };
    };
    const actions = (city.controls = controls(visit, document.body, walk, {
      byGate: (range) => atGate(range)?.name,
      throughGate,
      pause: () => {
        if (!walk.conversation && !walk.seat) walk.input({ kind: "stop" });
      },
      tap: (u, v) => {
        const { x, y } = world(u, v);
        holdView(false);
        const yard = sign(x, y);
        if (!yard) return city.paint?.tap(walk, x, y);
        if (atGate()?.site === yard.id) return throughGate();
        if (walk.gates.some((g) => g.site === yard.id)) return walk.input({ kind: "gate", index: yard.id });
        const gate = approach(walk.streets, yard);
        if (gate) walk.input({ kind: "tap", x: gate.x, y: gate.y });
      },
      project: (p) => toPage(p.x - place.x * 16, p.y - place.y * 16),
      model: (gear, pose) => city.paint?.mannequin(walk, gear, pose),
      portrait: (who) => city.paint?.portrait(walk, who),
      hint: (u, v) => {
        const { x, y } = world(u, v);
        const yard = sign(x, y);
        return yard
          ? atGate()?.site === yard.id
            ? "Through my gate"
            : "Walk to " + yard.name
          : (city.paint?.hint(walk, x, y) ?? "");
      },
    }));
    city.end = () => visit.close();
    city.tick = (dt) => {
      if (S.inInterior) return;
      streetLink.frame(dt);
      if (!walk.connecting) walk.step(dt);
      feet?.tick(walk, dt);
      listen();
      if (driving !== !!walk.car?.driving) {
        driving = !!walk.car?.driving;
        if (!walk.connecting) {
          sfx.knock();
          if (driving && heard("kit.knocks")) {
            tone(74, 0.2, { type: "triangle", vol: 0.085, slide: 1.75 });
            tone(122, 0.32, { type: "triangle", vol: 0.065, slide: 0.58, at: 0.15 });
          }
        }
      }
      lastImpact -= dt;
      if (bumps !== walk.drive.bumps) {
        bumps = walk.drive.bumps;
        if (lastImpact <= 0) {
          sfx.knock();
          lastImpact = 0.35;
        }
      }
      if (seated !== !!walk.seat) {
        seated = !!walk.seat;
        if (seated) sfx.rustle();
      }
      if (talking !== walk.conversation) {
        talking = walk.conversation;
        if (talking?.echo) {
          if (talking.replies) sfx.bell();
          else if (heard("kit.notes"))
            for (const [i, n] of (walk.visit.tune ? [0, 7, 3, 0] : [0, 7, 3]).entries())
              tone(note(n), 0.88, { vol: 0.045, type: "sine", at: i * 0.4 });
        } else if (talking?.object) sfx.paper();
        else if (talking) sfx.talk(162 + (talking.who.charCodeAt(0) % 11) * 19, talking.text.length / 8);
      }
      if (walk.visit.tune && !heardChime) {
        heardChime = true;
        if (heard("kit.notes"))
          for (const [i, n] of [0, 7, 3, 0].entries()) tone(note(n), 0.86, { vol: 0.065, type: "sine", at: i * 0.32 });
      }
      if (walk.room !== room) {
        holdView(true);
        room = walk.room;
        const b = walk.room;
        if (b) {
          sfx.ding();
          streetZoom = zoomSteps();
          const target = indoor(b);
          if (restAt(streetZoom).scale < 10) frameAt(target, street());
          else frameZoom(target, 0.28);
        } else if (restAt(streetZoom).scale < 10) frameAt(streetZoom, street());
        else frameZoom(streetZoom, 0.27);
      }
      actions.refresh();
    };
    city.tick(0);
    visit.hold(() => {
      city.dismiss?.();
      streetLink.leave();
      if (feet) feet.dust.bits.length = 0;
      city.walk = null;
      city.tick = () => {};
      city.end = () => {};
      city.controls = null;
      document.body.classList.remove("on-foot");
      refreshHud();
      cameraHooks.remeasure();
    });
  }
  return {
    ready: () => {
      const enter = city.waiting;
      cancel();
      city.start = open;
      if (enter) open();
    },
    cancel,
  };
}
