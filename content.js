(() => {
  "use strict";

  const VERSION = "2.0.1";
  const CLICK_COOLDOWN_MS = 650;
  const MAX_CLICK_ATTEMPTS_PER_BUTTON = 3;
  const SKIP_BUTTON_SELECTORS = [
    ".html5-video-player .ytp-skip-ad-button-modern",
    ".html5-video-player .ytp-skip-ad-button",
    ".html5-video-player .ytp-ad-skip-button-modern",
    ".html5-video-player .ytp-ad-skip-button",
    ".html5-video-player .ytp-ad-skip-button-container button",
    ".html5-video-player .ytp-ad-skip-button-slot button",
    ".html5-video-player button[class*='skip'][class*='ad']",
    ".html5-video-player [role='button'][class*='skip'][class*='ad']"
  ];
  const SKIP_BUTTON_SELECTOR = SKIP_BUTTON_SELECTORS.join(",");

  let enabled = true;
  let currentButton = null;
  let currentButtonAttempts = 0;
  let lastActionTime = 0;
  let localClickCount = 0;

  function mark(name, value) {
    document.documentElement?.setAttribute(name, String(value));
  }

  function setEnabled(value) {
    enabled = value !== false;
    mark("data-yt-auto-skip-enabled", enabled);
  }

  mark("data-yt-auto-skip-loaded", "true");
  mark("data-yt-auto-skip-version", VERSION);
  setEnabled(true);

  chrome.storage.local.get({ enabled: true }, (result) => {
    if (!chrome.runtime.lastError) setEnabled(result.enabled);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "local" && changes.enabled) {
      setEnabled(changes.enabled.newValue);
    }
  });

  function isClickable(element) {
    if (!(element instanceof HTMLElement)) return false;
    if (element.matches(":disabled")) return false;
    if (element.getAttribute("aria-disabled") === "true") return false;

    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();

    return (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      Number(style.opacity) > 0 &&
      rect.width > 0 &&
      rect.height > 0
    );
  }

  function findVisibleSkipButton() {
    for (const found of document.querySelectorAll(SKIP_BUTTON_SELECTOR)) {
      const button = found.closest("button") || found;
      if (isClickable(button)) return button;
    }

    return null;
  }

  function dispatchMouseEvent(button, type, clientX, clientY) {
    const EventConstructor = type.startsWith("pointer")
      ? window.PointerEvent || window.MouseEvent
      : window.MouseEvent;

    button.dispatchEvent(
      new EventConstructor(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: 1,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        buttons: type.endsWith("down") ? 1 : 0,
        clientX,
        clientY,
        view: window
      })
    );
  }

  function recordSkip(method, buttonClass) {
    localClickCount += 1;
    mark("data-yt-auto-skip-click-count", localClickCount);
    mark("data-yt-auto-skip-last-method", method);
    mark("data-yt-auto-skip-last-class", buttonClass);

    chrome.storage.local.get({ totalSkips: 0 }, (result) => {
      if (chrome.runtime.lastError) return;

      chrome.storage.local.set({
        totalSkips: Number(result.totalSkips || 0) + 1
      });
    });
  }

  function clickSkipButton() {
    const button = findVisibleSkipButton();

    if (!button) {
      currentButton = null;
      currentButtonAttempts = 0;
      return;
    }

    if (!enabled) return;

    if (button !== currentButton) {
      currentButton = button;
      currentButtonAttempts = 0;
    }

    const now = Date.now();
    if (now - lastActionTime < CLICK_COOLDOWN_MS) return;
    if (currentButtonAttempts >= MAX_CLICK_ATTEMPTS_PER_BUTTON) return;

    currentButtonAttempts += 1;
    lastActionTime = now;
    mark("data-yt-auto-skip-attempt-count", currentButtonAttempts);

    const rect = button.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    const buttonClass = String(button.className || "");

    button.focus?.();
    dispatchMouseEvent(button, "pointerdown", clientX, clientY);
    dispatchMouseEvent(button, "mousedown", clientX, clientY);
    dispatchMouseEvent(button, "pointerup", clientX, clientY);
    dispatchMouseEvent(button, "mouseup", clientX, clientY);
    button.click();

    if (currentButtonAttempts === 1) recordSkip("click", buttonClass);
  }

  let checkScheduled = false;

  function scheduleCheck() {
    if (checkScheduled) return;
    checkScheduled = true;

    window.requestAnimationFrame(() => {
      checkScheduled = false;
      clickSkipButton();
    });
  }

  const observer = new MutationObserver(scheduleCheck);
  observer.observe(document.querySelector(".html5-video-player") || document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "style", "hidden", "disabled", "aria-disabled"]
  });

  window.setInterval(clickSkipButton, 300);
  clickSkipButton();
})();
