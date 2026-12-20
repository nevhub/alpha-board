'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const {
  UPDATE_REPO,
  isNewerVersion,
  latestReleaseUrl,
  isAllowedUpdateUrl,
  summarizeRelease,
  installPlan,
  accessError,
} = require('../shared/update-feed');

function idleState(currentVersion) {
  return {
    currentVersion,
    state: 'idle',
    latestVersion: '',
    notes: '',
    message: '',
    assetName: '',
    downloadedPath: '',
    progress: 0,
    htmlUrl: '',
    repo: `${UPDATE_REPO.owner}/${UPDATE_REPO.repo}`,
  };
}

class AppUpdater {
  constructor(options) {
    this.currentVersion = options.currentVersion;
    this.userData = options.userData;
    this.platform = options.platform || process.platform;
    this.packaged = Boolean(options.packaged);
    this.getToken = options.getToken || (() => '');
    this.feedUrl = options.feedUrl || '';
    this.fetchImpl = options.fetchImpl || fetch;
    this.spawnImpl = options.spawnImpl || spawn;
    this.onChange = options.onChange || (() => {});
    this.state = idleState(this.currentVersion);
    this.release = null;
    this.busy = false;
  }

  snapshot() {
    return { ...this.state };
  }

  setState(partial) {
    this.state = { ...this.state, ...partial, currentVersion: this.currentVersion };
    this.onChange(this.snapshot());
    return this.snapshot();
  }

  token() {
    return String(this.getToken() || '').trim();
  }

  allowLocal() {
    return Boolean(this.feedUrl);
  }

