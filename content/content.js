// Dobby Writer Content Script
class DobbyContentManager {
  constructor() {
    this.selectedText = '';
    this.selectionRange = null;
    this.dobbyPopup = null;
    this.isEnabled = true;
    this.isProcessing = false;
    this.popupClosed = false;
    this.floatingChatbox = null;
    this.isChatboxEnabled = true;
    this.init();
  }

  async init() {
    // Check if extension is enabled for this site
    await this.checkSiteSettings();
    
    if (this.isEnabled) {
      this.setupEventListeners();
      await this.checkChatboxSettings();
      if (this.isChatboxEnabled) {
        this.createFloatingChatbox();
      }
    }

    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'showDobbyPopup') {
        this.selectedText = request.text;
        this.popupClosed = false;
        this.showDobbyPopup();
        
        // Handle quick action if provided
        if (request.quickAction) {
          setTimeout(() => {
            const actionBtn = this.dobbyPopup?.querySelector(`[data-action="${request.quickAction}"]`);
            if (actionBtn) {
              actionBtn.click();
            }
          }, 500);
        }
      } else if (request.action === 'getSelectedText') {
        sendResponse({ text: this.selectedText });
      } else if (request.action === 'globalToggleChanged') {
        this.isEnabled = request.enabled;
        if (!request.enabled) {
          this.hideDobbyPopup(true);
          this.removeFloatingChatbox();
        } else {
          this.checkChatboxSettings().then(() => {
            if (this.isChatboxEnabled) {
              this.createFloatingChatbox();
            }
          });
        }
      }
    });
  }

  async checkSiteSettings() {
    try {
      const settings = await chrome.runtime.sendMessage({ action: 'checkSettings' });
      const currentDomain = window.location.hostname;
      this.isEnabled = settings.enabledGlobally !== false && !settings.disabledSites?.includes(currentDomain);
      this.currentLanguage = settings.language || 'English';
    } catch (error) {
      console.log('Could not load settings:', error);
    }
  }

  async checkChatboxSettings() {
    try {
      const settings = await chrome.runtime.sendMessage({ action: 'checkSettings' });
      this.isChatboxEnabled = settings.chatboxEnabled !== false;
    } catch (error) {
      console.log('Could not load chatbox settings:', error);
    }
  }

  setupEventListeners() {
    // Handle text selection - just store it, don't show popup
    document.addEventListener('mouseup', (e) => this.handleTextSelection(e));
    document.addEventListener('keyup', (e) => this.handleTextSelection(e));
    
    // Handle Tab key for popup trigger when text is selected
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && this.selectedText && !this.dobbyPopup) {
        e.preventDefault();
        this.popupClosed = false; // Reset closed state when Tab is pressed
        this.showDobbyPopup();
      }
    });
    
    // Hide popup when clicking elsewhere (but not on popup itself)
    document.addEventListener('click', (e) => {
      if (this.dobbyPopup && !this.dobbyPopup.contains(e.target) && !this.isProcessing) {
        this.hideDobbyPopup(true);
      }
    });

    // Listen for settings changes
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'sync' && changes.chatboxEnabled) {
        this.isChatboxEnabled = changes.chatboxEnabled.newValue;
        if (this.isChatboxEnabled) {
          this.createFloatingChatbox();
        } else {
          this.removeFloatingChatbox();
        }
      }
    });
  }

  handleTextSelection(e) {
    // Don't handle selection if it's inside the popup
    if (this.dobbyPopup && this.dobbyPopup.contains(e.target)) {
      return;
    }

    setTimeout(() => {
      const selection = window.getSelection();
      const text = selection.toString().trim();
      
      if (text.length > 0 && text.length < 5000) {
        // Only store the selected text, don't show popup
        this.selectedText = text;
        this.selectionRange = selection.getRangeAt(0);
      } else if (text.length === 0) {
        this.selectedText = '';
        this.selectionRange = null;
      }
    }, 100);
  }

  showDobbyPopup() {
    this.hideDobbyPopup(false); // Remove existing popup without marking as closed
    
    const selection = window.getSelection();
    if (selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    
    this.dobbyPopup = this.createDobbyPopup();
    document.body.appendChild(this.dobbyPopup);
    
    // Position popup near selection with improved viewport handling
    const popupRect = this.dobbyPopup.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;
    
    // Calculate available space above and below the selection
    const spaceBelow = viewportHeight - (rect.bottom - scrollTop);
    const spaceAbove = rect.top - scrollTop;
    const popupHeight = popupRect.height;
    const popupWidth = popupRect.width;
    
    let top, left;
    
    // Determine vertical position
    if (spaceBelow >= popupHeight + 20) {
      // Enough space below - position popup below selection
      top = rect.bottom + scrollTop + 10;
    } else if (spaceAbove >= popupHeight + 20) {
      // Not enough space below but enough above - position above selection
      top = rect.top + scrollTop - popupHeight - 10;
         } else {
       // Not enough space above or below - find the best position in viewport
       const availableHeight = viewportHeight - 40; // Leave 20px margin on each side
       
       if (popupHeight <= availableHeight) {
         // Popup fits in viewport, center it
         const centerY = scrollTop + (viewportHeight / 2) - (popupHeight / 2);
         top = Math.max(scrollTop + 20, Math.min(centerY, scrollTop + viewportHeight - popupHeight - 20));
       } else {
         // Popup is taller than viewport, position at top with scrolling
         top = scrollTop + 20;
       }
     }
    
    // Determine horizontal position
    left = rect.left + scrollLeft;
    
    // Adjust horizontal position if popup goes off screen
    if (left + popupWidth > viewportWidth + scrollLeft) {
      left = viewportWidth + scrollLeft - popupWidth - 20;
    }
    if (left < scrollLeft) {
      left = scrollLeft + 20;
    }
    
    // Ensure popup is never positioned off-screen
    top = Math.max(scrollTop + 10, Math.min(top, scrollTop + viewportHeight - popupHeight - 10));
    left = Math.max(scrollLeft + 10, Math.min(left, scrollLeft + viewportWidth - popupWidth - 10));
    
    // Additional check: if popup would overlap selection significantly, try to offset it
    const selectionHeight = rect.bottom - rect.top;
    const selectionWidth = rect.right - rect.left;
    if (top < rect.bottom + scrollTop && top + popupHeight > rect.top + scrollTop) {
      // Popup overlaps with selection vertically
      if (left + popupWidth < rect.left + scrollLeft || left > rect.right + scrollLeft) {
        // Popup doesn't overlap horizontally, so vertical overlap is acceptable
      } else {
        // Try to position popup to the side if there's space
        const spaceRight = viewportWidth + scrollLeft - (rect.right + scrollLeft);
        const spaceLeft = rect.left + scrollLeft - scrollLeft;
        
        if (spaceRight >= popupWidth + 20) {
          left = rect.right + scrollLeft + 10;
        } else if (spaceLeft >= popupWidth + 20) {
          left = rect.left + scrollLeft - popupWidth - 10;
        }
      }
    }
    
    this.dobbyPopup.style.top = `${top}px`;
    this.dobbyPopup.style.left = `${left}px`;
    
    // Animate in
    setTimeout(() => {
      if (this.dobbyPopup) {
        this.dobbyPopup.classList.add('dobby-popup-visible');
      }
    }, 10);
  }

  createDobbyPopup() {
    const popup = document.createElement('div');
    popup.className = 'dobby-popup';
    popup.innerHTML = `
      <div class="dobby-header">
        <img src="${chrome.runtime.getURL('assets/dobby32.png')}" alt="Dobby" class="dobby-logo-placeholder">
        <span class="dobby-title">Dobby Writer</span>
        <button class="dobby-close" data-action="close">×</button>
      </div>
      
      <div class="dobby-custom-section">
        <input type="text" class="dobby-custom-input" placeholder="Tell Dobby what to do with selected text..." />
        <button class="dobby-btn dobby-btn-custom" data-action="custom">Ask Dobby</button>
      </div>
      
      <div class="dobby-actions">
        <button class="dobby-btn dobby-btn-improve" data-action="improve">
          <span class="dobby-icon">✨</span>
          Improve
        </button>
        <button class="dobby-btn dobby-btn-expand" data-action="expand">
          <span class="dobby-icon">📝</span>
          Expand
        </button>
        <button class="dobby-btn dobby-btn-shorten" data-action="shorten">
          <span class="dobby-icon">✂️</span>
          Shorten
        </button>
        <button class="dobby-btn dobby-btn-tone" data-action="tone">
          <span class="dobby-icon">🎭</span>
          Change Tone
        </button>
        <button class="dobby-btn" data-action="bullets">
          <span class="dobby-icon">📋</span>
          Bullet Points
        </button>
        <button class="dobby-btn" data-action="copy-pasta">
          <span class="dobby-icon">🍝</span>
          Copy-Pasta
        </button>
      </div>
      
      <div class="dobby-result" style="display: none;">
        <div class="dobby-result-header">
          <span>Dobby's Suggestion:</span>
          <div class="dobby-result-actions">
            <button class="dobby-result-btn" data-action="copy">Copy</button>
          </div>
        </div>
        <div class="dobby-result-text"></div>
      </div>
      
      <div class="dobby-loading" style="display: none;">
        <div class="dobby-spinner"></div>
        <span>Dobby is working...</span>
      </div>
    `;
    
    this.setupPopupEventListeners(popup);
    return popup;
  }

  setupPopupEventListeners(popup) {
    // Make popup draggable
    this.makeDraggable(popup);
    
    // Close button
    const closeBtn = popup.querySelector('.dobby-close');
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.popupClosed = true; // Mark as manually closed
      this.hideDobbyPopup(true);
    });

    // Action buttons
    popup.querySelectorAll('.dobby-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        if (this.isProcessing) return; // Prevent multiple clicks during processing
        
        const action = e.currentTarget.dataset.action;
        let customPrompt = null;
        
        if (action === 'custom') {
          customPrompt = popup.querySelector('.dobby-custom-input').value.trim();
          if (!customPrompt) {
            alert('Please enter instructions for Dobby!');
            return;
          }
        }
        
        this.processText(action, customPrompt, popup);
      });
    });
    
    // Result actions
    popup.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'copy') {
        e.preventDefault();
        e.stopPropagation();
        this.copyResult(popup);
      }
    });
    
    // Enter key in custom input
    const customInput = popup.querySelector('.dobby-custom-input');
    customInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        popup.querySelector('.dobby-btn-custom').click();
      }
    });

    // Prevent input field from fading
    customInput.addEventListener('focus', (e) => {
      e.target.style.opacity = '1';
      e.target.style.visibility = 'visible';
      e.target.style.background = 'white';
      e.target.style.color = '#333';
    });

    customInput.addEventListener('blur', (e) => {
      e.target.style.opacity = '1';
      e.target.style.visibility = 'visible';
      e.target.style.background = 'white';
      e.target.style.color = '#333';
    });

    customInput.addEventListener('click', (e) => {
      e.stopPropagation();
      e.target.style.opacity = '1';
      e.target.style.visibility = 'visible';
      e.target.style.background = 'white';
      e.target.style.color = '#333';
      e.target.focus();
    });

    // Prevent popup from closing when clicking inside
    popup.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    // Result text - make it selectable without triggering actions
    const resultText = popup.querySelector('.dobby-result-text');
    if (resultText) {
      resultText.addEventListener('mousedown', (e) => {
        e.stopPropagation();
      });
      resultText.addEventListener('mouseup', (e) => {
        e.stopPropagation();
      });
      resultText.addEventListener('selectstart', (e) => {
        e.stopPropagation();
      });
    }
  }

  makeDraggable(popup) {
    const header = popup.querySelector('.dobby-header');
    let isDragging = false;
    let startX, startY, startLeft, startTop;

    // Add visual indication that header is draggable
    header.style.cursor = 'move';
    header.style.userSelect = 'none';

    const onMouseDown = (e) => {
      // Don't drag if clicking on close button or other interactive elements
      if (e.target.closest('.dobby-close') || e.target.closest('button') || e.target.closest('input')) {
        return;
      }

      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      
      const rect = popup.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;

      popup.style.transition = 'none'; // Disable animation during drag
      popup.style.zIndex = '999999'; // Bring to front
      popup.classList.add('dragging'); // Add visual feedback
      
      e.preventDefault();
      e.stopPropagation();

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };

    const onMouseMove = (e) => {
      if (!isDragging) return;

      const deltaX = e.clientX - startX;
      const deltaY = e.clientY - startY;
      
      let newLeft = startLeft + deltaX;
      let newTop = startTop + deltaY;

      // Get viewport dimensions and popup size
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const popupRect = popup.getBoundingClientRect();
      const popupWidth = popupRect.width;
      const popupHeight = popupRect.height;

      // Constrain to viewport bounds with margins
      const margin = 10;
      newLeft = Math.max(margin, Math.min(newLeft, viewportWidth - popupWidth - margin));
      newTop = Math.max(margin, Math.min(newTop, viewportHeight - popupHeight - margin));

      // Account for scroll position
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      const scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;

      popup.style.left = `${newLeft + scrollLeft}px`;
      popup.style.top = `${newTop + scrollTop}px`;
    };

    const onMouseUp = () => {
      if (isDragging) {
        isDragging = false;
        popup.style.transition = ''; // Re-enable animations
        popup.classList.remove('dragging'); // Remove visual feedback
        
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      }
    };

    // Add touch support for mobile
    const onTouchStart = (e) => {
      if (e.target.closest('.dobby-close') || e.target.closest('button') || e.target.closest('input')) {
        return;
      }

      const touch = e.touches[0];
      onMouseDown({
        clientX: touch.clientX,
        clientY: touch.clientY,
        preventDefault: () => e.preventDefault(),
        stopPropagation: () => e.stopPropagation()
      });
    };

    const onTouchMove = (e) => {
      if (!isDragging) return;
      e.preventDefault();
      const touch = e.touches[0];
      onMouseMove({ clientX: touch.clientX, clientY: touch.clientY });
    };

    const onTouchEnd = () => {
      onMouseUp();
    };

    // Add event listeners
    header.addEventListener('mousedown', onMouseDown);
    header.addEventListener('touchstart', onTouchStart, { passive: false });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd);

    // Store cleanup function
    popup._dragCleanup = () => {
      header.removeEventListener('mousedown', onMouseDown);
      header.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }

  async processText(action, customPrompt, popup) {
    if (this.isProcessing) return;
    
    this.isProcessing = true;
    const loadingEl = popup.querySelector('.dobby-loading');
    const resultEl = popup.querySelector('.dobby-result');
    
    // Show loading
    loadingEl.style.display = 'flex';
    resultEl.style.display = 'none';
    
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'processText',
        text: this.selectedText,
        type: action,
        customPrompt: customPrompt,
        language: 'English' // Always use English
      });
      
      if (response.success) {
        this.showResult(response.result, popup);
      } else {
        this.showError(response.error, popup);
      }
    } catch (error) {
      this.showError('Failed to process text. Please try again.', popup);
    }
    
    loadingEl.style.display = 'none';
    this.isProcessing = false;
  }

  showResult(result, popup) {
    const resultEl = popup.querySelector('.dobby-result');
    const resultText = popup.querySelector('.dobby-result-text');
    
    resultText.textContent = result;
    resultEl.style.display = 'block';
  }

  showError(error, popup) {
    const resultEl = popup.querySelector('.dobby-result');
    const resultText = popup.querySelector('.dobby-result-text');
    
    resultText.innerHTML = `<span style="color: #e74c3c;">Error: ${error}</span>`;
    resultEl.style.display = 'block';
  }

  copyResult(popup) {
    const resultText = popup.querySelector('.dobby-result-text').textContent;
    navigator.clipboard.writeText(resultText).then(() => {
      // Show feedback
      const btn = popup.querySelector('[data-action="copy"]');
      const originalText = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => {
        btn.textContent = originalText;
      }, 1000);
    });
  }

  replaceText(popup) {
    if (this.selectionRange) {
      const resultText = popup.querySelector('.dobby-result-text').textContent;
      
      // Create a new text node with the improved text
      const textNode = document.createTextNode(resultText);
      
      // Delete the original content and insert the new text
      this.selectionRange.deleteContents();
      this.selectionRange.insertNode(textNode);
      
      // Clear the selection to prevent reversion
      window.getSelection().removeAllRanges();
      
      // Mark popup as closed and hide it
      this.hideDobbyPopup(true);
    }
  }

  hideDobbyPopup(markAsClosed = false) {
    if (this.dobbyPopup) {
      // Clean up drag event listeners
      if (this.dobbyPopup._dragCleanup) {
        this.dobbyPopup._dragCleanup();
      }
      this.dobbyPopup.remove();
      this.dobbyPopup = null;
    }
    
    // Don't reset the closed state automatically if manually closed
    if (markAsClosed && !this.popupClosed) {
      this.popupClosed = true;
      // Reset the closed state after a short delay to allow for new selections
      setTimeout(() => {
        this.popupClosed = false;
      }, 1000);
    }
  }

  createFloatingChatbox() {
    // Remove existing floating button/chatbox if any
    const existingElements = document.querySelectorAll('.dobby-floating-button, .dobby-chatbox-container');
    existingElements.forEach(el => el.remove());

    // Create floating chatbox container
    const chatboxContainer = document.createElement('div');
    chatboxContainer.className = 'dobby-chatbox-container';
    chatboxContainer.innerHTML = `
      <div class="dobby-chatbox-button">
        <img src="${chrome.runtime.getURL('assets/dobby32.png')}" alt="Dobby" class="dobby-chatbox-icon">
        <div class="dobby-chatbox-tooltip">Chat with Dobby</div>
      </div>
      <div class="dobby-chatbox" style="display: none;">
        <div class="dobby-chatbox-header">
          <div class="dobby-chatbox-title">
            <img src="${chrome.runtime.getURL('assets/dobby32.png')}" alt="Dobby" class="dobby-chatbox-logo">
            <span>Chat with Dobby</span>
          </div>
          <button class="dobby-chatbox-close">×</button>
        </div>
        <div class="dobby-chatbox-messages"></div>
        <div class="dobby-chatbox-input-container">
          <div class="dobby-chatbox-enhance-tools">
            <button class="dobby-enhance-btn" data-action="improve" title="Improve">✨</button>
            <button class="dobby-enhance-btn" data-action="expand" title="Expand">📝</button>
            <button class="dobby-enhance-btn" data-action="shorten" title="Shorten">✂️</button>
            <button class="dobby-enhance-btn" data-action="tone" title="Change Tone">🎭</button>
            <button class="dobby-enhance-btn" data-action="bullets" title="Bullet Points">📋</button>
            <button class="dobby-enhance-btn" data-action="copy-pasta" title="Copy-Pasta">🍝</button>
          </div>
          <div class="dobby-chatbox-input-wrapper">
            <textarea class="dobby-chatbox-input" placeholder="Type your message..." rows="1"></textarea>
            <button class="dobby-chatbox-send">Send</button>
          </div>
        </div>
      </div>
    `;

    // Add event listeners
    this.setupChatboxEventListeners(chatboxContainer);

    // Add to page
    document.body.appendChild(chatboxContainer);
    this.floatingChatbox = chatboxContainer;
  }

  setupChatboxEventListeners(container) {
    const button = container.querySelector('.dobby-chatbox-button');
    const chatbox = container.querySelector('.dobby-chatbox');
    const closeBtn = container.querySelector('.dobby-chatbox-close');
    const input = container.querySelector('.dobby-chatbox-input');
    const sendBtn = container.querySelector('.dobby-chatbox-send');
    const enhanceButtons = container.querySelectorAll('.dobby-enhance-btn');

    // Toggle chatbox
    button.addEventListener('click', () => {
      chatbox.style.display = chatbox.style.display === 'none' ? 'flex' : 'none';
      if (chatbox.style.display === 'flex') {
        input.focus();
      }
    });

    // Close chatbox
    closeBtn.addEventListener('click', () => {
      chatbox.style.display = 'none';
    });

    // Send message
    const sendMessage = async () => {
      const message = input.value.trim();
      if (!message) return;

      // Add user message to chat
      this.addChatMessage(message, 'user');
      input.value = '';
      
      // Process with Dobby
      try {
        const response = await chrome.runtime.sendMessage({
          action: 'chatWithDobby',
          message: message
        });
        
        if (response.success) {
          this.addChatMessage(response.result, 'dobby');
        } else {
          this.addChatMessage('Sorry, I encountered an error. Please try again.', 'error');
        }
      } catch (error) {
        this.addChatMessage('Failed to connect. Please check your connection.', 'error');
      }
    };

    sendBtn.addEventListener('click', sendMessage);
    input.addEventListener('keypress', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    // Auto-resize textarea
    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 120) + 'px';
    });

    // Enhancement buttons
    enhanceButtons.forEach(btn => {
      btn.addEventListener('click', async () => {
        const text = input.value.trim();
        if (!text) {
          this.showChatNotification('Please enter some text first!');
          return;
        }

        const action = btn.dataset.action;
        btn.classList.add('loading');
        
        try {
          const response = await chrome.runtime.sendMessage({
            action: 'processText',
            text: text,
            type: action
          });
          
          if (response.success) {
            input.value = response.result;
            input.dispatchEvent(new Event('input')); // Trigger resize
          } else {
            this.showChatNotification('Failed to enhance text.');
          }
        } catch (error) {
          this.showChatNotification('Connection error. Please try again.');
        }
        
        btn.classList.remove('loading');
      });
    });
  }

  addChatMessage(message, type) {
    const messagesContainer = this.floatingChatbox.querySelector('.dobby-chatbox-messages');
    const messageEl = document.createElement('div');
    messageEl.className = `dobby-chat-message dobby-chat-${type}`;
    
    if (type === 'user') {
      messageEl.innerHTML = `<span class="dobby-chat-label">You:</span> ${message}`;
    } else if (type === 'dobby') {
      messageEl.innerHTML = `<span class="dobby-chat-label">Dobby:</span> ${message}`;
    } else {
      messageEl.innerHTML = message;
    }
    
    messagesContainer.appendChild(messageEl);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
  }

  showChatNotification(message) {
    const notification = document.createElement('div');
    notification.className = 'dobby-chat-notification';
    notification.textContent = message;
    this.floatingChatbox.querySelector('.dobby-chatbox').appendChild(notification);
    
    setTimeout(() => {
      notification.remove();
    }, 3000);
  }

  removeFloatingChatbox() {
    if (this.floatingChatbox) {
      this.floatingChatbox.remove();
      this.floatingChatbox = null;
    }
  }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new DobbyContentManager();
  });
} else {
  new DobbyContentManager();
}

