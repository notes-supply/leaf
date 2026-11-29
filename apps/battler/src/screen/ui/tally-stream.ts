/**
 * Incremental delta accumulator over `@sequoia-leaf/raid`'s `tally`: folds only newly arrived
 * `FightEvent`s every 0.35 s instead of rescanning the full fight log from index 0.
 */
import { type Did, type FightEvent, tally } from "@sequoia-leaf/raid";

function addTotals(dst: Did, src: Did): void {
  dst.physical += src.physical;
  dst.magic += src.magic;
  dst.true += src.true;
  dst.taken += src.taken;
  dst.kept += src.kept;
  dst.healed += src.healed;
  dst.shielded += src.shielded;
  dst.felled += src.felled;
}

function emptyRow(id: number): Did {
  return { id, physical: 0, magic: 0, true: 0, taken: 0, kept: 0, healed: 0, shielded: 0, felled: 0, stood: true };
}

export class TallyStream {
  private eventsRef: readonly FightEvent[] | null = null;
  private processed = 0;
  private unitCount = 0;
  private readonly summoner = new Map<number, number>();
  private readonly rows = new Map<number, Did>();
  private sorted: Did[] = [];
  private dirty = true;

  reset(): void {
    this.eventsRef = null;
    this.processed = 0;
    this.unitCount = 0;
    this.summoner.clear();
    this.rows.clear();
    this.sorted = [];
    this.dirty = true;
  }

  private rootOf(id: number): number {
    let cur = id;
    for (let hop = 0; hop < 16; hop++) {
      const parent = this.summoner.get(cur);
      if (parent === undefined) return cur;
      cur = parent;
    }
    return cur;
  }

  private ensure(id: number): Did {
    const owner = this.rootOf(id);
    let entry = this.rows.get(owner);
    if (!entry) {
      entry = emptyRow(owner);
      this.rows.set(owner, entry);
      this.dirty = true;
    }
    return entry;
  }

  private foldSlice(slice: readonly FightEvent[], freshIds: readonly number[]): void {
    for (const ev of slice) {
      if (ev.t !== "summon" || ev.by < 0) continue;
      this.summoner.set(ev.id, ev.by);
      const stray = this.rows.get(ev.id);
      if (stray && this.rootOf(ev.id) !== ev.id) {
        addTotals(this.ensure(ev.by), stray);
        this.rows.delete(ev.id);
        this.dirty = true;
      }
    }
    for (const id of freshIds) if (id >= 0) this.ensure(id);
    if (slice.length === 0) return;
    for (const delta of tally(slice)) addTotals(this.ensure(delta.id), delta);
    for (const ev of slice) {
      if (ev.t === "fall" && this.rootOf(ev.id) === ev.id) this.ensure(ev.id).stood = false;
      else if (ev.t === "rise") this.ensure(ev.id).stood = true;
    }
  }

  /** Updates the tally for new events/units; `changed` is false when nothing changed since last call. */
  update(
    events: readonly FightEvent[],
    unitIds: readonly number[],
  ): { rows: readonly Did[]; changed: boolean; reset: boolean } {
    const reset = this.eventsRef !== events || events.length < this.processed || unitIds.length < this.unitCount;
    if (reset) {
      this.reset();
      this.eventsRef = events;
    }
    if (!reset && events.length === this.processed && unitIds.length === this.unitCount) {
      return { rows: this.sorted, changed: false, reset: false };
    }
    const freshIds = unitIds.slice(this.unitCount);
    const slice = events.slice(this.processed);
    this.unitCount = unitIds.length;
    this.processed = events.length;
    this.foldSlice(slice, freshIds);
    if (this.dirty) {
      this.sorted = [...this.rows.values()].toSorted((a, b) => a.id - b.id);
      this.dirty = false;
    }
    return { rows: this.sorted, changed: true, reset };
  }
}
