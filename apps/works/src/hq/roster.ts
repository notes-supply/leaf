/** People are picked by name and home, and every order is sent for a PlayerId. */
import { type CompanyKey, type CompanyOrder, type Headquarters } from "@sequoia-leaf/core/interiors.ts";
import { choices } from "@sequoia-leaf/kit/choices.ts";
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

function roster(book: Directory, hq: Headquarters) {
  const { founder, roster: members, id, rev } = hq;
  const mine = book.me === founder;
  const list = el("fieldset", "hq-list hq-roster", {}, person(book, founder, "Founder"));
  // Keep the answer below the scrollable names, even after a row disappears.
  const note = el("small", "", {}, "Everyone on the roster can build. The founder holds the invitations.");
  const choice = el("div", "hq-choice", {}, note);
  function confirm(verb: "Withdraw" | "Remove" | "Leave", question: string, order: CompanyOrder) {
    return button("wood sm", [verb === "Leave" ? "Leave company" : verb], (ask) => {
      list.disabled = true;
      const cancel = button("wood sm", ["Cancel"], () => {
        choice.replaceChildren(note);
        list.disabled = false;
        ask.focus({ preventScroll: true });
      });
      const accept = button("sm", [verb + " now"], () => book.act(order));
      const prompt = el("small", "", { role: "status" }, question);
      choice.replaceChildren(el("div", "hq-confirm", {}, prompt, el("div", "hq-actions", {}, cancel, accept)));
      cancel.focus({ preventScroll: true });
    });
  }
  for (const { player, joined } of members) {
    const status = joined ? "Employee" : "Invited";
    const own = book.me === player;
    const row = person(book, player, status + (own ? " · You" : ""));
    if (mine) {
      const name = nameOf(book, player);
      const dismiss: CompanyOrder = { action: "dismiss", player, id, rev };
      row.append(
        joined
          ? confirm("Remove", "Remove " + name + " from the company?", dismiss)
          : confirm("Withdraw", "Withdraw the invitation to " + name + "?", dismiss),
      );
    } else if (own) {
      row.append(confirm("Leave", "Leave " + nameOf(book, founder) + "’s company?", { action: "leave", id }));
    }
    list.append(row);
  }
  return el("div", "hq-list", {}, list, choice, button("wood sm", ["My companies"], book.switchCompany));
}

export function company(book: Directory, latest: () => Headquarters) {
  const page = el("div", "hq-list");
  const root = el("div", "hq-list", {}, page);
  let inviting = false;
  const filter = el("input", "k-field hq-search", {
    type: "search",
    placeholder: "Name or home site",
    "aria-label": "Search neighbours",
    autocomplete: "off",
    oninput: list,
  });
  const found = el("div", "hq-list hq-neighbours");
  const bar = el("div", "hq-row", {}, filter, button("wood sm", ["Refresh"], book.refresh));
  function list() {
    const { id, founder, roster: members, rev } = latest();
    const here = new Map(members.map((r) => [r.player, r.joined]));
    const term = filter.value.trim().toLowerCase();
    const matches = book.people.filter(
      (p) =>
        p.player !== founder &&
        !here.get(p.player) &&
        (p.name.toLowerCase().includes(term) || String(p.site).includes(term)),
    );
    found.replaceChildren();
    // Keep an invited neighbour in place. A second press cannot invite the next name.
    for (const { player, site } of matches.slice(0, 30)) {
      const invited = here.has(player);
      const send = button("sm", [invited ? "Invited" : "Invite"], () =>
        book.act({ action: "invite", player, id, rev }),
      );
      send.disabled = invited;
      found.append(person(book, player, "Home " + site, send));
    }
    if (!matches.length) found.append(el("small", "", {}, term ? "No matches." : "No other neighbours to invite yet."));
    if (matches.length > 30) found.append(el("small", "", {}, "Type a name to narrow the list."));
  }
  function refresh() {
    if (inviting) list();
    else page.replaceChildren(roster(book, latest()));
  }
  if (book.me === latest().founder) {
    const tabs = choices(
      [
        { id: "roster", name: "Roster" },
        { id: "invite", name: "Invite" },
      ],
      {
        kind: "tabs",
        name: "Company",
        chosen: "roster",
        look: "sm",
        page,
        choose(id) {
          inviting = id === "invite";
          if (inviting) page.replaceChildren(bar, found);
          refresh();
        },
      },
    );
    root.prepend(tabs.el);
  }
  refresh();
  return { el: root, refresh };
}
