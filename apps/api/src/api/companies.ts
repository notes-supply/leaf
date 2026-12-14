import { DAMAGE, DECOR, DOORS, FIXTURES, FLOORS, ROOMS, SEALS, WALLS, WINGS } from "@sequoia-leaf/core/interiors.ts";
import { Schema } from "effect";

import { PlayerUuid } from "../wire.ts";

const Tile = { x: Schema.Int, y: Schema.Int, turned: Schema.Boolean };
const Kind = Schema.Literals(DECOR);
const Door = Schema.Literals(DOORS);
const Fault = Schema.Literals(DAMAGE);
const Fitting = Schema.Struct({ ...Tile, kind: Kind, on: Schema.Boolean });
const Plot = Schema.Struct({ x: Schema.Int, y: Schema.Int, w: Schema.Int, h: Schema.Int, level: Schema.Int });
const Opening = Schema.Struct({ x: Schema.Int, y: Schema.Int, span: Schema.Int });
const Mosaic = Schema.Array(Schema.Array(Schema.NullOr(Schema.Literals(FLOORS))));
const Finish = {
  mosaic: Schema.optionalKey(Mosaic),
  mounts: Schema.optionalKey(Schema.Array(Schema.Struct({ kind: Schema.Literals(FIXTURES), x: Schema.Int }))),
  name: Schema.optionalKey(Schema.String),
  floor: Schema.Literals(FLOORS),
  wall: Schema.Literals(WALLS),
};
const Contents = {
  kind: Schema.Literals(ROOMS),
  parent: Schema.Int,
  door: Door,
  shut: Schema.Boolean,
  damage: Schema.Array(Fault),
  items: Schema.Array(Fitting),
};
export const OriginalBuilding = Schema.Struct({
  rooms: Schema.Array(Schema.Struct({ ...Contents, plot: Schema.optionalKey(Schema.Never) })),
});
const Room = Schema.Struct({
  ...Contents,
  ...Finish,
  plot: Plot,
  entry: Opening,
  seal: Schema.optionalKey(Schema.Literals(SEALS)),
});
const Link = Schema.Struct({ a: Schema.Int, b: Schema.Int, entry: Opening });
export const Building = Schema.Struct({
  rooms: Schema.Array(Room),
  links: Schema.optionalKey(Schema.Array(Link)),
  stored: Schema.optionalKey(Schema.Array(Room)),
});
const Change = Schema.Union([
  Schema.Struct({ action: Schema.Literal("door"), room: Schema.Int, shut: Schema.Boolean }),
  Schema.Struct({
    action: Schema.Literal("build"),
    room: Schema.Int,
    door: Door,
    kind: Schema.Literals(WINGS),
    plot: Schema.optionalKey(Plot),
    entry: Schema.optionalKey(Opening),
    furnished: Schema.optionalKey(Schema.Boolean),
    source: Schema.optionalKey(
      Schema.Union([
        Schema.Struct({ from: Schema.Literals(["copy", "stored"]), index: Schema.Int }),
        Schema.Struct({ from: Schema.Literal("old") }),
      ]),
    ),
  }),
  Schema.Struct({ action: Schema.Literal("reshape"), room: Schema.Int, door: Door, plot: Plot, entry: Opening }),
  Schema.Struct({ action: Schema.Literal("finish"), room: Schema.Int, ...Finish }),
  Schema.Struct({ action: Schema.Literal("connect"), room: Schema.Int, to: Schema.Int, entry: Opening }),
  Schema.Struct({ action: Schema.Literal("wall"), room: Schema.Int, to: Schema.Int }),
  Schema.Struct({ action: Schema.Literals(["discover", "conceal", "store"]), room: Schema.Int }),
  Schema.Struct({ action: Schema.Literal("repair"), room: Schema.Int, fault: Fault }),
  Schema.Struct({ action: Schema.Literal("place"), room: Schema.Int, kind: Kind, ...Tile }),
  Schema.Struct({
    action: Schema.Literal("move"),
    room: Schema.Int,
    to: Schema.optionalKey(Schema.Int),
    index: Schema.Int,
    ...Tile,
  }),
  Schema.Struct({ action: Schema.Literals(["remove", "use"]), room: Schema.Int, index: Schema.Int }),
]);

const Edit = Schema.Struct({ action: Schema.Literal("edit"), id: Schema.Int, rev: Schema.Int, change: Change });
export const OfficeBody = Schema.Union([
  Schema.Struct({ action: Schema.Literal("enter"), id: Schema.optionalKey(Schema.Int) }),
  Edit,
]);
export type OfficeBody = typeof OfficeBody.Type;

export const CompanyBody = Schema.Union([
  Schema.Struct({ action: Schema.Literal("found") }),
  Schema.Struct({ action: Schema.Literals(["join", "decline", "leave"]), id: Schema.Int }),
  Schema.Struct({
    action: Schema.Literals(["invite", "dismiss"]),
    id: Schema.Int,
    rev: Schema.Int,
    player: PlayerUuid,
  }),
  Edit,
]);
export type CompanyBody = typeof CompanyBody.Type;

export const CompanyKey = Schema.Struct({
  id: Schema.Int,
  founder: PlayerUuid,
  role: Schema.Literals(["founder", "invited", "employee"]),
});
export const CompaniesListed = Schema.Struct({ companies: Schema.Array(CompanyKey) });
export const Employee = Schema.Struct({ player: PlayerUuid, joined: Schema.Boolean });
export const Headquarters = Schema.Struct({
  personal: Schema.optionalKey(Schema.Struct({ tier: Schema.Int, offices: Schema.Array(Schema.Int) })),
  id: Schema.Int,
  rev: Schema.Int,
  founder: PlayerUuid,
  roster: Schema.Array(Employee),
  building: Building,
});
export type Headquarters = typeof Headquarters.Type;

/** A read at the current revision returns null, as does leaving or passing on an invitation. */
export const CompanyRead = Schema.Struct({ hq: Schema.NullOr(Headquarters) });

const Position = { room: Schema.Int, x: Schema.Int, y: Schema.Int };
export const Visiting = Schema.Struct({ ...Position, rev: Schema.Int });
export type Visiting = typeof Visiting.Type;
export const CompanyFloor = Schema.Struct({
  hq: Schema.NullOr(Headquarters),
  here: Schema.Array(Schema.Struct({ ...Position, player: PlayerUuid })),
});
export type CompanyFloor = typeof CompanyFloor.Type;
