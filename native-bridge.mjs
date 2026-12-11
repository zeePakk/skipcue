// Input is scoped to a visible, selected top-level YouTube document.
// No browser activation, OS mouse movement, or network interception is used.
export function isYouTubeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      (url.hostname === "www.youtube.com" || url.hostname === "m.youtube.com") &&
      (url.port === "" || url.port === "443");
  } catch { return false; }
}

export function createNativeBridge(api, now = () => Date.now()) {
  const busy = new Set();
  const attached = new Set();
  const lastPress = new Map();
  let countQueue = Promise.resolve();
  function reject(reason, stage = "request") { return { ok: false, reason, stage }; }

  async function targetFailure(tabId, expectedUrl = null) {
    const tab = await api.tabs.get(tabId);
    if (!tab.active) return "inactive-tab";
    if (tab.discarded) return "discarded-tab";
    if (!isYouTubeUrl(tab.url)) return "not-youtube";
    if (tab.status === "loading" || (tab.pendingUrl && tab.pendingUrl !== tab.url)) return "page-loading";
    if (expectedUrl !== null && tab.url !== expectedUrl) return "page-changed";
    // Focus is not visibility: a video on another monitor can still be visible.
    // The content script independently verifies visibility and the actual Skip button.
    if ((await api.windows.get(tab.windowId)).state === "minimized") return "minimized";
    return null;
  }

  function validPoint(value, senderUrl) {
    return value?.ready === true && isYouTubeUrl(value.url) &&
      new URL(value.url).origin === new URL(senderUrl).origin &&
      [value.x, value.y, value.width, value.height].every(Number.isFinite) &&
      value.width > 0 && value.height > 0 &&
      value.x > 0 && value.x < value.width &&
      value.y > 0 && value.y < value.height;
  }

  async function verification(tabId, documentId, token) {
    let timeout;
    try {
      return await Promise.race([
        api.tabs.sendMessage(tabId, { type: "skipcue:verify-native", token }, { documentId }),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("verification timeout")), 1200); })
      ]);
    } finally { clearTimeout(timeout); }
  }

  async function click(message, sender) {
    const tabId = sender?.tab?.id;
    if (sender?.id !== api.runtime.id || sender?.frameId !== 0 ||
        !Number.isInteger(tabId) || typeof sender.documentId !== "string" ||
        !sender.documentId || !isYouTubeUrl(sender.url) ||
        typeof message?.token !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(message.token)) return reject("untrusted-request");
    if (busy.has(tabId)) return reject("busy");
    if (now() - (lastPress.get(tabId) ?? -Infinity) < 1000) return reject("cooldown");
    busy.add(tabId);
    let ownsSession = false, pressed = false, delivered = false;
    let point, stage = "settings";
    try {
      if (!(await api.storage.local.get({ enabled: false })).enabled) return reject("paused", stage);
      stage = "target-before";
      let failure = await targetFailure(tabId);
      if (failure) return reject(failure, stage);

      // sender.url can retain the original document URL after history.pushState.
      // Authenticate the existing documentId and obtain its CURRENT URL from the
      // token-bound verification, rather than comparing the tab to that stale URL.
      stage = "verify-before";
      point = await verification(tabId, sender.documentId, message.token);
      if (!validPoint(point, sender.url)) return reject("stale-control", stage);
      const requestUrl = point.url;
      stage = "target-verified";
      failure = await targetFailure(tabId, requestUrl);
      if (failure) return reject(failure, stage);

      stage = "attach";
      try { await api.debugger.attach({ tabId }, "1.3"); }
      catch { return reject("debugger-unavailable", stage); }
      ownsSession = true;
      attached.add(tabId);
      stage = "target-attached";
      failure = await targetFailure(tabId, requestUrl);
      if (failure) return reject(failure, stage);

      stage = "frame";
      const tree = await api.debugger.sendCommand({ tabId }, "Page.getFrameTree");
      const frame = tree?.frameTree?.frame;
      const frameUrl = frame ? frame.url + (frame.urlFragment || "") : "";
      if (frameUrl !== requestUrl) return reject("page-changed", stage);

      // Re-read coordinates after the debugger notice has affected layout.
      stage = "verify-after";
      point = await verification(tabId, sender.documentId, message.token);
      if (!validPoint(point, sender.url)) return reject("stale-control", stage);
      if (point.url !== requestUrl) return reject("page-changed", stage);
      stage = "target-final";
      if (!(await api.storage.local.get({ enabled: false })).enabled) return reject("paused", stage);
      failure = await targetFailure(tabId, requestUrl);
      if (failure) return reject(failure, stage);

      stage = "mouse-press";
      await api.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
        type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1
      });
      pressed = true;
      lastPress.set(tabId, now());
      stage = "mouse-release";
      await api.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
        type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1
      });
      pressed = false;
      delivered = true;
      countQueue = countQueue.then(async () => {
        const state = await api.storage.local.get({ totalNativeClicks: 0 });
        await api.storage.local.set({ totalNativeClicks: Number(state.totalNativeClicks || 0) + 1 });
      }).catch(() => {});
      await countQueue;
      return { ok: true, stage: "done" };
    } catch (error) {
      if (delivered) return { ok: true, stage: "done" };
      if (stage.startsWith("verify")) {
        return reject(error?.message === "verification timeout" ? "verification-timeout" : "script-unavailable", stage);
      }
      return reject("native-error", stage);
    } finally {
      if (pressed) {
        try {
          await api.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
            type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1
          });
        } catch {}
      }
      if (ownsSession) {
        attached.delete(tabId);
        try { await api.debugger.detach({ tabId }); } catch {}
      }
      busy.delete(tabId);
    }
  }

  api.debugger.onDetach.addListener((source, reason) => {
    if (!attached.has(source.tabId)) return;
    attached.delete(source.tabId);
    if (reason === "canceled_by_user") {
      void api.storage.local.set({ enabled: false }).catch(() => {});
    }
  });
  api.tabs.onRemoved.addListener(tabId => { lastPress.delete(tabId); });
  return { click };
}
