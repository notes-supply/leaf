# The country, as rules

What joins the seeded land (`@sequoia-leaf/land`) to the Works (`@sequoia-leaf/factory`):
`docs/COUNTRY.md`, section 4. A rules package: it imports the land (and, later, the factory),
nothing of the kit or an app, and reads no DOM. For now it holds only what Leaf and the page must
agree on about the country's plan. Site lands (`siteLand`, section 6) come here next.

## What to read for which work

| To work on                                                      | Read                                          |
| --------------------------------------------------------------- | --------------------------------------------- |
| the seed, the game the land is made under, which towns are open | `src/plan.ts`                                 |
| the name of every part of the plan, where a page fetches a part | `src/plan.ts` (`PARTS`, `isPart`, `partPath`) |
| how Leaf works the parts out, keeps them and serves them        | `apps/api/src/country/` (its module headers)  |
| how the page fetches them and opens the region                  | `apps/works/src/country.ts`                   |
| the parts themselves, as bytes                                  | `packages/land/README.md`, "The plan's parts" |

## Commands

```sh
bun test       # the names, in `bun run verify`
bun run pins   # that the seed's base has `TOWNS` towns (bakes the base into .cache/plans: about a minute)
```

## The plan

- **The seed** is `COUNTRY_SEED`, 14. The survey of seeds 1 to 16 (`packages/land/tools/survey.ts`)
  counted, for the capital's home sites, how many hold each stamp of the guild land with 4 tiles
  clear of the outline. No seed has 30 sites that hold the whole guild land (144 by 108); the most
  is 6 (seed 4). Of the seeds with a river near the capital (14, 15 and 2), 14 has the river nearest
  (89 tiles) and the most sites for the second ring (396); the third ring 143.
- **The game** is the land's `STARTER`. The plan's mark (`STARTER.planMark`) is in every part's
  address, so a browser keeps a part for good.
- **Open towns** (`OPEN_TOWNS`): the capital alone.
- **The parts** (`PARTS`), 301 of them: `waters`, `base`, `map-region`, `map-town`, `town-0` to
  `town-40`, and `stretch-<i>-<j>` for `i` and `j` from 0 to 15. Leaf serves each at
  `/plan/<mark>/<seed>/<part>` (`partPath`).
