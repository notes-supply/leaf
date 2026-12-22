import { expect, test } from "bun:test";

import { scope } from "@sequoia-leaf/kit/scope.ts";
import { aPage, standin } from "@sequoia-leaf/kit/standin.ts";

import { openThanks, readThanks, type Thanks } from "./thanks.ts";

const title = "The notice on the green";
const board: Thanks = {
  title,
  from: "The night watch",
  plaques: [
    { name: "Dandelion", text: "A first line.\r\n\nAnother one.  A last one. ", site: null },
    { name: "Bluebell", text: "Longer than a line. ".repeat(30), site: 0 },
    { name: "Rose", text: "e\u0301".repeat(300), site: 218 },
    { name: "Olive", text: "👩‍🏭".repeat(120), site: null },
  ],
};
test("read each letter unchanged, then visit the first author with a yard", async () => {
  const page = aPage();
  const net = standin({ "GET /v1/game/world/thanks": { status: 200, body: board } });
  const life = scope();
  const visits: number[] = [];
  try {
    await openThanks(life, (site) => visits.push(site));
    const { body } = page;
    expect(body.querySelector("h2")?.textContent).toBe(board.title);
    expect(body.querySelectorAll("h3").map((h) => h.textContent)).toEqual(board.plaques.map((p) => p.name));
    expect(body.querySelectorAll("p").map((p) => p.textContent)).toEqual([
      ...board.plaques.map((p) => p.text),
      board.from,
    ]);
    const links = body.querySelectorAll("button").filter((b) => b.textContent === "See their yard");
    expect(links).toHaveLength(2);
    links[0]?.dispatchEvent(new Event("click"));
    expect(visits).toEqual([0]);
    expect(body.querySelector("article")).toBeNull();
  } finally {
    life.close();
    net.done();
    page.done();
  }
});
test("a full board keeps all long inscriptions and both ends of a signed letter", () => {
  const full = {
    title: "T".repeat(60),
    from: "S".repeat(120),
    plaques: Array.from({ length: 40 }, (_, i) => ({
      name: String(i).padStart(32, "A"),
      text: "W".repeat(600),
      site: i,
    })),
  };
  const verified = readThanks(full);
  expect(verified).toEqual(full);
});
test("a malformed plaque never turns a signed letter into a partial one", () => {
  expect(readThanks({ ...board, plaques: [board.plaques[0], null, board.plaques[1]] })).toBeNull();
  expect(readThanks({ ...board, plaques: [{ name: "A", text: "B", site: 1.5 }] })).toBeNull();
  expect(readThanks(board)).toEqual(board);
});
