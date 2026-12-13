import { DAMAGE, DECOR, DOORS, ROOMS, WINGS } from "@sequoia-leaf/core/interiors.ts";
import { Schema } from "effect";

import { PlayerUuid } from "../wire.ts";

const Tile = { x: Schema.Int, y: Schema.Int, turned: Schema.Boolean };
const Kind = Schema.Literals(DECOR);
const Door = Schema.Literals(DOORS);
const Fault = Schema.Literals(DAMAGE);
const Fitting = Schema.Struct({ ...Tile, kind: Kind, on: Schema.Boolean });
const Room = Schema.Struct({
  kind: Schema.Literals(ROOMS),
  parent: Schema.Int,
  door: Door,
  shut: Schema.Boolean,
  damage: Schema.Array(Fault),
  items: Schema.Array(Fitting),
});

export const Building = Schema.Struct({ rooms: Schema.Array(Room) });
const Change = Schema.Union([
  Schema.Struct({ action: Schema.Literal("door"), room: Schema.Int, shut: Schema.Boolean }),
  Schema.Struct({ action: Schema.Literal("build"), room: Schema.Int, door: Door, kind: Schema.Literals(WINGS) }),
  Schema.Struct({ action: Schema.Literal("repair"), room: Schema.Int, fault: Fault }),
  Schema.Struct({ action: Schema.Literal("place"), room: Schema.Int, kind: Kind, ...Tile }),
  Schema.Struct({ action: Schema.Literal("move"), room: Schema.Int, index: Schema.Int, ...Tile }),
  Schema.Struct({ action: Schema.Literals(["remove", "use"]), room: Schema.Int, index: Schema.Int }),
]);

export const CompanyBody = Schema.Union([
  Schema.Struct({ action: Schema.Literal("found") }),
  Schema.Struct({ action: Schema.Literals(["join", "decline", "leave"]), id: Schema.Int }),
  Schema.Struct({
    action: Schema.Literals(["invite", "dismiss"]),
    id: Schema.Int,
    rev: Schema.Int,
    player: PlayerUuid,
  }),
  Schema.Struct({ action: Schema.Literal("edit"), id: Schema.Int, rev: Schema.Int, change: Change }),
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
