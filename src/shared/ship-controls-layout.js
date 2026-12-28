'use strict';

(function initShipControlsLayout(root) {

function sectionNames(section) {
  if (!section) return [];
  if (Array.isArray(section.names)) return section.names.map((name) => String(name || '')).filter(Boolean);
  return (section.actions || []).map((action) => String((action && action.name) || '')).filter(Boolean);
}

function isShipGroup(group) {
  return Boolean(group && group.family === 'ship');
}

function cloneLayout(layout) {
  const src = layout || {};
  return {
    version: 1,
    hidden: Array.isArray(src.hidden) ? src.hidden.slice() : [],
    groups: (src.groups || []).map((group) => ({
      id: group.id,
      sections: (group.sections || []).map((section) => ({
        id: section.id,
        names: (section.names || []).slice(),
      })),
    })),
  };
}

function defaultShipLayout(groups) {
  return {
    version: 1,
    hidden: [],
    groups: (groups || []).filter(isShipGroup).map((group) => ({
      id: group.id,
      sections: (group.sections || []).map((section) => ({
        id: section.id,
        names: sectionNames(section),
      })),
    })),
  };
}

function shipActionIndex(groups) {
  const byName = new Map();
  const home = new Map();
  const groupMeta = new Map();
  const sectionMeta = new Map();
  for (const group of groups || []) {
    if (!isShipGroup(group)) continue;
    groupMeta.set(group.id, group);
    for (const section of group.sections || []) {
      sectionMeta.set(section.id, { groupId: group.id, title: section.title, id: section.id });
      for (const name of sectionNames(section)) {
        const action = (section.actions || []).find((item) => item && item.name === name) || { name };
        byName.set(name, action);
        home.set(name, { groupId: group.id, sectionId: section.id });
      }
    }
  }
  return { byName, home, groupMeta, sectionMeta };
}

function uniqueNames(list, allowed) {
  const seen = new Set();
  const out = [];
  for (const raw of list || []) {
    const name = String(raw || '').trim();
    if (!name || seen.has(name)) continue;
    if (allowed && !allowed.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

function remapLegacyFlightSections(groupId, sections, fallback) {
  if (groupId !== 'flight' || !fallback.sections.some((section) => section.id === 'vtol-transform')) {
    return sections;
  }
  const remapped = [];
  let combined = null;
  (sections || []).forEach((section) => {
    if (!section || !section.id) return;
    if (section.id === 'vtol' || section.id === 'transform' || section.id === 'vtol-transform') {
      if (!combined) {
        combined = { id: 'vtol-transform', names: [] };
        remapped.push(combined);
      }
      combined.names.push(...(section.names || []));
      return;
    }
    remapped.push(section);
  });
  return remapped;
}

function normalizeShipLayout(raw, groups) {
  const defaults = defaultShipLayout(groups);
  const index = shipActionIndex(groups);
  const allowed = new Set(index.byName.keys());
  if (!allowed.size) return defaults;
  if (!raw || typeof raw !== 'object') return defaults;

  const placed = new Set();
  const savedGroups = Array.isArray(raw.groups) ? raw.groups : [];
  const savedById = new Map(savedGroups.filter((group) => group && group.id).map((group) => [group.id, group]));
  const groupOrder = [];
  savedGroups.forEach((group) => {
    if (group && group.id && defaults.groups.some((item) => item.id === group.id) && !groupOrder.includes(group.id)) {
      groupOrder.push(group.id);
    }
  });
  defaults.groups.forEach((group) => {
    if (!groupOrder.includes(group.id)) groupOrder.push(group.id);
  });
  const fallbackById = new Map(defaults.groups.map((group) => [group.id, group]));
  const nextGroups = groupOrder.map((groupId) => {
    const fallback = fallbackById.get(groupId);
    const saved = savedById.get(fallback.id);
    const savedSections = remapLegacyFlightSections(
      fallback.id,
      saved && Array.isArray(saved.sections) ? saved.sections : [],
      fallback
    );
    const savedSectionById = new Map(savedSections.filter((section) => section && section.id).map((section) => [section.id, section]));
    const sectionIds = [];
    savedSections.forEach((section) => {
      if (section && section.id && fallback.sections.some((item) => item.id === section.id) && !sectionIds.includes(section.id)) {
        sectionIds.push(section.id);
      }
    });
    fallback.sections.forEach((section) => {
      if (!sectionIds.includes(section.id)) sectionIds.push(section.id);
    });
    return {
      id: fallback.id,
      sections: sectionIds.map((sectionId) => {
        const savedSection = savedSectionById.get(sectionId);
        const names = uniqueNames(savedSection && savedSection.names, allowed).filter((name) => {
          if (placed.has(name)) return false;
          placed.add(name);
          return true;
        });
        return { id: sectionId, names };
      }),
    };
  });

  defaults.groups.forEach((fallback) => {
    fallback.sections.forEach((section) => {
      section.names.forEach((name) => {
        if (placed.has(name)) return;
        const group = nextGroups.find((item) => item.id === fallback.id);
        const target = group && group.sections.find((item) => item.id === section.id);
        if (target) {
          target.names.push(name);
          placed.add(name);
        }
      });
    });
  });

  return {
    version: 1,
    hidden: uniqueNames(raw.hidden, allowed),
    groups: nextGroups,
  };
}

function layoutsEqual(left, right) {
  return JSON.stringify(cloneLayout(left || {})) === JSON.stringify(cloneLayout(right || {}));
}

function isDefaultShipLayout(layout, groups) {
  return layoutsEqual(normalizeShipLayout(layout, groups), defaultShipLayout(groups));
}

function applyShipLayout(groups, layout) {
  const source = groups || [];
  const normalized = normalizeShipLayout(layout, source);
  const index = shipActionIndex(source);
  const hidden = new Set(normalized.hidden);
  const shipGroups = [];

  normalized.groups.forEach((layoutGroup) => {
    const meta = index.groupMeta.get(layoutGroup.id);
    if (!meta) return;
    const sections = [];
    layoutGroup.sections.forEach((layoutSection) => {
      const sectionMeta = index.sectionMeta.get(layoutSection.id) || { title: layoutSection.id };
      const actions = layoutSection.names
        .filter((name) => !hidden.has(name) && index.byName.has(name))
        .map((name) => index.byName.get(name));
      if (!actions.length) return;
      sections.push({
        id: layoutSection.id,
        title: sectionMeta.title || layoutSection.id,
        actions,
      });
    });
    if (!sections.length) return;
    shipGroups.push({
      id: meta.id,
      family: 'ship',
      title: meta.title,
      blurb: meta.blurb,
      sections,
      count: sections.reduce((sum, section) => sum + section.actions.length, 0),
    });
  });

  const result = [];
  let inserted = false;
  source.forEach((group) => {
    if (isShipGroup(group)) {
      if (!inserted) {
        result.push(...shipGroups);
        inserted = true;
      }
      return;
    }
    result.push(group);
  });
  if (!inserted) result.push(...shipGroups);
  return result;
}

function findPlacement(layout, name) {
  for (const group of (layout && layout.groups) || []) {
    for (const section of group.sections || []) {
      const index = (section.names || []).indexOf(name);
      if (index >= 0) return { groupId: group.id, sectionId: section.id, index, group, section };
    }
  }
  return null;
}

function setHidden(layout, name, hidden) {
  const next = cloneLayout(layout);
  const key = String(name || '');
  next.hidden = next.hidden.filter((item) => item !== key);
  if (hidden && key) next.hidden.push(key);
  return next;
}

function moveName(layout, name, target) {
  const next = cloneLayout(layout);
  const key = String(name || '');
  if (!key) return next;
  next.groups.forEach((group) => {
    group.sections.forEach((section) => {
      section.names = section.names.filter((item) => item !== key);
    });
  });
  const group = next.groups.find((item) => item.id === (target && target.groupId)) || next.groups[0];
  if (!group) return next;
  const section = group.sections.find((item) => item.id === (target && target.sectionId)) || group.sections[0];
  if (!section) return next;
  const index = target && Number.isInteger(target.index) ? Math.max(0, Math.min(section.names.length, target.index)) : section.names.length;
  section.names.splice(index, 0, key);
  return next;
}

function moveBy(layout, name, delta) {
  const next = cloneLayout(layout);
  const place = findPlacement(next, name);
  if (!place) return next;
  const names = place.section.names;
  const from = place.index;
  const to = from + delta;
  if (to >= 0 && to < names.length) {
    names.splice(from, 1);
    names.splice(to, 0, name);
    return next;
  }
  const group = next.groups.find((item) => item.id === place.groupId);
  const sectionIndex = group.sections.findIndex((item) => item.id === place.sectionId);
  const neighbor = group.sections[sectionIndex + (delta < 0 ? -1 : 1)];
  if (!neighbor) return next;
  names.splice(from, 1);
  if (delta < 0) neighbor.names.push(name);
  else neighbor.names.unshift(name);
  return next;
}

function listShipControls(groups, layout) {
  const normalized = normalizeShipLayout(layout, groups);
  const index = shipActionIndex(groups);
  const hidden = new Set(normalized.hidden);
  const items = [];
  normalized.groups.forEach((group) => {
    const meta = index.groupMeta.get(group.id);
    group.sections.forEach((section) => {
      const sectionMeta = index.sectionMeta.get(section.id);
      section.names.forEach((name) => {
        const action = index.byName.get(name);
        if (!action) return;
        items.push({
          name,
          label: action.label || name,
          groupId: group.id,
          groupTitle: meta ? meta.title : group.id,
          sectionId: section.id,
          sectionTitle: sectionMeta ? sectionMeta.title : section.id,
          hidden: hidden.has(name),
          action,
        });
      });
    });
  });
  return items;
}

const api = {
  defaultShipLayout,
  normalizeShipLayout,
  applyShipLayout,
  isDefaultShipLayout,
  cloneLayout,
  setHidden,
  moveName,
  moveBy,
  findPlacement,
  listShipControls,
};

if (typeof module === 'object' && module.exports) {
  module.exports = api;
}
if (root) {
  root.ShipControlsLayout = api;
}

})(typeof globalThis !== 'undefined' ? globalThis : this);
