import { BELT, NONE, carries } from "@sequoia-leaf/factory";
import { folk } from "@sequoia-leaf/town/folk.ts";
import {
  aboard, COOLANT, CUT, Deck, EAST, gunAt, LOCKER, neighbors, PATCH, PRESS,
  RACK, room, rooms, SHELL, tile, WEST, WHEELS, X, Y,
} from "./deck.ts";

const waves = [
  { wait: 1300, hp: 34, salvo: 230, wound: 7, targets: [
    [CUT], [WHEELS[0]!, tile(16, 9)], [PRESS, tile(21, 9)], [tile(5, 6), tile(12, 6)],
    [tile(8, 4), CUT], [tile(12, 9), WHEELS[1]!],
  ] },
  { wait: 1100, hp: 43, salvo: 190, wound: 9, targets: [
    [tile(6, 9), WHEELS[1]!], [tile(8, 4), tile(3, 9)], [tile(12, 9), tile(5, 6)],
    [tile(9, 9), PRESS], [tile(5, 4), WHEELS[0]!], [tile(6, 9), tile(12, 6)],
    [tile(11, 9), tile(2, 9)],
  ] },
] as const;
const warning = 78;
const maxHull = 115;
type Order = "idle" | "walk" | "patch" | "mend" | "gun" | "carry" | "strip" | "plate";
export type Cue = "patch" | "mend" | "load" | "shot" | "strike" | "warn" | "wreck" | "block" | "done" | "lost" | "order" | "pick";
export type Phase = "drift" | "fight" | "refit" | "won" | "lost";

function hand(name: string, hat: number, at: number, skills: string, repair: number, speed: number, reload: number) {
  return { name, hat, skills, repair, speed, reload, t: at, x: X(at), y: Y(at), fromX: X(at), fromY: Y(at),
    duty: "idle" as Order, target: at, path: [] as number[], effort: 0, progress: 0, load: 0, kit: false,
    moving: false, left: false, working: false, stopped: false, status: "Ready", walk: 0 };
}
export type Hand = ReturnType<typeof hand>;
const roster = () => [
  hand("You", 1, tile(11, 5), "All rounder", 1, 2.8, 39),
  hand(folk("tindra").name, 3, tile(16, 8), "Fast repairs · slow gun", 1.8, 2.5, 54),
  hand(folk("pipwick").name, 4, tile(11, 11), "Fast haul · slow repairs", 0.6, 4.2, 40),
  hand(folk("bramblewick").name, 0, tile(20, 10), "Fast gun · slow haul", 1, 1.85, 29),
];

export const side = (t: number) => t === EAST ? "East" : "West";
const gunSeat = (t: number) => tile(X(t), 10);
const actions = { idle: "Ready", walk: "Walking", gun: "To the gun", carry: "Fetching shells",
  strip: "To the wreck", patch: "Fetching patch", mend: "To the repair", plate: "To the locker" };

export class Watch {
  readonly deck = new Deck();
  readonly hands = roster();
  readonly effects: { at: number; t: number; cue: Cue; wave: number }[] = [];
  now = 0;
  phase: Phase = "drift";
  wave = 0;
  hull = 100;
  deadline: number = waves[0].wait;
  remaining = 0;
  volley = 0;
  shield = -1;
  targets: number[] = [];
  cooldown = 0;
  shots = 0;
  salvaged = false;
  dry = 0;
  sealed = 0;
  blocked = 0;
  note = "";
  until = 0;
  sound: (cue: Cue) => void = () => {};

  constructor() {
    this.deck.hit(CUT, false);
  }

  get enemy() { return waves[this.wave]!; }
  get gun() { return this.wave === 0 ? EAST : WEST; }
  get over() { return this.phase === "lost" || this.phase === "won"; }
  get next() { return Math.max(0, this.deadline - this.now); }
  get gunner() { return this.hands.find(h => h.duty === "gun" && h.target === this.gun && h.working && !h.stopped); }
  get wreck() { return this.wave > 0 && !this.salvaged && !this.over; }
  get pausedMessage() { return this.note && this.now < this.until ? this.note : ""; }

  say(message: string, duration = 34) {
    this.note = message;
    this.until = this.now + duration;
  }

  private cue(cue: Cue, t: number) {
    this.effects.push({ at: this.now, t, cue, wave: this.wave });
    this.sound(cue);
  }

