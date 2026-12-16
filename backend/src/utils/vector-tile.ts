/**
 * Writes Mapbox Vector Tiles (https://github.com/mapbox/vector-tile-spec, version 2.1) with one layer of points, for
 * databases that cannot make them: PostGIS built without protobuf, such as the embedded one of a development computer.
 */
export interface TilePoint {
  id?: number;
  /** Position in the tile, 0 to `extent` from its left and upper edge. */
  x: number;
  y: number;
  properties: Record<string, string | number | boolean | null>;
}

const VARINT = 0;
const BYTES = 2;

/** Protocol Buffers, as far as a tile of points needs them. */
class Message {
  private readonly parts: Uint8Array[] = [];

  private static varint(value: number): number[] {
    const out: number[] = [];
    let rest = value;
    while (rest > 127) {
      out.push((rest % 128) | 128);
      rest = Math.floor(rest / 128);
    }
    out.push(rest);
    return out;
  }

  number(field: number, value: number): this {
    this.parts.push(Uint8Array.from([(field << 3) | VARINT, ...Message.varint(value)]));
    return this;
  }

  double(field: number, value: number): this {
    const bytes = Buffer.alloc(9);
    bytes[0] = (field << 3) | 1;
    bytes.writeDoubleLE(value, 1);
    this.parts.push(bytes);
    return this;
  }

  bytes(field: number, value: Uint8Array): this {
    this.parts.push(Uint8Array.from([(field << 3) | BYTES, ...Message.varint(value.length)]), value);
    return this;
  }

  text(field: number, value: string): this {
    return this.bytes(field, Buffer.from(value, 'utf8'));
  }

  packed(field: number, values: number[]): this {
    return this.bytes(field, Uint8Array.from(values.flatMap(Message.varint)));
  }

  finish(): Buffer {
    return Buffer.concat(this.parts);
  }
}

const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
/** "Move to" with one position: the geometry of a point. */
const MOVE_TO = 9;

function encodeValue(value: string | number | boolean): Buffer {
  const message = new Message();
  if (typeof value === 'string') return message.text(1, value).finish();
  if (typeof value === 'boolean') return message.number(7, value ? 1 : 0).finish();
  return Number.isSafeInteger(value) ? message.number(6, zigzag(value)).finish() : message.double(3, value).finish();
}

/** The whole tile; empty when there are no points, as PostGIS answers. */
export function encodePointTile(layerName: string, points: TilePoint[], extent = 4096): Buffer {
  if (!points.length) return Buffer.alloc(0);
  const layer = new Message().number(15, 2).text(1, layerName);
  // Keys and values are listed once and referred to by their position.
  const keys = new Map<string, number>();
  const values = new Map<string | number | boolean, number>();
  const indexIn = <T>(list: Map<T, number>, item: T): number => {
    const known = list.get(item);
    if (known !== undefined) return known;
    list.set(item, list.size);
    return list.size - 1;
  };
  for (const p of points) {
    const tags: number[] = [];
    for (const [key, value] of Object.entries(p.properties)) {
      if (value !== null) tags.push(indexIn(keys, key), indexIn(values, value));
    }
    const feature = new Message();
    if (p.id !== undefined) feature.number(1, p.id);
    feature.packed(2, tags).number(3, 1).packed(4, [MOVE_TO, zigzag(Math.round(p.x)), zigzag(Math.round(p.y))]);
    layer.bytes(2, feature.finish());
  }
  for (const key of keys.keys()) layer.text(3, key);
  for (const value of values.keys()) layer.bytes(4, encodeValue(value));
  return new Message().bytes(3, layer.number(5, extent).finish()).finish();
}
