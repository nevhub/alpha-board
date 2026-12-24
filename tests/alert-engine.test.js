'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { AlertEngine } = require('../src/shared/alert-engine');
const { DEFAULT_ALERTS } = require('../src/shared/defaults');

function snap(overrides) {
  return {
    shields: { percent: 100, level: 1, faces: [1, 1, 1, 1] },
    countermeasures: { total: 20, decoy: 12, noise: 8 },
    vehiclePresent: true,
    annunciators: {
      pwr: 'ANNUNCIATOR_STATE_NOMINAL',
      wpn: 'ANNUNCIATOR_STATE_NOMINAL',
      thr: 'ANNUNCIATOR_STATE_NOMINAL',
      shld: 'ANNUNCIATOR_STATE_NOMINAL',
      cool: 'ANNUNCIATOR_STATE_NOMINAL',
      qdrv: 'ANNUNCIATOR_STATE_NOMINAL',
      radr: 'ANNUNCIATOR_STATE_NOMINAL',
      prox: 'ANNUNCIATOR_STATE_NOMINAL',
      hit: 'ANNUNCIATOR_STATE_NOMINAL',
      misl: 'ANNUNCIATOR_STATE_NOMINAL',
    },
    location: {
      label: 'Stanton / Crusader',
      jurisdictionId: 'UEE',
      jurisdictionName: 'UEE',
      armisticeZone: false,
    },
    crimeStat: 0,
    vitals: { healthPct: 100, oxygenPct: 100, hungerPct: 80, thirstPct: 80, bodyTemp: 36.8 },
    events: [],
    ...overrides,
  };
}

