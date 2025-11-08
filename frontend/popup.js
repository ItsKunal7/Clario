const API_BASE = "http://127.0.0.1:8000";
const USER_ID = "user_" + Date.now(); 

// DOM ELEMENTS 
const inputText = document.getElementById("inputText");
const resultDiv = document.getElementById("result") || document.querySelector(".summary-output");
const lengthSelect = document.getElementById("lengthSelect");
const methodSelect = document.getElementById("methodSelect");
const languageSelect = document.getElementById("languageSelect");
const highlightsSection = document.getElementById("highlightsSection");
const highlightsDiv = document.getElementById("highlights");
const entitiesSection = document.getElementById("entitiesSection");
const entitiesDiv = document.getElementById("entities");
const biasSection = document.getElementById("biasSection");
const biasChart = document.getElementById("biasChart");
const biasDetails = document.getElementById("biasDetails");
const shareModal = document.getElementById("shareModal");
const citationModal = document.getElementById("citationModal");
const loadingSpinner = document.getElementById("loadingSpinner");
const toast = document.getElementById("toast");
const preferencesSection = document.getElementById("preferencesSection");
const preferencesList = document.getElementById("preferencesList");

// Theme Elements
const themeToggle = document.getElementById("themeToggle");
const themeCheckbox = document.getElementById("themeCheckbox");
const helpIcon = document.getElementById("helpIcon");

// Sidepanel Elements
const historyBtn = document.getElementById("historyBtn");

let currentSummary = "";
let currentUrl = "";

// Initialization //

// Detect browser theme preference
function getBrowserTheme() {
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  // Default to light if no preference detected
  return 'light';
}

// Load theme preference
function loadTheme() {
  chrome.storage.local.get(["theme", "themeManuallySet"], (data) => {
    let theme;
    
    // If user has manually set a preference, use it
    if (data.themeManuallySet && data.theme) {
      theme = data.theme;
    } else {
      // Otherwise, detect browser theme preference, default to light
      theme = getBrowserTheme();
    }
    
    const isLight = theme === "light";
    if (isLight) {
      document.body.classList.add('light');
      if (themeCheckbox) themeCheckbox.checked = true;
    } else {
      document.body.classList.remove('light');
      if (themeCheckbox) themeCheckbox.checked = false;
    }
  });
  
  // Listen for browser theme changes
  if (window.matchMedia) {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', (e) => {
      // Only update if user hasn't manually set a preference
      chrome.storage.local.get(["themeManuallySet"], (data) => {
        if (!data.themeManuallySet) {
          loadTheme();
        }
      });
    });
  }
}

// Toggle theme
function toggleTheme() {
  const isLight = document.body.classList.contains('light');
  const newTheme = isLight ? "dark" : "light";
  
  if (isLight) {
    document.body.classList.remove('light');
  } else {
    document.body.classList.add('light');
  }
  
  // Save theme and mark it as manually set by user
  chrome.storage.local.set({ 
    theme: newTheme,
    themeManuallySet: true 
  });
}

// Theme toggle event listener
if (themeCheckbox) {
  themeCheckbox.addEventListener("change", toggleTheme);
}

// Help icon click handler
if (helpIcon) {
  helpIcon.addEventListener("click", () => {
    // You can add help modal or link here
    showToast("Help: Paste text or URL to get started!");
  });
}

// History button - opens sidepanel
let history = [];

// Open sidepanel when history button is clicked
function openSidePanel() {
  console.log("Opening sidepanel...");
  
  // Send message to background script to open sidepanel
  // Popups may not have direct access to sidePanel API
  chrome.runtime.sendMessage({ action: "open_sidepanel" }, (response) => {
    if (chrome.runtime.lastError) {
      console.error("Error opening side panel:", chrome.runtime.lastError);
      showToast("Error opening history panel. Please try again.");
    } else if (response && response.ok) {
      console.log("Sidepanel opened successfully");
    } else if (response && response.error) {
      console.error("Error:", response.error);
      showToast("Error: " + response.error);
    }
  });
}

if (historyBtn) {
  historyBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    console.log("History button clicked");
    openSidePanel();
  });
} else {
  console.error("History button not found!");
}


