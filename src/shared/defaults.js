'use strict';

const DEFAULT_ALERTS = {
  shields_low: {
    id: 'shields_low',
    label: 'Shields low',
    enabled: true,
    threshold: 50,
    cooldownMs: 12000,
    voice: true,
    chime: true,
    callout: 'Shields low',
  },
  shields_critical: {
    id: 'shields_critical',
    label: 'Shields critical',
    enabled: true,
    threshold: 25,
    cooldownMs: 8000,
    voice: true,
    chime: true,
    callout: 'Shields critical',
  },
  shields_down: {
    id: 'shields_down',
    label: 'Shields down',
    enabled: true,
    threshold: 2,
    cooldownMs: 8000,
    voice: true,
    chime: true,
    callout: 'Shields down',
  },
  cm_low: {
    id: 'cm_low',
    label: 'Countermeasures low',
    enabled: true,
    threshold: 8,
    cooldownMs: 15000,
    voice: true,
    chime: true,
    callout: 'Countermeasures low',
  },
  cm_depleted: {
    id: 'cm_depleted',
    label: 'Countermeasures depleted',
    enabled: true,
    threshold: 0,
    cooldownMs: 15000,
    voice: true,
    chime: true,
    callout: 'Countermeasures depleted',
  },
  annunciators: {
    id: 'annunciators',
    label: 'Vehicle warning annunciators',
    enabled: true,
    threshold: 0,
    cooldownMs: 10000,
    voice: true,
    chime: true,
    callout: 'Warning, vehicle annunciator',
  },
  jurisdiction: {
    id: 'jurisdiction',
    label: 'Law jurisdiction change',
    enabled: true,
    threshold: 0,
    cooldownMs: 4000,
    voice: true,
    chime: true,
    callout: 'Jurisdiction change',
  },
  crimestat: {
    id: 'crimestat',
    label: 'CrimeStat gained or increased',
    enabled: true,
    threshold: 0,
    cooldownMs: 4000,
    voice: true,
    chime: true,
    callout: 'CrimeStat increased',
  },
  vitals_health: {
    id: 'vitals_health',
    label: 'Health low',
    enabled: true,
    threshold: 40,
    cooldownMs: 15000,
    voice: true,
    chime: true,
    callout: 'Health low',
  },
  vitals_oxygen: {
    id: 'vitals_oxygen',
    label: 'Oxygen low',
    enabled: true,
    threshold: 40,
    cooldownMs: 12000,
    voice: true,
    chime: true,
    callout: 'Oxygen low',
  },
  vitals_thirst: {
    id: 'vitals_thirst',
    label: 'Hydration low',
    enabled: true,
    threshold: 30,
    cooldownMs: 20000,
    voice: true,
    chime: true,
    callout: 'Hydration low',
  },
  vitals_hunger: {
    id: 'vitals_hunger',
    label: 'Hunger low',
    enabled: true,
    threshold: 30,
    cooldownMs: 20000,
    voice: true,
    chime: true,
    callout: 'Hunger low',
  },
  vitals_temp: {
    id: 'vitals_temp',
    label: 'Extreme body temperature',
    enabled: true,
    threshold: 35,
    thresholdHigh: 39,
    cooldownMs: 15000,
    voice: true,
    chime: true,
    callout: 'Extreme body temperature',
  },
  actor_downed: {
    id: 'actor_downed',
    label: 'Actor downed',
    enabled: true,
    threshold: 0,
    cooldownMs: 3000,
    voice: true,
    chime: true,
    callout: 'You are downed',
  },
  actor_dead: {
    id: 'actor_dead',
    label: 'Actor dead',
    enabled: true,
    threshold: 0,
    cooldownMs: 3000,
    voice: true,
    chime: true,
    callout: 'You are dead',
  },
  contract_location: {
    id: 'contract_location',
    label: 'Contract accepted location',
    enabled: true,
    threshold: 0,
    cooldownMs: 2000,
    voice: true,
    chime: true,
    callout: 'Contract accepted at Port Olisar. Objective location, Area18',
  },
};

const DEFAULT_SETTINGS = {
  host: '127.0.0.1',
  port: 2942,
  passphrase: '',
  autoReconnect: true,
  demoMode: false,
  masterVolume: 0.85,
  ttsEnabled: true,
  chimeEnabled: true,
  voiceName: '',
  alerts: DEFAULT_ALERTS,
};

function cloneAlerts(alerts) {
  const out = {};
  for (const [id, rule] of Object.entries(DEFAULT_ALERTS)) {
    out[id] = { ...rule, ...(alerts && alerts[id] ? alerts[id] : {}) };
  }
  return out;
}

function mergeSettings(partial) {
  const src = partial || {};
  return {
    ...DEFAULT_SETTINGS,
    ...src,
    alerts: cloneAlerts(src.alerts),
  };
}

module.exports = {
  DEFAULT_ALERTS,
  DEFAULT_SETTINGS,
  cloneAlerts,
  mergeSettings,
};
