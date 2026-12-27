'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { CompanionServer } = require('../src/main/companion-server');
const { sanitizeTabletState, payloadHasSecrets } = require('../src/shared/companion-state');
const { clampHoldMs } = require('../src/shared/triggerable-actions');

function request(port, { method = 'GET', path = '/', body, token } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path,
      method,
      headers: {
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_err) { json = null; }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('companion pairing server', () => {
  let server;
  let port;
  const secretPassphrase = 'game-secret-passphrase';
  const secretToken = 'ghp_secret_github_token';
  let lastTrigger = null;

  before(async () => {
    server = new CompanionServer({
      port: 0,
      host: '127.0.0.1',
      getState: () => sanitizeTabletState({
        settings: {
          passphrase: secretPassphrase,
          githubToken: secretToken,
          host: '127.0.0.1',
          port: 2942,
          demoMode: true,
          masterVolume: 0.5,
          alerts: {},
        },
        connection: { state: 'connected', message: 'Connected to 127.0.0.1:2942' },
        snapshot: { playerName: 'Demo' },
        version: '1.0.23',
      }),
      listActions: async () => ({
        source: 'demo',
        connected: true,
        canTrigger: true,
        actions: [{ name: 'emote_wave', holdable: false }],
        groups: [],
      }),
      triggerAction: async (payload) => {
        lastTrigger = {
          actionName: payload.actionName,
          holdMs: clampHoldMs(payload.holdMs),
        };
        return { ok: true, actionName: payload.actionName, holdMs: lastTrigger.holdMs };
      },
      getHarvestables: () => ({ source: 'test', items: [{ name: 'Pouchweed' }] }),
      getCatalog: () => [{ systemId: 'stanton' }],
    });
    const addr = await server.start();
    port = addr.port;
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('serves hello, harvestables, and catalog without a pairing token', async () => {
    const hello = await request(port, { path: '/api/hello' });
    assert.equal(hello.status, 200);
    assert.equal(hello.json.pairingRequired, true);
    const harvest = await request(port, { path: '/api/harvestables' });
    assert.equal(harvest.json.items[0].name, 'Pouchweed');
    const catalog = await request(port, { path: '/api/catalog' });
    assert.equal(catalog.json[0].systemId, 'stanton');
  });

  it('rejects live state and controls until the tablet pairs', async () => {
    const state = await request(port, { path: '/api/state' });
    assert.equal(state.status, 401);
    const trigger = await request(port, { method: 'POST', path: '/api/trigger', body: { actionName: 'emote_wave' } });
    assert.equal(trigger.status, 401);
  });

  it('pairs with the PC code and never returns the game passphrase', async () => {
    const bad = await request(port, { method: 'POST', path: '/api/pair', body: { code: '12' } });
    assert.equal(bad.status, 401);
    const paired = await request(port, { method: 'POST', path: '/api/pair', body: { code: server.pairingCode } });
    assert.equal(paired.status, 200);
    assert.ok(paired.json.token);
    const state = await request(port, { path: '/api/state', token: paired.json.token });
    assert.equal(state.status, 200);
    assert.equal(state.json.settings.passphrase, '');
    assert.equal(state.json.settings.githubToken, '');
    assert.equal(state.json.settings.host, '');
    assert.equal(state.json.connection.message, 'Live feed from the game PC.');
    assert.equal(payloadHasSecrets(state.json, [secretPassphrase, secretToken]), false);
    const dumped = JSON.stringify(state.json);
    assert.equal(dumped.includes('2942'), false);
    server.testToken = paired.json.token;
  });

  it('relays a player trigger and clamps holds to 10 seconds', async () => {
    const token = server.testToken;
    const tap = await request(port, {
      method: 'POST',
      path: '/api/trigger',
      token,
      body: { actionName: 'emote_wave', holdMs: 0 },
    });
    assert.equal(tap.json.ok, true);
    assert.equal(lastTrigger.actionName, 'emote_wave');
    const held = await request(port, {
      method: 'POST',
      path: '/api/trigger',
      token,
      body: { actionName: 'v_invoke_ping', holdMs: 25000 },
    });
    assert.equal(held.json.holdMs, 10000);
    assert.equal(lastTrigger.holdMs, 10000);
  });
});
