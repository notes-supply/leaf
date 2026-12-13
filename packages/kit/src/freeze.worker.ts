import { type FreezeReport, PAGE_ERRORS_PATH } from "@sequoia-leaf/core/page-errors.ts";

import { watchSilence } from "./silence.ts";
import { workerSide } from "./worker.ts";

const heard = watchSilence((report) => {
  void fetch(PAGE_ERRORS_PATH, {
    method: "POST",
    credentials: "omit",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(report),
  }).catch(() => undefined);
});
workerSide((value) => heard(value as FreezeReport | null));
