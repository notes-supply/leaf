/** The town's own map, with the country shut: every place but the country's gate (`test/map-checks.ts`). */
import { townChecks } from "../../test/map-checks.ts";
import { PLACE_IDS } from "./rows.ts";

townChecks(
  "the town's map",
  PLACE_IDS.filter((id) => id !== "country"),
);
