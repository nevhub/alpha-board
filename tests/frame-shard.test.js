'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { normalizeFrame, readShard } = require('../src/shared/frame');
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
    assert.equal(snapshot.playerName, 'Pilot');
    assert.equal(Object.prototype.hasOwnProperty.call(snapshot, 'playerCount'), false);
  });

  it('copies the demo shard onto the normalized snapshot', () => {
    const snapshot = normalizeFrame(new DemoSimulator().nextFrame());
    assert.equal(snapshot.shard, 'US East 1');
  });

  it('shows Shard on the PC and tablet Pilot cards', () => {
    const pc = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');
    const tablet = fs.readFileSync(path.join(root, 'src/tablet/index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'src/renderer/app.js'), 'utf8');
    assert.match(pc, /id="pilot-shard"/);
    assert.match(tablet, /id="pilot-shard"/);
    assert.match(app, /pilot-shard/);
    assert.doesNotMatch(pc, /player count/i);
    assert.doesNotMatch(tablet, /player count/i);
  });
});
