/**
 * The command that sets a Study (`kinds/study.ts`), an entry of the command table (`COMMANDS`, `commands.ts`) kept
 * here: its switch, on to take any goods toward research at their worth, off to take folios alone. Off on every Study
 * till its owner turns it on (13-12): nothing a member built changes till they ask. Refused `not_a_study` on a tile
 * with no Study.
 */
import { setStudyGoods } from "./build.ts";
import type { Spec } from "./commands.ts";
import { done } from "./did.ts";
import { type At, spot } from "./fields.ts";

/** What it carries: whether the Study takes any goods. */
export interface StudyCarries {
  studyGoods: At & { readonly on: boolean };
}

/** The Study's command, by name. */
export const STUDY_COMMANDS: { readonly [D in keyof StudyCarries]: Spec<D> } = {
  studyGoods: {
    refused: "not_a_study",
    read: (v, f) => (f.spot && typeof v.on === "boolean" ? { do: "studyGoods", on: v.on, ...f.spot } : null),
    write: (a) => ({ on: a.on, ...spot(a) }),
    act: (y, a, _coins, no) => (setStudyGoods(y, a.x, a.y, a.on) ? done() : no("There is no Study there")),
  },
};
