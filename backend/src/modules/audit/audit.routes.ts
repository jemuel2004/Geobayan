import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { requireRole } from '../../middleware/auth.js';
import { parse } from '../../utils/validation.js';

export const auditRouter = Router();

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  action: z.string().trim().optional(),
  q: z.string().trim().optional(),
});

auditRouter.get('/', requireRole('admin'), async (req, res) => {
  const q = parse(listQuery, req.query);
  const params: unknown[] = [];
  const where: string[] = [];
  if (q.action) {
    params.push(`${q.action}%`);
    where.push(`action ILIKE $${params.length}`);
  }
  if (q.q) {
    params.push(`%${q.q}%`);
    where.push(`(user_email ILIKE $${params.length} OR entity_id ILIKE $${params.length} OR details::text ILIKE $${params.length})`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await query<{ n: number }>(`SELECT count(*) AS n FROM audit_logs ${whereSql}`, params);
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const rows = await query(
    `SELECT id, user_id, user_email, action, entity_type, entity_id, details, ip_address, created_at
       FROM audit_logs ${whereSql}
      ORDER BY created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  res.json({ data: rows.rows, total: total.rows[0]?.n ?? 0, page: q.page, pageSize: q.pageSize });
});
