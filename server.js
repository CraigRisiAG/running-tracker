const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackupStore } = require('./backup-store');

const root = __dirname;
const publicFiles = new Set(['index.html', 'style.css', 'tracker.js', 'training-plans.js', 'data-safety.js', 'app.js']);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8'
};
const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; style-src-attr 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'no-store'
};
const maxBackupBytes = 20 * 1024 * 1024;

function createServer(backupDirectory) {
  const backups = createBackupStore(backupDirectory);

  function send(response, status, body, type = 'text/plain; charset=utf-8') {
    response.writeHead(status, { 'Content-Type': type }).end(body);
  }

  function sendJson(response, status, value) {
    send(response, status, JSON.stringify(value), 'application/json; charset=utf-8');
  }

  function handleBackups(request, response, pathname) {
    // Other websites cannot set this header without a CORS preflight, which is never approved.
    if (request.headers['x-strideboard'] !== '1') return send(response, 403, 'Forbidden');
    const name = pathname.slice('/api/backups/'.length);

    if (request.method === 'GET' && pathname === '/api/backups') {
      return sendJson(response, 200, { directory: backups.directory, backups: backups.list() });
    }
    if (request.method === 'GET' && name) {
      const content = backups.read(name);
      return content === null ? send(response, 404, 'Not found') : send(response, 200, content, 'application/json; charset=utf-8');
    }
    if (request.method !== 'POST' || pathname !== '/api/backups') return send(response, 405, 'Method not allowed');
    if (request.headers.origin !== `http://${request.headers.host}`
      || !request.headers['content-type']?.startsWith('application/json')) return send(response, 403, 'Forbidden');

    const chunks = [];
    let size = 0;
    request.on('data', chunk => {
      size += chunk.length;
      if (size <= maxBackupBytes) chunks.push(chunk);
    });
    request.on('end', () => {
      if (size > maxBackupBytes) return send(response, 413, 'Backup is too large');
      try {
        sendJson(response, 200, { saved: backups.save(JSON.parse(Buffer.concat(chunks).toString('utf8'))) });
      } catch (error) {
        if (error instanceof SyntaxError || error instanceof RangeError) return send(response, 400, 'Invalid backup data');
        console.error('Could not write a backup:', error);
        send(response, 500, 'Could not write the backup');
      }
    });
  }

  return http.createServer((request, response) => {
    for (const [header, value] of Object.entries(securityHeaders)) response.setHeader(header, value);

    // Rejects DNS-rebinding requests that reach this server under another host name.
    const port = request.socket.localPort;
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host)) {
      return send(response, 403, 'Forbidden');
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      return send(response, 400, 'Bad request');
    }

    if (pathname === '/api/backups' || pathname.startsWith('/api/backups/')) {
      try {
        return handleBackups(request, response, pathname);
      } catch (error) {
        console.error('Could not read backups:', error);
        return send(response, 500, 'Could not read backups');
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('Allow', 'GET, HEAD');
      return send(response, 405, 'Method not allowed');
    }

    const fileName = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!publicFiles.has(fileName)) return send(response, 404, 'Not found');
    fs.readFile(path.join(root, fileName), (error, content) => {
      if (error) {
        console.error(`Could not serve ${pathname}:`, error);
        return send(response, 500, 'Internal server error');
      }
      response.writeHead(200, { 'Content-Type': contentTypes[path.extname(fileName)] });
      response.end(request.method === 'HEAD' ? undefined : content);
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 4173;
  const backupDirectory = path.resolve(process.env.STRIDEBOARD_BACKUP_DIR || path.join(os.homedir(), 'StrideboardBackups'));
  createServer(backupDirectory).listen(port, '127.0.0.1', () => {
    console.log(`Running tracker available at http://127.0.0.1:${port}`);
    console.log(`Automatic backups are saved in ${backupDirectory}`);
  });
}

module.exports = { createServer };
