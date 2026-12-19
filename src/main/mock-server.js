'use strict';

const grpc = require('@grpc/grpc-js');
const { loadTelemetryPackage } = require('./proto');

function readAuth(call) {
  const values = call.metadata.get('authorization');
  return values && values.length ? String(values[0]) : '';
}

class MockTelemetryServer {
  constructor(options = {}) {
    this.protoRoot = options.protoRoot;
    this.passphrase = options.passphrase == null ? '' : String(options.passphrase);
    this.intervalMs = options.intervalMs || 50;
    this.frameFactory = options.frameFactory || (() => options.frames || []);
    this.liveFactory = options.liveFactory || null;
    this.loop = options.loop !== false;
    this.actions = options.actions || [
      { actionName: 'v_toggle_landing_system', category: 'spaceship_general', holdable: false },
    ];
    this.server = null;
    this.port = 0;
    this.host = '127.0.0.1';
    this.streams = new Set();
  }

  _authorized(call) {
    if (!this.passphrase) return true;
    return readAuth(call) === `Bearer ${this.passphrase}`;
  }

  _deny(call, callback) {
    const err = {
      code: grpc.status.UNAUTHENTICATED,
      details: 'Wrong or missing passphrase',
    };
    if (callback) callback(err);
    else call.emit('error', Object.assign(new Error(err.details), err));
  }

  async start() {
    const { v1 } = loadTelemetryPackage(this.protoRoot);
    this.server = new grpc.Server();
    this.server.addService(v1.GameTelemetryService.service, {
      TelemetryStream: (call) => this._stream(call),
      ListTriggerableActions: (call, callback) => {
        if (!this._authorized(call)) return this._deny(call, callback);
        callback(null, { actions: this.actions });
      },
      TriggerGameAction: (call, callback) => {
        if (!this._authorized(call)) return this._deny(call, callback);
        callback(null, { status: 'TRIGGER_GAME_ACTION_STATUS_OK', message: 'ok' });
      },
    });

    this.port = await new Promise((resolve, reject) => {
      this.server.bindAsync(`${this.host}:0`, grpc.ServerCredentials.createInsecure(), (err, port) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
    return { host: this.host, port: this.port, address: `${this.host}:${this.port}` };
  }

  _stream(call) {
    if (!this._authorized(call)) {
      const error = Object.assign(new Error('Wrong or missing passphrase'), {
        code: grpc.status.UNAUTHENTICATED,
        details: 'Wrong or missing passphrase',
      });
      if (typeof call.destroy === 'function') call.destroy(error);
      else call.emit('error', error);
      return;
    }

    let cancelled = false;
    const timer = { id: null };
    this.streams.add(call);
    call.on('cancelled', () => {
      cancelled = true;
      if (timer.id) clearInterval(timer.id);
      this.streams.delete(call);
    });
    call.on('error', () => {
      cancelled = true;
      if (timer.id) clearInterval(timer.id);
      this.streams.delete(call);
    });

    let index = 0;
    const tick = () => {
      if (cancelled) return;
      try {
        if (this.liveFactory) {
          call.write(this.liveFactory());
          return;
        }
        const frames = this.frameFactory() || [];
        if (!frames.length) return;
        if (index >= frames.length) {
          if (this.loop) index = 0;
          else {
            call.end();
            return;
          }
        }
        const frame = frames[index];
        index += 1;
        call.write(frame);
      } catch (_err) {
        cancelled = true;
      }
    };

    tick();
    timer.id = setInterval(tick, this.intervalMs);
  }

  async stop() {
    for (const call of this.streams) {
      try {
        call.end();
      } catch (_err) {
        // ignore
      }
    }
    this.streams.clear();
    if (!this.server) return;
    await new Promise((resolve) => {
      this.server.tryShutdown(() => resolve());
      setTimeout(() => {
        try {
          this.server.forceShutdown();
        } catch (_err) {
          // ignore
        }
        resolve();
      }, 500);
    });
    this.server = null;
  }
}

module.exports = { MockTelemetryServer };
