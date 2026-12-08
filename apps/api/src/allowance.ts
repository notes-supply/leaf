export class Allowance {
  private readonly spec: { readonly rate: number; readonly burst: number };
  private tokens: number;
  private at: number;
  constructor(spec: { readonly rate: number; readonly burst: number }, now: number) {
    this.spec = spec;
    this.tokens = spec.burst;
    this.at = now;
  }
  private refill(now: number): void {
    this.tokens = Math.min(this.spec.burst, this.tokens + (Math.max(0, now - this.at) / 1000) * this.spec.rate);
    this.at = now;
  }
  has(now: number, n = 1): boolean {
    this.refill(now);
    return this.tokens >= n;
  }
  take(now: number, n = 1): boolean {
    if (!this.has(now, n)) return false;
    this.tokens -= n;
    return true;
  }
  full(now: number): boolean {
    this.refill(now);
    return this.tokens >= this.spec.burst;
  }
}

export class Allowances {
  private readonly specs: readonly { readonly rate: number; readonly burst: number }[];
  private readonly kept: number;
  private readonly held = new Map<string, readonly Allowance[]>();
  constructor(specs: readonly { readonly rate: number; readonly burst: number }[], kept: number) {
    this.specs = specs;
    this.kept = kept;
  }
  take(player: string, now: number, amounts: readonly number[]): boolean {
    if (this.held.size > this.kept) {
      for (const [id, allowances] of this.held) if (allowances.every((a) => a.full(now))) this.held.delete(id);
    }
    const mine = this.held.get(player) ?? this.specs.map((spec) => new Allowance(spec, now));
    this.held.set(player, mine);
    if (!mine.every((allowance, i) => allowance.has(now, amounts[i] ?? 0))) return false;
    for (const [i, allowance] of mine.entries()) allowance.take(now, amounts[i] ?? 0);
    return true;
  }
}
