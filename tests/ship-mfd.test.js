'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { normalizeFrame } = require('../src/shared/frame');
const { DemoSimulator } = require('../src/main/simulator');
const gauges = require('../src/shared/flight-gauges');

const root = path.join(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

describe('ship MFD flight gauges', () => {
  it('copies climb rate through the frame path from camelCase and snake_case', () => {
    const camel = normalizeFrame({
      vehicle: {
        state: {
          name: 'Hornet',
          flight: {
            instruments: {
              speed: 214.4,
              altitude: 12000,
              radarAltitude: 80,
              heading: 91.6,
              verticalSpeedIndicator: -6.4,
            },
          },
        },
      },
    });
    assert.equal(camel.vehicle.speed, 214.4);
    assert.equal(camel.vehicle.altitude, 12000);
    assert.equal(camel.vehicle.radarAltitude, 80);
    assert.equal(camel.vehicle.heading, 91.6);
    assert.equal(camel.vehicle.verticalSpeedIndicator, -6.4);

    const snake = normalizeFrame({
      vehicle: {
        state: {
          flight: {
            instruments: {
              radar_altitude: 42,
              vertical_speed_indicator: 3.5,
            },
          },
        },
      },
    });
    assert.equal(snake.vehicle.radarAltitude, 42);
    assert.equal(snake.vehicle.verticalSpeedIndicator, 3.5);
  });

  it('keeps missing climb rate empty instead of inventing a zero', () => {
    const snapshot = normalizeFrame({
      vehicle: {
        state: {
          flight: { instruments: { speed: 10, heading: 20 } },
        },
      },
    });
    assert.equal(snapshot.vehicle.verticalSpeedIndicator, null);
    assert.equal(gauges.climbReading(snapshot.vehicle).text, '—');
  });

  it('matches Hud speed, heading, and altitude text, including radar fallback', () => {
    assert.equal(gauges.speedReading({ speed: 214.4 }).text, '214 m/s');
    assert.equal(gauges.headingReading({ heading: 91.6 }).text, '92°');
    assert.equal(gauges.headingReading({ heading: 359.6 }).text, '0°');
    assert.equal(gauges.altitudeReading({ altitude: 12000, radarAltitude: 80 }).text, '12.0 km');
    assert.equal(gauges.altitudeReading({ radarAltitude: 80 }).text, 'Radar 80 m');
    assert.equal(gauges.altitudeReading({}).text, '—');
    assert.equal(gauges.speedReading({}).text, '—');
    assert.equal(gauges.climbReading({ verticalSpeedIndicator: 6.4 }).text, '+6 m/s');
    assert.equal(gauges.climbReading({ verticalSpeedIndicator: -6.4 }).text, '-6 m/s');
  });

  it('demo frames vary speed, altitude, climb rate, and heading for screenshots', () => {
    const sim = new DemoSimulator();
    const originalNow = Date.now;
    let fake = 1_700_000_000_000;
    Date.now = () => fake;
    sim.startedAt = fake;
    const first = normalizeFrame(sim.nextFrame());
    fake += 4000;
    const later = normalizeFrame(sim.nextFrame());
    Date.now = originalNow;

    assert.equal(typeof first.vehicle.verticalSpeedIndicator, 'number');
    assert.notEqual(first.vehicle.verticalSpeedIndicator, 0);
    assert.notEqual(first.vehicle.altitude, later.vehicle.altitude);
    assert.notEqual(first.vehicle.heading, later.vehicle.heading);
    assert.equal(gauges.speedReading(first.vehicle).missing, false);
    assert.equal(gauges.altitudeReading(first.vehicle).missing, false);
  });

  it('puts the gauges on a Ship MFD tab for PC and tablet, and leaves Ship Health in place', () => {
    const pc = read('src/renderer/index.html');
    const tablet = read('src/tablet/index.html');
    const tabletJs = read('src/tablet/tablet.js');
    const healthPc = pc.slice(pc.indexOf('id="tab-health"'), pc.indexOf('id="tab-mfd"'));
    const healthTablet = tablet.slice(tablet.indexOf('id="tab-health"'), tablet.indexOf('id="tab-mfd"'));

    for (const html of [pc, tablet]) {
      assert.match(html, /data-tab="mfd">Ship MFD</);
      assert.match(html, /id="tab-mfd"/);
      assert.match(html, /id="mfd-pfd"/);
      assert.match(html, /id="mfd-speed-strip"/);
      assert.match(html, /id="mfd-altitude-strip"/);
      assert.match(html, /id="mfd-speed-box"/);
      assert.match(html, /id="mfd-altitude-box"/);
      assert.match(html, /id="mfd-vsi"/);
      assert.match(html, /id="mfd-hsi"/);
      assert.match(html, /id="mfd-heading-value"/);
      assert.match(html, /id="mfd-eis"/);
      assert.match(html, /id="mfd-speed-trend"/);
      assert.match(html, /id="mfd-altitude-trend"/);
      assert.doesNotMatch(html, /mfd-center-grid|mfd-climb-center/);
      assert.match(html, /id="mfd-hfuel-bar"/);
      assert.doesNotMatch(html, /mfd-speed-needle|mfd-altitude-needle|mfd-climb-needle|mfd-heading-needle/);
      assert.doesNotMatch(html, /stick input|flight-path marker|pitch ladder|attitude horizon/i);
    }

    assert.match(healthPc, /id="ship-diagram"/);
    assert.match(healthPc, /id="diagram-ship-name"/);
    assert.doesNotMatch(healthPc, /mfd-speed-strip/);
    assert.match(healthTablet, /id="ship-diagram"/);
    assert.doesNotMatch(healthTablet, /mfd-speed-strip/);
    assert.match(tabletJs, /'mfd'/);
    assert.match(read('src/main/main.js'), /flight-gauges\.js/);
    assert.match(read('src/main/main.js'), /B612-Regular\.ttf/);
    assert.match(read('scripts/pack-tablet-www.js'), /flight-gauges\.js/);
    assert.match(read('scripts/pack-tablet-www.js'), /B612-Regular\.ttf/);
    assert.match(read('src/renderer/styles.css'), /B612-Regular\.ttf/);
    assert.equal(fs.existsSync(path.join(root, 'src/renderer/fonts/B612-Regular.ttf')), true);
    assert.equal(fs.existsSync(path.join(root, 'licenses/B612-OFL.txt')), true);
    assert.doesNotMatch(read('src/shared/flight-gauges.js'), /^const api =/m);
  });

  it('keeps HSI labels on fixed absolute headings that rotate with the aircraft', () => {
    const marks = gauges.headingMarks(10);
    const labels = marks.filter((mark) => mark.label).map((mark) => mark.label);
    assert.deepEqual(labels, ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33']);
    assert.equal(marks.find((mark) => mark.label === 'N').heading, 0);
    assert.equal(marks.find((mark) => mark.label === 'N').offset, -10);
    assert.equal(marks.find((mark) => mark.label === '3').heading, 30);
    assert.equal(marks.find((mark) => mark.label === '3').offset, 20);
    assert.equal(marks.find((mark) => mark.label === 'E').offset, 80);
    assert.ok(!labels.includes('01'));
    assert.ok(!labels.includes('04'));
    assert.ok(!labels.includes('07'));
    const later = gauges.headingMarks(40);
    assert.equal(later.find((mark) => mark.label === '3').offset, -10);
    assert.equal(later.find((mark) => mark.label === '6').offset, 20);
    assert.equal(gauges.trendPixels(100, 110, 1, 2, 6), 120);
    const app = read('src/renderer/app.js');
    assert.match(app, /headingMarks/);
    assert.match(app, /rotate\(\$\{missing \? 0 : -current\}/);
    assert.doesNotMatch(app, /current \+ offset/);
  });

  it('formats PFD readout boxes, missing values, and tape scales for m/s flight and quantum', () => {
    assert.deepEqual(gauges.speedBox({ speed: 214.4 }), {
      missing: false, display: '214', unit: 'M/S', value: 214.4,
    });
    assert.equal(gauges.speedBox({}).display, '---');
    assert.equal(gauges.speedBox({ speed: 0.2 * 299792458 }).unit, 'KM/S');
    assert.equal(gauges.speedBox({ speed: 0.2 * 299792458 }).display, '59958');
    assert.equal(gauges.altitudeBox({ altitude: 12000, radarAltitude: 80 }).display, '12000');
    assert.equal(gauges.altitudeBox({ altitude: 12000, radarAltitude: 80 }).unit, 'M');
    assert.equal(gauges.altitudeBox({ radarAltitude: 80 }).unit, 'RADAR');
    assert.equal(gauges.altitudeBox({}).display, '-----');
    assert.equal(gauges.headingBox({ heading: 49.2 }).display, '049');
    assert.equal(gauges.headingBox({}).display, '---');
    assert.equal(gauges.climbBox({ verticalSpeedIndicator: 6.4 }).display, '+6');
    assert.equal(gauges.climbBox({}).display, '---');
    assert.equal(gauges.tapeMetrics('speed', 203).window, 80);
    assert.equal(gauges.tapeMetrics('speed', 203).major, 10);
    assert.ok(gauges.tapeMetrics('speed', 0.2 * 299792458).window > 1000000);
    assert.equal(gauges.tapeLabel('speed', 200), '200');
    assert.equal(gauges.tapeLabel('speed', 20000), '20');
    assert.equal(gauges.tapeMetrics('altitude', 12200).window, 800);
  });
});
