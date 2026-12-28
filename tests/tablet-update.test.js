'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { summarizeRelease } = require('../src/shared/update-feed');

const root = path.join(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

describe('tablet APK updater', () => {
  it('requests install permission and keeps the packed www page', () => {
    const manifest = read('android/tablet/AndroidManifest.xml');
    const activity = read('android/tablet/src/com/alphaboard/tablet/MainActivity.java');
    assert.match(manifest, /android.permission.REQUEST_INSTALL_PACKAGES/);
    assert.match(manifest, /android.permission.INTERNET/);
    assert.match(manifest, /com.alphaboard.tablet.UpdateFileProvider/);
    assert.match(activity, /file:\/\/\/android_asset\/www\/index\.html/);
  });

  it('checks GitHub latest for a newer Alpha-Board-Tablet APK', () => {
    const updater = read('android/tablet/src/com/alphaboard/tablet/TabletUpdater.java');
    const feed = read('android/tablet/src/com/alphaboard/tablet/TabletUpdateFeed.java');
    assert.match(feed, /releases\/latest/);
    assert.match(feed, /Alpha-Board-Tablet-/);
    assert.match(updater, /SHA-256/);
    assert.match(updater, /canRequestPackageInstalls/);
    assert.match(updater, /ACTION_MANAGE_UNKNOWN_APP_SOURCES/);
    assert.match(updater, /cannot install an update silently/);
    assert.match(updater, /PackageInfo|getPackageInfo/);
  });

  it('shows the installed APK version on the tablet page', () => {
    const html = read('src/tablet/index.html');
    const bridge = read('src/tablet/tablet-bridge.js');
    const css = read('src/tablet/tablet.css');
    const js = read('src/tablet/tablet.js');
    assert.match(html, /tablet-apk-show/);
    assert.match(html, /Allow installs from this app/);
    assert.match(html, /Install update/);
    assert.match(bridge, /AlphaBoardAndroid/);
    assert.match(bridge, /apkVersion/);
    assert.match(bridge, /PC \$\{pc\}/);
    assert.match(css, /tablet-apk-show/);
    assert.match(js, /Install update/);
  });

  it('does not generate or commit a tablet signing key', () => {
    const script = read('scripts/build-tablet-apk.sh');
    const gitignore = read('.gitignore');
    const readme = read('README.md');
    assert.match(script, /tablet-release\.keystore/);
    assert.match(script, /ALPHA_BOARD_TABLET_STOREPASS/);
    assert.doesNotMatch(script, /keytool -genkeypair/);
    assert.match(gitignore, /\*\.keystore/);
    assert.match(readme, /\$HOME\/\.config\/alpha-board\/tablet-release\.keystore/);
    assert.match(readme, /1\.0\.25 and 1\.0\.26/);
    assert.equal(fs.existsSync(path.join(root, 'android/tablet/tablet-release.keystore')), false);
  });

  it('summarizes the tablet APK from a GitHub release', () => {
    const sha = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';
    const summary = summarizeRelease({
      tag_name: 'v1.0.26',
      name: 'Alpha Board 1.0.26',
      html_url: 'https://github.com/nevhub/alpha-board/releases/tag/v1.0.26',
      body: `Tablet: download Alpha-Board-Tablet-1.0.26.apk\nSHA-256: ${sha}`,
      assets: [
        { name: 'Alpha-Board-Setup-1.0.26.exe' },
        { name: 'Alpha-Board-1.0.26.x86_64.rpm' },
        {
          id: 3,
          name: 'Alpha-Board-Tablet-1.0.26.apk',
          size: 10,
          browser_download_url: 'https://github.com/nevhub/alpha-board/releases/download/v1.0.26/Alpha-Board-Tablet-1.0.26.apk',
          digest: `sha256:${sha}`,
        },
      ],
    }, 'android');
    assert.equal(summary.version, '1.0.26');
    assert.equal(summary.asset.name, 'Alpha-Board-Tablet-1.0.26.apk');
    assert.equal(summary.asset.sha256, sha);
  });
});
