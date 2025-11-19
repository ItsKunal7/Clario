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
const historySettingsModal = document.getElementById("historySettingsModal");
const loadingSpinner = document.getElementById("loadingSpinner");
const toast = document.getElementById("toast");
const historyList = document.getElementById("historyList");

// Theme Elements
const themeToggle = document.getElementById("themeToggle");
const themeCheckbox = document.getElementById("themeCheckbox");
const helpIcon = document.getElementById("helpIcon");
const openShortcutsBtn = document.getElementById("openShortcutsBtn"); // <-- NEW

let currentSummary = "";
let currentUrl = "";
let history = [];

// Initialization //

// Detect browser theme preference
function getBrowserTheme() {
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'light';
}

// Load theme preference
function loadTheme() {
  chrome.storage.local.get(["theme", "themeManuallySet"], (data) => {
    let theme;
    
    if (data.themeManuallySet && data.theme) {
      theme = data.theme;
    } else {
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
  
  if (window.matchMedia) {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', (e) => {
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
  
  chrome.storage.local.set({ 
    theme: newTheme,
    themeManuallySet: true 
  });
}

if (themeCheckbox) {
  themeCheckbox.addEventListener("change", toggleTheme);
}

if (helpIcon) {
  helpIcon.addEventListener("click", () => {
    showToast("Help: Paste text or URL to get started!");
  });
}

// Open Chrome's Keyboard Shortcut Settings <-- NEW
if (openShortcutsBtn) {
  openShortcutsBtn.addEventListener("click", () => {
    // This command is the standard way to open the Chrome shortcuts page
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    showToast("Opening Chrome Shortcuts page...");
  });
}

// History management
function loadHistory() {
  chrome.storage.local.get(["history"], (data) => {
    try {
      history = data.history || [];
      renderHistory();
    } catch (error) {
      console.error("Error loading history:", error);
      history = [];
      renderHistory();
    }
  });
}

function renderHistory() {
  if (!historyList) return;
  
  if (history.length === 0) {
    historyList.innerHTML = '<div class="history-empty">No history yet</div>';
    return;
  }
  
  try {
    historyList.innerHTML = history.map(item => {
      const preview = item.summary.substring(0, 120) + (item.summary.length > 120 ? '...' : '');
      const title = item.input || item.url || 'Summary';
      const displayTitle = title.length > 80 ? title.substring(0, 80) + '...' : title;
      
      return `
        <div class="history-item" data-id="${item.id}">
          <div class="history-item-title">${escapeHtml(displayTitle)}</div>
          <div class="history-item-preview">${escapeHtml(preview)}</div>
          <div class="history-item-meta">
            <span class="history-item-date">${item.date} ${item.time}</span>
          </div>
        </div>
      `;
    }).join('');
    
    historyList.querySelectorAll('.history-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation(); // Prevent triggering any parent clicks
        const id = parseInt(item.getAttribute('data-id'));
        // Remove previous selection
        historyList.querySelectorAll('.history-item').forEach(i => i.classList.remove('selected'));
        // Add selection to clicked item
        item.classList.add('selected');
        loadHistoryItem(id);
      });
    });
  } catch (error) {
    console.error("Error rendering history:", error);
    historyList.innerHTML = '<div class="history-empty">Error loading history</div>';
  }
}

function loadHistoryItem(id) {
  const item = history.find(h => h.id === id);
  if (!item) {
    showToast("History item not found");
    return;
  }
  
  try {
    resultDiv.textContent = item.summary;
    currentSummary = item.summary;
    
    if (item.input && !item.url) {
      inputText.value = item.input;
      currentUrl = "";
    } else if (item.url) {
      inputText.value = item.url;
      currentUrl = item.url;
    }
    
    showToast("History item loaded");
  } catch (error) {
    console.error("Error loading history item:", error);
    showToast("Error loading history item");
  }
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// History management - save to chrome.storage.local
function saveToHistory(summary, input, url = "") {
  if (!summary || !summary.trim()) return;
  
  const historyItem = {
    id: Date.now(),
    summary: summary.trim(),
    input: input.substring(0, 200),
    url: url || "",
    timestamp: new Date().toISOString(),
    date: new Date().toLocaleDateString(),
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };
  
  chrome.storage.local.get(["history", "historyLimit"], (data) => {
    try {
      const existingHistory = data.history || [];
      const filteredHistory = existingHistory.filter(item => item.summary !== historyItem.summary);
      filteredHistory.unshift(historyItem);
      const limit = data.historyLimit || 100;
      const limitedHistory = filteredHistory.slice(0, limit);
      
      chrome.storage.local.set({ history: limitedHistory }, () => {
        if (chrome.runtime.lastError) {
          console.error("Error saving history:", chrome.runtime.lastError);
        } else {
          history = limitedHistory;
          renderHistory();
        }
      });
    } catch (error) {
      console.error("Error processing history:", error);
    }
  });
}

// Load selected text from page
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (!tabs[0]) return;
  
  currentUrl = tabs[0].url;
  
  chrome.scripting.executeScript({
    target: { tabId: tabs[0].id },
    func: () => window.getSelection().toString()
  }, (res) => {
    if (res && res[0] && res[0].result) {
      inputText.value = res[0].result;
    }
  });
});

// HELPER FUNCTIONS 

function showLoading(show = true) {
  if (loadingSpinner) loadingSpinner.style.display = show ? "block" : "none";
}

function showToast(message, duration = 2000) {
  if (toast) {
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), duration);
  }
}

