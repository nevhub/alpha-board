'use strict';

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function hoursBetween(start, end) {
  const ms = Math.max(0, end - start);
  return Math.max(ms / 3600000, 1 / 3600);
}

function emptyBucket() {
  return { earned: 0, spent: 0, count: 0, durationMs: 0 };
}

class EconomyTracker {
  constructor(options = {}) {
    this.nowFn = options.now || (() => Date.now());
    this.resetSession(options.startedAt || this.nowFn(), options.sessionId);
  }

  resetSession(startedAt, sessionId) {
    const t = startedAt || this.nowFn();
    this.sessionId = sessionId || uid('session');
    this.startedAt = t;
    this.endedAt = null;
    this.startBalance = null;
    this.currentBalance = null;
    this.lastBalance = null;
    this.ledger = [];
    this.contracts = {};
    this.locations = {};
    this.activeContract = null;
    this.contractStartedAt = null;
    this.lastContractTitle = '';
    this.lastLocationLabel = '';
    this.lastRevision = 0;
  }

  process(snapshot, now) {
    const t = now || this.nowFn();
    if (!snapshot) return this.getState(t);

    if (snapshot.location && snapshot.location.label) {
      this.lastLocationLabel = snapshot.location.label;
    }

    if (snapshot.uecBalance != null) {
      if (this.startBalance == null) this.startBalance = snapshot.uecBalance;
      if (this.lastBalance != null && snapshot.uecBalance !== this.lastBalance) {
        const delta = snapshot.uecBalance - this.lastBalance;
        this._recordDelta(delta, snapshot, t);
      }
      this.lastBalance = snapshot.uecBalance;
      this.currentBalance = snapshot.uecBalance;
    }

    this._trackContract(snapshot, t);

    if (Array.isArray(snapshot.events)) {
      for (const event of snapshot.events) {
        if (event === 'ACTOR_DOWNED' || event === 'ACTOR_DEAD') {
          this.ledger.push({
            id: uid('evt'),
            type: event === 'ACTOR_DEAD' ? 'death' : 'downed',
            amount: 0,
            balance: this.currentBalance,
            contract: this.lastContractTitle,
            location: this.lastLocationLabel,
            note: event === 'ACTOR_DEAD' ? 'Actor dead' : 'Actor downed',
            timestamp: t,
          });
        }
      }
    }

    return this.getState(t);
  }

  _recordDelta(delta, snapshot, t) {
    const contractTitle =
      (snapshot.contract && snapshot.contract.title) || this.lastContractTitle || 'Untracked activity';
    const location = (snapshot.location && snapshot.location.label) || this.lastLocationLabel || 'Unknown location';
    const type = delta > 0 ? 'earning' : 'expense';
    this.ledger.push({
      id: uid('uec'),
      type,
      amount: delta,
      balance: snapshot.uecBalance,
      contract: contractTitle,
      location,
      note: delta > 0 ? 'aUEC received' : 'aUEC spent',
      timestamp: t,
    });

    if (delta > 0) {
      this._bump(this.contracts, contractTitle, delta, t);
      this._bump(this.locations, location, delta, t);
    } else {
      this._spend(this.contracts, contractTitle, Math.abs(delta));
      this._spend(this.locations, location, Math.abs(delta));
    }
  }

  _bump(map, key, amount, t) {
    if (!map[key]) map[key] = emptyBucket();
    map[key].earned += amount;
    map[key].count += 1;
    if (this.contractStartedAt && key === this.lastContractTitle) {
      map[key].durationMs += Math.max(0, t - this.contractStartedAt);
    }
  }

  _spend(map, key, amount) {
    if (!map[key]) map[key] = emptyBucket();
    map[key].spent += amount;
  }

  _trackContract(snapshot, t) {
    const contract = snapshot.contract;
    if (!contract) {
      if (this.activeContract) {
        this.ledger.push({
          id: uid('contract'),
          type: 'contract_end',
          amount: 0,
          balance: this.currentBalance,
          contract: this.activeContract.title || this.lastContractTitle,
          location: this.lastLocationLabel,
          note: 'Tracked contract cleared',
          timestamp: t,
        });
        this.activeContract = null;
        this.contractStartedAt = null;
        this.lastRevision = 0;
      }
      return;
    }

    const title = contract.title || this.lastContractTitle || `Contract r${contract.revision}`;
    if (!this.activeContract) {
      this.activeContract = { ...contract, title };
      this.contractStartedAt = t;
      this.lastContractTitle = title;
      this.lastRevision = contract.revision;
      this.ledger.push({
        id: uid('contract'),
        type: 'contract_start',
        amount: 0,
        balance: this.currentBalance,
        contract: title,
        location: this.lastLocationLabel,
        note: contractStartNote(contract),
        timestamp: t,
      });
      return;
    }

    if (contract.revision !== this.lastRevision) {
      const previousTitle = this.activeContract.title || this.lastContractTitle;
      const nextTitle = contract.title || previousTitle;
      if (nextTitle && previousTitle && nextTitle !== previousTitle) {
        this.ledger.push({
          id: uid('contract'),
          type: 'contract_change',
          amount: 0,
          balance: this.currentBalance,
          contract: nextTitle,
          location: this.lastLocationLabel,
          note: `Contract changed from ${previousTitle}`,
          timestamp: t,
        });
        this.contractStartedAt = t;
      } else if (contract.objective && contract.objective !== this.activeContract.objective) {
        this.ledger.push({
          id: uid('contract'),
          type: 'objective',
          amount: 0,
          balance: this.currentBalance,
          contract: nextTitle,
          location: this.lastLocationLabel,
          note: contract.objective,
          timestamp: t,
        });
      }
      this.lastRevision = contract.revision;
    }

    this.activeContract = {
      ...this.activeContract,
      ...contract,
      title: contract.title || this.activeContract.title,
      objective: contract.objective || this.activeContract.objective,
    };
    if (this.activeContract.title) this.lastContractTitle = this.activeContract.title;
  }

