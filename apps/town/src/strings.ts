import { lerp, type Pt } from "@sequoia-leaf/kit/util.ts";
import { type Piece, piece, piecesOf, type Strand } from "@sequoia-leaf/town/map/map.ts";

import { trunkHalf, TRUNKS, trunkTall } from "./ground.ts";

export function wire(s: Strand): Pt[] {
  const { from, to, sag } = s;
  const n = Math.max(2, Math.round(Math.hypot(to.x - from.x, to.y - from.y)));
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = { x: Math.round(lerp(from.x, to.x, t)), y: Math.round(lerp(from.y, to.y, t) + sag * 4 * t * (1 - t)) };
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    out.push(p);
  }
  return out;
}

export interface Tie {
  what: string;
  holds: (p: Pt) => boolean;
}

const edge = (what: string, x1: number, x2: number, y: number): Tie => ({
  what,
  holds: (p) => p.x >= x1 - 1 && p.x <= x2 + 1 && Math.abs(p.y - y) <= 1,
});

const trunk = (t: Piece): Tie => ({
  what: `the trunk at ${t.x},${t.y}`,
  holds: (p) => {
    const { hw, seed } = TRUNKS[t.look] ?? { hw: 0, seed: 0 };
    const tall = trunkTall(t.y);
    const row = p.y - t.y + tall - 1;
    return row >= 0 && p.y <= t.y - 8 && Math.abs(p.x - t.x + 0.5) < trunkHalf(hw, tall, seed, row);
  },
});

const [treasury, works, gate] = [piece("treasury"), piece("works"), piece("gate")];

export const TIES: readonly Tie[] = [
  ...piecesOf("post").map((p) => edge(`the arm of the post at ${p.x},${p.y}`, p.x + 9, p.x + 9, p.y - 33)),
  ...piecesOf("stall").flatMap((s) =>
    [s.x, s.x + 39].flatMap((x) => [s.y - 44, s.y - 39].map((y) => edge(`the stall at ${s.x},${s.y}`, x, x, y))),
  ),
  edge("the Treasury's eave", treasury.x, treasury.x + 95, treasury.y - 47),
  edge("the gate's eave", gate.x - 31, gate.x + 30, gate.y - 47),
  edge("the Works' eave", works.x, works.x + 103, works.y - 49),
  ...piecesOf("trunk").map(trunk),
];

export const tieAt = (p: Pt): Tie | undefined => TIES.find((t) => t.holds(p));
