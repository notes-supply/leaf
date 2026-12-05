/**
 * Naming blueprints on the page, against a stand-in Leaf: Save's field names what Save keeps; Rename,
 * beside the bin for a blueprint in hand, puts it down and names it in place, Enter and Save keeping
 * the name and Escape and Cancel putting the field away; a field takes no more characters than a name
 * may have, says what is left once few are, and keeps what is typed when the line is drawn again; a
 * kept place says its name on one line, as text; what is typed is the field's, never the Works' keys;
 * the page shows the name Leaf keeps; and a visit names nothing.
 */
import { describe, expect, test } from "bun:test";

import { blueprintCode, create, play, printName, readCommand, within, type Yard } from "@sequoia-leaf/factory";
import { near, xy } from "@sequoia-leaf/factory/test/near.ts";
import { typing } from "@sequoia-leaf/kit/keys.ts";
import { aPage, Part } from "@sequoia-leaf/kit/standin.ts";

import { ctx, type FakeLeaf, opened, until, useFakeLeaf } from "../../test/fake-leaf.ts";
import { askSave, askSaveYard } from "../plans.ts";
import { S, toolHooks } from "../state.ts";
import { hold, markEnd, markOver, markStart, setTool } from "../tools.ts";
import { doNow } from "../yard.ts";
import { drawHand, handPrint } from "./dock.ts";
import { rename, renameButton, renaming } from "./naming.ts";

useFakeLeaf();

/** A field as the stand-in page makes one: what is typed, and where the caret is. */
class Input extends Part {
  value = "";
  selectionStart: number | null = 0;
  selectionEnd: number | null = 0;
  select(): void {
    [this.selectionStart, this.selectionEnd] = [0, this.value.length];
  }
  setSelectionRange(from: number | null, to: number | null): void {
    [this.selectionStart, this.selectionEnd] = [from, to];
  }
}

/** A box of many lines, as the stand-in page makes one: the code box's, to copy a code from by hand. */
class TextArea extends Input {
  rows = 2;
}

/** Where the focus goes when it is let go of: on nothing that takes keys. */
const away = new Part("body");

/** A browser lets go of the focus when what has it, or anything holding it, is moved: so does the stand-in here. */
function letsGoOfFocus(part: Part): Part {
  let holder: Part | null = null;
  Object.defineProperty(part, "holder", {
    configurable: true,
    get: () => holder,
    set: (to: Part | null) => {
      const at: unknown = document.activeElement;
      if (to !== holder && at instanceof Part && part.contains(at)) away.focus();
      holder = to;
    },
  });
  return part;
}

/** An element as the stand-in page makes one: a field, or a canvas an icon is drawn on, which keeps nothing drawn and reads back blank. */
function make(tag: string): Part {
  if (tag === "input") return letsGoOfFocus(new Input(tag));
  if (tag === "textarea") return letsGoOfFocus(new TextArea(tag));
  const part = letsGoOfFocus(new Part(tag));
  if (tag === "canvas") Object.assign(part, { width: 0, height: 0, getContext: () => blank });
  return part;
}

/** What a page has that the stand-in does not: fields, and the observer a tip watches its words with. */
const MORE: Record<string, unknown> = {
  HTMLInputElement: Input,
  HTMLTextAreaElement: TextArea,
  MutationObserver: class {
    observe(): void {}
    disconnect(): void {}
  },
};

/** A drawing that keeps nothing, and reads back blank pixels. */
const blank: unknown = new Proxy(
  { getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) },
  { get: (pen, name) => Reflect.get(pen, name) ?? (() => blank), set: () => true },
);

/** Runs `fn` on a stand-in page with the line over the dock (`#hand`) in it, drawn again whenever the page says, as the dock does. */
async function onPage(fn: (hand: Part) => Promise<void> | void): Promise<void> {
  const page = aPage();
  const hand = new Part("div");
  // The box a blueprint's code is shown in when the browser will not copy it.
  const box = new Part("div");
  page.body.append(hand, box);
  const byId: Record<string, Part> = { hand, code: box };
  Object.assign(document, { getElementById: (id: string) => byId[id] ?? null, createElement: make });
  for (const [name, value] of Object.entries(MORE))
    Object.defineProperty(globalThis, name, { value, configurable: true });
  const changed = toolHooks.changed;
  toolHooks.changed = () => {
    drawHand(handPrint());
  };
  try {
    await fn(hand);
  } finally {
    toolHooks.changed = changed;
    page.done();
    for (const name of Object.keys(MORE)) Reflect.deleteProperty(globalThis, name);
  }
}

