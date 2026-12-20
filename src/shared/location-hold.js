'use strict';

const { pointForName } = require('./system-map');

function plottable(location) {
  return Boolean(location && location.map && location.map.playerPoint);
}

function incomplete(location) {
  const map = location && location.map;
  if (!location || !map || !map.known) return true;
  // Seated flight often reports only the system. A longer path is a real named place.
  return !map.path || map.path.length <= 1;
}

class LocationHold {
  constructor() {
    this.reset();
  }

  reset() {
    this.held = null;
  }

  apply(snapshot) {
    if (!snapshot) return snapshot;
    const location = snapshot.location || null;
    if (plottable(location)) {
      this.held = location;
      return snapshot;
    }
    if (!this.held || !plottable(this.held)) return snapshot;

    const heldSystem = this.held.map.systemId;
    const nextSystem = location && location.map && location.map.systemId;
    if (nextSystem && heldSystem && nextSystem !== heldSystem) {
      this.held = location;
      return snapshot;
    }
    if (!incomplete(location)) return snapshot;

    snapshot.location = {
      ...this.held,
      jurisdictionId: location && location.jurisdictionId != null ? location.jurisdictionId : this.held.jurisdictionId,
      jurisdictionName: location && location.jurisdictionName != null ? location.jurisdictionName : this.held.jurisdictionName,
      armisticeZone: location && location.armisticeZone != null ? location.armisticeZone : this.held.armisticeZone,
      heldFromFlight: true,
    };

    const travel = snapshot.vehicle && snapshot.vehicle.quantumTravel;
    if (travel && (travel.state === 'ALIGNING' || travel.state === 'TRAVELING')) {
      const layout = this.held.map.layout;
      travel.destinationPoint = travel.destinationPoint
        || pointForName(layout, travel.destinationName)
        || pointForName(layout, travel.destinationId);
    }
    return snapshot;
  }
}

module.exports = { LocationHold };
