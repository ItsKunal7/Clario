(function ensureOverlayCss() {
  if (!document.getElementById("clario-overlay-style")) {
    const link = document.createElement("link");
    link.id = "clario-overlay-style";
    link.rel = "stylesheet";
    link.href = chrome.runtime.getURL("overlay.css");
    document.head.appendChild(link);
  }
})();

// STATE 
let overlay = null;
let pinned = false;
let lastSelection = "";
let currentEntityGraphId = null;
const USER_ID = "user_" + Date.now();

// THEME DETECTION
function detectTheme() {
  try {
    const bg = getComputedStyle(document.body).backgroundColor;
    if (!bg) return "light";
    const rgb = bg.match(/\d+/g);
    if (!rgb || rgb.length < 3) return "light";
    const [r, g, b] = rgb.map(Number);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness < 128 ? "dark" : "light";
  } catch {
    return "light";
  }
}

// OVERLAY CREATION
function createOverlay() {
  overlay = document.createElement("div");
  overlay.className = `clario-overlay ${detectTheme()}`;
  overlay.innerHTML = `
    <div class="clario-header">
      <div class="clario-title">Clario Summary</div>
      <div class="clario-actions">
        <button class="clario-icon-btn clario-pin" title="Pin">📌</button>
        <button class="clario-icon-btn clario-close" title="Close">✕</button>
      </div>
    </div>
    
    <div class="clario-content">
      <div class="clario-summary">Loading…</div>
      <div class="clario-highlights"></div>
      <div class="clario-entities"></div>
      <div class="clario-bias-bar" style="display:none;"></div>
    </div>
    
    <div class="clario-footer">
      <button class="clario-btn clario-copy" title="Copy summary">📋 Copy</button>
      <button class="clario-btn clario-bias" title="Check bias">🔍 Bias</button>
      <button class="clario-btn clario-entities-btn" title="Extract entities">🏷️ Entities</button>
      <button class="clario-btn clario-share" title="Share">📤 Share</button>
      <button class="clario-btn clario-expand" title="Open full popup">⬆️ More</button>
    </div>
    
    <div class="clario-copied">Copied!</div>
    
    <div class="clario-share-menu" style="display:none;">
      <button class="share-option" data-platform="clipboard">📋 Clipboard</button>
      <button class="share-option" data-platform="whatsapp">💬 WhatsApp</button>
      <button class="share-option" data-platform="twitter">🐦 Twitter</button>
      <button class="share-option" data-platform="email">📧 Email</button>
    </div>
  `;
  
  document.body.appendChild(overlay);
  attachOverlayListeners();
}

function attachOverlayListeners() {
  overlay.querySelector(".clario-close").addEventListener("click", hideOverlay);
  overlay.querySelector(".clario-pin").addEventListener("click", togglePin);
  overlay.querySelector(".clario-expand").addEventListener("click", openPopup);
  overlay.querySelector(".clario-copy").addEventListener("click", copySummary);
  overlay.querySelector(".clario-bias").addEventListener("click", checkBias);
  overlay.querySelector(".clario-entities-btn").addEventListener("click", extractEntities);
  overlay.querySelector(".clario-share").addEventListener("click", toggleShareMenu);
  
  // Share menu options
  overlay.querySelectorAll(".share-option").forEach(btn => {
    btn.addEventListener("click", (e) => {
      const platform = e.target.getAttribute("data-platform");
      shareSummary(platform);
    });
  });
}

// OVERLAY POSITIONING
function showOverlayAtRect(rect) {
  if (!overlay) createOverlay();
  overlay.classList.remove("clario-show");
  
  const pageX = rect.left + window.scrollX;
  const pageY = rect.top + window.scrollY;
  const viewportWidth = document.documentElement.clientWidth;
  
  // Smart positioning
  let left = Math.min(pageX, viewportWidth - 540);
  let top = rect.top < 150 ? (rect.bottom + 10 + window.scrollY) : (pageY - 10);
  
  overlay.style.left = left + "px";
  overlay.style.top = top + "px";
  
  requestAnimationFrame(() => overlay.classList.add("clario-show"));
}

function hideOverlay() {
  if (!overlay) return;
  overlay.classList.remove("clario-show");
  
  setTimeout(() => {
    if (overlay && !overlay.classList.contains("clario-show") && !pinned) {
      overlay.remove();
      overlay = null;
    }
  }, 250);
}

