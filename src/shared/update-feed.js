'use strict';

const UPDATE_REPO = {
  owner: 'nevhub',
  repo: 'alpha-board',
};

const GITHUB_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function parseVersion(value) {
  const match = String(value || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function normalizeVersion(value) {
  const parts = parseVersion(value);
  return parts ? parts.join('.') : '';
}

function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

function isNewerVersion(latest, current) {
  return compareVersions(latest, current) > 0;
}

function latestReleaseUrl(repo = UPDATE_REPO) {
  return `https://api.github.com/repos/${repo.owner}/${repo.repo}/releases/latest`;
}

function assetApiUrl(assetId, repo = UPDATE_REPO) {
  return `https://api.github.com/repos/${repo.owner}/${repo.repo}/releases/assets/${assetId}`;
}

function isLocalHost(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

function isAllowedUpdateUrl(value, { allowLocal = false } = {}) {
  let parsed;
  try {
    parsed = new URL(String(value || ''));
  } catch (_err) {
    return false;
  }
  if (allowLocal && parsed.protocol === 'http:' && isLocalHost(parsed.hostname)) return true;
  if (parsed.protocol !== 'https:') return false;
  if (GITHUB_HOSTS.has(parsed.hostname)) return true;
  return parsed.hostname.endsWith('.githubusercontent.com');
}

function selectAsset(assets, platform) {
  const list = Array.isArray(assets) ? assets : [];
  if (platform === 'win32') {
    return list.find((asset) => /^Alpha-Board-Setup-.+\.exe$/i.test(asset.name || ''))
      || list.find((asset) => /^Alpha-Board-Setup\.exe$/i.test(asset.name || ''))
      || null;
  }
  if (platform === 'linux') {
    return list.find((asset) => /^Alpha-Board-.+\.x86_64\.rpm$/i.test(asset.name || ''))
      || list.find((asset) => /\.rpm$/i.test(asset.name || ''))
      || null;
  }
  if (platform === 'android' || platform === 'tablet') {
    return list.find((asset) => /^Alpha-Board-Tablet-.+\.apk$/i.test(asset.name || ''))
      || null;
  }
  return null;
}

function digestFromAsset(asset) {
  const digest = String((asset && asset.digest) || '');
  const match = digest.match(/^sha256:([a-f0-9]{64})$/i);
  return match ? match[1].toLowerCase() : '';
}

function shaFromBody(body, assetName) {
  const text = String(body || '');
  if (assetName) {
    const named = new RegExp(`${escapeRegExp(assetName)}[\\s\\S]{0,180}?SHA-256:\\s*\`?([a-f0-9]{64})\`?`, 'i');
    const namedMatch = text.match(named);
    if (namedMatch) return namedMatch[1].toLowerCase();
  }
  const hashes = [...text.matchAll(/SHA-256:\s*`?([a-f0-9]{64})`?/gi)].map((match) => match[1].toLowerCase());
  return hashes.length === 1 ? hashes[0] : '';
}

function expectedSha256(asset, body) {
  return digestFromAsset(asset) || shaFromBody(body, asset && asset.name);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function summarizeRelease(release, platform) {
  const asset = selectAsset(release && release.assets, platform);
  const version = normalizeVersion(release && (release.tag_name || release.name));
  return {
    version,
    tag: release && release.tag_name ? String(release.tag_name) : '',
    name: release && release.name ? String(release.name) : '',
    notes: release && release.body ? String(release.body) : '',
    htmlUrl: release && release.html_url ? String(release.html_url) : '',
    asset: asset
      ? {
          id: asset.id,
          name: asset.name,
          size: asset.size || 0,
          browserDownloadUrl: asset.browser_download_url || '',
          apiUrl: asset.url || (asset.id ? assetApiUrl(asset.id) : ''),
          sha256: expectedSha256(asset, release && release.body),
        }
      : null,
  };
}

function installPlan({ platform, packaged, filePath }) {
  if (!filePath) return { action: 'none', reason: 'No update file is ready.' };
  if (!packaged) {
    return {
      action: 'manual',
      reason: 'This copy is running from source. Install the downloaded package to update.',
    };
  }
  if (platform === 'win32') {
    return {
      action: 'spawn',
      command: filePath,
      args: ['/S', '--updated', '--force-run'],
      relaunch: false,
    };
  }
  if (platform === 'linux') {
    return {
      action: 'spawn',
      command: 'pkexec',
      args: ['dnf', 'install', '-y', filePath],
      relaunch: true,
    };
  }
  return { action: 'manual', reason: 'Open the downloaded package to install this update.' };
}

function accessError(status, hasToken) {
  if (status === 401 || status === 403) {
    return 'GitHub rejected the update check. Save a GitHub token with read access to nevhub/alpha-board.';
  }
  if (status === 404) {
    return hasToken
      ? 'GitHub could not find a release in nevhub/alpha-board with this token.'
      : 'nevhub/alpha-board is private, so Alpha Board needs a GitHub token with read access to check for updates.';
  }
  return `GitHub update check failed (${status}).`;
}

module.exports = {
  UPDATE_REPO,
  parseVersion,
  normalizeVersion,
  compareVersions,
  isNewerVersion,
  latestReleaseUrl,
  assetApiUrl,
  isAllowedUpdateUrl,
  selectAsset,
  digestFromAsset,
  shaFromBody,
  expectedSha256,
  summarizeRelease,
  installPlan,
  accessError,
};
