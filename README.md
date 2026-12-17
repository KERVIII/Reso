# Reso

Per-game rendering downscale for rooted Android, with a WebUI built into the module.
Fork of **Custom Game Resolutions** by **sazwinters** (https://github.com/sazwinters/Custom-Game-Resolutions-Android). Maintainer: **KERVIII**. Check the upstream repository for license terms; this fork keeps the original attribution and game tier data.

## Install
Flash the ZIP in Magisk, KernelSU or APatch, reboot, then open **Modules → Reso → WebUI** (KernelSU/APatch) or use a Magisk WebUI host such as WebUI X. No file editing and no package names to type.

## How it works
Reso uses Android's Game Mode interventions, per package only:
- `cmd game set --mode 2|3 --downscale <f> <pkg>` (Android 13+), verified with `cmd game list-configs`
- `device_config put game_overlay <pkg> ...` (the original v1 mechanism, kept for persistence and Android 12)
- `cmd game mode performance <pkg>` so the configured mode is the active one

It never runs `wm size` or `wm density`, and never touches global display state.

## Scales
Downscale: **0.90, 0.80, 0.70, 0.60, 0.50, 0.45, 0.40, 0.35, 0.30** (the factors Android defines).
Upscale (experimental): **1.11, 1.25, 1.43, 1.67, 2.00**, the inverses of DOWNSCALE_90/80/70/60/50.

## Upscale (experimental, not yet verified on a device)
Game Mode only defines downscale factors, so it cannot upscale. Reso instead tries the per-app compat framework: `am compat enable DOWNSCALE_xx <pkg>` plus `am compat enable DOWNSCALED_INVERSE <pkg>`, which inverts the compat scale so the app renders above native size and is scaled down to the screen. It only ever touches the selected package.
- The WebUI enables Upscale only if `dumpsys platform_compat` lists `DOWNSCALED_INVERSE` on your ROM. Otherwise it stays marked unavailable and the backend refuses it.
- Success is only reported when `dumpsys platform_compat` shows the override for that package. If it can't confirm, the UI says "written, not confirmed" and offers **System response** (raw output) so the ROM can be debugged.
- Restart the game after applying. Restore resets every compat id it touched.
- It uses `am compat`, not `wm size/density`, and never changes the global display.

## Limitations
- **Nothing here has been run on a physical device yet.** Backend and UI were tested in a sandbox with stubbed Android commands and in headless Chromium. Upscale in particular is unproven.
- Needs Android 12+ and a ROM that ships GameManagerService.
- Games can opt out of downscaling in their manifest and some ROMs ignore overlays.
- `cmd game list-configs` output differs between ROMs. Confirmation matches the number numerically (0.6 equals 0.60) in lines mentioning scaling, then falls back to `dumpsys game`.
- Custom wallpaper import needs a WebUI host that supports file pickers. Wallpapers are stored in the WebView's IndexedDB on the device only.

## Settings
Recommended tiers (original v1 behavior, default on), apply at boot, show all apps, detailed logging. Appearance: 7 accents, 9 wallpapers + custom import, fit/position/brightness/overlay, reduced effects. Appearance is saved in the WebView and mirrored to `/data/adb/reso/ui.conf`.

## Data and restore
State lives in `/data/adb/reso` (`games.conf` your choices, `owned.list` what Reso wrote, `settings.conf`, `reso.log`). Restore and uninstall revert only packages in `owned.list`. A reboot-time background cleanup runs once after uninstall, then exits. No daemon runs at any time.

## Backend commands (`bin/reso.sh`)
`info | bundle | scan | probe | pkgs all|user | state | diag <pkg> | ui-get | ui-set <prefs> | apply <pkg> downscale <f> | toggle <pkg> 0|1 | restore <pkg> | restore-all | set <key> 0|1 | boot | log [n] | clearlog`. Arguments are validated against strict patterns; output is one JSON line.
