// Test-only web server: serves the exported web app (dist/) and passes Odoo calls
// through to the test Odoo, so the browser sees one address and CORS never gets in the way.
// Run: ODOO_TEST_URL=https://... node scripts/web-test-server.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const target = process.env.ODOO_TEST_URL;
const port = Number(process.argv[2] ?? 8099);
const root = join(process.cwd(), 'dist');
if (!target) throw new Error('Set ODOO_TEST_URL (the test Odoo address).');
if (!/test/i.test(target)) throw new Error('That does not look like the test Odoo (its address should say test). Refusing.');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.css': 'text/css', '.svg': 'image/svg+xml' };
const proxied = ['/json/2/', '/jsonrpc', '/web/', '/web/image'];

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (proxied.some((p) => url.pathname.startsWith(p))) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = {};
    for (const h of ['content-type', 'authorization', 'x-odoo-database']) if (req.headers[h]) headers[h] = req.headers[h];
    headers['user-agent'] = 'curl/8.5';
    const r = await fetch(target + req.url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' });
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  let file = normalize(join(root, url.pathname));
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try {
    const data = await readFile(extname(file) ? file : join(root, 'index.html'));
    res.writeHead(200, { 'content-type': types[extname(file) || '.html'] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    const data = await readFile(join(root, 'index.html'));
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(data);
  }
}).listen(port, () => console.log(`Web test app on http://localhost:${port} (Odoo: ${target})`));
