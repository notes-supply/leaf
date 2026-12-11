/**
 * Answering an interaction with a card (`critter-cards.ts`), as Critters and its trades do: within Discord's 3 s when it
 * can, a refusal privately and a card in one go with its picture; past that, the answer is put off (seen by whom it was
 * going to be) and sent when it is ready. A card's picture, and a match's clip, are the renderer's (`videos.ts`).
 */
import { Clock, Effect, Exit, Fiber, Option } from "effect";

import { Tuning } from "../tuning/tuning.ts";
import { ANSWER_WITHIN, answering, type Asked, EPHEMERAL, pace, userOf, withFile } from "./answering.ts";
import { type Card, payloadOf } from "./critter-cards.ts";
import { Renderer } from "./videos.ts";

/** What a handler answers: a refusal by its code, words said to the player alone, a card, or a modal to open. */
export type Reply =
  { readonly refused: string } | { readonly told: string } | { readonly card: Card } | { readonly modal: unknown };
type Sent = { readonly name: string; readonly type: string; readonly bytes: Uint8Array } | null;
type Drawn = Exclude<Reply, { readonly card: Card }> | { readonly card: Card; readonly file: Sent };

/** Words to the player alone, as the first answer to an interaction. */
const alone = (content: string) => ({
  type: 4,
  data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } },
});
/** What a reply that is no card says, in `words` for a refusal's code. */
const saidOf = (done: Drawn, words: (code: string) => string): string =>
  "refused" in done ? words(done.refused) : "told" in done ? done.told : words("unreadable");

/** The answering of `what` (its logs), saying a refusal's code in `words`. */
export const replying = (what: string, words: (code: string) => string) =>
  Effect.gen(function* () {
    const talk = yield* answering(what);
    const renderer = yield* Renderer;
    const tuning = yield* Tuning;
    const clips = pace();

    const pictured = (card: Card): Effect.Effect<Drawn> =>
      card.picture === null
        ? Effect.succeed({ card, file: null })
        : Effect.map(renderer.picture(card.picture, tuning.discord().waiting), (bytes) => ({
            card,
            file: bytes === null ? null : { name: "critters.png", type: "image/png", bytes },
          }));
    /**
     * A card with a match's clip is sent with the clip, as many a minute to a channel as pulls' videos, in its own
     * colour and words. With none (too many asked, or the renderer refused or failed) it is sent as it would be
     * without, with its picture: the match itself was settled before the clip was asked for.
     */
    const clipped = (asked: Asked, card: Card) =>
      Effect.gen(function* () {
        const clip = card.clip;
        if (clip === undefined) return yield* pictured(card);
        const tuned = tuning.discord();
        const now = yield* Clock.currentTimeMillis;
        const where = asked.channel_id ?? `dm:${userOf(asked)?.id ?? ""}`;
        const bytes = clips(tuned.videos_per_minute, where, now)
          ? yield* renderer.fight(clip.fight, tuned.waiting)
          : null;
        yield* Effect.logInfo(`discord_${what}_clip`).pipe(
          Effect.annotateLogs({ sent: bytes === null ? "picture" : "clip", bytes: bytes?.length ?? 0 }),
        );
        if (bytes === null) return yield* pictured(card);
        return {
          card: { ...card, colour: clip.colour, parts: clip.parts },
          file: { name: "critters.mp4", type: "video/mp4", bytes },
        } satisfies Drawn;
      });
    const draw = (asked: Asked, reply: Reply): Effect.Effect<Drawn> =>
      "card" in reply ? clipped(asked, reply.card) : Effect.succeed(reply);
    const send = (asked: Asked, card: Card, file: Sent, how: "new" | "update" | "edit" | "after") => {
      const payload = payloadOf(card, file === null ? null : file.name, how === "new" || how === "after");
      if (how === "edit") return talk.editOriginal(asked, withFile(payload, file));
      if (how === "after") return talk.followUp(asked, withFile(payload, file));
      return talk.callbackWith(asked, withFile({ type: how === "new" ? 4 : 7, data: payload }, file));
    };

    /** Answers `work` to an interaction: a command's (`pressed` false) or a press's on a card. */
    const answer = (asked: Asked, pressed: boolean, seenAlone: boolean, work: Effect.Effect<Reply>) =>
      Effect.gen(function* () {
        const decided = { alone: seenAlone, fresh: !pressed };
        const working = yield* Effect.forkChild(
          work.pipe(
            Effect.tap((reply) =>
              Effect.sync(() => {
                if ("card" in reply)
                  Object.assign(decided, { alone: reply.card.alone, fresh: !pressed || reply.card.fresh });
              }),
            ),
            Effect.flatMap((reply) => draw(asked, reply)),
            Effect.catchCause((cause) =>
              Effect.logWarning(`discord_${what}_failed`, cause).pipe(Effect.as<Drawn>({ refused: "unreadable" })),
            ),
          ),
        );
        const early = yield* Fiber.await(working).pipe(Effect.timeoutOption(ANSWER_WITHIN));
        if (Option.isSome(early) && Exit.isSuccess(early.value)) {
          const done = early.value.value;
          if ("modal" in done) return yield* talk.callback(asked, done.modal);
          if (!("card" in done)) return yield* talk.callback(asked, alone(saidOf(done, words)));
          return yield* send(asked, done.card, done.file, !pressed || done.card.fresh ? "new" : "update");
        }
        // A new message, seen by whom the answer is for as far as it is known; or the pressed one, to be edited.
        const putOffNew = decided.fresh;
        yield* talk.callback(
          asked,
          putOffNew ? { type: 5, data: { flags: decided.alone ? EPHEMERAL : 0 } } : { type: 6 },
        );
        const done = yield* Fiber.join(working);
        if ("card" in done)
          return yield* send(asked, done.card, done.file, putOffNew || !done.card.fresh ? "edit" : "after");
        if (putOffNew) yield* talk.deleteOriginal(asked);
        yield* talk.tellAlone(asked, saidOf(done, words));
      });

    return {
      talk,
      answer,
      /** A refusal by its code, said to the player alone as the first answer. */
      refuse: (asked: Asked, code: string) => talk.callback(asked, alone(words(code))),
    };
  });