function togglePin() {
  pinned = !pinned;
  if (overlay) {
    const pinBtn = overlay.querySelector(".clario-pin");
    if (pinned) {
      pinBtn.textContent = "📍";
      pinBtn.title = "Unpin (overlay will stay open)";
      pinBtn.style.background = "rgba(102, 126, 234, 0.2)";
    } else {
      pinBtn.textContent = "📌";
      pinBtn.title = "Pin (keep overlay open)";
      pinBtn.style.background = "";
    }
    
    showCopiedFeedback(pinned ? "Overlay pinned!" : "Overlay unpinned", 1500);
  }
}

function openPopup() {
  // Store current summary for popup to use
  const summaryText = overlay?.querySelector(".clario-summary")?.textContent || lastSelection;
  if (summaryText) {
    chrome.storage.local.set({ selectedText: summaryText });
  }
  
  // Open the extension popup by sending message
  chrome.runtime.sendMessage({ action: "open_popup" }, (response) => {
    if (chrome.runtime.lastError) {
      // Fallback: Try to programmatically open popup
      console.log("Could not open popup programmatically");
      
      // Show a toast message to user
      showCopiedFeedback("Click the extension icon to open full popup", 3000);
    }
  });
}

// TEXT SELECTION 
function getSelectionData() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed) return null;
  const text = sel.toString().trim();
  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  return { text, rect };
}

// API CALLS
async function fetchSummary(text) {
  try {
    const res = await fetch("http://127.0.0.1:8000/summarize_text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        text,
        length: "medium",
        method: "abstractive"
      })
    });
    const data = await res.json();
    
    // Log user interaction
    logUserAction("summarize", window.location.href, 1);
    
    return data;
  } catch (err) {
    return { error: err.message || "Network error" };
  }
}

async function checkBias() {
  if (!overlay) return;
  
  const summaryText = overlay.querySelector(".clario-summary")?.textContent || lastSelection;
  if (!summaryText.trim()) return;
  
  try {
    const res = await fetch("http://127.0.0.1:8000/check_bias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: summaryText })
    });
    const data = await res.json();
    
    if (data.factual_percentage !== undefined) {
      const biasBar = overlay.querySelector(".clario-bias-bar");
      biasBar.style.display = "flex";
      biasBar.innerHTML = `
        <div class="bias-factual" style="width: ${data.factual_percentage}%">
          ${data.factual_percentage}% Factual
        </div>
        <div class="bias-biased" style="width: ${data.biased_percentage}%">
          ${data.biased_percentage}% Biased
        </div>
      `;
      
      showCopiedFeedback("Bias check complete!", 2000);
    }
  } catch (err) {
    showCopiedFeedback("Bias check failed", 1500);
  }
}

async function extractEntities() {
  if (!overlay) return;
  
  const summaryText = overlay.querySelector(".clario-summary")?.textContent || lastSelection;
  if (!summaryText.trim()) return;
  
  try {
    const res = await fetch("http://127.0.0.1:8000/extract_entities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: summaryText })
    });
    const data = await res.json();
    
    if (data.entities && data.entities.length > 0) {
      const entitiesDiv = overlay.querySelector(".clario-entities");
      entitiesDiv.innerHTML = '<div class="entities-title">Entities</div>';
      
      data.entities.slice(0, 8).forEach(([entity, type]) => {
        const chip = document.createElement("div");
        chip.className = "clario-chip entity-chip";
        chip.textContent = `${entity} (${type})`;
        chip.title = "Click to see connections";
        chip.onclick = () => showEntityConnections(entity);
        entitiesDiv.appendChild(chip);
      });
      
      currentEntityGraphId = data.graph_id;
      showCopiedFeedback(`Found ${data.entities.length} entities!`, 2000);
    }
  } catch (err) {
    showCopiedFeedback("Entity extraction failed", 1500);
  }
}

async function showEntityConnections(entityName) {
  if (!overlay) return;
  
  try {
    const res = await fetch(`http://127.0.0.1:8000/entity_connections/${encodeURIComponent(entityName)}`);
    const data = await res.json();
    
    if (data.connections && data.connections.found) {
      const conn = data.connections;
      const summaryDiv = overlay.querySelector(".clario-summary");
      summaryDiv.innerHTML = `
        <strong>${conn.name}</strong> (${conn.type})<br>
        <small>Related: ${(conn.related_entities || []).slice(0, 5).join(", ")}</small>
      `;
    }
  } catch (err) {
    showCopiedFeedback("Connection lookup failed", 1500);
  }
}

