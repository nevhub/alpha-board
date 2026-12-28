'use strict';

(function initControlStates(root) {

function pick(obj, camel, snake) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (obj[camel] != null) return obj[camel];
  if (snake && obj[snake] != null) return obj[snake];
  return undefined;
}

function knownBool(value) {
  if (value === true || value === false) return value;
  return null;
}

function availabilityActive(raw) {
  if (!raw || typeof raw !== 'object') return null;
  // `active` is the on/off reading. `enabled` only says whether the ship can
  // toggle the setting. Proto defaults also fill a missing `enabled` as false,
  // which must not hide a known active value behind State unknown.
  return knownBool(raw.active);
}

function deploymentToggle(value) {
  const text = String(value || '');
  if (!text) return null;
  if (text.includes('DEPLOYED') || text === '3') return true;
  if (text.includes('RETRACTED') || text === '1') return false;
  return null;
}

function doorOpenToggle(value) {
  const text = String(value || '');
  if (!text || text.includes('UNSPECIFIED') || text === '0') return null;
  if (text.includes('OPENED') || text === '1') return true;
  if (text.includes('CLOSED') || text === '2') return false;
  return null;
}

function doorLockToggle(value) {
  const text = String(value || '');
  if (!text || text.includes('UNSPECIFIED') || text === '0') return null;
  if (text.includes('LOCKED') && !text.includes('UNLOCKED')) return true;
  if (text.includes('UNLOCKED') || text === '1') return false;
  if (text === '2') return true;
  return null;
}

function allEqualBools(values) {
  if (!values.length || values.some((value) => value == null)) return null;
  if (values.every((value) => value === true)) return true;
  if (values.every((value) => value === false)) return false;
  return null;
}

function shieldPower(power) {
  if (!power) return null;
  const generators = knownBool(pick(power, 'shieldGenerators', 'shield_generators'));
  const emitters = knownBool(pick(power, 'shieldEmitters', 'shield_emitters'));
  if (generators == null || emitters == null) return null;
  if (generators !== emitters) return null;
  return generators;
}

function coupledToDecoupled(settings) {
  const coupled = availabilityActive(pick(settings, 'ifcsCoupled', 'ifcs_coupled'));
  if (coupled == null) return null;
  return !coupled;
}

function advancedHud(settings) {
  if (!settings) return null;
  return allEqualBools([
    knownBool(pick(settings, 'advancedHudEnabledScm', 'advanced_hud_enabled_scm')),
    knownBool(pick(settings, 'advancedHudEnabledNav', 'advanced_hud_enabled_nav')),
    knownBool(pick(settings, 'advancedHudLabels', 'advanced_hud_labels')),
  ]);
}

function readControlTelemetry(frameParts) {
  const vehicleState = frameParts && frameParts.vehicleState ? frameParts.vehicleState : null;
  const weapons = frameParts && frameParts.weapons ? frameParts.weapons : null;
  const actorState = frameParts && frameParts.actorState ? frameParts.actorState : null;
  if (!vehicleState && !weapons && !actorState) return null;

  const flight = vehicleState && vehicleState.flight ? vehicleState.flight : null;
  const settings = flight && flight.settings ? flight.settings : null;
  const flightState = flight && flight.state ? flight.state : null;
  const doors = vehicleState ? pick(vehicleState, 'doors', 'doors') : null;
  const power = vehicleState && vehicleState.power ? vehicleState.power : null;
  const weaponSettings = weapons ? pick(weapons, 'settings', 'settings') : null;

  return {
    vehiclePresent: Boolean(vehicleState),
    lightsEnabled: vehicleState ? knownBool(pick(vehicleState, 'lightsEnabled', 'lights_enabled')) : null,
    weaponsPowered: power ? knownBool(pick(power, 'weapons', 'weapons')) : null,
    // The thruster-power action is named for thrusters; telemetry reports that
    // same on/off reading as VehiclePowerState.engines.
    thrusterPower: power ? knownBool(pick(power, 'engines', 'engines')) : null,
    shieldPower: shieldPower(power),
    gear: flightState ? pick(flightState, 'gear', 'gear') || '' : '',
    vtol: flightState ? pick(flightState, 'vtol', 'vtol') || '' : '',
    transformation: flightState ? pick(flightState, 'transformation', 'transformation') || '' : '',
    doorsOpen: doors ? doorOpenToggle(pick(doors, 'openState', 'open_state')) : null,
    doorsLocked: doors ? doorLockToggle(pick(doors, 'lockState', 'lock_state')) : null,
    lightAmplification: settings ? knownBool(pick(settings, 'flightLightAmplification', 'flight_light_amplification')) : null,
    ifcsCore: settings ? availabilityActive(pick(settings, 'ifcsCore', 'ifcs_core')) : null,
    ifcsCommand: settings ? availabilityActive(pick(settings, 'ifcsCommandBehaviour', 'ifcs_command_behaviour')) : null,
    gSafe: settings ? availabilityActive(pick(settings, 'ifcsGSafe', 'ifcs_g_safe')) : null,
    speedLimiter: settings ? availabilityActive(pick(settings, 'ifcsSpeedLimiter', 'ifcs_speed_limiter')) : null,
    stability: settings ? availabilityActive(pick(settings, 'ifcsStability', 'ifcs_stability')) : null,
    esp: settings ? availabilityActive(pick(settings, 'ifcsEsp', 'ifcs_esp')) : null,
    decoupled: settings ? coupledToDecoupled(settings) : null,
    gravityCompensation: settings ? availabilityActive(pick(settings, 'ifcsGravityCompensation', 'ifcs_gravity_compensation')) : null,
    proximityAssist: settings ? availabilityActive(pick(settings, 'ifcsProximityAssist', 'ifcs_proximity_assist')) : null,
    windCompensation: settings ? availabilityActive(pick(settings, 'ifcsWindCompensation', 'ifcs_wind_compensation')) : null,
    advancedHud: advancedHud(settings),
    gimbalsLocked: weaponSettings ? knownBool(pick(weaponSettings, 'gimbalsLocked', 'gimbals_locked')) : null,
    pipFade: weaponSettings ? knownBool(pick(weaponSettings, 'useFadingPips', 'use_fading_pips')) : null,
    precisionLines: weaponSettings ? knownBool(pick(weaponSettings, 'precisionLines', 'precision_lines')) : null,
    staggeredFire: weaponSettings ? knownBool(pick(weaponSettings, 'staggeredFire', 'staggered_fire')) : null,
    magnifiedUi: weaponSettings ? knownBool(pick(weaponSettings, 'magnifiedUi', 'magnified_ui')) : null,
    operatorMode: actorState ? String(pick(actorState, 'operatorMode', 'operator_mode') || '') : '',
    masterMode: vehicleState && (vehicleState.masterMode || vehicleState.master_mode)
      ? String((vehicleState.masterMode || vehicleState.master_mode).mode || '')
      : '',
  };
}

const TOGGLE_READERS = {
  v_lights: (tel) => tel.lightsEnabled,
  v_power_toggle_weapons: (tel) => tel.weaponsPowered,
  v_power_toggle_thrusters: (tel) => tel.thrusterPower,
  v_power_toggle_shields: (tel) => tel.shieldPower,
  v_toggle_landing_system: (tel) => deploymentToggle(tel.gear),
  v_vtol_toggle: (tel) => deploymentToggle(tel.vtol),
  v_transform_cycle: (tel) => deploymentToggle(tel.transformation),
  v_toggle_all_doors: (tel) => tel.doorsOpen,
  v_toggle_all_doorlocks: (tel) => tel.doorsLocked,
  v_light_amplification_toggle: (tel) => tel.lightAmplification,
  v_ifcs_core_toggle: (tel) => tel.ifcsCore,
  v_ifcs_command_toggle: (tel) => tel.ifcsCommand,
  v_ifcs_toggle_gforce_safety: (tel) => tel.gSafe,
  v_ifcs_speed_limiter_toggle: (tel) => tel.speedLimiter,
  v_ifcs_stability_toggle: (tel) => tel.stability,
  v_ifcs_toggle_esp: (tel) => tel.esp,
  v_ifcs_vector_decoupling_toggle: (tel) => tel.decoupled,
  v_ifcs_gravity_compensation_toggle: (tel) => tel.gravityCompensation,
  v_ifcs_proximity_assist_toggle: (tel) => tel.proximityAssist,
  v_ifcs_wind_compensation_toggle: (tel) => tel.windCompensation,
  v_flight_advanced_hud_toggle: (tel) => tel.advancedHud,
  v_weapon_gimbals_state_toggle: (tel) => (tel.gimbalsLocked == null ? null : !tel.gimbalsLocked),
  v_weapon_pip_fade_toggle: (tel) => tel.pipFade,
  v_weapon_pip_prec_line_toggle: (tel) => tel.precisionLines,
  v_weapon_staggered_fire_toggle: (tel) => tel.staggeredFire,
  v_weapon_ui_scale_toggle: (tel) => tel.magnifiedUi,
};

const UNKNOWN_TOGGLES = new Set([
  // VehiclePowerState has no ship-power aggregate. Powerplants is a separate
  // reactor reading, so this LED stays unknown rather than inventing one.
  'v_power_toggle',
  'v_toggle_qdrive_engagement',
  'v_toggle_docking_request',
  'v_toggle_all_portlocks',
  'v_toggle_mining_laser_type',
  'v_salvage_toggle_gimbal_mode',
  'v_salvage_toggle_beam_spacing_axis',
  'v_weapon_pip_combination_type_toggle',
  'v_weapon_pip_toggle_lead_lag',
  'v_ifcs_throttle_swap_mode',
  'toggleEquipHelmet',
  'toggle_flashlight',
  'headtrack_enabled',
  'hmd_toggle',
  'hmd_theater_mode_toggle',
]);

function statusFromBool(value) {
  if (value === true) return { status: 'on', text: 'On' };
  if (value === false) return { status: 'off', text: 'Off' };
  return { status: 'unknown', text: 'State unknown' };
}

function toggleState(actionName, telemetry) {
  const name = String(actionName || '');
  if (!TOGGLE_READERS[name] && !UNKNOWN_TOGGLES.has(name)) return null;
  if (!telemetry) return statusFromBool(null);
  if (UNKNOWN_TOGGLES.has(name)) return statusFromBool(null);
  return statusFromBool(TOGGLE_READERS[name](telemetry));
}

function isToggleAction(actionName) {
  const name = String(actionName || '');
  return Boolean(TOGGLE_READERS[name] || UNKNOWN_TOGGLES.has(name));
}

const api = {
  readControlTelemetry,
  toggleState,
  isToggleAction,
  TOGGLE_READERS,
  UNKNOWN_TOGGLES,
};

if (typeof module === 'object' && module.exports) {
  module.exports = api;
}
if (root) {
  root.ControlStates = api;
}

})(typeof globalThis !== 'undefined' ? globalThis : this);
