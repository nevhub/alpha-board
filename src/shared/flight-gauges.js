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
  const rounded = Math.round(wrapped) % 360;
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

function speedBox(vehicle) {
  const reading = speedReading(vehicle);
  if (reading.missing) return { missing: true, display: '---', unit: 'M/S', value: null };
  const speed = reading.value;
  if (Math.abs(speed) >= 10000) {
    const km = speed / 1000;
    const digits = Math.abs(km) >= 100 ? 0 : 1;
    return { missing: false, display: km.toFixed(digits), unit: 'KM/S', value: speed };
  }
  return { missing: false, display: String(Math.round(speed)), unit: 'M/S', value: speed };
}

function altitudeBox(vehicle) {
  const reading = altitudeReading(vehicle);
  if (reading.missing) return { missing: true, display: '-----', unit: 'M', radar: false, value: null };
  return {
    missing: false,
    display: String(Math.round(reading.value)),
    unit: reading.radar ? 'RADAR' : 'M',
    radar: reading.radar,
    value: reading.value,
  };
}

function headingBox(vehicle) {
  const reading = headingReading(vehicle);
  if (reading.missing) return { missing: true, display: '---', unit: 'HDG', value: null };
  const rounded = ((Math.round(reading.value) % 360) + 360) % 360;
  return {
    missing: false,
    display: String(rounded).padStart(3, '0'),
    unit: 'HDG',
    value: reading.value,
  };
}

function climbBox(vehicle) {
  const reading = climbReading(vehicle);
  if (reading.missing) return { missing: true, display: '---', unit: 'M/S', value: null };
  return {
    missing: false,
    display: reading.display,
    unit: 'M/S',
    value: reading.value,
  };
}

function tapeMetrics(kind, value) {
  const abs = Math.abs(Number(value) || 0);
  if (kind === 'speed') {
    if (abs >= 10000) {
      const window = niceCeiling(Math.max(abs * 0.12, 20000), 20000);
      return { window, major: window / 4, minor: window / 16 };
    }
    if (abs >= 2000) return { window: 400, major: 50, minor: 10 };
    if (abs >= 400) return { window: 160, major: 20, minor: 5 };
    return { window: 80, major: 10, minor: 2 };
  }
  if (abs >= 20000) {
    const window = niceCeiling(Math.max(abs * 0.1, 4000), 4000);
    return { window, major: window / 8, minor: window / 32 };
  }
  if (abs >= 2000) return { window: 800, major: 100, minor: 20 };
  return { window: 400, major: 50, minor: 10 };
}

function tapeLabel(kind, value) {
  const n = Number(value) || 0;
  if (kind === 'speed' && Math.abs(n) >= 10000) return String(Math.round(n / 1000));
  return String(Math.round(n));
}

function climbScale(value) {
  return niceCeiling(value, 20);
}

function wrapHeading(value) {
  return ((Number(value) % 360) + 360) % 360;
}

function headingOffset(absolute, current) {
  let delta = wrapHeading(absolute) - wrapHeading(current);
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

function headingLabel(absolute) {
  const heading = wrapHeading(absolute);
  if (heading === 0) return 'N';
  if (heading === 90) return 'E';
  if (heading === 180) return 'S';
  if (heading === 270) return 'W';
  if (heading % 30 === 0) return String(heading / 10);
  return null;
}

function headingMarks(current, step) {
  const interval = Math.max(1, Number(step) || 5);
  const marks = [];
  for (let heading = 0; heading < 360; heading += interval) {
    marks.push({
      heading,
      offset: headingOffset(heading, current == null ? 0 : current),
      major: heading % 10 === 0,
      label: headingLabel(heading),
    });
  }
  return marks;
}

function trendPixels(previous, current, dtSeconds, pxPerUnit, lookaheadSeconds) {
  if (previous == null || current == null) return 0;
  const dt = Number(dtSeconds);
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  const rate = (Number(current) - Number(previous)) / dt;
  const look = Number(lookaheadSeconds) || 6;
  return rate * look * (Number(pxPerUnit) || 0);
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
  speedBox,
  altitudeBox,
  headingBox,
  climbBox,
  tapeMetrics,
  tapeLabel,
  climbScale,
  wrapHeading,
  headingOffset,
  headingLabel,
  headingMarks,
  trendPixels,
};

if (typeof module === 'object' && module.exports) {
  module.exports = flightGaugeApi;
}
root.FlightGauges = flightGaugeApi;

})(typeof globalThis !== 'undefined' ? globalThis : this);
