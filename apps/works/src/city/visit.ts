import { el } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { frameAt, inset, keepView, look, restAt, zoomSteps } from "../camera.ts";
import { S, toYard } from "../state.ts";
import { place } from "../view/camera.ts";
import { city } from "./capital.ts";
import { controls } from "./controls.ts";
import { Walk } from "./walk.ts";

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
  function open() {
    if (!city.streets || city.walk || S.world.inside) return;
    const visit = life.child();
    const walk = (city.walk = new Walk(city.streets));
    const back = keepView();
    document.body.classList.add("walking");
    const street = () => {
      const k = S.view.dpr / S.view.z;
      const t = walk.open * walk.open * (3 - 2 * walk.open);
      return {
        x: walk.body.drawX - place.x * 16 + ((inset.left - inset.right) * k) / 2,
        y:
          walk.body.drawY -
          place.y * 16 +
          ((inset.top - inset.bottom) * k) / 2 -
          (1 - t) * Math.min(78, S.view.h * 0.245) -
          t * 18,
      };
    };
    const closest = restAt(0).closest;
    let n = closest;
    const want = Math.max(24, Math.min(innerWidth / 13, innerHeight / 11, 54));
    while (n > -40 && restAt(n).scale > want && restAt(n - 1).scale >= 20) n--;
    frameAt(n, street());
    const refresh = controls(visit, document.body, walk, {
      home,
      goHome: () => visit.close(),
      out: () => {
        visit.close();
        leave();
      },
      at: (u, v) => {
        const p = toYard(u * innerWidth, v * innerHeight);
        return { x: p.x + place.x * 16, y: p.y + place.y * 16 };
      },
      zoom: (by) => {
        const target = Math.min(restAt(0).closest, zoomSteps() + by);
        if (restAt(target).scale >= 16) frameAt(target, street());
      },
    });
    city.tick = (dt) => {
      walk.step(dt);
      const p = street();
      look(p.x, p.y, true);
      refresh();
    };
    city.tick(0);
    visit.hold(() => {
      city.walk = null;
      city.tick = () => {};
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
