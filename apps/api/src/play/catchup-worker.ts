/** The catch-up worker (`catchup-served.ts`): its modules are loaded after Bun's start-up collection (`afterStart`, `workers/start.ts`). */
import { afterStart } from "../workers/start.ts";

afterStart(() => import("./catchup-served.ts"));
