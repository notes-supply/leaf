import type { StreetInput } from "@sequoia-leaf/core";
import {
  type Beast,
  beasts,
  type Bench,
  gearName,
  hasLesson,
  isPiece,
  makers,
  patterns,
  type Piece,
  pieces,
  type Product,
  products,
  rankOf,
  ranks,
  type Slot,
  slotOf,
  specimens,
  startingGear,
} from "@sequoia-leaf/core/field.ts";
import { garage } from "@sequoia-leaf/country/city/buggy.ts";
import { apart } from "@sequoia-leaf/country/city/combat.ts";
import { PLACES } from "@sequoia-leaf/country/city/neighbours.ts";
import { hints } from "@sequoia-leaf/country/city/range.ts";
import { trailTo } from "@sequoia-leaf/country/city/walk.ts";
import { type Goal, goal, item, KIND_INFO, RECIPE } from "@sequoia-leaf/factory";
import { link } from "@sequoia-leaf/kit/card.ts";
import { el, keepingFocus, lessMotion, pic } from "@sequoia-leaf/kit/dom.ts";
import { sfx } from "@sequoia-leaf/kit/sound.ts";

import { wardrobe } from "../city/attire.ts";
import { specimen } from "../city/clearing.ts";
import { equipmentIcon } from "../city/equipment.ts";
import { animal, study } from "../city/fauna.ts";
import { streetLink } from "../city/network.ts";
import { city, type PackPage } from "../city/state.ts";
import { S } from "../state.ts";
import { facts } from "./gear-facts.ts";
import { button, slot, yardIcon } from "./parts.ts";
import { itemRef } from "./refs.ts";
import { researchOpen } from "./standing.ts";

