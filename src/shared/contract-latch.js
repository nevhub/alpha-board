'use strict';

/**
 * Tracked contract details arrive once per revision. Keep the last details
 * until the revision changes, matching the official SDK ContractLatch.
 */
class ContractLatch {
  constructor() {
    this.current = null;
  }

  pending() {
    return Boolean(this.current && this.current.detailsRevision !== this.current.revision);
  }

  clear() {
    const had = this.current != null;
    this.current = null;
    return had;
  }

  absorb(frame) {
    const tracked =
      frame &&
      frame.actor &&
      frame.actor.state &&
      frame.actor.state.trackedContract &&
      frame.actor.state.trackedContract.revision
        ? frame.actor.state.trackedContract
        : null;

    if (!tracked || !tracked.revision) {
      return this.clear();
    }

    const revision = tracked.revision;
    const details = tracked.details || null;

    if (this.current && details && this.current.detailsRevision === revision) {
      const same =
        this.current.revision === revision &&
        JSON.stringify(this.current.details) === JSON.stringify(details);
      this.current.revision = revision;
      this.current.details = details;
      return !same;
    }

    if (details) {
      this.current = {
        revision,
        details,
        detailsRevision: revision,
      };
      return true;
    }

    if (this.current) {
      const changed = this.current.revision !== revision;
      this.current.revision = revision;
      return changed;
    }

    this.current = {
      revision,
      details: null,
      detailsRevision: 0,
    };
    return true;
  }

  snapshot() {
    if (!this.current) return null;
    const details = this.current.details || {};
    const objective = details.currentObjective || {};
    return {
      revision: this.current.revision,
      pending: this.pending(),
      contractId: details.contractId || '',
      title: details.title || '',
      giverName: details.giverName || '',
      objective: objective.text || '',
      objectivesCompleted: details.objectivesCompleted || 0,
      objectivesTotal: details.objectivesTotal || 0,
      endsAtUnixMs: details.endsAtUnixMs || null,
    };
  }
}

module.exports = { ContractLatch };
