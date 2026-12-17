import { approach } from "@sequoia-leaf/country/city/range.ts";
import { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { el } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { heard, note, sfx, tone } from "@sequoia-leaf/kit/sound.ts";

import {
  frameAt,
  framedPoint,
  frameZoom,
  furthestStep,
  inset,
  keepView,
  look,
  pan,
  restAt,
  restsShown,
  zoom,
  zoomSteps,
} from "../camera.ts";
import { walkingSign } from "../country-behind.ts";
import { S, toPage, toYard } from "../state.ts";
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

/** The frame still opens on time on a slow connection. Home always works, even while the country loads. */
export function cityDoor(life: Scope, fromTown: boolean, choosing: boolean, leave: () => void) {
  const home = choosing ? "Choose a yard" : "My yard";
  let waiting: HTMLElement | null = null;
  const cancel = () => {
    waiting?.remove();
    waiting = null;
    city.waiting = false;
    document.body.classList.remove("city-arrival");
  };
  if (fromTown) {
    city.waiting = true;
    document.body.classList.add("city-arrival");
    waiting = el(
      "div",
      "city-walk city-wait",
      {},
      el("div", "", {}, "Guild City"),
      el("button", "city-home", { text: home, onclick: cancel }),
    );
    document.body.append(waiting);
  }
  life.hold(cancel);
  function open(returnHome?: () => void, gate?: number, held?: ReadonlySet<string>) {
    if (!city.streets || city.walk || S.world.inside) return;
    const visit = life.child();
    const feet = city.paint?.feet;
    const walk: Walk = (city.walk = new Walk(city.streets, {
      step: () => (feet ? feet.step(walk) : sfx.step()),
      pullUp() {},
      bump: () => sfx.knock(),
      aside() {},
    }));
    streetLink.enter(walk, gate);
    const listen = foley(walk);
    let room = walk.room;
    let talking = walk.conversation;
    let heardChime = false;
    let seated = false;
    let driving = false,
      bumps = 0,
      lastImpact = 0;
    const back = keepView();
    document.body.classList.add("walking");
    const street = () => {
      const k = S.view.dpr / S.view.z;
      const at = walk.focus(S.view.w, S.view.h);
      return {
        x: at.x - place.x * 16 + ((inset.left - inset.right) * k) / 2,
        y: at.y - place.y * 16 + ((inset.top - inset.bottom) * k) / 2,
      };
    };
    let streetZoom = fit(Math.max(16, Math.min(innerWidth / 26, innerHeight / 17, 36)));
    // Hold on the yard until Leaf places the visitor on this side of the
    // gate. The default lobby arrival can be miles away.
    let leaving = gate !== undefined;
    if (!leaving) frameAt(streetZoom, street());
    let zoomBy = 0;
    let chosenZoom = false;
    let beforeFight: number | undefined;
    let beforeMap = streetZoom;
    const mapScale = () => {
      const { x, y } = walk.streets.size;
      return fit(Math.min((innerWidth - 40) / x, (innerHeight - 80) / y), 0);
    };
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
    const refresh = controls(visit, document.body, walk, {
      home,
      held,
      byGate: (range) => atGate(range)?.name,
      throughGate,
      goHome: () => {
        visit.close();
        if (!choosing) returnHome?.();
      },
      out: () => {
        visit.close();
        leave();
      },
      overview: (show, keep) => {
        if (show) beforeMap = zoomSteps();
        zoomBy = 0;
        if (!keep) frameAt(show ? mapScale() : beforeMap, street());
      },
      pan,
      far: () => S.view.z / S.view.dpr < 0.75,
      tap: (x, y) => {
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
      hint: (x, y) => {
        const yard = sign(x, y);
        return yard
          ? atGate()?.site === yard.id
            ? "Through my gate"
            : "Walk to " + yard.name
          : (city.paint?.hint(walk, x, y) ?? "");
      },
      at: (u, v) => {
        const { x, y } = framedPoint(u * innerWidth, v * innerHeight);
        const p = toYard(x, y);
        return { x: p.x + place.x * 16, y: p.y + place.y * 16 };
      },
      zoom: (by, x, y) => {
        if (walk.map) zoom(by, x ?? innerWidth / 2, y ?? innerHeight / 2);
        else {
          if (!walk.room) {
            chosenZoom = true;
            beforeFight = undefined;
          }
          zoomBy += by;
        }
      },
    });
    city.end = () => visit.close();
    city.tick = (dt) => {
      if (S.inInterior) return;
      if (leaving) {
        if (walk.connecting) return refresh(dt);
        leaving = false;
        frameAt(streetZoom, street());
      }
      if (zoomBy) {
        const target = Math.max(furthestStep(), Math.min(restAt(0).closest, zoomSteps() + zoomBy));
        if (target !== zoomSteps()) frameAt(target, street());
        zoomBy = 0;
      }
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
      // Bring the action closer on narrow screens until the player sets
      // their own scale. The atlas and rooms keep their separate framing.
      if (!walk.map && !chosenZoom && !room) {
        const fighting = walk.field?.place !== undefined || walk.field?.challenge?.kind === "spar";
        if (fighting && beforeFight === undefined && !walk.room) {
          const closer = fit(Math.min(24, innerWidth / 15, innerHeight / 14));
          beforeFight = zoomSteps();
          if (closer > beforeFight) frameZoom(closer, 0.3);
        } else if (!fighting && beforeFight !== undefined) {
          frameZoom(beforeFight, 0.3);
          beforeFight = undefined;
        }
      }
      if (walk.room !== room) {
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
      if (!walk.map) {
        const p = street();
        look(p.x, p.y, true);
      }
      refresh(dt);
    };
    city.tick(0);
    visit.hold(() => {
      city.dismiss?.();
      streetLink.leave();
      if (feet) feet.dust.bits.length = 0;
      city.walk = null;
      city.tick = () => {};
      city.end = () => {};
      document.body.classList.remove("walking");
      back();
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
