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
const html = String.raw`<!doctype html><html><head><meta charset="utf-8"><title>Local lifecycle fixture</title>
<style>body{margin:20px}.html5-video-player{position:relative;width:640px;height:360px;background:#222}button{position:absolute;right:25px;bottom:25px;width:130px;height:40px;pointer-events:auto}video{width:400px;height:240px}</style></head>
<body><div id="wrapper"><div id="player" class="html5-video-player ad-showing"><video></video><button class="ytp-skip-ad-button">Skip</button></div></div>
<script>
const testCase=new URL(location.href).searchParams.get("case");
window.evidence={events:[],mediaWrites:[],phase:"ad"};
const player=document.querySelector("#player"),button=document.querySelector("button"),video=document.querySelector("video");
let adIndex=1;
for(const [property,initial] of [["currentTime",7],["playbackRate",1],["muted",false],["volume",1],["src",""]]){
 let value=initial;Object.defineProperty(video,property,{configurable:true,get:()=>value,set:next=>{window.evidence.mediaWrites.push({property,next});value=next;}});
}
Object.defineProperty(video,"duration",{get:()=>30});
Object.defineProperty(video,"currentSrc",{get:()=>"https://fixture.invalid/ad-"+adIndex});
if(testCase==="media-change-pod")video.setAttribute("src","https://fixture.invalid/ad-1");
if(testCase==="transparent-warning"){
 const warning=document.createElement("div");warning.className="yt-enforcement-message-view-model";
 warning.textContent="Ad blockers violate YouTube's Terms of Service";
 warning.style.cssText="position:fixed;inset:0;opacity:0;pointer-events:none";document.body.append(warning);
}
if(testCase==="aria-hidden-control")document.querySelector("#wrapper").setAttribute("aria-hidden","true");
if(testCase==="inactive-first-player"){
 const hidden=document.createElement("div");hidden.className="html5-video-player";hidden.style.display="none";document.body.prepend(hidden);
}
if(testCase.startsWith("cache-restore")||testCase==="aborted-navigation")player.classList.remove("ad-showing");
button.addEventListener("click",event=>{
 window.evidence.events.push({trusted:event.isTrusted});
 if(!event.isTrusted)return;
 const count=window.evidence.events.filter(x=>x.trusted).length;
 if((testCase==="four-ad-pod"||testCase==="media-change-pod")&&count<4){
   if(testCase==="four-ad-pod"){button.hidden=true;setTimeout(()=>{button.hidden=false;},1400);}
   else {adIndex++;video.setAttribute("src","https://fixture.invalid/ad-"+adIndex);}
   return;
 }
 window.evidence.phase="content";player.classList.remove("ad-showing");button.remove();
});
</script></body></html>`;
await context.route("**/*", route => route.request().url().startsWith("https://www.youtube.com/watch?") ?
  route.fulfill({ status: 200, contentType: "text/html", body: html }) : route.abort());
const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker");
const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
const page = context.pages()[0] || await context.newPage();
const results = [];
try {
  const cases = process.env.SKIPCUE_LIFECYCLE_CASES?.split(",") || ["baseline","four-ad-pod","media-change-pod","cache-restore","cache-restore-disabled","hash-fragment","transparent-warning","aria-hidden-control","inactive-first-player","aborted-navigation"];
  for (const name of cases) {
    await worker.evaluate(() => chrome.storage.local.set({ enabled: false }));
    const url="https://www.youtube.com/watch?v=local-fixture&case="+name+(name==="hash-fragment"?"#t=10":"");
    await page.goto(url);
    await page.bringToFront();
    await page.waitForTimeout(300);
    await worker.evaluate(() => chrome.storage.local.set({ enabled: true }));
    if(name.startsWith("cache-restore")){
      await page.waitForTimeout(500);
      await page.evaluate(()=>{
        window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));
        document.querySelector("#player").classList.add("ad-showing");
      });
      if(name==="cache-restore-disabled")await worker.evaluate(()=>chrome.storage.local.set({enabled:false}));
      await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
    }
    if(name==="aborted-navigation"){
      await page.waitForTimeout(400);
      await page.evaluate(()=>{
        document.dispatchEvent(new Event("yt-navigate-start"));
        document.querySelector("#player").classList.add("ad-showing");
      });
    }
    let result;
    try {
      if(name==="cache-restore-disabled"){
        await page.waitForTimeout(1000);
        assert.deepEqual(await page.evaluate(()=>window.evidence.events),[]);
        results.push({name,passed:true,clicks:0});
        console.log("PASS "+name);
        continue;
      }
      await page.waitForFunction(()=>window.evidence.phase==="content",null,{timeout:name.includes("pod")?10000:6500});
      await page.waitForTimeout(200);
      const evidence=await page.evaluate(()=>window.evidence);
      assert.deepEqual(evidence.mediaWrites,[]);
      assert.ok(evidence.events.every(x=>x.trusted));
      assert.equal(evidence.events.length,name.includes("pod")?4:1);
      result={name,passed:true,clicks:evidence.events.length};
      console.log("PASS "+name);
    } catch(error){
      result={name,passed:false,error:error.message,evidence:await page.evaluate(()=>window.evidence)};
      result.status=await worker.evaluate(async()=>{
        const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
        return chrome.tabs.sendMessage(tab.id,{type:"skipcue:status"});
      });
      console.log("FAIL "+name+" "+JSON.stringify(result.status)+" clicks="+result.evidence.events.length);
    }
    results.push(result);
  }
} finally {await context.close();}
const report={version,scope:"Actual unpacked extension on intercepted local fixtures; BFCache lifecycle events simulated. No live YouTube.",results};
await writeFile(process.env.SKIPCUE_LIFECYCLE_REPORT||fileURLToPath(new URL("./lifecycle-results.json",import.meta.url)),JSON.stringify(report,null,2)+"\n");
console.log(results.filter(x=>x.passed).length+" passed, "+results.filter(x=>!x.passed).length+" failed");
if(results.some(x=>!x.passed))process.exitCode=1;
