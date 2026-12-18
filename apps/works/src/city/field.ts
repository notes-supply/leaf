import { arms, canMake, fighting, lining, patterns, pieces, specimens, stride } from "@sequoia-leaf/core/field.ts";
import { mechanic } from "@sequoia-leaf/country/city/buggy.ts";
import { type Challenge, type FieldState, reaches, type Tell } from "@sequoia-leaf/country/city/combat.ts";
import { PLACES } from "@sequoia-leaf/country/city/neighbours.ts";
import { near } from "@sequoia-leaf/country/city/range.ts";
import type { Walk } from "@sequoia-leaf/country/city/walk.ts";
import { el, pic } from "@sequoia-leaf/kit/dom.ts";
import type { Scope } from "@sequoia-leaf/kit/scope.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import type { Point } from "@sequoia-leaf/world";

import { equipmentIcon } from "./equipment.ts";
import { journal, type JournalActions } from "./fieldbook.ts";

function text(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value;
}
function show(node: HTMLElement, on: boolean) {
  if (node.hidden === on) node.hidden = !on;
}
function meter(label: string, cls: string) {
  const n = el("span");
  const bar = el("i");
  const node = el("div", "field-meter k-bar " + (cls === "field-life" ? "coral " : "leaf ") + cls, {}, bar, n);
  let progress = -1;
  function update(now: number, max: number) {
    const percent = Math.round((100 * now) / max);
    if (progress !== percent) {
      bar.style.width = percent + "%";
      progress = percent;
    }
    text(n, label + " " + now + " / " + max);
  }
  return { node, update };
}

const live = (f: FieldState | null) => !!f && (f.place !== undefined || f.challenge?.kind === "spar");
const clock = (w: Walk) => (w.clock?.() ?? 0) * 1000;
const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000));
function wait(button: HTMLElement, remaining: number, period: number, short: boolean) {
  const by = short ? 100 : Math.max(0, Math.min(100, Math.ceil((remaining * 25) / period) * 4));
  const style = by + "%";
  if (button.style.getPropertyValue("--wait") !== style) {
    button.style.setProperty("--wait", style);
    button.setAttribute("aria-disabled", String(by > 0));
  }
  return by === 0;
}

/** Leave a beat to react before the beat that returns stamina. A charge
 * lands at the far end of its run. A ring can be safe right in the middle. */
export function dodgeCue(t: Tell | undefined, at: Point, now: number) {
  if (!t || now < t.start || now >= t.end || !reaches(t, at)) return "";
  const left = t.end - now;
  return left < fighting.roll ? "now" : left <= fighting.roll * 2 ? "ready" : "";
}

/** Combat lives under the same fingers as walking. The stick stays down through
 * a dodge. Only a held strike repeats and it never carries into another fight. */
