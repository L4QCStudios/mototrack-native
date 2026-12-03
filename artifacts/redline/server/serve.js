/**
 * Standalone production server for Expo static builds.
 *
 * Serves the output of build.js (static-build/) with two special routes:
 * - GET / or /manifest with expo-platform header → native Expo manifest JSON
 * - GET / without expo-platform → installable Expo web app
 * - GET /download → optional Expo launch landing page
 * Other web requests are served from static-build/web/.
 *
 * Zero external dependencies — uses only Node.js built-ins (http, fs, path).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { staticFile } = require('./static-path.cjs');

const STATIC_ROOT = path.resolve(__dirname, '..', 'static-build');
const PUBLIC_ROOT = path.resolve(__dirname, '..', 'public');
const TEMPLATE_PATH = path.resolve(__dirname, 'templates', 'landing-page.html');
const basePath = (process.env.BASE_PATH || '/').replace(/\/+$/, '');

const PUBLIC_PWA_FILES = new Set([
  '/manifest.json',
  '/manifest.webmanifest',
  '/sw.js',
  '/register-sw.js',
  '/offline.html',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/favicon.svg',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.map': 'application/json',
};

function getAppName() {
  try {
    const appJsonPath = path.resolve(__dirname, '..', 'app.json');
    const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf-8'));
    return typeof appJson.expo?.name === 'string'
      ? appJson.expo.name
      : 'App Landing Page';
  } catch {
    return 'App Landing Page';
  }
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function toScriptString(value) {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

function serveManifest(platform, res, staticRoot) {
  // Literal allowlist: a platform header must never become a filesystem path.
  const relative = platform === 'ios' ? '/ios/manifest.json' : platform === 'android' ? '/android/manifest.json' : null;
  const resolved = relative ? staticFile(staticRoot, relative) : { status: 400 };
  if (resolved.status !== 200) {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({ error: `Manifest not found for platform: ${platform}` }),
    );
    return;
  }

  const manifest = fs.readFileSync(resolved.file, 'utf-8');
  res.writeHead(200, {
    'content-type': 'application/json',
    'expo-protocol-version': '1',
    'expo-sfv-version': '0',
  });
  res.end(manifest);
}

function serveLandingPage(req, res, landingPageTemplate, appName, mountPath) {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const protocol = forwardedProto || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers['host'];
  const baseUrl = `${protocol}://${host}`;
  const expsUrl = `exps://${host}${mountPath}`;

  const html = landingPageTemplate
    .replace(/BASE_URL_PLACEHOLDER/g, baseUrl)
    .replace(/EXPS_URL_ATTRIBUTE_PLACEHOLDER/g, escapeHtml(expsUrl))
    .replace(/EXPS_URL_JSON_PLACEHOLDER/g, toScriptString(expsUrl))
    .replace(/APP_NAME_PLACEHOLDER/g, escapeHtml(appName));

  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(html);
}

function serveStaticFile(urlPath, res, staticRoot) {
  const resolved = staticFile(staticRoot, urlPath);
  if (resolved.status !== 200) {
    res.writeHead(resolved.status);
    res.end(resolved.status === 403 ? 'Forbidden' : resolved.status === 400 ? 'Bad Request' : 'Not Found');
    return;
  }
  const filePath = resolved.file;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(filePath);
  res.writeHead(200, { 'content-type': contentType });
  res.end(content);
}

function serveWebRequest(req, res, pathname, webRoot, publicRoot, landingPageTemplate, appName, mountPath) {
  if (pathname === '/download') {
    return serveLandingPage(req, res, landingPageTemplate, appName, mountPath);
  }
  if (PUBLIC_PWA_FILES.has(pathname)) {
    const publicFile = staticFile(publicRoot, pathname);
    if (publicFile.status === 200) {
      return serveStaticFile(pathname, res, publicRoot);
    }
  }

  const index = path.join(webRoot, 'index.html');
  if (!fs.existsSync(index)) {
    res.writeHead(503, {
      'content-type': 'text/plain; charset=utf-8',
      'retry-after': '60',
    });
    res.end('MotoTrack web build is unavailable.');
    return;
  }

  const requestedPath = pathname === '/' ? '/index.html' : pathname;
  const resolved = staticFile(webRoot, requestedPath);
  if (resolved.status === 200) {
    return serveStaticFile(requestedPath, res, webRoot);
  }
  if (resolved.status === 404 && String(req.headers.accept || '').includes('text/html')) {
    return serveStaticFile('/index.html', res, webRoot);
  }
  res.writeHead(resolved.status);
  res.end(resolved.status === 403 ? 'Forbidden' : resolved.status === 400 ? 'Bad Request' : 'Not Found');
}

const landingPageTemplate = fs.readFileSync(TEMPLATE_PATH, 'utf-8');
const appName = getAppName();

function createStaticServer(options = {}) {
  const staticRoot = options.staticRoot || STATIC_ROOT;
  const webRoot = options.webRoot || path.join(staticRoot, 'web');
  const publicRoot = options.publicRoot || PUBLIC_ROOT;
  const mountPath = (options.basePath ?? basePath).replace(/\/+$/, '');
  return http.createServer((req, res) => {
    try {
      // The Host header is not needed to parse a path and can contain an invalid URL.
      const url = new URL(req.url || '/', 'http://localhost');
      let pathname = url.pathname;

      if (mountPath && (pathname === mountPath || pathname.startsWith(mountPath + '/'))) {
        pathname = pathname.slice(mountPath.length) || '/';
      }

      if (pathname === '/' || pathname === '/manifest') {
        const platform = req.headers['expo-platform'];
        if (platform === 'ios' || platform === 'android') {
          return serveManifest(platform, res, staticRoot);
        }

      }

      serveWebRequest(req, res, pathname, webRoot, publicRoot, landingPageTemplate, appName, mountPath);
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end('Unable to serve this request');
    }
  });
}

if (require.main === module) {
  const server = createStaticServer();
  const port = parseInt(process.env.PORT || '3000', 10);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Serving static Expo build on port ${port}`);
  });
}
module.exports = { createStaticServer };
