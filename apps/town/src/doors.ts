import { openOutside } from "@sequoia-leaf/kit/call.ts";
import { close as closeCard } from "@sequoia-leaf/kit/card.ts";
import { el, icon } from "@sequoia-leaf/kit/dom.ts";
import { withLaunch } from "@sequoia-leaf/kit/launch.ts";
import { passPurse } from "@sequoia-leaf/kit/live.ts";
import { fromLeaf } from "@sequoia-leaf/kit/purse.ts";
import { fromGame, toGame, type ToTown } from "@sequoia-leaf/kit/shell.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { must, type Pt } from "@sequoia-leaf/kit/util.ts";

import { csfx } from "./campsfx.ts";
import { type Game, READY_WAIT } from "./games.ts";
import type { Tone } from "./guild.ts";

export interface Visit {
  arrived(at: Pt): void;
  accolade(text: string): void;
  leave(): void;
  state(): "knocking" | "inside" | "shut" | "leaving";
}

export interface Asks {
  news(text: string, tone: Tone): void;
  ready(): void;
  back(camp?: string): void;
}

// In milliseconds.
const SAVING = 140;
const OPENING = 460;
const YARD_OPENING = 160;
const CLOSING = 320;

const clip = (r: number, at: Pt): string => `circle(${r}px at ${Math.round(at.x)}px ${Math.round(at.y)}px)`;

function reach(at: Pt): number {
  return Math.ceil(Math.hypot(Math.max(at.x, window.innerWidth - at.x), Math.max(at.y, window.innerHeight - at.y)));
}

function shutDoor(root: HTMLElement): void {
  root.replaceChildren();
  root.hidden = true;
  root.classList.remove("dark");
  window.focus();
}

function heardInside(msg: Exclude<ToTown, { town: "ready" | "leave" | "arriving" }>, asks: Asks): void {
  if (msg.town === "purse") fromLeaf(msg.purse);
  else if (msg.town === "open") void openOutside(msg.url);
  else asks.news(msg.text, msg.tone ?? "gold");
}

export function goIn(game: Game, asks: Asks): Visit {
  closeCard();
  const root = must(document.getElementById("door"), "door");
  const frame = el("iframe", "door-frame", { title: game.name, src: withLaunch(game.url, location.href), inert: true });
  const sign = game.threshold ? null : el("div", "door-sign k-over", { text: "Knocking...", hidden: true });
  root.replaceChildren(frame);
  if (sign) root.append(sign);
  root.hidden = false;
  root.classList.remove("dark");

  let state: ReturnType<Visit["state"]> = "knocking";
  let ready = false;
  let arriving = false;
  let hopeless = false;
  let spot: Pt | null = null;
  let waited = 0;
  function clearWaiting() {
    window.clearTimeout(waited);
    window.clearTimeout(signIn);
  }
  function waitForDoor(limit: number) {
    window.clearTimeout(waited);
    waited = window.setTimeout(shut, limit);
  }
  let signIn = 0;
  let left: Extract<ToTown, { town: "leave" }> = { town: "leave" };

  function open(): void {
    if ((state !== "knocking" && state !== "shut") || !spot || !ready) return;
    state = "inside";
    clearWaiting();
    if (sign) sign.hidden = true;
    root.querySelector(".door-note")?.remove();
    frame.inert = false;
    const at = spot;
    if (game.threshold) root.classList.remove("dark");
    frame.animate([{ clipPath: clip(0, at) }, { clipPath: clip(reach(at), at) }], {
      duration: game.id === "works" ? YARD_OPENING : OPENING,
      easing: "cubic-bezier(0.3, 0, 0.2, 1)",
    });
    frame.focus();
  }

  function shut(): void {
    hopeless = true;
    if (state !== "knocking" || !spot || ready) return;
    state = "shut";
    root.classList.add("dark");
    window.clearTimeout(signIn);
    if (sign) sign.hidden = true;
    sfx.knock();
    const back = el("button", "k-btn wide", { type: "button", onclick: leave }, icon("back"), "Back to town");
    const note = el(
      "div",
      "door-note k-paper k-rise",
      { role: "alertdialog", "aria-label": game.shut[0] },
      el("h2", "k-title big", { text: game.shut[0] }),
      el("p", "", { text: game.shut[1] }),
      back,
    );
    root.append(note);
    back.focus();
  }

  function putAway(): void {
    stop();
    purse.stop();
    shutDoor(root);
    asks.back(left.camp);
  }

  function leave(): void {
    if (state === "leaving") return;
    const was = state;
    state = "leaving";
    clearWaiting();
    toGame(frame, { town: "closing" });
    if (was !== "inside" || !spot) {
      window.setTimeout(putAway, was === "shut" ? 0 : SAVING);
      return;
    }
    const at = spot;
    window.setTimeout(() => {
      csfx.doorShut();
      const shrink = frame.animate([{ clipPath: clip(reach(at), at) }, { clipPath: clip(0, at) }], {
        duration: CLOSING,
        easing: "cubic-bezier(0.6, 0, 0.8, 1)",
        fill: "forwards",
      });
      shrink.addEventListener("finish", putAway);
    }, SAVING);
  }

  const purse = passPurse((word) => {
    toGame(frame, { town: "purse", purse: word });
  });
  const stop = fromGame(frame, (msg) => {
    if (msg.town === "arriving") {
      // The factory has painted, but we are about to step onto its street.
      // Keep the door over Town until the destination itself has a picture.
      if (arriving || state !== "knocking" || ready) return;
      arriving = true;
      waitForDoor(READY_WAIT * 2);
    } else if (msg.town === "ready") {
      ready = true;
      purse.ready();
      if (!spot && game.id === "works") asks.ready();
      else open();
    } else if (msg.town === "leave") {
      left = msg;
      leave();
    } else heardInside(msg, asks);
  });

  void fetch(game.url, { method: "HEAD" }).then((res) => (res.ok ? null : shut()), shut);
  waitForDoor(READY_WAIT);

  return {
    arrived(at) {
      if (spot) return;
      spot = at;
      if (sign) root.classList.add("dark");
      if (ready) open();
      else if (hopeless) shut();
      else
        signIn = window.setTimeout(() => {
          if (state !== "knocking") return;
          if (sign) sign.hidden = false;
          csfx.knockKnock();
        }, 500);
    },
    accolade: (text) => toGame(frame, { town: "accolade", text }),
    leave,
    state: () => state,
  };
}
