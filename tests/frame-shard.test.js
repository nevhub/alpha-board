'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { normalizeFrame, readShard, readPingMs, readServerFps } = require('../src/shared/frame');
const { DemoSimulator } = require('../src/main/simulator');

const root = path.join(__dirname, '..');

describe('Hud shard from GameDebugInfo', () => {
  it('prefers shard_name and falls back to shard_id', () => {
    assert.equal(readShard({
      debug: { shardName: 'US East 1', shardId: 'pub_use1b_demo_1' },
    }), 'US East 1');
    assert.equal(readShard({
      debug: { shard_name: 'EU 2', shard_id: 'pub_euw1b_2' },
    }), 'EU 2');
    assert.equal(readShard({
      debug: { shardId: 'pub_use1b_demo_1' },
    }), 'pub_use1b_demo_1');
    assert.equal(readShard({
      debug: { shard_id: 'pub_euw1b_2', shard_name: '   ' },
    }), 'pub_euw1b_2');
  });

  it('leaves the shard empty when debug info is missing', () => {
    assert.equal(readShard(null), '');
    assert.equal(readShard({ state: 'GAME_STATE_IN_GAME' }), '');
    assert.equal(readShard({ debug: {} }), '');
    assert.equal(readShard({ debug: { shardName: '', shardId: '' } }), '');
    const snapshot = normalizeFrame({
      game: { state: 'GAME_STATE_IN_GAME' },
      actor: { state: { playerName: 'Pilot' } },
    });
    assert.equal(snapshot.shard, '');
    assert.equal(snapshot.pingMs, null);
    assert.equal(snapshot.serverFps, null);
    assert.equal(snapshot.playerName, 'Pilot');
    assert.equal(Object.prototype.hasOwnProperty.call(snapshot, 'playerCount'), false);
  });

  it('reads ping and server fps only when network and server stats are present', () => {
    assert.equal(readPingMs(null), null);
    assert.equal(readServerFps({ debug: {} }), null);
    assert.equal(readPingMs({ debug: { network: { pingMs: 42 } } }), 42);
    assert.equal(readPingMs({ debug: { network: { ping_ms: 18.5 } } }), 18.5);
    assert.equal(readServerFps({ debug: { server: { fps: 30 } } }), 30);
    const missing = normalizeFrame({ game: { state: 'GAME_STATE_IN_GAME', debug: { shardName: 'US East 1' } } });
    assert.equal(missing.shard, 'US East 1');
    assert.equal(missing.pingMs, null);
    assert.equal(missing.serverFps, null);
  });

  it('copies the demo shard, ping, and server fps onto the normalized snapshot', () => {
    const snapshot = normalizeFrame(new DemoSimulator().nextFrame());
    assert.equal(snapshot.shard, 'US East 1');
    assert.equal(snapshot.pingMs, 42);
    assert.equal(snapshot.serverFps, 30);
  });

  it('shows Shard, Ping, and Server fps on the PC and tablet Pilot cards', () => {
    const pc = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
    const tablet = fs.readFileSync(path.join(root, 'src/tablet/index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'src/renderer/app.js'), 'utf8');
    assert.match(pc, /id="pilot-shard"/);
    assert.match(tablet, /id="pilot-shard"/);
    assert.match(pc, /id="pilot-ping"/);
    assert.match(tablet, /id="pilot-ping"/);
    assert.match(pc, /id="pilot-server-fps"/);
    assert.match(tablet, /id="pilot-server-fps"/);
    assert.match(app, /pilot-shard/);
    assert.match(app, /pilot-ping/);
    assert.match(app, /pilot-server-fps/);
    assert.doesNotMatch(pc, /player count/i);
    assert.doesNotMatch(tablet, /player count/i);
    assert.doesNotMatch(pc, /packet loss/i);
    assert.doesNotMatch(tablet, /hitch/i);
  });
});
