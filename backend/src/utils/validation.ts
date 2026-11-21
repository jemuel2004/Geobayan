import { z } from 'zod';
import { HttpError } from './http-error.js';

/** Parses input with a zod schema, throwing a 400 with readable issues on failure. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(
      400,
      'Validation failed',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

/** Accepts `a,b,c` or repeated query params and returns a clean string array. */
export const csvList = z
  .union([z.string(), z.array(z.string())])
  .transform((v) =>
    (Array.isArray(v) ? v : v.split(','))
      .map((s) => s.trim())
      .filter(Boolean),
  );

/** PSGC codes are stored as digit strings; accept "PH0102801001" style P-codes too. */
export const psgcCode = z
  .string()
  .trim()
  .transform((v) => v.replace(/^PH/i, '').replace(/\D/g, ''))
  .refine((v) => v.length >= 2 && v.length <= 12, 'Invalid PSGC code');

export const boolFromQuery = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

/** "minLon,minLat,maxLon,maxLat" */
export const bboxParam = z
  .string()
  .transform((v) => v.split(',').map(Number))
  .refine(
    (a) => a.length === 4 && a.every(Number.isFinite) && a[0]! < a[2]! && a[1]! < a[3]!,
    'bbox must be "minLon,minLat,maxLon,maxLat"',
  )
  .transform((a) => a as [number, number, number, number]);

export const uuidParam = z.object({ id: z.uuid('Invalid id') });
export const numericIdParam = z.object({ id: z.coerce.number().int().positive() });
