'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const PORT = Number(process.env.PORT || process.env.STOREFRONT_PORT || 3000);
const PUBLIC_DIR = __dirname;

// Minimal 1x1 transparent GIF for the offline analytics pixel stub
const TRANSPARENT_GIF = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

function serveFile(res, filePath, contentType, extraHeaders = {}) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const gpcHeaderActive = req.headers['sec-gpc'] === '1';

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'ok', service: 'privacy-lab-storefront' }));
    return;
  }

  if (pathname === '/' || pathname === '/landing') {
    const htmlPath = path.join(PUBLIC_DIR, 'index.html');
    fs.readFile(htmlPath, 'utf8', (err, html) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
        return;
      }
      // Reflect HTTP Sec-GPC header into a meta tag so client logic honors both HTTP & JS signals.
      const rendered = html.replace(
        '<meta name="lab-sec-gpc" content="0">',
        `<meta name="lab-sec-gpc" content="${gpcHeaderActive ? '1' : '0'}">`
      );
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        Vary: 'Sec-GPC',
      });
      res.end(rendered);
    });
    return;
  }

  if (pathname === '/consent-gate.js') {
    serveFile(
      res,
      path.join(PUBLIC_DIR, 'consent-gate.js'),
      'application/javascript; charset=utf-8'
    );
    return;
  }

  // Deterministic offline stubs for pre-consent and post-opt-in verification.
  // None of these endpoints may be requested before explicit user opt-in.
  if (pathname === '/stub/mautic/mtc.js') {
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': 'mtc_id=synthetic_mautic_session; Path=/; SameSite=Lax',
    });
    res.end(
      'window.__mauticLoaded = true;\n' +
        'document.dispatchEvent(new CustomEvent("privacy-lab:tracker-loaded", { detail: { tracker: "mautic" } }));\n'
    );
    return;
  }

  if (pathname === '/stub/chatwoot/sdk.js') {
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': 'cw_conversation=synthetic_chatwoot_session; Path=/; SameSite=Lax',
    });
    res.end(
      'window.__chatwootLoaded = true;\n' +
        'document.dispatchEvent(new CustomEvent("privacy-lab:tracker-loaded", { detail: { tracker: "chatwoot" } }));\n'
    );
    return;
  }

  if (pathname === '/stub/analytics/pixel') {
    res.writeHead(200, {
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store',
      'Set-Cookie': '_lab_analytics=synthetic_analytics_id; Path=/; SameSite=Lax',
    });
    res.end(TRANSPARENT_GIF);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Privacy Lab Storefront listening on http://localhost:${PORT}/landing`);
});
