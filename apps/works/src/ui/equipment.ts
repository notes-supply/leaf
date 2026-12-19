import type { StreetInput } from "@sequoia-leaf/core";
import { addresses, teacherAt, teacherName } from "@sequoia-leaf/core/places.ts";
import { FINISHES, garage } from "@sequoia-leaf/country/city/buggy.ts";
import { apart } from "@sequoia-leaf/country/city/combat.ts";
import { shopTrail, trailTo } from "@sequoia-leaf/country/city/walk.ts";
import { type Goal, goal, item, KIND_INFO, RECIPE } from "@sequoia-leaf/factory";
import {
  type Beast,
  beasts,
  type Bench,
  benches as faculty,
  canTeach,
  firstBeast,
  firstSlot,
  gearName,
  isPiece,
  lessonKey,
  makers,
  mounts,
  patterns,
  type Piece,
  pieces,
  type Product,
  products,
  rankOf,
  ranks,
  type Slot,
  slotOf,
  slots as positions,
  specimens,
  startingGear,
  teachers,
  vehicles,
} from "@sequoia-leaf/factory/field.ts";
import { link } from "@sequoia-leaf/kit/card.ts";
import { choices as options } from "@sequoia-leaf/kit/choices.ts";
import { el, keepingFocus, lessMotion, pic } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";
import { tip } from "@sequoia-leaf/kit/tip.ts";

import type { Art } from "../art/index.ts";
import { wardrobe } from "../city/attire.ts";
import { sample } from "../city/buggy.ts";
import { specimen } from "../city/clearing.ts";
import { equipmentIcon } from "../city/equipment.ts";
import { animal, study } from "../city/fauna.ts";
import { streetLink } from "../city/network.ts";
import { city, type PackPage } from "../city/state.ts";
import { S } from "../state.ts";
import { facts } from "./gear-facts.ts";
import { button, partsWords, slot, yardIcon } from "./parts.ts";
import { itemRef } from "./refs.ts";
import { researchOpen } from "./standing.ts";
import type { FindMaker } from "./views.ts";

