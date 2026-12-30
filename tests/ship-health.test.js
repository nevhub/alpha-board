'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeFrame,
  normalizePower,
  shieldFaceLabels,
  diagramShieldFaces,
  annunciatorStatusLabel,
} = require('../src/shared/frame');
const { DemoSimulator } = require('../src/main/simulator');

describe('ship health telemetry', () => {
  it('normalizes overall and per-face shields plus hull ratio without inventing hit points', () => {
    const snapshot = normalizeFrame({
      vehicle: {
        state: {
          name: 'Anvil Hornet F7C',
          health: 0.91,
          shields: {
            level: 0.72,
            faces: [0.72, 0.65, 0.68, 0.66],
          },
        },
      },
    });

    assert.equal(snapshot.vehiclePresent, true);
    assert.equal(snapshot.vehicle.health, 0.91);
    assert.equal(snapshot.shields.percent, 72);
    assert.deepEqual(snapshot.shields.faces, [0.72, 0.65, 0.68, 0.66]);
    assert.deepEqual(snapshot.shields.faceLabels, ['Front', 'Back', 'Left', 'Right']);
    assert.deepEqual(diagramShieldFaces(snapshot.shields), {
      front: 0.72,
      back: 0.65,
      left: 0.68,
      right: 0.66,
    });
  });

  it('maps a bubble shield layout onto every diagram face', () => {
    assert.deepEqual(diagramShieldFaces({ faces: [0.4], faceLabels: ['Bubble'] }), {
      front: 0.4,
      back: 0.4,
      left: 0.4,
      right: 0.4,
    });
    assert.deepEqual(diagramShieldFaces({ faces: [0.8, 0.5], faceLabels: ['Front', 'Back'] }), {
      front: 0.8,
      back: 0.5,
      left: null,
      right: null,
    });
  });

  it('reads VehiclePowerState toggles and keeps missing power as unavailable', () => {
    const withPower = normalizeFrame({
      vehicle: {
        state: {
          power: {
            powerplants: true,
            engines: true,
            weapons: false,
            coolers: true,
            lifeSupport: true,
            gravityGenerators: true,
            sensors: true,
            shieldGenerators: true,
            shieldEmitters: false,
          },
        },
      },
    });
    assert.equal(withPower.power.groups.length, 9);
    assert.equal(withPower.power.groups.find((group) => group.key === 'weapons').powered, false);
    assert.equal(withPower.power.groups.find((group) => group.key === 'shieldEmitters').powered, false);
    assert.equal(withPower.power.groups.find((group) => group.key === 'lifeSupport').powered, true);

    const snake = normalizePower({
      life_support: true,
      gravity_generators: false,
      shield_generators: true,
      shield_emitters: false,
    });
    assert.equal(snake.groups.find((group) => group.key === 'lifeSupport').powered, true);
    assert.equal(snake.groups.find((group) => group.key === 'gravityGenerators').powered, false);

    const missing = normalizeFrame({ vehicle: { state: { name: 'Hornet' } } });
    assert.equal(missing.power, null);
    assert.equal(missing.vehicle.health, null);
  });

  it('labels shield layouts and annunciator states from the API enums', () => {
    assert.deepEqual(shieldFaceLabels(1), ['Bubble']);
    assert.deepEqual(shieldFaceLabels(2), ['Front', 'Back']);
    assert.equal(annunciatorStatusLabel('ANNUNCIATOR_STATE_NOMINAL'), 'Nominal');
    assert.equal(annunciatorStatusLabel('ANNUNCIATOR_STATE_OFF'), 'Off');
    assert.equal(annunciatorStatusLabel('ANNUNCIATOR_STATE_MAJOR_FLASHING'), 'Major warning (flashing)');
  });

  it('demo frames include shields, hull ratio, power toggles, and annunciators', () => {
    const sim = new DemoSimulator();
    const originalNow = Date.now;
    let fake = 1_700_000_000_000;
    Date.now = () => fake;
    sim.startedAt = fake;
    const snapshot = normalizeFrame(sim.nextFrame());
    Date.now = originalNow;

    assert.equal(snapshot.vehicle.name, 'Anvil Hornet F7C');
    assert.equal(typeof snapshot.vehicle.health, 'number');
    assert.ok(snapshot.vehicle.health >= 0 && snapshot.vehicle.health <= 1);
    assert.ok(snapshot.shields.faces.length === 4);
    assert.equal(snapshot.power.groups.length, 9);
    assert.equal(snapshot.annunciators.pwr, 'ANNUNCIATOR_STATE_NOMINAL');
    assert.equal(typeof snapshot.vehicle.quantumFuel, 'number');
    assert.equal(typeof snapshot.vehicle.verticalSpeedIndicator, 'number');
    assert.equal(typeof snapshot.vehicle.speed, 'number');
    assert.equal(typeof snapshot.vehicle.heading, 'number');
    assert.equal(typeof snapshot.vehicle.altitude, 'number');
    assert.equal(snapshot.vehicle.gear, 'RETRACTED');
    assert.equal(snapshot.vehicle.masterMode, 'SCM');
    assert.equal(snapshot.seat.name, 'Pilot');
    assert.equal(snapshot.weapons.ready, true);
  });

  it('normalizes official flight, seat, and weapon fields already in the frame', () => {
    const snapshot = normalizeFrame({
      actor: { state: { seatName: 'Pilot', crewRole: 'ACTOR_CREW_ROLE_PILOT', locomotion: 'ACTOR_LOCOMOTION_STATE_SEATED' } },
      vehicle: {
        state: {
          name: 'Hornet',
          masterMode: { mode: 'VEHICLE_MASTER_MODE_NAVIGATION', spooled: false },
          flight: {
            state: { isLanded: true, gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' },
            instruments: {
              quantumFuel: 0.4,
              altitude: 1200,
              radarAltitude: 80,
              boost: { engaged: true, output: 0.5, reserves: 0.3, critical: false },
            },
          },
        },
      },
      weapons: {
        presetName: 'All Weapons',
        weapons: [{ name: 'Repeater', isPowered: true, readyToFire: true, containedInPreset: true }],
      },
    });
    assert.equal(snapshot.vehicle.quantumFuel, 0.4);
    assert.equal(snapshot.vehicle.altitude, 1200);
    assert.equal(snapshot.vehicle.radarAltitude, 80);
    assert.equal(snapshot.vehicle.verticalSpeedIndicator, null);
    assert.equal(snapshot.vehicle.gear, 'DEPLOYED');
    assert.equal(snapshot.vehicle.landed, true);
    assert.equal(snapshot.vehicle.masterMode, 'NAVIGATION');
    assert.equal(snapshot.vehicle.masterModeSpooled, false);
    assert.equal(snapshot.vehicle.boost.engaged, true);
    assert.equal(snapshot.weapons.ready, true);
    assert.equal(snapshot.seat.name, 'Pilot');
    assert.equal(snapshot.seat.crewRole, 'PILOT');
  });
});
