import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../../db/pool.js';
import { requireRole, ROLE_RANK } from '../../middleware/auth.js';
import { forbidden, notFound } from '../../utils/http-error.js';
import { parse, psgcCode, uuidParam } from '../../utils/validation.js';
import { audit } from '../audit/audit.service.js';
import { buildReport, REPORT_TYPES, reportCsv, type ReportType } from './reports.service.js';

export const reportsRouter = Router();

reportsRouter.get('/', async (_req, res) => {
  const rows = await query(
    `SELECT r.id, r.title, r.report_type AS "reportType", r.parameters, r.created_at AS "createdAt",
            u.full_name AS "createdByName"
       FROM reports r LEFT JOIN users u ON u.id = r.created_by
      ORDER BY r.created_at DESC LIMIT 200`,
  );
  res.json({ data: rows.rows });
});

const createBody = z.object({
  type: z.enum(REPORT_TYPES),
  title: z.string().trim().max(200).optional(),
  area: psgcCode.optional(),
  category: z.string().trim().optional(),
  categories: z.array(z.string().trim()).max(12).optional(),
  radius: z.number().int().min(50).max(200000).optional(),
});

reportsRouter.post('/', requireRole('viewer'), async (req, res) => {
  const body = parse(createBody, req.body);
  const { type, title, ...params } = body;
  const built = await buildReport(type, params);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO reports (title, report_type, parameters, result, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [title || built.title, type, JSON.stringify(params), JSON.stringify(built.result), req.user!.id],
  );
  await audit(req, 'report.generate', 'report', row!.id, { type, ...params });
  res.status(201).json({ data: { id: row!.id } });
});

reportsRouter.get('/:id', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const row = await queryOne(
    `SELECT r.id, r.title, r.report_type AS "reportType", r.parameters, r.result, r.created_at AS "createdAt",
            u.full_name AS "createdByName"
       FROM reports r LEFT JOIN users u ON u.id = r.created_by WHERE r.id = $1`,
    [id],
  );
  if (!row) throw notFound('Report not found');
  res.json({ data: row });
});

reportsRouter.get('/:id/csv', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const row = await queryOne<{ title: string; report_type: ReportType; result: Record<string, unknown> }>(
    'SELECT title, report_type, result FROM reports WHERE id = $1',
    [id],
  );
  if (!row) throw notFound('Report not found');
  const filename = `${row.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'report'}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  // BOM so Excel opens UTF-8 (ñ in place names) correctly.
  res.send(`﻿${reportCsv(row.report_type, row.result)}`);
});

reportsRouter.delete('/:id', async (req, res) => {
  const { id } = parse(uuidParam, req.params);
  const row = await queryOne<{ created_by: string | null }>('SELECT created_by FROM reports WHERE id = $1', [id]);
  if (!row) throw notFound('Report not found');
  if (row.created_by !== req.user!.id && ROLE_RANK[req.user!.role] < ROLE_RANK.planner) throw forbidden();
  await query('DELETE FROM reports WHERE id = $1', [id]);
  await audit(req, 'report.delete', 'report', id);
  res.status(204).end();
});
