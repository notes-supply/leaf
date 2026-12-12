/**
 * The play server's crowd (`apps/api/test/play.ts --crowd <n>`) by name: a review tool (`pair.ts --homes`) stages one as
 * themself with the cookie `seq_session=as-<name, lower case>`.
 */
const CROWD_NAMES = [
  "Thistledown",
  "Brackenfoot",
  "Hollyhock",
  "Larkspur",
  "Cobblestep",
  "Dewberry",
  "Nettlebrook",
  "Rushlight",
  "Mapleshade",
  "Tansy",
  "Sorrelby",
  "Hazelnook",
  "Ashgrove",
  "Moonpetal",
  "Burrowby",
  "Clovermere",
  "Duskmoth",
  "Elderleaf",
  "Foxglove",
  "Gorseby",
  "Heathertop",
  "Primrose",
  "Juniper",
  "Kindlewood",
] as const;

/** The crowd's nth member's name: the names in turn, numbered from the second round on (Thistledown2). */
export const crowdName = (n: number): string =>
  `${CROWD_NAMES[n % CROWD_NAMES.length] ?? "Crowd"}${n < CROWD_NAMES.length ? "" : String(Math.floor(n / CROWD_NAMES.length) + 1)}`;
