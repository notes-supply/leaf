import { BROWSERS, FEEDBACK_MOST, FEEDBACK_PAGES } from "@sequoia-leaf/core";
import { Schema } from "effect";

/** What a member sends from a page's "Tell us what broke": the text, and the page, its build and browser family. */
export const FeedbackBody = Schema.Struct({
  text: Schema.String.check(Schema.isBetweenLength(1, FEEDBACK_MOST)),
  page: Schema.Literals(FEEDBACK_PAGES),
  version: Schema.String.check(Schema.isMaxLength(64)),
  browser: Schema.Literals(BROWSERS),
});

export const FeedbackSent = Schema.Struct({ id: Schema.Int, at: Schema.String });

/** What staff read: each one newest first, with the member's display name. */
export const FeedbackRead = Schema.Struct({
  feedback: Schema.Array(
    Schema.Struct({
      id: Schema.Int,
      at: Schema.String,
      player: Schema.Struct({ id: Schema.String, name: Schema.String }),
      page: Schema.String,
      version: Schema.String,
      browser: Schema.String,
      text: Schema.String,
    }),
  ),
});
