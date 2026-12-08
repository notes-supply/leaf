export class SizeWatcher {
  readonly watched: unknown[] = [];
  readonly told: () => void;
  constructor(told: () => void) {
    this.told = told;
  }
  observe(node: unknown): void {
    this.watched.push(node);
  }
  unobserve(node: unknown): void {
    this.watched.splice(this.watched.indexOf(node) >>> 0, 1);
  }
  disconnect(): void {
    this.watched.length = 0;
  }
}
