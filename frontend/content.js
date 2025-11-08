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
      <button class="clario-btn clario-copy" title="Copy summary">Copy</button>
      <button class="clario-btn clario-bias" title="Check bias">Bias</button>
      <button class="clario-btn clario-entities-btn" title="Extract entities">Entities</button>
      <button class="clario-btn clario-share" title="Share">Share</button>
      <button class="clario-btn clario-expand" title="Open full popup">More</button>
    </div>
    
    <div class="clario-copied">Copied!</div>
    
    <div class="clario-share-menu" style="display:none;">
      <button class="share-option" data-platform="clipboard">
        <svg class="share-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
        </svg>
        <span>Clipboard</span>
      </button>
      <button class="share-option" data-platform="whatsapp">
        <img src="${chrome.runtime.getURL('icons/whatsapp-logo-icon.svg')}" alt="WhatsApp" class="share-icon">
        <span>WhatsApp</span>
      </button>
      <button class="share-option" data-platform="email">
        <img src="${chrome.runtime.getURL('icons/gmail-logo-icon.svg')}" alt="Email" class="share-icon">
        <span>Email</span>
      </button>
      <button class="share-option" data-platform="x">
        <img src="${chrome.runtime.getURL('icons/x-logo-white.png')}" alt="X" class="share-icon x-icon-light">
        <img src="${chrome.runtime.getURL('icons/x-logo-black.png')}" alt="X" class="share-icon x-icon-dark">
        <span>X</span>
      </button>
      <button class="share-option" data-platform="facebook">
        <img src="${chrome.runtime.getURL('icons/facebook-logo-icon.svg')}" alt="Facebook" class="share-icon">
        <span>Facebook</span>
      </button>
    </div>
  `;
  
  document.body.appendChild(overlay);
  attachOverlayListeners();
  
  // Ensure overlay is initially hidden but ready to show
  overlay.style.display = "block";
  overlay.style.visibility = "hidden";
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
  
  // Ensures overlay is in the DOM and visible for measurement
  if (!document.body.contains(overlay)) {
    document.body.appendChild(overlay);
  }
  
  overlay.classList.remove("clario-show");
  overlay.style.display = "block";
  overlay.style.visibility = "hidden"; // Hides during measurement
  
  // Get viewport dimensions
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  
  // Measures actual overlay dimensions
  const overlayRect = overlay.getBoundingClientRect();
  const overlayWidth = overlayRect.width || 520; // Fallback if not measured yet
  const overlayHeight = overlayRect.height || 300; // Fallback if not measured yet
  
  // Calculates preferred position (above selection if near top, below if near bottom)
  const spaceAbove = rect.top;
  const spaceBelow = viewportHeight - rect.bottom;
  const preferredPositionAbove = spaceAbove > spaceBelow && spaceAbove > overlayHeight + 20;
  
  // Calculates horizontal position - center on selection, but keep within viewport
  let left = rect.left + scrollX + (rect.width / 2) - (overlayWidth / 2);
  const rightEdge = left + overlayWidth;
  const viewportRight = scrollX + viewportWidth;
  const viewportLeft = scrollX;
  
  // Adjusts if going off right edge
  if (rightEdge > viewportRight - 10) {
    left = viewportRight - overlayWidth - 10;
  }
  
  // Adjusts if going off left edge
  if (left < viewportLeft + 10) {
    left = viewportLeft + 10;
  }
  
  // Calculates vertical position
  let top;
  const gap = 12; // Gap between selection and overlay
  const minSpace = overlayHeight + gap + 20; // Minimum space needed
  
  // Stores gap in a way accessible to the setTimeout callback
  const positioningGap = gap;
  
  if (preferredPositionAbove && spaceAbove >= minSpace) {
    // Positions above selection
    top = rect.top + scrollY - overlayHeight - gap;
  } else if (spaceBelow >= minSpace) {
    // Positions below selection
    top = rect.bottom + scrollY + gap;
  } else {
    // Not enough space above or below, positions it optimally
    if (spaceBelow > spaceAbove) {
      // More space below, positions there but adjusts to fit
      top = Math.min(rect.bottom + scrollY + gap, scrollY + viewportHeight - overlayHeight - 10);
    } else {
      // More space above, positions there but adjusts to fit
      top = Math.max(rect.top + scrollY - overlayHeight - gap, scrollY + 10);
    }
    
    // If still doesn't fit well, center in viewport
    if (top < scrollY + 10 || top + overlayHeight > scrollY + viewportHeight - 10) {
      top = scrollY + Math.max(10, (viewportHeight - overlayHeight) / 2);
    }
  }
  
  // Final bounds check - ensure overlay stays within viewport
  const maxTop = scrollY + viewportHeight - overlayHeight - 10;
  const minTop = scrollY + 10;
  top = Math.max(minTop, Math.min(top, maxTop));
  
  // Apply position
  overlay.style.left = left + "px";
  overlay.style.top = top + "px";
  overlay.style.visibility = "visible";
  
  // Show overlay with animation
  requestAnimationFrame(() => {
    overlay.classList.add("clario-show");
    
    // After animation, re-measure and adjust if needed (in case dimensions weren't available)
    setTimeout(() => {
      const actualRect = overlay.getBoundingClientRect();
      const actualHeight = actualRect.height;
      const actualWidth = actualRect.width;
      
      // If dimensions changed significantly, reposition
      if (Math.abs(actualHeight - overlayHeight) > 50 || Math.abs(actualWidth - overlayWidth) > 50) {
        // Recalculate position with actual dimensions
        const newSpaceAbove = rect.top;
        const newSpaceBelow = viewportHeight - rect.bottom;
        let newTop = top;
        
        // Recalculate vertical position if needed
        if (newSpaceAbove > newSpaceBelow && newSpaceAbove > actualHeight + positioningGap) {
          newTop = rect.top + scrollY - actualHeight - positioningGap;
        } else if (newSpaceBelow > actualHeight + positioningGap) {
          newTop = rect.bottom + scrollY + positioningGap;
        }
        
        // Ensure still within bounds
        const newMaxTop = scrollY + viewportHeight - actualHeight - 10;
        const newMinTop = scrollY + 10;
        newTop = Math.max(newMinTop, Math.min(newTop, newMaxTop));
        
        // Adjust horizontal if width changed
        let newLeft = left;
        if (Math.abs(actualWidth - overlayWidth) > 50) {
          newLeft = rect.left + scrollX + (rect.width / 2) - (actualWidth / 2);
          if (newLeft + actualWidth > scrollX + viewportWidth - 10) {
            newLeft = scrollX + viewportWidth - actualWidth - 10;
          }
          if (newLeft < scrollX + 10) {
            newLeft = scrollX + 10;
          }
        }
        
        overlay.style.top = newTop + "px";
        overlay.style.left = newLeft + "px";
      }
    }, 50);
  });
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
    // Map "x" to "twitter" for API compatibility
    const apiPlatform = platform === "x" ? "twitter" : platform;
    
    const res = await fetch("http://127.0.0.1:8000/share_summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ 
        summary: summaryText,
        platform: apiPlatform
      })
    });
    const data = await res.json();
    
    if (platform === "clipboard") {
      await navigator.clipboard.writeText(summaryText);
      showCopiedFeedback("Copied to clipboard!", 1500);
    } else if (data.url) {
      window.open(data.url, "_blank");
      const platformName = platform === "x" ? "X" : platform.charAt(0).toUpperCase() + platform.slice(1);
      showCopiedFeedback(`Opening ${platformName}...`, 1500);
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

// CLICK OUTSIDE HANDLER
let clickOutsideTimeout;
let isSelectingText = false;

function handleClickOutside(ev) {
  // Don't interfere if user is selecting text
  if (isSelectingText) {
    return;
  }
  
  if (!overlay || pinned) return;
  
  // Don't hide if clicking inside overlay
  if (overlay.contains(ev.target)) {
    clearTimeout(clickOutsideTimeout);
    return;
  }
  
  // Clear any pending hide timeout
  clearTimeout(clickOutsideTimeout);
  
  // Check if clicking on the selection itself
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) {
    try {
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      
      // Check if click is within selection bounds (with tolerance for edge cases)
      const tolerance = 10;
      if (ev.clientX >= rect.left - tolerance && 
          ev.clientX <= rect.right + tolerance &&
          ev.clientY >= rect.top - tolerance && 
          ev.clientY <= rect.bottom + tolerance) {
        clearTimeout(clickOutsideTimeout);
        return; // Click is on/near selection, don't hide
      }
    } catch (e) {
      // Ignore errors, proceed to hide
    }
  }
  
  // Click is outside overlay and selection - hide after short delay
  // This delay allows for double-clicks and ensures button clicks in overlay work
  clickOutsideTimeout = setTimeout(() => {
    if (overlay && !pinned && !isSelectingText) {
      hideOverlay();
    }
  }, 200);
}

// ESCAPE KEY HANDLER
function handleEscapeKey(ev) {
  if (ev.key === "Escape" && overlay && !pinned) {
    hideOverlay();
    // Clear selection
    window.getSelection().removeAllRanges();
    lastSelection = "";
  }
}

// SCROLL HANDLER
let scrollTimeout;
function handleScroll() {
  if (!overlay || pinned) return;
  
  // Debounce scroll handling
  clearTimeout(scrollTimeout);
  scrollTimeout = setTimeout(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      hideOverlay();
      return;
    }
    
    // Reposition overlay relative to selection
    const data = getSelectionData();
    if (data) {
      showOverlayAtRect(data.rect);
    }
  }, 100);
}

// SELECTION CHANGE HANDLER
let selectionChangeTimeout;
function handleSelectionChange() {
  const selection = window.getSelection();
  
  // Clear any pending selection change handler
  clearTimeout(selectionChangeTimeout);
  
  // If selection is cleared and overlay is not pinned, hide it after a delay
  if (!selection || selection.isCollapsed) {
    if (overlay && !pinned) {
      selectionChangeTimeout = setTimeout(() => {
        const currentSelection = window.getSelection();
        if ((!currentSelection || currentSelection.isCollapsed) && overlay && !pinned) {
          hideOverlay();
          lastSelection = "";
        }
      }, 500);
    }
    return;
  }
  
  // If there's a valid selection, show overlay (for keyboard selections)
  const text = selection.toString().trim();
  if (text.length >= 10 && text !== lastSelection) {
    // Debounce to avoid showing overlay while user is still selecting
    selectionChangeTimeout = setTimeout(async () => {
      const currentSelection = window.getSelection();
      if (!currentSelection || currentSelection.isCollapsed) return;
      
      const currentText = currentSelection.toString().trim();
      if (currentText.length >= 10 && currentText !== lastSelection) {
        const range = currentSelection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        
        lastSelection = currentText;
        
        if (!overlay) createOverlay();
        
        overlay.querySelector(".clario-summary").textContent = "Summarizing…";
        overlay.querySelector(".clario-highlights").innerHTML = "";
        overlay.querySelector(".clario-entities").innerHTML = "";
        overlay.querySelector(".clario-bias-bar").style.display = "none";
        
        showOverlayAtRect(rect);
        
        // Fetch summary asynchronously
        fetchSummary(currentText).then(result => {
          if (lastSelection === currentText && overlay) {
            renderResult(result);
          }
        }).catch(err => {
          if (overlay && lastSelection === currentText) {
            const summaryEl = overlay.querySelector(".clario-summary");
            if (summaryEl) {
              summaryEl.textContent = "Error: " + (err.message || "Failed to summarize");
            }
          }
        });
      }
    }, 300);
  }
}

// Track mouse down for selection detection
document.addEventListener("mousedown", (ev) => {
  // Mark that user might be selecting text
  isSelectingText = true;
  // Reset after a delay if no selection is made
  setTimeout(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      isSelectingText = false;
    }
  }, 100);
});

// MAIN EVENT LISTENER - Show overlay on text selection
document.addEventListener("mouseup", async (ev) => {
  // Don't trigger if clicking inside overlay
  if (overlay && overlay.contains(ev.target)) {
    // Cancel any pending hide timeout since user is interacting with overlay
    clearTimeout(clickOutsideTimeout);
    isSelectingText = false;
    return;
  }
  
  // Small delay to allow selection to complete
  setTimeout(async () => {
    const data = getSelectionData();
    
    // Reset selection flag
    isSelectingText = false;
    
    // Cancel hide timeout if we have a valid selection
    if (data && data.text.length >= 10) {
      clearTimeout(clickOutsideTimeout);
    }
    
    // Require at least 10 characters (lowered from 20 for better UX)
    if (!data || data.text.length < 10) {
      // If no valid selection and overlay is not pinned, hide it
      if (overlay && !pinned) {
        // Only hide if user isn't actively selecting
        setTimeout(() => {
          if (overlay && !pinned) {
            const currentSelection = window.getSelection();
            if (!currentSelection || currentSelection.isCollapsed) {
              hideOverlay();
            }
          }
        }, 300);
      }
      return;
    }
    
    // If same selection, just reposition
    if (data.text === lastSelection && overlay) {
      showOverlayAtRect(data.rect);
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
    fetchSummary(data.text).then(result => {
      if (lastSelection === data.text && overlay) {
        renderResult(result);
      }
    }).catch(err => {
      if (overlay && lastSelection === data.text) {
        const summaryEl = overlay.querySelector(".clario-summary");
        if (summaryEl) {
          summaryEl.textContent = "Error: " + (err.message || "Failed to summarize");
        }
      }
    });
  }, 50); // Slightly increased delay to ensure selection is complete
});

// event listeners for overlay management
document.addEventListener("click", handleClickOutside, false);
document.addEventListener("keydown", handleEscapeKey);
window.addEventListener("scroll", handleScroll, true);
document.addEventListener("selectionchange", handleSelectionChange);

// CLEANUP ON NAVIGATION
window.addEventListener("beforeunload", () => {
  if (overlay) {
    overlay.remove();
    overlay = null;
  }
});