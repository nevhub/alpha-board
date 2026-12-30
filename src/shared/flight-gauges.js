'use strict';

(function flightGaugesModule(root) {

function finite(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function metersText(value) {
  const n = finite(value);
  if (n == null) return '—';
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)} km`;
  return `${Math.round(n)} m`;
}

function speedReading(vehicle) {
  const speed = vehicle ? finite(vehicle.speed) : null;
  if (speed == null) {
    return { missing: true, value: null, text: '—', unit: 'm/s', display: '—' };
  }
  const rounded = Math.round(speed);
  return {
    missing: false,
    value: speed,
    text: `${rounded} m/s`,
    unit: 'm/s',
    display: String(rounded),
  };
}

function altitudeReading(vehicle) {
  if (!vehicle) {
    return { missing: true, value: null, radar: false, text: '—', unit: '', display: '—' };
  }
  const sea = finite(vehicle.altitude);
  const radarAlt = finite(vehicle.radarAltitude);
  const radar = sea == null && radarAlt != null;
  const value = sea != null ? sea : radarAlt;
  if (value == null) {
    return { missing: true, value: null, radar: false, text: '—', unit: '', display: '—' };
  }
  const prefix = radar ? 'Radar ' : '';
  return {
    missing: false,
    value,
    radar,
    text: `${prefix}${metersText(value)}`,
    unit: radar ? 'Radar' : 'ASL',
    display: metersText(value),
  };
}

function headingReading(vehicle) {
  const heading = vehicle ? finite(vehicle.heading) : null;
  if (heading == null) {
    return { missing: true, value: null, text: '—', unit: '°', display: '—' };
  }
  const wrapped = ((heading % 360) + 360) % 360;
  const rounded = Math.round(heading);
  return {
    missing: false,
    value: wrapped,
    text: `${rounded}°`,
    unit: '°',
    display: String(rounded),
  };
}

function climbReading(vehicle) {
  const climb = vehicle ? finite(vehicle.verticalSpeedIndicator) : null;
  if (climb == null) {
    return { missing: true, value: null, text: '—', unit: 'm/s', display: '—' };
  }
  const rounded = Math.round(climb);
  const signed = rounded > 0 ? `+${rounded}` : String(rounded);
  return {
    missing: false,
    value: climb,
    text: `${signed} m/s`,
    unit: 'm/s',
    display: signed,
  };
}

function niceCeiling(value, floor) {
  const n = Math.max(Number(floor) || 1, Math.abs(Number(value) || 0));
  const exp = Math.floor(Math.log10(n));
  const mag = 10 ** exp;
  const scaled = n / mag;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * mag;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function needleAngle(kind, value, scaleMax) {
  if (value == null || !Number.isFinite(Number(value))) return 0;
  const n = Number(value);
  if (kind === 'heading') return ((n % 360) + 360) % 360;
  if (kind === 'climb') {
    const max = Math.max(1, Number(scaleMax) || 20);
    return clamp(n / max, -1, 1) * 120;
  }
  const max = Math.max(1, Number(scaleMax) || 1);
  return -120 + clamp(n / max, 0, 1) * 240;
}

function scaleFor(kind, value) {
  if (kind === 'heading') return 360;
  if (kind === 'climb') return niceCeiling(value, 20);
  if (kind === 'altitude') return niceCeiling(value, 1000);
  return niceCeiling(value, 400);
}

const flightGaugeApi = {
  metersText,
  speedReading,
  altitudeReading,
  headingReading,
  climbReading,
  niceCeiling,
  needleAngle,
  scaleFor,
};

if (typeof module === 'object' && module.exports) {
  module.exports = flightGaugeApi;
}
root.FlightGauges = flightGaugeApi;

})(typeof globalThis !== 'undefined' ? globalThis : this);
