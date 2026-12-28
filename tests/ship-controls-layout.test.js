'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { snapshotActions, presentActions } = require('../src/shared/triggerable-actions');
const {
  defaultShipLayout,
  normalizeShipLayout,
  applyShipLayout,
  isDefaultShipLayout,
  setHidden,
  moveName,
  moveBy,
  listShipControls,
} = require('../src/shared/ship-controls-layout');
const { mergeSettings } = require('../src/shared/defaults');

function flightSections(groups) {
  const flight = groups.find((group) => group.id === 'flight');
  return flight ? flight.sections : [];
}

describe('ship controls layout', () => {
  it('keeps docking with ATC and landing, not with ready and quantum', () => {
    const presented = presentActions(snapshotActions());
    const sections = flightSections(presented.groups);
    const ready = sections.find((section) => section.id === 'ready');
    const landing = sections.find((section) => section.id === 'atc');
    assert.deepEqual(ready.actions.map((action) => action.name), ['v_flightready', 'v_toggle_qdrive_engagement']);
    assert.equal(ready.actions.some((action) => action.name === 'v_toggle_docking_request'), false);
    assert.deepEqual(landing.actions.map((action) => action.name), [
      'v_toggle_docking_request',
      'v_atc_request',
      'v_atc_loading_area_request',
      'v_toggle_landing_system',
    ]);
    assert.equal(landing.title, 'Docking, ATC, and landing');
    const vtolTransform = sections.find((section) => section.id === 'vtol-transform');
    assert.equal(sections.some((section) => section.id === 'vtol' || section.id === 'transform'), false);
    assert.equal(vtolTransform.title, 'VTOL and transform');
    assert.deepEqual(vtolTransform.actions.map((action) => action.name), ['v_vtol_toggle', 'v_transform_cycle']);
  });

  it('moves older VTOL and Transform sections onto the combined default row', () => {
    const presented = presentActions(snapshotActions());
    const legacy = {
      hidden: [],
      groups: [{
        id: 'flight',
        sections: [
          { id: 'vtol', names: ['v_vtol_toggle'] },
          { id: 'transform', names: ['v_transform_cycle'] },
        ],
      }],
    };
    const applied = applyShipLayout(presented.groups, legacy);
    const section = flightSections(applied).find((item) => item.id === 'vtol-transform');
    assert.deepEqual(section.actions.map((action) => action.name), ['v_vtol_toggle', 'v_transform_cycle']);
  });

  it('hides, reorders, and resets ship controls without dropping the catalog', () => {
    const presented = presentActions(snapshotActions());
    const defaults = defaultShipLayout(presented.groups);
    assert.equal(isDefaultShipLayout(null, presented.groups), true);

    const hidden = setHidden(defaults, 'v_self_destruct', true);
    const hiddenGroups = applyShipLayout(presented.groups, hidden);
    assert.equal(hiddenGroups.some((group) => group.id === 'safety'), false);
    assert.ok(listShipControls(presented.groups, hidden).some((item) => item.name === 'v_self_destruct' && item.hidden));

    const moved = moveName(defaults, 'v_toggle_docking_request', { groupId: 'power', sectionId: 'lights', index: 0 });
    const movedGroups = applyShipLayout(presented.groups, moved);
    const lights = movedGroups.find((group) => group.id === 'power').sections.find((section) => section.id === 'lights');
    assert.equal(lights.actions[0].name, 'v_toggle_docking_request');
    const landing = flightSections(movedGroups).find((section) => section.id === 'atc');
    assert.equal(landing.actions.some((action) => action.name === 'v_toggle_docking_request'), false);

    const swapped = moveBy(defaults, 'v_flightready', 1);
    const ready = flightSections(applyShipLayout(presented.groups, swapped)).find((section) => section.id === 'ready');
    assert.deepEqual(ready.actions.map((action) => action.name), ['v_toggle_qdrive_engagement', 'v_flightready']);

    const reset = applyShipLayout(presented.groups, null);
    assert.deepEqual(
      flightSections(reset).find((section) => section.id === 'ready').actions.map((action) => action.name),
      ['v_flightready', 'v_toggle_qdrive_engagement']
    );
    assert.equal(reset.find((group) => group.id === 'safety').count, 1);
  });

  it('fills missing names from the default layout and ignores unknown names', () => {
    const presented = presentActions(snapshotActions());
    const partial = {
      hidden: ['not_a_control', 'v_lights'],
      groups: [{
        id: 'flight',
        sections: [{ id: 'ready', names: ['v_toggle_qdrive_engagement', 'made_up_action'] }],
      }],
    };
    const normalized = normalizeShipLayout(partial, presented.groups);
    const ready = normalized.groups.find((group) => group.id === 'flight').sections.find((section) => section.id === 'ready');
    assert.deepEqual(ready.names, ['v_toggle_qdrive_engagement', 'v_flightready']);
    assert.deepEqual(normalized.hidden, ['v_lights']);
    const visible = applyShipLayout(presented.groups, partial);
    const lights = visible.find((group) => group.id === 'power').sections.find((section) => section.id === 'lights');
    assert.equal(lights, undefined);
  });

  it('keeps a saved layout in settings and leaves player groups unchanged', () => {
    const presented = presentActions(snapshotActions());
    const layout = setHidden(defaultShipLayout(presented.groups), 'v_eject', true);
    const merged = mergeSettings({ shipControlsLayout: layout, passphrase: 'keep-me' });
    assert.equal(merged.passphrase, 'keep-me');
    assert.equal(merged.shipControlsLayout.hidden.includes('v_eject'), true);
    const applied = applyShipLayout(presented.groups, merged.shipControlsLayout);
    assert.equal(applied.find((group) => group.id === 'player').count, 6);
    assert.equal(
      applied.find((group) => group.id === 'seat').sections.find((section) => section.id === 'exit').actions.some((action) => action.name === 'v_eject'),
      false
    );
    assert.equal(mergeSettings({}).shipControlsLayout, null);
  });
});
