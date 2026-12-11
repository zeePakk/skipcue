import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const extension = fileURLToPath(new URL("../", import.meta.url));
const fixtureUrl = "https://www.youtube.com/watch?v=skipcue-installed-fixture";
const html = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>Local SkipCue native fixture</title>
<style>body{margin:20px}.html5-video-player{position:relative;width:640px;height:360px;background:#222}.overlay{pointer-events:none}button{position:absolute;right:25px;bottom:25px;width:130px;height:40px;pointer-events:auto}video{width:400px;height:240px}</style></head>
<body><div class="overlay"><div class="html5-video-player ad-showing"><video></video><button class="ytp-skip-ad-button">Skip</button></div></div>
<script>
window.evidence={events:[],mediaWrites:[],phase:"ad"};
const video=document.querySelector("video");
for(const [property,initial] of [["currentTime",7],["playbackRate",1],["muted",false],["volume",1],["src",""]]){
 let value=initial;Object.defineProperty(video,property,{configurable:true,get:()=>value,set:next=>{window.evidence.mediaWrites.push({property,next});value=next;}});
}
Object.defineProperty(video,"duration",{get:()=>30});
document.querySelector("button").addEventListener("click",event=>{
 window.evidence.events.push({trusted:event.isTrusted});
 if(!event.isTrusted)return;
 window.evidence.phase="content";document.querySelector(".html5-video-player").classList.remove("ad-showing");event.currentTarget.remove();
});
</script></body></html>`;
const report = { scope: "Actual unpacked extension and chrome.debugger in a fresh isolated Chromium profile. Every page request intercepted locally; no live YouTube or user profile." };
let context;
try {
  context = await chromium.launchPersistentContext("", {
    executablePath: process.env.CHROME_PATH || chromium.executablePath(),
    headless: true,
    viewport: { width: 800, height: 600 },
    args: ["--disable-extensions-except=" + extension, "--load-extension=" + extension, "--disable-background-networking"]
  });
  await context.route("**/*", route => route.request().url() === fixtureUrl ?
    route.fulfill({ status: 200, contentType: "text/html", body: html }) : route.abort());
  const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 10000 });
  report.workerUrl = worker.url();
  report.manifest = await worker.evaluate(() => ({ version: chrome.runtime.getManifest().version, permissions: chrome.runtime.getManifest().permissions }));
  assert.equal(report.manifest.version, "3.0.2");
  const page = context.pages()[0] || await context.newPage();
  await page.goto(fixtureUrl);
  await page.bringToFront();
  await page.waitForTimeout(800);
  assert.deepEqual(await page.evaluate(() => window.evidence.events), [], "fresh installation must be paused");
  await page.evaluate(() => document.querySelector("button").click());
  assert.deepEqual(await page.evaluate(() => window.evidence.events), [{ trusted: false }]);
  await worker.evaluate(() => chrome.storage.local.set({ enabled: true }));
  try {
    await page.waitForFunction(() => window.evidence.phase === "content", { timeout: 8000 });
  } catch (error) {
    report.debug = await worker.evaluate(async () => {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return {
        tab: tabs[0] && { id: tabs[0].id, active: tabs[0].active, url: tabs[0].url, windowId: tabs[0].windowId },
        window: tabs[0] && await chrome.windows.get(tabs[0].windowId),
        state: await chrome.storage.local.get(null),
        status: tabs[0] && await chrome.tabs.sendMessage(tabs[0].id, { type: "skipcue:status" })
      };
    });
    throw error;
  }
  await page.waitForTimeout(500);
  report.evidence = await page.evaluate(() => window.evidence);
  report.storage = await worker.evaluate(() => chrome.storage.local.get(null));
  report.debugTargets = await worker.evaluate(async () => (await chrome.debugger.getTargets()).filter(target => target.attached).map(target => ({ type: target.type, url: target.url })));
  assert.deepEqual(report.evidence.events, [{ trusted: false }, { trusted: true }]);
  assert.deepEqual(report.evidence.mediaWrites, []);
  assert.equal(report.storage.totalNativeClicks, 1);
  report.passed = true;
  console.log("PASS actual extension starts paused, rejects DOM input in fixture, sends trusted chrome.debugger input, counts one browser click, and leaves video properties untouched.");
} catch (error) {
  report.passed = false; report.error = error.message;
  console.error("FAIL actual extension: " + error.message);
  if (report.debug) console.error(JSON.stringify(report.debug));
  process.exitCode = 1;
} finally {
  await context?.close();
  await writeFile(new URL("./installed-extension-results.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
}
