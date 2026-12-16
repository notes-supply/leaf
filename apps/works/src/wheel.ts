/** A mouse notch moves one step. A trackpad can send many tiny pixel
 * deltas per gesture, including pinch-as-Ctrl-wheel on a laptop. */
export function wheelSteps() {
  let last = -Infinity;
  let amount = 0;
  return (e: Pick<WheelEvent, "deltaMode" | "deltaY" | "ctrlKey" | "timeStamp">): number => {
    if (!e.deltaY) return 0;
    const step = -Math.sign(e.deltaY);
    const delta = e.deltaMode === 0 ? e.deltaY / (e.ctrlKey ? 10 : 48) : -step;
    if (e.timeStamp - last > 180 || amount * delta < 0) amount = 0;
    last = e.timeStamp;
    amount += delta;
    if (Math.abs(amount) < 1) return 0;
    amount = Math.abs(delta) >= 1 ? 0 : amount + step;
    return step;
  };
}
