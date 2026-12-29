export function noiseOf(seed: number): {
  readonly hash: (x: number, y: number, s: number) => number;
  readonly noise: (x: number, y: number, s: number) => number;
  readonly fbm: (x: number, y: number, scale: number, s: number, octaves?: number) => number;
} {
  const hash = (x: number, y: number, s: number): number => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s + seed * 7919, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  function noise(x: number, y: number, s: number): number {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [(x - ix) ** 2 * (3 - 2 * (x - ix)), (y - iy) ** 2 * (3 - 2 * (y - iy))];
    const a = hash(ix, iy, s) + (hash(ix + 1, iy, s) - hash(ix, iy, s)) * u;
    const b = hash(ix, iy + 1, s) + (hash(ix + 1, iy + 1, s) - hash(ix, iy + 1, s)) * u;
    return a + (b - a) * v;
  }
  function fbm(x: number, y: number, scale: number, s: number, octaves = 4): number {
    let [sum, amp, norm, f] = [0, 1, 0, 1 / scale];
    for (let o = 0; o < octaves; o++, amp /= 2, f *= 2)
      [sum, norm] = [sum + amp * noise(x * f, y * f, s + o), norm + amp];
    return sum / norm;
  }
  return { hash, noise, fbm };
}
