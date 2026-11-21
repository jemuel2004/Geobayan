/**
 * Seeds the first administrator account and (optionally) synthetic demo data.
 *
 *   npm run db:seed            -> create the admin user if no user exists
 *   npm run db:seed:demo       -> also load the synthetic demo dataset
 *   tsx src/db/seed.ts --demo --reset   -> replace existing demo data
 *   npm run db:demo:remove     -> delete all synthetic demo data
 */
import { isProduction } from '../config/env.js';
import { hashPassword, passwordSchema } from '../modules/auth/password.js';
import { isMainModule } from '../utils/is-main.js';
import { insertDemoData, removeDemoData } from './demo-data.js';
import { pool, withTransaction } from './pool.js';

const DEV_DEFAULT_PASSWORD = 'GeoBayan2026';

async function ensureAdmin(): Promise<string | null> {
  const existing = await pool.query<{ id: string }>(`SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1`);
  if (existing.rows[0]) {
    console.log('[seed] an administrator already exists - skipping admin creation');
    return existing.rows[0].id;
  }
  // `||` on purpose: Docker Compose passes unset variables as empty strings.
  const email = (process.env.ADMIN_EMAIL || 'admin@geobayan.local').trim().toLowerCase();
  const name = process.env.ADMIN_NAME || 'GeoBayan Administrator';
  const password = process.env.ADMIN_PASSWORD || (isProduction ? undefined : DEV_DEFAULT_PASSWORD);
  if (!password) throw new Error('Set ADMIN_PASSWORD (and ADMIN_EMAIL) to create the first administrator in production.');
  const check = passwordSchema.safeParse(password);
  if (!check.success) throw new Error(`ADMIN_PASSWORD is too weak: ${check.error.issues[0]?.message}`);

  const r = await pool.query<{ id: string }>(
    `INSERT INTO users (email, full_name, role, password_hash) VALUES ($1, $2, 'admin', $3) RETURNING id`,
    [email, name, await hashPassword(password)],
  );
  console.log(`[seed] created administrator ${email}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log(`[seed] development password: ${DEV_DEFAULT_PASSWORD}  (change it after signing in)`);
  }
  return r.rows[0]!.id;
}

export async function seed(options: { demo: boolean; reset: boolean; removeDemo?: boolean }): Promise<void> {
  if (options.removeDemo) {
    const removed = await withTransaction((client) => removeDemoData(client));
    console.log(removed ? `[seed] removed ${removed} synthetic demo dataset(s)` : '[seed] no demo data found');
    return;
  }
  const adminId = await ensureAdmin();
  if (!options.demo) return;

  await withTransaction(async (client) => {
    const existing = await client.query('SELECT 1 FROM datasets WHERE is_demo LIMIT 1');
    if (existing.rowCount && !options.reset) {
      console.log('[seed] demo data already present (use --reset to regenerate)');
      return;
    }
    const removed = await removeDemoData(client);
    if (removed) console.log(`[seed] removed ${removed} existing demo dataset(s)`);
    const counts = await insertDemoData(client, adminId);
    console.log(
      `[seed] loaded SYNTHETIC demo data: ${counts.areas} areas, ${counts.population} population records, ${counts.facilities} facilities`,
    );
  });
}

if (isMainModule(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  seed({ demo: args.has('--demo'), reset: args.has('--reset'), removeDemo: args.has('--remove-demo') })
    .then(() => pool.end())
    .catch((err) => {
      console.error('[seed] failed:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
