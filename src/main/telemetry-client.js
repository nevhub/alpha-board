'use strict';

const { loadTelemetryPackage, bearerMetadata, validatePassphrase, normalizeHost } = require('./proto');
const { clampHoldMs } = require('../shared/triggerable-actions');

function errorText(err) {
  return `${err && err.details ? err.details : ''} ${err && err.message ? err.message : ''}`;
}

function statusFromError(err, address) {
  if (!err) return { state: 'error', message: 'Unknown error' };
  const code = err.code;
  const target = address || '127.0.0.1:2942';
  if (code === 16) {
    return {
      state: 'unauthenticated',
      message: 'Wrong or missing passphrase. Copy it from Options > Comms, FOIP, VR & Head Tracking.',
    };
  }
  if (code === 8) {
    return {
      state: 'error',
      message: 'Too many wrong passphrases. Wait a second, then retry with the passphrase from the game.',
    };
  }
  if (code === 14) {
    const text = errorText(err);
    if (/ECONNREFUSED|No connection established|Failed to connect|ENOTFOUND|EHOSTUNREACH/i.test(text)) {
      return {
        state: 'error',
        message: `Cannot reach Star Citizen telemetry at ${target}. Start the game with Game Telemetry enabled, or turn on Demo simulator.`,
      };
    }
    return {
      state: 'error',
      message: `Telemetry service unavailable at ${target}. Enable Game Telemetry in Star Citizen and confirm a passphrase exists.`,
    };
  }
  return { state: 'error', message: err.details || err.message || String(err) };
}

class TelemetryClient {
  constructor(options = {}) {
    this.protoRoot = options.protoRoot;
    this.onFrame = options.onFrame || (() => {});
    this.onStatus = options.onStatus || (() => {});
    this.autoReconnect = options.autoReconnect !== false;
    this.client = null;
    this.stream = null;
    this.closed = true;
    this.retryTimer = null;
    this.retryMs = 1000;
    this.target = null;
    this.pkg = null;
  }

  setAutoReconnect(value) {
    this.autoReconnect = Boolean(value);
  }

  address() {
    if (!this.target) return '127.0.0.1:2942';
    return `${this.target.host}:${this.target.port}`;
  }

  async connect({ host, port, passphrase }) {
    this.disconnect(false);
    this.closed = false;
    const check = validatePassphrase(passphrase);
    if (!check.ok) {
      this.onStatus({ state: 'error', message: check.error });
      return;
    }
    this.target = {
      host: normalizeHost(host),
      port: Number(port) || 2942,
      passphrase: check.value,
    };
    this.retryMs = 1000;
    await this._open();
  }

  disconnect(emit = true) {
    this.closed = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.stream) {
      try {
        this.stream.cancel();
      } catch (_err) {
        // ignore
      }
      this.stream = null;
    }
    if (this.client) {
      try {
        this.client.close();
      } catch (_err) {
        // ignore
      }
      this.client = null;
    }
    if (emit) {
      this.onStatus({
        state: 'disconnected',
        message: 'Disconnected. The passphrase is copied from Options > Comms, FOIP, VR & Head Tracking.',
      });
    }
  }

  async listActions() {
    if (!this.client || !this.target) return [];
    const metadata = bearerMetadata(this.target.passphrase);
    return new Promise((resolve, reject) => {
      this.client.ListTriggerableActions({}, metadata, (err, response) => {
        if (err) reject(err);
        else resolve((response && response.actions) || []);
      });
    });
  }

  async triggerAction(actionName, holdMs) {
    if (!this.client || !this.target) {
      const err = new Error('Not connected to Game Telemetry');
      err.code = 14;
      throw err;
    }
    const metadata = bearerMetadata(this.target.passphrase);
    const request = { actionName: String(actionName || '') };
    const hold = clampHoldMs(holdMs);
    if (hold > 0) request.holdMs = hold;
    return new Promise((resolve, reject) => {
      this.client.TriggerGameAction(request, metadata, (err, response) => {
        if (err) reject(err);
        else resolve(response || {});
      });
    });
  }

  async _open() {
    if (this.closed || !this.target) return;
    const address = this.address();
    this.onStatus({
      state: 'connecting',
      message: `Connecting to ${address}`,
    });

    try {
      if (!this.pkg) this.pkg = loadTelemetryPackage(this.protoRoot);
      this.client = new this.pkg.v1.GameTelemetryService(
        address,
        this.pkg.grpc.credentials.createInsecure()
      );
      const metadata = bearerMetadata(this.target.passphrase);
      this.stream = this.client.TelemetryStream({}, metadata);
      this.retryMs = 1000;
      let received = false;

      this.stream.on('data', (frame) => {
        if (!received) {
          received = true;
          this.onStatus({
            state: 'connected',
            message: `Connected to ${address}`,
          });
        }
        this.onFrame(frame);
      });

      this.stream.on('error', (err) => {
        if (this.closed) return;
        const status = statusFromError(err, address);
        this.onStatus(status);
        if (status.state === 'unauthenticated') {
          this.closed = true;
          return;
        }
        this._scheduleReconnect();
      });

      this.stream.on('end', () => {
        if (this.closed) return;
        if (this.retryTimer) return;
        this.onStatus({
          state: 'disconnected',
          message: 'Telemetry stream ended. The passphrase is copied from Options > Comms, FOIP, VR & Head Tracking.',
        });
        this._scheduleReconnect();
      });

      // Probe the unary RPC so a bad passphrase fails even before the first frame.
      this.client.ListTriggerableActions({}, metadata, (err) => {
        if (this.closed) return;
        if (err) {
          const status = statusFromError(err, address);
          if (status.state === 'unauthenticated') {
            this.onStatus(status);
            this.closed = true;
            try {
              this.stream.cancel();
            } catch (_e) {
              // ignore
            }
          }
        } else if (!received) {
          this.onStatus({
            state: 'connected',
            message: `Connected to ${address}`,
          });
        }
      });
    } catch (err) {
      this.onStatus(statusFromError(err, address));
      this._scheduleReconnect();
    }
  }

  _scheduleReconnect() {
    if (this.closed || !this.autoReconnect) return;
    if (this.retryTimer) return;
    const wait = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, 15000);
    this.onStatus({
      state: 'connecting',
      message: `Reconnecting in ${Math.round(wait / 1000)}s. The passphrase is copied from Options > Comms, FOIP, VR & Head Tracking.`,
    });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.stream) {
        try {
          this.stream.cancel();
        } catch (_err) {
          // ignore
        }
        this.stream = null;
      }
      if (this.client) {
        try {
          this.client.close();
        } catch (_err) {
          // ignore
        }
        this.client = null;
      }
      this._open();
    }, wait);
  }
}

module.exports = { TelemetryClient, statusFromError };
