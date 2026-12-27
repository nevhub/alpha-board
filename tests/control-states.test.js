'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { toggleState, readControlTelemetry } = require('../src/shared/control-states');
const { normalizeFrame } = require('../src/shared/frame');
const { DemoSimulator } = require('../src/main/simulator');

describe('ship control telemetry states', () => {
  it('reads known on and off values and leaves missing fields unknown', () => {
    const snapshot = normalizeFrame({
      vehicle: {
        state: {
          lightsEnabled: true,
          power: {
            weapons: false,
            shieldGenerators: true,
            shieldEmitters: true,
          },
          flight: {
            state: { gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED' },
            settings: {
              ifcsSpeedLimiter: { enabled: true, active: false },
              ifcsCore: { enabled: true, active: true },
              flightLightAmplification: false,
            },
          },
        },
      },
    });
    const tel = snapshot.controlTelemetry;
    assert.equal(toggleState('v_lights', tel).status, 'on');
    assert.equal(toggleState('v_power_toggle_weapons', tel).status, 'off');
    assert.equal(toggleState('v_power_toggle_shields', tel).status, 'on');
    assert.equal(toggleState('v_toggle_landing_system', tel).status, 'off');
    assert.equal(toggleState('v_ifcs_speed_limiter_toggle', tel).status, 'off');
    assert.equal(toggleState('v_ifcs_core_toggle', tel).status, 'on');
    assert.equal(toggleState('v_light_amplification_toggle', tel).status, 'off');
    assert.equal(toggleState('v_power_toggle', tel).status, 'unknown');
    assert.equal(toggleState('v_power_toggle_thrusters', tel).status, 'unknown');
    assert.equal(toggleState('v_toggle_qdrive_engagement', tel).status, 'unknown');
  });

  it('does not invent ship power or thruster power from other VehiclePowerState fields', () => {
    const tel = readControlTelemetry({
      vehicleState: {
        lightsEnabled: false,
        power: {
          powerplants: true,
          engines: true,
          weapons: true,
          coolers: true,
          lifeSupport: true,
          gravityGenerators: true,
          sensors: true,
          shieldGenerators: true,
          shieldEmitters: false,
        },
      },
    });
    assert.equal(toggleState('v_lights', tel).status, 'off');
    assert.equal(toggleState('v_power_toggle', tel).status, 'unknown');
    assert.equal(toggleState('v_power_toggle_thrusters', tel).status, 'unknown');
    assert.equal(toggleState('v_power_toggle_shields', tel).status, 'unknown');
    assert.equal(toggleState('v_ifcs_core_toggle', tel).status, 'unknown');
  });

  it('reports demo lights on, speed limiter off, and unknown ship power', () => {
    const sim = new DemoSimulator();
    const snapshot = normalizeFrame(sim.nextFrame());
    const tel = snapshot.controlTelemetry;
    assert.equal(toggleState('v_lights', tel).status, 'on');
    assert.equal(toggleState('v_ifcs_speed_limiter_toggle', tel).status, 'off');
    assert.equal(toggleState('v_power_toggle_weapons', tel).status, 'on');
    assert.equal(toggleState('v_power_toggle', tel).status, 'unknown');
    assert.equal(toggleState('v_vtol_toggle', tel).status, 'unknown');
  });
});
