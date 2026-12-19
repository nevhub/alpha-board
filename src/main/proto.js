'use strict';

const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

function defaultProtoRoot() {
  return path.join(__dirname, '..', '..', 'proto');
}

function loadTelemetryPackage(protoRoot) {
  const root = protoRoot || defaultProtoRoot();
  const apiPath = path.join(root, 'sc', 'game', 'telemetry', 'v1', 'api.proto');
  const definition = protoLoader.loadSync(apiPath, {
    keepCase: false,
    longs: Number,
    enums: String,
    defaults: true,
    oneofs: true,
    includeDirs: [root],
  });
  const loaded = grpc.loadPackageDefinition(definition);
  const v1 = loaded.sc.game.telemetry.v1;
  if (!v1 || !v1.GameTelemetryService) {
    throw new Error('Failed to load sc.game.telemetry.v1.GameTelemetryService from proto files');
  }
  return { grpc, v1, protoRoot: root, apiPath };
}

function bearerMetadata(passphrase) {
  const metadata = new grpc.Metadata();
  const trimmed = String(passphrase || '').trim();
  if (trimmed) {
    metadata.set('authorization', `Bearer ${trimmed}`);
  }
  return metadata;
}

function normalizeHost(host) {
  const value = String(host || '').trim();
  if (!value || value === 'localhost' || value === '::1' || value === '[::1]') {
    return '127.0.0.1';
  }
  return value;
}

function validatePassphrase(passphrase) {
  const trimmed = String(passphrase || '').trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.length > 128) {
    return { ok: false, error: 'Passphrase may be at most 128 characters' };
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return { ok: false, error: 'Passphrase may hold only printable ASCII characters' };
    }
  }
  return { ok: true, value: trimmed };
}

module.exports = {
  defaultProtoRoot,
  loadTelemetryPackage,
  bearerMetadata,
  validatePassphrase,
  normalizeHost,
};
