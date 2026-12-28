'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeTabletState, payloadHasSecrets } = require('../src/shared/companion-state');

describe('tablet state sanitizing', () => {
  it('strips the game passphrase, host, port, and GitHub token', () => {
    const clean = sanitizeTabletState({
      settings: {
        passphrase: 'from-the-game',
        githubToken: 'ghp_abc',
        host: '127.0.0.1',
        port: 2942,
        demoMode: true,
        masterVolume: 0.7,
        shipControlsLayout: { hidden: ['v_lights'], groups: [] },
        alerts: { shields_low: { enabled: true } },
      },
      connection: { state: 'unauthenticated', message: 'Wrong or missing passphrase.' },
      dataDir: '/home/pilot/.config/Alpha Board',
    });
    assert.equal(clean.settings.passphrase, '');
    assert.equal(clean.settings.githubToken, '');
    assert.equal(clean.settings.host, '');
    assert.equal(clean.settings.port, 0);
    assert.equal(clean.settings.shipControlsLayout.hidden[0], 'v_lights');
    assert.equal(clean.dataDir, '');
    assert.equal(clean.connection.message.includes('tablet does not receive'), true);
    assert.equal(payloadHasSecrets(clean, ['from-the-game', 'ghp_abc', '/home/pilot/.config/Alpha Board']), false);
  });
});
