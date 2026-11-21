#!/usr/bin/env node
/**
 * GeoBayan development launcher (no dependencies).
 *
 *   npm run dev            start the database (embedded), the API and the web app
 *   npm run stop           stop whatever is still listening on the dev ports
 *
 * Options for `dev`:
 *   --no-open        do not open the browser
 *   --demo           (re)load the synthetic demo data if it is missing
 *   --skip-install   do not run `npm install` for missing node_modules
 *
 * This is a developer convenience only: frontend/, backend/ and
 * gis-processing/ remain independent apps with their own package files,
 * Dockerfiles and deployments.
 */
import { exec, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND = path.join(ROOT, 'backend');
const FRONTEND = path.join(ROOT, 'frontend');
const WEB_PORT = 3000; // fixed in frontend/package.json
const IS_WIN = process.platform === 'win32';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const command = args.find((a) => !a.startsWith('--')) ?? 'dev';

// ---------------------------------------------------------------- output
const COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code) => (s) => (COLOR ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = paint('1');
const dim = paint('2');
const red = paint('31');
const green = paint('32');
const yellow = paint('33');
const magenta = paint('35');
const cyan = paint('36');
const gray = paint('90');

// Unicode symbols where the terminal font surely has them (Windows Terminal, VS Code, macOS/Linux).
const FANCY = !IS_WIN || Boolean(process.env.WT_SESSION) || process.env.TERM_PROGRAM === 'vscode';
const SYM = FANCY ? { step: '›', ok: '✓', fail: '✗', bar: '│', rule: '─', dot: '·', more: '…' } : { step: '>', ok: '+', fail: 'x', bar: '|', rule: '-', dot: '-', more: '...' };

const log = (msg = '') => console.log(msg.replaceAll('…', SYM.more));
const step = (msg) => log(`${cyan(SYM.step)} ${msg}`);
const ok = (msg) => log(`${green(SYM.ok)} ${msg}`);
const warn = (msg) => log(`${yellow('!')} ${msg}`);
const fail = (msg) => log(`${red(SYM.fail)} ${msg}`);

/** Prefixes every line of a child stream ("api  | ..."). */
function pipeLines(stream, prefix) {
  let buffer = '';
  const emit = (line) => {
    const text = line.split('\r').pop() ?? '';
    // Skip blank lines, bare terminal control codes (cursor show/hide) and cmd's batch prompt.
    const visible = text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
    if (!visible.trim() || /Terminate batch job/i.test(visible)) return;
    process.stdout.write(`${prefix} ${text}\n`);
  };
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    lines.forEach(emit);
  });
  stream.on('end', () => emit(buffer));
}

// ---------------------------------------------------------------- helpers
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function checkNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 20 || (major === 20 && minor < 12)) {
    fail(`Node.js 20.12 or newer is required (found ${process.versions.node}). Get it from https://nodejs.org`);
    process.exit(1);
  }
}

