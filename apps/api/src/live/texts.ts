import { Schema } from "effect";

const Street = Schema.Struct({
  t: Schema.Literal("street"),
  seq: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 0x7fffffff })),
  input: Schema.Union([
    Schema.Struct({ kind: Schema.Literals(["begin", "closet", "end", "stop", "close", "use"]) }),
    Schema.Struct({
      kind: Schema.Literal("travel"),
      x: Schema.Finite,
      y: Schema.Finite,
      pvp: Schema.optionalKey(Schema.Int),
    }),
    Schema.Struct({
      kind: Schema.Literals(["tap", "steer", "wheel", "strike", "dodge"]),
      x: Schema.Finite,
      y: Schema.Finite,
    }),
    Schema.Struct({
      kind: Schema.Literals(["reply", "hail", "wear", "track", "challenge", "depart", "gate"]),
      index: Schema.Int,
    }),
  ]),
});
const ToServerJson = Schema.fromJsonString(
  Schema.Union([
    Street,
    Schema.Struct({ t: Schema.Literal("join"), room: Schema.String }),
    Schema.Struct({ t: Schema.Literal("leave") }),
    Schema.Struct({ t: Schema.Literal("act"), kind: Schema.String, arg: Schema.String }),
    Schema.Struct({ t: Schema.Literal("ping"), c: Schema.Finite }),
    Schema.Struct({ t: Schema.Literal("about") }),
    Schema.Struct({ t: Schema.Literal("watch"), room: Schema.NullOr(Schema.String) }),
    Schema.Struct({ t: Schema.Literal("say"), c: Schema.Finite, text: Schema.String }),
    Schema.Struct({
      t: Schema.Literal("use"),
      c: Schema.Finite,
      item: Schema.String,
      text: Schema.optionalKey(Schema.String),
    }),
  ]),
);

export const readText = Schema.decodeUnknownOption(ToServerJson);
