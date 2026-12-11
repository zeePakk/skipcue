import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = process.env.SKIPCUE_TEST_ROOT || fileURLToPath(new URL("../", import.meta.url));
const context = await chromium.launchPersistentContext("", {
  executablePath: process.env.CHROME_PATH || chromium.executablePath(),
  headless: true, viewport: { width: 800, height: 600 },
  args: ["--disable-extensions-except=" + root, "--load-extension=" + root, "--disable-background-networking"]
});
const html = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>Local visibility and navigation fixture</title>
<style>body{margin:20px}.html5-video-player{position:relative;width:640px;height:360px;background:#222}button{position:absolute;right:25px;bottom:25px;width:130px;height:40px;pointer-events:auto}video{width:400px;height:240px}</style></head>
<body><div id="player" class="html5-video-player"><video></video><button class="ytp-skip-ad-button">Skip</button></div>
<script>
window.evidence={events:[],phase:"ad"};
document.querySelector("button").addEventListener("click",event=>{
  window.evidence.events.push({trusted:event.isTrusted});
  if(!event.isTrusted)return;
  window.evidence.phase="content";
  document.querySelector("#player").classList.remove("ad-showing");
  event.currentTarget.remove();
});
</script></body></html>`;
await context.route("**/*", route => route.request().url().startsWith("https://www.youtube.com/") ?
  route.fulfill({ status: 200, contentType: "text/html", body: html }) : route.abort());
const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
await worker.evaluate(() => {
  globalThis.fixtureMessages = [];
  chrome.runtime.onMessage.addListener((message, sender) => {
    if(message.type !== "skipcue:native-click") return;
    void chrome.tabs.get(sender.tab.id).then(async tab => {
      const win = await chrome.windows.get(tab.windowId);
      globalThis.fixtureMessages.push({ senderUrl:sender.url, tabUrl:tab.url, sameUrl:sender.url===tab.url, windowFocused:win.focused, windowState:win.state });
    });
  });
});
const page = context.pages()[0] || await context.newPage();
const results = [];
try {
  for(const name of (process.env.SKIPCUE_NAV_CASES?.split(",") || ["baseline","spa-pushstate","spa-replacestate","unfocused-visible-window","minimized-window","background-tab"])){
    await worker.evaluate(() => { globalThis.fixtureMessages=[]; return chrome.storage.local.set({enabled:false}); });
    await page.goto("https://www.youtube.com/?case="+name);
    await page.bringToFront();
    await page.waitForTimeout(300);
    const target = await worker.evaluate(async () => {
      const tabs = await chrome.tabs.query({url:"https://www.youtube.com/*"});
      return { id:tabs[0].id, windowId:tabs[0].windowId };
    });
    if(name.startsWith("spa-")){
      await page.evaluate(name => {
        document.dispatchEvent(new Event("yt-navigate-start"));
        history[name==="spa-pushstate"?"pushState":"replaceState"]({}, "", "/watch?v=next-video&case="+name);
        document.dispatchEvent(new Event("yt-navigate-finish"));
      },name);
    }
    let extraWindow, extraTab;
    if(name==="unfocused-visible-window"){
      extraWindow=await worker.evaluate(async () => {
        const win=await chrome.windows.create({url:"about:blank",focused:true,left:0,top:0,width:500,height:300});
        return win.id;
      });
      await worker.evaluate(id=>chrome.windows.update(id,{focused:false}),target.windowId);
    }
    if(name==="minimized-window")await worker.evaluate(id=>chrome.windows.update(id,{state:"minimized"}),target.windowId);
    if(name==="background-tab")extraTab=await worker.evaluate(async id=>(await chrome.tabs.create({windowId:id,url:"about:blank",active:true})).id,target.windowId);
    const before={
      visibility:await page.evaluate(()=>document.visibilityState),
      window:await worker.evaluate(id=>chrome.windows.get(id),target.windowId)
    };
    await page.evaluate(()=>document.querySelector("#player").classList.add("ad-showing"));
    await worker.evaluate(()=>chrome.storage.local.set({enabled:true}));
    let result;
    try{
      const shouldClick=!["minimized-window","background-tab"].includes(name);
      if(shouldClick){
        await page.waitForFunction(()=>window.evidence.phase==="content",null,{timeout:5500});
        await page.waitForTimeout(300);
        assert.deepEqual(await page.evaluate(()=>window.evidence.events),[{trusted:true}]);
        if(name==="unfocused-visible-window"){
          assert.equal(before.visibility,"visible");
          assert.equal(before.window.focused,false);
          assert.equal((await worker.evaluate(id=>chrome.windows.get(id),target.windowId)).focused,false,"input must not steal window focus");
        }
      }else{
        await page.waitForTimeout(1500);
        assert.deepEqual(await page.evaluate(()=>window.evidence.events),[]);
      }
      result={name,passed:true};
      console.log("PASS "+name);
    }catch(error){
      result={name,passed:false,error:error.message};
      result.status=await worker.evaluate(id=>chrome.tabs.sendMessage(id,{type:"skipcue:status"}),target.id);
      console.log("FAIL "+name+" "+JSON.stringify(result.status));
      console.log("TRACE "+JSON.stringify(await worker.evaluate(()=>globalThis.fixtureMessages.slice(-1))));
    }
    result.visibility=before.visibility;
    result.focused=before.window.focused;
    result.windowState=before.window.state;
    result.messages=await worker.evaluate(()=>globalThis.fixtureMessages);
    results.push(result);
    await worker.evaluate(()=>chrome.storage.local.set({enabled:false}));
    if(extraWindow)await worker.evaluate(id=>chrome.windows.remove(id),extraWindow);
    if(extraTab)await worker.evaluate(id=>chrome.tabs.remove(id),extraTab);
    if(name==="minimized-window")await worker.evaluate(id=>chrome.windows.update(id,{state:"normal",focused:true}),target.windowId);
  }
}catch(error){results.push({name:"harness-error",passed:false,error:error.message});console.error(error.message);}
finally{await context.close();}
const report={version,scope:"Actual extension; fresh isolated Chromium; all YouTube requests intercepted locally. No user profile.",results};
await writeFile(process.env.SKIPCUE_NAV_REPORT||fileURLToPath(new URL("./navigation-results.json",import.meta.url)),JSON.stringify(report,null,2)+"\n");
console.log(results.filter(x=>x.passed).length+" passed, "+results.filter(x=>!x.passed).length+" failed");
if(results.some(x=>!x.passed))process.exitCode=1;