function readEnv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** First run: create backend/.env configured for the embedded database. */
function ensureBackendEnv() {
  const file = path.join(BACKEND, '.env');
  if (existsSync(file)) return false;
  const text = readFileSync(path.join(BACKEND, '.env.example'), 'utf8')
    .replace(/^DATABASE_URL=.*$/m, 'DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres')
    .replace(/^DB_POOL_MAX=.*$/m, 'DB_POOL_MAX=1')
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(48).toString('hex')}`);
  writeFileSync(file, text);
  return true;
}

function isEmbeddedDb(url, dbPort) {
  try {
    const u = new URL(url);
    return ['127.0.0.1', 'localhost'].includes(u.hostname) && Number(u.port || 5432) === dbPort;
  } catch {
    return false;
  }
}

async function isListening(port) {
  const probe = (host) =>
    new Promise((resolve) => {
      const socket = net.connect({ port, host });
      const done = (value) => {
        socket.destroy();
        resolve(value);
      };
      socket.once('connect', () => done(true));
      socket.once('error', () => done(false));
      socket.setTimeout(800, () => done(false));
    });
  return (await probe('127.0.0.1')) || (await probe('::1'));
}

async function httpOk(url, timeoutMs) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitFor(check, { timeout, label, child }) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (child?.exited) throw new Error(`${label} stopped before it was ready (see the log above).`);
    if (await check()) return;
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

/** Runs npm without a shell when possible (cleaner Ctrl+C handling on Windows). */
function npm(npmArgs) {
  const cli = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].find((p) => p && path.basename(p) === 'npm-cli.js' && existsSync(p));
  return cli ? { file: process.execPath, args: [cli, ...npmArgs], shell: false } : { file: `npm ${npmArgs.join(' ')}`, args: [], shell: true };
}

function openBrowser(url) {
  const cmd = IS_WIN ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, { windowsHide: true }, () => undefined);
}

// ---------------------------------------------------------------- processes
const children = []; // long-running: db, api, web
const tasks = new Set(); // one-shot: install, migrate, seed
let shuttingDown = false;

function killTree(proc) {
  if (!proc?.pid || proc.exitCode !== null) return;
  try {
    if (IS_WIN) spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-proc.pid, 'SIGKILL');
  } catch {
    /* already gone */
  }
}

function waitExit(child, ms) {
  if (child.exited) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    child.proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function track(name, color, proc, gracefulStop) {
  const child = { name, proc, exited: false, gracefulStop };
  const prefix = color(name.padEnd(4)) + gray(SYM.bar);
  pipeLines(proc.stdout, prefix);
  pipeLines(proc.stderr, prefix);
  proc.on('exit', () => {
    child.exited = true;
  });
  proc.on('close', (code, signal) => {
    if (shuttingDown) return;
    fail(`${name} stopped unexpectedly (${signal ?? `exit code ${code}`}).`);
    void shutdown(1);
  });
  proc.on('error', (err) => fail(`${name}: ${err.message}`));
  children.push(child);
  return child;
}

const childEnv = (extra = {}) => ({ ...process.env, ...(COLOR ? { FORCE_COLOR: '1' } : {}), ...extra });

function launchNpm(name, color, cwd, npmArgs, env) {
  const inv = npm(npmArgs);
  const proc = spawn(inv.file, inv.args, {
    cwd,
    shell: inv.shell,
    env: childEnv(env),
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: !IS_WIN, // own process group on macOS/Linux so the whole tree can be stopped
    windowsHide: true,
  });
  return track(name, color, proc);
}

/** The embedded database runs directly (with an IPC channel) so it can always close its files cleanly. */
function launchDb(port) {
  const proc = spawn(process.execPath, ['scripts/local-db.mjs'], {
    cwd: BACKEND,
    env: childEnv({ LOCAL_DB_PORT: String(port) }),
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    detached: !IS_WIN,
    windowsHide: true,
  });
  return track('db', magenta, proc, () => {
    if (proc.connected) proc.send('shutdown');
  });
}

function runTask(cwd, npmArgs) {
  return new Promise((resolve, reject) => {
    const inv = npm(npmArgs);
    const proc = spawn(inv.file, inv.args, { cwd, shell: inv.shell, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    tasks.add(proc);
    const prefix = gray(`    ${SYM.bar}`);
    pipeLines(proc.stdout, prefix);
    pipeLines(proc.stderr, prefix);
    proc.on('error', reject);
    proc.on('close', (code) => {
      tasks.delete(proc);
      if (code === 0) resolve();
      else reject(new Error(`"npm ${npmArgs.join(' ')}" in ${path.basename(cwd)}/ failed (exit code ${code}).`));
    });
  });
}

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('');
  step('Stopping GeoBayan…');
  for (const t of tasks) killTree(t);
  const order = { web: 0, api: 1, db: 2 }; // database last
  for (const child of [...children].sort((a, b) => order[a.name] - order[b.name])) {
    if (child.exited) continue;
    if (child.gracefulStop) child.gracefulStop();
    else if (!IS_WIN) {
      try {
        process.kill(-child.proc.pid, 'SIGTERM');
      } catch {
        /* gone */
      }
    }
    // On Windows, Ctrl+C already reached every process in the console.
    await waitExit(child, child.name === 'db' ? 10000 : 3000);
    if (!child.exited) {
      killTree(child.proc);
      await waitExit(child, 2000);
    }
  }
  ok('Stopped.');
  process.exit(code);
}

process.on('SIGINT', () => {
  if (shuttingDown) {
    // Second Ctrl+C: stop immediately.
    for (const c of children) killTree(c.proc);
    process.exit(130);
  }
  void shutdown(0);
});
process.on('SIGTERM', () => void shutdown(0));
process.on('SIGHUP', () => void shutdown(0)); // terminal window closed
process.on('exit', () => {
  for (const t of tasks) killTree(t);
  for (const c of children) if (!c.exited) killTree(c.proc);
});

// ---------------------------------------------------------------- commands
async function dev() {
  checkNode();
  log(`\n${bold('GeoBayan')} ${dim(`${SYM.dot} development launcher`)}\n`);

  if (!flags.has('--skip-install')) {
    for (const [name, dir] of [
      ['backend', BACKEND],
      ['frontend', FRONTEND],
    ]) {
      if (!existsSync(path.join(dir, 'node_modules'))) {
        step(`Installing ${name} dependencies (first run, a few minutes)…`);
        await runTask(dir, ['install']);
        ok(`${name} dependencies installed`);
      }
    }
  }

  if (ensureBackendEnv()) ok('Created backend/.env for the embedded database (with a random JWT secret)');
  const env = readEnv(path.join(BACKEND, '.env'));
  const apiPort = Number(env.PORT || 4000);
  const dbPort = Number(env.LOCAL_DB_PORT || 5433);

  // Database
  let fresh = false;
  if (isEmbeddedDb(env.DATABASE_URL ?? '', dbPort)) {
    fresh = !existsSync(path.join(path.resolve(BACKEND, env.LOCAL_DB_DIR || '.localdb'), 'PG_VERSION'));
    if (await isListening(dbPort)) {
      ok(`Database already running on port ${dbPort}`);
    } else {
      step(fresh ? 'Creating the embedded database (first run)…' : 'Starting the embedded database…');
      const db = launchDb(dbPort);
      await waitFor(() => isListening(dbPort), { timeout: 120_000, label: 'The database', child: db });
      ok(`Database ready on port ${dbPort}`);
    }
  } else {
    step('Using the PostgreSQL database set in backend/.env');
  }

  step('Applying database migrations…');
  await runTask(BACKEND, ['run', 'db:migrate', '--silent']);
  const demo = fresh || flags.has('--demo');
  step(demo ? 'Creating the admin account and synthetic demo data…' : 'Checking the admin account…');
  await runTask(BACKEND, ['run', demo ? 'db:seed:demo' : 'db:seed', '--silent']);

  // API
  const healthUrl = `http://localhost:${apiPort}/api/health`;
  if (await isListening(apiPort)) {
    warn(`API already running on port ${apiPort}, reusing it (run "npm run stop" to restart it)`);
  } else {
    step('Starting the API…');
    const api = launchNpm('api', cyan, BACKEND, ['run', 'dev', '--silent']);
    await waitFor(() => httpOk(healthUrl, 3000), { timeout: 90_000, label: 'The API', child: api });
    ok(`API ready on port ${apiPort}`);
  }

  // Web app
  const webUrl = `http://localhost:${WEB_PORT}`;
  let webStarted = false;
  if (await isListening(WEB_PORT)) {
    warn(`Web app already running on port ${WEB_PORT}, reusing it (run "npm run stop" to restart it)`);
  } else {
    step('Starting the web app…');
    const web = launchNpm('web', yellow, FRONTEND, ['run', 'dev', '--silent'], { NEXT_TELEMETRY_DISABLED: '1' });
    // The first request compiles the home page, so it doubles as a warm-up.
    await waitFor(() => httpOk(webUrl, 90_000), { timeout: 240_000, label: 'The web app', child: web });
    ok(`Web app ready on port ${WEB_PORT}`);
    webStarted = true;
  }

  const email = env.ADMIN_EMAIL || 'admin@geobayan.local';
  const password = env.ADMIN_PASSWORD || 'GeoBayan2026';
  const line = gray(SYM.rule.repeat(58));
  log(`\n${line}`);
  log(`  ${bold(green('GeoBayan is running'))}`);
  log(`  Public portal  ${cyan(webUrl)}`);
  log(`  Admin portal   ${cyan(`${webUrl}/login`)}`);
  log(`                 ${dim(`${email} / ${password} (first-run login)`)}`);
  log(`  API            ${cyan(healthUrl)}`);
  log(children.length ? `  ${dim('Press Ctrl+C to stop everything.')}` : `  ${dim('Everything was already running. "npm run stop" stops it.')}`);
  log(`${line}\n`);

  if (!children.length) process.exit(0);
  if (webStarted && !flags.has('--no-open')) openBrowser(webUrl);
}

