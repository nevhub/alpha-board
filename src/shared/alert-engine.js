'use strict';

const { cloneAlerts } = require('./defaults');
const { ANNUNCIATOR_LABELS, isAnnunciatorWarning } = require('./frame');
const { contractAcceptCallout } = require('./contract-location');

function nowMs(now) {
  return typeof now === 'number' ? now : Date.now();
}

class AlertEngine {
  constructor(alerts) {
    this.rules = cloneAlerts(alerts);
    this.reset();
  }

  reset() {
    this.lastFired = {};
    this.active = {};
    this.prevCrimeStat = null;
    this.prevJurisdiction = null;
    this.prevArmistice = null;
    this.prevAnnunciators = {};
    this.seenActor = false;
    this.prevContractKey = null;
    this.prevObjectiveLocation = '';
    this.prevQuantumState = '';
    this.prevQuantumDestination = '';
  }

  configure(alerts) {
    this.rules = cloneAlerts(alerts);
  }

  preview(ruleId) {
    const rule = this.rules[ruleId];
    if (!rule) return null;
    const text = ruleId === 'contract_location'
      ? 'Contract accepted at Port Olisar. Objective location, Area18'
      : rule.callout;
    return this._event(rule, text, Date.now(), true);
  }

  process(snapshot, now) {
    const t = nowMs(now);
    const fired = [];
    if (!snapshot) return fired;

    this._threshold(fired, t, 'shields_down', snapshot.shields && snapshot.shields.percent, (value, rule) => value <= rule.threshold);
    this._threshold(fired, t, 'shields_critical', snapshot.shields && snapshot.shields.percent, (value, rule) => value <= rule.threshold);
    this._threshold(fired, t, 'shields_low', snapshot.shields && snapshot.shields.percent, (value, rule) => value <= rule.threshold);

    this._threshold(
      fired,
      t,
      'cm_depleted',
      snapshot.countermeasures ? snapshot.countermeasures.total : null,
      (value) => value <= 0
    );
    this._threshold(
      fired,
      t,
      'cm_low',
      snapshot.countermeasures ? snapshot.countermeasures.total : null,
      (value, rule) => value <= rule.threshold
    );

    this._annunciators(fired, t, snapshot);
    this._jurisdiction(fired, t, snapshot);
    this._crimestat(fired, t, snapshot);
    this._contractLocation(fired, t, snapshot);

    this._threshold(fired, t, 'vitals_health', snapshot.vitals && snapshot.vitals.healthPct, (value, rule) => value <= rule.threshold);
    this._threshold(fired, t, 'vitals_oxygen', snapshot.vitals && snapshot.vitals.oxygenPct, (value, rule) => value <= rule.threshold);
    this._threshold(fired, t, 'vitals_thirst', snapshot.vitals && snapshot.vitals.thirstPct, (value, rule) => value <= rule.threshold);
    this._threshold(fired, t, 'vitals_hunger', snapshot.vitals && snapshot.vitals.hungerPct, (value, rule) => value <= rule.threshold);
    this._temperature(fired, t, snapshot);

    const hullPct = snapshot.vehicle && snapshot.vehicle.health != null ? snapshot.vehicle.health * 100 : null;
    this._threshold(fired, t, 'hull_low', hullPct, (value, rule) => value <= rule.threshold);
    const hydrogenPct = snapshot.vehicle && snapshot.vehicle.hydrogenFuel != null ? snapshot.vehicle.hydrogenFuel * 100 : null;
    this._threshold(fired, t, 'hydrogen_low', hydrogenPct, (value, rule) => value <= rule.threshold);
    const quantumFuelPct = snapshot.vehicle && snapshot.vehicle.quantumFuel != null ? snapshot.vehicle.quantumFuel * 100 : null;
    this._threshold(fired, t, 'quantum_fuel_low', quantumFuelPct, (value, rule) => value <= rule.threshold);
    this._quantumArrival(fired, t, snapshot);
    this._contractTimeout(fired, t, snapshot);

    if (Array.isArray(snapshot.events)) {
      if (snapshot.events.includes('ACTOR_DOWNED')) {
        this._fireDiscrete(fired, t, 'actor_downed', 'You are downed');
      }
      if (snapshot.events.includes('ACTOR_DEAD')) {
        this._fireDiscrete(fired, t, 'actor_dead', 'You are dead');
      }
    }

    return fired;
  }

  _rule(id) {
    return this.rules[id];
  }

  _canFire(rule, t) {
    if (!rule || !rule.enabled) return false;
    const last = this.lastFired[rule.id];
    if (last != null && t - last < rule.cooldownMs) return false;
    return true;
  }

