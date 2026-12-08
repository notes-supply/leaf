import { afterStart } from "../workers/start.ts";

afterStart(() => import("./catchup-served.ts"));
