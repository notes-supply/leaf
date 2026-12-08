export interface Rested {
  readonly id: string;
}

export interface DwellOf<T extends Rested> {
  readonly ms: number;
  readonly show: (on: T) => void;
  readonly follow: (on: T) => void;
  readonly hide: () => void;
}

export function dwell<T extends Rested>(of: DwellOf<T>): (on: T | null, now: number) => void {
  let rest: { readonly id: string; readonly since: number; shown: boolean } | null = null;
  return (on, now) => {
    if (on && rest?.id === on.id) {
      if (rest.shown) of.follow(on);
      else if (now - rest.since >= of.ms) {
        rest.shown = true;
        of.show(on);
      }
      return;
    }
    if (rest?.shown) of.hide();
    rest = on ? { id: on.id, since: now, shown: false } : null;
  };
}