// Listen for history item loading from sidepanel
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.pendingHistoryItem) {
    const item = changes.pendingHistoryItem.newValue;
    if (item) {
      loadHistoryItemFromSidepanel(item);
      // Clear the pending item
      chrome.storage.local.remove("pendingHistoryItem");
    }
  }
});

function loadHistoryItemFromSidepanel(item) {
  if (!item) return;
  
  // Load the summary into the result div
  resultDiv.textContent = item.summary;
  currentSummary = item.summary;
  
  // Load the input if it was text (not URL)
  if (item.input && !item.url) {
    inputText.value = item.input;
    currentUrl = "";
  } else if (item.url) {
    inputText.value = item.url;
    currentUrl = item.url;
  }
  
  showToast("History item loaded");
}

// History management - save to chrome.storage.local
function saveToHistory(summary, input, url = "") {
  if (!summary || !summary.trim()) return;
  
  const historyItem = {
    id: Date.now(),
    summary: summary.trim(),
    input: input.substring(0, 200), // Store first 200 chars of input
    url: url || "",
    timestamp: new Date().toISOString(),
    date: new Date().toLocaleDateString(),
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };
  
  // Save to chrome.storage.local (persistent local cache)
  chrome.storage.local.get(["history", "historyLimit"], (data) => {
    try {
      const existingHistory = data.history || [];
      // Remove duplicate if same summary exists
      const filteredHistory = existingHistory.filter(item => item.summary !== historyItem.summary);
      // Add to beginning of array
      filteredHistory.unshift(historyItem);
      // Keep only items up to the limit
      const limit = data.historyLimit || 100;
      const limitedHistory = filteredHistory.slice(0, limit);
      
      chrome.storage.local.set({ history: limitedHistory }, () => {
        if (chrome.runtime.lastError) {
          console.error("Error saving history:", chrome.runtime.lastError);
        }
      });
    } catch (error) {
      console.error("Error processing history:", error);
    }
  });
}

// Load theme on startup
loadTheme();

// Listen for history item loading from sidepanel
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.pendingHistoryItem) {
    const item = changes.pendingHistoryItem.newValue;
    if (item) {
      loadHistoryItemFromSidepanel(item);
      chrome.storage.local.remove("pendingHistoryItem");
    }
  }
});

// Load selected text from page
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (!tabs[0]) return;
  
  // Get current URL
  currentUrl = tabs[0].url;
  
  // Try to get selected text
  chrome.scripting.executeScript({
    target: { tabId: tabs[0].id },
    func: () => window.getSelection().toString()
  }, (res) => {
    if (res && res[0] && res[0].result) {
      inputText.value = res[0].result;
    }
  });
});

// Load user preferences
loadUserPreferences();

// HELPER FUNCTIONS 

function showLoading(show = true) {
  loadingSpinner.style.display = show ? "block" : "none";
}

function showToast(message, duration = 2000) {
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), duration);
}

function hideAllSections() {
  highlightsSection.style.display = "none";
  entitiesSection.style.display = "none";
  biasSection.style.display = "none";
}

