import { afterStart } from "./start.ts";

afterStart(() => import("./relayer-served.ts"));