/** Plays a command on a yard as the rules take it, or the test fails. */
function must(y: Yard, c: Record<string, unknown>): void {
  const read = readCommand({ tick: y.tick, ...c });
  const did = read ? play(y, read) : null;
  if (!did || "refused" in did) throw new Error(`${JSON.stringify(c)} was not done`);
}

/** A yard with four places for blueprints, a mill and a belt standing, and the two kept in place 0. */
function yard(): Yard {
  const y = create({ seed: 5, tier: 5 });
  must(y, { do: "build", kind: "mill", ...near(5, 2), dir: 2 });
  must(y, { do: "build", kind: "belt", ...near(4, 2), dir: 2 });
  must(y, { do: "saveBlueprint", slot: 0, tiles: within(y, ...xy(4, 2), ...xy(5, 2)) });
  y.history = [];
  y.at = ctx().now;
  return y;
}

/** Everything on the line, in order. */
const all = (n: Part): Part[] => n.childNodes.flatMap((k) => [k, ...all(k)]);
const field = (hand: Part): Input => {
  const found = all(hand).find((n): n is Input => n instanceof Input);
  if (!found) throw new Error("no field on the line");
  return found;
};
const buttonOf = (hand: Part, ok: (b: Part) => boolean): Part => {
  const found = all(hand).find((n) => n.localName === "button" && ok(n));
  if (!found) throw new Error("no such button on the line");
  return found;
};
const click = (b: Part): void => {
  b.dispatchEvent(new Event("click"));
};
/** Something typed into a field, as the page hears it. */
const type = (f: Input, text: string): void => {
  f.value = text;
  f.dispatchEvent(new Event("input"));
};
/** A key pressed in a field: the event, to see whether it went any further. */
const key = (f: Input, name: string): Event => {
  const e = Object.assign(new Event("keydown", { cancelable: true }), { key: name, isComposing: false });
  f.dispatchEvent(e);
  return e;
};
/** The commands Leaf was sent, as the wire has them. */
async function sentTo(fake: FakeLeaf, n: number): Promise<unknown[]> {
  await until(() => fake.leaf.commands.length >= n);
  await Bun.sleep(5);
  return fake.leaf.commands;
}

describe("Save's field", () => {
  test("names what Save keeps, as the rules clean it, on the page and on Leaf", async () => {
    const fake = await opened(yard(), 1000);
    setTool("select");
    markStart(...xy(4, 2));
    markOver(...xy(5, 2));
    markEnd();
    askSave();
    await onPage(async (hand) => {
      drawHand(handPrint());
      const f = field(hand);
      expect([f.getAttribute("placeholder"), f.getAttribute("aria-label")]).toEqual(["Blueprint 2", "Blueprint name"]);
      type(f, "  Mill \t and   belt \u{202e}");
      click(buttonOf(hand, (b) => b.dataset.place === "1"));
      expect(printName(S.world, 1)).toBe("Mill and belt");
      expect(await sentTo(fake, 1)).toEqual([
        expect.objectContaining({ do: "saveBlueprint", slot: 1, name: "Mill and belt" }),
      ]);
      expect(fake.leaf.yard.blueprints[1]?.name).toBe("Mill and belt");
    });
  });

  test("with nothing typed, what Save keeps is called by its place, and Enter keeps it in the first empty one", async () => {
    const fake = await opened(yard(), 1000);
    setTool("select");
    markStart(...xy(4, 2));
    markOver(...xy(5, 2));
    markEnd();
    askSave();
    await onPage(async (hand) => {
      drawHand(handPrint());
      const enter = key(field(hand), "Enter");
      expect(enter.defaultPrevented).toBe(true);
      expect([printName(S.world, 1), S.world.blueprints[1]?.name]).toEqual(["Blueprint 2", undefined]);
      const [sent] = await sentTo(fake, 1);
      expect(sent).toMatchObject({ do: "saveBlueprint", slot: 1 });
      expect(sent).not.toHaveProperty("name");
    });
  });
});

