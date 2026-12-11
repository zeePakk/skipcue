import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const playwright = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = process.env.SKIPCUE_TEST_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
const browser = await playwright.chromium.launch({
  executablePath: process.env.CHROME_PATH || playwright.chromium.executablePath(),
  headless: true,
  args: ["--disable-gpu", "--disable-background-networking"]
});
const results = [];
try {
  for (const locale of ["en", "ru"]) {
    const messages = JSON.parse(await readFile(join(root, "_locales", locale, "messages.json"), "utf8"));
    const page = await browser.newPage({ viewport: { width: 312, height: 500 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.clock.install({ time: new Date("2026-11-07T12:00:00Z") });
    await page.clock.pauseAt(new Date("2026-11-07T12:00:01Z"));
    await page.addInitScript(({ messages, version }) => {
      const state = { enabled: false, totalNativeClicks: 42 };
      const listeners = [];
      const fixture = { reply: { status: "waiting", reason: "covered", attempts: 0 }, noReceiver: false, state };
      const runtime = { lastError: null, getManifest: () => ({ version }) };
      const chromeMock = {
        runtime,
        i18n: { getMessage: name => messages[name]?.message || "" },
        storage: {
          local: {
            get: (defaults, callback) => callback({ ...defaults, ...state }),
            set(values) {
              const changes = {};
              for (const [key, value] of Object.entries(values)) {
                changes[key] = { newValue: value, oldValue: state[key] };
                state[key] = value;
              }
              listeners.forEach(listener => listener(changes, "local"));
            }
          },
          onChanged: { addListener: listener => listeners.push(listener) }
        },
        tabs: {
          query(options, callback) {
            if (!options.active || !options.currentWindow) throw new Error("Must query only the active tab");
            callback([{ id: 7 }]);
          },
          sendMessage(id, message, callback) {
            if (id !== 7 || message.type !== "skipcue:status") throw new Error("Unexpected message");
            if (fixture.noReceiver) {
              runtime.lastError = { message: "No receiver" };
              callback();
              runtime.lastError = null;
            } else callback({ ...fixture.reply, version });
          }
        }
      };
      Object.assign(window.chrome ??= {}, chromeMock);
      window.testPopup = fixture;
    }, { messages, version: manifest.version });
    await page.goto(pathToFileURL(join(root, "popup", "popup.html")).href);
    assert.equal(await page.locator("#version").textContent(), "v3.0.2");
    assert.equal(await page.locator("#enabled").isChecked(), false, "native input starts paused");
    assert.ok((await page.locator(".native-notice").textContent()).includes("debugger"));
    assert.equal(await page.locator("#total-skips").textContent(), "42");
    for (const [reply, key] of [
      [{ status: "waiting", reason: "covered" }, "popupCovered"],
      [{ status: "waiting", reason: "hidden" }, "popupHidden"],
      [{ status: "waiting", reason: "not-found" }, "popupWaiting"],
      [{ status: "click-sent" }, "popupClickSent"],
      [{ status: "ignored" }, "popupIgnored"],
      [{ status: "no-ad" }, "popupNoAd"],
      [{ status: "paused" }, "popupDiagnosticPaused"]
      ,[{ status: "native-sending" }, "popupNativeSending"]
      ,[{ status: "native-error" }, "popupNativeError"]
      ,[{ status: "debugger-unavailable" }, "popupDebuggerUnavailable"]
      ,[{ status: "blocked" }, "popupBlocked"]
      ,[{ status: "retrying" }, "popupRetrying"]
      ,[{ status: "settling" }, "popupSettling"]
      ,[{ status: "inactive-tab" }, "popupInactiveTab"]
      ,[{ status: "minimized" }, "popupMinimized"]
      ,[{ status: "page-loading" }, "popupPageLoading"]
      ,[{ status: "page-changed" }, "popupPageChanged"]
      ,[{ status: "stale-control" }, "popupStaleControl"]
      ,[{ status: "script-unavailable" }, "popupScriptUnavailable"]
    ]) {
      await page.evaluate(reply => { window.testPopup.reply = reply; }, reply);
      await page.clock.runFor(800);
      assert.equal(await page.locator("#page-status-text").textContent(), messages[key].message);
      results.push(locale + ": " + key);
    }
    await page.locator("#enabled").check();
    assert.equal(await page.evaluate(() => window.testPopup.state.enabled), true);
    assert.equal(await page.locator("#status-label").textContent(), messages.popupActive.message);
    await page.evaluate(() => { window.testPopup.noReceiver = true; });
    await page.clock.runFor(800);
    assert.equal(await page.locator("#page-status-text").textContent(), messages.popupRefresh.message);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "popup must not overflow");
    results.push(locale + ": toggle, missing content script and layout");
    if (locale === "ru" && process.env.SKIPCUE_POPUP_SCREENSHOT) {
      await page.evaluate(() => {
        window.testPopup.noReceiver = false;
        window.testPopup.reply = { status: "click-sent" };
        chrome.storage.local.set({ enabled: true });
      });
      await page.clock.runFor(800);
      const height = await page.evaluate(() => document.body.getBoundingClientRect().height);
      await page.screenshot({ path: process.env.SKIPCUE_POPUP_SCREENSHOT, animations: "disabled", clip: { x: 0, y: 0, width: 312, height: Math.ceil(height) } });
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log("PASS " + results.length + " popup status, localization, setting and layout checks");
if (process.env.SKIPCUE_POPUP_REPORT) await writeFile(process.env.SKIPCUE_POPUP_REPORT, JSON.stringify({ version: manifest.version, passed: results }, null, 2) + "\n");
