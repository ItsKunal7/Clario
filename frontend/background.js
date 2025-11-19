// --- NEW CODE for Command Listener (Toggle Side Panel) ---
chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle-clario-sidepanel") {
    // 1. Get the current active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (tab && tab.id) {
      // 2. Check the current state of the Side Panel for this tab
      const options = await chrome.sidePanel.getOptions({ tabId: tab.id });
      
      try {
        if (options && options.path) {
          // If the path is set, the panel is currently open/enabled. We close it.
          await chrome.sidePanel.setOptions({
            tabId: tab.id,
            path: "" // Set path to empty string to close/disable it
          });
        } else {
          // If the path is not set (closed), we open it.
          await chrome.sidePanel.setOptions({
            tabId: tab.id,
            path: "sidepanel.html" // Set the path to open the panel
          });
          
          // Must explicitly call open() when not relying on action.openPanelOnActionClick
          await chrome.sidePanel.open({ tabId: tab.id });
        }
      } catch (error) {
        // Log error but don't stop the extension (fails on chrome:// pages)
        console.warn("Could not toggle Side Panel:", error.message);
      }
    }
  }
});
// --- END NEW CODE ---


// EXISTING LISTENERS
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
