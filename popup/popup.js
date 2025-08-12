// Dobby Writer Popup Script
class DobbyPopup {
  constructor() {
    this.currentTab = null;
    this.settings = {
      useCustomApi: false,
      customApiKey: '',
      disabledSites: [],
      enabledGlobally: true
    };
    this.stats = {
      textsProcessed: 0,
      wordsProcessed: 0
    };
    this.init();
  }

  async init() {
    await this.loadSettings();
    await this.loadStats();
    await this.getCurrentTab();
    this.setupEventListeners();
    this.updateUI();
    this.updateSiteToggle();
    this.updateGlobalToggle();
  }

  async loadSettings() {
    try {
      const result = await chrome.storage.sync.get([
        'useCustomApi', 'customApiKey', 'disabledSites', 'enabledGlobally'
      ]);
      this.settings = { ...this.settings, ...result };
    } catch (error) {
      console.error('Failed to load settings:', error);
    }
  }

  async loadStats() {
    try {
      const result = await chrome.storage.local.get(['textsProcessed', 'wordsProcessed']);
      this.stats = { ...this.stats, ...result };
    } catch (error) {
      console.error('Failed to load stats:', error);
    }
  }

  async getCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      this.currentTab = tab;
    } catch (error) {
      console.error('Failed to get current tab:', error);
    }
  }

  setupEventListeners() {
    // Global toggle
    const globalToggle = document.getElementById('globalToggle');
    globalToggle.addEventListener('change', (e) => this.handleGlobalToggle(e));

    // Site toggle
    const siteToggle = document.getElementById('siteToggle');
    siteToggle.addEventListener('change', (e) => this.handleSiteToggle(e));

    // Quick action buttons - updated selector for compact buttons
    document.querySelectorAll('.action-btn-compact').forEach(btn => {
      btn.addEventListener('click', (e) => this.handleQuickAction(e));
    });

    // Header buttons
    document.getElementById('openOptions').addEventListener('click', () => this.openOptionsPage());
    document.getElementById('helpBtn').addEventListener('click', () => this.showHelp());
  }

  updateUI() {
    // Update stats
    document.getElementById('textsProcessed').textContent = this.stats.textsProcessed;
    document.getElementById('wordsProcessed').textContent = this.stats.wordsProcessed;

    // Update status
    this.updateStatus();
  }

  async updateSiteToggle() {
    const siteToggle = document.getElementById('siteToggle');
    const currentSiteEl = document.getElementById('currentSite');
    
    if (this.currentTab) {
      const hostname = new URL(this.currentTab.url).hostname;
      currentSiteEl.textContent = hostname;
      
      const isEnabled = !this.settings.disabledSites.includes(hostname);
      siteToggle.checked = isEnabled;
    } else {
      currentSiteEl.textContent = 'Unknown';
      siteToggle.checked = false;
    }
  }

  async handleSiteToggle(e) {
    const isEnabled = e.target.checked;
    const hostname = new URL(this.currentTab.url).hostname;
    
    if (isEnabled) {
      // Remove from disabled sites
      this.settings.disabledSites = this.settings.disabledSites.filter(site => site !== hostname);
    } else {
      // Add to disabled sites
      if (!this.settings.disabledSites.includes(hostname)) {
        this.settings.disabledSites.push(hostname);
      }
    }
    
    await this.saveSettings();
    this.showNotification(isEnabled ? 'Dobby enabled for this site' : 'Dobby disabled for this site');
    
    // Refresh the current page to apply the change
    try {
      await chrome.tabs.reload(this.currentTab.id);
    } catch (error) {
      console.error('Failed to refresh page:', error);
    }
  }

  async handleGlobalToggle(e) {
    const isEnabled = e.target.checked;
    
    try {
      await chrome.storage.sync.set({ enabledGlobally: isEnabled });
      this.settings.enabledGlobally = isEnabled;
      
      // Update site toggle
      const siteToggle = document.getElementById('siteToggle');
      siteToggle.disabled = !isEnabled;
      
      if (!isEnabled) {
        siteToggle.checked = false;
      }
      
      // Notify all tabs about the change
      const tabs = await chrome.tabs.query({});
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, {
          action: 'globalToggleChanged',
          enabled: isEnabled
        }).catch(() => {}); // Ignore errors for tabs without content script
      });
      
      this.updateStatus(isEnabled ? 'Enabled globally' : 'Disabled globally');
    } catch (error) {
      console.error('Failed to update global toggle:', error);
      e.target.checked = !isEnabled; // Revert on error
    }
  }

  async handleQuickAction(e) {
    const action = e.currentTarget.dataset.action;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    // Check if extension is enabled
    if (!this.settings.enabledGlobally) {
      this.updateStatus('Extension is disabled globally', 'warning');
      return;
    }
    
    const hostname = new URL(tab.url).hostname;
    if (this.settings.disabledSites.includes(hostname)) {
      this.updateStatus('Extension is disabled for this site', 'warning');
      return;
    }
    
    // Send message to content script
    chrome.tabs.sendMessage(tab.id, {
      action: 'getSelectedText'
    }, (response) => {
      if (chrome.runtime.lastError) {
        this.updateStatus('Please refresh the page', 'error');
        return;
      }
      
      if (response && response.text) {
        chrome.tabs.sendMessage(tab.id, {
          action: 'showDobbyPopup',
          text: response.text,
          quickAction: action
        });
        window.close(); // Close popup after triggering action
      } else {
        this.updateStatus('Please select some text first', 'warning');
      }
    });
  }

  async updateStats(text) {
    this.stats.textsProcessed++;
    this.stats.wordsProcessed += text.split(/\s+/).length;
    
    await chrome.storage.local.set({
      textsProcessed: this.stats.textsProcessed,
      wordsProcessed: this.stats.wordsProcessed
    });
    
    this.updateUI();
  }

  async saveSettings() {
    try {
      await chrome.storage.sync.set(this.settings);
    } catch (error) {
      console.error('Failed to save settings:', error);
    }
  }

  openOptionsPage() {
    chrome.runtime.openOptionsPage();
  }

  showHelp() {
    const helpText = `
Dobby Writer - Quick Help:

How to Use:
1. Select text on any webpage
2. Press Tab key or right click and select "Dobby Writer" to open popup
3. Choose an action or use custom instructions
4. Copy the improved text

Quick Actions:
✨ Improve: Enhance clarity and engagement
📝 Expand: Add detail and context  
✂️ Shorten: Condense while keeping meaning
🎭 Change Tone: Make more professional
📋 Bullet Points: Convert to organized lists
🍝 Copy-Pasta: Rewrite naturally

AI Chatbox:
• Click floating Dobby button (bottom-right)
• Chat with AI or enhance text

Features:
• Global toggle: Enable/disable everywhere
• Site toggle: Control per website
• Custom API: Use your own Fireworks AI key
    `;
    
    alert(helpText);
  }

  updateStatus() {
    const statusIndicator = document.getElementById('statusIndicator');
    const statusText = statusIndicator.querySelector('.status-text');
    const statusDot = statusIndicator.querySelector('.status-dot');
    
    if (this.settings.useCustomApi && !this.settings.customApiKey) {
      statusText.textContent = 'API Key Required';
      statusDot.style.background = '#ffc107';
    } else {
      statusText.textContent = 'Ready';
      statusDot.style.background = '#28a745';
    }
  }

  showNotification(message, type = 'info') {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.style.cssText = `
      position: fixed;
      top: 10px;
      right: 10px;
      background: ${type === 'error' ? '#dc3545' : type === 'warning' ? '#ffc107' : '#28a745'};
      color: white;
      padding: 8px 12px;
      border-radius: 4px;
      font-size: 12px;
      z-index: 1000;
      animation: slideIn 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    
    // Remove after 3 seconds
    setTimeout(() => {
      notification.style.animation = 'slideOut 0.3s ease';
      setTimeout(() => notification.remove(), 300);
    }, 3000);
  }

  updateGlobalToggle() {
    const globalToggle = document.getElementById('globalToggle');
    globalToggle.checked = this.settings.enabledGlobally !== false;
    
    // Update site toggle based on global state
    const siteToggle = document.getElementById('siteToggle');
    siteToggle.disabled = !globalToggle.checked;
    
    if (!globalToggle.checked) {
      siteToggle.checked = false;
    }
  }
}

// Add notification animations
const style = document.createElement('style');
style.textContent = `
  @keyframes slideIn {
    from { transform: translateX(100%); opacity: 0; }
    to { transform: translateX(0); opacity: 1; }
  }
  
  @keyframes slideOut {
    from { transform: translateX(0); opacity: 1; }
    to { transform: translateX(100%); opacity: 0; }
  }
`;
document.head.appendChild(style);

// Initialize popup when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new DobbyPopup();
});

