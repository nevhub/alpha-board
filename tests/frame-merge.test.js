'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { FrameMerger } = require('../src/shared/frame-merge');
const { normalizeFrame } = require('../src/shared/frame');
const { LocationHold } = require('../src/shared/location-hold');
const { QuantumTrack } = require('../src/shared/quantum-track');

describe('telemetry frame merge', () => {
  it('keeps the last location when a later frame only carries the vehicle', () => {
    const merger = new FrameMerger();
    merger.absorb({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'YELA', displayName: 'Yela' },
            ],
          },
        },
      },
    }, 1000);
    const merged = merger.absorb({
      vehicle: {
        state: {
          name: 'Hornet',
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: { id: 'AREA18', displayName: 'Area18' },
            remainingDistanceM: 15000000000,
            etaSeconds: 20,
          },
        },
      },
    }, 1100);
    const snapshot = normalizeFrame(merged);
    assert.equal(snapshot.location.map.hereLabel, 'Yela');
    assert.equal(snapshot.vehicle.quantumTravel.destinationName, 'Area18');
  });

  it('drops a stale vehicle section after the player leaves the ship', () => {
    const merger = new FrameMerger(3000);
    merger.absorb({ vehicle: { state: { name: 'Hornet' } } }, 1000);
    const merged = merger.absorb({ actor: { state: { playerName: 'Pilot' } } }, 4500);
    assert.equal(merged.vehicle, undefined);
    assert.equal(merged.actor.state.playerName, 'Pilot');
  });

  it('does not replay a previous event frame', () => {
    const merger = new FrameMerger();
    merger.absorb({ events: { events: [{ type: 'GAME_EVENT_TYPE_ACTOR_DOWNED' }] } }, 1000);
    const merged = merger.absorb({ actor: { state: { playerName: 'Pilot' } } }, 1100);
    assert.equal(merged.events, undefined);
  });

  it('tracks a quantum leg that arrives on a vehicle-only frame', () => {
    const merger = new FrameMerger();
    const hold = new LocationHold();
    const track = new QuantumTrack();
    const first = track.apply(hold.apply(normalizeFrame(merger.absorb({
      actor: {
        state: {
          location: {
            hierarchy: [
              { id: 'STANTON', displayName: 'Stanton' },
              { id: 'YELA', displayName: 'Yela' },
            ],
          },
        },
      },
      vehicle: { state: { quantumTravel: { state: 'QUANTUM_TRAVEL_STATE_IDLE' } } },
    }, 1000))));
    assert.equal(first.location.map.playerPoint.name, 'Yela');

    const flying = track.apply(hold.apply(normalizeFrame(merger.absorb({
      vehicle: {
        state: {
          quantumTravel: {
            state: 'QUANTUM_TRAVEL_STATE_TRAVELING',
            destination: { id: 'AREA18', displayName: 'Area18' },
            remainingDistanceM: 30000000000,
            etaSeconds: 30,
          },
        },
      },
    }, 1200))));
    assert.equal(flying.location.map.playerPoint.name, 'Yela');
    assert.ok(flying.vehicle.quantumTravel.trackPoint);
    assert.equal(flying.vehicle.quantumTravel.destinationPoint.name, 'Area18');
  });
});
