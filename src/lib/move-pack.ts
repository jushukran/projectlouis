/**
 * Reads the packed 3D files in moves3d/ (written and checked by scripts/import-moves.mjs, which holds the other half).
 * A pack is gzip around: uint32 header length, JSON header, then the sections one after another. Numbers are kept as
 * 16-bit steps between each column's lowest and highest value (under 0.05 mm on a body), as differences from the row
 * above, low bytes first: that is what makes them compress. Unpacking gives back plain arrays, so playing costs the same.
 */
export type Encoding =
  | ['raw']
  /** uint16 in columns. */
  | ['u16', columns: number]
  /** float32 as 16-bit steps; each column's lowest value and step size come first. */
  | ['f16', columns: number]
  /** float32 from -1 to 1 as int8 (normals). */
  | ['f8', columns: number];

export type Packed = { layout: Record<string, [offset: number, bytes: number]>; pack: Record<string, Encoding> };

/** The unzipped pack → its header and one buffer laid out as `header.layout` says. */
export function unpack<H extends Packed>(data: ArrayBuffer): { header: H; bytes: ArrayBuffer } {
  const from = new Uint8Array(data);
  const length = new DataView(data).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(from.subarray(4, 4 + length))) as H;
  const bytes = new ArrayBuffer(Math.max(0, ...Object.values(header.layout).map(([offset, size]) => offset + size)));
  let at = 4 + length;

  for (const [key, encoding] of Object.entries(header.pack)) {
    const [offset, size] = header.layout[key];
    if (encoding[0] === 'raw') {
      new Uint8Array(bytes, offset, size).set(from.subarray(at, at + size));
      at += size;
      continue;
    }
    const [kind, columns] = encoding;
    const count = kind === 'u16' ? size / 2 : size / 4;
    const rows = count / columns;
    const out = kind === 'u16' ? new Uint16Array(bytes, offset, count) : new Float32Array(bytes, offset, count);
    const scale = kind === 'f16' ? new Float32Array(data.slice(at, at + 8 * columns)) : null;
    if (scale) at += 8 * columns;
    const wide = kind !== 'f8';
    for (let c = 0, i = at; c < columns; c++) {
      let value = 0;
      for (let r = 0; r < rows; r++, i++) {
        const z = wide ? from[i] | (from[i + count] << 8) : from[i];
        value += (z >>> 1) ^ -(z & 1);
        if (kind === 'u16') out[r * columns + c] = value & 0xffff;
        else if (scale) out[r * columns + c] = scale[c] + (value & 0xffff) * scale[columns + c];
        else out[r * columns + c] = ((value << 24) >> 24) / 127;
      }
    }
    at += wide ? 2 * count : count;
  }
  if (at !== from.length) throw new Error('Damaged pack');
  return { header, bytes };
}