  private route(from: number, to: number, suit: boolean, beside = false) {
    const y = this.deck.yard;
    const queue = [from], prev = new Int16Array(y.kind.length).fill(-1);
    prev[from] = from;
    for (let k = 0; k < queue.length; k++) {
      let i = queue[k]!;
      if (beside ? neighbors[to]?.includes(i) : i === to) {
        const path = [];
        while (i !== from) {
          path.push(i);
          i = prev[i]!;
        }
        return path.reverse();
      }
      for (const n of neighbors[i]!) {
        if (prev[n] !== -1 || n === COOLANT || (!suit && !this.deck.live(n))) continue;
        if (y.kind[n] !== NONE && !carries(y.kind[n]!) && n !== to) continue;
        prev[n] = i;
        queue.push(n);
      }
    }
    return null;
  }

  private goal(h: Hand): [number, boolean] {
    if (h.duty === "carry") return [h.load ? h.target : RACK, true];
    if (h.duty === "gun") return [gunSeat(h.target), false];
    if (h.duty === "strip") return [tile(23, 7), false];
    if (h.duty === "plate") return [LOCKER, true];
    if (h.duty === "patch" && !h.kit && this.deck.patches) return [LOCKER, true];
    return [h.target, h.duty === "patch" || h.duty === "mend"];
  }

  private plan(h: Hand) {
    const [to, beside] = this.goal(h);
    const path = this.route(h.t, to, h.duty === "patch", beside);
    h.path = path ?? [];
    h.stopped = !path;
    h.status = path ? actions[h.duty] : "Path blocked";
    if (path && h.duty === "patch" && h.kit) h.status = "Taking patch";
    if (path && h.duty === "carry" && h.load) h.status = "Hauling " + h.load;
    h.working = false;
    h.progress = h.effort = 0;
  }

  order(h: Hand, duty: Order, t = h.t) {
    if (this.over) return;
    if (h.stopped && !this.deck.live(h.t) && duty !== "patch") return this.say(h.name + " needs air. Seal the breach.");
    if (duty === "gun" || duty === "patch" || duty === "mend" || duty === "strip") {
      const other = this.hands.find(a => a !== h && a.target === t && a.duty === duty);
      if (other) this.idle(other);
    }
    h.target = t;
    h.duty = duty;
    this.plan(h);
    if (duty !== "idle") {
      this.sound("order");
      this.say(h.name + "  /  " + h.status, 20);
    }
  }

  press(h: Hand, t: number) {
    if (!aboard(t) || this.over) return;
    if (this.targets.includes(t) && this.targets.length > 1) {
      this.shield = t;
      this.sound("pick");
      return;
    }
    const fault = this.deck.damage.get(t);
    if (fault) return this.order(h, fault.hole ? "patch" : "mend", t);
    if (gunAt(t)) return this.order(h, "gun", t);
    if (t === RACK) return this.order(h, "carry", this.gun);
    if (t === LOCKER) return this.order(h, "plate", t);
    if (t === COOLANT || (this.deck.yard.kind[t] !== NONE && this.deck.yard.kind[t] !== BELT)) return;
    this.order(h, "walk", t);
  }

  private idle(h: Hand) {
    h.duty = "idle";
    h.target = h.t;
    h.moving = h.working = false;
    h.path = [];
    h.progress = h.effort = 0;
    h.status = h.load ? "Holding " + h.load : "Ready";
  }

  private work(h: Hand, duration: number, words: string, rate = 1) {
    h.working = true;
    h.status = words;
    h.effort += rate;
    h.progress = Math.min(1, h.effort / duration);
    return h.progress >= 1;
  }

