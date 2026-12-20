'use strict';

const { pointForName } = require('./system-map');

function distance(a, b) {
  if (!a || !b) return 0;
  return Math.hypot((b.x || 0) - (a.x || 0), (b.y || 0) - (a.y || 0));
}

class QuantumTrack {
  constructor() {
    this.leg = null;
  }

  reset() {
    this.leg = null;
  }

  apply(snapshot) {
    const map = snapshot && snapshot.location ? snapshot.location.map : null;
    const travel = snapshot && snapshot.vehicle ? snapshot.vehicle.quantumTravel : null;
    if (!travel || !map || (travel.state !== 'ALIGNING' && travel.state !== 'TRAVELING')) {
      this.leg = null;
      return snapshot;
    }

    const destination = travel.destinationPoint
      || pointForName(map.layout, travel.destinationName)
      || pointForName(map.layout, travel.destinationId);
    if (destination) travel.destinationPoint = destination;

    const legKey = travel.destinationName || travel.destinationId || '';
    if (!this.leg || this.leg.destination !== legKey) {
      this.leg = {
        destination: legKey,
        origin: map.playerPoint ? { ...map.playerPoint } : null,
        startRemaining: travel.remainingDistanceM,
        startEta: travel.etaSeconds,
      };
    }
    if (travel.remainingDistanceM != null && (this.leg.startRemaining == null || travel.remainingDistanceM > this.leg.startRemaining)) {
      this.leg.startRemaining = travel.remainingDistanceM;
    }
    if (travel.etaSeconds != null && (this.leg.startEta == null || travel.etaSeconds > this.leg.startEta)) {
      this.leg.startEta = travel.etaSeconds;
    }

    const origin = this.leg.origin;
    travel.originPoint = origin;
    let progress = 0;
    if (travel.state === 'TRAVELING' && origin && destination) {
      const route = distance(origin, destination);
      if (travel.remainingDistanceM != null && route > 0) {
        const span = Math.max(route, this.leg.startRemaining || 0, travel.remainingDistanceM);
        progress = 1 - travel.remainingDistanceM / span;
      } else if (travel.etaSeconds != null && this.leg.startEta) {
        progress = 1 - travel.etaSeconds / this.leg.startEta;
      }
      progress = Math.max(0, Math.min(1, progress));
    }
    if (origin && destination && travel.state === 'TRAVELING') {
      travel.trackPoint = {
        x: origin.x + (destination.x - origin.x) * progress,
        y: origin.y + (destination.y - origin.y) * progress,
        progress,
      };
    } else if (origin) {
      travel.trackPoint = { x: origin.x, y: origin.y, progress: 0 };
    }
    return snapshot;
  }
}

module.exports = { QuantumTrack, distance };
