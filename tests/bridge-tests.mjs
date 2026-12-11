import assert from "node:assert/strict";
import { createNativeBridge, isYouTubeUrl } from "../native-bridge.mjs";
import { writeFile } from "node:fs/promises";

const passed = [];
const source = { id: "extension", frameId: 0, documentId: "doc-1", url: "https://www.youtube.com/watch?v=fixture", tab: { id: 7 } };
const point = { ready: true, url: source.url, x: 50, y: 50, width: 800, height: 600 };
function setup(options = {}) {
  const calls = [];
  const state = { enabled: options.enabled !== false, totalNativeClicks: 0 };
  let detachListener, removalListener;
  let verifies = 0;
  const api = {
    runtime: { id: "extension" },
    storage: { local: {
      get: async defaults => ({ ...defaults, ...state }),
      set: async values => { Object.assign(state, values); calls.push("store"); }
    } },
    tabs: {
      get: async () => ({ active: !options.inactive, url: options.url || source.url, pendingUrl: options.pendingUrl, status: "complete", windowId: 1 }),
      sendMessage: async (_tab, message, target) => {
        assert.equal(target.documentId, "doc-1");
        assert.equal(message.type, "skipcue:verify-native");
        calls.push("verify");
        verifies++;
        if (options.cancelOnVerify && verifies === 2) await detachListener({ tabId: 7 }, "canceled_by_user");
        return options.staleAfterAttach && verifies === 2 ? { ready: false } : options.point || point;
      },
      onRemoved: { addListener: fn => { removalListener = fn; } }
    },
    windows: { get: async () => ({ focused: !options.unfocused, state: options.minimized ? "minimized" : "normal" }) },
    debugger: {
      attach: async () => { calls.push("attach"); if (options.attachFails) throw Error("already attached"); },
      detach: async () => { calls.push("detach"); if (options.ownDetachEvent) await detachListener({ tabId: 7 }, "canceled_by_user"); },
      sendCommand: async (_target, method, args) => {
        calls.push(method + (args?.type ? ":" + args.type : ""));
        if (method === "Page.getFrameTree") return { frameTree: { frame: { url: options.frameUrl || source.url } } };
        if (options.pressFails && args?.type === "mousePressed") throw Error("press failed");
        if (options.releaseFails && args?.type === "mouseReleased") throw Error("release failed");
        return {};
      },
      onDetach: { addListener: fn => { detachListener = fn; } }
    }
  };
  return { bridge: createNativeBridge(api), calls, state, removal: id => removalListener(id) };
}
async function test(name, run) { await run(); passed.push(name); console.log("PASS " + name); }

