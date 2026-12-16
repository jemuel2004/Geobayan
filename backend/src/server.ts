import { env } from './config/env.js';
import { createApp } from './app.js';
import { detectCapabilities } from './db/capabilities.js';
import { runMigrations } from './db/migrate.js';
import { pool } from './db/pool.js';
import { recoverInterruptedJobs } from './modules/datasets/import/jobs.js';

async function main(): Promise<void> {
  if (env.MIGRATE_ON_START) await runMigrations();

  try {
    await recoverInterruptedJobs();
  } catch (err) {
    const message = (err as Error).message ?? '';
    if (/relation .* does not exist/i.test(message)) {
      console.error('Database schema not found. Run "npm run db:migrate" (or set MIGRATE_ON_START=true).');
      process.exit(1);
    }
    throw err;
  }

  const caps = await detectCapabilities();
  console.log(
    `[db] PostGIS ${caps.postgisVersion ?? 'not detected'}; vector tiles ${caps.vectorTiles ? 'written by PostGIS' : 'written by the API (PostGIS without protobuf)'}`,
  );

  const server = createApp().listen(env.PORT, () => {
    console.log(`GeoBayan API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down...`);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Failed to start GeoBayan API:', err);
  process.exit(1);
});
