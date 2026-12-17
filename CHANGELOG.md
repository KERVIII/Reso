# Changelog

## v2.4.0
- Fixed zero apps detected: scan output is captured through pipes instead of files under /data/adb.
- Package Manager is now the only discovery source (launcher query removed). Show all apps includes system and launcher-less packages.
- Failed or partial scans are reported, keep the last good list and offer Retry. Exit codes and errors are recorded.
- Fixed a race that could make settings switches jump back.
- New skeleton rows, progress bar and pull-to-refresh.

## v2.3.2
### Final package-scan fallback correction
- Fixed a classification flaw in the v2.3.1 last-resort fallback: when both filtered `pm` queries fail, the plain package list is no longer falsely classified entirely as third-party/user apps.
- In that ambiguous fallback case, Reso now includes only installed launcher apps and known supported games. Non-launcher, unclassified packages are not inserted into the normal app list.
- Scan failure is now determined by whether Package Manager returned any valid package records, not by whether any user/launcher rows survived filtering. This avoids reporting a false Package Manager failure when packages exist but none are eligible for the app list.
- Added `installedSeen`, `launcherKept`, and fallback-mode fields to scan statistics so diagnostics distinguish discovered packages from displayed launcher apps.

- Host-side verification passed for six scanner scenarios, `all_apps` persistence in both states, frontend regression guards, shell/JavaScript syntax, and ZIP integrity. Physical-device verification remains pending.

## v2.3.1
### Show All Apps and package detection
- Fixed a stale-list rendering issue: the manager now invalidates its render cache when Show All Apps changes.
- Package scan change detection now includes each package's detected type, not only its package name and version code. This forces a redraw when a package changes between user-app and system-launcher classification.
- Enabling Show All Apps triggers one fresh package scan after the setting is saved, so the manager does not rely only on an old cached package list.
- Hardened package discovery with `pm` and `cmd package` fallbacks for ROMs that reject filtered or version-code package queries.
- If filtered package queries fail completely, Reso tries a plain installed-package listing rather than silently returning an empty list. If Package Manager still returns nothing, the WebUI now receives an explicit scan error instead of a false successful empty result.
- Added fallback and duplicate counts to scan diagnostics.

### Verification
- Host-side tests passed for normal user/system package classification, plain-list fallback, and persistence of the `all_apps` setting across separate backend runs.
- Physical-device verification is still required on the target ROM.

## v2.3
### Show All Apps: listing
- Show All Apps now lists third-party apps **and** system apps that have a launcher icon (e.g. Chrome, Notes), not only apps `pm list packages -3` returns. Detected games are always included.
- The scan retries without `--show-versioncode` on ROMs that reject it, logs what it found (`scan: user=… system_kept=… launcher_lines=… skipped=…`), and the empty state shows those counts with a Rescan button.
- Fixed: when the list had no games, the loading skeleton could stay on screen after the scan finished (the loading flag was still set when the final list was drawn).
- Fixed: the "Show all apps" button in the empty state *toggled* the setting, so tapping it while the setting was already on turned it off. It now only enables, and is not offered when the setting is on.
### Show All Apps: persistence
- Settings writes are idempotent (explicit 0/1, never "flip"), atomic (unique temp file + rename, with a lock), and verified by reading the value back. The backend replies with the stored settings and the UI adopts exactly that.
- The last known values are kept locally and shown the moment the WebUI opens, instead of defaults until root answers; the module file remains the source of truth.
- Stale replies can no longer overwrite newer state (sequence guard), and a failed or lost save resyncs the switch with what the module actually stored.
### No needless rescans
- Navigating pages, changing settings, applying or restoring now use a one-call state refresh. Packages are rescanned on open, with the Rescan button, or when returning to the WebUI after 30 s or more.

## v2.2
### App detection speed
- Cause (from code review; the 2-3 minute figure could not be reproduced off-device): every refresh ran `info`, which executed `dumpsys platform_compat` (huge dump), `dumpsys display`, `cmd game help` and the root-manager query again, then two separate `pm list packages` calls, one root call each. That repeated after every apply, toggle and app switch. App labels were then fetched on the UI thread in one synchronous batch.
- Now: static facts are cached per boot; the upscale probe runs once per boot in the background; the first screen needs one root call (`bundle`) and package discovery one call (`scan`, user and system queried in parallel), started together.
- The list paints from a local cache immediately (package + versionCode), then is only redrawn if packages were installed, removed or updated. Rescans never flicker or reset scrolling.
- App labels are cached per package and versionCode and fetched in chunks of 10 without blocking the UI.
- Real timing is shown under the Games title ("scanned in 1.2 s") and in Copy diagnostics. Loading shows a skeleton, a progress bar and a Rescan button; failures show an error with Retry.
- Per-row blur removed from the game list (many blurred rows are costly in WebView).
### Resolution picker
- Replaced the bottom action area with the Uiverse button (Restore / Apply), in a fixed footer so it is always reachable. Status messages sit above it.
- New vertical scale slider: drag down lowers the scale, up raises it, tap jumps to the nearest step. Pointer events with `touch-action: none` (no scroll conflict). Thumb, value, quick chips and the preview all share one value, and Apply uses it.
### Usability
- Android Back closes sheets; swipe down on the grab handle dismisses them; sheets keep their scroll and footer on small and landscape screens.
- Fixed pills and chips rendering as large white circles (class collision with the accent swatches).
- Header and nav are more opaque for readability over bright wallpapers. Root version text is shortened.
### Backend
- New commands: `bundle`, `scan`, `probe`. On ROMs without `cmd game` (e.g. your HyperOS build), downscale now falls back to the per-app compat change `DOWNSCALE_xx` and is verified through `dumpsys platform_compat`. Untested on devices.

## v2.1
### UI
- New layout: sticky glass header per page, floating nav (side rail in landscape), glass dialog for confirmations, skeleton/loading, error and empty states with retry.
- Resolution panel shows native vs render size, both overlaid, with real pixel counts.
- Tiered liquid glass on every surface: cards/rows (light blur), bars/nav/search/toasts (medium), sheets/dialogs (strong). Fallback for WebViews without backdrop-filter and a Reduced effects switch.
- Central appearance tokens: accent, glass tiers, blur, overlay, wallpaper brightness.
### Appearance
- Accents: Gray, Black, Red added; Ice, Mint, Amber, Rose kept. Black uses a white edge and glyph so active states stay visible on AMOLED.
- Nine supplied wallpapers with thumbnails, selected state, default restore; custom import (JPG/PNG/WEBP, 25 MB limit, downscaled to 1600 px, stored on-device); fit, position, brightness, overlay.
- Prefs persist in WebView storage and in the module (`ui.conf`); the module copy restores them if the WebView is cleared.
### Stability
- All writes go through one queue; refreshes are coalesced; backend calls time out instead of hanging.
- Event handling is delegated (no per-row handlers, no duplicate firing); lazy app icons via IntersectionObserver.
- Failed applies roll back the saved choice, so the UI never shows a setting that wasn't applied.
- Uncaught errors and rejected promises are surfaced and included in Copy diagnostics.
- Backend no longer needs `awk`.
### Upscale
- Investigated: Game Mode has no upscale. Added an experimental per-app path via compat changes, gated by a runtime probe and verified through `dumpsys platform_compat`. Untested on devices.
### Confirmation
- Verification now compares numbers (0.6 equals 0.60) and falls back to `dumpsys game`. Added "System response" diagnostics.
