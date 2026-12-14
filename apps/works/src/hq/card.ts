/** The same hover, pin, sheet and dismissal as a machine. Callers give us
 * the footprint in the building. Only the lens converts that to the page. */
import { DECOR, type Decor, FITTINGS, type Rect } from "@sequoia-leaf/core/interiors.ts";
import {
  canvasCard,
  close,
  type Description,
  moveCard,
  pick,
  pinnedBeside,
  point,
  register,
  type Spot,
  watch,
} from "@sequoia-leaf/kit/card.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";

import { hud } from "../ui/card.ts";
import { coverVersion } from "../ui/covers.ts";
import { toolSlot } from "../ui/dock.ts";
import { icon as sample } from "./furniture.ts";

export function fittingFace(kind: Decor): Description {
  const { name, w, h } = FITTINGS[kind];
  return { name, icon: sample(kind), tag: w + " × " + h };
}

export function fittingSlot(kind: Decor, choose: () => void, caption?: Node) {
  const art = sample(kind);
  art.className = "hq-piece";
  return toolSlot(FITTINGS[kind].name, art, choose, {
    ref: "furniture:" + kind,
    ...(caption ? { caption } : { selected: false }),
  });
}

interface Target {
  id: string;
  rect: Rect;
  describe: () => Description | null;
}

export function roomCards(life: Scope, box: (r: Rect) => Spot, unpin: () => void) {
  let hover: Target | null = null,
    pinned: Target | null = null;
  let version = -1;
  register("furniture", (id) => {
    const kind = DECOR.find((k) => k === id);
    if (!kind) return null;
    const info = FITTINGS[kind];
    const action = info.use?.join(" · ") ?? (info.flat ? "Fits under furniture." : "");
    return { ...fittingFace(kind), ...(action && { glance: action }) };
  });
  register("interior", (id) => {
    const target = pinned?.id === id ? pinned : hover;
    return target?.id === id ? target.describe() : null;
  });
  const ref = (target: Target) => "interior:" + target.id;
  life.hold(
    watch((_, key) => {
      if (pinned && key !== ref(pinned)) {
        pinned = null;
        unpin();
      }
    }),
  );
  function clear() {
    hover = null;
    point(null, 0, 0);
    close(canvasCard);
  }
  life.hold(() => {
    clear();
    register("interior", () => null);
  });
  return {
    clear,
    get open() {
      return pinned !== null;
    },
    point(target: Target | null) {
      hover = target;
      if (!target) return point(null, 0, 0);
      const b = box(target.rect);
      point(ref(target), b.x, b.y, b.w, b.h, hud);
    },
    pin(target: Target) {
      const b = box(target.rect);
      pinned = target;
      version = coverVersion();
      const up = pick(ref(target), b.x, b.y, b.w, b.h, hud);
      if (!up) pinned = null;
      return up;
    },
    follow(moved: boolean) {
      if (!pinned || (!moved && version === coverVersion()) || !pinnedBeside(ref(pinned))) return;
      version = coverVersion();
      moveCard(canvasCard, { ...box(pinned.rect), keep: hud });
    },
  };
}
