# SkipCue Native

SkipCue is a personal Chrome extension that activates YouTube’s visible Skip Ad button. Version 3.0.2 includes the English and Russian popup and runs on desktop and mobile YouTube pages in Chromium browsers.

## Load the extension

1. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**.
2. Select the directory containing `manifest.json`. If an older SkipCue installation is active, disable it before enabling this one.
3. Refresh the YouTube tab and turn on automatic skipping in the popup. A fresh installation starts paused.

## How it works

The content script detects an available Skip Ad button. The service worker checks the selected tab, document and button again, delivers a browser click through `chrome.debugger`, and detaches. The counter records delivered clicks. Canceling Chrome’s debugging notice pauses the extension.

Chrome grants a broad debugger permission. SkipCue uses it briefly on the selected, visible YouTube tab. The on/off preference and click count stay in local storage. See the [privacy policy](PRIVACY.md) and [build notes](README.txt).

## Tests

Run `node tests/bridge-tests.mjs` for the bridge unit tests. The browser suites use Node.js, Playwright and its Chromium build. Install them locally with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`, then run:

```sh
node tests/browser-tests.mjs
node tests/installed-extension-test.mjs
node tests/lifecycle-tests.mjs
node tests/navigation-tests.mjs
node tests/popup-tests.mjs
```

The native tests use isolated local fixtures. The earlier Chrome Web Store materials in `publication/`, `store-assets/` and the HTML test harnesses describe the 2.x extension.

[MIT license](LICENSE).
