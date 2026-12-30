// Starts the Express API (port 5050, or the next free port) and the Vite React dev server (port 5280) together.
// Paths resolve from this file's folder, so it works no matter where it is launched from.
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

try { process.loadEnvFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '.env')); } catch { /* no .env: fine */ } // optional news keys
const root = path.dirname(fileURLToPath(import.meta.url));
const node = process.execPath;
const webPort = process.env.PORT || '5280';
// Another project may already be using 5050, so take the first free port from there.
const isFree = (port) => new Promise((done) => {
  const probe = net.createServer().once('error', () => done(false));
  probe.listen(port, () => probe.close(() => done(true)));
});
let apiPort = 5050;
while (apiPort < 5070 && !(await isFree(apiPort))) apiPort += 1;
const env = { ...process.env, API_PORT: String(apiPort) };
const procs = [
  spawn(node, ['--watch-path=server', 'server/index.js'], { stdio: 'inherit', env, cwd: root }),
  spawn(node, ['node_modules/vite/bin/vite.js', '--port', webPort, '--strictPort'], { stdio: 'inherit', env, cwd: root }),
];
const stop = () => { procs.forEach((p) => p.kill()); process.exit(); };
procs.forEach((p) => p.on('exit', (code) => code && stop()));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
