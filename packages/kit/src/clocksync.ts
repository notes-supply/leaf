export class ClockSync {
  private readonly samples: { rtt: number; offset: number }[] = [];
  private best: number;

  constructor(server: number, now: number) {
    this.best = server - now;
  }

  add(sent: number, server: number, now: number): void {
    const rtt = Math.max(0, now - sent);
    this.samples.push({ rtt, offset: server - (sent + rtt / 2) });
    if (this.samples.length > 8) this.samples.shift();
    this.best = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
  }

  server(now: number): number {
    return now + this.best;
  }

  rtt(): number | null {
    return this.samples.length === 0 ? null : Math.min(...this.samples.map((s) => s.rtt));
  }
}
