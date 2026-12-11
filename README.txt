SkipCue Native 3.0.2 — experimental Chrome-input build

Purpose
Activate YouTube's visible, enabled Skip button through Chrome's input system.
The content script identifies the button; a Manifest V3 service worker briefly
attaches chrome.debugger, revalidates the same document and control, sends one
mouse press/release pair, and detaches. At most two clicks are attempted while
the same control stays available in the same observed media segment. A media
change/restart or a control unavailable for at least one second starts a fresh
budget, so a multi-ad pod does not stop after its second click. There is no
DOM .click fallback, video seeking, playback-speed change,
request blocking, warning removal, event trust spoofing, or remote code.

Permission and activation
This is a separate, initially disabled build. Installing it grants the required
debugger permission, which is broad enough to inspect and change pages. Chrome
cannot declare debugger as an optional permission. The code restricts its use
to the selected, visible YouTube tab in a non-minimized Chrome window, but that restriction is
implemented by this extension, not by a narrow debugger permission scope.
Chrome can display its debugging notice during input. Canceling that notice
turns automatic input off. An existing debugger/DevTools conflict is reported;
the extension does not detach another debugger.

This update uses the same permissions approved for 3.0.0. It is not published.
Review and approve debugger access before installing. Disable earlier SkipCue
versions. Load this folder unpacked, refresh YouTube, then explicitly enable
automatic skipping in its popup. Keep DevTools closed during normal operation.
The popup counter counts delivered browser clicks, not guaranteed completed ads.
If a YouTube blocking warning appears, automatic input turns off.

Validation
node tests/bridge-tests.mjs: origin, sender, document, visibility, timing, cleanup,
failure, cancellation and concurrency guards.
node tests/browser-tests.mjs: real CDP input against intercepted local fixtures
in an isolated Chrome process; Chrome extension API transport is mocked.
node tests/installed-extension-test.mjs: actual unpacked extension, service
worker, chrome.debugger and content script in an isolated Chromium profile.
The fixture rejects DOM clicks (isTrusted=false) and accepts browser input
(isTrusted=true). Its video properties are not modified.
node tests/popup-tests.mjs: localized status, initial disabled setting and layout.
node tests/lifecycle-tests.mjs: installed extension with multi-ad pods, cached
page restoration, URL fragments, visually hidden warnings, alternate players,
accessible-but-aria-hidden controls, and cancelled in-page navigation.
node tests/navigation-tests.mjs: actual installed extension on pushState and
replaceState routes, an unfocused visible window, minimized windows and other
selected tabs. The old build rejected a visible focused tab because sender.url
retained the document's original URL after an in-page video transition.

3.0.2 authenticates the original documentId, obtains its current URL in the
token-bound button verification, and compares that URL to the current tab and
frame before sending input. A changed original sender URL alone is not an
inactive tab. Navigation during an in-flight click still cancels that click.
Input can operate on a visible video window while another window has focus;
the extension never activates a window or moves the OS mouse pointer.
Popup statuses distinguish a hidden tab, another selected tab, a minimized
window, page loading, a changed page, and a changed or unavailable button.
The content script reports its own version to detect a partially applied update.

3.0.1 also restores the saved switch on pageshow, avoids an indefinite wait
when a navigation finish event is missing, reconstructs CDP frame URL fragments,
and makes one bounded retry after a transient input failure. Genuine visible
YouTube warnings and the user's explicit off setting still stop automatic input.

All website fixtures are served locally via request interception. These tests
do not exercise live YouTube or its detection system and do not use the user's
Chrome profile, accounts, cookies, or history. A successful trusted-input test
is not a promise that YouTube will accept this extension or clear a warning.

References
https://developer.chrome.com/docs/extensions/reference/api/debugger
https://developer.chrome.com/docs/extensions/reference/api/permissions
https://developer.mozilla.org/en-US/docs/Web/API/Event/isTrusted