  _event(rule, text, t, preview) {
    return {
      id: `${rule.id}-${t}-${preview ? 'preview' : 'live'}`,
      ruleId: rule.id,
      label: rule.label,
      text,
      voiceText: text,
      voice: Boolean(rule.voice),
      chime: Boolean(rule.chime),
      timestamp: t,
      preview: Boolean(preview),
    };
  }

  _emit(fired, rule, text, t) {
    this.lastFired[rule.id] = t;
    fired.push(this._event(rule, text, t, false));
  }

  _threshold(fired, t, id, value, isBad) {
    const rule = this._rule(id);
    if (!rule) return;
    if (value == null || Number.isNaN(value)) {
      this.active[id] = false;
      return;
    }
    const bad = Boolean(isBad(value, rule));
    const wasActive = Boolean(this.active[id]);
    this.active[id] = bad;
    if (!bad) return;
    if (!rule.enabled) return;
    if (!wasActive || this._canFire(rule, t)) {
      if (this._canFire(rule, t) || !wasActive) {
        if (!rule.enabled) return;
        if (this.lastFired[id] != null && t - this.lastFired[id] < rule.cooldownMs) return;
        const rounded = Math.round(value);
        let text = rule.callout;
        if (id.startsWith('shields_') && id !== 'shields_down') text = `${rule.callout}, ${rounded} percent`;
        if (id.startsWith('cm_') && id !== 'cm_depleted') text = `${rule.callout}, ${rounded} remaining`;
        if (id.startsWith('vitals_') && id !== 'vitals_temp') text = `${rule.callout}, ${rounded} percent`;
        if (id === 'hull_low' || id === 'hydrogen_low' || id === 'quantum_fuel_low') {
          text = `${rule.callout}, ${rounded} percent`;
        }
        this._emit(fired, rule, text, t);
      }
    }
  }

  _temperature(fired, t, snapshot) {
    const rule = this._rule('vitals_temp');
    const temp = snapshot.vitals ? snapshot.vitals.bodyTemp : null;
    if (!rule) return;
    if (temp == null) {
      this.active.vitals_temp = false;
      return;
    }
    const low = rule.threshold;
    const high = rule.thresholdHigh != null ? rule.thresholdHigh : 39;
    const bad = temp <= low || temp >= high;
    const wasActive = Boolean(this.active.vitals_temp);
    this.active.vitals_temp = bad;
    if (!bad || !rule.enabled) return;
    if (this.lastFired.vitals_temp != null && t - this.lastFired.vitals_temp < rule.cooldownMs) return;
    if (!wasActive || this._canFire(rule, t)) {
      const text = temp <= low ? `Body temperature low, ${temp.toFixed(1)} degrees` : `Body temperature high, ${temp.toFixed(1)} degrees`;
      this._emit(fired, rule, text, t);
    }
  }

  _annunciators(fired, t, snapshot) {
    const rule = this._rule('annunciators');
    if (!snapshot.vehiclePresent) {
      this.prevAnnunciators = {};
      return;
    }
    const current = snapshot.annunciators || {};
    const newlyTripped = [];
    for (const [key, state] of Object.entries(current)) {
      const warning = isAnnunciatorWarning(state);
      const prevWarning = isAnnunciatorWarning(this.prevAnnunciators[key]);
      if (warning && !prevWarning) newlyTripped.push(key);
    }
    this.prevAnnunciators = { ...current };
    if (!newlyTripped.length || !rule || !rule.enabled) return;
    if (this.lastFired.annunciators != null && t - this.lastFired.annunciators < rule.cooldownMs) return;
    const names = newlyTripped.map((key) => ANNUNCIATOR_LABELS[key] || key).join(', ');
    this._emit(fired, rule, `Warning, ${names}`, t);
  }

  _jurisdiction(fired, t, snapshot) {
    const rule = this._rule('jurisdiction');
    if (!snapshot.location) return;
    const key = `${snapshot.location.jurisdictionId || ''}|${snapshot.location.armisticeZone ? '1' : '0'}`;
    if (this.prevJurisdiction == null) {
      this.prevJurisdiction = key;
      this.prevArmistice = snapshot.location.armisticeZone;
      return;
    }
    if (key === this.prevJurisdiction) return;
    const previousArmistice = this.prevArmistice;
    this.prevJurisdiction = key;
    this.prevArmistice = snapshot.location.armisticeZone;
    if (!rule || !rule.enabled) return;
    if (this.lastFired.jurisdiction != null && t - this.lastFired.jurisdiction < rule.cooldownMs) return;
    let text;
    if (snapshot.location.armisticeZone && !previousArmistice) text = 'Entering armistice zone';
    else if (!snapshot.location.armisticeZone && previousArmistice) text = 'Leaving armistice zone';
    else if (snapshot.location.jurisdictionName) text = `Entering ${snapshot.location.jurisdictionName} jurisdiction`;
    else text = 'Leaving jurisdiction';
    this._emit(fired, rule, text, t);
  }

