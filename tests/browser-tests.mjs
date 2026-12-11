import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { createNativeBridge } from "../native-bridge.mjs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || chromium.executablePath(),
  headless: true, args: ["--disable-gpu", "--disable-background-networking"]
});
const results = [];
const fixtureUrl = "https://www.youtube.com/watch?v=skipcue-local-fixture";
function installFixture(options) {
  document.body.innerHTML = '<div id="wrapper"><div class="html5-video-player ad-showing"><video></video><button id="skip" class="ytp-skip-ad-button">Skip</button></div></div>';
  const style = document.createElement("style");
  style.textContent = "body{margin:16px}.html5-video-player{position:relative;width:640px;height:360px;background:#222}#skip{position:absolute;right:25px;bottom:25px;width:130px;height:40px}video{width:400px;height:240px}";
  document.head.append(style);
  const state = { enabled: options.enabled === true };
  const listeners = [], receivers = [];
  const obs = { events: [], mediaWrites: [], networkCalls: 0, phase: "ad" };
  const video = document.querySelector("video"), button = document.querySelector("#skip");
  for (const [property, initial] of [["currentTime", 7], ["playbackRate", 1], ["muted", false], ["volume", 1], ["src", ""]]) {
    let value = initial;
    Object.defineProperty(video, property, {
      configurable: true, get: () => value,
      set: next => { obs.mediaWrites.push({ property, value: next }); value = next; }
    });
  }
  Object.defineProperty(video, "duration", { configurable: true, get: () => 30 });
  for (const method of ["play", "pause", "load", "fastSeek"]) video[method] = () => { obs.mediaWrites.push({ method }); return Promise.resolve(); };
  window.fetch = () => { obs.networkCalls++; return Promise.reject(Error("No external requests allowed")); };
  XMLHttpRequest.prototype.send = () => { obs.networkCalls++; };
  const runtime = {
    lastError: null, getManifest: () => ({ version: "3.0.2" }),
    sendMessage: (message, reply) => { window.nativeRequest(message).then(reply, () => reply({ ok: false, reason: "native-error" })); },
    onMessage: { addListener: fn => receivers.push(fn) }
  };
  const api = {
    runtime,
    storage: {
      local: {
        get: (defaults, callback) => setTimeout(() => callback({ ...defaults, ...state }), 0),
        set(values, callback) {
          const changes = {};
          for (const [key, value] of Object.entries(values)) {
            changes[key] = { oldValue: state[key], newValue: value };
            state[key] = value;
          }
          listeners.forEach(fn => fn(changes, "local"));
          window.nativeStore(values).then(() => callback?.());
        }
      },
      onChanged: { addListener: fn => listeners.push(fn) }
    }
  };
  Object.assign(window.chrome ??= {}, api);
  if (options.pointerOverlay) {
    document.querySelector("#wrapper").style.pointerEvents = "none";
    button.style.pointerEvents = "auto";
  }
  if (options.hidden) document.querySelector("#wrapper").style.opacity = "0";
  if (options.noButton) button.remove();
  if (options.noAd) document.querySelector(".html5-video-player").classList.remove("ad-showing");
  if (options.countdown) button.textContent = "Skip in 5";
  function cover() {
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;background:#2229;z-index:999";
    overlay.className = options.warning ? "yt-enforcement-message-view-model" : "cover";
    if (options.warning) overlay.textContent = "Ad blockers violate YouTube's Terms of Service";
    document.body.append(overlay);
  }
  if (options.covered || options.warning) cover();
  document.addEventListener("click", event => {
    if (!event.target.closest("#skip")) return;
    obs.events.push({ trusted: event.isTrusted });
    if (!event.isTrusted || options.ignoreNative) return;
    if (options.endCard && obs.events.filter(value => value.trusted).length === 1) {
      button.textContent = "Skip";
      return;
    }
    document.querySelector(".html5-video-player").classList.remove("ad-showing");
    obs.phase = "content";
    button.remove();
  });
  window.fixture = {
    obs, state, cover,
    setEnabled: enabled => api.storage.local.set({ enabled }),
    message(message) {
      return new Promise(resolve => receivers.forEach(receiver => receiver(message, {}, resolve)));
    }
  };
}
async function test(name, options, run) {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
  // Every request is intercepted. The youtube.com URL is only a local test origin.
  await context.route("**/*", route => route.request().url() === fixtureUrl ?
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><head><title>Local SkipCue fixture</title></head><body></body></html>" }) :
    route.abort());
  const page = await context.newPage();
  const errors = [], calls = [], storage = { enabled: options.enabled === true, totalNativeClicks: 0 };
  page.on("pageerror", error => errors.push(error.message));
  let cdp = null, isAttached = false, pressFailures = 0;
  const api = {
    runtime: { id: "fixture-extension" },
    storage: { local: {
      get: async defaults => ({ ...defaults, ...storage }),
      set: async values => Object.assign(storage, values)
    } },
    tabs: {
      get: async () => ({ active: !(options.inactiveAfterAttach && isAttached), status: "complete", url: page.url(), windowId: 1 }),
      sendMessage: async (_id, message, target) => {
        assert.equal(target.documentId, "fixture-document");
        return page.evaluate(message => window.fixture.message(message), message);
      },
      onRemoved: { addListener() {} }
    },
    windows: { get: async () => ({ focused: true }) },
    debugger: {
      attach: async () => {
        calls.push("attach");
        cdp = await context.newCDPSession(page); isAttached = true;
        if (options.coverAfterAttach) await page.evaluate(() => window.fixture.cover());
        if (options.disableAfterAttach) await page.evaluate(() => window.fixture.setEnabled(false));
      },
      sendCommand: async (_target, method, params) => {
        calls.push(method + (params?.type ? ":" + params.type : ""));
        if(options.failFirstPress && method === "Input.dispatchMouseEvent" && params.type === "mousePressed" && pressFailures++ === 0) throw Error("temporary input failure");
        return cdp.send(method, params);
      },
      detach: async () => { calls.push("detach"); await cdp.detach(); cdp = null; isAttached = false; },
      onDetach: { addListener() {} }
    }
  };
  const bridge = createNativeBridge(api);
  await page.exposeFunction("nativeRequest", message => bridge.click(message, {
    id: api.runtime.id, tab: { id: 1 }, frameId: 0, documentId: "fixture-document", url: page.url()
  }));
  await page.exposeFunction("nativeStore", values => Object.assign(storage, values));
  try {
    await page.goto(fixtureUrl);
    await page.evaluate(installFixture, options);
    await run({
      page, calls, storage,
      load: () => page.addScriptTag({ path: fileURLToPath(new URL("../content.js", import.meta.url)) }),
      observations: () => page.evaluate(() => window.fixture.obs),
      status: () => page.evaluate(() => window.fixture.message({ type: "skipcue:status" }))
    });
    const obs = await page.evaluate(() => window.fixture.obs);
    assert.deepEqual(obs.mediaWrites, []);
    assert.equal(obs.networkCalls, 0);
    assert.deepEqual(errors, []);
    assert.equal(cdp, null, "no debug session may remain attached");
    assert.equal(calls.filter(v => v === "attach").length, calls.filter(v => v === "detach").length);
    results.push({ name, ok: true });
    console.log("PASS " + name);
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
    console.error("FAIL " + name + ": " + error.message);
  } finally {
    if (cdp) await cdp.detach().catch(() => {});
    await context.close();
  }
}

