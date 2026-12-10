export const GAME_IDS = ["raid", "works", "town", "pulls", "critters"] as const;
export type GameId = (typeof GAME_IDS)[number];

export function gameId(name: string): GameId | undefined {
  return GAME_IDS.find((id) => id === name);
}
