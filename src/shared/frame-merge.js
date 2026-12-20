'use strict';

const SECTIONS = ['header', 'vehicle', 'weapons', 'actor', 'forceFeedback', 'turret', 'game'];

class FrameMerger {
  constructor(staleMs = 3000) {
    this.staleMs = staleMs;
    this.reset();
  }

  reset() {
    this.held = {};
    this.seenAt = {};
  }

  absorb(frame, now = Date.now()) {
    const incoming = frame || {};
    const merged = {};

    for (const key of SECTIONS) {
      if (incoming[key] != null) {
        this.held[key] = incoming[key];
        this.seenAt[key] = now;
        merged[key] = incoming[key];
        continue;
      }
      if (this.held[key] == null) continue;
      const age = now - (this.seenAt[key] || 0);
      if (key === 'vehicle' && age > this.staleMs) {
        delete this.held[key];
        delete this.seenAt[key];
        continue;
      }
      merged[key] = this.held[key];
    }

    // Events are momentary. Replaying a held event would fire the same callout again.
    if (incoming.events != null) merged.events = incoming.events;
    return merged;
  }
}

module.exports = { FrameMerger };
