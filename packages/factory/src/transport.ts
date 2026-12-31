/**
 * 1D transport-line belt engine (`transport/`): compilation, open/loop segment & tunnel stepping,
 * single-tile junctions, readiness, the order things reach a fast merging carrier in (`arrival.ts`),
 * the end of a tick's handing on for fast carriers of one tile (`catchup.ts`).
 */
export { compileTransport } from "./transport/compile.ts";
export { catchUp } from "./transport/catchup.ts";
export { carrierRoom, drain, handIntoCarrier, readyCarrier, stepJunction } from "./transport/junction.ts";
export { farOnTurn } from "./transport/farline.ts";
export { stepSegment } from "./transport/line.ts";
export { stepTunnel } from "./transport/tunnel.ts";
export {
  type CompiledTransport,
  type Delivery,
  EMPTY_LINE,
  EMPTY_TUNNEL,
  LEN_MASK,
  LOOP_BIT,
  MERGING,
  SINGLES,
  OPPOSED,
  PAIRED,
  TURNS,
  owes,
  targetAt,
  targetList,
  tileList,
  waitsOn,
} from "./transport/shared.ts";
