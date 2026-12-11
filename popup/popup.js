(() => {
  "use strict";

  const enabledInput = document.querySelector("#enabled");
  const statusPill = document.querySelector("#status-pill");
  const statusLabel = document.querySelector("#status-label");
  const totalSkips = document.querySelector("#total-skips");
  const version = document.querySelector("#version");
  const pageStatus = document.querySelector("#page-status-text");

  function message(name, fallback) {
    return chrome.i18n.getMessage(name) || fallback;
  }

  function localize() {
    document.documentElement.lang = message("locale", "en");
    document.title = message("extensionName", "SkipCue — Auto Ad Skip Button");

    for (const element of document.querySelectorAll("[data-i18n]")) {
      const translated = chrome.i18n.getMessage(element.dataset.i18n);
      if (translated) element.textContent = translated;
    }

    enabledInput.setAttribute("aria-label", message("popupToggleLabel", "Enable automatic skipping"));
  }

  function renderEnabled(isEnabled) {
    enabledInput.checked = isEnabled;
    statusLabel.textContent = isEnabled
      ? message("popupActive", "Active")
      : message("popupPaused", "Paused");
    statusPill.classList.toggle("is-paused", !isEnabled);
    document.body.classList.toggle("is-paused", !isEnabled);
  }

  function renderState(state) {
    renderEnabled(state.enabled === true);
    totalSkips.textContent = new Intl.NumberFormat(document.documentElement.lang).format(
      Number(state.totalNativeClicks || 0)
    );
  }

  localize();
  version.textContent = `v${chrome.runtime.getManifest().version}`;

  chrome.storage.local.get({ enabled: false, totalNativeClicks: 0 }, renderState);

  enabledInput.addEventListener("change", () => {
    const isEnabled = enabledInput.checked;
    renderEnabled(isEnabled);
    chrome.storage.local.set({ enabled: isEnabled });
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.enabled) renderEnabled(changes.enabled.newValue !== false);
    if (changes.totalNativeClicks) totalSkips.textContent = String(changes.totalNativeClicks.newValue || 0);
  });

  const statusMessages = {
    settling: ["popupSettling", "Skip button found — preparing the click"],
    "inactive-tab": ["popupInactiveTab", "Another tab is selected in this window"],
    minimized: ["popupMinimized", "The video window is minimized"],
    "page-loading": ["popupPageLoading", "Waiting for the page to finish loading"],
    "page-changed": ["popupPageChanged", "The page changed — checking the new video"],
    "stale-control": ["popupStaleControl", "The button changed — checking it again"],
    "discarded-tab": ["popupDiscardedTab", "Chrome unloaded this tab — reload it"],
    "not-youtube": ["popupNotYouTube", "The selected page is no longer YouTube"],
    "verification-timeout": ["popupVerificationTimeout", "The page did not respond to the button check"],
    "script-unavailable": ["popupScriptUnavailable", "The page connection was lost — refresh YouTube"],
    "version-mismatch": ["popupVersionMismatch", "Reload the extension, then refresh YouTube"],
    retrying: ["popupRetrying", "Temporary input failure — retrying shortly"],
    "native-sending": ["popupNativeSending", "Sending a browser input event"],
    "debugger-unavailable": ["popupDebuggerUnavailable", "Chrome input is unavailable. Close DevTools, then switch this extension off and on."],
    "native-error": ["popupNativeError", "Browser input failed. Automatic attempts have stopped."],
    blocked: ["popupBlocked", "YouTube blocked playback. Automatic input has been turned off."],
    loading: ["popupChecking", "Checking…"],
    checking: ["popupChecking", "Checking…"],
    paused: ["popupDiagnosticPaused", "Automatic skipping is off"],
    navigating: ["popupNavigating", "Waiting for the video page"],
    background: ["popupBackground", "Open the video tab to skip"],
    "no-player": ["popupNoPlayer", "Video player not found yet"],
    "no-ad": ["popupNoAd", "No active ad detected"],
    "click-sent": ["popupClickSent", "Click sent — waiting for the ad to end"],
    ignored: ["popupIgnored", "The ad is still playing after the clicks"],
    "storage-error": ["popupStorageError", "Settings error — reload the extension"],
    refresh: ["popupRefresh", "Open YouTube and refresh the tab"],
    waiting: ["popupWaiting", "Waiting for the Skip button"],
    hidden: ["popupHidden", "Skip button is hidden"],
    covered: ["popupCovered", "Another element covers the Skip button"],
    disabled: ["popupDisabled", "Skip button is not enabled yet"],
    offscreen: ["popupOffscreen", "Skip button is outside the visible area"],
    "pointer-disabled": ["popupPointerDisabled", "Skip button cannot receive clicks yet"],
    countdown: ["popupCountdown", "Waiting for the countdown"]
  };

  function refreshPageStatus() {
    if (!pageStatus || !chrome.tabs) return;
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
      if (chrome.runtime.lastError || !tabs[0]?.id) {
        pageStatus.textContent = message(...statusMessages.refresh);
        return;
      }
      chrome.tabs.sendMessage(tabs[0].id, { type: "skipcue:status" }, response => {
        const failed = Boolean(chrome.runtime.lastError);
        let key = failed || !response ? "refresh" : response.status;
        if (!failed && response?.version && response.version !== chrome.runtime.getManifest().version) key = "version-mismatch";
        if (key === "waiting" && statusMessages[response.reason]) key = response.reason;
        pageStatus.textContent = message(...(statusMessages[key] || statusMessages.waiting));
      });
    });
  }

  refreshPageStatus();
  window.setInterval(refreshPageStatus, 750);
})();