await test("only exact HTTPS YouTube origins are accepted", () => {
  for (const url of ["https://www.youtube.com/watch?v=a", "https://m.youtube.com/"]) assert.equal(isYouTubeUrl(url), true);
  for (const url of ["http://www.youtube.com", "https://youtube.com.evil.test", "https://www.youtube.com:8443", "https://user@www.youtube.com", "file:///x", "chrome://extensions", "https://evil.test"]) assert.equal(isYouTubeUrl(url), false);
});
for (const [name, options, sender, reason] of [
  ["disabled", { enabled: false }, source, "paused"],
  ["inactive tab", { inactive: true }, source, "inactive-tab"],
  ["minimized window", { minimized: true }, source, "minimized"],
  ["navigated tab", { url: "https://example.com/" }, source, "not-youtube"],
  ["pending navigation", { pendingUrl: "https://example.com/" }, source, "page-loading"],
  ["cross-extension sender", {}, { ...source, id: "other" }, "untrusted-request"],
  ["subframe sender", {}, { ...source, frameId: 2 }, "untrusted-request"],
  ["missing document ID", {}, { ...source, documentId: undefined }, "untrusted-request"],
  ["external origin", {}, { ...source, url: "https://example.com/" }, "untrusted-request"],
  ["stale button", { point: { ready: false } }, source, "stale-control"],
  ["NaN coordinates", { point: { ...point, x: NaN } }, source, "stale-control"],
  ["offscreen coordinates", { point: { ...point, x: 900 } }, source, "stale-control"]
  ,["point from another origin", { point: { ...point, url: "https://m.youtube.com/watch?v=fixture" } }, source, "stale-control"]
  ,["stale current URL", { url: "https://www.youtube.com/watch?v=different" }, source, "page-changed"]
  ,["point without a current URL", { point: { ...point, url: undefined } }, source, "stale-control"]
]) {
  await test(name + " cannot attach or click", async () => {
    const env = setup(options);
    assert.equal((await env.bridge.click({ token: "request-1" }, sender)).reason, reason);
    assert.equal(env.calls.includes("attach"), false);
    assert.equal(env.calls.some(value => value.startsWith("Input.")), false);
  });
}
await test("input is revalidated after attach and detached after one press/release", async () => {
  const env = setup({ ownDetachEvent: true });
  assert.equal((await env.bridge.click({ token: "request-1" }, source)).ok, true);
  assert.deepEqual(env.calls, ["verify", "attach", "Page.getFrameTree", "verify", "Input.dispatchMouseEvent:mousePressed", "Input.dispatchMouseEvent:mouseReleased", "store", "detach"]);
  assert.equal(env.state.enabled, true, "our own detach must not disable the extension");
  assert.equal(env.state.totalNativeClicks, 1);
  assert.equal((await env.bridge.click({ token: "request-2" }, source)).reason, "cooldown");
});
await test("another debugger is never detached on attach failure", async () => {
  const env = setup({ attachFails: true });
  assert.equal((await env.bridge.click({ token: "request-1" }, source)).reason, "debugger-unavailable");
  assert.equal(env.calls.includes("detach"), false);
});
for (const [name, options, expected] of [
  ["control vanishes after attach", { staleAfterAttach: true }, "stale-control"],
  ["document navigates after attach", { frameUrl: "https://example.com/" }, "page-changed"],
  ["user cancels browser debugging", { cancelOnVerify: true }, "paused"]
]) {
  await test(name + " aborts input and detaches", async () => {
    const env = setup(options);
    assert.equal((await env.bridge.click({ token: "request-1" }, source)).reason, expected);
    assert.equal(env.calls.some(value => value.startsWith("Input.")), false);
    assert.equal(env.calls.at(-1), "detach");
  });
}
await test("input error still detaches and releases the button", async () => {
  const env = setup({ releaseFails: true });
  assert.equal((await env.bridge.click({ token: "request-1" }, source)).reason, "native-error");
  assert.equal(env.calls.at(-1), "detach");
  assert.equal(env.calls.filter(value => value.endsWith(":mouseReleased")).length, 2);
  assert.equal(env.state.totalNativeClicks, 0);
});
await test("concurrent requests cannot create multiple sessions", async () => {
  const env = setup();
  const results = await Promise.all([env.bridge.click({ token: "request-1" }, source), env.bridge.click({ token: "request-2" }, source)]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(results.filter(result => result.reason === "busy").length, 1);
  assert.equal(env.calls.filter(value => value === "attach").length, 1);
});
await test("a changed URL in the same authenticated document remains clickable", async () => {
  const currentUrl = "https://www.youtube.com/watch?v=second-video";
  const env = setup({ url: currentUrl, frameUrl: currentUrl, point: { ...point, url: currentUrl } });
  assert.equal((await env.bridge.click({ token: "request-1" }, source)).ok, true);
  assert.equal(env.state.totalNativeClicks, 1);
});
await test("an unfocused visible window does not require focus or activation", async () => {
  const env = setup({ unfocused: true });
  assert.equal((await env.bridge.click({ token: "request-1" }, source)).ok, true);
  assert.equal(env.state.totalNativeClicks, 1);
});
console.log(passed.length + " native bridge checks passed");
await writeFile(new URL("./bridge-results.json", import.meta.url), JSON.stringify({ passed }, null, 2) + "\n");