async function callApi(endpoint, body) {
  try {
    const response = await fetch(`${API_BASE}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await response.json();
    return data;
  } catch (error) {
    return { error: "Failed to connect to backend. Make sure it's running on port 8000." };
  }
}

function isUrl(text) {
  try {
    new URL(text);
    return true;
  } catch {
    return false;
  }
}

// FEATURE 1: SUMMARIZATION 

document.getElementById("summarizeBtn").addEventListener("click", async () => {
  const text = inputText.value.trim();
  if (!text) return showToast("Please enter some text or URL");
  
  hideAllSections();
  showLoading(true);
  resultDiv.textContent = "Summarizing...";
  
  try {
    const length = lengthSelect.value;
    const method = methodSelect.value;
    const language = languageSelect.value;
    
    let data;
    
    // Check if input is URL or text
    if (isUrl(text)) {
      // Summarize URL
      data = await callApi("summarize_url", {
        url: text,
        length,
        method,
        language
      });
      currentUrl = text;
    } else {
      // Check if multi-language
      if (language !== "en") {
        data = await callApi("summarize_multilingual", {
          text,
          target_language: language
        });
      } else {
        data = await callApi("summarize_text", {
          text,
          length,
          method
        });
      }
    }
    
    if (data.error) {
      resultDiv.textContent = "Error: " + data.error;
    } else {
      currentSummary = data.summary || "";
      resultDiv.textContent = currentSummary;
      
      // Save to history
      if (currentSummary) {
        saveToHistory(currentSummary, text, currentUrl || "");
      }
      
      // Show highlights if available
      if (data.highlights && data.highlights.length > 0) {
        highlightsDiv.innerHTML = "";
        data.highlights.forEach(h => {
          const chip = document.createElement("div");
          chip.className = "chip";
          chip.textContent = h;
          highlightsDiv.appendChild(chip);
        });
        highlightsSection.style.display = "block";
      }
      
      // Log user interaction for RL
      if (currentUrl) {
        logUserAction("summarize", currentUrl, 1);
      }
      
      showToast("Summary generated!");
    }
  } catch (error) {
    resultDiv.textContent = "Error: " + error.message;
  } finally {
    showLoading(false);
  }
});

// FEATURE 2: BIAS CHECK 

document.getElementById("biasBtn").addEventListener("click", async () => {
  const text = inputText.value.trim();
  if (!text) return showToast("Please enter some text");
  
  hideAllSections();
  showLoading(true);
  resultDiv.textContent = "Analyzing bias...";
  
  try {
    const data = await callApi("check_bias", { text });
    
    if (data.error) {
      resultDiv.textContent = "Error: " + data.error;
    } else {
      // Display bias analysis
      const factual = data.factual_percentage || 0;
      const biased = data.biased_percentage || 0;
      
      resultDiv.textContent = data.analysis || "Analysis complete";
      
      // Show bias chart
      biasChart.innerHTML = `
        <div class="bias-factual" style="width: ${factual}%">${factual}%</div>
        <div class="bias-biased" style="width: ${biased}%">${biased}%</div>
      `;
      
      biasDetails.innerHTML = `
        <strong>Factual Content:</strong> ${factual}%<br>
        <strong>Biased Content:</strong> ${biased}%<br>
        <strong>Bias Indicators:</strong> ${data.bias_indicators || 0} found
      `;
      
      biasSection.style.display = "block";
      showToast("✅ Bias analysis complete!");
    }
  } catch (error) {
    resultDiv.textContent = "Error: " + error.message;
  } finally {
    showLoading(false);
  }
});

// FEATURE 3: ENTITY EXTRACTION 

document.getElementById("entitiesBtn").addEventListener("click", async () => {
  const text = inputText.value.trim();
  if (!text) return showToast("Please enter some text");
  
  hideAllSections();
  showLoading(true);
  resultDiv.textContent = "Extracting entities...";
  
  try {
    const data = await callApi("extract_entities", { text });
    
    if (data.error) {
      resultDiv.textContent = "Error: " + data.error;
    } else {
      const entities = data.entities || [];
      
      resultDiv.textContent = `Found ${entities.length} entities`;
      
      // Display entities
      entitiesDiv.innerHTML = "";
      entities.forEach(([entity, type]) => {
        const chip = document.createElement("div");
        chip.className = "chip entity-chip";
        chip.textContent = `${entity} (${type})`;
        chip.title = "Click to see connections";
        chip.onclick = () => showEntityConnections(entity);
        entitiesDiv.appendChild(chip);
      });
      
      entitiesSection.style.display = "block";
      showToast(`✅ Found ${entities.length} entities!`);
    }
  } catch (error) {
    resultDiv.textContent = "Error: " + error.message;
  } finally {
    showLoading(false);
  }
});

async function showEntityConnections(entityName) {
  showLoading(true);
  
  try {
    const response = await fetch(`${API_BASE}/entity_connections/${encodeURIComponent(entityName)}`);
    const data = await response.json();
    
    if (data.connections && data.connections.found) {
      const conn = data.connections;
      resultDiv.innerHTML = `
        <strong>Entity:</strong> ${conn.name || entityName}<br>
        <strong>Type:</strong> ${conn.type || "Unknown"}<br>
        <strong>Related:</strong> ${(conn.related_entities || []).slice(0, 5).join(", ")}
      `;
      showToast("✅ Entity connections loaded!");
    } else {
      showToast("No connections found for this entity");
    }
  } catch (error) {
    showToast("Error loading connections");
  } finally {
    showLoading(false);
  }
}

// FEATURE 4: SENTIMENT ANALYSIS

document.getElementById("sentimentBtn").addEventListener("click", async () => {
  const text = inputText.value.trim();
  if (!text) return showToast("Please enter some text");
  
  hideAllSections();
  showLoading(true);
  resultDiv.textContent = "Analyzing sentiment...";
  
  try {
    const data = await callApi("detect_sentiment", { text });
    
    if (data.error) {
      resultDiv.textContent = "Error: " + data.error;
    } else {
      const emoji = {
        "POSITIVE": "😊",
        "NEGATIVE": "😞",
        "NEUTRAL": "😐"
      }[data.sentiment] || "🤔";
      
      resultDiv.innerHTML = `
        <div style="font-size: 48px; text-align: center; margin: 20px 0;">${emoji}</div>
        <strong>Sentiment:</strong> ${data.sentiment}<br>
        <strong>Score:</strong> ${data.score || 0}<br>
        <strong>Polarity:</strong> ${data.polarity || 0}
      `;
      
      showToast("✅ Sentiment analyzed!");
    }
  } catch (error) {
    resultDiv.textContent = "Error: " + error.message;
  } finally {
    showLoading(false);
  }
});

// FEATURE 5: CITATION GENERATOR 

document.getElementById("citationBtn").addEventListener("click", () => {
  if (!currentUrl && !isUrl(inputText.value.trim())) {
    return showToast("Please enter a URL first or summarize a URL");
  }
  
  citationModal.style.display = "flex";
});

document.getElementById("closeCitationModal").addEventListener("click", () => {
  citationModal.style.display = "none";
});

document.getElementById("generateCitationBtn").addEventListener("click", async () => {
  const url = currentUrl || inputText.value.trim();
  const style = document.getElementById("citationStyle").value;
  
  showLoading(true);
  
  try {
    const data = await callApi("generate_citation", { url, style });
    
    if (data.error) {
      document.getElementById("citationResult").textContent = "Error: " + data.error;
    } else {
      document.getElementById("citationResult").textContent = data.citation || "";
      showToast("✅ Citation generated!");
    }
  } catch (error) {
    document.getElementById("citationResult").textContent = "Error: " + error.message;
  } finally {
    showLoading(false);
  }
});

// FEATURE 6: UPDATE CHECK

document.getElementById("updateBtn").addEventListener("click", async () => {
  const text = inputText.value.trim();
  
  if (!isUrl(text) && !currentUrl) {
    return showToast("Please enter a URL to check for updates");
  }
  
  const url = isUrl(text) ? text : currentUrl;
  
  hideAllSections();
  showLoading(true);
  resultDiv.textContent = "Checking for updates...";
  
  try {
    const data = await callApi("check_updates", { url });
    
    if (data.error) {
      resultDiv.textContent = "Error: " + data.error;
    } else {
      const hasUpdates = data.has_updates ? "✅ Yes" : "❌ No";
      
      resultDiv.innerHTML = `
        <strong>URL:</strong> ${url}<br>
        <strong>Has Updates:</strong> ${hasUpdates}<br>
        <strong>Last Modified:</strong> ${data.last_modified || "N/A"}<br>
        <strong>Published:</strong> ${data.published_date || "N/A"}<br>
        <br>${data.message || ""}
      `;
      
      showToast(data.has_updates ? "🔄 Article has updates!" : "✅ No updates found");
    }
  } catch (error) {
    resultDiv.textContent = "Error: " + error.message;
  } finally {
    showLoading(false);
  }
});

// FEATURE 7: MULTI-LANGUAGE

document.getElementById("translateBtn").addEventListener("click", async () => {
  const text = inputText.value.trim();
  if (!text) return showToast("Please enter some text");
  
  const targetLang = languageSelect.value;
  if (targetLang === "en") return showToast("Select a different language first");
  
  hideAllSections();
  showLoading(true);
  resultDiv.textContent = "Translating and summarizing...";
  
  try {
    const data = await callApi("summarize_multilingual", {
      text,
      target_language: targetLang
    });
    
    if (data.error) {
      resultDiv.textContent = "Error: " + data.error;
    } else {
      currentSummary = data.summary || "";
      resultDiv.textContent = `[${data.language || targetLang}] ${currentSummary}`;
      showToast(`✅ Translated to ${targetLang}!`);
    }
  } catch (error) {
    resultDiv.textContent = "Error: " + error.message;
  } finally {
    showLoading(false);
  }
});

// FEATURE 8: SHARE FUNCTIONALITY 

document.getElementById("shareBtn").addEventListener("click", () => {
  if (!currentSummary) {
    return showToast("Generate a summary first!");
  }
  shareModal.style.display = "flex";
});

document.getElementById("closeShareModal").addEventListener("click", () => {
  shareModal.style.display = "none";
});

// Share button handlers
document.querySelectorAll(".share-btn").forEach(btn => {
  btn.addEventListener("click", async () => {
    const platform = btn.getAttribute("data-platform");
    
    showLoading(true);
    
    try {
      // Map "x" to "twitter" for API compatibility
      const apiPlatform = platform === "x" ? "twitter" : platform;
      
      const data = await callApi("share_summary", {
        summary: currentSummary,
        platform: apiPlatform
      });
      
      if (data.error) {
        showToast("Error: " + data.error);
      } else {
        if (platform === "clipboard") {
          // Copy to clipboard
          await navigator.clipboard.writeText(currentSummary);
          showToast("✅ Copied to clipboard!");
        } else {
          // Open share URL 
          if (data.url) {
            chrome.tabs.create({ url: data.url });
            const platformName = platform === "x" ? "X" : platform.charAt(0).toUpperCase() + platform.slice(1);
            showToast(`✅ Opening ${platformName}...`);
          }
        }
        shareModal.style.display = "none";
      }
    } catch (error) {
      showToast("Error sharing: " + error.message);
    } finally {
      showLoading(false);
    }
  });
}); 

// FEATURE 9: USER PREFERENCE LEARNING

async function logUserAction(action, url, reward = 1) {
  try {
    await callApi("log_click", {
      user_id: USER_ID,
      action,
      source_url: url,
      reward
    });
  } catch (error) {
    console.error("Failed to log preference:", error);
  }
}

async function loadUserPreferences() {
  try {
    const data = await callApi("get_preferences", {
      user_id: USER_ID,
      top_n: 5
    });
    
    if (data.preferences && data.preferences.length > 0) {
      preferencesList.innerHTML = "";
      
      data.preferences.forEach(pref => {
        const item = document.createElement("div");
        item.className = "preference-item";
        item.innerHTML = `
          <span class="preference-source">${pref.source}</span>
          <span class="preference-score">${Math.round(pref.preference_score * 100)}%</span>
        `;
        preferencesList.appendChild(item);
      });
      
      preferencesSection.style.display = "block";
    }
  } catch (error) {
    console.error("Failed to load preferences:", error);
  }
}

// COPY RESULT BUTTON 

document.getElementById("copyResultBtn").addEventListener("click", async () => {
  const text = resultDiv.textContent || "";
  if (!text.trim()) return showToast("Nothing to copy");
  
  try {
    await navigator.clipboard.writeText(text.trim());
    showToast("📋 Copied to clipboard!");
  } catch {
    showToast("Failed to copy");
  }
});

// KEYBOARD SHORTCUTS 

document.addEventListener("keydown", (e) => {
  // Ctrl/Cmd + Enter to summarize
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    document.getElementById("summarizeBtn").click();
  }
  
  // Escape to close modals
  if (e.key === "Escape") {
    shareModal.style.display = "none";
    citationModal.style.display = "none";
    if (historySettingsModal) historySettingsModal.style.display = "none";
  }
});

// AUTO-SAVE INPUT 
inputText.addEventListener("input", () => {
  // Only auto-save if enabled in settings
  chrome.storage.local.get(["autoSaveInput"], (data) => {
    if (data.autoSaveInput !== false) {
  chrome.storage.local.set({ savedText: inputText.value });
    }
  });
});

// Restore saved text
chrome.storage.local.get(["savedText", "autoSaveInput"], (data) => {
  if (data.autoSaveInput !== false && data.savedText && !inputText.value) {
    inputText.value = data.savedText;
  }
});
