# SkipCue — Auto Ad Skip Button

A small, privacy-friendly browser extension that activates YouTube's own **Skip Ad** button as soon as it becomes available.

The extension does not block ad requests and does not skip ads that YouTube marks as unskippable. It runs locally, stores only its on/off setting and skip counter, and sends no data anywhere.

> This is an independent project and is not affiliated with, authorized by, endorsed by, or sponsored by YouTube or Google.

## Features

- Automatically activates the visible Skip Ad button.
- Includes a clear on/off switch.
- Keeps a local count of completed skips.
- Supports English and Russian.
- Uses no analytics, telemetry, remote code, or external network requests.
- Requests access only to YouTube pages and local extension storage.

## Install for development

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Select **Load unpacked**.
4. Choose this folder, which contains `manifest.json`.
5. Refresh open YouTube tabs.

## How it works

The content script watches the YouTube player for known versions of the official skip control. It acts only after that control is visible and enabled. If YouTube reuses the same control for an advertising end card, the extension can activate that visible skip control again with a limited retry count.

## Local data

The extension stores these values using `chrome.storage.local`:

- whether automatic skipping is enabled;
- total successful skip actions.

The data never leaves the browser. See [PRIVACY.md](PRIVACY.md).

## Maintenance

YouTube can change its player markup without notice. If skipping stops working, open an issue with the browser version, extension version, interface language, and the visible text on the skip button. Do not include account information or browsing history.

## Release package

The Chrome Web Store ZIP must contain `manifest.json` at the archive root. Build and validation instructions are in [publication/PUBLISH_CHECKLIST.md](publication/PUBLISH_CHECKLIST.md).

## License

MIT. See [LICENSE](LICENSE).