export function fieldControls(
  life: Scope,
  root: HTMLElement,
  links: HTMLElement,
  where: HTMLElement,
  w: Walk,
  actions: JournalActions,
) {
  const book = journal(life, root, w, actions);
  const link = el("button", "k-btn wood field-open", {
    type: "button",
    text: "Field book",
    onclick: () => book.show(),
    "aria-keyshortcuts": "I",
  });
  links.append(link);
  const hp = meter("HP", "field-life"),
    breath = meter("STA", "field-breath");
  const warning = el("div", "field-warning", { "aria-live": "polite" });
  const vitals = el("div", "field-body", {}, hp.node, breath.node);
  const call = el("div", "field-call k-tip", { role: "status" });
  const hands = el("div", "field-hands");
  const after = el("div", "field-return");
  const spar = el("div", "field-spar");
  const strike = el(
    "button",
    "k-btn field-press field-strike",
    { type: "button", "aria-keyshortcuts": "F" },
    el("kbd", "", { text: "F" }),
    "Strike",
  );
  const dodge = el(
    "button",
    "k-btn wood field-press",
    { type: "button", "aria-keyshortcuts": "Shift Space" },
    el("kbd", "", { text: "⇧" }),
    "Dodge",
  );
  hands.append(dodge, strike);
  where.append(warning, vitals);
  root.append(hands, call, spar, after);
  let mx = 0,
    my = 0;
  let down: number | null = null,
    held = false,
    repeat = 0;
  let lastFight: string | undefined,
    lastSpar = "",
    lastCall = -1;
  let gear = w.book;
  let backAt = 0;
  function offerReturn(f: FieldState | null, now: number) {
    if (!f || f.place === undefined || f.self.pvp) return false;
    const m = f.creatures.find((animal) => animal.id === f.place);
    if (!m?.back) return false;
    if (m.back !== backAt) {
      backAt = m.back;
      const piece = pieces.find((p) => patterns[p].needs?.[m.beast] && canMake(w.book, p));
      const maker = piece && patterns[piece].bench;
      const route = (label: string, go: () => void) =>
        el("button", "k-btn wood", {
          type: "button",
          text: label,
          onclick: () => {
            go();
            sfx.tap();
          },
        });
      after.replaceChildren(route("Back to the sign", () => w.input({ kind: "track", index: m.id })));
      if (piece && maker) {
        const name = maker === "garage" ? mechanic : PLACES[maker].host;
        const toMaker = route("Visit " + name + " · " + patterns[piece].name, () => book.visit(piece));
        toMaker.prepend(pic(equipmentIcon(piece)));
        after.prepend(toMaker);
      }
    }
    show(after, now > m.back - fighting.return + 680 && !w.body.going);
    return true;
  }
  const clear = () => {
    held = false;
    down = null;
    repeat = 0;
  };
  const move = (x: number, y: number) => {
    const d = Math.hypot(x, y) || 1;
    mx = x / d;
    my = y / d;
  };
  function attempt(step: boolean) {
    const f = w.field;
    if (!f || !live(f) || w.map || w.conversation || w.connecting || book.open) return;
    const now = clock(w);
    const budget = step ? stride[w.book.outfit.boots].cost : arms[w.book.outfit.weapon].cost;
    if (f.stamina < budget || now < (step ? f.step : f.strike)) return;
    if (f.challenge?.kind === "spar" && now < f.challenge.at) return;
    if (step) w.input({ kind: "dodge", x: mx, y: my });
    else {
      w.input({ kind: "strike", x: 0, y: 0 });
      repeat = now + 165;
    }
  }
  function press(key: string) {
    if (book.open) {
      if (key === "escape" || key === "i" || key === "j") book.close();
      return true;
    }
    if (!live(w.field)) {
      if (key === "i" || key === "j") {
        book.show(key === "j" ? "trails" : undefined);
        return true;
      }
      return false;
    }
    if (w.map || w.conversation) return false;
    if (key === "f") {
      held = true;
      attempt(false);
      return true;
    }
    if (key === "shift" || key === " " || key === "q") {
      attempt(true);
      return true;
    }
    return false;
  }
  life.on(strike, "pointerdown", (e) => {
    if (e.button !== 0 || down !== null) return;
    strike.setPointerCapture(e.pointerId);
    down = e.pointerId;
    attempt(false);
  });
  life.on(strike, "lostpointercapture", (e) => {
    if (down === e.pointerId) down = null;
  });
  life.on(strike, "click", (e) => {
    if (!e.detail) attempt(false);
  });
  life.on(dodge, "pointerdown", (e) => {
    if (!e.button) attempt(true);
  });
  life.on(dodge, "click", (e) => {
    if (!e.detail) attempt(true);
  });
  function invite(q: Challenge | undefined) {
    const k = q ? q.kind + q.tag : "";
    if (k === lastSpar) return;
    lastSpar = k;
    spar.replaceChildren();
    if (!q) return;
    const button = (name: string, index: number) =>
      el("button", "k-btn wood", {
        text: name,
        type: "button",
        onclick: () => {
          w.input({ kind: "challenge", index });
          sfx.tap();
        },
      });
    if (q.kind === "ask") spar.append(button("Offer a duel", q.tag));
    else if (q.kind === "answer") spar.append(button("Accept duel", q.tag), button("Decline", 0));
    else spar.append(button(q.kind === "spar" ? "End duel" : "Withdraw offer", 0));
  }

  function refresh() {
    book.refresh();
    const f = w.field;
    const active = live(f);
    const hidden = !!(w.map || w.conversation || w.connecting || book.open);
    const now = clock(w);
    const clearGround = active && !hidden && offerReturn(f, now);
    if (!clearGround) show(after, false);
    const on = active && !hidden && !clearGround;
    const q = f?.challenge;
    show(link, !!f && !active && !w.connecting);
    show(hands, on);
    show(spar, !!q && !hidden);
    invite(q);
    const fit = w.book.outfit;
    const max = lining[fit.coat].life;
    const recovering = !!f && f.self.life < max;
    show(vitals, on || (!hidden && recovering));
    const key = on && f ? (q?.kind === "spar" ? "s" + q.at : "h" + f.place) : undefined;
    if (lastFight !== key) {
      clear();
      lastFight = key;
    }
    if (gear !== w.book || link.dataset.ready === undefined) {
      gear = w.book;
      link.dataset.ready = String(pieces.some((p) => canMake(gear, p)));
      strike.querySelector("canvas")?.remove();
      strike.prepend(pic(equipmentIcon(fit.weapon)));
    }
    if (f && (on || recovering)) {
      hp.update(f.self.life, max);
      breath.update(f.stamina, 100);
      breath.node.classList.toggle("field-refund", f.self.evaded !== undefined && now - f.self.evaded < 420);
      if (on) {
        const a = arms[fit.weapon],
          b = stride[fit.boots];
        const ready = q?.kind === "spar" ? q.at : 0;
        wait(strike, Math.max(f.strike, ready) - now, a.wind + a.recover, a.cost > f.stamina);
        const canDodge = wait(dodge, Math.max(f.step, ready) - now, b.cooldown, b.cost > f.stamina);
        const tell = canDodge && f.place !== undefined ? f.creatures.find((m) => m.id === f.place)?.tell : undefined;
        const cue = dodgeCue(tell, w.body, now);
        if (dodge.dataset.cue !== cue) dodge.dataset.cue = cue;
        if ((held || down !== null) && now >= repeat && !w.body.going) attempt(false);
      }
    }
    const post = !hidden && !w.room && !w.car?.driving ? near(w.streets.places, w.body, 105) : undefined;
    const area = f?.place === undefined ? post : w.streets.places[f.place];
    let flag = "";
    if (!hidden) {
      if (q?.kind === "spar")
        flag = now < q.at ? "Duel in " + seconds(q.at - now) : "Duel · " + seconds(q.at + fighting.spar - now) + "s";
      else if (area) {
        const m = f?.creatures.find((animal) => animal.id === area.id);
        const t = m?.tell;
        const tell =
          t && now < t.impact
            ? t.shape === "pool"
              ? "Move"
              : t.shape === "charge"
                ? "Charge"
                : t.inner
                  ? "Stay close"
                  : "Ring"
            : "";
        if (area.danger) {
          const at = f?.self.pvp;
          flag = !at ? "Red flags · Open PvP" : now < at ? "Open PvP in " + seconds(at - now) : "Open PvP";
          if (at && tell) flag += " · " + tell;
        } else
          flag =
            specimens[area.beast].name +
            (m?.back ? " · " + seconds(m.back - now) + "s" : !on ? " · Hunt" : tell ? " · " + tell : "");
      }
    }
    if (flag) {
      text(warning, flag);
      warning.classList.toggle("field-red", !!area?.danger);
    }
    show(warning, !!flag);
    const notice = f?.notice;
    show(call, !!notice && !hidden);
    if (notice && lastCall !== notice.at) {
      lastCall = notice.at;
      call.dataset.kind = notice.kind;
      call.replaceChildren(el("span", "", { text: notice.text }));
    }
    return area?.name;
  }
  return {
    book,
    press,
    move,
    release: (k: string) => {
      if (k === "f") held = false;
    },
    clear,
    refresh,
  };
}