  _crimestat(fired, t, snapshot) {
    const rule = this._rule('crimestat');
    if (snapshot.crimeStat == null) return;
    if (this.prevCrimeStat == null) {
      this.prevCrimeStat = snapshot.crimeStat;
      return;
    }
    if (snapshot.crimeStat > this.prevCrimeStat) {
      const gained = this.prevCrimeStat === 0;
      this.prevCrimeStat = snapshot.crimeStat;
      if (!rule || !rule.enabled) return;
      if (this.lastFired.crimestat != null && t - this.lastFired.crimestat < rule.cooldownMs) return;
      const text = gained ? `CrimeStat gained, level ${snapshot.crimeStat}` : `CrimeStat increased to ${snapshot.crimeStat}`;
      this._emit(fired, rule, text, t);
      return;
    }
    this.prevCrimeStat = snapshot.crimeStat;
  }

  _contractLocation(fired, t, snapshot) {
    const contract = snapshot.contract;
    if (!contract) {
      this.prevContractKey = null;
      this.prevObjectiveLocation = '';
      return;
    }
    if (!contract.title && !contract.objective) return;

    const key = contract.contractId || contract.title || `r${contract.revision}`;
    const destination = contract.objectiveLocation || '';
    const rule = this._rule('contract_location');

    if (key !== this.prevContractKey) {
      this.prevContractKey = key;
      this.prevObjectiveLocation = destination;
      if (!rule || !rule.enabled) return;
      this._emit(fired, rule, contractAcceptCallout(contract), t);
      return;
    }

    if (!destination || destination === this.prevObjectiveLocation) return;
    this.prevObjectiveLocation = destination;
    if (!rule || !rule.enabled) return;
    this._emit(fired, rule, `Objective location, ${destination}`, t);
  }

  _quantumArrival(fired, t, snapshot) {
    const quantum = snapshot.vehicle && snapshot.vehicle.quantumTravel ? snapshot.vehicle.quantumTravel : null;
    const state = quantum && quantum.state ? quantum.state : '';
    const destination = (quantum && quantum.destinationName) || this.prevQuantumDestination || '';
    if (state === 'TRAVELING' && quantum && quantum.destinationName) {
      this.prevQuantumDestination = quantum.destinationName;
    }
    const arrived = this.prevQuantumState === 'TRAVELING' && state && state !== 'TRAVELING';
    this.prevQuantumState = state;
    if (!arrived) return;
    const where = destination || (snapshot.location && snapshot.location.label) || '';
    this.prevQuantumDestination = '';
    const text = where ? `Arrived at ${where}` : 'Quantum arrival';
    this._fireDiscrete(fired, t, 'quantum_arrival', text);
  }

  _contractTimeout(fired, t, snapshot) {
    const rule = this._rule('contract_timeout');
    const endsAt = snapshot.contract && snapshot.contract.endsAtUnixMs ? Number(snapshot.contract.endsAtUnixMs) : null;
    if (!rule || endsAt == null || !Number.isFinite(endsAt) || endsAt <= 0) {
      this.active.contract_timeout = false;
      return;
    }
    const remainingSec = (endsAt - t) / 1000;
    if (remainingSec < 0) {
      this.active.contract_timeout = false;
      return;
    }
    const wasActive = Boolean(this.active.contract_timeout);
    const bad = remainingSec <= rule.threshold;
    this.active.contract_timeout = bad;
    if (!bad || !rule.enabled) return;
    if (this.lastFired.contract_timeout != null && t - this.lastFired.contract_timeout < rule.cooldownMs) return;
    if (!wasActive || this._canFire(rule, t)) {
      const seconds = Math.max(0, Math.round(remainingSec));
      this._emit(fired, rule, `${rule.callout}, ${seconds} seconds left`, t);
    }
  }

  _fireDiscrete(fired, t, id, text) {
    const rule = this._rule(id);
    if (!rule || !rule.enabled) return;
    if (this.lastFired[id] != null && t - this.lastFired[id] < rule.cooldownMs) return;
    this._emit(fired, rule, text, t);
  }
}

module.exports = { AlertEngine };
