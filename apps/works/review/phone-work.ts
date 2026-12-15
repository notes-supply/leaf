/** Build on the open ground beside the depot, then buy a neighbouring plot by touch. */
import { button, centre, type Journey } from "../../../packages/kit/tools/journey.ts";

const mill = "(({x,y,w,h}) => win.worksScreenAt(x+w/2-2,y+h/2+1))(win.worksYardBox())";

const more = 'document.getElementById("more-books")';

/** Follow the book's actual position, including on an older --ref. */
export async function pressBook(j: Journey, label: string, target: string): Promise<void> {
  if (await j.read(`Boolean(${more}?.offsetWidth && !(${target})?.offsetWidth)`)) await j.press("More", more);
  await j.press(label, target);
}

/** Keep the direct actions under the same thumb, even when the drawer opens. */
export async function phoneBooks(j: Journey): Promise<void> {
  if (!(await j.read(`Boolean(${more})`))) return; // --ref before the drawer
  await j.input("phone", 360, 640);
  await j.until(
    "More clear of the tools and the hint",
    `(() => {
      const b = ${more}, r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 1));
    })()`,
  );
  await j.picture("phone-column");
  const at = await j.point(centre(more));
  const drawer = 'document.querySelector("#book-drawer")';
  await j.tap("More", at);
  await j.until(
    "More and its books have no badges and all their buttons are in reach",
    `(() => {
      const buttons = [...${drawer}.querySelectorAll('button')].filter(b => b.offsetWidth);
      if (${more}.dataset.n || buttons.some(b => b.dataset.n)) return false;
      return buttons.length > 0 && buttons.every(b => {
        const r = b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
    })()`,
  );
  await j.picture("phone-books");
  await j.tap("More again", at);
  await j.until(
    "the same button closed the drawer",
    `!${drawer}.offsetWidth && ${more}.getAttribute("aria-expanded") === "false"`,
  );
  const borders = 'document.querySelector("[data-toggle=borders]")';
  const before = await j.read(`${borders}.ariaPressed`);
  if (typeof before !== "string") throw Error("No plot border setting");
  await pressBook(j, "Plot borders", borders);
  await j.until("borders changed in place", `${borders}.ariaPressed !== "${before}"`);
  await j.press("Plot borders again", borders);
  await j.until("borders restored", `${borders}.ariaPressed === "${before}"`);
  await j.input("key", "Escape");
  await j.until("drawer closed", `!${drawer}.offsetWidth`);
  await j.press("More", more);
  await j.input("key", "t");
  await j.until(
    "Top yards by key",
    `!${drawer}.offsetWidth && document.querySelector('#panel[data-panel=board]:not([hidden])')`,
  );
  await j.input("key", "Escape");
  await j.until("book closed", 'document.querySelector("#panel").hidden');
  // Both books with counts are one tap away without opening More.
  await j.press("Research", 'document.querySelector("button[data-book=research]")');
  await j.until("research tree", 'document.querySelector(".study-chart")');
  await j.input("key", "Escape");
  await j.until("tree closed", 'document.querySelector("#panel").hidden');
  await j.press(
    "The yard",
    'document.querySelector("#books .bad:not([hidden]), #books [data-book=depot]:not([hidden])")',
  );
  await j.until("yard open", 'document.querySelector("#panel[data-panel=depot]:not([hidden])")');
  await j.input("key", "Escape");
  await j.until("yard closed", 'document.querySelector("#panel").hidden');
  await j.input("phone", 360, 800);
}

/** Use the tool shortcuts to bring the middle and both ends of a long strip into view. */
export async function phoneTools(j: Journey): Promise<void> {
  if (!(await j.read(`Boolean(${more})`))) return; // --ref before the phone changes
  const row = 'document.getElementById("tools")';
  async function fade(place: string, position: string) {
    await j.until(place, `((r) => ${position} && win.getComputedStyle(r).maskImage !== "none")(${row})`);
    return j.read(`win.getComputedStyle(${row}).maskImage`);
  }
  const first = await fade("first tool", "r.scrollLeft === 0");
  await j.input("key", "0");
  const middle = await fade("tools on either side", "r.scrollLeft > 0 && r.scrollLeft + r.clientWidth < r.scrollWidth");
  await j.input("key", "c");
  const last = await fade("Paint at the end", "r.scrollLeft + r.clientWidth === r.scrollWidth");
  await j.picture("phone-strip-end");
  await j.input("key", "1");
  const back = await fade("first tool back in view", "r.scrollLeft === 0");
  if (new Set([first, middle, last]).size !== 3 || first !== back) j.fail("The fade did not follow the tools");
  await j.input("key", "Escape");
}

