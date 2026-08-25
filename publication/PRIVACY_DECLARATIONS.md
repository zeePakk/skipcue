# Chrome Web Store privacy declarations

Use these answers in the **Privacy practices** tab. Re-check them if the code changes.

## Single purpose

Automatically activate YouTube's official Skip Ad control after YouTube makes that control visible and available to the user.

## Data usage disclosures

- Personally identifiable information: **No**
- Health information: **No**
- Financial and payment information: **No**
- Authentication information: **No**
- Personal communications: **No**
- Location: **No**
- Web history: **No collection or transmission**
- User activity: **A total count of the extension's own skip actions is stored locally; it is never transmitted**
- Website content: **The YouTube player DOM is processed ephemerally and locally only to locate the Skip Ad control; it is not stored or transmitted**

## Certifications

- Data is not sold to third parties.
- Data is not used or transferred for purposes unrelated to the extension's single purpose.
- Data is not used or transferred to determine creditworthiness or for lending purposes.
- No remote code is used.
- No analytics, telemetry, advertising, or tracking is used.

## Locally stored functional values

- `enabled`: user preference for active or paused state.
- `totalSkips`: local counter.

These values remain in `chrome.storage.local` and are never transmitted.
