# Reso v2.4.0 audit

## Root causes
1. Zero apps (most likely cause, reproduced only in a host simulation): v2.3.2 redirected `pm`/`cmd` output to files in /data/adb/reso. These commands pass that descriptor to system_server, which SELinux normally denies for that location. stderr was discarded, so the reason was lost. Every other package query in the module already used a pipe.
2. Show all apps: the list was built only from `-3` packages plus system apps with launcher icons, so it depended on the failing scan and hid other packages.
3. Switch reverting (found by code reading): a bundle reply requested before a settings write could overwrite the new value while the write was still running.

## Changes
- bin/reso.sh: discovery block only. Order: full list, third-party filter, system filter if needed; each as cmd/pm with and without --user; then /data/system/packages.list (marked partial).
- webroot/app.js: scan states, Show all, settings race, labels (per-package retry), chunked rendering, pull-to-refresh.
- webroot/index.html, style.css: progress bar, skeleton, banner; old loading bar and spinning rescan icon removed.
- module.prop, customize.sh, CHANGELOG.md, AUDIT_REPORT.md: version and notes.

## Tests (host only)
- Backend, stubbed Android commands, sh and bash: 13 cases each, 26/26 pass (types, duplicates, no versioncode, no third-party apps, full/filtered query failures, total failure, error text with exit 0, file fallback, setting persistence). The v2.3.2 scan fails against the same stubs.
- WebUI, headless Chromium with a mock ksu bridge running the real backend: 15/15 pass. A 502-app run showed real label progress counts.
- sh -n and node --check pass. Backend code outside discovery is identical to v2.3.2.

## Not verified
- No physical device or root manager: detection, SELinux behavior, speed, icons, labels, touch feel, install/uninstall.
- Downscale/Upscale were not exercised; their backend code is unchanged.
- "Scan completed" covers packages and names; icons load lazily as rows scroll into view.
- packages.list has no user/system or per-Android-user information.

## Found, not changed
`has_game_svc` uses the exit code of `cmd game help`, which is normally non-zero on Android even when the service exists. That would explain "Game service: Missing" on Android 14 and force the compat fallback. Changing it changes how downscale is applied, so it needs a device check first.
