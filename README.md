# Reso Yuri

**A per-game resolution manager for Android.**

Reso lets you customize the resolution of individual games through a built-in WebUI. Choose a game, adjust its resolution, and apply the changes without manually editing configuration files.

Reso is a fork of [Custom Game Resolutions Android](https://github.com/sazwinters/Custom-Game-Resolutions-Android), maintained and further developed by **KERVIII**.

## Features

- **Per-game resolution control** – Apply resolution changes to selected games instead of changing the global Android display resolution.
- **Downscale** – Lower a game's rendering resolution to reduce its rendering workload.
- **Upscale** – Experimental resolution adjustment mode. Compatibility and results may vary depending on the game and Android ROM.
- **Built-in WebUI** – Manage game resolutions through a web-based interface without manually editing configuration files.
- **App detection** – Detect installed applications, including supported system apps and applications without launcher icons.
- **Settings management** – Configure available options through the WebUI.
- **Responsive interface** – A mobile-friendly interface designed for easier navigation and adjustment.

## How It Works

Reso applies resolution settings to individual games using its resolution management system.

It does not intentionally change your phone's global Android display resolution.

The available results depend on the game, Android version, ROM behavior, and compatibility with the selected resolution mode.

## Requirements

- Android device
- Root access
- A supported root environment
- A compatible game

## Installation

1. Download the latest Reso release.
2. Open your root manager.
3. Install the Reso ZIP module.
4. Reboot if required by the installation instructions.
5. Open Reso and access its built-in WebUI.
6. Select a game and configure its resolution.

Always read the release notes before installing an update.

## Resolution Modes

### Downscale

Downscale lowers the selected game's rendering resolution. This can reduce GPU workload, although actual performance and battery improvements depend on the game and device.

### Upscale

Upscale is an experimental mode. Its behavior depends on game compatibility and ROM implementation. Results are not guaranteed across all devices.

## Compatibility

Reso is designed for Android devices, but not every game or ROM handles resolution changes in the same way.

Some applications may ignore the configured resolution or produce unexpected results. Compatibility should be evaluated on the target device.

## Updates

You can find the latest version, release notes, and downloadable ZIP packages here:

- [GitHub Releases](https://github.com/KERVIII/Reso/releases)
- [Update Information](https://raw.githubusercontent.com/KERVIII/Reso/main/update.json)
- [Changelog](https://raw.githubusercontent.com/KERVIII/Reso/main/changelog.md)

## Credits

- **Original project:** [Custom Game Resolutions Android](https://github.com/sazwinters/Custom-Game-Resolutions-Android)
- **Original developer:** [sazwinters](https://github.com/sazwinters)
- **Fork and maintainer:** [KERVIII](https://github.com/KERVIII)

Reso Yuri is independently maintained as a fork of the original project. Please refer to the original repository for its original development and licensing information.

## Disclaimer

Reso is provided as-is. Resolution changes may behave differently depending on your device, Android ROM, and selected game.

Use experimental features at your own discretion. The developer is not responsible for unexpected behavior, game incompatibility, or issues caused by unsupported configurations.

---

**Reso Yuri**  
Maintained by [KERVIII](https://github.com/KERVIII)
