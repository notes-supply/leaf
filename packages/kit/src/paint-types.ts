export type Blend = "over" | "add" | "cut";

export type Rgba = readonly [number, number, number, number];

export interface Sheet {
  readonly w: number;
  readonly h: number;
  put(c: TexImageSource, x: number, y: number): void;
}

export interface Layer {
  begin(w: number, h: number, clear?: Rgba): void;
  end(): void;
  release(): void;
}