// SHARE FUNCTIONALITY
function toggleShareMenu() {
  const shareMenu = overlay.querySelector(".clario-share-menu");
  const isVisible = shareMenu.style.display === "flex";
  shareMenu.style.display = isVisible ? "none" : "flex";
}

async function shareSummary(platform) {
  const summaryText = overlay.querySelector(".clario-summary")?.textContent || "";
  if (!summaryText.trim()) return;
  
  try {
    const res = await fetch("http://127.0.0.1:8000/share_summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        summary: summaryText,
        platform
      })
    });
    const data = await res.json();
    
    if (platform === "clipboard") {
      await navigator.clipboard.writeText(summaryText);
      showCopiedFeedback("Copied to clipboard!", 1500);
    } else if (data.url) {
      window.open(data.url, "_blank");
      showCopiedFeedback(`Opening ${platform}...`, 1500);
    }
    
    // Hide share menu
    overlay.querySelector(".clario-share-menu").style.display = "none";
    
    // Log share action
    logUserAction("share", window.location.href, 1);
  } catch (err) {
    showCopiedFeedback("Share failed", 1500);
  }
}

// COPY SUMMARY
async function copySummary() {
  if (!overlay) return;
  const text = overlay.querySelector(".clario-summary")?.textContent || "";
  if (!text.trim()) return;
  
  try {
    await navigator.clipboard.writeText(text.trim());
    showCopiedFeedback("Copied!", 1400);
    
    // Log copy action
    logUserAction("copy", window.location.href, 0.5);
  } catch {
    showCopiedFeedback("Copy failed", 1400);
  }
}

function showCopiedFeedback(message = "Copied!", duration = 1400) {
  if (!overlay) return;
  const copiedEl = overlay.querySelector(".clario-copied");
  copiedEl.textContent = message;
  copiedEl.classList.add("show");
  setTimeout(() => copiedEl.classList.remove("show"), duration);
}

// RENDER RESULTS
function renderResult(data) {
  if (!overlay) return;
  
  const summaryEl = overlay.querySelector(".clario-summary");
  const highlightsEl = overlay.querySelector(".clario-highlights");
  
  if (data.error) {
    summaryEl.textContent = "Error: " + data.error;
    highlightsEl.innerHTML = "";
    return;
  }
  
  // Display summary
  summaryEl.textContent = data.summary || data.summary_text || "";
  
  // Display highlights
  highlightsEl.innerHTML = "";
  const highlights = data.highlights || [];
  
  if (highlights.length > 0) {
    highlights.forEach(h => {
      const chip = document.createElement("div");
      chip.className = "clario-chip";
      chip.textContent = h;
      highlightsEl.appendChild(chip);
    });
  }
}

// USER PREFERENCE LOGGING
async function logUserAction(action, url, reward = 1) {
  try {
    await fetch("http://127.0.0.1:8000/log_click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: USER_ID,
        action,
        source_url: url,
        reward
      })
    });
  } catch (err) {
    console.error("Failed to log action:", err);
  }
}

// MAIN EVENT LISTENER
document.addEventListener("mouseup", async (ev) => {
  // Don't trigger if clicking inside overlay
  if (overlay && overlay.contains(ev.target)) return;
  
  const data = getSelectionData();
  
  // Require at least 20 characters
  if (!data || data.text.length < 20) return;
  
  // If same selection, just reposition
  if (data.text === lastSelection) {
    if (overlay) showOverlayAtRect(data.rect);
    return;
  }
  
  lastSelection = data.text;
  
  // Create or update overlay
  if (!overlay) createOverlay();
  
  overlay.querySelector(".clario-summary").textContent = "Summarizing…";
  overlay.querySelector(".clario-highlights").innerHTML = "";
  overlay.querySelector(".clario-entities").innerHTML = "";
  overlay.querySelector(".clario-bias-bar").style.display = "none";
  
  showOverlayAtRect(data.rect);
  
  // Fetch summary
  const result = await fetchSummary(data.text);
  renderResult(result);
});

// CLEANUP ON NAVIGATION
window.addEventListener("beforeunload", () => {
  if (overlay) {
    overlay.remove();
    overlay = null;
  }
});