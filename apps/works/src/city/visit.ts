import { approach } from "@sequoia-leaf/country/city/range.ts";
import { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { close as closeCards } from "@sequoia-leaf/kit/card.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { heard, note, sfx, tone } from "@sequoia-leaf/kit/sound.ts";

import {
  cameraHooks,
  frameAt,
  framedPoint,
  frameZoom,
  furthestStep,
  holdView,
  inset,
  onPicture,
  restAt,
  restsShown,
  travellingView,
  zoomSteps,
} from "../camera.ts";
import { walkingSign } from "../country-behind.ts";
import { relative, youAt } from "../figure/you.ts";
import { S, toPage, toYard } from "../state.ts";
import { refreshHud } from "../ui/hud.ts";
import { closePanel } from "../ui/panels.ts";
import { place } from "../view/camera.ts";
import { city } from "./capital.ts";
import { controls } from "./controls.ts";
import { foley } from "./field-sound.ts";
import { streetLink } from "./network.ts";
import { Targets } from "./words.ts";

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
export function cityDoor(life: Scope, canvas: HTMLCanvasElement, fromTown: boolean) {
  const targets = new Targets(life, canvas);
  city.targets = targets;
  life.hold(() => {
    city.targets = null;
  });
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
    const was = landing && youAt();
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
    if (was) walk.body.crossFrom({ x: was.x + place.x * 16, y: was.y + place.y * 16 });
    streetLink.enter(walk, gate);
    const listen = foley(walk);
    let room = walk.room;
    let talking = walk.conversation;
    if (talking) holdView(true);
    let heardChime = false;
    let seated = false;

    document.body.classList.add("on-foot");
    refreshHud();
    cameraHooks.remeasure();
    const street = () => relative(walk.focus(S.view.w, S.view.h));
    // Crossing a gate keeps the camera at the same zoom and on the same road.
    let streetZoom = landing ? zoomSteps() : fit(Math.max(16, Math.min(innerWidth / 26, innerHeight / 17, 36)));
    if (!landing) frameAt(streetZoom, street());
    const indoor = (b: { w: number; h: number }) =>
      fit(
        Math.min(
          (innerWidth - inset.left - inset.right - 12) / (b.w + 0.5),
          (innerHeight - inset.top - inset.bottom - 34) / (b.h + 2),
          64,
        ),
      );
    visit.on(window, "resize", () => {
      if (walk.room && !walk.map && !travellingView()) frameAt(indoor(walk.room), street());
    });
    const atGate = (range?: number) => (!walk.car?.driving ? walk.gateNearby(range) : undefined);
    const throughGate = () => {
      const here = atGate();
      if (!here) return;
      city.enterGate(here.site);
      sfx.knock();
    };
    const sign = (x: number, y: number) =>
      !walk.map && !walk.room && !walk.conversation ? walkingSign(x, y) : undefined;
    const world = (u: number, v: number) => {
      const { x, y } = framedPoint(u, v);
      const p = toYard(x, y);
      return { x: p.x + place.x * 16, y: p.y + place.y * 16 };
    };
    city.controls = controls(targets, walk, {
      byGate: atGate,
      throughGate,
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
      project: (p) => onPicture(toPage(p.x - place.x * 16, p.y - place.y * 16)),
      hint: (u, v) => {
        const { x, y } = world(u, v);
        const yard = sign(x, y);
        return yard
          ? {
              label:
                atGate()?.site === yard.id
                  ? "Through my gate"
                  : (walk.car?.driving ? "Drive to " : "Walk to ") + yard.name,
              at: { x, y: y - 26 },
            }
          : (city.paint?.hint(walk, x, y) ?? null);
      },
    });
    city.end = () => visit.close();
    city.tick = (dt) => {
      if (S.inInterior) return;
      streetLink.frame(dt);
      if (!walk.connecting) walk.step(dt);
      feet?.tick(walk, dt);
      listen();

      if (seated !== !!walk.seat) {
        seated = !!walk.seat;
        if (seated) sfx.rustle();
      }
      if (talking !== walk.conversation) {
        const playing = talking?.work && walk.conversation?.work;
        talking = walk.conversation;
        if (talking?.notes && heard("kit.notes")) {
          for (const [i, n] of talking.notes.entries()) tone(note(n), 0.88, { vol: 0.045, type: "sine", at: i * 0.4 });
        } else if (talking?.object) sfx.paper();
        else if (talking && !playing) sfx.talk(162 + (talking.who.charCodeAt(0) % 11) * 19, talking.text.length / 8);
      }
      if (walk.visit.tune && !heardChime) {
        heardChime = true;
        if (heard("kit.notes"))
          for (const [i, n] of [0, 7, 3, 0].entries()) tone(note(n), 0.86, { vol: 0.065, type: "sine", at: i * 0.32 });
      }
      if (walk.room !== room && !walk.map && !travellingView()) {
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
    };
    city.tick(0);
    visit.hold(() => {
      city.dismiss?.();
      closeCards();
      closePanel();
      streetLink.leave();
      if (feet) feet.dust.bits.length = 0;
      city.walk = null;
      city.tick = () => {};
      city.end = () => {};
      targets.dismiss();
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
