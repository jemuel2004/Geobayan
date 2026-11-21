import type { Request } from 'express';
import { query } from '../../db/pool.js';

/** Records an auditable action. Never throws: auditing must not break the request. */
export async function audit(
  req: Request | null,
  action: string,
  entityType?: string,
  entityId?: string | number | null,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, user_email, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        req?.user?.id ?? null,
        req?.user?.email ?? null,
        action,
        entityType ?? null,
        entityId === undefined || entityId === null ? null : String(entityId),
        JSON.stringify(details),
        req?.ip ?? null,
      ],
    );
  } catch (err) {
    console.error('[audit] failed to record action', action, err);
  }
}
