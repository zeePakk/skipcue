import { createNativeBridge } from "./native-bridge.mjs";

const bridge = createNativeBridge(chrome);
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "skipcue:native-click") return;
  bridge.click(message, sender).then(sendResponse, () => sendResponse({ ok: false, reason: "native-error" }));
  return true;
});
