/** People are picked by name and home, and every order is sent for a PlayerId. */
import { type CompanyKey, type CompanyOrder, type Headquarters } from "@sequoia-leaf/core/interiors.ts";
import { el, icon, pic } from "@sequoia-leaf/kit/dom.ts";
import { faceFor } from "@sequoia-leaf/kit/skin.ts";

import { button } from "../ui/parts.ts";
import { type Neighbour } from "./server.ts";

export interface Directory {
  readonly me: string;
  readonly people: readonly Neighbour[];
  readonly act: (order: CompanyOrder) => void;
  readonly switchCompany: () => void;
  readonly refresh: () => void;
}

export function nameOf(book: Directory, id: string) {
  return book.people.find((p) => p.player === id)?.name ?? (id === book.me ? "You" : "A member");
}

function person(book: Directory, id: string, role: string, ...actions: Node[]) {
  const name = nameOf(book, id);
  const title = el(
    "span",
    "hq-who",
    {},
    el("b", "", {}, name),
    el("small", "", { "data-role": role, "data-employee": id }, role),
  );
  return el("div", "hq-row", {}, pic(faceFor(id, name, false), 2), title, ...actions);
}

export function keyring(book: Directory, keys: readonly CompanyKey[], open: (id: number) => void) {
  const area = el("div", "hq-list");
  for (const key of keys) {
    const { role, id, founder } = key;
    if (role === "invited")
      area.append(
        person(
          book,
          founder,
          "Invited you to join",
          button("wood sm", ["Decline"], () => book.act({ action: "decline", id })),
          button("sm", ["Join"], () => book.act({ action: "join", id })),
        ),
      );
    else
      area.append(
        person(
          book,
          founder,
          (role === "founder" ? "Your company" : "Employee") + " · HQ " + id,
          button("sm", ["Enter"], () => open(id)),
        ),
      );
  }
  if (!keys.some((k) => k.role === "founder")) {
    area.append(
      el(
        "div",
        "hq-intro",
        {},
        el("b", "", {}, "Start a company"),
        el(
          "span",
          "",
          {},
          "Invite neighbours to join you. Everyone who joins can build, repair and decorate together.",
        ),
        button("", [icon("home"), "Found company"], () => book.act({ action: "found" })),
      ),
    );
  }
  return area;
}

function confirm(label: string, submit: string, act: () => void) {
  const box = el("div", "hq-choice");
  const reset = () =>
    box.replaceChildren(
      button("wood sm", [label], () => {
        box.replaceChildren(button("wood sm", ["Cancel"], reset), button("sm", [submit], act));
      }),
    );
  reset();
  return box;
}

export function roster(book: Directory, hq: Headquarters, invite: () => void) {
  const { founder, roster: members, id, rev } = hq;
  const mine = book.me === founder;
  const list = el(
    "div",
    "hq-list",
    {},
    person(book, founder, "Founder", ...(mine ? [button("sm", ["Invite"], invite)] : [])),
  );
  for (const { player, joined } of members) {
    const status = joined ? "Employee" : "Invited";
    const own = book.me === player;
    const actions = mine
      ? [
          confirm(joined ? "Remove" : "Withdraw", joined ? "Remove now" : "Withdraw now", () =>
            book.act({ action: "dismiss", player, id, rev }),
          ),
        ]
      : own
        ? [confirm("Leave company", "Leave now", () => book.act({ action: "leave", id }))]
        : [];
    list.append(person(book, player, status + (own ? " · You" : ""), ...actions));
  }
  list.append(
    el("small", "", {}, "Everyone on the roster can build. The founder holds the invitations."),
    button("wood sm", ["My companies"], book.switchCompany),
  );
  return list;
}

export function invitees(book: Directory, hq: Headquarters, back: () => void) {
  const { id, founder, roster: members, rev } = hq;
  const here = new Set([founder, ...members.map((r) => r.player)]);
  const filter = el("input", "hq-search", {
    type: "search",
    placeholder: "Name or home site",
    "aria-label": "Search neighbours",
    autocomplete: "off",
    oninput: list,
  });
  const found = el("div", "hq-list");
  const people = book.people.filter((n) => !here.has(n.player));
  function list() {
    const term = filter.value.trim().toLowerCase();
    const matches = people.filter((p) => p.name.toLowerCase().includes(term) || String(p.site).includes(term));
    found.replaceChildren();
    for (const entry of matches.slice(0, 30)) {
      const player = entry.player;
      found.append(
        person(
          book,
          player,
          "Home " + entry.site,
          button("sm", ["Invite"], () => book.act({ action: "invite", player, id, rev })),
        ),
      );
    }
    if (!matches.length) found.append(el("small", "", {}, term ? "No matches." : "No other neighbours to invite yet."));
    if (matches.length > 30) found.append(el("small", "", {}, "Type a name to narrow the list."));
  }

  list();
  const bar = el(
    "div",
    "hq-row",
    {},
    button("wood sm", ["Roster"], back),
    filter,
    button("wood sm", ["Refresh"], book.refresh),
  );
  return el("div", "hq-list", {}, bar, found);
}
