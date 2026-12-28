'use strict';

const snapshot = require('./triggerable-actions.json');
const { isToggleAction } = require('./control-states');

const HOLD_MAX_MS = snapshot.holdMaxMs || 10000;

const DANGER_ACTIONS = new Set([
  'v_eject',
  'v_emergency_exit',
  'v_self_destruct',
  'v_jettison_volatile_cargo',
]);

const LABELS = {
  v_lights: 'Toggle ship lights',
  v_lights_off: 'Ship lights off',
  v_lights_on: 'Ship lights on',
  mobiglas: 'Open mobiGlas',
  toggleEquipHelmet: 'Equip or remove helmet',
  toggle_flashlight: 'Toggle flashlight',
  v_starmap: 'Open star map',
  visor_wipe: 'Wipe visor',
  pc_pit_inventory: 'Open personal inventory',
  emote_agree: 'Agree',
  emote_angry: 'Angry',
  emote_atease: 'At ease',
  emote_attention: 'Attention',
  emote_blah: 'Blah',
  emote_bored: 'Bored',
  emote_bow: 'Bow',
  emote_burp: 'Burp',
  emote_cheer: 'Cheer',
  emote_chicken: 'Chicken',
  emote_clap: 'Clap',
  emote_come: 'Come here',
  emote_cry: 'Cry',
  emote_dance: 'Dance',
  emote_disagree: 'Disagree',
  emote_failure: 'Failure',
  emote_flex: 'Flex',
  emote_flirt: 'Flirt',
  emote_gasp: 'Gasp',
  emote_gloat: 'Gloat',
  emote_greet: 'Greet',
  emote_laugh: 'Laugh',
  emote_launch: 'Launch',
  emote_point: 'Point',
  emote_rude: 'Rude',
  emote_salute: 'Salute',
  emote_sit: 'Sit',
  emote_sleep: 'Sleep',
  emote_smell: 'Smell',
  emote_taunt: 'Taunt',
  emote_threaten: 'Threaten',
  emote_wait: 'Wait',
  emote_wave: 'Wave',
  emote_whistle: 'Whistle',
  foip_cyclechannel: 'Cycle voice channel',
  foip_pushtotalk: 'Push to talk',
  foip_pushtotalk_proximity: 'Proximity push to talk',
  foip_viewownplayer: 'View own player',
  headtrack_enabled: 'Toggle head tracking',
  headtrack_recenter_device: 'Recenter head tracking',
  hmd_recenter: 'Recenter VR headset',
  hmd_theater_mode_toggle: 'Toggle VR theater mode',
  hmd_toggle: 'Toggle VR',
  v_close_all_doors: 'Close all doors',
  v_lock_all_doors: 'Lock all doors',
  v_lock_all_ports: 'Lock all ports',
  v_open_all_doors: 'Open all doors',
  v_toggle_all_doorlocks: 'Toggle all door locks',
  v_toggle_all_doors: 'Toggle all doors',
  v_toggle_all_portlocks: 'Toggle all port locks',
  v_unlock_all_doors: 'Unlock all doors',
  v_unlock_all_ports: 'Unlock all ports',
  v_eject: 'Eject',
  v_emergency_exit: 'Emergency seat exit',
  v_enter_remote_turret_1: 'Enter remote turret 1',
  v_enter_remote_turret_2: 'Enter remote turret 2',
  v_enter_remote_turret_3: 'Enter remote turret 3',
  v_light_amplification_off: 'Light amplification off',
  v_light_amplification_on: 'Light amplification on',
  v_light_amplification_toggle: 'Toggle light amplification',
  v_operator_mode_cycle_back: 'Previous operator mode',
  v_operator_mode_cycle_forward: 'Next operator mode',
  v_set_flight_mode: 'Set flight mode',
  v_set_guns_mode: 'Set guns mode',
  v_set_mining_mode: 'Set mining mode',
  v_set_quantum_mode: 'Set quantum mode',
  v_set_refuel_mode: 'Set refuel mode',
  v_set_salvage_mode: 'Set salvage mode',
  v_set_scan_mode: 'Set scan mode',
  v_toggle_docking_request: 'Toggle docking request',
  v_flightready: 'Flight ready',
  v_self_destruct: 'Self-destruct',
  v_toggle_mining_laser_type: 'Toggle mining laser type',
  v_mining_use_consumable1: 'Use mining module 1',
  v_mining_use_consumable2: 'Use mining module 2',
  v_mining_use_consumable3: 'Use mining module 3',
  v_mining_use_permanent_modifier: 'Use permanent mining modifier',
  v_jettison_volatile_cargo: 'Jettison volatile cargo',
  v_atc_request: 'Request ATC landing',
  v_atc_loading_area_request: 'Request ATC cargo area',
  v_toggle_landing_system: 'Toggle landing gear',
  v_deploy_landing_system: 'Lower landing gear',
  v_retract_landing_system: 'Raise landing gear',
  v_flight_advanced_hud_off: 'Advanced HUD off',
  v_flight_advanced_hud_on: 'Advanced HUD on',
  v_flight_advanced_hud_toggle: 'Toggle advanced HUD',
  v_ifcs_toggle_gforce_safety: 'Toggle G-force safety',
  v_ifcs_gsafe_on: 'G-force safety on',
  v_ifcs_gsafe_off: 'G-force safety off',
  v_ifcs_command_off: 'Command mode off',
  v_ifcs_command_on: 'Command mode on',
  v_ifcs_command_toggle: 'Toggle command mode',
  v_ifcs_core_off: 'IFCS off',
  v_ifcs_core_on: 'IFCS on',
  v_ifcs_core_toggle: 'Toggle IFCS',
  v_ifcs_gravity_compensation_off: 'Gravity compensation off',
  v_ifcs_gravity_compensation_on: 'Gravity compensation on',
  v_ifcs_gravity_compensation_toggle: 'Toggle gravity compensation',
  v_ifcs_proximity_assist_off: 'Proximity assist off',
  v_ifcs_proximity_assist_on: 'Proximity assist on',
  v_ifcs_proximity_assist_toggle: 'Toggle proximity assist',
  v_ifcs_reset_gmeter_max: 'Reset G-meter maximum',
  v_ifcs_speed_limiter_off: 'Speed limiter off',
  v_ifcs_speed_limiter_on: 'Speed limiter on',
  v_ifcs_speed_limiter_toggle: 'Toggle speed limiter',
  v_ifcs_speed_limiter_down: 'Speed limiter down',
  v_ifcs_speed_limiter_up: 'Speed limiter up',
  v_ifcs_stability_off: 'Stability off',
  v_ifcs_stability_on: 'Stability on',
  v_ifcs_stability_toggle: 'Toggle stability',
  v_ifcs_toggle_esp: 'Toggle ESP',
  v_ifcs_vector_decoupling_off: 'Coupled flight',
  v_ifcs_vector_decoupling_on: 'Decoupled flight',
  v_ifcs_vector_decoupling_toggle: 'Toggle decoupled flight',
  v_ifcs_wind_compensation_off: 'Wind compensation off',
  v_ifcs_wind_compensation_on: 'Wind compensation on',
  v_ifcs_wind_compensation_toggle: 'Toggle wind compensation',
  v_ifcs_throttle_swap_mode: 'Swap throttle mode',
  v_ifcs_throttle_set_sticky: 'Sticky throttle',
  v_ifcs_throttle_set_normal: 'Normal throttle',
  v_master_mode_cycle: 'Cycle master mode',
  v_master_mode_set_nav: 'Set NAV master mode',
  v_master_mode_set_scm: 'Set SCM master mode',
  v_transform_cycle: 'Cycle ship transform',
  v_transform_deploy: 'Deploy transform',
  v_transform_retract: 'Retract transform',
  v_vtol_off: 'VTOL off',
  v_vtol_on: 'VTOL on',
  v_vtol_toggle: 'Toggle VTOL',
  v_power_set_off: 'Ship power off',
  v_power_set_on: 'Ship power on',
  v_power_set_shields_off: 'Shield power off',
  v_power_set_shields_on: 'Shield power on',
  v_power_set_thrusters_off: 'Thruster power off',
  v_power_set_thrusters_on: 'Thruster power on',
  v_power_set_weapons_off: 'Weapons power off',
  v_power_set_weapons_on: 'Weapons power on',
  v_power_toggle: 'Toggle ship power',
  v_power_toggle_shields: 'Toggle shield power',
  v_power_toggle_thrusters: 'Toggle thruster power',
  v_power_toggle_weapons: 'Toggle weapons power',
  v_toggle_qdrive_engagement: 'Toggle quantum drive',
  v_invoke_ping: 'Radar ping',
  v_salvage_toggle_gimbal_mode: 'Toggle salvage gimbal',
  v_salvage_reset_gimbal: 'Reset salvage gimbal',
  v_salvage_increase_beam_spacing: 'Widen salvage beams',
  v_salvage_decrease_beam_spacing: 'Narrow salvage beams',
  v_salvage_toggle_beam_spacing_axis: 'Toggle beam spacing axis',
  v_salvage_focus_all_heads: 'Focus all salvage heads',
  v_salvage_focus_left: 'Focus left salvage head',
  v_salvage_focus_right: 'Focus right salvage head',
  v_salvage_focus_fracture: 'Focus fracture',
  v_salvage_focus_disintegrate: 'Focus disintegrate',
  v_salvage_cycle_modifiers_focused: 'Cycle focused salvage modifiers',
  v_salvage_cycle_modifiers_left: 'Cycle left salvage modifiers',
  v_salvage_cycle_modifiers_right: 'Cycle right salvage modifiers',
  v_salvage_cycle_modifiers_structural: 'Cycle structural salvage modifiers',
  tractor_beam_vehicle_increase_distance: 'Tractor beam farther',
  tractor_beam_vehicle_decrease_distance: 'Tractor beam closer',
  v_scanning_trigger_scan: 'Scan',
  v_inc_scan_focus_level: 'Increase scan focus',
  v_dec_scan_focus_level: 'Decrease scan focus',
  v_target_hail: 'Hail target',
  v_weapon_gimbals_state_set_locked: 'Lock weapon gimbals',
  v_weapon_gimbals_state_set_unlocked: 'Unlock weapon gimbals',
  v_weapon_gimbals_state_toggle: 'Toggle weapon gimbals',
  v_weapon_pip_combination_type_set_combined_weapon_group: 'Combined weapon-group PIP',
  v_weapon_pip_combination_type_set_single: 'Single weapon PIP',
  v_weapon_pip_combination_type_toggle: 'Toggle PIP combination',
  v_weapon_pip_fade_off: 'PIP fade off',
  v_weapon_pip_fade_on: 'PIP fade on',
  v_weapon_pip_fade_toggle: 'Toggle PIP fade',
  v_weapon_pip_prec_line_off: 'Precision line off',
  v_weapon_pip_prec_line_on: 'Precision line on',
  v_weapon_pip_prec_line_toggle: 'Toggle precision line',
  v_weapon_pip_set_lag: 'Set lag PIP',
  v_weapon_pip_set_lead: 'Set lead PIP',
  v_weapon_pip_toggle_lead_lag: 'Toggle lead or lag PIP',
  v_weapon_staggered_fire_off: 'Staggered fire off',
  v_weapon_staggered_fire_on: 'Staggered fire on',
  v_weapon_staggered_fire_toggle: 'Toggle staggered fire',
  v_weapon_ui_scale_off: 'Weapon UI magnify off',
  v_weapon_ui_scale_on: 'Weapon UI magnify on',
  v_weapon_ui_scale_toggle: 'Toggle weapon UI magnify',
};

