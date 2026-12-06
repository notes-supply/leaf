/** The checkpoint worker (`checkpointer-served.ts`): its modules are loaded after Bun's start-up collection (`afterStart`, `workers/start.ts`). */
import { afterStart } from "./start.ts";

afterStart(() => import("./checkpointer-served.ts"));
