'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EconomyTracker } = require('../src/shared/economy-tracker');
const { DemoSimulator } = require('../src/main/simulator');
const { ContractLatch } = require('../src/shared/contract-latch');
const { normalizeFrame } = require('../src/shared/frame');
const { AppStore } = require('../src/main/store');

function frameWith({ revision, title, objective, details, balance, location, events }) {
  const frame = {
    header: { sequence: 1, gameTimeUnixMs: Date.now() },
    actor: {
      state: {
        uecBalance: balance,
        playerName: 'Tester',
        crimeStat: 0,
        location: {
          hierarchy: [{ id: 'STANTON', displayName: location || 'Stanton' }],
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
        contractId: 'c1',
        title,
        giverName: 'Covalex',
        currentObjective: { text: objective },
        objectivesCompleted: 0,
        objectivesTotal: 2,
      };
    }
  }
  if (events) frame.events = { events: events.map((type) => ({ type })) };
  return frame;
}

describe('aUEC and contract tracker', () => {
  it('keeps contract details across revisions until new details arrive', () => {
    const latch = new ContractLatch();
    latch.absorb(frameWith({ revision: 3, title: 'Cargo Haul', objective: 'Collect', details: true, balance: 1000 }));
    latch.absorb(frameWith({ revision: 3, details: false, balance: 1000 }));
    assert.equal(latch.snapshot().title, 'Cargo Haul');
    latch.absorb(frameWith({ revision: 4, details: false, balance: 1000 }));
    assert.equal(latch.pending(), true);
    assert.equal(latch.snapshot().title, 'Cargo Haul');
    latch.absorb(frameWith({ revision: 4, title: 'Cargo Haul II', objective: 'Deliver', details: true, balance: 1000 }));
    assert.equal(latch.pending(), false);
    assert.equal(latch.snapshot().title, 'Cargo Haul II');
    assert.equal(latch.snapshot().objective, 'Deliver');
  });

  it('computes net profit, aUEC per hour, payouts, and death events', () => {
    let now = 1_700_000_000_000;
    const tracker = new EconomyTracker({ now: () => now, startedAt: now });
    const latch = new ContractLatch();

    const apply = (opts) => {
      const snapshot = normalizeFrame(frameWith(opts), latch);
      return tracker.process(snapshot, now);
    };

    apply({ revision: 1, title: 'Cargo Haul', objective: 'Collect', details: true, balance: 10000, location: 'Port Olisar' });
    now += 30 * 60 * 1000;
    apply({ revision: 1, details: false, balance: 10000, location: 'Port Olisar' });
    now += 30 * 60 * 1000;
    const afterPay = apply({
      revision: 2,
      title: 'Cargo Haul',
      objective: 'Complete',
      details: true,
      balance: 16000,
      location: 'Port Olisar',
    });

    assert.equal(afterPay.currentBalance, 16000);
    assert.equal(afterPay.netProfit, 6000);
    assert.ok(Math.abs(afterPay.auecPerHour - 6000) < 1);
    assert.equal(afterPay.activeContract.title, 'Cargo Haul');
    assert.ok(afterPay.contractBreakdown[0].earned >= 6000);

    now += 1000;
    const afterDeath = apply({
      revision: 2,
      details: false,
      balance: 15500,
      location: 'Port Olisar',
      events: ['GAME_EVENT_TYPE_ACTOR_DEAD'],
    });
    assert.equal(afterDeath.netProfit, 5500);
    assert.ok(afterDeath.ledger.some((entry) => entry.type === 'death'));
    assert.ok(afterDeath.ledger.some((entry) => entry.type === 'expense' && entry.amount === -500));
  });

  it('tracks contract title changes and persists session JSON plus CSV', () => {
    let now = 1_800_000_000_000;
    const tracker = new EconomyTracker({ now: () => now, startedAt: now, sessionId: 'session-test' });
    const latch = new ContractLatch();
    tracker.process(normalizeFrame(frameWith({
      revision: 1, title: 'Bounty A', objective: 'Hunt', details: true, balance: 5000, location: 'Yela',
    }), latch), now);
    now += 5000;
    tracker.process(normalizeFrame(frameWith({
      revision: 2, title: 'Bounty B', objective: 'Collect', details: true, balance: 5000, location: 'Yela',
    }), latch), now);
    assert.ok(tracker.getState(now).ledger.some((entry) => entry.type === 'contract_change'));

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-board-'));
    const store = new AppStore(dir);
    store.saveCurrentSession(tracker.toJSON());
    const restored = EconomyTracker.fromJSON(store.loadCurrentSession(), { now: () => now });
    assert.equal(restored.sessionId, 'session-test');
    assert.equal(restored.activeContract.title, 'Bounty B');
    const csv = restored.exportCsv();
    assert.match(csv, /timestamp,isoTime,type/);
    store.archiveSession({ ...restored.toJSON(), endedAt: now });
    assert.equal(store.loadHistory().length, 1);
  });

  it('emits downed and death once per demo loop instead of every frame', () => {
    const sim = new DemoSimulator();
    const originalNow = Date.now;
    let fake = 2_000_000_000_000;
    Date.now = () => fake;
    sim.startedAt = fake;
    const counts = { downed: 0, dead: 0 };
    for (let i = 0; i < 2000; i += 1) {
      const frame = sim.nextFrame();
      const types = frame.events && frame.events.events ? frame.events.events.map((event) => event.type) : [];
      if (types.includes('GAME_EVENT_TYPE_ACTOR_DOWNED')) counts.downed += 1;
      if (types.includes('GAME_EVENT_TYPE_ACTOR_DEAD')) counts.dead += 1;
      fake += 50;
    }
    Date.now = originalNow;
    assert.equal(counts.downed, 1);
    assert.equal(counts.dead, 1);
  });
});
