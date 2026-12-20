# Alpha Board

Unofficial Star Citizen Alpha 5.0 companion for Windows and Fedora Linux. Alpha Board connects to the official Game Telemetry service and combines combat/survival voice callouts with an automatic aUEC and contract tracker.

This project is independent and is not endorsed by Roberts Space Industries or Cloud Imperium Games. Telemetry `.proto` schemas are copied from the [Star Citizen SDK](https://github.com/cig-oss/starcitizen-sdk) and remain under the Star Citizen Developer Terms in `licenses/`.

## Features

- Connects to `GameTelemetryService` on `127.0.0.1:2942` with `authorization: Bearer <passphrase>`
- Configurable TTS and chime callouts for shields, countermeasures, annunciators, jurisdiction, CrimeStat, vitals, downed, and death
- Live aUEC balance, session net, aUEC/hour, tracked contract revisions, ledger, and payout breakdowns
- Contract accept callout and panel lines for where you accepted the contract and any place named in the objective. The telemetry feed has no separate contract destination field.
- Live Cockpit system map drawn like the in-game starmap, with planets, moons, belts, Lagrange points, jump points, and every surveyed station at their system positions. The location list still holds every named place in Stanton, Pyro, and Nyx.
- Star Map page with a large system view, your current location, and buttons to switch between Stanton, Pyro, and Nyx. Follow me keeps the map on the system you are in. The YOU marker sits on the named station, city, moon, or planet from telemetry. While you are seated and flying, the game often reports only the star system, so the map keeps the last named place. During quantum travel it moves the YOU marker from that departure point to the destination using the remaining distance.
- Built-in demo simulator so callouts and tracking can be tested without the game
- Local session history in the app data folder, with CSV export

## Enable telemetry in Star Citizen

1. Open **Options > Comms, FOIP, VR & Head Tracking**.
2. Set **Game Telemetry** to **Yes**.
3. Copy **Game Telemetry Passphrase** into Alpha Board.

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
