'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadTelemetryPackage, bearerMetadata, validatePassphrase, normalizeHost } = require('../src/main/proto');
const { statusFromError } = require('../src/main/telemetry-client');
const { MockTelemetryServer } = require('../src/main/mock-server');
const { TelemetryClient } = require('../src/main/telemetry-client');
const { sampleTestFrames } = require('../src/main/simulator');

const protoRoot = path.join(__dirname, '..', 'proto');

function waitFor(predicate, timeoutMs = 4000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      try {
        const value = predicate();
        if (value) return resolve(value);
      } catch (err) {
        return reject(err);
      }
      if (Date.now() - start > timeoutMs) return reject(new Error('timed out'));
      setTimeout(tick, 25);
    };
    tick();
  });
}

describe('proto loading and gRPC client', () => {
  let server;
  let address;

  before(async () => {
    const frames = sampleTestFrames();
    server = new MockTelemetryServer({
      protoRoot,
      passphrase: 'test-pass',
      intervalMs: 20,
      frames,
      loop: true,
    });
    address = await server.start();
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('loads the official GameTelemetryService package', () => {
    const loaded = loadTelemetryPackage(protoRoot);
    assert.equal(typeof loaded.v1.GameTelemetryService, 'function');
    assert.ok(loaded.apiPath.endsWith(path.join('sc', 'game', 'telemetry', 'v1', 'api.proto')));
  });

  it('validates printable ASCII passphrases and builds Bearer metadata', () => {
    assert.equal(validatePassphrase('  pilot-one  ').value, 'pilot-one');
    assert.equal(validatePassphrase('bad-π').ok, false);
    const metadata = bearerMetadata('pilot-one');
    assert.equal(metadata.get('authorization')[0], 'Bearer pilot-one');
  });

  it('maps localhost to the IPv4 telemetry address used by the game', () => {
    assert.equal(normalizeHost('localhost'), '127.0.0.1');
    assert.equal(normalizeHost('::1'), '127.0.0.1');
    assert.equal(normalizeHost(''), '127.0.0.1');
    assert.equal(normalizeHost('127.0.0.1'), '127.0.0.1');
  });

  it('explains a refused telemetry connection instead of blaming the passphrase', () => {
    const status = statusFromError(
      {
        code: 14,
        details: 'No connection established. Last error: Error: connect ECONNREFUSED 127.0.0.1:2942',
      },
      '127.0.0.1:2942'
    );
    assert.equal(status.state, 'error');
    assert.match(status.message, /Cannot reach Star Citizen telemetry at 127\.0\.0\.1:2942/);
    assert.match(status.message, /Demo simulator/);
  });

  it('rejects a missing or wrong passphrase', async () => {
    const loaded = loadTelemetryPackage(protoRoot);
    const client = new loaded.v1.GameTelemetryService(
      address.address,
      loaded.grpc.credentials.createInsecure()
    );
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          client.ListTriggerableActions({}, bearerMetadata('wrong'), (err, res) => {
            if (err) reject(err);
            else resolve(res);
          });
        }),
      (err) => err.code === 16
    );
    client.close();
  });

  it('streams frames and lists actions with the correct passphrase', async () => {
    const frames = [];
    const statuses = [];
    const client = new TelemetryClient({
      protoRoot,
      autoReconnect: false,
      onFrame: (frame) => frames.push(frame),
      onStatus: (status) => statuses.push(status),
    });
    await client.connect({
      host: address.host,
      port: address.port,
      passphrase: 'test-pass',
    });
    await waitFor(() => frames.length >= 3);
    assert.ok(frames[0].header);
    assert.ok(frames[0].actor);
    assert.equal(frames[0].actor.state.playerName, 'DemoPilot');
    assert.equal(frames[0].game.debug.shardName, 'US East 1');
    assert.equal(frames[0].game.debug.shardId, 'pub_use1b_demo_1');
    assert.equal(frames[0].game.debug.network.pingMs, 42);
    assert.equal(frames[0].game.debug.server.fps, 30);
    const actions = await client.listActions();
    assert.ok(actions.length >= 193);
    assert.ok(actions.some((action) => action.actionName === 'emote_wave'));
    const tapped = await client.triggerAction('emote_wave', 0);
    assert.equal(tapped.status, 'TRIGGER_GAME_ACTION_STATUS_OK');
    const held = await client.triggerAction('foip_pushtotalk', 400);
    assert.equal(held.status, 'TRIGGER_GAME_ACTION_STATUS_OK');
    const refused = await client.triggerAction('emote_wave', 400);
    assert.equal(refused.status, 'TRIGGER_GAME_ACTION_STATUS_HOLD_NOT_ALLOWED');
    client.disconnect();
  });

  it('reports a clear error when nothing is listening on the telemetry port', async () => {
    const statuses = [];
    const client = new TelemetryClient({
      protoRoot,
      autoReconnect: false,
      onFrame: () => {},
      onStatus: (status) => statuses.push(status),
    });
    await client.connect({ host: 'localhost', port: 2942, passphrase: 'unused' });
    await waitFor(() => statuses.some((status) => status.state === 'error'));
    const error = statuses.find((status) => status.state === 'error');
    assert.match(error.message, /Cannot reach Star Citizen telemetry at 127\.0\.0\.1:2942/);
    client.disconnect();
  });
});