function hideAllSections() {
  if (highlightsSection) highlightsSection.style.display = "none";
  if (entitiesSection) entitiesSection.style.display = "none";
  if (biasSection) biasSection.style.display = "none";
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
    
    if (isUrl(text)) {
      data = await callApi("summarize_url", {
        url: text,
        length,
        method,
        language
      });
      currentUrl = text;
    } else {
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
      
      if (currentSummary) {
        saveToHistory(currentSummary, text, currentUrl || "");
      }
      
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
      const factual = data.factual_percentage || 0;
      const biased = data.biased_percentage || 0;
      
      resultDiv.textContent = data.analysis || "Analysis complete";
      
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

document.querySelectorAll(".share-btn").forEach(btn => {
  btn.addEventListener("click", async () => {
    const platform = btn.getAttribute("data-platform");
    
    showLoading(true);
    
    try {
      const apiPlatform = platform === "x" ? "twitter" : platform;
      
      const data = await callApi("share_summary", {
        summary: currentSummary,
        platform: apiPlatform
      });
      
      if (data.error) {
        showToast("Error: " + data.error);
      } else {
        if (platform === "clipboard") {
          await navigator.clipboard.writeText(currentSummary);
          showToast("✅ Copied to clipboard!");
        } else {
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
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    document.getElementById("summarizeBtn").click();
  }
  
  if (e.key === "Escape") {
    shareModal.style.display = "none";
    citationModal.style.display = "none";
    if (historySettingsModal) historySettingsModal.style.display = "none";
  }
});

// AUTO-SAVE INPUT 
inputText.addEventListener("input", () => {
  chrome.storage.local.get(["autoSaveInput"], (data) => {
    if (data.autoSaveInput !== false) {
      chrome.storage.local.set({ savedText: inputText.value });
    }
  });
});

chrome.storage.local.get(["savedText", "autoSaveInput"], (data) => {
  if (data.autoSaveInput !== false && data.savedText && !inputText.value) {
    inputText.value = data.savedText;
  }
});

// FEATURE: HISTORY SETTINGS MODAL

// DOM Elements for history settings
const closeHistorySettingsModal = document.getElementById("closeHistorySettingsModal");
const clearHistoryModalBtn = document.getElementById("clearHistoryModalBtn");
const exportHistoryModalBtn = document.getElementById("exportHistoryModalBtn");
const historyLimitModalSelect = document.getElementById("historyLimitModalSelect");
const historyBtn = document.getElementById("historyBtn");

// Function to open history settings modal
function openHistorySettingsModal() {
  if (historySettingsModal) {
    // Update the limit display
    chrome.storage.local.get(["historyLimit"], (data) => {
      const limit = data.historyLimit || 100;
      if (historyLimitModalSelect) historyLimitModalSelect.value = limit;
      const modalDescription = document.querySelector("#historySettingsModal .history-settings-option:last-child .history-settings-description");
      if (modalDescription) modalDescription.textContent = `Maximum number of items to keep (currently: ${limit})`;
    });
    historySettingsModal.style.display = "flex";
  }
}

// History settings button in history section
if (historyBtn) {
  historyBtn.addEventListener("click", () => {
    openHistorySettingsModal();
  });
}

// Close history settings modal
if (closeHistorySettingsModal) {
  closeHistorySettingsModal.addEventListener("click", () => {
    if (historySettingsModal) {
      historySettingsModal.style.display = "none";
    }
  });
}

// Close modal when clicking outside
if (historySettingsModal) {
  historySettingsModal.addEventListener("click", (e) => {
    if (e.target === historySettingsModal) {
      historySettingsModal.style.display = "none";
    }
  });
}

// Clear history from modal
if (clearHistoryModalBtn) {
  clearHistoryModalBtn.addEventListener("click", () => {
    if (confirm("Are you sure you want to clear all history? This action cannot be undone.")) {
      chrome.storage.local.set({ history: [] }, () => {
        history = [];
        renderHistory();
        if (historySettingsModal) {
          historySettingsModal.style.display = "none";
        }
        showToast("History cleared successfully");
      });
    }
  });
}

// Export history from modal
if (exportHistoryModalBtn) {
  exportHistoryModalBtn.addEventListener("click", () => {
    if (history.length === 0) {
      showToast("No history to export");
      return;
    }
    
    const dataStr = JSON.stringify(history, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `clario-history-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("History exported successfully");
  });
}

// History limit functionality (from modal)
if (historyLimitModalSelect) {
  // Load saved limit on page load
  chrome.storage.local.get(["historyLimit"], (data) => {
    const limit = data.historyLimit || 100;
    historyLimitModalSelect.value = limit;
    const modalDescription = document.querySelector("#historySettingsModal .history-settings-option:last-child .history-settings-description");
    if (modalDescription) modalDescription.textContent = `Maximum number of items to keep (currently: ${limit})`;
  });
  
  historyLimitModalSelect.addEventListener("change", () => {
    const limit = parseInt(historyLimitModalSelect.value);
    chrome.storage.local.set({ historyLimit: limit }, () => {
      // Apply limit to existing history
      if (history.length > limit) {
        const limitedHistory = history.slice(0, limit);
        chrome.storage.local.set({ history: limitedHistory }, () => {
          history = limitedHistory;
          renderHistory();
          const modalDescription = document.querySelector("#historySettingsModal .history-settings-option:last-child .history-settings-description");
          if (modalDescription) modalDescription.textContent = `Maximum number of items to keep (currently: ${limit})`;
          showToast(`History limit set to ${limit} items`);
        });
      } else {
        const modalDescription = document.querySelector("#historySettingsModal .history-settings-option:last-child .history-settings-description");
        if (modalDescription) modalDescription.textContent = `Maximum number of items to keep (currently: ${limit})`;
        showToast(`History limit set to ${limit} items`);
      }
    });
  });
}

// Listen for history updates
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.history) {
    history = changes.history.newValue || [];
    renderHistory();
  }
});

// Initialize
loadTheme();
loadHistory();
