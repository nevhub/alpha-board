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

  it('reads thruster power from engines and does not invent ship power from powerplants', () => {
    const on = readControlTelemetry({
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
    const off = readControlTelemetry({
      vehicleState: {
        power: {
          powerplants: true,
          engines: false,
        },
      },
    });
    const snake = readControlTelemetry({
      vehicleState: {
        power: {
          engines: false,
        },
      },
    });
    assert.equal(toggleState('v_lights', on).status, 'off');
    assert.equal(toggleState('v_power_toggle', on).status, 'unknown');
    assert.equal(toggleState('v_power_toggle_thrusters', on).status, 'on');
    assert.equal(toggleState('v_power_toggle_thrusters', off).status, 'off');
    assert.equal(toggleState('v_power_toggle_thrusters', snake).status, 'off');
    assert.equal(toggleState('v_power_toggle', off).status, 'unknown');
    assert.equal(toggleState('v_power_toggle_shields', on).status, 'unknown');
    assert.equal(toggleState('v_ifcs_core_toggle', on).status, 'unknown');
  });

  it('reports demo lights on, thrusters on, speed limiter off, VTOL retracted, and unknown ship power', () => {
    const sim = new DemoSimulator();
    const snapshot = normalizeFrame(sim.nextFrame());
    const tel = snapshot.controlTelemetry;
    assert.equal(toggleState('v_lights', tel).status, 'on');
    assert.equal(toggleState('v_ifcs_speed_limiter_toggle', tel).status, 'off');
    assert.equal(toggleState('v_power_toggle_weapons', tel).status, 'on');
    assert.equal(toggleState('v_power_toggle_thrusters', tel).status, 'on');
    assert.equal(toggleState('v_power_toggle', tel).status, 'unknown');
    assert.equal(toggleState('v_toggle_landing_system', tel).status, 'off');
    assert.equal(toggleState('v_vtol_toggle', tel).status, 'off');
    assert.equal(toggleState('v_transform_cycle', tel).status, 'off');
  });

  it('lets the demo simulator turn thruster power off and back on', () => {
    const sim = new DemoSimulator();
    sim.applyAction('v_power_toggle_thrusters');
    assert.equal(toggleState('v_power_toggle_thrusters', normalizeFrame(sim.nextFrame()).controlTelemetry).status, 'off');
    sim.applyAction('v_power_set_thrusters_on');
    assert.equal(toggleState('v_power_toggle_thrusters', normalizeFrame(sim.nextFrame()).controlTelemetry).status, 'on');
    sim.applyAction('v_power_set_thrusters_off');
    assert.equal(toggleState('v_power_toggle_thrusters', normalizeFrame(sim.nextFrame()).controlTelemetry).status, 'off');
    sim.applyAction('v_power_toggle');
    const afterShipPower = normalizeFrame(sim.nextFrame()).controlTelemetry;
    assert.equal(toggleState('v_power_toggle', afterShipPower).status, 'unknown');
    assert.equal(toggleState('v_power_toggle_thrusters', afterShipPower).status, 'off');
  });

  it('reads VTOL on and off from VehicleFlightState.vtol and leaves a missing field unknown', () => {
    const deployed = readControlTelemetry({
      vehicleState: {
        flight: { state: { vtol: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED' } },
      },
    });
    const retracted = readControlTelemetry({
      vehicleState: {
        flight: { state: { vtol: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED' } },
      },
    });
    const moving = readControlTelemetry({
      vehicleState: {
        flight: { state: { vtol: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING' } },
      },
    });
    const missing = readControlTelemetry({
      vehicleState: {
        flight: { state: { gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED' } },
      },
    });
    assert.equal(toggleState('v_vtol_toggle', deployed).status, 'on');
    assert.equal(toggleState('v_vtol_toggle', retracted).status, 'off');
    assert.equal(toggleState('v_vtol_toggle', moving).status, 'unknown');
    assert.equal(toggleState('v_vtol_toggle', missing).status, 'unknown');
  });

  it('uses Availability.active even when enabled is false or omitted', () => {
    const inactive = readControlTelemetry({
      vehicleState: {
        flight: {
          settings: {
            ifcsSpeedLimiter: { enabled: false, active: false },
            ifcsCore: { active: true },
          },
        },
      },
    });
    const active = readControlTelemetry({
      vehicleState: {
        flight: {
          settings: {
            ifcsSpeedLimiter: { enabled: true, active: true },
            ifcsCore: { enabled: false, active: false },
          },
        },
      },
    });
    assert.equal(toggleState('v_ifcs_speed_limiter_toggle', inactive).status, 'off');
    assert.equal(toggleState('v_ifcs_core_toggle', inactive).status, 'on');
    assert.equal(toggleState('v_ifcs_speed_limiter_toggle', active).status, 'on');
    assert.equal(toggleState('v_ifcs_core_toggle', active).status, 'off');
  });

  it('reports demo VTOL deployed after the ship lands', () => {
    const sim = new DemoSimulator();
    const originalNow = Date.now;
    const startedAt = 1_700_000_000_000;
    Date.now = () => startedAt + 34_000;
    sim.startedAt = startedAt;
    try {
      const snapshot = normalizeFrame(sim.nextFrame());
      assert.equal(toggleState('v_vtol_toggle', snapshot.controlTelemetry).status, 'on');
      assert.equal(toggleState('v_toggle_landing_system', snapshot.controlTelemetry).status, 'on');
    } finally {
      Date.now = originalNow;
    }
  });
});