  private act(h: Hand) {
    const d = this.deck, t = h.target;
    h.fromX = h.x;
    h.fromY = h.y;
    h.moving = false;
    if (h.duty !== "patch" && !d.live(h.t)) {
      h.stopped = true;
      h.status = "No air";
      return;
    }
    if (h.stopped) {
      if (this.now % 5 === 0) this.plan(h);
      return;
    }
    if (h.duty === "idle") return;
    const n = h.path[0];
    if (n !== undefined) {
      if (!d.live(n) && h.duty !== "patch") return this.plan(h);
      const dx = X(n) - h.x, dy = Y(n) - h.y, dist = Math.hypot(dx, dy);
      const move = Math.min(dist, h.speed / 10);
      h.moving = true;
      h.walk += move;
      if (dx) h.left = dx < 0;
      if (move === dist) {
        h.x = X(n); h.y = Y(n); h.t = n;
        h.path.shift();
      } else {
        h.x += move * dx / dist;
        h.y += move * dy / dist;
      }
      return;
    }
    if (h.duty === "walk") return this.idle(h);
    if (h.duty === "gun") {
      h.working = true;
      h.left = t === WEST;
      h.status = side(t) + " gun" + (d.ammo(t) ? " · ready" : " · dry");
      return;
    }
    if (h.duty === "carry") {
      if (!h.load) {
        if (!d.ammo(RACK)) { h.status = "Awaiting shells"; return; }
        h.load = d.draw(RACK, SHELL, h.hat === 4 ? 3 : 2);
      } else {
        const moved = d.load(t, h.load);
        if (!moved) { h.status = "Holding " + h.load; return; }
        h.load -= moved;
        this.cue("load", t);
        if (h.load) return;
      }
      return this.plan(h);
    }
    if (h.duty === "strip") {
      if (!this.wreck) return this.idle(h);
      if (!this.work(h, 48, "Stripping wreck", h.speed / 2.5)) return;
      this.salvaged = true;
      d.metal += 14;
      this.hull = Math.min(maxHull, this.hull + 16);
      this.say("14 metal recovered. Drag belts west from the magazine.", 65);
      this.cue("done", t);
      return this.idle(h);
    }
    if (h.duty === "plate") {
      if (this.hull >= maxHull) return this.idle(h);
      if (!d.patches) { h.status = "Awaiting patch"; return; }
      if (!this.work(h, 52, "Plating hull", h.repair)) return;
      d.draw(LOCKER, PATCH, 1);
      this.hull = Math.min(maxHull, this.hull + 5);
      this.cue("patch", LOCKER);
      return this.idle(h);
    }
    const fault = d.damage.get(t);
    if (!fault) return this.idle(h);
    if (fault.hole) {
      if (!h.kit && neighbors[LOCKER]!.includes(h.t) && d.patches) {
        h.kit = !!d.draw(LOCKER, PATCH, 1);
        return this.plan(h);
      }
      if (!neighbors[t]!.includes(h.t)) return this.plan(h);
      if (!this.work(h, h.kit ? 55 : 155, h.kit ? "Sealing" : "Slow weld", h.repair)) return;
      h.kit = false;
      fault.hole = false;
      this.sealed++;
      this.hull = Math.min(maxHull, this.hull + 4);
      this.cue("patch", t);
      if (!fault.part) {
        d.damage.delete(t);
        return this.idle(h);
      }
      h.duty = "mend";
      this.plan(h);
      return;
    }
    if (!d.live(t)) { h.status = "Awaiting air"; return; }
    if (!this.work(h, 64, "Mending", h.repair)) return;
    d.mend(t);
    this.cue("mend", t);
    this.idle(h);
  }

  private strike() {
    for (const t of this.targets) {
      if (t === this.shield) {
        this.blocked++;
        this.cue("block", t);
      } else {
        this.hull -= this.enemy.wound;
        this.deck.hit(t);
        this.cue("strike", t);
        this.say(rooms[room(t)] + " hit. Send someone to the breach.", 35);
      }
    }
    this.shield = -1;
    this.targets = [];
    this.deadline += this.enemy.salvo;
    this.volley++;
  }

  private fight() {
    if (this.next === warning) {
      const patterns = this.enemy.targets;
      const i = this.volley < patterns.length ? this.volley : 1 + this.volley % (patterns.length - 1);
      this.targets = [...patterns[i]!];
      this.cue("warn", this.gun);
    }
    if (!this.next) this.strike();
    if (this.cooldown > 0) this.cooldown--;
    if (!this.deck.live(this.gun) || this.cooldown > 0) return;
    if (!this.deck.draw(this.gun, SHELL, 1)) {
      this.dry++;
      return;
    }
    this.shots++;
    this.cue("shot", this.gun);
    this.cooldown = this.gunner?.reload ?? 65;
    if (--this.remaining > 0) return;
    this.cue("wreck", this.gun);
    this.targets = [];
    this.shield = -1;
    if (this.wave === 1) {
      this.phase = "won";
      this.sound("done");
      return;
    }
    this.phase = "refit";
    this.wave++;
    this.deadline = this.now + this.enemy.wait;
    for (const h of this.hands) if (h.duty === "carry" || h.duty === "gun") this.idle(h);
    this.say("Raider down. Select a hand and press the wreck.", 65);
  }

  tick() {
    if (this.over) return;
    this.now++;
    while (this.effects.length && this.now - this.effects[0]!.at > 35) this.effects.shift();
    this.deck.tick();
    for (const h of this.hands) this.act(h);
    for (const f of this.deck.damage.values()) if (f.hole) this.hull -= 0.03;
    if (this.phase !== "fight" && !this.next) {
      this.phase = "fight";
      this.volley = 0;
      this.remaining = this.enemy.hp;
      this.deadline = this.now + 95;
      this.cooldown = 7;
      this.cue("warn", this.gun);
    }
    if (this.phase === "fight") this.fight();
    if (this.hull <= 0) {
      this.hull = 0;
      this.phase = "lost";
      this.sound("lost");
    }
  }
}
