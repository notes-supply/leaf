import type { FeedbackPage } from "@sequoia-leaf/core";

import { accountPage } from "./account.ts";
import { leafSite, openOutside } from "./call.ts";
import { type Choices, choices } from "./choices.ts";
import { dialog } from "./dialog.ts";
import { el, icon } from "./dom.ts";
import { type KeyList, nameOf } from "./keyboard.ts";
import { KeysTab, shelf } from "./keystab.ts";
import { inCall } from "./launch.ts";
import { legalLinks } from "./legal.ts";
import { where } from "./live.ts";
import type { Scope } from "./scope.ts";
import { LOUDEST, type Settings, settings } from "./settings.ts";
import { sample, sfx, SHARED_SOUNDS, type SoundKind, unlock } from "./sound.ts";
import { TELL, tellPage } from "./tell.ts";
import { retip, tip } from "./tip.ts";
import { townWay } from "./townway.ts";

export interface SoundShelf {
  readonly name: string;
  readonly sounds: readonly SoundKind[];
}

export interface MenuTab {
  readonly id: string;
  readonly name: string;
  readonly draw: (keep: (stop: () => void) => void) => readonly HTMLElement[];
}

export interface MenuOf {
  readonly sounds: readonly SoundShelf[];
  readonly keys: KeyList;
  readonly tabs?: readonly MenuTab[];
  /** Which page "Tell us what broke" says it was sent from, asked as it is sent. */
  readonly page: () => FeedbackPage;
  readonly opened?: (open: boolean) => void;
  readonly leave?: () => void;
}

export interface Menu {
  gear(): HTMLElement;
  open(tab?: string): void;
  close(): void;
  readonly isOpen: boolean;
}

const TICK_MS = 160;

export function toggle(name: string, on: () => boolean, flip: (on: boolean) => void): [HTMLButtonElement, () => void] {
  const b = el("button", "k-switch", {
    type: "button",
    role: "switch",
    "aria-label": name,
    onclick: () => flip(!on()),
  });
  const paint = (): void => {
    b.setAttribute("aria-checked", String(on()));
  };
  paint();
  return [b, paint];
}

function soundRow(kind: SoundKind): [HTMLElement, () => void] {
  const hear = el(
    "button",
    "k-btn wood icon sm",
    {
      type: "button",
      "aria-label": `Hear ${kind.name}`,
      onclick: () => {
        unlock();
        sample(kind.sample);
      },
    },
    icon("play"),
  );
  const on = (): boolean => !settings.now.quiet.has(kind.id);
  const [sw, paintSwitch] = toggle(kind.name, on, (next) => settings.setHeard(kind.id, next));
  const row = el("li", "k-card k-settings-sound", {}, hear, el("span", "k-name", { text: kind.name }), sw);
  const paint = (): void => {
    paintSwitch();
    row.classList.toggle("off", !on());
  };
  paint();
  return [row, paint];
}

class SettingsMenu implements Menu {
  readonly #of: MenuOf;
  readonly #tabsOf: readonly MenuTab[];
  readonly #gears = new Set<HTMLElement>();
  readonly #scrim = el("div", "k-scrim k-settings-scrim", { hidden: true });
  readonly #title = el("h2", "k-title", { text: "Settings" });
  readonly #page = el("div", "k-settings-page k-scroll", { tabindex: "0" });
  readonly #tabs: Choices<string>;
  readonly #keys: KeysTab;
  readonly #panel: HTMLElement;
  readonly #drops: (() => void)[] = [];
  readonly #stilled: Element[] = [];
  #at: string;
  #put: (() => void) | null = null;
  #lastTick = 0;