  headers(url, extra) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Alpha-Board',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(extra || {}),
    };
    const token = this.token();
    let host = '';
    try { host = new URL(url).hostname; } catch (_err) { host = ''; }
    if (token && (host === 'api.github.com' || host === 'github.com')) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  async request(url, extraHeaders) {
    if (!isAllowedUpdateUrl(url, { allowLocal: this.allowLocal() })) {
      throw new Error('Refusing to contact an update address that is not the Alpha Board GitHub repo.');
    }
    let current = url;
    let hopHeaders = extraHeaders;
    for (let hop = 0; hop < 6; hop += 1) {
      const response = await this.fetchImpl(current, {
        headers: this.headers(current, hopHeaders),
        redirect: 'manual',
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) throw new Error('GitHub redirected the update request without a destination.');
        current = new URL(location, current).toString();
        if (!isAllowedUpdateUrl(current, { allowLocal: this.allowLocal() })) {
          throw new Error('GitHub redirected the update to an unexpected host.');
        }
        hopHeaders = {};
        continue;
      }
      return response;
    }
    throw new Error('GitHub redirected the update request too many times.');
  }

  async check({ download = false } = {}) {
    if (this.busy) return this.snapshot();
    this.busy = true;
    this.setState({ state: 'checking', message: 'Checking nevhub/alpha-board for a newer release.', progress: 0 });
    try {
      const url = this.feedUrl || latestReleaseUrl();
      const response = await this.request(url);
      if (!response.ok) {
        throw new Error(accessError(response.status, Boolean(this.token())));
      }
      const release = await response.json();
      const summary = summarizeRelease(release, this.platform);
      this.release = summary;
      if (!summary.version) throw new Error('The latest GitHub release has no version number.');
      if (!isNewerVersion(summary.version, this.currentVersion)) {
        this.setState({
          state: 'current',
          latestVersion: summary.version,
          notes: summary.notes,
          htmlUrl: summary.htmlUrl,
          message: `Alpha Board ${this.currentVersion} is the latest release.`,
          assetName: '',
          downloadedPath: '',
          progress: 0,
        });
        return this.snapshot();
      }
      if (!summary.asset) {
        throw new Error(`Release ${summary.version} has no installer for this system.`);
      }
      if (!summary.asset.sha256) {
        throw new Error(`Release ${summary.version} has no SHA-256 checksum.`);
      }
      this.setState({
        state: 'available',
        latestVersion: summary.version,
        notes: summary.notes,
        htmlUrl: summary.htmlUrl,
        assetName: summary.asset.name,
        downloadedPath: '',
        progress: 0,
        message: `Alpha Board ${summary.version} is available from the GitHub repo.`,
      });
      if (download) {
        this.busy = false;
        return this.download();
      }
      return this.snapshot();
    } catch (err) {
      this.setState({
        state: 'error',
        message: err && err.message ? err.message : 'Update check failed.',
      });
      return this.snapshot();
    } finally {
      this.busy = false;
    }
  }

  downloadUrl() {
    const asset = this.release && this.release.asset;
    if (!asset) return '';
    if (this.feedUrl && asset.browserDownloadUrl) return asset.browserDownloadUrl;
    if (this.token() && asset.apiUrl) return asset.apiUrl;
    return asset.browserDownloadUrl || asset.apiUrl;
  }

  async download() {
    if (this.busy) return this.snapshot();
    if (!this.release || !this.release.asset) {
      const checked = await this.check();
      if (checked.state !== 'available') return checked;
    }
    this.busy = true;
    const asset = this.release.asset;
    const dir = path.join(this.userData, 'updates');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, asset.name);
    const partial = `${dest}.part`;
    this.setState({
      state: 'downloading',
      message: `Downloading ${asset.name} from the GitHub repo.`,
      progress: 0,
      downloadedPath: '',
    });
    try {
      const url = this.downloadUrl();
      const extra = this.token() && /api\.github\.com\/repos\/.+\/releases\/assets\//.test(url)
        ? { Accept: 'application/octet-stream' }
        : {};
      const response = await this.request(url, extra);
      if (!response.ok) throw new Error(accessError(response.status, Boolean(this.token())));
      const total = Number(response.headers.get('content-length') || asset.size || 0);
      const hash = crypto.createHash('sha256');
      const file = fs.createWriteStream(partial);
      let received = 0;
      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          hash.update(chunk);
          received += chunk.length;
          if (!file.write(chunk)) {
            await new Promise((resolve) => file.once('drain', resolve));
          }
          const progress = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 0;
          if (progress !== this.state.progress) {
            this.setState({ progress, message: `Downloading ${asset.name} (${progress}%).` });
          }
        }
      } finally {
        await new Promise((resolve, reject) => {
          file.end((err) => (err ? reject(err) : resolve()));
        });
      }
      const sha256 = hash.digest('hex');
      if (sha256 !== asset.sha256) {
        fs.unlinkSync(partial);
        throw new Error('The downloaded update did not match the GitHub SHA-256 checksum.');
      }
      fs.renameSync(partial, dest);
      this.setState({
        state: 'ready',
        progress: 100,
        downloadedPath: dest,
        message: `Alpha Board ${this.release.version} is downloaded and ready to install.`,
      });
      return this.snapshot();
    } catch (err) {
      try { fs.unlinkSync(partial); } catch (_unlink) { /* ignore missing partial file */ }
      this.setState({
        state: 'error',
        progress: 0,
        message: err && err.message ? err.message : 'Update download failed.',
      });
      return this.snapshot();
    } finally {
      this.busy = false;
    }
  }

  async install() {
    const plan = installPlan({
      platform: this.platform,
      packaged: this.packaged,
      filePath: this.state.downloadedPath,
    });
    if (plan.action !== 'spawn') {
      this.setState({ state: this.state.downloadedPath ? 'ready' : this.state.state, message: plan.reason });
      return { ok: false, plan, snapshot: this.snapshot() };
    }
    this.setState({ state: 'installing', message: `Installing Alpha Board ${this.state.latestVersion}.` });
    const child = this.spawnImpl(plan.command, plan.args, {
      detached: this.platform === 'win32',
      stdio: 'ignore',
      windowsHide: false,
    });
    if (this.platform === 'win32') {
      child.unref();
      return { ok: true, plan, quit: true, relaunch: false, snapshot: this.snapshot() };
    }
    const code = await new Promise((resolve) => {
      child.on('error', () => resolve(1));
      child.on('exit', (exitCode) => resolve(exitCode == null ? 1 : exitCode));
    });
    if (code !== 0) {
      this.setState({
        state: 'ready',
        message: 'The update package was downloaded, but the install did not finish. Install the RPM with dnf, then start Alpha Board again.',
      });
      return { ok: false, plan, snapshot: this.snapshot() };
    }
    return { ok: true, plan, quit: true, relaunch: Boolean(plan.relaunch), snapshot: this.snapshot() };
  }
}

module.exports = { AppUpdater };
