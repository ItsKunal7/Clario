chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "open_popup") {
    if (sender.tab) {
      chrome.storage.local.set({ 
        lastTabId: sender.tab.id,
        popupRequested: true 
      });
    }
    
    sendResponse({ ok: true, message: "Please click the extension icon to open popup" });
  }
  
  return true;
});

chrome.action.onClicked.addListener((tab) => {
  chrome.storage.local.set({ popupRequested: false });
});