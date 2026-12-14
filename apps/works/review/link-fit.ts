/** Check the lines as drawn. A shared stem is legible only for a fork or a
 * join. Two unrelated links must not touch or share the same gutter. */
interface Dot {
  readonly x: number;
  readonly y: number;
}
export interface StepBox {
  readonly id: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export function linkFit(boxes: readonly StepBox[], lines: readonly (readonly Dot[])[], gap: number) {
  interface Line {
    from: StepBox;
    to: StepBox;
    left: number;
    right: number;
    top: number;
    bottom: number;
  }
  const findings = new Set<string>();
  const ends = (p: Dot | undefined) =>
    p && boxes.find((b) => b.left <= p.x && p.x <= b.right && b.top <= p.y && p.y <= b.bottom);
  for (const [i, b] of boxes.entries())
    for (const a of boxes.slice(0, i)) {
      if (
        Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
        Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
      )
        findings.add(a.id + " overlaps " + b.id);
    }
  const seen: Line[] = [];
  for (const points of lines) {
    const from = ends(points[0]);
    const to = ends(points.at(-1));
    if (!from || !to || from === to) {
      findings.add("link misses a study");
      continue;
    }
    const label = from.id + " to " + to.id;
    for (const [i, p] of points.entries()) {
      const q = points[i + 1];
      if (!q || (p.x === q.x && p.y === q.y)) continue;
      const left = Math.min(p.x, q.x);
      const right = Math.max(p.x, q.x);
      const top = Math.min(p.y, q.y);
      const bottom = Math.max(p.y, q.y);
      for (const b of boxes) {
        if (b === from || b === to) continue;
        if (right > b.left && left < b.right && bottom > b.top && top < b.bottom)
          findings.add(label + " crosses " + b.id);
      }
      for (const a of seen) {
        if (a.from === from || a.to === to || a.from === to || a.to === from) continue;
        const across = Math.min(a.right, right) - Math.max(a.left, left);
        const down = Math.min(a.bottom, bottom) - Math.max(a.top, top);
        if ((across >= 0 && down >= 0) || (across > gap && down > -gap) || (down > gap && across > -gap))
          findings.add(label + " touches " + a.from.id + " to " + a.to.id);
      }
      seen.push({ from, to, left, right, top, bottom });
    }
  }
  return [...findings];
}
