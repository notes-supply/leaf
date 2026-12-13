import { afterStart } from "./start.ts";

afterStart(() => import("./silence.ts"));
