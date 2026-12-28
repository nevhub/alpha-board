'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  compareVersions,
  isNewerVersion,
  isAllowedUpdateUrl,
  selectAsset,
  expectedSha256,
  summarizeRelease,
  installPlan,
  accessError,
} = require('../src/shared/update-feed');

const WINDOWS_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const LINUX_SHA = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function release(overrides) {
  return {
    tag_name: 'v1.0.13',
    name: 'Alpha Board 1.0.13',
    html_url: 'https://github.com/nevhub/alpha-board/releases/tag/v1.0.13',
    body: [
      'Windows: download Alpha-Board-Setup-1.0.13.exe',
      `SHA-256: ${WINDOWS_SHA}`,
      '',
      'Fedora: download Alpha-Board-1.0.13.x86_64.rpm',
      `SHA-256: ${LINUX_SHA}`,
    ].join('\n'),
    assets: [
      {
        id: 11,
        name: 'Alpha-Board-Setup-1.0.13.exe',
        size: 100,
        url: 'https://api.github.com/repos/nevhub/alpha-board/releases/assets/11',
        browser_download_url: 'https://github.com/nevhub/alpha-board/releases/download/v1.0.13/Alpha-Board-Setup-1.0.13.exe',
        digest: `sha256:${WINDOWS_SHA}`,
      },
      {
        id: 12,
        name: 'Alpha-Board-1.0.13.x86_64.rpm',
        size: 90,
        url: 'https://api.github.com/repos/nevhub/alpha-board/releases/assets/12',
        browser_download_url: 'https://github.com/nevhub/alpha-board/releases/download/v1.0.13/Alpha-Board-1.0.13.x86_64.rpm',
      },
    ],
    ...overrides,
  };
}

describe('update feed', () => {
  it('compares release versions and ignores a leading v', () => {
    assert.equal(compareVersions('v1.0.13', '1.0.12'), 1);
    assert.equal(compareVersions('1.0.12', '1.0.12'), 0);
    assert.equal(isNewerVersion('1.0.13', '1.0.12'), true);
    assert.equal(isNewerVersion('1.0.12', '1.0.13'), false);
  });

  it('selects the Windows installer or Fedora RPM for the current system', () => {
    const assets = release().assets;
    assert.equal(selectAsset(assets, 'win32').name, 'Alpha-Board-Setup-1.0.13.exe');
    assert.equal(selectAsset(assets, 'linux').name, 'Alpha-Board-1.0.13.x86_64.rpm');
    assert.equal(selectAsset(assets, 'darwin'), null);
    assert.equal(selectAsset(assets, 'android'), null);
  });

  it('selects the tablet APK and ignores the Windows and Fedora packages', () => {
    const assets = [
      ...release().assets,
      {
        id: 13,
        name: 'Alpha-Board-Tablet-1.0.13.apk',
        size: 80,
        url: 'https://api.github.com/repos/nevhub/alpha-board/releases/assets/13',
        browser_download_url: 'https://github.com/nevhub/alpha-board/releases/download/v1.0.13/Alpha-Board-Tablet-1.0.13.apk',
      },
    ];
    assert.equal(selectAsset(assets, 'android').name, 'Alpha-Board-Tablet-1.0.13.apk');
    assert.equal(selectAsset(assets, 'tablet').name, 'Alpha-Board-Tablet-1.0.13.apk');
    assert.equal(selectAsset(assets, 'win32').name, 'Alpha-Board-Setup-1.0.13.exe');
  });

  it('reads the checksum from the GitHub digest or the release notes', () => {
    const data = release();
    assert.equal(expectedSha256(data.assets[0], data.body), WINDOWS_SHA);
    assert.equal(expectedSha256(data.assets[1], data.body), LINUX_SHA);
  });

  it('summarizes the platform package from a GitHub release', () => {
    const summary = summarizeRelease(release(), 'linux');
    assert.equal(summary.version, '1.0.13');
    assert.equal(summary.asset.name, 'Alpha-Board-1.0.13.x86_64.rpm');
    assert.equal(summary.asset.sha256, LINUX_SHA);
  });

  it('allows GitHub release hosts and rejects other download addresses', () => {
    assert.equal(isAllowedUpdateUrl('https://api.github.com/repos/nevhub/alpha-board/releases/latest'), true);
    assert.equal(isAllowedUpdateUrl('https://github.com/nevhub/alpha-board/releases/download/v1.0.13/Alpha-Board-Setup-1.0.13.exe'), true);
    assert.equal(isAllowedUpdateUrl('https://release-assets.githubusercontent.com/github-production-release-asset/file'), true);
    assert.equal(isAllowedUpdateUrl('https://example.com/Alpha-Board-Setup.exe'), false);
    assert.equal(isAllowedUpdateUrl('http://127.0.0.1:9/latest'), false);
    assert.equal(isAllowedUpdateUrl('http://127.0.0.1:9/latest', { allowLocal: true }), true);
  });

  it('plans a silent Windows install and a Fedora dnf upgrade', () => {
    assert.deepEqual(
      installPlan({ platform: 'win32', packaged: true, filePath: 'C:\\\\Temp\\\\Alpha-Board-Setup-1.0.13.exe' }).args,
      ['/S', '--updated', '--force-run']
    );
    assert.equal(
      installPlan({ platform: 'linux', packaged: true, filePath: '/tmp/Alpha-Board-1.0.13.x86_64.rpm' }).command,
      'pkexec'
    );
    assert.equal(installPlan({ platform: 'linux', packaged: false, filePath: '/tmp/app.rpm' }).action, 'manual');
  });

  it('explains a private-repo update check', () => {
    assert.match(accessError(404, false), /private/);
    assert.match(accessError(401, true), /token/);
  });
});
