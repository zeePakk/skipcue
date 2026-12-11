# Privacy Policy

Last updated: December 11, 2026

SkipCue is designed to work entirely on the user's device.

## Data collection

The extension does not collect, transmit, sell, share, or use personal data, browsing history, video history, account information, cookies, authentication data, or page content.

The extension does not use analytics, telemetry, advertising, tracking pixels, or remote code. It makes no requests to developer-controlled servers or third parties.

## Data stored locally

The extension stores only the following functional settings in `chrome.storage.local`:

- whether automatic skipping is enabled;
- the total number of delivered browser clicks in SkipCue Native (the 2.x extension counts skip actions).

This information remains in the user's browser profile and is not available to the developer. Users can remove it by uninstalling the extension or clearing the extension's local data.

## Website access

The extension runs only on `www.youtube.com` and `m.youtube.com`. It reads the visible state of the YouTube video player solely to detect and activate the official Skip Ad control when that control becomes available.

## Native build permissions

SkipCue Native 3.0.2 uses `chrome.debugger` to confirm the document and click the visible control. Chrome grants broad debugger access. This implementation attaches briefly to a selected, visible YouTube tab and detaches after each request. Tab and player state, including the current URL and the control’s position, are read transiently. See the [native build privacy details](PRIVACY.txt).

## Changes

If this policy changes, the updated policy and extension listing will describe the new behavior before it is introduced.

## Contact

For privacy questions, use the issue tracker or support contact published with the extension's source repository and Chrome Web Store listing.