describe('alert engine', () => {
  it('fires shields low once, then respects cooldown, then re-arms after recovery', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const t0 = 1_000_000;
    assert.equal(engine.process(snap({ shields: { percent: 80, level: 0.8, faces: [] } }), t0).length, 0);

    const first = engine.process(snap({ shields: { percent: 45, level: 0.45, faces: [] } }), t0 + 10);
    assert.ok(first.some((item) => item.ruleId === 'shields_low'));

    const spam = engine.process(snap({ shields: { percent: 44, level: 0.44, faces: [] } }), t0 + 500);
    assert.equal(spam.filter((item) => item.ruleId === 'shields_low').length, 0);

    engine.process(snap({ shields: { percent: 90, level: 0.9, faces: [] } }), t0 + 2000);
    const again = engine.process(snap({ shields: { percent: 40, level: 0.4, faces: [] } }), t0 + 13000);
    assert.ok(again.some((item) => item.ruleId === 'shields_low'));
  });

  it('fires critical and down as shields collapse', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const t0 = 2_000_000;
    engine.process(snap(), t0);
    const critical = engine.process(snap({ shields: { percent: 20, level: 0.2, faces: [] } }), t0 + 20);
    assert.ok(critical.some((item) => item.ruleId === 'shields_critical'));
    const down = engine.process(snap({ shields: { percent: 0, level: 0, faces: [] } }), t0 + 40);
    assert.ok(down.some((item) => item.ruleId === 'shields_down'));
  });

  it('alerts on low and depleted countermeasures', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const t0 = 3_000_000;
    engine.process(snap(), t0);
    const low = engine.process(snap({ countermeasures: { total: 5, decoy: 3, noise: 2 } }), t0 + 10);
    assert.ok(low.some((item) => item.ruleId === 'cm_low'));
    const empty = engine.process(snap({ countermeasures: { total: 0, decoy: 0, noise: 0 } }), t0 + 20);
    assert.ok(empty.some((item) => item.ruleId === 'cm_depleted'));
  });

  it('fires when an annunciator trips and when jurisdiction or CrimeStat changes', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const t0 = 4_000_000;
    engine.process(snap(), t0);

    const tripped = engine.process(
      snap({
        annunciators: {
          ...snap().annunciators,
          misl: 'ANNUNCIATOR_STATE_MAJOR_ON',
        },
      }),
      t0 + 10
    );
    assert.ok(tripped.some((item) => item.ruleId === 'annunciators'));

    const zone = engine.process(
      snap({
        location: {
          label: 'Port Olisar',
          jurisdictionId: 'CRUSADER',
          jurisdictionName: 'Crusader Industries',
          armisticeZone: true,
        },
      }),
      t0 + 20
    );
    assert.ok(zone.some((item) => item.ruleId === 'jurisdiction'));

    const crime = engine.process(snap({ crimeStat: 2 }), t0 + 30);
    assert.ok(crime.some((item) => item.ruleId === 'crimestat'));
  });

  it('fires survival vitals and discrete downed/dead events', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const t0 = 5_000_000;
    engine.process(snap(), t0);
    const vitals = engine.process(
      snap({
        vitals: { healthPct: 20, oxygenPct: 18, hungerPct: 10, thirstPct: 12, bodyTemp: 34.0 },
      }),
      t0 + 10
    );
    for (const id of ['vitals_health', 'vitals_oxygen', 'vitals_hunger', 'vitals_thirst', 'vitals_temp']) {
      assert.ok(vitals.some((item) => item.ruleId === id), id);
    }
    const downed = engine.process(snap({ events: ['ACTOR_DOWNED'] }), t0 + 20);
    assert.ok(downed.some((item) => item.ruleId === 'actor_downed'));
    const dead = engine.process(snap({ events: ['ACTOR_DEAD'] }), t0 + 30);
    assert.ok(dead.some((item) => item.ruleId === 'actor_dead'));
  });

  it('honors disabled rules and preview callouts', () => {
    const alerts = JSON.parse(JSON.stringify(DEFAULT_ALERTS));
    alerts.shields_low.enabled = false;
    const engine = new AlertEngine(alerts);
    const fired = engine.process(snap({ shields: { percent: 10, level: 0.1, faces: [] } }), 10);
    assert.equal(fired.filter((item) => item.ruleId === 'shields_low').length, 0);
    const preview = engine.preview('actor_dead');
    assert.equal(preview.preview, true);
    assert.match(preview.text, /dead/i);
  });

  it('fires hull, hydrogen, quantum fuel, arrival, and contract timeout callouts', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const t0 = 6_000_000;
    engine.process(snap({
      vehiclePresent: true,
      vehicle: {
        health: 0.9,
        hydrogenFuel: 0.8,
        quantumFuel: 0.7,
        quantumTravel: { state: 'TRAVELING', destinationName: 'Area18' },
      },
    }), t0);

    const hull = engine.process(snap({
      vehicle: { health: 0.4, hydrogenFuel: 0.8, quantumFuel: 0.7, quantumTravel: { state: 'TRAVELING', destinationName: 'Area18' } },
    }), t0 + 10);
    assert.ok(hull.some((item) => item.ruleId === 'hull_low'));

    const fuel = engine.process(snap({
      vehicle: { health: 0.4, hydrogenFuel: 0.1, quantumFuel: 0.1, quantumTravel: { state: 'TRAVELING', destinationName: 'Area18' } },
    }), t0 + 20);
    assert.ok(fuel.some((item) => item.ruleId === 'hydrogen_low'));
    assert.ok(fuel.some((item) => item.ruleId === 'quantum_fuel_low'));

    const arrived = engine.process(snap({
      vehicle: { health: 0.4, hydrogenFuel: 0.1, quantumFuel: 0.1, quantumTravel: { state: 'COOLDOWN', destinationName: '' } },
      location: { label: 'Stanton / ArcCorp / Area18', jurisdictionId: 'UEE', jurisdictionName: 'UEE', armisticeZone: true },
    }), t0 + 30);
    assert.ok(arrived.some((item) => item.ruleId === 'quantum_arrival'));
    assert.match(arrived.find((item) => item.ruleId === 'quantum_arrival').text, /Area18/);

    const timeout = engine.process(snap({
      contract: { title: 'Haul', endsAtUnixMs: t0 + 90_000 },
    }), t0 + 40);
    assert.ok(timeout.some((item) => item.ruleId === 'contract_timeout'));
  });
});