/** PIDs listening on a TCP port (Windows netstat / Unix lsof). */
function listeningPids(port) {
  const pids = new Set();
  if (IS_WIN) {
    const out = spawnSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true }).stdout ?? '';
    const out6 = spawnSync('netstat', ['-ano', '-p', 'TCPv6'], { encoding: 'utf8', windowsHide: true }).stdout ?? '';
    for (const row of `${out}\n${out6}`.split(/\r?\n/)) {
      const cols = row.trim().split(/\s+/);
      // Listening sockets have a zero remote address ("0.0.0.0:0" / "[::]:0"); avoids locale-dependent state names.
      if (cols.length >= 5 && cols[1].endsWith(`:${port}`) && /^(0\.0\.0\.0|\[::\]):0$/.test(cols[2])) pids.add(Number(cols[cols.length - 1]));
    }
  } else {
    const out = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).stdout ?? '';
    for (const pid of out.split(/\s+/).filter(Boolean)) pids.add(Number(pid));
  }
  pids.delete(0);
  return [...pids];
}

function processName(pid) {
  if (IS_WIN) {
    const out = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true }).stdout ?? '';
    return out.match(/^"([^"]+)"/)?.[1] ?? null;
  }
  return (spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' }).stdout ?? '').trim() || null;
}