describe("a field drawn again while it is typed in", () => {
  test("Save's: as when something said goes, it keeps the field, what is typed, the caret and the focus, and no key after it reaches the Works", async () => {
    await opened(yard(), 1000);
    setTool("select");
    markStart(...xy(4, 2));
    markOver(...xy(5, 2));
    markEnd();
    await onPage((hand) => {
      askSave();
      const f = field(hand);
      f.focus();
      type(f, "Mill row");
      f.setSelectionRange(4, 4);
      // Something said for a few seconds, and then gone: the line is drawn twice more.
      drawHand({ ...handPrint(), line: { text: "Not enough Coins.", bad: true } });
      drawHand(handPrint());
      expect([field(hand) === f, f.value, f.selectionStart, Object.is(document.activeElement, f)]).toEqual([
        true,
        "Mill row",
        4,
        true,
      ]);
      // The next key goes into the field, which the Works' keys leave alone (`typing`, as `input.ts` asks).
      expect(typing({ target: document.activeElement })).toBe(true);
    });
  });
});

describe("Copy code, the browser refusing to copy", () => {
  test("shows the code under the name of the blueprint it is the code of, whatever that place holds by then", async () => {
    await opened(yard(), 1000);
    setTool("select");
    hold(0);
    const refuse = { now: (): void => {} };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: () =>
          new Promise<void>((_ok, no) => {
            refuse.now = () => no(new Error("not allowed"));
          }),
      },
    });
    try {
      await onPage(async (hand) => {
        drawHand(handPrint());
        click(buttonOf(hand, (b) => b.dataset.act === "copy-code"));
        // While the browser decides, the blueprint in place 0 comes to be called otherwise (Leaf's yard taken).
        const kept = S.world.blueprints[0];
        if (kept) S.world.blueprints[0] = { ...kept, name: "Something else" };
        refuse.now();
        await Bun.sleep(5);
        const title = document.getElementById("code")?.childNodes[0];
        expect(title?.textContent).toBe("Code for Blueprint 1");
        // Put away with the tool, while the page is still up.
        setTool(null);
      });
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});

describe("Save yard pressed with a blueprint being named", () => {
  test("puts the naming away, and its own field goes with that save: the next Save starts empty", async () => {
    await opened(yard(), 1000);
    setTool("select");
    await onPage((hand) => {
      rename(0);
      // As Save yard's button does: the hand moves on, and the line is drawn after it has.
      askSaveYard();
      expect(renaming()).toBe(-1);
      const f = field(hand);
      type(f, "Plan A");
      key(f, "Enter");
      expect(printName(S.world, 1)).toBe("Plan A");
      markStart(...xy(4, 2));
      markOver(...xy(5, 2));
      markEnd();
      askSave();
      expect(field(hand).value).toBe("");
    });
  });
});

