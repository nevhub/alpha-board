'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

describe('tablet APK WebView load path', () => {
  it('loads the bundled page from android_asset/www', () => {
    const activity = fs.readFileSync(
      path.join(root, 'android/tablet/src/com/alphaboard/tablet/MainActivity.java'),
      'utf8'
    );
    assert.match(activity, /file:\/\/\/android_asset\/www\/index\.html/);
    assert.match(activity, /setAllowFileAccessFromFileURLs\(true\)/);
    assert.match(activity, /AlphaBoardAndroid/);
  });

  it('packs tablet files where Android WebView looks for android_asset', () => {
    const script = fs.readFileSync(path.join(root, 'scripts/build-tablet-apk.sh'), 'utf8');
    assert.match(script, /cp -a "\$WWW" "\$BUILD\/assets\/www"/);
    assert.match(script, /-A "\$BUILD\/assets"/);
    assert.match(script, /assets\/www\/index\.html/);
    assert.doesNotMatch(script, /zip -q -r "\$BUILD\/apk\/unsigned\.apk" www/);
    assert.match(script, /find "\$ROOT\/android\/tablet\/src" -name '\*\.java'/);
    assert.match(script, /ALPHA_BOARD_TABLET_KEYSTORE/);
    assert.doesNotMatch(script, /keytool -genkeypair/);
  });

  it('keeps offline Harvestables on a relative asset path', () => {
    const html = fs.readFileSync(path.join(root, 'src/tablet/index.html'), 'utf8');
    const bridge = fs.readFileSync(path.join(root, 'src/tablet/tablet-bridge.js'), 'utf8');
    assert.match(html, /href="styles\.css"/);
    assert.match(html, /src="tablet-bridge\.js"/);
    assert.match(bridge, /loadLocalJson\('shared\/harvestables\.json'\)/);
    assert.equal(fs.existsSync(path.join(root, 'src/shared/harvestables.json')), true);
  });
});