const label = (text: string) => el("div", "k-label", { text });
const read = (text: string) => el("p", "k-read", { text });
const hint = (text: string) => el("span", "k-s k-dim", { text });
const name = (text: string) => el("strong", "k-name", { text });
const line = (...nodes: (Node | null | string)[]) => el("div", "k-row k-wrap", {}, ...nodes);
const stack = (...nodes: (Node | null | string)[]) => el("div", "k-col k-tight", {}, ...nodes);
const section = (...nodes: (Node | null | string)[]) => el("div", "k-card goal", {}, ...nodes);
const option = (text: string, go: () => void, active = false) => {
  const b = button((active ? "down blue" : "wood") + " sm", [text], go);
  b.setAttribute("aria-pressed", String(active));
  return b;
};
const slots: readonly [Slot, string][] = [
  ["weapon", "Weapon"],
  ["coat", "Coat"],
  ["boots", "Boots"],
];
const benches: readonly Bench[] = ["garage", "clock", "tailor"];
const catalogue = products.toSorted((a, b) => patterns[a].tier - patterns[b].tier);
const empty = startingGear();
function goods(id: Product) {
  const n = name(patterns[id].name);
  link(n, itemRef(item(gearName(id))));
  return n;
}
export function equipment(
  body: HTMLElement,
  first: PackPage,
  go: (g: Goal, from: HTMLElement) => void,
  close: () => void,
) {
  const walk = city.walk;
  let page = first,
    type: Slot = "weapon";
  let book = wardrobe.worn?.book ?? empty;
  let preview: ReturnType<typeof study> | undefined, avatar: HTMLCanvasElement | undefined;
  let seen = "",
    pose = -1;
  let subject: Beast = beasts.find((b) => b === first) ?? "burr";
  let selected: Piece | undefined;
  let start = S.t;
  if (walk && !walk.conversation && !walk.seat && !walk.car?.driving) walk.input({ kind: "stop" });
  streetLink.refreshGear();

  function choose(to: PackPage) {
    page = to;
    seen = "";
    sfx.tap();
    draw();
    body.scrollTop = 0;
  }
  function travel(title: string, input: StreetInput, about?: string) {
    const why = walk?.floor ? "Go downstairs first" : walk?.car?.driving ? "Park first" : undefined;
    const b = button("wood", [stack(name(title), about ? hint(about) : null)], () => {
      if (why) return;
      close();
      city.route(input);
    });
    b.disabled = !!why;
    return b;
  }
  function known(id: Product) {
    return S.home.open.done[goal(gearName(id))] === 1;
  }
  function research(id: Product) {
    const d = goal(gearName(id));
    const b = button(
      "wood sm",
      [yardIcon("research"), known(id) ? "Known" : S.home.line.includes(d) ? "In Research" : "Research"],
      (from) => go(d, from),
    );
    if (!researchOpen() || patterns[id].tier > S.home.open.tier) {
      b.disabled = true;
      b.textContent = patterns[id].tier > S.home.open.tier ? "Tier " + patterns[id].tier : "Finish Ingots";
    }
    return b;
  }
  function wardrobePage() {
    const worn = book.outfit[type];
    const piecesHere = book.made.filter((p) => slotOf(p) === type);
    const id = selected && piecesHere.includes(selected) ? selected : isPiece(worn) ? worn : undefined;
    const model = city.paint?.mannequin(wardrobe.worn?.hat ?? null, book.outfit, 0);
    avatar = model ? pic(model, 2) : undefined;
    const equipped = stack(
      ...slots.map(([key, title]) => {
        const current = book.outfit[key];
        return line(
          hint(title),
          isPiece(current)
            ? goods(current)
            : name(key === "weapon" ? "Bare hands" : key === "coat" ? "Shirt" : "Shoes"),
        );
      }),
    );
    body.append(
      section(
        line(avatar ?? yardIcon("equipment", 2), equipped),
        hint(
          (ranks[rankOf(book)]?.title ?? "Rambler") +
            " · " +
            Object.values(book.samples).reduce((a, b) => a + b, 0) +
            " hunts",
        ),
      ),
    );
    body.append(
      line(
        ...slots.map(([key, title]) =>
          option(
            title,
            () => {
              type = key;
              selected = undefined;
              choose("equipment");
            },
            key === type,
          ),
        ),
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
      const busy = !!(
        walk?.car?.driving ||
        walk?.field?.place !== undefined ||
        walk?.field?.challenge?.kind === "spar"
      );
      wear.disabled = here || busy;
      body.append(
        section(
          line(slot(pic(equipmentIcon(id)), 32), goods(id), wear),
          read(patterns[id].detail),
          line(...facts(id).map((f) => el("span", "k-chip", { text: f.label + " " + f.value }))),
          busy && !here ? hint("Change your gear on foot outside a fight.") : null,
        ),
      );
    } else {
      body.append(
        read(
          "Study a design, choose it on a machine and run the finished item to your depot. Your first one goes straight on.",
        ),
      );
    }
    const choices = catalogue.filter((p): p is Piece => p !== "buggy" && slotOf(p) === type && !book.made.includes(p));
    const available = choices.filter((p) => patterns[p].tier <= S.home.open.tier);
    const upNext = choices.find((p) => patterns[p].tier > S.home.open.tier);
    const designs = [...available, ...(upNext ? [upNext] : [])];
    if (designs.length) body.append(label("From your yard"));
    for (const p of designs) {
      const r = RECIPE[item(gearName(p))];
      const at = r ? KIND_INFO[r.by]?.name : "";
      body.append(
        section(
          line(pic(equipmentIcon(p)), goods(p), research(p)),
          hint(known(p) ? "Choose on a " + at + " and deliver one to the depot." : patterns[p].detail),
        ),
      );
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
    const face = pic(animal(m, 1).c, 2);
    preview = study(m, face);
    const choices = beasts.map((b) =>
      option(
        specimens[b].name,
        () => {
          subject = b;
          choose("trails");
        },
        b === m,
      ),
    );
    body.append(
      line(...choices),
      section(
        line(face, stack(name(info.name), line(pic(specimen(m).c), hint(info.sample + " × " + book.samples[m])))),
        read(hints[m]),
        hint("Dodge just before a hit to recover the stamina you spent."),
      ),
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
        "Red flags allow attacks after the warning. Elsewhere in the wild, both players must accept a duel. You keep everything if you fall.",
      ),
    );
    body.append(label("Take a " + info.sample.toLowerCase() + " to"));
    for (const bench of benches) {
      const helps = products.filter((p) => patterns[p].sample === m && patterns[p].bench === bench);
      if (helps.length)
        body.append(
          travel(
            makers[bench],
            { kind: "track", index: trailTo[bench] },
            helps.map((p) => patterns[p].name).join(" · "),
          ),
        );
    }
  }
  function places() {
    if (walk?.car) body.append(travel("My buggy", { kind: "track", index: trailTo.car }, "Parked"));
    for (const g of walk?.gates ?? []) body.append(travel(g.name, { kind: "gate", index: g.site }, "Yard gate"));
    body.append(label("Guild City"), travel("West Gate", { kind: "track", index: trailTo.city }));
    for (const bench of benches)
      body.append(
        travel(
          makers[bench],
          { kind: "track", index: trailTo[bench] },
          bench === "garage" ? "Weapons and buggies" : bench === "clock" ? "Clockwork" : "Clothing and boots",
        ),
      );
    for (const key of ["inn", "kitchen"] as const)
      body.append(
        travel(
          PLACES[key].name,
          { kind: "track", index: trailTo[key] },
          PLACES[key].host + (key === "inn" ? " · Rest" : " · Supper"),
        ),
      );
    if (!walk?.car)
      body.append(
        section(
          line(goods("buggy"), research("buggy")),
          hint("Deliver one to your depot. Pick a paint at " + garage + "."),
        ),
      );
  }
  function samples(bench: Bench) {
    body.append(
      label(makers[bench]),
      read("Show me what you found. I can start these drawings for you. You keep the sample."),
    );
    const ordered = beasts.toSorted((a, b) => Number(!!book.samples[b]) - Number(!!book.samples[a]));
    for (const b of ordered) {
      const designs = catalogue.filter((p) => patterns[p].bench === bench && patterns[p].sample === b);
      const first = designs[0];
      if (!first) continue;
      const sent = hasLesson(book.notes ?? 0, first);
      const learned = el("span", "k-chip lit", { text: "In Research" });
      const action = book.samples[b]
        ? button("sm", ["Show sample"], () => walk?.input({ kind: "lesson", index: beasts.indexOf(b) }))
        : button("wood sm", ["Find"], () => {
            subject = b;
            choose("trails");
          });
      body.append(
        section(
          line(pic(specimen(b).c), name(specimens[b].sample + " × " + book.samples[b]), sent ? learned : action),
          line(...designs.map(goods)),
          hint(
            sent
              ? "Sketches sent. They count when each design reaches the front of the line."
              : "A head start on each design.",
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
        line(
          option("Gear", () => choose("equipment"), page === "equipment"),
          option("Hunts", () => choose("trails"), isTrails),
          option("Places", () => choose("places"), page === "places"),
          ...(walk?.conversation?.bench
            ? [option("Samples", () => choose(walk.conversation?.bench ?? "equipment"), !!bench)]
            : []),
        ),
      );
      if (bench) samples(bench);
      else if (isTrails) trails();
      else if (page === "places") places();
      else wardrobePage();
    });
    body.scrollTop = top;
  }
  return () => {
    book = wardrobe.worn?.book ?? walk?.book ?? empty;
    const key = [
      page,
      book.made.join(),
      Object.values(book.outfit).join(),
      book.notes,
      Object.values(book.samples).join(),
      walk?.conversation?.bench,
      walk?.gates.length,
      streetLink.places.length,
      S.home.done.length,
      S.home.line.join(),
      S.home.open.tier,
    ].join("/");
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
