import { describe, expect, test } from "bun:test";

import { DISCORD_TOP, passTop } from "./top.ts";

/** A root's styles, as far as passing the top goes: its variables by name. */
const styles = (vars: Record<string, string> = {}) => ({
  vars: new Map(Object.entries(vars)),
  getPropertyValue(name: string): string {
    return this.vars.get(name) ?? "";
  },
  setProperty(name: string, value: string): void {
    this.vars.set(name, value);
  },
});

describe("Discord's top, from the town to a game in its frame", () => {
  test("is the town's, as the town has it", () => {
    const game = styles();
    passTop(styles({ [DISCORD_TOP]: " 48px" }), game);
    expect(game.getPropertyValue(DISCORD_TOP)).toBe("48px");

    passTop(styles({ [DISCORD_TOP]: "59px" }), game);
    expect(game.getPropertyValue(DISCORD_TOP)).toBe("59px");
  });

  test("leaves the game's as it is where the town has none", () => {
    const fresh = styles();
    passTop(styles(), fresh);
    expect(fresh.vars.has(DISCORD_TOP)).toBe(false);

    const told = styles({ [DISCORD_TOP]: "48px" });
    passTop(styles({ [DISCORD_TOP]: "  " }), told);
    expect(told.getPropertyValue(DISCORD_TOP)).toBe("48px");
  });

  test("is Discord's variable, as its mobile guide names it", () => {
    expect(DISCORD_TOP).toBe("--discord-safe-area-inset-top");
  });
});