const label = (text: string) => el("div", "k-label", { text });
const read = (text: string) => el("div", "k-read", { text });
const hint = (text: string) => el("span", "k-d", { text });
const name = (text: string) => el("strong", "k-name", { text });
const line = (...nodes: (Node | null | string)[]) => el("div", "k-row k-wrap", {}, ...nodes);
const stack = (...nodes: (Node | null | string)[]) => el("div", "k-col k-tight", {}, ...nodes);
const section = (...nodes: (Node | null | string)[]) => el("div", "k-card goal", {}, ...nodes);
const slots = positions.map((s) => ({ id: s.id, name: s.title }));
const benches = faculty.map((t) => t.id);
const catalogue = products.toSorted((a, b) => patterns[a].tier - patterns[b].tier);
const empty = startingGear();
function goods(id: Product) {
  const n = name(patterns[id].name);
  link(n, itemRef(item(gearName(id))));
  return n;
}
export function equipment(
  art: Art,
  body: HTMLElement,
  first: PackPage,
  go: (g: Goal, from: HTMLElement) => void,
  close: () => void,
  findMaker: FindMaker,
) {
  const walk = city.walk;
  let page = first,
    type: Slot = firstSlot;
  let book = wardrobe.worn?.book ?? empty;
  let preview: ReturnType<typeof study> | undefined, avatar: HTMLCanvasElement | undefined;
  let seen = "",
    pose = -1;
  let subject: Beast = beasts.find((b) => b === first) ?? firstBeast;
  let selected: Piece | undefined;
  let start = S.t;
  if (walk && !walk.conversation && !walk.seat && !walk.car?.driving) walk.input({ kind: "stop" });
  streetLink.refreshGear();

  function choose(to: PackPage) {
    page = to;
    sfx.tap();
    seen = stamp();
    draw();
    body.scrollTop = 0;
  }
  function travel(title: string, input: StreetInput, about?: string) {
    const b = button("wood", [title], () => {
      close();
      city.route(input);
    });
    return stack(line(b), about ? hint(about) : null);
  }
  function known(id: Product) {
    return S.home.open.done[goal(gearName(id))] === 1;
  }
  function research(id: Product, compact = false) {
    if (!compact && known(id)) {
      const find = findMaker(item(gearName(id)));
      if (find) return find;
    }
    const d = goal(gearName(id));
    const status = known(id) ? "Known" : S.home.line.includes(d) ? "In Research" : "Research";
    const b = button("wood sm", compact ? [yardIcon("research")] : [yardIcon("research"), status], (from) =>
      go(d, from),
    );
    if (compact) {
      const title = status + " · " + patterns[id].name;
      b.setAttribute("aria-label", title);
      tip(b, title);
    }
    if (!researchOpen() || patterns[id].tier > S.home.open.tier) {
      b.disabled = true;
      b.textContent = patterns[id].tier > S.home.open.tier ? "Tier " + patterns[id].tier : "Finish Ingots";
    }
    return b;
  }
  function drawingHint(id: Product) {
    const product = item(gearName(id));
    const r = RECIPE[product];
    return known(id) && r
      ? KIND_INFO[r.by]?.name + " · " + partsWords(product) + ". Send one to the depot."
      : patterns[id].detail;
  }
  function ratings(id: Product) {
    return line(...facts(id).map((f) => el("span", "k-chip", { text: f.label + " " + f.value })));
  }
  function rides() {
    const out = walk?.car ?? streetLink.parked;
    for (const id of vehicles) {
      const car = out?.model === id ? out : null;
      const paint = car?.paint ?? streetLink.keys.find((k) => k.model === id)?.paint;
      const ready = (S.home.depot[item(gearName(id))] ?? 0) > 0;
      const bench = patterns[id].bench;
      const drawing = !paint && !ready;
      const status = car?.driving ? "Driving" : car ? "Parked" : paint ? garage : "At the depot";
      const photo = pic(sample(paint ?? FINISHES[0], id));
      body.append(
        section(
          line(photo, stack(goods(id), drawing ? null : hint(paint ? paint + " · " + status : status))),
          ratings(id),
          drawing ? hint(drawingHint(id)) : paint ? null : hint("Pick your paint at " + garage + "."),
          car?.driving
            ? hint("Choose a stop in Places or steer to take over.")
            : car
              ? travel("Get in", { kind: "track", index: trailTo.car })
              : drawing
                ? line(research(id))
                : travel("Visit " + teacherName(bench), { kind: "track", index: trailTo[bench] }),
        ),
      );
    }
  }
  function wardrobePage() {
    const worn = book.outfit[type];
    const piecesHere = book.made.filter((p) => slotOf(p) === type);
    const id = selected && piecesHere.includes(selected) ? selected : isPiece(worn) ? worn : undefined;
    const model = city.paint?.mannequin(wardrobe.worn?.hat ?? null, book.outfit, 0);
    avatar = model ? pic(model) : undefined;
    const count = Object.values(book.samples).reduce((a, b) => a + b, 0);
    const wearing = slots.flatMap(({ id: slot }) => {
      const current = book.outfit[slot];
      return isPiece(current) ? [current] : [];
    });
    const rank = ranks[rankOf(book)]?.title ?? ranks[0].title;
    body.append(
      section(
        line(
          avatar ?? yardIcon("equipment", 2),
          stack(name(rank), hint(count + (count === 1 ? " hunt" : " hunts"))),
          ...wearing.map((p) => {
            const b = button("wood sm", [pic(equipmentIcon(p))], () => {
              type = slotOf(p);
              selected = p;
              choose("equipment");
            });
            b.setAttribute("aria-label", patterns[p].name);
            return b;
          }),
        ),
        options<Slot>(slots, {
          kind: "radio",
          name: "Equipment slot",
          chosen: type,
          look: "sm",
          row: "fit-tabs",
          choose: (key) => {
            type = key;
            selected = undefined;
            choose("equipment");
          },
        }).el,
      ),
    );
    if (id) {
      if (piecesHere.length > 1)
        body.append(
          line(
            ...piecesHere.map((p) => {
              const pick = button("wood sm", [slot(pic(equipmentIcon(p)), 30)], () => {
                selected = p;
                choose("equipment");
              });
              pick.setAttribute("aria-label", patterns[p].name);
              pick.setAttribute("aria-pressed", String(id === p));
              pick.classList.toggle("down", id === p);
              return pick;
            }),
          ),
        );
      const here = book.outfit[type] === id;
      const wear = button("sm", [here ? "Equipped" : "Equip"], () => streetLink.equip(pieces.indexOf(id)));
      const busy = walk?.car?.driving || walk?.field?.place !== undefined || walk?.field?.challenge?.kind === "spar";
      wear.disabled = here || busy;
      body.append(
        section(
          line(slot(pic(equipmentIcon(id)), 32), goods(id), wear),
          read(patterns[id].detail),
          ratings(id),
          busy && !here ? hint("Change your gear on foot outside a fight.") : null,
        ),
      );
    } else {
      body.append(
        line(
          name(mounts[type].label),
          hint("Pick a design below. Make one in your yard and send it to the depot to equip it."),
        ),
      );
    }
    const choices = catalogue.filter((p): p is Piece => isPiece(p) && slotOf(p) === type && !book.made.includes(p));
    const available = choices.filter((p) => patterns[p].tier <= S.home.open.tier);
    const upNext = choices.find((p) => patterns[p].tier > S.home.open.tier);
    const designs = [...available, ...(upNext ? [upNext] : [])];
    if (designs.length) body.append(label("From your yard"));
    for (const p of designs) {
      body.append(section(line(pic(equipmentIcon(p)), goods(p), research(p)), hint(drawingHint(p))));
    }
  }
  function trails() {
    const m = subject,
      info = specimens[m];
    const list = walk?.streets.places ?? streetLink.places;
    const routes = list
      .filter((p) => p.beast === m)
      .toSorted(
        (a, b) =>
          Number(a.danger) - Number(b.danger) || (walk ? apart(a.post, walk.body) - apart(b.post, walk.body) : 0),
      );
    const face = pic(animal(m, 1).c);
    preview = study(m, face);
    const choices = beasts.map((b) => {
      const pick = button(b === m ? "down blue sm" : "wood sm", [pic(specimen(b).c)], () => {
        subject = b;
        choose("trails");
      });
      pick.setAttribute("aria-label", specimens[b].name);
      pick.setAttribute("aria-pressed", String(b === m));
      return pick;
    });
    body.append(
      line(...choices),
      section(line(face, stack(name(info.name), hint(info.sample + " × " + book.samples[m]))), read(specimens[m].hint)),
    );
    for (const p of routes)
      body.append(
        travel(
          p.name,
          { kind: "track", index: p.id },
          (p.danger ? "Red flags · Open PvP" : "Hunt together") +
            (walk ? " · " + Math.round(apart(p.post, walk.body) / 16) + " tiles" : ""),
        ),
      );
    body.append(
      hint(
        "Red flags mark open PvP after a warning. Elsewhere in the wild, duels need both players’ consent. You keep your gear and goods.",
      ),
    );
    body.append(label("Show the " + info.sample.toLowerCase() + " to"));
    for (const bench of benches) {
      const helps = products.filter((p) => patterns[p].sample === m && canTeach(bench, p));
      if (helps.length)
        body.append(
          travel(
            "Visit " + teacherName(bench),
            { kind: "track", index: trailTo[bench] },
            makers[bench] + " · " + helps.map((p) => patterns[p].name).join(" · "),
          ),
        );
    }
  }
  function places() {
    if (walk?.car?.driving) body.append(hint("Choose a stop. Steer to take over, or park to get out."));
    else if (walk?.car)
      body.append(travel(patterns[walk.car.model].name, { kind: "track", index: trailTo.car }, "Parked"));
    if (walk?.gates.length)
      body.append(label("Your gates"), line(...walk.gates.map((g) => travel(g.name, { kind: "gate", index: g.site }))));
    body.append(label("Guild City"), travel("West Gate", { kind: "track", index: trailTo.city }));
    for (const bench of benches)
      body.append(
        travel(
          "Visit " + teacherName(bench),
          { kind: "track", index: trailTo[bench] },
          makers[bench] + " · " + teachers[bench].subject,
        ),
      );
    for (const shop of addresses)
      if (!teacherAt(shop.id))
        body.append(
          travel(
            shop.name,
            { kind: "track", index: shopTrail(shop.id) },
            shop.host + (shop.guide ? " · " + shop.guide.service : ""),
          ),
        );
  }
  function sketches(bench: Bench) {
    body.append(label(makers[bench]));
    const sent = (b: Beast) => book.notes?.includes(lessonKey(bench, b));
    const ordered = beasts.toSorted(
      (a, b) => Number(!!sent(b)) - Number(!!sent(a)) || Number(!!book.samples[b]) - Number(!!book.samples[a]),
    );
    for (const b of ordered) {
      const designs = catalogue.filter((p) => canTeach(bench, p) && patterns[p].sample === b);
      if (!designs.length) continue;
      const learned = sent(b);
      const action = learned
        ? el("span", "k-chip lit", { text: "Sketches sent" })
        : book.samples[b]
          ? null
          : button("wood sm", ["Find"], () => {
              subject = b;
              choose("trails");
            });
      body.append(
        section(
          line(pic(specimen(b).c), name(specimens[b].sample + " × " + book.samples[b]), action),
          learned
            ? hint("Open a drawing to see how much the sketch counts for.")
            : book.samples[b]
              ? hint("Show this to " + teacherName(bench) + " at the counter.")
              : null,
          ...designs.map((p) =>
            line(pic(art.item(item(gearName(p)))), el("span", "k-grow", {}, goods(p)), research(p, true)),
          ),
        ),
      );
    }
  }
  function draw() {
    const bench = benches.find((b) => page === b);
    const isTrails = page === "trails" || beasts.some((b) => page === b);
    start = S.t;
    preview = undefined;
    avatar = undefined;
    pose = -1;
    const top = body.scrollTop;
    keepingFocus(body, () => {
      body.replaceChildren(
        options<PackPage>(
          [
            { id: "equipment", name: "Gear" },
            { id: "rides", name: "Rides" },
            { id: "trails", name: "Hunts" },
            { id: "places", name: "Places" },
            ...(walk?.conversation?.bench ? [{ id: walk.conversation.bench, name: "Sketches" }] : []),
          ],
          {
            kind: "tabs",
            name: "Equipment",
            chosen: isTrails ? "trails" : page,
            look: "sm",
            row: "fit-tabs",
            choose,
          },
        ).el,
      );
      if (bench) sketches(bench);
      else if (isTrails) trails();
      else if (page === "places") places();
      else if (page === "rides") rides();
      else wardrobePage();
    });
    body.scrollTop = top;
  }
  function stamp() {
    return [
      page,
      type,
      subject,
      selected,
      book.made.join(),
      Object.values(book.outfit).join(),
      book.notes,
      Object.values(book.samples).join(),
      walk?.conversation?.bench,
      walk?.gates.length,
      streetLink.keys.length,
      streetLink.parked?.model,
      streetLink.parked?.driving,
      ...vehicles.map((v) => S.home.depot[item(gearName(v))]),
      streetLink.places.length,
      S.home.done.length,
      S.home.line.join(),
      S.home.open.tier,
    ].join("/");
  }
  return () => {
    book = wardrobe.worn?.book ?? walk?.book ?? empty;
    const key = stamp();
    if (key !== seen) {
      seen = key;
      draw();
    }
    const elapsed = (S.t - start) * 1000;
    preview?.(elapsed, lessMotion());
    if (!avatar || lessMotion()) return;
    const next = elapsed % 2700 > 2120 ? 3 : 0;
    if (next === pose) return;
    pose = next;
    const c = city.paint?.mannequin(wardrobe.worn?.hat ?? null, book.outfit, pose);
    const g = avatar.getContext("2d");
    if (c && g) {
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(c, 0, 0);
    }
  };
}
