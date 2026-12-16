/** A page can name a destination or press a control. Only Leaf reports where somebody is. */
export type StreetInput =
  | { kind: "begin" | "end" | "stop" | "close" | "use" | "hall" }
  | { kind: "steer" | "tap" | "wheel"; x: number; y: number }
  | { kind: "reply" | "route" | "hail"; index: number };

export interface StreetRequest {
  t: "street";
  seq: number;
  input: StreetInput;
}
