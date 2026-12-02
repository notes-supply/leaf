/**
 * 1D transport-line belt engine (`transport/`): compilation, open/loop segment & tunnel stepping,
 * single-tile junctions, readiness, and fair high-speed merge pulling.
 */
export { compileTransport } from "./transport/compile.ts";
export { carrierRoom, handIntoCarrier, pullMerges, readyCarrier, stepJunction } from "./transport/junction.ts";
export { stepSegment } from "./transport/line.ts";
export { farOnTurn, stepTunnel } from "./transport/tunnel.ts";
export {
  type CompiledTransport,
  type Delivery,
  LEN_MASK,
  LOOP_BIT,
  targetAt,
  targetList,
  tileList,
} from "./transport/shared.ts";
