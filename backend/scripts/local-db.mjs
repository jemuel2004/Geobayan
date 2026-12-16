/**
 * Zero-install development database: PostgreSQL + PostGIS compiled to
 * WebAssembly (PGlite), exposed on a normal Postgres port.
 *
 *   npm run db:local
 *   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres
 *   DB_POOL_MAX=1   <- required: PGlite is single-session; one pooled
 *                      connection keeps transactions isolated.
 *
 * For development and demos only. Use real PostgreSQL + PostGIS in
 * production (built with protobuf, PostGIS also writes the map tiles itself).
 */
import { mkdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const port = Number(process.env.LOCAL_DB_PORT ?? 5433);
const dataDir = process.env.LOCAL_DB_DIR ?? './.localdb';
mkdirSync(dataDir, { recursive: true });

const db = await PGlite.create({ dataDir, extensions: { postgis, pg_trgm, btree_gist } });
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 8 });
await server.start();

console.log(`Local GeoBayan database (PGlite + PostGIS) on 127.0.0.1:${port}, data in ${dataDir}`);
console.log(`DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:${port}/postgres`);
console.log('Remember DB_POOL_MAX=1 in backend/.env. Press Ctrl+C to stop.');

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
// Started by the root launcher (scripts/dev.mjs) with an IPC channel: close the
// data files cleanly when asked, or when the launcher goes away.
process.on('message', (message) => {
  if (message === 'shutdown') void stop();
});
process.on('disconnect', () => void stop());
