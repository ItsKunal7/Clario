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
  
  if (msg.action === "open_sidepanel") {
    // Gets all windows and find a normal (browser) window, ignore popup windows which have type 'popup' or 'panel'
    chrome.windows.getAll((windows) => {
      // Finds the first normal window (browser window, not popup or panel)
      const normalWindow = windows.find(w => w.type === 'normal');
      
      if (normalWindow) {
        // Open sidepanel in the browser window (not popup or panel)
        chrome.sidePanel.open({ windowId: normalWindow.id }, () => {
          if (chrome.runtime.lastError) {
            console.error("Error opening sidepanel:", chrome.runtime.lastError);
            sendResponse({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            console.log("Sidepanel opened successfully in window", normalWindow.id);
            sendResponse({ ok: true });
          }
        });
      } else {
        // If theres no normal window found, trys to getLastFocused as fallback (should be the main browser window)
        chrome.windows.getLastFocused((window) => {
          if (window) {
            chrome.sidePanel.open({ windowId: window.id }, () => {
              if (chrome.runtime.lastError) {
                console.error("Error opening sidepanel:", chrome.runtime.lastError);
                sendResponse({ ok: false, error: chrome.runtime.lastError.message });
              } else {
                sendResponse({ ok: true });
              }
            });
          } else {
            sendResponse({ ok: false, error: "No browser window found" });
          }
        });
      }
    });
    return true; // Keeps the channel open for async response
  }
  
  if (msg.action === "loadHistoryItem") {
    // Stores the history item for popup to load
    chrome.storage.local.set({ 
      pendingHistoryItem: msg.item 
    });
    sendResponse({ ok: true });
  }
  
  return true;
});

chrome.action.onClicked.addListener((tab) => {
  chrome.storage.local.set({ popupRequested: false });
});