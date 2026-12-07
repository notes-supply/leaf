/**
 * The stand-in page's size watcher (`ResizeObserver`, which every browser Leaf serves has): it keeps
 * what it is asked to watch, and since nothing on a stand-in page has a size, nothing ever changes
 * size and it never calls back. The stand-in page (`aPage`, `standin.ts`) puts it where the page's is.
 */
export class SizeWatcher {
  /** What it watches, as it was asked to. */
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
