'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { resolveSystemMap } = require('../src/shared/system-map');
const { normalizeFrame } = require('../src/shared/frame');

describe('system map location matching', () => {
  it('places Port Olisar in the Crusader area of Stanton', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
      { id: 'OLISAR', displayName: 'Port Olisar' },
    ]);
    assert.equal(map.systemId, 'stanton');
    assert.equal(map.activeBodyId, 'crusader');
    assert.equal(map.hereLabel, 'Port Olisar');
    assert.equal(map.activePlace, 'Port Olisar');
    assert.equal(map.locationKind, 'place');
  });

  it('highlights Yela as a Crusader moon', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'YELA', displayName: 'Yela' },
      { id: 'BELT', displayName: 'Yela asteroid belt' },
    ]);
    assert.equal(map.activeBodyId, 'crusader');
    assert.equal(map.activeMoonId, 'yela');
    assert.equal(map.locationKind, 'moon');
  });

  it('places Area18 on ArcCorp', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'ARCCORP', displayName: 'ArcCorp' },
      { id: 'AREA18', displayName: 'Area18' },
    ]);
    assert.equal(map.activeBodyId, 'arccorp');
    assert.equal(map.hereLabel, 'Area18');
  });

  it('builds a fallback map for an unknown system from the live hierarchy', () => {
    const map = resolveSystemMap([
      { id: 'CAStra', displayName: 'Castra' },
      { id: 'WORLD', displayName: 'Some Planet' },
    ]);
    assert.equal(map.known, false);
    assert.equal(map.systemName, 'Castra');
    assert.equal(map.hereLabel, 'Some Planet');
  });

  it('attaches the resolved map to normalized telemetry frames', () => {
    const snapshot = normalizeFrame({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'CRUSADER', displayName: 'Crusader' },
            ],
          },
        },
      },
    });
    assert.equal(snapshot.location.map.activeBodyId, 'crusader');
  });

  it('marks Crusader orbit as an in-system orbital position', () => {
    const map = resolveSystemMap([
      { id: 'STANTON', displayName: 'Stanton' },
      { id: 'CRUSADER', displayName: 'Crusader' },
      { id: 'ORBIT', displayName: 'Crusader orbit' },
    ]);
    assert.equal(map.activeBodyId, 'crusader');
    assert.equal(map.locationKind, 'orbit');
    assert.equal(map.hereLabel, 'Crusader orbit');
  });
});
