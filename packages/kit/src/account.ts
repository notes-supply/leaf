import { titleOf } from "@sequoia-leaf/core";

import { leafSite, openOutside } from "./call.ts";
import { choices } from "./choices.ts";
import { el } from "./dom.ts";
import { keepText, keptText } from "./keep.ts";
import { inCall } from "./launch.ts";
import { linkAccount, type Member, type Notice, noticeCard, townAddress, type Where } from "./live.ts";
import { ask, outside } from "./net.ts";
import { titles, wearTitle } from "./settings.ts";

export interface CallLink {
  readonly site: string | null;
  readonly open: (url: string) => void;
}

const callLink = (): CallLink | null =>
  inCall()
    ? {
        site: leafSite(),
        open: (url) => {
          void openOutside(url);
        },
      }
    : null;

export function linkButton(
  signIn: string,
  call: CallLink | null = callLink(),
): { readonly word: string; readonly go: () => void } | null {
  if (call === null) return { word: "Link account", go: () => linkAccount(signIn) };
  const { site, open } = call;
  if (site === null) return null;
  return { word: "Link in browser", go: () => open(signIn + encodeURIComponent(new URL("/play/town/", site).href)) };
}

export interface AccountRow {
  readonly name: string;
  readonly value: string;
  readonly act?: { readonly word: string; readonly go: () => void };
}

export function accountRows(me: Member, signIn: string, call: CallLink | null = callLink()): AccountRow[] {
  const signedIn = { name: "Signed in with", value: me.signedInWith === "sequoia" ? "Sequoia" : "Discord" };
  if (me.linked) return [signedIn, { name: "Wynncraft account", value: "Linked" }];
  const link = linkButton(signIn, call);
  return [signedIn, { name: "Wynncraft account", value: "Not linked", ...(link === null ? {} : { act: link }) }];
}

export async function signOut(me: Member, signIn: string): Promise<boolean> {
  const ended = await ask("/v1/game/sign-out", { method: "POST" });
  if (ended.status !== 204) return false;
  if (me.signedInWith === "sequoia") {
    outside.away(`${new URL(signIn).origin}/auth/web/logout?return_to=${encodeURIComponent(townAddress())}`);
    return true;
  }
  if (outside.top()) outside.reload();
  else outside.away(townAddress());
  return true;
}

export async function setLeafRole(me: Member, on: boolean): Promise<boolean> {
  const answer = await ask("/v1/game/me/leaf-role", { method: on ? "PUT" : "DELETE" });
  if (answer.status !== 200) return false;
  me.leafRole = on ? "on" : "off";
  return true;
}

function leafRoleRow(me: Member): HTMLElement {
  const name = "Leaf role in Sequoia's Discord";
  const press = el("button", "k-switch", {
    type: "button",
    role: "switch",
    "aria-label": name,
    onclick: () => void flip(),
  });
  const paint = (): void => {
    press.setAttribute("aria-checked", String(me.leafRole === "on"));
  };
  const flip = async (): Promise<void> => {
    press.disabled = true;
    await setLeafRole(me, me.leafRole !== "on");
    press.disabled = false;
    paint();
  };
  paint();
  return el("li", "k-card k-settings-account", {}, el("span", "k-name", { text: name }), press);
}

async function addTitleRow(list: HTMLElement): Promise<void> {
  const got = await titles();
  if (!got?.held.length) return;
  let worn = got.worn;
  const row = el("li", "k-card k-settings-account", {}, el("span", "k-name", {}, "Title"));
  const options = got.held.map((id) => ({ id, name: titleOf(id)?.title ?? id }));
  const pick = choices([...options, { id: "", name: "None" }], {
    kind: "radio",
    name: "Title",
    look: "sm",
    row: "k-wrap",
    chosen: worn ?? "",
    choose: (id) => void change(id),
  });
  const change = async (id: typeof worn | ""): Promise<void> => {
    pick.el.inert = true;
    const saved = await wearTitle(id || null);
    if (saved) worn = saved.worn;
    pick.select(worn ?? "");
    pick.el.inert = false;
  };
  row.append(pick.el);
  list.prepend(row);
}

export function accountPage(me: Member, signIn: string, call: CallLink | null = callLink()): HTMLElement[] {
  const rows = accountRows(me, signIn, call).map(({ name, value, act }) =>
    el(
      "li",
      "k-card k-settings-account",
      {},
      el("span", "k-name", { text: name }),
      el("span", "k-settings-stands", { text: value }),
      act ? el("button", "k-btn sm", { type: "button", onclick: act.go }, act.word) : null,
    ),
  );
  const press = async (): Promise<void> => {
    out.disabled = true;
    out.disabled = await signOut(me, signIn);
  };
  const out = el("button", "k-btn coral", { type: "button", onclick: () => void press() }, "Sign out");
  const role = me.leafRole === null ? null : leafRoleRow(me);
  const list = el("ul", "k-settings-list", {}, ...rows, role);
  void addTitleRow(list);
  return call === null ? [list, el("div", "k-settings-foot", {}, out)] : [list];
}

const LATER_KEY = "leaf.link.later.v1";

export const LINK_WHY =
  "You're playing as a guest, with no skin. Link the Wynncraft account you play on for your skin, and your rank and Leaf if you're in the guild.";

export function linkNotice(w: Where, later: () => void, call: CallLink | null = callLink()): Notice | null {
  if (w.mode !== "live" || !w.me.askLink || keptText(LATER_KEY, "tab") !== null) return null;
  const link = linkButton(w.signIn, call);
  if (link === null) return null;
  return {
    title: "Link your Wynncraft account",
    line: LINK_WHY,
    ask: true,
    buttons: [
      {
        word: link.word,
        go: (away) => {
          link.go();
          if (call === null) return;
          away();
          later();
        },
      },
      {
        word: "Later",
        quiet: true,
        go: (away) => {
          keepText(LATER_KEY, "1", "tab");
          away();
          later();
        },
      },
    ],
  };
}

export function askToLink(w: Where): Promise<void> {
  return new Promise((resolve) => {
    const notice = linkNotice(w, resolve);
    if (notice) noticeCard(notice);
    else resolve();
  });
}
