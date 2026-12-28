'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

describe('tablet Star Map pinch and keep-awake', () => {
  it('zooms the existing map camera from a two-pointer pinch', () => {
    const app = read('src/renderer/app.js');
    assert.match(app, /function pinchPair\(/);
    assert.match(app, /pointer\.active\.size >= 2/);
    assert.match(app, /zoomMapCamera\(key, dist \/ pointer\.lastDist/);
    assert.match(app, /camera\.panX \+= dx/);
    assert.match(app, /star-zoom-in/);
  });

  it('keeps the tablet screen on by default and offers a tablet-only dim setting', () => {
    const html = read('src/tablet/index.html');
    const js = read('src/tablet/tablet.js');
    const pc = read('src/renderer/index.html');
    const activity = read('android/tablet/src/com/alphaboard/tablet/MainActivity.java');
    const bridge = read('android/tablet/src/com/alphaboard/tablet/TabletJsBridge.java');
    assert.match(html, /id="tablet-allow-dim"/);
    assert.match(html, /Allow the screen to dim/);
    assert.doesNotMatch(pc, /tablet-allow-dim/);
    assert.match(js, /allowScreenDim/);
    assert.match(js, /wakeLock\.request\('screen'\)/);
    assert.match(js, /setKeepScreenOn/);
    assert.match(activity, /FLAG_KEEP_SCREEN_ON/);
    assert.match(activity, /getBoolean\("keepScreenOn", true\)/);
    assert.match(bridge, /setKeepScreenOn/);
    assert.doesNotMatch(activity, /Settings\.System/);
    assert.doesNotMatch(activity, /SCREEN_OFF_TIMEOUT/);
  });
});
