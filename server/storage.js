// Redis remains available for shared caches and messaging. Turso takes priority for fan data
// when configured. Local development can still use the data/ folder with neither service set.
import fs from 'node:fs';
import { Redis } from '@upstash/redis';
import { createClient } from '@libsql/client/http';

// Accept the standard names, or any custom prefix Vercel's integration may add (e.g. STORAGE_KV_REST_API_URL).
const pick = (suffixes) => {
  for (const sfx of suffixes) {
    if (process.env[sfx]) return process.env[sfx];
    const k = Object.keys(process.env).find((n) => n.endsWith(`_${sfx}`) && process.env[n]);
    if (k) return process.env[k];
  }
  return undefined;
};
const url = pick(['KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL']);
const token = pick(['KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN']);
/** Names (never values) of storage-related settings present, for troubleshooting. */
export const storageEnvNames = Object.keys(process.env).filter((n) => /KV_|REDIS|UPSTASH|^TURSO_/i.test(n)).sort();

/** Tiny file-backed stand-in with the same calls, for testing the Redis code path locally. */
function fakeRedis(file) {
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
  const write = (o) => fs.writeFileSync(file, JSON.stringify(o));
  return {
    async get(k) { return read()[k] ?? null; },
    async set(k, v) { const o = read(); o[k] = v; write(o); return 'OK'; },
    async del(k) { const o = read(); delete o[k]; write(o); return 1; },
    // The only script we run is the "save if nobody else saved" one (see flush() in fans.js).
    async eval(_script, [docKey, verKey], [doc, ver, expected]) {
      const o = read();
      if (o[verKey] && o[verKey] !== expected) return 0;
      o[docKey] = doc; o[verKey] = ver; write(o);
      return 1;
    },
    async mset(obj) { const o = { ...read(), ...obj }; write(o); return 'OK'; },
  };
}

export const redis = process.env.STARLOOP_FAKE_REDIS_FILE
  ? fakeRedis(process.env.STARLOOP_FAKE_REDIS_FILE)
  : url && token ? new Redis({ url, token }) : null;

function tursoFanStore(url, authToken) {
  if (!url && !authToken) return null;
  if (!url || !authToken) throw new Error('Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN');
  const client = createClient({ url, authToken });
  let schema;
  const ready = () => (schema ||= client.batch([
    'CREATE TABLE IF NOT EXISTS starloop_fan_data (id INTEGER PRIMARY KEY, version TEXT NOT NULL, document TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS starloop_images (name TEXT PRIMARY KEY, data TEXT NOT NULL)',
    "INSERT OR IGNORE INTO starloop_fan_data (id, version, document) VALUES (1, '', '{}')",
  ], 'write').catch((error) => { schema = null; throw error; }));
  return {
    async load() {
      await ready();
      const { rows } = await client.execute('SELECT version, document FROM starloop_fan_data WHERE id = 1');
      return rows[0];
    },
    async replace(document, version, expectedVersion) {
      await ready();
      const result = await client.execute({
        sql: 'UPDATE starloop_fan_data SET version = ?, document = ? WHERE id = 1 AND version = ?',
        args: [version, document, expectedVersion],
      });
      return result.rowsAffected === 1;
    },
    // Uploaded photos, used when there is no Redis to keep them in.
    async putImage(name, data) {
      await ready();
      await client.execute({ sql: 'INSERT OR REPLACE INTO starloop_images (name, data) VALUES (?, ?)', args: [name, data] });
    },
    async getImage(name) {
      await ready();
      return (await client.execute({ sql: 'SELECT data FROM starloop_images WHERE name = ?', args: [name] })).rows[0]?.data || null;
    },
    async deleteImage(name) {
      await ready();
      await client.execute({ sql: 'DELETE FROM starloop_images WHERE name = ?', args: [name] });
    },
    async ping() {
      await ready();
      await client.execute('SELECT 1');
    },
  };
}

export const turso = tursoFanStore(process.env.TURSO_DATABASE_URL, process.env.TURSO_AUTH_TOKEN);
export const storageKind = turso ? 'turso' : redis ? (process.env.STARLOOP_FAKE_REDIS_FILE ? 'fake-redis' : 'redis') : 'file';
