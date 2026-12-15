// Local transport. Use the same validation, privacy and retrieval logic as Workers.
import http from 'node:http';
import { Readable } from 'node:stream';
import { readFile, mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import worker from './worker.mjs';

const dir = process.env.DATA_DIR || new URL('./data/', import.meta.url).pathname;
await mkdir(dir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(dir, 'applications.sqlite'));
db.exec('PRAGMA journal_mode=WAL;');
const sql = async (file) => readFile(new URL('./migrations/' + file, import.meta.url), 'utf8');
db.exec(await sql('0001_initial.sql'));
if (
  !db
    .prepare('PRAGMA table_info(applications)')
    .all()
    .some((c) => c.name === 'owner_hash')
) {
  db.exec(await sql('0002_archive.sql'));
}
db.exec(await sql('0003_photos.sql'));
function batch(queries) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const results = queries.map((q) => q.run());
    db.exec('COMMIT');
    return results;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
function prepare(query) {
  const statement = db.prepare(query);
  function bind(...params) {
    return {
      first: () => statement.get(...params),
      all: () => ({ results: statement.all(...params) }),
      run: () => ({ meta: statement.run(...params) }),
    };
  }
  return { bind, ...bind() };
}
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.mjs': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
const env = {
  LOCAL_SQLITE: true,
  DB: { prepare, batch },
  ARCHIVE_ADMIN_KEY: process.env.ARCHIVE_ADMIN_KEY,
  KAKAO_MAP_JS_KEY: process.env.KAKAO_MAP_JS_KEY,
  KAKAO_ROUTE_REST_KEY: process.env.KAKAO_ROUTE_REST_KEY,
  ASSETS: {
    async fetch(request) {
      const route = new URL(request.url).pathname;
      const file = route === '/' ? 'index.html' : route === '/archive' ? 'archive.html' : route.slice(1);
      let data;
      try {
        data = await readFile(new URL('./public/' + file, import.meta.url));
      } catch (error) {
        if (error.code === 'ENOENT') return new Response(null, { status: 404 });
        throw error;
      }
      return new Response(data, {
        headers: { 'Content-Type': types[path.extname(file)] + '; charset=utf-8' },
      });
    },
  },
};
await worker.scheduled(null, env);
const cleanup = setInterval(
  () => worker.scheduled(null, env).catch(() => console.error('Cleanup failed')),
  86400000,
);
cleanup.unref();
const server = http.createServer(async (req, res) => {
  try {
    const headers = new Headers(req.headers);
    headers.set('CF-Connecting-IP', req.socket.remoteAddress || 'local');
    const init = { method: req.method, headers };
    if (!['GET', 'HEAD'].includes(req.method)) {
      init.body = Readable.toWeb(req);
      init.duplex = 'half';
    }
    const request = new Request('http://' + req.headers.host + req.url, init);
    const response = await worker.fetch(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
server.requestTimeout = 20000;
server.headersTimeout = 10000;
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () =>
  console.log('Saalgu demo listening on ' + server.address().address + ':' + server.address().port),
);
function shutdown() {
  clearInterval(cleanup);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
