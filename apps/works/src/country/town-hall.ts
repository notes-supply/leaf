import { entrance, townHall } from "@sequoia-leaf/core/interiors.ts";
import { FACING } from "@sequoia-leaf/country/figure/figure.ts";
import { dialog } from "@sequoia-leaf/kit/dialog.ts";
import { el, icon, lessMotion } from "@sequoia-leaf/kit/dom.ts";
import { scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { makeCanvas } from "@sequoia-leaf/kit/util.ts";

import { TILE } from "../art/belts.ts";
import { thanksSign } from "../art/thanks-sign.ts";
import { lens } from "../hq/lens.ts";
import { scene } from "../hq/scene.ts";
import { storey } from "../hq/storey.ts";
import { figures } from "../interiors/floor.ts";
import { enter, visit, walker } from "../interiors/visit.ts";
import { S } from "../state.ts";
import { openThanks, type Thanks } from "./thanks.ts";

/** The map stays at the door while you walk around. Only following someone's name moves it. */
export function enterHall(thanks: Thanks, seeYard: (site: number) => void) {
  if (S.inInterior) return;
  const life = scope();
  const hall = townHall();
  const floor = storey({ rooms: [hall] }, 0, 0);
  const art = scene(floor, 37);
  const { c, g } = makeCanvas(1, 1, true);
  const stage = el("div", "ws-stage t-floor", {}, c);
  const leave = el("button", "k-btn wood sm t-leave", { type: "button" }, icon("back"), "Leave");
  const paper = thanksSign();
  const sign = el("button", "t-sign", { type: "button", "aria-label": "Read the sign" }, paper);
  const root = el("div", "hq t-hall", { "aria-modal": "true", tabindex: -1 }, stage, sign, leave);
  enter(life, root);
  const exit = () => life.close();
  life.hold(dialog(root, "Town hall", exit));
  life.on(leave, "click", exit);
  life.hold(() => sfx.close());
  sfx.open();

  const eye = lens(life, stage, c, floor.box, hall.plot);
  eye.frame(hall.plot, "floor");
  function placeSign() {
    // The button is the picture itself. Keep its keyboard and touch target on the wall as the camera moves.
    const w = paper.width / TILE,
      h = paper.height / TILE;
    const b = eye.box({ x: (hall.plot.w - w) / 2, y: -4, w, h });
    Object.assign(sign.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px" });
  }
  placeSign();
  const door = entrance(hall);
  const person = walker(door.x * TILE + 8, door.y * TILE + 10);
  person.way = FACING.up;
  const brush = figures(g);
  const still = lessMotion();
  const reader = life.turns();
  let reading = false;
  function read() {
    if (reading) return;
    reading = true;
    const page = reader(sign);
    page.hold(() => {
      reading = false;
    });
    openThanks(page, root, thanks, (site) => {
      exit();
      seeYard(site);
    });
  }
  life.on(sign, "click", read);
  const camera = visit(life, {
    w: hall.plot.w,
    h: hall.plot.h,
    stage,
    canvas: c,
    focus: hall.plot,
    lens: eye,
    person,
    solid: () => floor.solid,
    canWalk: () => !reading,
    key(key, e) {
      if (key === "enter" && e.target === root) read();
    },
    tap(tile) {
      if (tile.y >= hall.plot.h && tile.y <= hall.plot.h + 1 && Math.abs(tile.x - door.x) <= 1) exit();
      else if (!floor.solid.at(tile.x * TILE + 8, tile.y * TILE + 10)) camera.walk(tile.x, tile.y);
    },
    hover() {},
    moved() {},
    draw(now, dt) {
      const area = eye.viewport(dt);
      art.draw(g, area, still ? 0 : now / 1000, [{ y: person.drawY, draw: () => brush.figure(person) }]);
      if (eye.moved()) placeSign();
    },
  });
}
