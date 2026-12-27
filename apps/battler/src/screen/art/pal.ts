import { BARK, CORAL, CREAM, EARTH, GOLD, GREEN, LEAF, PAPER, SKY, STONE, WATER } from "@sequoia-leaf/kit/palette.ts";
import type { ComponentId } from "@sequoia-leaf/raid/content/items.ts";
import type { TraitId } from "@sequoia-leaf/raid/content/traits.ts";

export const COMPONENT_TONE: Readonly<Record<ComponentId, { readonly shade: string; readonly light: string }>> = {
  thorn: { shade: "#b0483a", light: CORAL },
  plume: { shade: GOLD[0], light: GOLD[1] },
  glowcap: { shade: WATER[1], light: WATER[2] },
  bark: { shade: EARTH[0], light: EARTH[2] },
  chestnut: { shade: GREEN[2], light: GREEN[4] },
  knife: { shade: STONE[2], light: CREAM },
};

export const TRAIT_COLOUR: Readonly<Record<TraitId, string>> = {
  ember: CORAL,
  moss: GREEN[4],
  mist: WATER[3],
  burrow: EARTH[2],
  feather: "#e9d8b8",
  crab: "#b0483a",
  gnome: SKY[4],
  graid: GOLD[2],
  grooter: PAPER[2],
  huddle: WATER[2],
  canopy: BARK[3],
  lhz: "#6fb0e8",
  noler: "#ffe7a3",
  bulwark: STONE[3],
  fang: "#f4a08c",
  slinger: GOLD[0],
  sage: SKY[3],
  mender: LEAF,
  sneak: SKY[2],
  chorus: "#e88fb4",
  greg: GREEN[3],
  rooted: GREEN[2],
  stowaway: BARK[4],
  crafter: STONE[2],
};
