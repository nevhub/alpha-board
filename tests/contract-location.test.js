'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { findPlacesInText, ContractPlaceTracker, contractAcceptCallout } = require('../src/shared/contract-location');
const { AlertEngine } = require('../src/shared/alert-engine');
const { DEFAULT_ALERTS } = require('../src/shared/defaults');
const { ContractLatch } = require('../src/shared/contract-latch');
const { normalizeFrame } = require('../src/shared/frame');
const { DemoSimulator } = require('../src/main/simulator');
const { LocationHold } = require('../src/shared/location-hold');

function frameWith({ revision, title, objective, details, location, contractId }) {
  const frame = {
    header: { sequence: 1, gameTimeUnixMs: Date.now() },
    actor: {
      state: {
        uecBalance: 1000,
        playerName: 'Tester',
        crimeStat: 0,
        location: {
          hierarchy: (location || ['Stanton', 'Crusader', 'Crusader orbit']).map((name) => ({
            id: name.toUpperCase().replace(/\s+/g, '_'),
            displayName: name,
          })),
          jurisdiction: { id: 'UEE', displayName: 'UEE' },
          armisticeZone: false,
        },
      },
    },
  };
  if (revision) {
    frame.actor.state.trackedContract = { revision };
    if (details) {
      frame.actor.state.trackedContract.details = {
        contractId: contractId || 'c1',
        title,
        giverName: 'Covalex',
        currentObjective: { text: objective },
        objectivesCompleted: 0,
        objectivesTotal: 2,
      };
    }
  }
  return frame;
}

