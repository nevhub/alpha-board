'use strict';

const { loadTelemetryPackage, bearerMetadata, validatePassphrase } = require('./proto');

function statusFromError(err) {
  if (!err) return { state: 'error', message: 'Unknown error' };
  const code = err.code;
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
    return {
      state: 'error',
      message: 'Telemetry service unavailable. Enable Game Telemetry in Star Citizen and confirm the passphrase exists.',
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

  async connect({ host, port, passphrase }) {
    this.disconnect(false);
    this.closed = false;
    const check = validatePassphrase(passphrase);
    if (!check.ok) {
      this.onStatus({ state: 'error', message: check.error });
      return;
    }
    this.target = {
      host: host || 'localhost',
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
    if (emit) this.onStatus({ state: 'disconnected', message: 'Disconnected' });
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

  async _open() {
    if (this.closed || !this.target) return;
    this.onStatus({
      state: 'connecting',
      message: `Connecting to ${this.target.host}:${this.target.port}`,
    });

    try {
      if (!this.pkg) this.pkg = loadTelemetryPackage(this.protoRoot);
      const address = `${this.target.host}:${this.target.port}`;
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
        const status = statusFromError(err);
        this.onStatus(status);
        if (status.state === 'unauthenticated') {
          this.closed = true;
          return;
        }
        this._scheduleReconnect();
      });

      this.stream.on('end', () => {
        if (this.closed) return;
        this.onStatus({ state: 'disconnected', message: 'Telemetry stream ended' });
        this._scheduleReconnect();
      });

      // Probe the unary RPC so a bad passphrase fails even before the first frame.
      this.client.ListTriggerableActions({}, metadata, (err) => {
        if (this.closed) return;
        if (err) {
          const status = statusFromError(err);
          this.onStatus(status);
          if (status.state === 'unauthenticated') {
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
      this.onStatus(statusFromError(err));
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
      message: `Reconnecting in ${Math.round(wait / 1000)}s`,
    });
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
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