async function stop() {
  const env = readEnv(path.join(BACKEND, '.env'));
  const targets = [
    [WEB_PORT, 'Web app'],
    [Number(env.PORT || 4000), 'API'],
    [Number(env.LOCAL_DB_PORT || 5433), 'Database'], // last, after its clients
  ];
  let stopped = 0;
  for (const [port, label] of targets) {
    for (const pid of listeningPids(port)) {
      const name = processName(pid);
      if (!name || !/^node(\.exe)?$/i.test(path.basename(name))) {
        warn(`Port ${port} is used by ${name ?? `process ${pid}`}, not GeoBayan; left alone.`);
        continue;
      }
      if (IS_WIN) spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      else {
        try {
          process.kill(pid, 'SIGTERM');
        } catch {
          /* gone */
        }
      }
      ok(`Stopped ${label} (port ${port}, pid ${pid})`);
      stopped += 1;
      await sleep(400);
    }
  }
  if (!stopped) ok('Nothing was running.');
}

function help() {
  log(`
${bold('GeoBayan development launcher')}

  npm run dev        Start the database, API and web app (Ctrl+C stops all)
  npm run stop       Stop anything still running on ports 3000, 4000 and 5433

Options for dev:
  --no-open          Don't open the browser
  --demo             Load the synthetic demo data if it is missing
  --skip-install     Don't install missing node_modules

On Windows you can also double-click start-geobayan.bat / stop-geobayan.bat.
`);
}

try {
  if (flags.has('--help') || command === 'help') help();
  else if (command === 'stop') await stop();
  else if (command === 'dev' || command === 'start') await dev();
  else {
    fail(`Unknown command "${command}".`);
    help();
    process.exit(1);
  }
} catch (err) {
  fail(err instanceof Error ? err.message : String(err));
  await shutdown(1);
}
