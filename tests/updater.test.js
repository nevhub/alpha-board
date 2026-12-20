'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { AppUpdater } = require('../src/main/updater');

const PACKAGE = Buffer.from('alpha-board-update-package');
const SHA = crypto.createHash('sha256').update(PACKAGE).digest('hex');

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

describe('app updater', () => {
  let server;
  let port;
  let userData;
  let latestTag = 'v1.0.14';
  let assetBody = PACKAGE;

  before(async () => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-board-update-'));
    server = http.createServer((req, res) => {
      if (req.url === '/latest') {
        const body = JSON.stringify({
          tag_name: latestTag,
          name: `Alpha Board ${latestTag.slice(1)}`,
          html_url: `http://127.0.0.1:${port}/release`,
          body: `SHA-256: ${SHA}`,
          assets: [
            {
              id: 1,
              name: process.platform === 'win32' ? 'Alpha-Board-Setup-1.0.14.exe' : 'Alpha-Board-1.0.14.x86_64.rpm',
              size: assetBody.length,
              browser_download_url: `http://127.0.0.1:${port}/package`,
              digest: `sha256:${SHA}`,
            },
          ],
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(body);
        return;
      }
      if (req.url === '/package') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': assetBody.length });
        res.end(assetBody);
        return;
      }
      res.writeHead(404);
      res.end('missing');
    });
    port = await listen(server);
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(userData, { recursive: true, force: true });
  });

  function updater(version) {
    return new AppUpdater({
      currentVersion: version,
      userData,
      platform: process.platform === 'win32' ? 'win32' : 'linux',
      packaged: true,
      feedUrl: `http://127.0.0.1:${port}/latest`,
    });
  }

  it('reports when the repo release is newer and downloads the matching package', async () => {
    latestTag = 'v1.0.14';
    assetBody = PACKAGE;
    const client = updater('1.0.13');
    const checked = await client.check();
    assert.equal(checked.state, 'available');
    assert.equal(checked.latestVersion, '1.0.14');
    const downloaded = await client.download();
    assert.equal(downloaded.state, 'ready');
    assert.equal(fs.readFileSync(downloaded.downloadedPath).equals(PACKAGE), true);
  });

  it('stays current when the repo release is not newer', async () => {
    latestTag = 'v1.0.13';
    const client = updater('1.0.13');
    const checked = await client.check();
    assert.equal(checked.state, 'current');
    assert.match(checked.message, /latest release/);
  });

  it('rejects a download whose checksum does not match the release', async () => {
    latestTag = 'v1.0.14';
    assetBody = Buffer.from('tampered-package');
    const client = updater('1.0.13');
    await client.check();
    const downloaded = await client.download();
    assert.equal(downloaded.state, 'error');
    assert.match(downloaded.message, /SHA-256/);
  });
});
