import { Context } from "effect";

export const LeafInstance = Context.Reference<string>("leaf/Instance", {
  defaultValue: () => crypto.randomUUID(),
});