  netProfit() {
    if (this.startBalance == null || this.currentBalance == null) return 0;
    return this.currentBalance - this.startBalance;
  }

  auecPerHour(now) {
    const t = now || this.nowFn();
    const end = this.endedAt || t;
    return this.netProfit() / hoursBetween(this.startedAt, end);
  }

  elapsedMs(now) {
    const t = now || this.nowFn();
    return Math.max(0, (this.endedAt || t) - this.startedAt);
  }

  contractElapsedMs(now) {
    if (!this.contractStartedAt) return 0;
    const t = now || this.nowFn();
    return Math.max(0, t - this.contractStartedAt);
  }

  breakdown(map, now) {
    const t = now || this.nowFn();
    const sessionHours = hoursBetween(this.startedAt, this.endedAt || t);
    return Object.entries(map)
      .map(([name, bucket]) => {
        const hours = bucket.durationMs > 0 ? bucket.durationMs / 3600000 : sessionHours;
        return {
          name,
          earned: bucket.earned,
          spent: bucket.spent,
          count: bucket.count,
          average: bucket.count ? bucket.earned / bucket.count : 0,
          auecPerHour: hours > 0 ? bucket.earned / hours : 0,
        };
      })
      .sort((a, b) => b.earned - a.earned);
  }

  getState(now) {
    const t = now || this.nowFn();
    return {
      sessionId: this.sessionId,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      startBalance: this.startBalance,
      currentBalance: this.currentBalance,
      netProfit: this.netProfit(),
      auecPerHour: this.auecPerHour(t),
      elapsedMs: this.elapsedMs(t),
      activeContract: this.activeContract
        ? {
            ...this.activeContract,
            elapsedMs: this.contractElapsedMs(t),
          }
        : null,
      ledger: this.ledger.slice(),
      contractBreakdown: this.breakdown(this.contracts, t),
      locationBreakdown: this.breakdown(this.locations, t),
    };
  }

  toJSON() {
    return {
      sessionId: this.sessionId,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      startBalance: this.startBalance,
      currentBalance: this.currentBalance,
      lastBalance: this.lastBalance,
      ledger: this.ledger,
      contracts: this.contracts,
      locations: this.locations,
      activeContract: this.activeContract,
      contractStartedAt: this.contractStartedAt,
      lastContractTitle: this.lastContractTitle,
      lastLocationLabel: this.lastLocationLabel,
      lastRevision: this.lastRevision,
    };
  }

  static fromJSON(data, options = {}) {
    const tracker = new EconomyTracker({ now: options.now, startedAt: data.startedAt, sessionId: data.sessionId });
    tracker.endedAt = data.endedAt || null;
    tracker.startBalance = data.startBalance;
    tracker.currentBalance = data.currentBalance;
    tracker.lastBalance = data.lastBalance;
    tracker.ledger = Array.isArray(data.ledger) ? data.ledger : [];
    tracker.contracts = data.contracts || {};
    tracker.locations = data.locations || {};
    tracker.activeContract = data.activeContract || null;
    tracker.contractStartedAt = data.contractStartedAt || null;
    tracker.lastContractTitle = data.lastContractTitle || '';
    tracker.lastLocationLabel = data.lastLocationLabel || '';
    tracker.lastRevision = data.lastRevision || 0;
    return tracker;
  }

  exportCsv() {
    const header = ['timestamp', 'isoTime', 'type', 'amount', 'balance', 'contract', 'location', 'note'];
    const rows = [header.join(',')];
    for (const entry of this.ledger) {
      const cols = [
        entry.timestamp,
        new Date(entry.timestamp).toISOString(),
        entry.type,
        entry.amount,
        entry.balance == null ? '' : entry.balance,
        csvEscape(entry.contract),
        csvEscape(entry.location),
        csvEscape(entry.note),
      ];
      rows.push(cols.join(','));
    }
    return rows.join('\n');
  }
}

function contractStartNote(contract) {
  const parts = [];
  if (contract && contract.objective) parts.push(contract.objective);
  if (contract && contract.objectiveLocation) parts.push(`Objective location ${contract.objectiveLocation}`);
  if (contract && contract.acceptedAt) parts.push(`Accepted at ${contract.acceptedAt}`);
  return parts.join(' · ') || 'Contract tracked';
}

function csvEscape(value) {
  const text = value == null ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

module.exports = { EconomyTracker, hoursBetween };