const HIDDEN_ACTIONS = [
  'v_power_set_on',
  'v_power_set_off',
  'v_power_set_shields_on',
  'v_power_set_shields_off',
  'v_power_set_thrusters_on',
  'v_power_set_thrusters_off',
  'v_power_set_weapons_on',
  'v_power_set_weapons_off',
  'v_lights_on',
  'v_lights_off',
  'v_deploy_landing_system',
  'v_retract_landing_system',
  'v_vtol_on',
  'v_vtol_off',
  'v_transform_deploy',
  'v_transform_retract',
  'v_flight_advanced_hud_on',
  'v_flight_advanced_hud_off',
  'v_ifcs_core_on',
  'v_ifcs_core_off',
  'v_ifcs_command_on',
  'v_ifcs_command_off',
  'v_ifcs_gsafe_on',
  'v_ifcs_gsafe_off',
  'v_ifcs_speed_limiter_on',
  'v_ifcs_speed_limiter_off',
  'v_ifcs_stability_on',
  'v_ifcs_stability_off',
  'v_ifcs_vector_decoupling_on',
  'v_ifcs_vector_decoupling_off',
  'v_ifcs_gravity_compensation_on',
  'v_ifcs_gravity_compensation_off',
  'v_ifcs_proximity_assist_on',
  'v_ifcs_proximity_assist_off',
  'v_ifcs_wind_compensation_on',
  'v_ifcs_wind_compensation_off',
  'v_ifcs_throttle_set_sticky',
  'v_ifcs_throttle_set_normal',
  'v_open_all_doors',
  'v_close_all_doors',
  'v_lock_all_doors',
  'v_unlock_all_doors',
  'v_lock_all_ports',
  'v_unlock_all_ports',
  'v_light_amplification_on',
  'v_light_amplification_off',
  'v_weapon_gimbals_state_set_locked',
  'v_weapon_gimbals_state_set_unlocked',
  'v_weapon_pip_combination_type_set_combined_weapon_group',
  'v_weapon_pip_combination_type_set_single',
  'v_weapon_pip_fade_on',
  'v_weapon_pip_fade_off',
  'v_weapon_pip_prec_line_on',
  'v_weapon_pip_prec_line_off',
  'v_weapon_pip_set_lead',
  'v_weapon_pip_set_lag',
  'v_weapon_staggered_fire_on',
  'v_weapon_staggered_fire_off',
  'v_weapon_ui_scale_on',
  'v_weapon_ui_scale_off',
];