try {
  await test("DOM click is rejected, Chrome input is accepted as trusted", { enabled: true }, async env => {
    await env.page.evaluate(() => document.querySelector("#skip").click());
    assert.deepEqual((await env.observations()).events, [{ trusted: false }]);
    assert.equal((await env.observations()).phase, "ad");
    await env.load();
    await env.page.waitForFunction(() => window.fixture.obs.phase === "content");
    await env.page.waitForFunction(() => window.fixture.message({ type: "skipcue:status" }).then(s => s.status === "no-ad"));
    assert.deepEqual((await env.observations()).events, [{ trusted: false }, { trusted: true }]);
    assert.equal(env.storage.totalNativeClicks, 1);
  });
  await test("interactive child of pointer-events:none overlay receives native click", { enabled: true, pointerOverlay: true }, async env => {
    await env.load();
    await env.page.waitForFunction(() => window.fixture.obs.phase === "content");
    await env.page.waitForTimeout(350);
    assert.deepEqual((await env.observations()).events, [{ trusted: true }]);
  });
  await test("same button supports a native end-card click", { enabled: true, endCard: true }, async env => {
    await env.load();
    await env.page.waitForFunction(() => window.fixture.obs.phase === "content");
    await env.page.waitForTimeout(350);
    assert.equal((await env.observations()).events.length, 2);
    assert.equal(env.storage.totalNativeClicks, 2);
  });
  for (const [name, options] of [
    ["fresh install starts disabled", {}],
    ["unskippable ad stays untouched", { enabled: true, noButton: true }],
    ["hidden control is not clicked", { enabled: true, hidden: true }],
    ["covered control is not clicked", { enabled: true, covered: true }],
    ["countdown is not clicked", { enabled: true, countdown: true }],
    ["stale control outside an ad is not clicked", { enabled: true, noAd: true }]
  ]) {
    await test(name, options, async env => {
      await env.load();
      await env.page.waitForTimeout(1000);
      assert.deepEqual((await env.observations()).events, []);
      assert.equal(env.calls.length, 0);
    });
  }
  await test("YouTube warning turns automatic input off without changing the warning", { enabled: true, warning: true }, async env => {
    await env.load();
    await env.page.waitForTimeout(700);
    assert.equal(env.storage.enabled, false);
    assert.equal((await env.status()).status, "blocked");
    assert.equal(await env.page.locator(".yt-enforcement-message-view-model").count(), 1);
    assert.deepEqual(env.calls, []);
  });
  for (const [name, options] of [
    ["overlay appearing after attach aborts input", { enabled: true, coverAfterAttach: true }],
    ["switching tabs during attach aborts input", { enabled: true, inactiveAfterAttach: true }],
    ["turning off during attach aborts input", { enabled: true, disableAfterAttach: true }]
  ]) {
    await test(name, options, async env => {
      await env.load();
      await env.page.waitForTimeout(1400);
      assert.deepEqual((await env.observations()).events, []);
      assert.equal(env.calls.some(v => v.startsWith("Input.")), false);
      assert.ok(env.calls.includes("detach"));
    });
  }
  await test("ignored native clicks stop at two without altering the video", { enabled: true, ignoreNative: true }, async env => {
    await env.load();
    await env.page.waitForTimeout(4500);
    assert.equal((await env.observations()).events.length, 2);
    assert.ok((await env.observations()).events.every(e => e.trusted));
    assert.equal((await env.status()).status, "ignored");
    assert.equal(env.storage.totalNativeClicks, 2);
    await env.page.evaluate(() => { document.querySelector("#skip").hidden = true; });
    await env.page.waitForTimeout(150);
    await env.page.evaluate(() => { document.querySelector("#skip").hidden = false; });
    await env.page.waitForTimeout(1500);
    assert.equal((await env.observations()).events.length, 2, "a brief rerender must not reset the limit");
  });
  await test("one transient input failure recovers without toggling the extension", { enabled: true, failFirstPress: true }, async env => {
    await env.load();
    await env.page.waitForFunction(() => window.fixture.obs.phase === "content", null, { timeout: 6000 });
    await env.page.waitForTimeout(350);
    assert.deepEqual((await env.observations()).events, [{ trusted: true }]);
    assert.equal(env.storage.totalNativeClicks, 1);
    assert.equal(env.calls.filter(value => value === "attach").length, 2);
  });
} finally {
  await browser.close();
}
await writeFile(new URL("./browser-results.json", import.meta.url), JSON.stringify({
  scope: "Isolated Chrome, local intercepted fixtures, actual CDP input. Chrome extension API transport mocked; live YouTube not tested.",
  tests: results
}, null, 2) + "\n");
console.log(results.filter(x => x.ok).length + " passed, " + results.filter(x => !x.ok).length + " failed");
if (results.some(x => !x.ok)) process.exitCode = 1;
