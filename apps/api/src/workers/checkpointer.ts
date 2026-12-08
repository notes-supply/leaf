import { afterStart } from "./start.ts";

afterStart(() => import("./checkpointer-served.ts"));