const HIDDEN_ACTION_SET = new Set(HIDDEN_ACTIONS);

const GROUPS = [
  {
    id: 'player',
    family: 'crew',
    title: 'Player',
    blurb: 'On-foot gear and screens.',
    sections: [
      { id: 'gear', title: 'Gear and screens', names: ['mobiglas', 'v_starmap', 'pc_pit_inventory', 'toggleEquipHelmet', 'toggle_flashlight', 'visor_wipe'] },
    ],
  },
  {
    id: 'voice-view',
    family: 'crew',
    title: 'Voice and view',
    blurb: 'Voice chat, head tracking, and VR. Hold the push-to-talk buttons.',
    sections: [
      { id: 'voice', title: 'Voice', names: ['foip_cyclechannel', 'foip_pushtotalk', 'foip_pushtotalk_proximity', 'foip_viewownplayer'] },
      { id: 'tracking', title: 'Head tracking and VR', names: ['headtrack_enabled', 'headtrack_recenter_device', 'hmd_toggle', 'hmd_recenter', 'hmd_theater_mode_toggle'] },
    ],
  },
  {
    id: 'emotes',
    family: 'crew',
    title: 'Emotes',
    blurb: 'All 34 listed character emotes.',
    sections: [
      { id: 'greetings', title: 'Greetings', names: ['emote_wave', 'emote_greet', 'emote_salute', 'emote_bow', 'emote_attention', 'emote_atease'] },
      { id: 'replies', title: 'Replies', names: ['emote_agree', 'emote_disagree', 'emote_come', 'emote_wait', 'emote_point', 'emote_whistle'] },
      { id: 'mood', title: 'Mood', names: ['emote_cheer', 'emote_clap', 'emote_laugh', 'emote_dance', 'emote_flex', 'emote_gloat', 'emote_flirt', 'emote_launch'] },
      { id: 'reactions', title: 'Reactions', names: ['emote_angry', 'emote_bored', 'emote_cry', 'emote_gasp', 'emote_failure', 'emote_blah', 'emote_taunt', 'emote_threaten', 'emote_rude', 'emote_chicken'] },
      { id: 'body', title: 'Body', names: ['emote_sit', 'emote_sleep', 'emote_smell', 'emote_burp'] },
    ],
  },
  {
    id: 'power',
    family: 'ship',
    title: 'Power and lights',
    blurb: 'One toggle each for ship, shield, thruster, and weapons power, plus ship lights. Green means on, red means off. Thruster power follows the engines reading. Ship power has no telemetry boolean.',
    sections: [
      { id: 'ship-power', title: 'Ship power', names: ['v_power_toggle'] },
      { id: 'shields', title: 'Shields', names: ['v_power_toggle_shields'] },
      { id: 'thrusters', title: 'Thrusters', names: ['v_power_toggle_thrusters'] },
      { id: 'weapons-power', title: 'Weapons power', names: ['v_power_toggle_weapons'] },
      { id: 'lights', title: 'Ship lights', names: ['v_lights'] },
    ],
  },
  {
    id: 'flight',
    family: 'ship',
    title: 'Flight',
    blurb: 'Flight ready, quantum, docking, landing, master mode, VTOL, and transform. No analog stick or throttle axis.',
    sections: [
      { id: 'ready', title: 'Ready and quantum', names: ['v_flightready', 'v_toggle_qdrive_engagement'] },
      { id: 'atc', title: 'Docking, ATC, and landing', names: ['v_toggle_docking_request', 'v_atc_request', 'v_atc_loading_area_request', 'v_toggle_landing_system'] },
      { id: 'master', title: 'Master mode', names: ['v_master_mode_cycle', 'v_master_mode_set_nav', 'v_master_mode_set_scm'] },
      { id: 'vtol-transform', title: 'VTOL and transform', names: ['v_vtol_toggle', 'v_transform_cycle'] },
      { id: 'hud', title: 'Advanced HUD', names: ['v_flight_advanced_hud_toggle'] },
    ],
  },
  {
    id: 'assists',
    family: 'ship',
    title: 'Flight assists',
    blurb: 'IFCS helpers. Hold speed-limiter up or down.',
    sections: [
      { id: 'ifcs', title: 'IFCS', names: ['v_ifcs_core_toggle', 'v_ifcs_command_toggle'] },
      { id: 'gforce', title: 'G-force and meter', names: ['v_ifcs_toggle_gforce_safety', 'v_ifcs_reset_gmeter_max'] },
      { id: 'limiter', title: 'Speed limiter', names: ['v_ifcs_speed_limiter_toggle', 'v_ifcs_speed_limiter_up', 'v_ifcs_speed_limiter_down'] },
      { id: 'stability', title: 'Stability and ESP', names: ['v_ifcs_stability_toggle', 'v_ifcs_toggle_esp'] },
      { id: 'coupling', title: 'Coupling and compensation', names: ['v_ifcs_vector_decoupling_toggle', 'v_ifcs_gravity_compensation_toggle', 'v_ifcs_proximity_assist_toggle', 'v_ifcs_wind_compensation_toggle'] },
      { id: 'throttle', title: 'Throttle mode', names: ['v_ifcs_throttle_swap_mode'] },
    ],
  },
  {
    id: 'seat',
    family: 'ship',
    title: 'Seat, doors, and modes',
    blurb: 'Doors, ports, turrets, night vision, and operator modes. Confirm eject or emergency exit.',
    sections: [
      { id: 'doors', title: 'Doors', names: ['v_toggle_all_doors', 'v_toggle_all_doorlocks'] },
      { id: 'ports', title: 'Ports', names: ['v_toggle_all_portlocks'] },
      { id: 'turrets', title: 'Remote turrets', names: ['v_enter_remote_turret_1', 'v_enter_remote_turret_2', 'v_enter_remote_turret_3'] },
      { id: 'night', title: 'Light amplification', names: ['v_light_amplification_toggle'] },
      { id: 'modes', title: 'Operator modes', names: ['v_operator_mode_cycle_forward', 'v_operator_mode_cycle_back', 'v_set_flight_mode', 'v_set_guns_mode', 'v_set_mining_mode', 'v_set_quantum_mode', 'v_set_refuel_mode', 'v_set_salvage_mode', 'v_set_scan_mode'] },
      { id: 'exit', title: 'Leave the seat', names: ['v_emergency_exit', 'v_eject'] },
    ],
  },
  {
    id: 'mining',
    family: 'ship',
    title: 'Mining',
    blurb: 'Mining laser, modules, and volatile cargo. Confirm a jettison.',
    sections: [
      { id: 'laser', title: 'Laser and modules', names: ['v_toggle_mining_laser_type', 'v_mining_use_consumable1', 'v_mining_use_consumable2', 'v_mining_use_consumable3', 'v_mining_use_permanent_modifier'] },
      { id: 'cargo', title: 'Cargo', names: ['v_jettison_volatile_cargo'] },
    ],
  },
  {
    id: 'salvage',
    family: 'ship',
    title: 'Salvage and tractor',
    blurb: 'Salvage heads, beam spacing, modifiers, and ship tractor distance.',
    sections: [
      { id: 'gimbal', title: 'Gimbal and spacing', names: ['v_salvage_toggle_gimbal_mode', 'v_salvage_reset_gimbal', 'v_salvage_increase_beam_spacing', 'v_salvage_decrease_beam_spacing', 'v_salvage_toggle_beam_spacing_axis'] },
      { id: 'focus', title: 'Head focus', names: ['v_salvage_focus_all_heads', 'v_salvage_focus_left', 'v_salvage_focus_right', 'v_salvage_focus_fracture', 'v_salvage_focus_disintegrate'] },
      { id: 'mods', title: 'Modifiers', names: ['v_salvage_cycle_modifiers_focused', 'v_salvage_cycle_modifiers_left', 'v_salvage_cycle_modifiers_right', 'v_salvage_cycle_modifiers_structural'] },
      { id: 'tractor', title: 'Tractor beam', names: ['tractor_beam_vehicle_increase_distance', 'tractor_beam_vehicle_decrease_distance'] },
    ],
  },
  {
    id: 'scan',
    family: 'ship',
    title: 'Scan, radar, and hail',
    blurb: 'Hold scan or radar ping. Hail the current target.',
    sections: [
      { id: 'scan', title: 'Scanning', names: ['v_scanning_trigger_scan', 'v_inc_scan_focus_level', 'v_dec_scan_focus_level'] },
      { id: 'radar', title: 'Radar and hail', names: ['v_invoke_ping', 'v_target_hail'] },
    ],
  },
  {
    id: 'weapons-hud',
    family: 'ship',
    title: 'Weapons HUD',
    blurb: 'Gimbal, PIP, staggered-fire, and HUD scale settings. This page does not fire weapons or launch missiles.',
    sections: [
      { id: 'gimbals', title: 'Gimbals', names: ['v_weapon_gimbals_state_toggle'] },
      { id: 'pip', title: 'PIP', names: ['v_weapon_pip_combination_type_toggle', 'v_weapon_pip_fade_toggle', 'v_weapon_pip_prec_line_toggle', 'v_weapon_pip_toggle_lead_lag'] },
      { id: 'stagger', title: 'Staggered fire setting', names: ['v_weapon_staggered_fire_toggle'] },
      { id: 'scale', title: 'Weapon UI scale', names: ['v_weapon_ui_scale_toggle'] },
    ],
  },
  {
    id: 'safety',
    family: 'ship',
    title: 'Ship safety',
    blurb: 'Self-destruct is listed by the game. Confirm it before it is sent.',
    sections: [
      { id: 'destruct', title: 'Self-destruct', names: ['v_self_destruct'] },
    ],
  },
];

