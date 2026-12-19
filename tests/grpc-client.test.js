'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadTelemetryPackage, bearerMetadata, validatePassphrase } = require('../src/main/proto');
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
    const actions = await client.listActions();
    assert.ok(actions.length >= 1);
    client.disconnect();
  });
});
