/** What the game may send as text (core's `ToServer`), read as Leaf reads it: anything else is not read. */
import { Schema } from "effect";

const ToServerJson = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ t: Schema.Literal("join"), room: Schema.String }),
    Schema.Struct({ t: Schema.Literal("leave") }),
    Schema.Struct({ t: Schema.Literal("act"), kind: Schema.String, arg: Schema.String }),
    Schema.Struct({ t: Schema.Literal("ping"), c: Schema.Finite }),
    Schema.Struct({ t: Schema.Literal("about") }),
    Schema.Struct({ t: Schema.Literal("watch"), room: Schema.NullOr(Schema.String) }),
  ]),
);

/** A text frame from the game, as one of its messages; none for anything else. */
export const readText = Schema.decodeUnknownOption(ToServerJson);
