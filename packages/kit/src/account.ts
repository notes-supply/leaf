/**
 * The settings menu's Account tab (`menu.ts`): how the player signed in, whether a Wynncraft account
 * is linked, with the way to link one where none is, the switch for the Leaf role in the guild's
 * Discord where Leaf knows a Discord account of theirs, and signing out. Every word of it is in the
 * game's face. And the notice that asks a player with none linked to link one, before the town opens.
 *
 * Signed in on the guild's website, an account is linked: that is the only way in there. Signed in
 * with Discord alone, none may be, and the player plays as a guest, with no skin or guild rank, until
 * they link one: Link account goes to the guild's sign-in, which links one. In a Discord call, where
 * the guild's sign-in cannot open, Link in browser opens it in the player's browser instead.
 */
import { leafSite, openOutside } from "./call.ts";
import { el } from "./dom.ts";
import { keepText, keptText } from "./keep.ts";
import { inCall } from "./launch.ts";
import { linkAccount, type Member, type Notice, noticeCard, townAddress, type Where } from "./live.ts";
import { ask, outside } from "./net.ts";

/**
 * Linking in a Discord call: Leaf's own address outside Discord (`site`), where Discord signed the
 * player in and null elsewhere (a game in the town's frame), and how an address opens outside Discord.
 */
export interface CallLink {
  readonly site: string | null;
  readonly open: (url: string) => void;
}

/** In a Discord call, how linking goes there; out of one, null. */
const callLink = (): CallLink | null =>
  inCall()
    ? {
        site: leafSite(),
        open: (url) => {
          void openOutside(url);
        },
      }
    : null;

/**
 * The button that links a Wynncraft account at the guild's sign-in (`signIn`, hello's), or null where
 * there is none. Out of a call, Link account sends the whole window there, to come back here. In a
 * call, Link in browser opens it in the player's browser, outside Discord (Discord asks them first),
 * to come back to Leaf's own town there; a game in the town's frame, which does not know that
 * address, has none.
 */
export function linkButton(
  signIn: string,
  call: CallLink | null = callLink(),
): { readonly word: string; readonly go: () => void } | null {
  if (call === null) return { word: "Link account", go: () => linkAccount(signIn) };
  const { site, open } = call;
  if (site === null) return null;
  return { word: "Link in browser", go: () => open(signIn + encodeURIComponent(new URL("/play/town/", site).href)) };
}

/** A row of the tab: what it is, how it stands, and a button where there is something to do about it. */
export interface AccountRow {
  readonly name: string;
  readonly value: string;
  readonly act?: { readonly word: string; readonly go: () => void };
}

/** The tab's rows for a player; `signIn` is the guild's sign-in (hello's). */
export function accountRows(me: Member, signIn: string, call: CallLink | null = callLink()): AccountRow[] {
  const signedIn = { name: "Signed in with", value: me.signedInWith === "sequoia" ? "Sequoia" : "Discord" };
  // Linked is what the player is now: linked in another browser, a Discord sign-in is linked too.
  if (me.linked) return [signedIn, { name: "Wynncraft account", value: "Linked" }];
  const link = linkButton(signIn, call);
  return [signedIn, { name: "Wynncraft account", value: "Not linked", ...(link === null ? {} : { act: link }) }];
}

/**
 * Signs the player out: Leaf ends its own session, and then the whole window goes to where the
 * player is signed out. Signed in on the guild's website, that is its sign-out, which comes back to
 * the town; with Discord alone, Leaf's session was all there was, and the page is loaded again (in
 * the town's frame, the town is). Says whether it went: not unless Leaf answered, either way.
 */
export async function signOut(me: Member, signIn: string): Promise<boolean> {
  const ended = await ask("/v1/game/sign-out", { method: "POST" });
  // A Leaf session left behind would sign them in again once the website's is gone, so nothing
  // goes anywhere unless Leaf answered that it ended.
  if (ended.status !== 204) return false;
  if (me.signedInWith === "sequoia") {
    outside.away(`${new URL(signIn).origin}/auth/web/logout?return_to=${encodeURIComponent(townAddress())}`);
    return true;
  }
  if (outside.top()) outside.reload();
  else outside.away(townAddress());
  return true;
}

/**
 * Gives the player the Leaf role in the guild's Discord, or takes it away (`on`), as Leaf does at
 * once. Says whether Leaf took it; only then does `me` say the new way.
 */
export async function setLeafRole(me: Member, on: boolean): Promise<boolean> {
  const answer = await ask("/v1/game/me/leaf-role", { method: on ? "PUT" : "DELETE" });
  if (answer.status !== 200) return false;
  me.leafRole = on ? "on" : "off";
  return true;
}

/** The Leaf role's row: its name, and the game's switch, which waits for Leaf while pressed. */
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

/**
 * The tab as it is drawn: its rows, and Sign out at the foot. In a Discord call there is no Sign out:
 * Discord signs the player straight back in.
 */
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
  // Pressed, it waits for Leaf; it can be pressed again only if the player is still signed in.
  const press = async (): Promise<void> => {
    out.disabled = true;
    out.disabled = await signOut(me, signIn);
  };
  const out = el("button", "k-btn coral", { type: "button", onclick: () => void press() }, "Sign out");
  const role = me.leafRole === null ? null : leafRoleRow(me);
  const list = el("ul", "k-settings-list", {}, ...rows, role);
  return call === null ? [list, el("div", "k-settings-foot", {}, out)] : [list];
}

// ---------- asking a player to link their account ----------

/** Kept in the tab once a player has answered Later: they are not asked again until the tab closes. */
const LATER_KEY = "leaf.link.later.v1";

/** Why a player is asked to link an account, in a line. */
export const LINK_WHY =
  "You're playing as a guest, with no skin. Link the Wynncraft account you play on for your skin, and your rank and Leaf if you're in the guild.";

/**
 * The notice that asks a player with no Minecraft account linked to link one (`askLink`, from Leaf),
 * member of the guild or not, or null where there is nothing to ask: anybody else, a player who
 * answered Later in this tab, or a page with no way to link (`linkButton`). Its button links one;
 * in a Discord call it opens the browser, and the notice goes as Later does, but is asked again next
 * time. Later takes the notice away, and `later` is called.
 */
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
          // Out of a call the whole window has gone; in one, the town opens behind the browser.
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

/** Asks the player to link their account (`linkNotice`), before the town opens: done at once where there is nothing to ask, else when they answer. */
export function askToLink(w: Where): Promise<void> {
  return new Promise((resolve) => {
    const notice = linkNotice(w, resolve);
    if (notice) noticeCard(notice);
    else resolve();
  });
}
