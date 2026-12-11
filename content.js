(() => {
  "use strict";
  const CONTENT_VERSION = "3.0.2";

  const COOLDOWN_MS = 1000;
  const MAX_ATTEMPTS_PER_CONTROL = 2;
  const STABLE_BUTTON_MS = 250;
  const REARM_GAP_MS = 1000;
  const NAVIGATION_SETTLE_MS = 4000;
  const SELECTOR = ".ytp-skip-ad-button-modern,.ytp-skip-ad-button,.ytp-ad-skip-button-modern,.ytp-ad-skip-button";
  const LABEL = /^(?:skip(?:\s+(?:this\s+)?ads?)?|пропустить(?:\s+(?:эту\s+)?рекламу)?|ignorer(?:\s+l['’]annonce)?|passer\s+l['’]annonce|omitir(?:\s+(?:el\s+)?anuncio)?|saltar\s+(?:el\s+)?anuncio|werbung\s+überspringen|salta(?:\s+annuncio)?|pular(?:\s+anúncio)?)$/i;
  let enabled = false;
  let settingsRevision = 0;
  let settingsRequest = 0;
  let navigating = false;
  let navigationStarted = 0;
  let pageSuspended = false;
  let blocked = false;
  let player = null;
  let candidate = null;
  let candidateSince = 0;
  let attempts = 0;
  let lastAction = -Infinity;
  let intent = null;
  let bridgeFailure = null;
  let scheduled = false;
  let status = "loading";
  let reason = null;
  let segment = 0;
  let unavailableSince = null;
  let media = null;
  let mediaSource = "";
  let mediaTime = null;
  let retryAfter = 0;
  let lastNativeReason = null;
  let lastNativeStage = null;

  function resetBudget() {
    segment += 1;
    candidate = null;
    candidateSince = 0;
    attempts = 0;
    unavailableSince = null;
    bridgeFailure = null;
    retryAfter = 0;
  }

  function reset() {
    resetBudget();
    lastAction = -Infinity;
    intent = null;
    media = null;
    mediaSource = "";
    mediaTime = null;
    lastNativeReason = null;
    lastNativeStage = null;
  }

  function setEnabled(value) {
    enabled = value === true;
    if (enabled) blocked = false;
    reset();
    status = blocked ? "blocked" : enabled ? "checking" : "paused";
    if (enabled) schedule();
  }

  function adActive(node) {
    return Boolean(node?.isConnected &&
      (node.classList.contains("ad-showing") || node.classList.contains("ad-interrupting")));
  }

  function visuallyRendered(node) {
    if (!(node instanceof HTMLElement) || !node.isConnected || !node.getClientRects().length) return false;
    if (node.checkVisibility && !node.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false;
    const own = window.getComputedStyle(node);
    if (own.visibility === "hidden" || own.visibility === "collapse") return false;
    for (let parent = node; parent; parent = parent.parentElement) {
      const style = window.getComputedStyle(parent);
      if (style.display === "none" || style.contentVisibility === "hidden" || Number(style.opacity) === 0) return false;
    }
    return true;
  }

  function selectPlayer() {
    const visible = [...document.querySelectorAll(".html5-video-player")].filter(visuallyRendered);
    return visible.find(adActive) || visible[0] || null;
  }

  function observeMedia() {
    const nextMedia = player?.querySelector("video") || null;
    const nextSource = nextMedia?.currentSrc || nextMedia?.getAttribute("src") || "";
    const nextTime = Number(nextMedia?.currentTime);
    const restarted = mediaTime !== null && mediaTime >= 5 && Number.isFinite(nextTime) && nextTime < mediaTime - 2;
    // Read media state only. A new ad can reuse the player and button without
    // ever clearing ad-showing between the announcements in a pod.
    if (nextMedia !== media || nextSource !== mediaSource || restarted) resetBudget();
    media = nextMedia;
    mediaSource = nextSource;
    mediaTime = Number.isFinite(nextTime) ? nextTime : null;
  }

  function enforcementVisible() {
    const nodes = document.querySelectorAll(
      "ytd-enforcement-message-view-model,yt-enforcement-message-view-model,.yt-enforcement-message-view-model,ytd-enforcement-message-renderer,.ytp-error,.yt-playability-error-supported-renderers"
    );
    return [...nodes].some(node => visuallyRendered(node) &&
      /ad\s*block|блокировщик|bloqueur\s+de\s+pub|bloqueador\s+de\s+anuncios/i.test(node.innerText || ""));
  }

  function pointFor(button) {
    reason = null;
    if (!(button instanceof HTMLElement) || !button.isConnected) { reason = "detached"; return null; }
    if (button.matches(":disabled") || button.closest("[inert],[aria-disabled='true']")) { reason = "disabled"; return null; }
    // aria-hidden affects assistive technology, not visual clickability.
    if (button.closest("[hidden]") || !visuallyRendered(button)) { reason = "hidden"; return null; }
    if (button.checkVisibility && !button.checkVisibility({
      opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true
    })) { reason = "hidden"; return null; }
    const own = window.getComputedStyle(button);
    if (own.pointerEvents === "none") { reason = "pointer-disabled"; return null; }
    if (own.visibility === "hidden" || own.visibility === "collapse") { reason = "hidden"; return null; }
    for (let parent = button; parent; parent = parent.parentElement) {
      const style = window.getComputedStyle(parent);
      if (style.display === "none" || style.contentVisibility === "hidden" || Number(style.opacity) === 0) {
        reason = "hidden"; return null;
      }
    }
    const rect = button.getBoundingClientRect();
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(window.innerWidth, rect.right);
    const bottom = Math.min(window.innerHeight, rect.bottom);
    if (right <= left || bottom <= top) { reason = "offscreen"; return null; }
    const x = (left + right) / 2, y = (top + bottom) / 2;
    const hit = document.elementFromPoint(x, y);
    if (!hit || (hit !== button && !button.contains(hit))) { reason = "covered"; return null; }
    return { ready: true, url: location.href, x, y, width: window.innerWidth, height: window.innerHeight };
  }

  function labels(button) {
    return [button.getAttribute("aria-label"), button.getAttribute("title"), button.textContent]
      .filter(Boolean).map(text => text.replace(/\s+/g, " ").trim());
  }

  function findButton() {
    reason = "not-found";
    for (const node of player.querySelectorAll(SELECTOR + ",button,[role='button']")) {
      const button = node.closest("button,[role='button']") || node;
      if (!player.contains(button)) continue;
      const text = labels(button);
      if (!node.matches(SELECTOR) && !text.some(value => LABEL.test(value))) continue;
      if (text.some(value => /\p{Number}/u.test(value))) { reason = "countdown"; continue; }
      if (pointFor(button)) return button;
    }
    return null;
  }

  function haltOnWarning() {
    blocked = true;
    enabled = false;
    reset();
    status = "blocked";
    chrome.storage.local.set({ enabled: false }, () => { void chrome.runtime.lastError; });
  }

  function check() {
    if (!enabled || pageSuspended) return;
    if (navigating) {
      if (Date.now() - navigationStarted < NAVIGATION_SETTLE_MS || document.readyState !== "complete" || !selectPlayer()) {
        status = "navigating"; return;
      }
      // A cancelled in-page navigation may never emit yt-navigate-finish.
      navigating = false;
    }
    if (document.visibilityState !== "visible") { status = "background"; intent = null; return; }
    if (enforcementVisible()) { haltOnWarning(); return; }
    const latestPlayer = selectPlayer();
    if (latestPlayer !== player) { player = latestPlayer; reset(); }
    if (adActive(player)) observeMedia();
    if (intent) return;
    if (!adActive(player)) { reset(); status = player ? "no-ad" : "no-player"; return; }
    const now = Date.now();
    const button = findButton();
    if (!button) {
      if (attempts > 0 && unavailableSince === null) unavailableSince = now;
      candidate = null; status = "waiting"; return;
    }
    if (unavailableSince !== null) {
      if (now - unavailableSince >= REARM_GAP_MS) resetBudget();
      unavailableSince = null;
    }
    if (bridgeFailure) {
      if (retryAfter && attempts < MAX_ATTEMPTS_PER_CONTROL) {
        if (now < retryAfter) { status = "retrying"; return; }
        bridgeFailure = null;
      } else { status = bridgeFailure; return; }
    }
    if (attempts >= MAX_ATTEMPTS_PER_CONTROL) {
      status = now - lastAction < 2000 ? "click-sent" : "ignored";
      return;
    }
    if (now - lastAction < COOLDOWN_MS) return;
    if (candidate !== button) { candidate = button; candidateSince = now; status = "settling"; return; }
    if (now - candidateSince < STABLE_BUTTON_MS) return;

    const request = { token: crypto.randomUUID(), url: location.href, button, player, segment, createdAt: now };
    intent = request;
    attempts += 1;
    lastAction = now;
    status = "native-sending";
    // No DOM click or synthesized page event fallback exists in this build.
    try {
      chrome.runtime.sendMessage({ type: "skipcue:native-click", token: request.token }, response => {
        const failed = Boolean(chrome.runtime.lastError);
        if (intent !== request) return;
        intent = null;
        lastAction = Date.now();
        lastNativeStage = response?.stage || "message";
        if (!failed && response?.ok) { lastNativeReason = null; status = "click-sent"; }
        else {
          const failure = failed ? "native-error" : response?.reason || "native-error";
          lastNativeReason = failure;
          if (["inactive", "inactive-tab", "minimized", "page-loading", "page-changed", "discarded-tab", "not-youtube", "stale-control", "busy", "cooldown"].includes(failure)) {
            attempts = Math.max(0, attempts - 1);
            candidate = null;
            status = failure === "inactive" ? "background" : ["busy", "cooldown"].includes(failure) ? "settling" : failure;
          } else {
            bridgeFailure = failure === "paused" ? "paused" :
              ["debugger-unavailable", "verification-timeout", "script-unavailable"].includes(failure) ? failure : "native-error";
            retryAfter = failure === "paused" ? 0 : Date.now() + (failure === "debugger-unavailable" ? 5000 : 2000);
            status = retryAfter && attempts < MAX_ATTEMPTS_PER_CONTROL ? "retrying" : bridgeFailure;
          }
        }
        schedule();
      });
    } catch {
      intent = null;
      bridgeFailure = status = "native-error";
    }
  }

  function schedule() {
    if (!enabled || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; check(); });
  }

  function verify(token) {
    const request = intent;
    if (!request || request.token !== token || !enabled || navigating || pageSuspended ||
        Date.now() - request.createdAt > 5000 || request.url !== location.href || document.visibilityState !== "visible" ||
        request.player !== selectPlayer() ||
        !adActive(request.player) || enforcementVisible()) return { ready: false };
    observeMedia();
    if (request.segment !== segment) return { ready: false };
    if (findButton() !== request.button) return { ready: false };
    return pointFor(request.button) || { ready: false };
  }

  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ["class", "style", "hidden", "disabled", "aria-disabled", "aria-hidden", "inert"]
  });
  document.addEventListener("yt-navigate-start", () => { navigating = true; navigationStarted = Date.now(); player = null; reset(); });
  document.addEventListener("yt-navigate-finish", () => { navigating = false; schedule(); });
  document.addEventListener("visibilitychange", () => { intent = null; schedule(); });
  window.addEventListener("pagehide", () => { intent = null; pageSuspended = true; });
  window.addEventListener("pageshow", event => {
    if (!event.persisted) return;
    pageSuspended = false;
    navigating = false;
    scheduled = false;
    enabled = false;
    player = null;
    reset();
    readSettings();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.enabled) {
      settingsRevision += 1;
      setEnabled(changes.enabled.newValue);
    }
  });
  function readSettings() {
    const request = ++settingsRequest;
    const revision = settingsRevision;
    chrome.storage.local.get({ enabled: false }, result => {
      if (chrome.runtime.lastError) { status = "storage-error"; return; }
      if (request === settingsRequest && revision === settingsRevision) setEnabled(result.enabled);
    });
  }
  readSettings();
  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === "skipcue:status") {
      respond({ version: CONTENT_VERSION, status, reason: status === "waiting" ? reason : null, attempts, lastNativeReason, lastNativeStage });
    } else if (message?.type === "skipcue:verify-native") {
      // Wait for layout after Chrome displays its debugger notice.
      requestAnimationFrame(() => requestAnimationFrame(() => respond(verify(message.token))));
      return true;
    }
  });
  setInterval(check, 300);
})();
