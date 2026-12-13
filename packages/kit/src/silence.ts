import type { FreezeReport } from "@sequoia-leaf/core/page-errors.ts";

import { type Release, Scope } from "./scope.ts";

/** One alarm per unanswered stretch. A hidden tab disarms it. */
export function watchSilence(send: (report: FreezeReport) => void, ms = 5000) {
  const scope = new Scope();
  let cancel: Release | undefined;
  return (last: FreezeReport | null) => {
    cancel?.();
    if (last) cancel = scope.after(ms, () => send(last));
  };
}
