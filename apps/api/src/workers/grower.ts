import { afterStart } from "./start.ts";

afterStart(() => import("./grower-served.ts"));
