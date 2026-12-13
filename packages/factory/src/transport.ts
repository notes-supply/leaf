/**
 * 1D transport-line belt engine (`transport/`): compilation, open/loop segment & tunnel stepping,
 * single-tile junctions, readiness, the order things reach a fast merging carrier in (`arrival.ts`),
 * the end of a tick's handing on for fast carriers of one tile (`catchup.ts`), and the steps and
 * hand-offs of a yard where nothing merges fast (`plain.ts`, `stepSegmentPlain`).
 */
export { turnAfter } from "./transport/arrival.ts";
export { compileTransport } from "./transport/compile.ts";
export { catchUp } from "./transport/catchup.ts";
export { carrierRoom, drain, handIntoCarrier, readyCarrier, stepJunction } from "./transport/junction.ts";
export { farOnTurn } from "./transport/farline.ts";
export { stepSegment, stepSegmentPlain } from "./transport/line.ts";
export { stepTunnelPlain } from "./transport/plain.ts";
export { stepTunnel } from "./transport/tunnel.ts";
export {
  type CompiledTransport,
  type Delivery,
  LEN_MASK,
  LOOP_BIT,
  MERGING,
  owes,
  targetAt,
  targetList,
  tileList,
  waitsOn,
} from "./transport/shared.ts";
