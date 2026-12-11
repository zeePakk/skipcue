# Changelog

## 3.0.2 — Native build

- Uses the Chrome input API to activate a visible Skip Ad button and records delivered clicks.
- Revalidates the current document after in-page navigation between videos.
- Keeps the selected video eligible in a visible, unfocused window and pauses input in a minimized window or background tab.

## 2.0.1 — 2026-08-25

- Re-clicks a visible Skip button when YouTube reuses it for an ad end card.
- Limits repeat attempts to avoid an endless click loop.
- Removed the video-seeking fallback that could trigger an advertiser end card.
- Removed the duplicate synthetic click event.

## 2.0.0 — 2026-08-25

- Added an on/off popup control.
- Added a local skip counter.
- Added English and Russian localization.
- Added current and legacy YouTube skip-button selectors.
- Added a fallback for cases where YouTube ignores a synthetic click.
- Added privacy, support, listing, and release documentation.
- Added a complete icon set and Chrome Web Store assets.

## 1.2.0 — 2026-08-25

- Added extension icons.

## 1.1.0 — 2026-08-25

- Added current YouTube skip-button variants and diagnostics.
- Added a guarded finish-ad fallback.

## 1.0.0 — 2026-08-25

- Initial local version.
