'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { URL } = require('url');

const DEFAULT_PORT = 2950;
const PAIR_WINDOW_MS = 60 * 1000;
const PAIR_MAX_FAILURES = 8;
const MAX_BODY_BYTES = 32 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.ttf': 'font/ttf',
};

function lanAddresses() {
  const found = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const entry of entries || []) {
      if (!entry || entry.internal) continue;
      if (entry.family !== 'IPv4' && entry.family !== 4) continue;
      found.push(entry.address);
    }
  }
  return found;
}

function randomCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function randomToken() {
  return crypto.randomBytes(32).toString('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8');
  const b = Buffer.from(String(right || ''), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body is too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (_err) {
        reject(Object.assign(new Error('Request body must be JSON'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function applyCors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '600');
}

class CompanionServer {
  constructor(options = {}) {
    this.port = options.port == null || options.port === '' ? DEFAULT_PORT : Number(options.port);
    this.host = options.host || '0.0.0.0';
    this.getState = options.getState || (() => ({}));
    this.listActions = options.listActions || (async () => ({ actions: [], groups: [] }));
    this.triggerAction = options.triggerAction || (async () => ({ ok: false, message: 'Controls are not available' }));
    this.saveShipLayout = options.saveShipLayout || (async () => ({ ok: false, message: 'Ship control layout is not available' }));
    this.getHarvestables = options.getHarvestables || (() => ({ items: [] }));
    this.getCatalog = options.getCatalog || (() => []);
    this.updateTabletSettings = options.updateTabletSettings || (async () => this.getState());
    this.staticRoots = options.staticRoots || [];
    this.tokenPath = options.tokenPath || '';
    this.onChange = options.onChange || (() => {});
    this.server = null;
    this.pairingCode = randomCode();
    this.tokens = new Map();
    this.clients = new Set();
    this.pairFailures = [];
    this.loadTokens();
  }

  snapshot() {
    const addresses = lanAddresses();
    const port = this.address() ? this.address().port : this.port;
    return {
      enabled: Boolean(this.server),
      port,
      pairingCode: this.pairingCode,
      pairedCount: this.tokens.size,
      liveClients: this.clients.size,
      urls: addresses.map((address) => `http://${address}:${port}/`),
      localUrl: `http://127.0.0.1:${port}/`,
    };
  }

  address() {
    if (!this.server) return null;
    const addr = this.server.address();
    if (!addr || typeof addr === 'string') return { host: this.host, port: this.port };
    return { host: addr.address, port: addr.port };
  }

  loadTokens() {
    if (!this.tokenPath) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.tokenPath, 'utf8'));
      const tokens = Array.isArray(data.tokens) ? data.tokens : [];
      tokens.forEach((token) => {
        if (token) this.tokens.set(String(token), { createdAt: Date.now() });
      });
    } catch (_err) {
      // First run has no token file.
    }
  }

  saveTokens() {
    if (!this.tokenPath) return;
    fs.mkdirSync(path.dirname(this.tokenPath), { recursive: true });
    const tmp = `${this.tokenPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ tokens: [...this.tokens.keys()] }, null, 2), 'utf8');
    fs.renameSync(tmp, this.tokenPath);
  }

  rotatePairingCode() {
    this.pairingCode = randomCode();
    this.onChange();
    return this.pairingCode;
  }

  revokeTokens() {
    this.tokens.clear();
    this.saveTokens();
    for (const client of this.clients) {
      try {
        client.end();
      } catch (_err) {
        // ignore
      }
    }
    this.clients.clear();
    this.onChange();
  }

  authorized(req) {
    const header = String(req.headers.authorization || '');
    const match = header.match(/^Bearer\s+(\S+)$/i);
    if (!match) return false;
    const token = match[1];
    for (const stored of this.tokens.keys()) {
      if (safeEqual(stored, token)) return true;
    }
    return false;
  }

  prunePairFailures() {
    const cutoff = Date.now() - PAIR_WINDOW_MS;
    this.pairFailures = this.pairFailures.filter((stamp) => stamp > cutoff);
  }

  pairingLocked() {
    this.prunePairFailures();
    return this.pairFailures.length >= PAIR_MAX_FAILURES;
  }

  async start() {
    if (this.server) return this.address();
    this.server = http.createServer((req, res) => {
      this.handle(req, res).catch((err) => {
        if (!res.headersSent) sendJson(res, err.statusCode || 500, { ok: false, message: err.message || 'Companion request failed' });
      });
    });
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, this.host, () => {
        this.server.removeListener('error', reject);
        resolve();
      });
    });
    this.onChange();
    return this.address();
  }

  async stop() {
    if (!this.server) return;
    for (const client of this.clients) {
      try {
        client.end();
      } catch (_err) {
        // ignore
      }
    }
    this.clients.clear();
    const server = this.server;
    this.server = null;
    await new Promise((resolve) => server.close(() => resolve()));
    this.onChange();
  }

  broadcast(event, payload) {
    if (!this.clients.size) return;
    const chunk = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of [...this.clients]) {
      try {
        client.write(chunk);
      } catch (_err) {
        this.clients.delete(client);
      }
    }
  }

  resolveStatic(urlPath) {
    const clean = decodeURIComponent((urlPath || '/').split('?')[0] || '/');
    if (clean.includes('..')) return null;
    const relative = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
    for (const root of this.staticRoots) {
      if (root.map && root.map[clean]) {
        const mapped = root.map[clean];
        if (fs.existsSync(mapped) && fs.statSync(mapped).isFile()) return mapped;
      }
      const base = path.normalize(root.dir);
      const file = path.normalize(path.join(base, relative));
      if (!file.startsWith(base)) continue;
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
    }
    return null;
  }

  serveStatic(req, res, urlPath) {
    const file = this.resolveStatic(urlPath);
    if (!file) {
      sendJson(res, 404, { ok: false, message: 'Not found' });
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const body = fs.readFileSync(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=60',
      'Content-Length': body.length,
    });
    res.end(body);
  }

  async handle(req, res) {
    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', 'http://companion.local');
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/api/hello') {
      sendJson(res, 200, {
        name: 'Alpha Board',
        role: 'companion',
        pairingRequired: true,
        version: (this.getState() && this.getState().version) || '',
      });
      return;
    }

    if (req.method === 'GET' && (pathname === '/api/harvestables' || pathname === '/shared/harvestables.json')) {
      sendJson(res, 200, this.getHarvestables());
      return;
    }

    if (req.method === 'GET' && (pathname === '/api/catalog' || pathname === '/shared/system-catalog.json')) {
      sendJson(res, 200, this.getCatalog());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/pair') {
      if (this.pairingLocked()) {
        sendJson(res, 429, { ok: false, message: 'Too many pairing attempts. Wait a minute, then try the code on the PC again.' });
        return;
      }
      const body = await readBody(req);
      const digits = String((body && body.code) || '').replace(/\D/g, '');
      if (digits.length !== 6 || !safeEqual(digits, this.pairingCode)) {
        this.pairFailures.push(Date.now());
        sendJson(res, 401, { ok: false, message: 'That pairing code does not match the code on the game PC.' });
        return;
      }
      const token = randomToken();
      this.tokens.set(token, { createdAt: Date.now() });
      this.saveTokens();
      this.rotatePairingCode();
      sendJson(res, 200, { ok: true, token });
      return;
    }

    if (pathname.startsWith('/api/')) {
      if (!this.authorized(req)) {
        sendJson(res, 401, { ok: false, message: 'Pair this tablet with the game PC first.' });
        return;
      }
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      sendJson(res, 200, this.getState());
      return;
    }

    if (req.method === 'GET' && pathname === '/api/actions') {
      sendJson(res, 200, await this.listActions());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/trigger') {
      const body = await readBody(req);
      const result = await this.triggerAction({
        actionName: body && body.actionName,
        holdMs: body && body.holdMs,
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/ship-controls-layout') {
      const body = await readBody(req);
      const result = await this.saveShipLayout(body && Object.prototype.hasOwnProperty.call(body, 'layout') ? body.layout : body);
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/settings') {
      const body = await readBody(req);
      const next = await this.updateTabletSettings(body || {});
      sendJson(res, 200, next);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      res.write(`event: state\ndata: ${JSON.stringify(this.getState())}\n\n`);
      this.clients.add(res);
      this.onChange();
      req.on('close', () => {
        this.clients.delete(res);
        this.onChange();
      });
      return;
    }

    if (req.method === 'GET') {
      this.serveStatic(req, res, pathname);
      return;
    }

    sendJson(res, 405, { ok: false, message: 'Method not allowed' });
  }
}

module.exports = {
  CompanionServer,
  DEFAULT_PORT,
  lanAddresses,
};