describe("Rename", () => {
  test("is beside the bin for a blueprint in hand, named for whoever cannot see the pencil", async () => {
    await opened(yard(), 1000);
    setTool("select");
    hold(0);
    await onPage((hand) => {
      drawHand(handPrint());
      const b = buttonOf(hand, (n) => n.dataset.act === "rename");
      expect([b.getAttribute("aria-label"), b.className.split(" ")]).toEqual([
        "Rename this blueprint",
        expect.arrayContaining(["icon"]),
      ]);
      // The line says what is in hand by its name, once what another test said has gone.
      performance.now = () => 10_000;
      expect(handPrint().line.text).toMatch(/^Blueprint 1, /);
    });
  });

  test("puts the blueprint down and names it in place: Enter keeps the name as the rules clean it, here and on Leaf", async () => {
    const fake = await opened(yard(), 1000);
    setTool("select");
    hold(0);
    await onPage(async (hand) => {
      drawHand(handPrint());
      click(buttonOf(hand, (n) => n.dataset.act === "rename"));
      expect([S.group, renaming()]).toEqual([null, 0]);
      drawHand(handPrint());
      const [box] = hand.childNodes;
      expect(box?.className).toBe("say naming");
      // The place being named is lit, and the field has its name, chosen, and the focus.
      expect(handPrint().places[0]).toMatchObject({ name: "Blueprint 1", naming: true });
      const f = field(hand);
      expect([f.value, f.selectionEnd, Object.is(document.activeElement, f)]).toEqual(["Blueprint 1", 11, true]);
      type(f, "  Iron \u{200b}  line ");
      expect(key(f, "Enter").defaultPrevented).toBe(true);
      expect([renaming(), printName(S.world, 0)]).toEqual([-1, "Iron line"]);
      expect(await sentTo(fake, 1)).toEqual([expect.objectContaining({ do: "namePrint", slot: 0, name: "Iron line" })]);
      expect(fake.leaf.yard.blueprints[0]?.name).toBe("Iron line");
      drawHand(handPrint());
      expect(handPrint().places[0]).toMatchObject({ name: "Iron line", naming: false });
    });
  });

  test("Save keeps the name too; Escape and Cancel put the field away and send nothing", async () => {
    const fake = await opened(yard(), 1000);
    setTool("select");
    await onPage(async (hand) => {
      rename(0);
      drawHand(handPrint());
      type(field(hand), "Not this");
      expect(key(field(hand), "Escape").defaultPrevented).toBe(true);
      rename(0);
      drawHand(handPrint());
      type(field(hand), "Nor this");
      click(buttonOf(hand, (b) => b.getAttribute("aria-label") === "Cancel renaming"));
      expect([renaming(), printName(S.world, 0)]).toEqual([-1, "Blueprint 1"]);
      await Bun.sleep(20);
      expect(fake.leaf.commands).toEqual([]);
      rename(0);
      drawHand(handPrint());
      type(field(hand), "This one");
      click(buttonOf(hand, (b) => b.dataset.act === "save-name"));
      expect(printName(S.world, 0)).toBe("This one");
      expect(await sentTo(fake, 1)).toEqual([expect.objectContaining({ do: "namePrint", name: "This one" })]);
    });
  });

  test("drawn again while typed in, the line keeps the same field, what is typed, the caret and the focus", async () => {
    await opened(yard(), 1000);
    setTool("select");
    await onPage((hand) => {
      rename(0);
      drawHand(handPrint());
      const f = field(hand);
      type(f, "Half typed");
      f.setSelectionRange(4, 4);
      drawHand({ ...handPrint(), line: { text: "Something went wrong", bad: true } });
      expect([field(hand) === f, f.value, f.selectionStart, Object.is(document.activeElement, f)]).toEqual([
        true,
        "Half typed",
        4,
        true,
      ]);
      // What the line says that is wrong shows beside the field.
      expect(all(hand).some((n) => n.className === "why" && n.textContent === "Something went wrong")).toBe(true);
    });
  });

  test("takes no more characters than a name may have, and says how many are left once five or fewer are", async () => {
    await opened(yard(), 1000);
    setTool("select");
    await onPage((hand) => {
      rename(0);
      drawHand(handPrint());
      const f = field(hand);
      const left = (): string => all(hand).find((n) => n.className === "left")?.textContent ?? "";
      type(f, "a".repeat(18));
      expect([f.value.length, left()]).toEqual([18, ""]);
      type(f, "a".repeat(19));
      expect(left()).toBe("5 left");
      // 가 in its letters, as pasted text not yet composed has it, is one character.
      type(f, `${"a".repeat(23)}\u{1100}\u{1161}`);
      expect([f.value, left()]).toEqual([`${"a".repeat(23)}\u{1100}\u{1161}`, "0 left"]);
      type(f, `${"a".repeat(23)}\u{1F468}\u{200d}\u{1F469}\u{200d}\u{1F467}b`);
      expect([f.value, left()]).toEqual([`${"a".repeat(23)}\u{1F468}\u{200d}\u{1F469}\u{200d}\u{1F467}`, "0 left"]);
    });
  });
});

describe("a kept place", () => {
  test("says what its blueprint is called on its first line, as text, whatever it is called", async () => {
    const y = yard();
    must(y, { do: "namePrint", slot: 0, name: "<b>Mill</b> & belt" });
    await opened(y, 1000);
    setTool("select");
    await onPage((hand) => {
      drawHand(handPrint());
      const place = buttonOf(hand, (b) => b.dataset.place === "0");
      const name = all(place).find((n) => n.className === "name");
      expect([name?.textContent, name?.childNodes.length]).toEqual(["<b>Mill</b> & belt", 0]);
    });
  });
});

describe("what is typed in a field", () => {
  test("is the field's: the Works' keys leave it alone, and Enter and Escape go no further", async () => {
    await opened(yard(), 1000);
    setTool("select");
    await onPage((hand) => {
      rename(0);
      drawHand(handPrint());
      const f = field(hand);
      expect(typing({ target: f })).toBe(true);
      const r = key(f, "r");
      expect(r.defaultPrevented).toBe(false);
      expect(renaming()).toBe(0);
    });
  });
});

