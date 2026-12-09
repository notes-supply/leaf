// The world's grey PNGs read in the page and its workers: nothing here touches the document.

/** A grey PNG as the world's tool writes it (one IDAT, every row filtered against the one above), fetched and read. */
export async function grey(url: string): Promise<Uint8Array> {
  const file = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const view = new DataView(file.buffer);
  const side = view.getUint32(16);
  const raw = new Uint8Array(
    await new Response(
      new Blob([file.subarray(41, 41 + view.getUint32(33))]).stream().pipeThrough(new DecompressionStream("deflate")),
    ).arrayBuffer(),
  );
  const out = new Uint8Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      out[y * side + x] = ((raw[y * (side + 1) + 1 + x] ?? 0) + (y > 0 ? (out[(y - 1) * side + x] ?? 0) : 0)) & 255;
  return out;
}
