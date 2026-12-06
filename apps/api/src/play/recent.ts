/** A map that holds the `most` entries asked for or put last: the one asked for longest ago goes as one more comes. */
export interface Recent<V> {
  readonly get: (key: string) => V | undefined;
  readonly set: (key: string, value: V) => void;
  readonly drop: (key: string) => void;
}

/** A map of at most `most` entries, keeping those asked for or put last (`Recent`). */
export function recent<V>(most: number): Recent<V> {
  const held = new Map<string, V>();
  return {
    get: (key) => {
      const value = held.get(key);
      if (value === undefined) return undefined;
      // A Map keeps its keys in the order they were put: the one asked for goes to the end.
      held.delete(key);
      held.set(key, value);
      return value;
    },
    set: (key, value) => {
      held.delete(key);
      held.set(key, value);
      for (const oldest of held.keys()) {
        if (held.size <= most) break;
        held.delete(oldest);
      }
    },
    drop: (key) => void held.delete(key),
  };
}
