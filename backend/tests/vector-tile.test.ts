import { describe, expect, it } from 'vitest';
import { encodePointTile } from '../src/utils/vector-tile.js';

/** Reads a tile back, following the specification step by step, so that the writer is not checked against itself. */
function read(tile: Buffer) {
  let at = 0;
  const varint = (b: Buffer) => {
    let value = 0;
    let factor = 1;
    for (;;) {
      const byte = b[at]!;
      at += 1;
      value += (byte & 127) * factor;
      if (byte < 128) return value;
      factor *= 128;
    }
  };
  const fields = (b: Buffer) => {
    const start = at;
    at = 0;
    const out: { field: number; value: number | Buffer }[] = [];
    while (at < b.length) {
      const tag = varint(b);
      if ((tag & 7) === 0) out.push({ field: tag >> 3, value: varint(b) });
      else {
        const length = (tag & 7) === 1 ? 8 : varint(b);
        out.push({ field: tag >> 3, value: b.subarray(at, at + length) });
        at += length;
      }
    }
    at = start;
    return out;
  };
  const numbers = (b: Buffer) => {
    const start = at;
    at = 0;
    const out: number[] = [];
    while (at < b.length) out.push(varint(b));
    at = start;
    return out;
  };
  const unzigzag = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);

  const layer = fields(fields(tile).find((f) => f.field === 3)!.value as Buffer);
  const one = (n: number) => layer.find((f) => f.field === n)!.value;
  const keys = layer.filter((f) => f.field === 3).map((f) => (f.value as Buffer).toString('utf8'));
  const values = layer
    .filter((f) => f.field === 4)
    .map((f) => {
      const [v] = fields(f.value as Buffer);
      if (v!.field === 1) return (v!.value as Buffer).toString('utf8');
      if (v!.field === 3) return (v!.value as Buffer).readDoubleLE(0);
      if (v!.field === 7) return v!.value === 1;
      return unzigzag(v!.value as number);
    });
  const features = layer
    .filter((f) => f.field === 2)
    .map((f) => {
      const parts = fields(f.value as Buffer);
      const part = (n: number) => parts.find((p) => p.field === n)?.value;
      const tags = numbers(part(2) as Buffer);
      const [command, x, y] = numbers(part(4) as Buffer);
      return {
        id: part(1),
        type: part(3),
        command,
        x: unzigzag(x!),
        y: unzigzag(y!),
        properties: Object.fromEntries(Array.from({ length: tags.length / 2 }, (_, i) => [keys[tags[2 * i]!], values[tags[2 * i + 1]!]])),
      };
    });
  return { version: one(15), name: (one(1) as Buffer).toString('utf8'), extent: one(5), keys, values, features };
}

describe('encodePointTile', () => {
  it('writes points with their id, position and properties', () => {
    const tile = encodePointTile('facilities', [
      { id: 115_644, x: 0, y: 4096, properties: { name: 'Parañaque Health Center', group: 'health', verified: true, score: 2.5, address: null } },
      { id: 7, x: -12, y: 300, properties: { name: null, group: 'health', verified: false, count: -3 } },
    ]);
    const { features, ...layer } = read(tile);
    expect(layer).toMatchObject({ version: 2, name: 'facilities', extent: 4096 });
    expect(features).toEqual([
      { id: 115_644, type: 1, command: 9, x: 0, y: 4096, properties: { name: 'Parañaque Health Center', group: 'health', verified: true, score: 2.5 } },
      { id: 7, type: 1, command: 9, x: -12, y: 300, properties: { group: 'health', verified: false, count: -3 } },
    ]);
  });

  it('lists every key and value once', () => {
    const tile = encodePointTile('clusters', Array.from({ length: 500 }, (_, i) => ({ x: i, y: i, properties: { count: i % 3, group: 'education' } })));
    const { keys, values, features } = read(tile);
    expect(keys).toEqual(['count', 'group']);
    expect(values).toEqual([0, 'education', 1, 2]);
    expect(features).toHaveLength(500);
    expect(features[299]).toMatchObject({ x: 299, y: 299, properties: { count: 2, group: 'education' } });
  });

  it('is empty without points', () => {
    expect(encodePointTile('clusters', [])).toHaveLength(0);
  });
});
