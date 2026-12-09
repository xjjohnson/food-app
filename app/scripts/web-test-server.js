// Serves the web build and passes Odoo calls through to the test server, so a
// browser on the same machine isn't blocked by cross-site rules (CORS).
// Usage: node scripts/web-test-server.js <dist folder> <odoo url> [port]
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const [dist, odoo, port = '8081'] = process.argv.slice(2);
if (!dist || !odoo) { console.error('usage: web-test-server.js <dist> <odoo url> [port]'); process.exit(1); }
const target = new URL(odoo);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const isOdoo = (p) => /^\/(jsonrpc|json\/2|web|longpolling|websocket)(\/|$)/.test(p);
http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  if (isOdoo(p)) {
    const headers = { ...req.headers, host: target.host };
    delete headers.origin; delete headers.referer;
    const up = https.request({ host: target.hostname, port: 443, path: req.url, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', (e) => { res.writeHead(502); res.end(String(e)); });
    req.pipe(up);
    return;
  }
  let f = path.join(dist, decodeURIComponent(p));
  if (!f.startsWith(path.resolve(dist)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(Number(port), () => console.log(`http://localhost:${port} -> ${odoo}`));