async function thumbButton(j: Journey, name: string, b = button(name, "#hand button")): Promise<void> {
  await j.until(`${name} within reach`, `${centre(b)} && ${b}.offsetHeight >= 44 && ${b}.offsetWidth >= 44`);
}

/** Make the edits after claiming the home, which clears any history on the old land. */
export async function phoneHistory(j: Journey): Promise<void> {
  const belts = 'win.worksPieces("Belt").length';
  const splitters = 'win.worksPieces("Splitter").length';
  const n = Number(await j.read(belts));
  const m = Number(await j.read(splitters));
  async function place(dx: number, dy: number) {
    const p = await j.point(`(({x,y})=>win.worksYardAt(x+${dx},y+${dy}))(win.worksPieces("Depot")[0])`);
    await j.input("tap", p.x, p.y);
    await j.input("tap", p.x, p.y);
  }
  await j.press("Splitter");
  await place(-2, 0);
  await j.until("a paid splitter", `${splitters} === ${m + 1}`);
  await j.press("Belt");
  /* oxlint-disable no-await-in-loop -- each tap checks the piece left by the previous one */
  for (let i = 0; i < 5; i++) {
    await place(i - 2, -2);
    await j.until("one more belt", `${belts} === ${n + i + 1}`);
  }
  // Keep the belt in hand, with Rotate still in place.
  async function finger(way: string) {
    const b = button(way, "#yard-history button:enabled");
    await thumbButton(j, way, b);
    const at = await j.point(centre(b));
    return () => j.input("tap", at.x, at.y);
  }
  const preview = 'document.querySelector("#yard-history [role=status]:not([hidden])")';
  const undo = await finger("Undo");
  await undo();
  await j.until("first belt preview", preview);
  await j.until("a pause closes the card", `!${preview}`);
  await undo();
  await j.until("a fresh look after the pause", `${belts} === ${n + 5} && ${preview}`);
  for (let i = 5; i > 0; i--) {
    await undo();
    await j.until("one belt taken up and the next step visible", `${belts} === ${n + i - 1} && ${preview}`);
  }
  await undo();
  if ((await j.read(splitters)) !== m + 1) throw Error("The splitter refund needed a separate look");
  await undo();
  await j.until("splitter removed", `${splitters} === ${m}`);
  // The next step removes a dock with a route. A look must not open the confirmation.
  await undo();
  await j.until("dock warning", `${preview}?.querySelector(".k-coral")`);
  const redo = await finger("Redo");
  await redo();
  if ((await j.read(splitters)) !== m) throw Error("Redo spent Coins on its first tap");
  await redo();
  await j.until("splitter back", `${splitters} === ${m + 1}`);
  for (let i = 0; i < 5; i++) {
    await redo();
    await j.until("one belt put back", `${belts} === ${n + i + 1}`);
  }
  /* oxlint-enable no-await-in-loop */
}