function snapshotActions() {
  return snapshot.actions.map((action) => ({ ...action }));
}

function labelFor(name) {
  if (LABELS[name]) return LABELS[name];
  return String(name || '')
    .replace(/^v_/, '')
    .replace(/^emote_/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim() || 'Unnamed action';
}

function isDanger(name) {
  return DANGER_ACTIONS.has(name);
}

function clampHoldMs(value) {
  const ms = Math.round(Number(value) || 0);
  if (ms <= 0) return 0;
  return Math.min(HOLD_MAX_MS, ms);
}

function normalizeLiveAction(raw) {
  if (!raw) return null;
  const name = String(raw.actionName || raw.action_name || raw.name || '').trim();
  if (!name) return null;
  return {
    name,
    category: String(raw.category || '').trim(),
    holdable: Boolean(raw.holdable),
  };
}

function decorateAction(action) {
  return {
    name: action.name,
    category: action.category || '',
    holdable: Boolean(action.holdable),
    label: labelFor(action.name),
    danger: isDanger(action.name),
    toggle: isToggleAction(action.name),
    hidden: HIDDEN_ACTION_SET.has(action.name),
  };
}

function groupedNames() {
  const names = [];
  for (const group of GROUPS) {
    for (const section of group.sections) names.push(...section.names);
  }
  names.push(...HIDDEN_ACTIONS);
  return names;
}

function catalogSourceInfo() {
  return {
    source: snapshot.source,
    snapshotLabel: snapshot.snapshotLabel,
    holdMaxMs: HOLD_MAX_MS,
    groups: GROUPS,
  };
}

function presentActions(actions) {
  const list = (actions || []).map(normalizeLiveAction).filter(Boolean).map(decorateAction);
  const byName = new Map(list.map((action) => [action.name, action]));
  const used = new Set();
  const groups = GROUPS.map((group) => {
    const sections = group.sections
      .map((section) => {
        const items = section.names.map((name) => byName.get(name)).filter(Boolean);
        items.forEach((item) => used.add(item.name));
        return { id: section.id, title: section.title, actions: items };
      })
      .filter((section) => section.actions.length);
    return {
      id: group.id,
      family: group.family || 'crew',
      title: group.title,
      blurb: group.blurb,
      sections,
      count: sections.reduce((sum, section) => sum + section.actions.length, 0),
    };
  }).filter((group) => group.count);

  HIDDEN_ACTIONS.forEach((name) => {
    if (byName.has(name)) used.add(name);
  });

  const extras = list.filter((action) => !used.has(action.name) && !HIDDEN_ACTION_SET.has(action.name));
  if (extras.length) {
    groups.push({
      id: 'live-other',
      family: 'other',
      title: 'Other live actions',
      blurb: 'Returned by the connected game and not in the Alpha 5.0 snapshot.',
      sections: [{ id: 'live-other', title: 'From the live list', actions: extras }],
      count: extras.length,
    });
  }
  return { actions: list, groups };
}

function resolveActionList({ connected, liveActions, demoMode }) {
  if (connected && Array.isArray(liveActions)) {
    return {
      source: demoMode ? 'demo' : 'live',
      actions: liveActions.map(normalizeLiveAction).filter(Boolean),
    };
  }
  return { source: 'snapshot', actions: snapshotActions() };
}

function mockTriggerableActions() {
  return snapshotActions().map((action) => ({
    actionName: action.name,
    category: action.category,
    holdable: action.holdable,
  }));
}

function statusMessage(status, fallback) {
  const key = String(status || '');
  const map = {
    TRIGGER_GAME_ACTION_STATUS_OK: 'Sent',
    TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION: 'The game does not list that action right now',
    TRIGGER_GAME_ACTION_STATUS_MAP_INACTIVE: 'That action is not available in this game state',
    TRIGGER_GAME_ACTION_STATUS_RATE_LIMITED: 'Wait a moment, then try again',
    TRIGGER_GAME_ACTION_STATUS_FAILED: 'The game did not accept that action',
    TRIGGER_GAME_ACTION_STATUS_HOLD_NOT_ALLOWED: 'That action cannot be held',
    TRIGGER_GAME_ACTION_STATUS_FILTERED: 'The game is blocking that action',
    TRIGGER_GAME_ACTION_STATUS_UNSPECIFIED: 'The game returned no status',
    '1': 'Sent',
    '2': 'The game does not list that action right now',
    '3': 'That action is not available in this game state',
    '4': 'Wait a moment, then try again',
    '5': 'The game did not accept that action',
    '6': 'That action cannot be held',
    '7': 'The game is blocking that action',
  };
  return map[key] || fallback || 'The game returned an unknown status';
}

module.exports = {
  HOLD_MAX_MS,
  GROUPS,
  LABELS,
  DANGER_ACTIONS,
  HIDDEN_ACTIONS,
  HIDDEN_ACTION_SET,
  snapshotActions,
  labelFor,
  isDanger,
  clampHoldMs,
  normalizeLiveAction,
  decorateAction,
  groupedNames,
  catalogSourceInfo,
  presentActions,
  resolveActionList,
  mockTriggerableActions,
  statusMessage,
};
