import { Schema } from "effect";

const ToServerJson = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ t: Schema.Literal("street") }),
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
