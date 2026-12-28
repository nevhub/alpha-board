'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  snapshotActions,
  groupedNames,
  LABELS,
  GROUPS,
  presentActions,
  resolveActionList,
  clampHoldMs,
  mockTriggerableActions,
  HIDDEN_ACTIONS,
} = require('../src/shared/triggerable-actions');

const EMOTES = [
  'emote_agree', 'emote_angry', 'emote_atease', 'emote_attention', 'emote_blah', 'emote_bored',
  'emote_bow', 'emote_burp', 'emote_cheer', 'emote_chicken', 'emote_clap', 'emote_come',
  'emote_cry', 'emote_dance', 'emote_disagree', 'emote_failure', 'emote_flex', 'emote_flirt',
  'emote_gasp', 'emote_gloat', 'emote_greet', 'emote_laugh', 'emote_launch', 'emote_point',
  'emote_rude', 'emote_salute', 'emote_sit', 'emote_sleep', 'emote_smell', 'emote_taunt',
  'emote_threaten', 'emote_wait', 'emote_wave', 'emote_whistle',
];

describe('triggerable action catalog', () => {
  it('lists the 193 snapshot actions, including all 34 emotes', () => {
    const actions = snapshotActions();
    const names = actions.map((action) => action.name);
    assert.equal(actions.length, 193);
    assert.equal(new Set(names).size, 193);
    assert.equal(EMOTES.length, 34);
    for (const emote of EMOTES) assert.ok(names.includes(emote), emote);
    assert.equal(actions.filter((action) => action.category === 'player_emotes').length, 34);
  });

  it('places every snapshot action in exactly one purpose group with a player label', () => {
    const names = snapshotActions().map((action) => action.name);
    const grouped = groupedNames();
    assert.deepEqual([...grouped].sort(), [...names].sort());
    assert.equal(new Set(grouped).size, 193);
    for (const name of names) {
      assert.ok(LABELS[name], name);
      assert.notEqual(LABELS[name], name);
    }
    assert.ok(GROUPS.length >= 10);
    assert.ok(GROUPS.filter((group) => group.family === 'ship').length >= 8);
    assert.ok(GROUPS.filter((group) => group.family === 'crew').every((group) => ['player', 'voice-view', 'emotes'].includes(group.id)));
    const flight = GROUPS.find((group) => group.id === 'flight');
    const ready = flight.sections.find((section) => section.id === 'ready');
    const landing = flight.sections.find((section) => section.id === 'atc');
    assert.deepEqual(ready.names, ['v_flightready', 'v_toggle_qdrive_engagement']);
    assert.equal(landing.names.includes('v_toggle_docking_request'), true);
    const vtolTransform = flight.sections.find((section) => section.id === 'vtol-transform');
    assert.deepEqual(vtolTransform.names, ['v_vtol_toggle', 'v_transform_cycle']);
  });

  it('shows one toggle per ship function and hides the duplicate on and off actions', () => {
    const presented = presentActions(snapshotActions());
    const visible = presented.groups.flatMap((group) => group.sections.flatMap((section) => section.actions.map((action) => action.name)));
    for (const name of HIDDEN_ACTIONS) {
      assert.equal(visible.includes(name), false, name);
    }
    assert.ok(visible.includes('v_power_toggle'));
    assert.ok(visible.includes('v_lights'));
    assert.ok(visible.includes('v_ifcs_speed_limiter_toggle'));
    assert.equal(visible.includes('v_power_set_on'), false);
    assert.equal(visible.includes('v_lights_off'), false);
    const extras = presentActions([
      { actionName: 'v_power_set_on', category: 'spaceship_power', holdable: false },
      { actionName: 'live_only_action', category: 'player', holdable: false },
    ]);
    const extraGroup = extras.groups.find((group) => group.id === 'live-other');
    assert.equal(extraGroup.sections[0].actions[0].name, 'live_only_action');
    assert.equal(extras.groups.some((group) => group.sections.some((section) => section.actions.some((action) => action.name === 'v_power_set_on'))), false);
  });

  it('marks the seven holdable snapshot actions and clamps holds to 10 seconds', () => {
    const holdable = snapshotActions().filter((action) => action.holdable).map((action) => action.name);
    assert.deepEqual(holdable, [
      'foip_pushtotalk',
      'foip_pushtotalk_proximity',
      'foip_viewownplayer',
      'v_ifcs_speed_limiter_down',
      'v_ifcs_speed_limiter_up',
      'v_invoke_ping',
      'v_scanning_trigger_scan',
    ]);
    assert.equal(clampHoldMs(0), 0);
    assert.equal(clampHoldMs(250), 250);
    assert.equal(clampHoldMs(25000), 10000);
  });

  it('does not invent combat, engine, or analog flight actions', () => {
    const names = snapshotActions().map((action) => action.name).join(' ');
    assert.equal(/\bengine\b/.test(names), false);
    assert.equal(/fire_weapon|launch_missile|countermeasure|throttle_abs|strafe/.test(names), false);
    assert.ok(snapshotActions().some((action) => action.name === 'v_power_set_on'));
    assert.ok(snapshotActions().some((action) => action.name === 'v_weapon_gimbals_state_toggle'));
  });

  it('prefers a live list when connected and the snapshot when disconnected', () => {
    const live = resolveActionList({
      connected: true,
      liveActions: [{ actionName: 'emote_wave', category: 'player_emotes', holdable: false }],
      demoMode: false,
    });
    assert.equal(live.source, 'live');
    assert.equal(live.actions.length, 1);
    const demo = resolveActionList({
      connected: true,
      liveActions: mockTriggerableActions(),
      demoMode: true,
    });
    assert.equal(demo.source, 'demo');
    assert.equal(demo.actions.length, 193);
    const offline = resolveActionList({ connected: false, liveActions: null, demoMode: false });
    assert.equal(offline.source, 'snapshot');
    assert.equal(offline.actions.length, 193);
  });

  it('keeps extra live actions in an other group instead of dropping them', () => {
    const presented = presentActions([
      { actionName: 'emote_wave', category: 'player_emotes', holdable: false },
      { actionName: 'live_only_action', category: 'player', holdable: false },
    ]);
    assert.equal(presented.actions.length, 2);
    assert.ok(presented.groups.some((group) => group.id === 'emotes'));
    const extra = presented.groups.find((group) => group.id === 'live-other');
    assert.ok(extra);
    assert.equal(extra.sections[0].actions[0].name, 'live_only_action');
  });
});
