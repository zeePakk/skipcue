# Contributing

Contributions that improve reliability, accessibility, localization, or privacy are welcome.

Please keep the extension focused on one purpose: activating YouTube's own Skip Ad control after it becomes available. Do not add analytics, advertising, remote code, broad host permissions, or unrelated YouTube modifications.

Before submitting a change:

1. Validate every JSON file.
2. Run `node --check content.js` and `node --check popup/popup.js`.
3. Load the folder as an unpacked extension.
4. Test both enabled and paused states.
5. Confirm that unskippable ads are not modified.