  constructor(of: MenuOf, scope: Scope) {
    this.#of = of;
    this.#keys = new KeysTab(of.keys, () => {
      this.#cue();
    });
    const w = where();
    const account: MenuTab[] =
      w.mode === "live" && (!inCall() || leafSite() !== null)
        ? [{ id: "account", name: "Account", draw: () => accountPage(w.me, w.signIn) }]
        : [];
    this.#tabsOf = [
      { id: "sound", name: "Sound", draw: (keep) => this.#soundPage(keep) },
      { id: "keys", name: "Keys", draw: (keep) => this.#keys.draw(keep) },
      ...account,
      ...(of.tabs ?? []),
      { id: "tell", name: TELL.tab, draw: () => tellPage(of.page()) },
    ];
    this.#at = "sound";
    this.#tabs = choices(this.#tabsOf, {
      kind: "tabs",
      name: "Settings",
      chosen: this.#at,
      page: this.#page,
      choose: (id) => {
        this.#choose(id);
      },
    });
    const shut = el("button", "k-btn coral icon", { type: "button", "aria-label": "Close" }, icon("close"));
    this.#panel = el(
      "section",
      "k-panel k-settings",
      {},
      el("header", "k-head", {}, el("span", "k-settings-mark", {}, icon("gear")), this.#title, shut),
      this.#tabs.el,
      this.#keys.line,
      this.#page,
      townWay(() => {
        this.close();
      }, of.leave),
      legalLinks(inCall() ? (url) => void openOutside(url) : undefined),
    );
    this.#scrim.append(this.#panel);
    document.body.append(this.#scrim);
    scope.on(shut, "click", () => {
      this.close();
    });
    scope.on(this.#scrim, "pointerdown", (e) => {
      if (e.target === this.#scrim) this.close();
    });
    scope.on(
      window,
      "pointerdown",
      (e) => {
        this.#keys.pressed(e.target);
      },
      { capture: true },
    );
    scope.hold(of.keys.listen(retip));
    const cue = (): void => {
      this.#cue();
    };
    scope.on(this.#page, "scroll", cue);
    scope.on(window, "resize", cue);
    scope.on(window, "pagehide", () => {
      this.close();
    });
  }

  gear(): HTMLElement {
    const gear = el(
      "button",
      "k-btn wood icon",
      {
        type: "button",
        "aria-label": "Settings",
        "aria-expanded": String(this.#put !== null),
        onclick: () => {
          if (this.#put) this.close();
          else this.open();
        },
      },
      icon("gear"),
    );
    tip(gear, () => `Settings (${nameOf("Escape")})`);
    this.#gears.add(gear);
    return gear;
  }

  #tellGears(open: boolean): void {
    for (const gear of this.#gears) {
      if (gear.isConnected) gear.setAttribute("aria-expanded", String(open));
      else this.#gears.delete(gear);
    }
  }

  get isOpen(): boolean {
    return this.#put !== null;
  }

  open(tab: string = this.#at): void {
    if (this.#put) {
      this.#choose(tab);
      return;
    }
    this.#at = this.#tabsOf.some((t) => t.id === tab) ? tab : "sound";
    this.#still(true);
    this.#draw();
    this.#scrim.hidden = false;
    this.#panel.classList.remove("k-rise");
    void this.#panel.offsetWidth;
    this.#panel.classList.add("k-rise");
    this.#put = dialog(
      this.#panel,
      this.#title,
      () => {
        this.close();
      },
      (e) => this.#keys.take(e),
    );
    this.#tellGears(true);
    this.#cue();
    sfx.open();
    this.#of.opened?.(true);
  }

  close(): void {
    const done = this.#put;
    if (!done) return;
    this.#put = null;
    this.#letGo();
    this.#scrim.hidden = true;
    this.#tellGears(false);
    this.#still(false);
    done();
    sfx.close();
    this.#of.opened?.(false);
  }

  #still(on: boolean): void {
    if (!on) {
      for (const node of this.#stilled.splice(0)) node.removeAttribute("inert");
      return;
    }
    for (const node of document.body.children)
      if (node !== this.#scrim && !node.hasAttribute("inert")) {
        node.setAttribute("inert", "");
        this.#stilled.push(node);
      }
  }

  #letGo(): void {
    for (const stop of this.#drops.splice(0)) stop();
  }

  #draw(): void {
    this.#letGo();
    this.#tabs.select(this.#at);
    const tab = this.#tabsOf.find((t) => t.id === this.#at) ?? this.#tabsOf[0];
    this.#keys.line.hidden = tab?.id !== "keys" || !this.#of.keys.changeable;
    this.#page.replaceChildren(...(tab?.draw((stop) => this.#drops.push(stop)) ?? []));
  }

  #choose(tab: string): void {
    if (tab === this.#at || !this.#tabsOf.some((t) => t.id === tab)) return;
    this.#at = tab;
    sfx.tap();
    this.#draw();
    this.#page.scrollTop = 0;
    this.#cue();
  }

  #cue(): void {
    const p = this.#page;
    p.classList.toggle("more", p.scrollTop + p.clientHeight < p.scrollHeight - 2);
  }

  #soundPage(keep: (stop: () => void) => void): HTMLElement[] {
    const [volume, paintVolume] = this.#volumeRow();
    const rows: [HTMLElement, () => void][] = [];
    const shelfOf = (name: string, kinds: readonly SoundKind[]): HTMLElement[] => {
      const made = kinds.map(soundRow);
      rows.push(...made);
      return shelf(
        name,
        made.map(([row]) => row),
      );
    };
    const out = [
      volume,
      ...this.#of.sounds.flatMap((s) => shelfOf(s.name, s.sounds)),
      ...shelfOf("Every game", SHARED_SOUNDS),
    ];
    keep(
      settings.listen((now) => {
        paintVolume(now);
        for (const [, paint] of rows) paint();
      }),
    );
    return out;
  }

  #volumeRow(): [HTMLElement, (now: Settings) => void] {
    const speaker = el("button", "k-btn wood icon", {
      type: "button",
      "aria-label": "Sound on",
      onclick: () => {
        unlock();
        settings.setMuted(!settings.now.muted);
        if (!settings.now.muted) sample(() => sfx.tap());
      },
    });
    const slider = el("input", "k-slider", {
      type: "range",
      min: "0",
      max: String(LOUDEST),
      step: "1",
      "aria-label": "Volume",
      oninput: () => {
        unlock();
        settings.setVolume(Number(slider.value));
        this.#tick();
      },
    });
    const shown = el("output", "k-settings-percent", { "aria-hidden": "true" });
    const row = el(
      "div",
      "k-card k-settings-volume",
      {},
      speaker,
      el("label", "k-name k-settings-label", {}, "Volume", slider),
      shown,
    );
    const paint = (now: Settings): void => {
      speaker.replaceChildren(icon(now.muted ? "mute" : "sound"));
      speaker.setAttribute("aria-label", now.muted ? "Sound off" : "Sound on");
      speaker.setAttribute("aria-pressed", String(!now.muted));
      slider.style.setProperty("--v", `${now.volume}%`);
      slider.setAttribute("aria-valuetext", now.muted ? `${now.volume}%, sound off` : `${now.volume}%`);
      if (slider.valueAsNumber !== now.volume) slider.value = String(now.volume);
      shown.textContent = now.muted ? "Off" : `${now.volume}%`;
      row.classList.toggle("muted", now.muted);
    };
    paint(settings.now);
    return [row, paint];
  }

  #tick(): void {
    const now = performance.now();
    if (now - this.#lastTick < TICK_MS) return;
    this.#lastTick = now;
    sample(() => sfx.tap());
  }
}

/** The page's menu, for what opens one of its tabs from elsewhere (`openTell`). */
const made: { menu: Menu | null } = { menu: null };

export function settingsMenu(of: MenuOf, scope: Scope): Menu {
  settings.follow(scope);
  const menu = new SettingsMenu(of, scope);
  made.menu = menu;
  scope.hold(() => {
    if (made.menu === menu) made.menu = null;
  });
  return menu;
}

/** Opens the page's menu at "Tell us what broke", as the Works' cat does when asked. */
export function openTell(): void {
  made.menu?.open("tell");
}