export async function buildAndClock(j: Journey): Promise<void> {
  await j.press("Mill");
  await thumbButton(j, "Put away");
  await j.picture("phone-tool");
  const tile = await j.point(mill);
  await j.input("tap", tile.x, tile.y);
  await thumbButton(j, "Build");
  await j.picture("phone-aim");
  await j.press("Build", button("Build", "#hand button"));
  await j.until("the new Mill", button("Undo: Mill"));
  await thumbButton(j, "Put away");
  await j.picture("phone-built");
  await j.press("Put away");
  const placed = await j.point(mill);
  await j.input("tap", placed.x, placed.y);
  const clock = 'document.querySelector(".k-info.sheet .clk-open")';
  await thumbButton(j, "Clock", clock);
  await j.until(
    "the Mill's rates fit above the buttons",
    `(() => {
      const row = document.querySelector(".k-info.sheet .k-info-stats")?.getBoundingClientRect();
      const mid = document.querySelector(".k-info.sheet .k-info-mid")?.getBoundingClientRect();
      return row && mid && row.top >= mid.top && row.bottom <= mid.bottom;
    })()`,
  );
  await j.picture("phone-mill");
  await j.press("Clock", clock);
  const half = await j.point(centre("document.querySelector('.clk-rail .half')"));
  await j.input("tap", half.x, half.y);
  await j.until(
    "the clock change was applied",
    `${button("Undo: Mill")}?.getAttribute("aria-description")?.startsWith("Change speed")`,
  );
  const halfSpeed = 'document.querySelector(".clk-slide")?.ariaValueText === "50%"';
  await j.until("Mill running at half speed", halfSpeed);
  await j.picture("phone-clock");
  // Return to the machine, then tap Clock twice. The second press used to
  // move the slider at 360 px and press 100% at 412 px.
  const back = 'document.querySelector(".k-info-back")';
  await thumbButton(j, "Back", back);
  await j.press("Back", back);
  await thumbButton(j, "Clock", clock);
  const again = await j.point(centre(clock));
  await j.input("tap", again.x, again.y);
  await j.until("Clock reopened at half speed", halfSpeed);
  await j.input("tap", again.x, again.y);
  await j.picture("phone-clock-again");
  if (!(await j.read(halfSpeed))) j.fail("A second tap on Clock changed the Mill's speed");
  const close = button("Close", ".k-info button");
  await thumbButton(j, "Close", close);
  await j.press("Close", close);
}

export async function buyPlot(j: Journey): Promise<void> {
  // A sign can peek out beside a book. Chromium gives that tap to the book.
  // Pan until a whole thumb fits on the yard around the centre of a sign.
  const sign = `win.worksSaleSigns().map(p=>win.worksScreenAt(p.x,p.y))
    .find(({x,y})=>[[0,0],[-22,0],[22,0],[0,-22],[0,22]]
      .every(([dx,dy])=>document.elementFromPoint(x+dx,y+dy)?.id==='words'))`;
  if (!(await j.read(sign))) {
    const mid = await j.point("({x:win.innerWidth/2,y:win.innerHeight/2})");
    await j.input("down", mid.x, mid.y + 32);
    await j.input("move", mid.x - 24, mid.y + 26);
    await j.input("move", mid.x - 120, mid.y + 2);
    await j.input("up", mid.x - 120, mid.y + 2);
  }
  await j.until("a sale sign clear of the books", sign);
  const at = await j.point(sign);
  const before = await j.read("JSON.stringify(win.worksYardBox())");
  await j.picture("phone-sign");
  await j.input("tap", at.x, at.y);
  const buy = '[...document.querySelectorAll(".k-info button")].find(b=>b.innerText.startsWith("Buy for"))';
  await thumbButton(j, "Buy", buy);
  const clear = `!document.elementFromPoint(${at.x},${at.y})?.closest(".k-info")`;
  if (!(await j.read(clear))) j.fail("The plot card covered its sign press");
  await j.picture("phone-plot");
  const price = await j.point(centre(buy));
  // Two taps in the same place span the quarter-second card refresh.
  await j.input("tap", price.x, price.y, 180);
  const confirm = button("Press again to buy");
  await thumbButton(j, "Confirm purchase", confirm);
  await j.until(
    "confirmation under the finger",
    `${confirm}?.contains(document.elementFromPoint(${price.x},${price.y}))`,
  );
  await j.point(centre(confirm));
  await j.until("the purchase button lights up", `${confirm}?.getAttribute("aria-disabled") === null`);
  if (!(await j.read(clear))) j.fail("The price covered the opening tap");
  await j.picture("phone-price");
  await j.input("tap", price.x, price.y, 180);
  await j.until("the yard grew", `JSON.stringify(win.worksYardBox()) !== ${JSON.stringify(before)}`);
  await j.picture("phone-bought");
}
