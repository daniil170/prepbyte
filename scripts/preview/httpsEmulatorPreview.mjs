/* global process, console */
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const CERTS_DIR = path.join(PROJECT_ROOT, '.local-certs');

const PORT = Number(process.env.PREVIEW_HTTPS_PORT || 4173);
const HOST = process.env.PREVIEW_HTTPS_HOST || '0.0.0.0';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'prepbyte-ba7f8';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.cer': 'application/x-x509-ca-cert',
};

function getLanIp() {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function ensureLocalCertificates(lanIp) {
  fs.mkdirSync(CERTS_DIR, { recursive: true });
  const caKeyPath = path.join(CERTS_DIR, 'ca.key');
  const caCertPath = path.join(CERTS_DIR, 'prepbyte-local-ca.crt');
  const srvKeyPath = path.join(CERTS_DIR, 'server.key');
  const srvCsrPath = path.join(CERTS_DIR, 'server.csr');
  const srvCertPath = path.join(CERTS_DIR, 'server.crt');
  const extPath = path.join(CERTS_DIR, 'server-ext.cnf');
  const ipRecordPath = path.join(CERTS_DIR, 'last-ip.txt');

  const previousIp = fs.existsSync(ipRecordPath)
    ? fs.readFileSync(ipRecordPath, 'utf8').trim()
    : '';

  if (!fs.existsSync(caKeyPath) || !fs.existsSync(caCertPath)) {
    execFileSync('openssl', [
      'req',
      '-x509',
      '-new',
      '-nodes',
      '-newkey',
      'rsa:2048',
      '-sha256',
      '-days',
      '365',
      '-subj',
      '/CN=PrepByte Local Dev CA',
      '-addext',
      'basicConstraints=critical,CA:TRUE',
      '-addext',
      'keyUsage=critical,keyCertSign,cRLSign',
      '-keyout',
      caKeyPath,
      '-out',
      caCertPath,
    ]);
  }

  if (
    !fs.existsSync(srvKeyPath) ||
    !fs.existsSync(srvCertPath) ||
    previousIp !== lanIp
  ) {
    const sanList = Array.from(
      new Set(['DNS:localhost', 'IP:127.0.0.1', `IP:${lanIp}`])
    ).join(',');
    fs.writeFileSync(
      extPath,
      [
        'authorityKeyIdentifier=keyid,issuer',
        'basicConstraints=CA:FALSE',
        'keyUsage=digitalSignature,keyEncipherment',
        'extendedKeyUsage=serverAuth',
        `subjectAltName=${sanList}`,
      ].join('\n')
    );

    execFileSync('openssl', [
      'req',
      '-new',
      '-nodes',
      '-newkey',
      'rsa:2048',
      '-subj',
      `/CN=${lanIp}`,
      '-keyout',
      srvKeyPath,
      '-out',
      srvCsrPath,
    ]);

    execFileSync('openssl', [
      'x509',
      '-req',
      '-in',
      srvCsrPath,
      '-CA',
      caCertPath,
      '-CAkey',
      caKeyPath,
      '-CAcreateserial',
      '-out',
      srvCertPath,
      '-days',
      '90',
      '-sha256',
      '-extfile',
      extPath,
    ]);

    fs.writeFileSync(ipRecordPath, lanIp);
  }

  return {
    key: fs.readFileSync(srvKeyPath),
    cert: fs.readFileSync(srvCertPath),
    caCertPath,
  };
}

function resolveProxyTarget(urlPath) {
  if (urlPath.startsWith('/__emu_fn/')) {
    const fnPath = urlPath.slice('/__emu_fn/'.length);
    return {
      host: '127.0.0.1',
      port: 5001,
      path: `/${PROJECT_ID}/us-central1/${fnPath}`,
    };
  }
  if (
    urlPath.startsWith('/identitytoolkit.googleapis.com') ||
    urlPath.startsWith('/securetoken.googleapis.com') ||
    urlPath.startsWith('/emulator/') ||
    urlPath.startsWith('/www.googleapis.com')
  ) {
    return { host: '127.0.0.1', port: 9099, path: urlPath };
  }
  if (
    urlPath.startsWith('/google.firestore.v1.Firestore') ||
    urlPath.startsWith('/v1/projects')
  ) {
    return { host: '127.0.0.1', port: 8080, path: urlPath };
  }
  return null;
}

function proxyToEmulator(req, res, target) {
  const headers = { ...req.headers };
  headers.host = `${target.host}:${target.port}`;
  delete headers.origin;

  const proxyReq = http.request(
    {
      hostname: target.host,
      port: target.port,
      path: target.path,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'Emulator proxy error',
          message: err.message,
        })
      );
    }
  });

  req.pipe(proxyReq);
}

function serveStaticFile(reqPath, res) {
  const cleanPath = reqPath.split('?')[0];
  let filePath = path.join(
    DIST_DIR,
    cleanPath === '/' ? 'index.html' : cleanPath
  );

  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const ext = path.extname(cleanPath);
    if (ext && ext !== '.html') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl =
    path.basename(filePath) === 'sw.js' ||
    path.basename(filePath) === 'index.html' ||
    ext === '.webmanifest'
      ? 'no-cache, no-store, must-revalidate'
      : 'public, max-age=3600';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(filePath).pipe(res);
}

if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error(
    '❌ dist/index.html не найден. Сначала выполните: npm run build:emulator-preview'
  );
  process.exit(1);
}

const lanIp = getLanIp();
const { key, cert, caCertPath } = ensureLocalCertificates(lanIp);

const server = https.createServer({ key, cert }, (req, res) => {
  const urlPath = req.url || '/';

  if (urlPath === '/__local-ca.crt' || urlPath === '/__local-ca.cer') {
    res.writeHead(200, {
      'Content-Type': MIME_TYPES['.cer'],
      'Content-Disposition': 'attachment; filename="prepbyte-local-ca.crt"',
    });
    fs.createReadStream(caCertPath).pipe(res);
    return;
  }

  const target = resolveProxyTarget(urlPath);
  if (target) {
    proxyToEmulator(req, res, target);
    return;
  }

  serveStaticFile(urlPath, res);
});

server.listen(PORT, HOST, () => {
  console.log('\n🔒 PrepByte HTTPS Production Emulator Preview запущен:');
  console.log(`   Mac:    https://127.0.0.1:${PORT}`);
  console.log(`   iPhone: https://${lanIp}:${PORT}`);
  console.log(
    `   CA для iOS Safari PWA/SW: https://${lanIp}:${PORT}/__local-ca.crt`
  );
  console.log(
    '   (Убедитесь, что запущены emulators Auth:9099, Firestore:8080, Functions:5001)\n'
  );
});