/** Waits until Leaf has had `n` commands and the page has heard its answers. */
async function settled(fake: FakeLeaf, n: number): Promise<void> {
  await sentTo(fake, n);
  await Bun.sleep(20);
}
/** Does a command to the page's copy and sends it, or the test fails. */
function doing(c: Parameters<typeof doNow>[0]): void {
  const done = doNow(c);
  if ("refused" in done) throw new Error(`${c.do} was refused: ${done.why}`);
}
/** What place 0 is called on the page's copy and on Leaf: null for nothing kept there. */
const calledOn = (fake: FakeLeaf): (string | null)[] =>
  [S.world, fake.leaf.yard].map((y) => (y.blueprints[0] ? printName(y, 0) : null));
/** The belt of place 0's blueprint, to keep again over it. */
const beltTiles = (): number[] => within(S.world, ...xy(4, 2), ...xy(4, 2));

describe("the names the page hears from Leaf", () => {
  test("renamed, then kept over with no name before Leaf answered: called by its place, as on Leaf", async () => {
    const fake = await opened(yard(), 1000);
    doing({ do: "namePrint", slot: 0, name: "Iron" });
    doing({ do: "saveBlueprint", slot: 0, tiles: beltTiles() });
    await settled(fake, 2);
    expect(calledOn(fake)).toEqual(["Blueprint 1", "Blueprint 1"]);
  });

  test("renamed, and kept over once Leaf has the rename: called by its place, as on Leaf", async () => {
    const fake = await opened(yard(), 1000);
    doing({ do: "namePrint", slot: 0, name: "Iron" });
    await until(() => fake.leaf.posts >= 1);
    doing({ do: "saveBlueprint", slot: 0, tiles: beltTiles() });
    await settled(fake, 2);
    expect(calledOn(fake)).toEqual(["Blueprint 1", "Blueprint 1"]);
  });

  test.each([
    ["pasted over", "Blueprint 1"],
    ["thrown away", null],
    ["renamed again", "Second"],
  ] as const)("renamed, then %s before Leaf answered: as Leaf keeps it", async (then, called) => {
    const fake = await opened(yard(), 1000);
    const code = S.world.blueprints[0] ? blueprintCode(S.world.blueprints[0]) : null;
    doing({ do: "namePrint", slot: 0, name: "First" });
    if (then === "pasted over") doing({ do: "pasteBlueprint", slot: 0, code: code ?? "" });
    else if (then === "thrown away") doing({ do: "deleteBlueprint", slot: 0 });
    else doing({ do: "namePrint", slot: 0, name: "  Second " });
    await settled(fake, 2);
    expect(calledOn(fake)).toEqual([called, called]);
  });

  test("a rename Leaf turns down has the page take Leaf's yard, and with it what Leaf keeps there", async () => {
    const fake = await opened(yard(), 1000);
    // Another of the member's pages threw the blueprint away: the page's copy still has it.
    fake.elsewhere({ do: "deleteBlueprint", slot: 0 });
    doing({ do: "namePrint", slot: 0, name: "Iron" });
    expect(printName(S.world, 0)).toBe("Iron");
    await until(() => S.world.blueprints[0] === null);
    expect(calledOn(fake)).toEqual([null, null]);
  });
});

describe("the page", () => {
  test("shows the name Leaf keeps, put on its copy from Leaf's notes", async () => {
    const fake = await opened(yard(), 1000);
    setTool("select");
    await onPage(async (hand) => {
      rename(0);
      drawHand(handPrint());
      type(field(hand), "Iron");
      key(field(hand), "Enter");
      // The copy holds another name before Leaf answers: Leaf's is the one it shows after.
      const kept = S.world.blueprints[0];
      if (kept) S.world.blueprints[0] = { ...kept, name: "Not Leaf's" };
      await sentTo(fake, 1);
      await until(() => printName(S.world, 0) === "Iron");
      expect(printName(S.world, 0)).toBe("Iron");
    });
  });

  test("in a visit, names nothing: there is no Rename, and naming does nothing", async () => {
    await opened(yard(), 1000);
    S.visiting = { id: "someone", name: "Someone" };
    try {
      expect(renameButton(0)).toEqual([]);
      rename(0);
      expect(renaming()).toBe(-1);
    } finally {
      S.visiting = null;
    }
  });
});
