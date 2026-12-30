# Alpha Board

Unofficial Star Citizen Alpha 5.0 companion for Windows and Fedora Linux. Alpha Board connects to the official Game Telemetry service and combines combat/survival voice callouts with an automatic aUEC and contract tracker.

This project is independent and is not endorsed by Roberts Space Industries or Cloud Imperium Games. Telemetry `.proto` schemas are copied from the [Star Citizen SDK](https://github.com/cig-oss/starcitizen-sdk) and remain under the Star Citizen Developer Terms in `licenses/`.

## Features

- Connects to `GameTelemetryService` on `127.0.0.1:2942` with `authorization: Bearer <passphrase>`. Settings stores the passphrase copied from game Options. Alpha Board auto-connects when a passphrase is saved, the header Connect button uses that saved passphrase, and it keeps reconnecting.
- Controls page for every listed Alpha 5.0 non-combat telemetry action. Player, voice, and emotes stay in their own groups, and ship controls sit under Ship controls. Each ship function has one toggle. A green LED means telemetry reports on, a red LED means off, and a gray LED means the current state is unknown. Customize ship controls to show, hide, and reorder them by dragging or by picking from a list, then reset to the default order. Docking sits with ATC and landing, not with ready and quantum. VTOL and Transform share one row. The layout is saved locally and used on the tablet companion. The page uses the live game list when connected and the official snapshot when disconnected. Holdable actions are held, up to the API 10 second limit. Each press is player-initiated.
- Compact flight view that can stay on top, with shields, weak face, hull, hydrogen, quantum fuel, quantum ETA, oxygen, location, CrimeStat, and the current warning
- Minimize hides the main window to the system tray on Windows, and on Fedora when a tray is available. Telemetry and the tablet companion keep running. Click the tray icon or choose Show Alpha Board to restore the window, or Quit Alpha Board to exit. Opening Alpha Board again also restores a hidden or minimized window. Closing the window still quits. GNOME on Fedora has no tray by default, so minimize stays a normal minimize and the window remains reachable from Activities.
- Configurable TTS and chime callouts for shields, hull, hydrogen, quantum fuel, quantum arrival, countermeasures, annunciators, jurisdiction, CrimeStat, vitals, downed, death, and contract time. Speech queues so a new warning does not cut off the previous line. A voice picker is on the Callouts page.
- Ship Health page for overall and per-face shields, hull health from VehicleState.health (0.0-1.0), and system power/annunciator status. A stylized ship diagram shows the current ship name and Front, Back, Left, and Right shield face levels. Component health percent is not in the telemetry API.
- Ship MFD page with a glass-cockpit primary flight display: moving airspeed and altitude tapes, a vertical-speed scale, a heading indicator with fixed compass labels, and a fuel/shields/hull strip from Game Telemetry. Altitude uses sea-level altitude when present, otherwise radar altitude. The tablet Ship MFD view shows the same display from the PC snapshot.
- Live aUEC balance, session net, aUEC/hour, tracked contract revisions, ledger, and payout breakdowns
- Contract accept callout and panel lines for where you accepted the contract and any place named in the objective. The telemetry feed has no separate contract destination field.
- Hud system map drawn like the in-game starmap, with planets, moons, belts, Lagrange points, jump points, and every surveyed station at their system positions. Pyro also plots every quantum-marked station, asteroid base, and outpost. Search finds locations without listing every place. Matches are marked on the map in magenta, and picking a match fills that place in as the selected location.
- Harvestables page lists plants and other harvestables for Stanton, Pyro, and Nyx, plus fauna and loot from ChrisGBG's Fauna Sheet where that sheet gives a Stanton, Pyro, or Nyx location. Search finds an entry by name, system, or place, including Pouchweed near Nam on Nyx I.
- Star Map page with a large system view, your current location, and buttons to switch between Stanton, Pyro, and Nyx. Follow me keeps the map on the system you are in. Search finds locations without listing every place. Matches are marked on the map in magenta, and picking a match fills that place in as the selected location. The YOU marker sits on the named station, city, moon, planet, Lagrange point, or jump point from telemetry. While you are seated and flying, the game often reports only the star system, so the map keeps the last named place. During quantum travel it moves the YOU marker from that departure point to the destination using the remaining distance.
- Trade routes stay off the main tabs. Game Telemetry does not provide commodity prices or trade routes, so Settings notes that this stays empty until the game sends prices.
- Built-in demo simulator so callouts, tracking, and listed telemetry controls can be tested without the game. It is a test feature under Settings, opened from the cog next to Disconnect.
- Local session history in the app data folder, with CSV export
- Auto-update from the latest GitHub release on `nevhub/alpha-board`. On startup the app checks that repo, downloads the Windows installer or Fedora RPM when a newer version is published, and asks before installing. While the repo is private, save a GitHub token with read access in Settings.

## Enable telemetry in Star Citizen

1. Open **Options > Comms, FOIP, VR & Head Tracking**.
2. Set **Game Telemetry** to **Yes**.
3. Copy **Game Telemetry Passphrase** into Alpha Board Settings and save.

## Pixel Tablet

Star Citizen and Game Telemetry stay on the game PC. The Pixel Tablet is a second-screen client. It does not connect to `127.0.0.1:2942` and it does not receive the game passphrase.

1. On the PC, start Alpha Board, connect to the game or Demo simulator, then turn on **Tablet companion** in Settings.
2. Read the pairing code and the tablet address.
3. Install `Alpha-Board-Tablet-<version>.apk` on the Pixel Tablet, or open the tablet address in Chrome.
4. Enter the PC address and pairing code. Harvestables and the star-map catalog work on the tablet without the PC. Live Hud, Controls, Ship Health, Ship MFD, and maps need the paired link.

On the tablet Star Map, pinch to zoom, drag to pan, and use +, −, and Reset. While the tablet app is open, the screen stays on. Settings has **Allow the screen to dim** for the tablet app only. That option does not change the PC app or the tablet’s system display timeout.

The installed APK shows its own version in the header and in Settings. On startup it checks `https://github.com/nevhub/alpha-board/releases/latest` for a newer `Alpha-Board-Tablet-<version>.apk`. If that release is newer, the tablet downloads the APK, checks SHA-256 when the release publishes one, and asks before Android installs it. A sideloaded app cannot install silently. Allow installs from Alpha Board when Android asks, then confirm the install screen.

Opening the tablet address in Chrome is a different path: after the PC updates, a refresh loads the new page from the PC. That Chrome page does not replace the installed APK.

## Tablet APK signing

Every later tablet APK must be signed with the same key. Android will not install an update over a copy that was signed with a different certificate.

The private keystore is not in this repository. Release builds read:

- Keystore file: `$HOME/.config/alpha-board/tablet-release.keystore`, unless `ALPHA_BOARD_TABLET_KEYSTORE` points at another file
- Alias: `alphaboard`, unless `ALPHA_BOARD_TABLET_KEY_ALIAS` is set
- Store password: `ALPHA_BOARD_TABLET_STOREPASS`
- Key password: `ALPHA_BOARD_TABLET_KEYPASS`, or the store password when that variable is unset

Create the keystore once, back it up, and reuse it for every later `npm run dist:tablet` release build. The build script does not generate a new key when the file is missing.

The published 1.0.25 and 1.0.26 APKs were signed with different keys. An in-app update cannot replace those installs. Uninstall the old APK, then install a build signed with the stable key. Uninstalling clears the tablet pairing stored in the app.

## Develop

```bash
npm install
npm test
npm start
```

## Windows installer

On Linux with Wine:

```bash
npm run dist
```

The NSIS installer is written to `dist/Alpha-Board-Setup.exe`. Uninstall it from Windows Settings > Apps.

## Fedora package

```bash
npm run dist:linux
```

The RPM is written to `dist/Alpha-Board-<version>.x86_64.rpm`.

Install:

```bash
sudo dnf install ./Alpha-Board-<version>.x86_64.rpm
```

Uninstall:

```bash
sudo dnf remove alpha-board
```

Voice callouts use the system speech service. On Fedora that is `speech-dispatcher` with `espeak-ng`. Session history stays in `~/.config/Alpha Board` after uninstall.

## Updates

Alpha Board 1.0.13 and later check `https://github.com/nevhub/alpha-board/releases/latest` on startup. A newer Windows release downloads `Alpha-Board-Setup-<version>.exe`. A newer Fedora release downloads `Alpha-Board-<version>.x86_64.rpm`. The download is accepted only when its SHA-256 matches the GitHub release. Install and restart is confirmed in the app.

A tablet APK that includes the updater checks the same latest release for `Alpha-Board-Tablet-<version>.apk`. See Pixel Tablet and Tablet APK signing above.

Builds before 1.0.13 do not include the updater, so install 1.0.13 once by hand. After that, later releases can be pulled from the repo.

`nevhub/alpha-board` is private. In Settings, save a GitHub personal access token that can read that repository. The token stays in the local app data folder. If the repository is made public, the token is no longer required.
