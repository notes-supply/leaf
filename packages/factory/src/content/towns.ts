export const TOWN_BUILDS = {
  /** What a good a town builds with sells for there, in times what the depot pays for it. */
  pays: 2,
  builds: {
    capital: ["tarmac", "sleeper", "varnish"],
    crossing: ["tarmac", "sleeper", "varnish"],
    "wood-edge": ["lattice", "dish"],
    open: ["lattice", "dish"],
    harbour: ["hull", "steelhull"],
    hills: ["girder", "turbine"],
  } as Readonly<Record<string, readonly string[]>>,
} as const;
