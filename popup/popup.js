(() => {
  "use strict";

  const enabledInput = document.querySelector("#enabled");
  const statusPill = document.querySelector("#status-pill");
  const statusLabel = document.querySelector("#status-label");
  const totalSkips = document.querySelector("#total-skips");
  const version = document.querySelector("#version");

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
    renderEnabled(state.enabled !== false);
    totalSkips.textContent = new Intl.NumberFormat(document.documentElement.lang).format(
      Number(state.totalSkips || 0)
    );
  }

  localize();
  version.textContent = `v${chrome.runtime.getManifest().version}`;

  chrome.storage.local.get({ enabled: true, totalSkips: 0 }, renderState);

  enabledInput.addEventListener("change", () => {
    const isEnabled = enabledInput.checked;
    renderEnabled(isEnabled);
    chrome.storage.local.set({ enabled: isEnabled });
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    if (changes.enabled) renderEnabled(changes.enabled.newValue !== false);
    if (changes.totalSkips) totalSkips.textContent = String(changes.totalSkips.newValue || 0);
  });
})();
