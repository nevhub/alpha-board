package com.alphaboard.tablet;

import java.net.URI;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

final class TabletUpdateFeed {
    static final String LATEST_RELEASE_URL =
        "https://api.github.com/repos/nevhub/alpha-board/releases/latest";
    static final String REPO = "nevhub/alpha-board";
    private static final Pattern VERSION = Pattern.compile("^v?(\\d+)\\.(\\d+)\\.(\\d+)", Pattern.CASE_INSENSITIVE);
    private static final Pattern TABLET_APK = Pattern.compile("^Alpha-Board-Tablet-.+\\.apk$", Pattern.CASE_INSENSITIVE);
    private static final Pattern DIGEST = Pattern.compile("^sha256:([a-f0-9]{64})$", Pattern.CASE_INSENSITIVE);
    private static final Pattern SHA_LINE = Pattern.compile("SHA-256:\\s*`?([a-f0-9]{64})`?", Pattern.CASE_INSENSITIVE);

    private TabletUpdateFeed() {}

    static int[] parseVersion(String value) {
        if (value == null) return null;
        Matcher match = VERSION.matcher(value.trim());
        if (!match.find()) return null;
        return new int[] {
            Integer.parseInt(match.group(1)),
            Integer.parseInt(match.group(2)),
            Integer.parseInt(match.group(3)),
        };
    }

    static String normalizeVersion(String value) {
        int[] parts = parseVersion(value);
        if (parts == null) return "";
        return parts[0] + "." + parts[1] + "." + parts[2];
    }

    static int compareVersions(String left, String right) {
        int[] a = parseVersion(left);
        int[] b = parseVersion(right);
        if (a == null || b == null) return 0;
        for (int i = 0; i < 3; i += 1) {
            if (a[i] != b[i]) return a[i] > b[i] ? 1 : -1;
        }
        return 0;
    }

    static boolean isNewerVersion(String latest, String current) {
        return compareVersions(latest, current) > 0;
    }

    static boolean isAllowedUpdateUrl(String value) {
        if (value == null || value.isEmpty()) return false;
        try {
            URI parsed = URI.create(value);
            if (!"https".equalsIgnoreCase(parsed.getScheme())) return false;
            String host = parsed.getHost();
            if (host == null) return false;
            host = host.toLowerCase(Locale.US);
            if (host.equals("github.com")
                || host.equals("api.github.com")
                || host.equals("objects.githubusercontent.com")
                || host.equals("release-assets.githubusercontent.com")) {
                return true;
            }
            return host.endsWith(".githubusercontent.com");
        } catch (IllegalArgumentException err) {
            return false;
        }
    }

    static JSONObject selectTabletAsset(JSONArray assets) {
        if (assets == null) return null;
        for (int i = 0; i < assets.length(); i += 1) {
            JSONObject asset = assets.optJSONObject(i);
            if (asset == null) continue;
            String name = asset.optString("name", "");
            if (TABLET_APK.matcher(name).matches()) return asset;
        }
        return null;
    }

    static String digestFromAsset(JSONObject asset) {
        if (asset == null) return "";
        Matcher match = DIGEST.matcher(asset.optString("digest", ""));
        return match.matches() ? match.group(1).toLowerCase(Locale.US) : "";
    }

    static String shaFromBody(String body, String assetName) {
        String text = body == null ? "" : body;
        if (assetName != null && !assetName.isEmpty()) {
            Pattern named = Pattern.compile(
                Pattern.quote(assetName) + "[\\s\\S]{0,180}?SHA-256:\\s*`?([a-f0-9]{64})`?",
                Pattern.CASE_INSENSITIVE
            );
            Matcher namedMatch = named.matcher(text);
            if (namedMatch.find()) return namedMatch.group(1).toLowerCase(Locale.US);
        }
        Matcher matcher = SHA_LINE.matcher(text);
        String found = "";
        int count = 0;
        while (matcher.find()) {
            found = matcher.group(1).toLowerCase(Locale.US);
            count += 1;
        }
        return count == 1 ? found : "";
    }

    static String expectedSha256(JSONObject asset, String body) {
        String digest = digestFromAsset(asset);
        if (!digest.isEmpty()) return digest;
        return shaFromBody(body, asset == null ? "" : asset.optString("name", ""));
    }

    static String accessError(int status) {
        if (status == 401 || status == 403) {
            return "GitHub rejected the tablet update check.";
        }
        if (status == 404) {
            return "GitHub could not find a release in nevhub/alpha-board.";
        }
        return "GitHub update check failed (" + status + ").";
    }
}
