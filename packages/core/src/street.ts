/** A page can name a destination or press a control. Only Leaf reports where somebody is. */
export type StreetInput =
  | { kind: "begin" | "closet" | "end" | "stop" | "close" | "use" }
  | { kind: "travel"; x: number; y: number; pvp?: number }
  | { kind: "steer" | "tap" | "wheel" | "strike" | "dodge"; x: number; y: number }
  | { kind: "reply" | "hail" | "wear" | "track" | "challenge" | "depart" | "gate"; index: number };

export interface StreetRequest {
  t: "street";
  seq: number;
  input: StreetInput;
}