describe('contract location', () => {
  it('reads named places out of objective text', () => {
    assert.deepEqual(findPlacesInText('Collect 4/8 processed food crates at Port Olisar'), ['Port Olisar']);
    assert.deepEqual(findPlacesInText('Deliver 3/5 boxes to Area 18'), ['Area18']);
    assert.deepEqual(findPlacesInText('Deliver boxes from Port Olisar to Area18'), ['Port Olisar', 'Area18']);
    assert.deepEqual(findPlacesInText('Eliminate the bounty target near Yela'), ['Yela']);
    assert.deepEqual(findPlacesInText('Return to a clinic'), []);
    assert.deepEqual(findPlacesInText('Collect the green crate'), []);
  });

  it('keeps the accept location after the player moves and updates the objective place', () => {
    const latch = new ContractLatch();
    const places = new ContractPlaceTracker();
    const first = places.apply(normalizeFrame(frameWith({
      revision: 1,
      title: 'Covalex cargo haul',
      objective: 'Collect 4/8 processed food crates at Port Olisar',
      details: true,
      location: ['Stanton', 'Crusader', 'Crusader orbit'],
    }), latch));

    assert.equal(first.contract.acceptedAt, 'Stanton / Crusader / Crusader orbit');
    assert.equal(first.contract.acceptedAtShort, 'Crusader orbit');
    assert.equal(first.contract.objectiveLocation, 'Port Olisar');
    assert.equal(
      contractAcceptCallout(first.contract),
      'Contract accepted at Crusader orbit. Objective location, Port Olisar'
    );

    const moved = places.apply(normalizeFrame(frameWith({
      revision: 2,
      title: 'Covalex cargo haul',
      objective: 'Deliver processed food to Port Olisar',
      details: true,
      location: ['Stanton', 'Crusader', 'Port Olisar'],
    }), latch));
    assert.equal(moved.contract.acceptedAtShort, 'Crusader orbit');
    assert.equal(moved.contract.objectiveLocation, 'Port Olisar');
  });

  it('calls out the accept location once, then a new objective location', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const latch = new ContractLatch();
    const places = new ContractPlaceTracker();
    const t0 = 3_000_000;

    const accepted = places.apply(normalizeFrame(frameWith({
      revision: 1,
      title: 'Covalex cargo haul',
      objective: 'Collect 4/8 processed food crates at Port Olisar',
      details: true,
    }), latch));
    const first = engine.process(accepted, t0);
    const call = first.find((item) => item.ruleId === 'contract_location');
    assert.ok(call);
    assert.match(call.text, /Contract accepted at Crusader orbit/);
    assert.match(call.text, /Port Olisar/);

    const same = engine.process(places.apply(normalizeFrame(frameWith({
      revision: 1,
      details: false,
    }), latch)), t0 + 50);
    assert.equal(same.filter((item) => item.ruleId === 'contract_location').length, 0);

    const next = engine.process(places.apply(normalizeFrame(frameWith({
      revision: 2,
      title: 'Covalex cargo haul',
      objective: 'Eliminate the bounty target near Yela',
      details: true,
      contractId: 'c1',
    }), latch)), t0 + 100);
    const updated = next.find((item) => item.ruleId === 'contract_location');
    assert.ok(updated);
    assert.equal(updated.text, 'Objective location, Yela');
  });

  it('waits for contract details before calling out', () => {
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const latch = new ContractLatch();
    const places = new ContractPlaceTracker();
    const pending = places.apply(normalizeFrame(frameWith({ revision: 4, details: false }), latch));
    assert.equal(engine.process(pending, 10).filter((item) => item.ruleId === 'contract_location').length, 0);

    const ready = places.apply(normalizeFrame(frameWith({
      revision: 4,
      title: 'Bounty',
      objective: 'Return to a clinic',
      details: true,
      contractId: 'bounty-1',
    }), latch));
    const fired = engine.process(ready, 20);
    const call = fired.find((item) => item.ruleId === 'contract_location');
    assert.ok(call);
    assert.equal(call.text, 'Contract accepted at Crusader orbit');
    assert.equal(ready.contract.objectiveLocation, '');
  });

  it('finds the demo haul location on the first contract', () => {
    const sim = new DemoSimulator();
    const latch = new ContractLatch();
    const places = new ContractPlaceTracker();
    const engine = new AlertEngine(DEFAULT_ALERTS);
    let call = null;
    for (let i = 0; i < 5; i += 1) {
      const snapshot = places.apply(normalizeFrame(sim.nextFrame(), latch));
      const fired = engine.process(snapshot, 1_000 + i);
      call = call || fired.find((item) => item.ruleId === 'contract_location');
      if (snapshot.contract && snapshot.contract.objectiveLocation) {
        assert.equal(snapshot.contract.objectiveLocation, 'Port Olisar');
      }
    }
    assert.ok(call);
    assert.match(call.text, /Port Olisar/);
  });

  it('records the Yela belt when the demo bounty is accepted', () => {
    const sim = new DemoSimulator();
    const latch = new ContractLatch();
    const places = new ContractPlaceTracker();
    const hold = new LocationHold();
    const engine = new AlertEngine(DEFAULT_ALERTS);
    const originalNow = Date.now;
    let fake = 2_100_000_000_000;
    Date.now = () => fake;
    sim.startedAt = fake;
    let bounty = null;
    let call = null;
    for (let i = 0; i < 1100; i += 1) {
      const snapshot = places.apply(hold.apply(normalizeFrame(sim.nextFrame(), latch)));
      const fired = engine.process(snapshot, fake);
      if (snapshot.contract && snapshot.contract.contractId === 'demo-bounty-nt' && !bounty) {
        bounty = snapshot;
        call = fired.find((item) => item.ruleId === 'contract_location') || call;
      }
      fake += 50;
    }
    Date.now = originalNow;
    assert.ok(bounty);
    assert.equal(bounty.contract.acceptedAt, 'Stanton / Yela / Yela asteroid belt');
    assert.equal(bounty.contract.objectiveLocation, 'Yela');
    assert.ok(call);
    assert.match(call.text, /Yela asteroid belt/);
    assert.match(call.text, /Objective location, Yela/);
  });
});
