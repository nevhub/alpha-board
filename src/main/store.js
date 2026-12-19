'use strict';

const fs = require('fs');
const path = require('path');
const { mergeSettings } = require('../shared/defaults');
const { normalizeHost } = require('./proto');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (_err) {
    return fallback;
  }
}

function writeJson(file, data) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

class AppStore {
  constructor(rootDir) {
    this.rootDir = rootDir;
    this.settingsPath = path.join(rootDir, 'settings.json');
    this.sessionPath = path.join(rootDir, 'current-session.json');
    this.historyPath = path.join(rootDir, 'sessions.json');
    ensureDir(rootDir);
  }

  loadSettings() {
    const merged = mergeSettings(readJson(this.settingsPath, {}));
    merged.host = normalizeHost(merged.host);
    return merged;
  }

  saveSettings(settings) {
    const merged = mergeSettings(settings);
    merged.host = normalizeHost(merged.host);
    writeJson(this.settingsPath, merged);
    return merged;
  }

  loadCurrentSession() {
    return readJson(this.sessionPath, null);
  }

  saveCurrentSession(session) {
    writeJson(this.sessionPath, session);
  }

  loadHistory() {
    const data = readJson(this.historyPath, { sessions: [] });
    return Array.isArray(data.sessions) ? data.sessions : [];
  }

  saveHistory(sessions) {
    writeJson(this.historyPath, { sessions });
  }

  archiveSession(session) {
    const history = this.loadHistory();
    history.unshift(session);
    this.saveHistory(history.slice(0, 100));
    return history;
  }
}

module.exports = { AppStore, readJson, writeJson };
