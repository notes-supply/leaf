import { afterStart } from "./start.ts";

afterStart(() => import("./measurer-served.ts"));
