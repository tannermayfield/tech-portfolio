import {defineConfig} from 'vite';
import {createReadStream, statSync} from 'node:fs';
import {extname, join, normalize, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const sessionTV = resolve(here, '../session-tv/public');
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.woff2': 'font/woff2'};

// In production SessionTV is a sibling app at /session-tv/ on the same origin. In dev and
// preview, serve its static files from the repo so the room can embed the real thing.
function serveSessionTV() {
  const middleware = (req, res, next) => {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/session-tv')) return next();
    if (url.pathname === '/session-tv') { res.writeHead(301, {Location: '/session-tv/'}); return res.end(); }
    let file = normalize(join(sessionTV, decodeURIComponent(url.pathname.slice('/session-tv'.length))));
    if (!file.startsWith(sessionTV)) { res.statusCode = 403; return res.end(); }
    try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); statSync(file); }
    catch { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    createReadStream(file).pipe(res);
  };
  return {
    name: 'serve-session-tv',
    configureServer: server => { server.middlewares.use(middleware); },
    configurePreviewServer: server => { server.middlewares.use(middleware); },
  };
}

// Dev only: /__stv-stub/ is a stand-in SessionTV for the browser tests (tests/fixtures).
// It is never part of the build output, and the room only points at it in dev (?stv=).
function serveStub() {
  const stub = resolve(here, 'tests/fixtures/stv-stub.html');
  return {
    name: 'serve-stv-stub',
    configureServer: server => {
      server.middlewares.use((req, res, next) => {
        if (new URL(req.url, 'http://x').pathname !== '/__stv-stub/') return next();
        res.setHeader('Content-Type', TYPES['.html']); res.setHeader('Cache-Control', 'no-store');
        createReadStream(stub).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: '/room/',
  // the deploy's public Supabase settings (the same ones SessionTV is built with) reach the hoop's leaderboard
  envPrefix: ['VITE_', 'SESSION_TV_SUPABASE_URL', 'SESSION_TV_SUPABASE_PUBLISHABLE_KEY'],
  server: {port: 4180, strictPort: true},
  preview: {port: 4180, strictPort: true},
  plugins: [serveSessionTV(), serveStub()],
});
