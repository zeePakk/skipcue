(() => {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const state = {
    enabled: params.get("enabled") !== "false",
    totalSkips: Number(params.get("totalSkips") || 0)
  };
  const listeners = [];
  const messages = {
    locale: "en",
    extensionName: "SkipCue — Auto Ad Skip Button",
    popupTitle: "SkipCue",
    popupSubtitle: "For YouTube ads",
    popupStatus: "STATUS",
    popupActive: "Active",
    popupPaused: "Paused",
    popupToggleLabel: "Enable automatic skipping",
    popupAutomatic: "Automatic skipping",
    popupWhenAvailable: "When the Skip Ad button appears",
    popupAdsSkipped: "ads skipped",
    popupBrowserOnly: "On this browser",
    popupTotalSkipped: "ADS SKIPPED",
    popupCountDescription: "Saved clicks on this browser",
    popupExplanation: "Skips only when YouTube makes its Skip Ad button available.",
    popupLocalOnly: "Local only"
  };

  window.__mockExtensionState = state;
  window.__mockStorageListeners = listeners;

  function exposeState() {
    document.documentElement.setAttribute("data-mock-enabled", String(state.enabled));
    document.documentElement.setAttribute("data-mock-total-skips", String(state.totalSkips));
    document.documentElement.setAttribute("data-mock-last-method", String(state.lastMethod || ""));
  }

  exposeState();

  window.chrome = {
    i18n: {
      getMessage(name) {
        return messages[name] || "";
      }
    },
    runtime: {
      getManifest() {
        return { version: "2.0.1" };
      },
      lastError: null
    },
    storage: {
      local: {
        get(defaults, callback) {
          callback({ ...defaults, ...state });
        },
        set(values, callback) {
          const changes = {};

          for (const [key, newValue] of Object.entries(values)) {
            changes[key] = { oldValue: state[key], newValue };
            state[key] = newValue;
          }

          exposeState();
          for (const listener of listeners) listener(changes, "local");
          callback?.();
        }
      },
      onChanged: {
        addListener(listener) {
          listeners.push(listener);
        }
      }
    }
  };
})();
