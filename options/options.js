// Dobby Writer Options Page Script
class DobbyOptions {
  constructor() {
    this.settings = {
      useCustomApi: false,
      customApiKey: '',
      disabledSites: [],
      enabledGlobally: true,
      chatboxEnabled: true,
      maxTextLength: 5000,
      requestTimeout: 30,
      debugMode: false
    };
    this.stats = {
      textsProcessed: 0,
      wordsProcessed: 0,
      timeSaved: 0,
      favoriteAction: 'improve'
    };
    this.init();
  }

  async init() {
    await this.loadSettings();
    await this.loadStats();
    this.setupEventListeners();
    this.updateUI();
    this.checkApiStatus();
  }

  async loadSettings() {
    try {
      const result = await chrome.storage.sync.get(Object.keys(this.settings));
      this.settings = { ...this.settings, ...result };
    } catch (error) {
      console.error('Failed to load settings:', error);
      this.showToast('Failed to load settings', 'error');
    }
  }

  async loadStats() {
    try {
      const result = await chrome.storage.local.get(Object.keys(this.stats));
      this.stats = { ...this.stats, ...result };
    } catch (error) {
      console.error('Failed to load stats:', error);
    }
  }

  setupEventListeners() {
    // API Configuration
    document.getElementById('apiSource').addEventListener('change', (e) => this.handleApiSourceChange(e));
    document.getElementById('customApiKey').addEventListener('input', (e) => this.handleApiKeyChange(e));
    document.getElementById('testApiBtn').addEventListener('click', () => this.testApiConnection());
    document.getElementById('toggleApiKey').addEventListener('click', () => this.toggleApiKeyVisibility());

    // Features
    document.getElementById('chatboxToggle').addEventListener('change', (e) => this.handleChatboxToggle(e));

    // Site Management
    document.getElementById('globalToggle').addEventListener('change', (e) => this.handleGlobalToggle(e));
    document.getElementById('addSiteBtn').addEventListener('click', () => this.addDisabledSite());
    document.getElementById('newSiteInput').addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.addDisabledSite();
    });

    // Statistics
    document.getElementById('resetStatsBtn').addEventListener('click', () => this.resetStatistics());
    document.getElementById('exportStatsBtn').addEventListener('click', () => this.exportData());

    // Footer Actions
    document.getElementById('saveBtn').addEventListener('click', () => this.saveSettings());
    document.getElementById('resetBtn').addEventListener('click', () => this.resetToDefaults());

    // Footer Links
    document.getElementById('helpLink').addEventListener('click', (e) => { e.preventDefault(); this.showHelp(); });
    document.getElementById('privacyLink').addEventListener('click', (e) => { e.preventDefault(); this.showPrivacy(); });
  }

  updateUI() {
    // API Configuration
    document.getElementById('apiSource').value = this.settings.useCustomApi ? 'custom' : 'default';
    document.getElementById('customApiKey').value = this.settings.customApiKey || '';
    this.updateApiKeyVisibility();

    // Features
    document.getElementById('chatboxToggle').checked = this.settings.chatboxEnabled !== false;

    // Site Management
    document.getElementById('globalToggle').checked = this.settings.enabledGlobally !== false;
    this.updateDisabledSitesList();

    // Statistics
    this.updateStatistics();
  }

  updateStatistics() {
    document.getElementById('totalTexts').textContent = this.stats.textsProcessed;
    document.getElementById('totalWords').textContent = this.stats.wordsProcessed;
    document.getElementById('timeSaved').textContent = Math.round(this.stats.textsProcessed * 2.5); // Estimate
    document.getElementById('favoriteAction').textContent = this.stats.favoriteAction || 'improve';
  }

  handleApiSourceChange(e) {
    const useCustom = e.target.value === 'custom';
    this.settings.useCustomApi = useCustom;
    this.updateApiKeyVisibility();
    
    if (!useCustom) {
      this.checkApiStatus();
    }
  }

  handleApiKeyChange(e) {
    this.settings.customApiKey = e.target.value;
    // Test API key on change if not empty
    if (e.target.value.trim()) {
      clearTimeout(this.apiKeyTimeout);
      this.apiKeyTimeout = setTimeout(() => {
        this.testApiConnection();
      }, 1000);
    }
  }

  updateApiKeyVisibility() {
    const customSection = document.getElementById('customApiSection');
    customSection.style.display = this.settings.useCustomApi ? 'block' : 'none';
  }

  toggleApiKeyVisibility() {
    const input = document.getElementById('customApiKey');
    const button = document.getElementById('toggleApiKey');
    
    if (input.type === 'password') {
      input.type = 'text';
      button.textContent = '🙈';
    } else {
      input.type = 'password';
      button.textContent = '👁️';
    }
  }

  handleChatboxToggle(e) {
    this.settings.chatboxEnabled = e.target.checked;
    this.showToast('Chatbox setting updated', 'success');
  }

  async handleGlobalToggle(e) {
    this.settings.enabledGlobally = e.target.checked;
    
    // Save immediately for global toggle
    try {
      await chrome.storage.sync.set({ enabledGlobally: this.settings.enabledGlobally });
      
      // Notify all tabs about the change
      const tabs = await chrome.tabs.query({});
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, {
          action: 'globalToggleChanged',
          enabled: this.settings.enabledGlobally
        }).catch(() => {}); // Ignore errors for tabs without content script
      });
      
      this.showToast(
        this.settings.enabledGlobally ? 'Dobby enabled globally' : 'Dobby disabled globally',
        'success'
      );
    } catch (error) {
      console.error('Failed to update global toggle:', error);
      e.target.checked = !e.target.checked; // Revert on error
      this.showToast('Failed to update global setting', 'error');
    }
  }

  async testApiConnection() {
    const btn = document.getElementById('testApiBtn');
    const originalText = btn.textContent;
    btn.textContent = 'Testing...';
    btn.disabled = true;

    try {
      const apiKey = (this.settings.customApiKey || '').trim();
      
      if (!apiKey) {
        throw new Error('No API key provided');
      }

      const response = await fetch('https://api.fireworks.ai/inference/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'accounts/sentientfoundation-serverless/models/dobby-mini-unhinged-plus-llama-3-1-8b',
          max_tokens: 10,
          messages: [{ role: 'user', content: 'Test' }]
        })
      });

      if (response.ok) {
        this.updateApiStatus('Connected', 'success');
        this.showToast('API connection successful!', 'success');
      } else {
        throw new Error(`API returned ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      this.updateApiStatus('Connection Failed', 'error');
      this.showToast(`API test failed: ${error.message}`, 'error');
    }

    btn.textContent = originalText;
    btn.disabled = false;
  }

  updateApiStatus(text, type) {
    const statusText = document.querySelector('#apiStatus .status-text');
    const statusDot = document.querySelector('#apiStatus .status-dot');
    
    statusText.textContent = text;
    statusDot.style.background = type === 'success' ? '#28a745' : type === 'error' ? '#dc3545' : '#ffc107';
  }

  async checkApiStatus() {
    if (!(this.settings.customApiKey && this.settings.customApiKey.trim().length)) {
      this.updateApiStatus('API Key Required', 'warning');
    } else {
      this.updateApiStatus('Ready', 'success');
    }
  }

  updateDisabledSitesList() {
    const container = document.getElementById('disabledSitesList');
    container.innerHTML = '';

    if (this.settings.disabledSites.length === 0) {
      container.innerHTML = '<p style="color: #6c757d; text-align: center; padding: 20px;">No disabled sites</p>';
      return;
    }

    this.settings.disabledSites.forEach(site => {
      const siteItem = document.createElement('div');
      siteItem.className = 'site-item';
      siteItem.innerHTML = `
        <span class="site-url">${site}</span>
        <button class="remove-site-btn" onclick="dobbyOptions.removeDisabledSite('${site}')">Remove</button>
      `;
      container.appendChild(siteItem);
    });
  }

  addDisabledSite() {
    const input = document.getElementById('newSiteInput');
    const site = input.value.trim().toLowerCase();
    
    if (!site) {
      this.showToast('Please enter a website URL', 'warning');
      return;
    }

    // Clean up the URL
    const cleanSite = site.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    
    if (this.settings.disabledSites.includes(cleanSite)) {
      this.showToast('Site already in the list', 'warning');
      return;
    }

    this.settings.disabledSites.push(cleanSite);
    this.updateDisabledSitesList();
    input.value = '';
    this.showToast(`Added ${cleanSite} to disabled sites`, 'success');
  }

  removeDisabledSite(site) {
    this.settings.disabledSites = this.settings.disabledSites.filter(s => s !== site);
    this.updateDisabledSitesList();
    this.showToast(`Removed ${site} from disabled sites`, 'success');
  }

  handleSettingChange(key, value) {
    this.settings[key] = value;
    // Auto-save on change
    this.saveSettings(false);
  }

  async saveSettings() {
    try {
      await chrome.storage.sync.set(this.settings);
      this.showToast('Settings saved successfully!', 'success');
    } catch (error) {
      console.error('Failed to save settings:', error);
      this.showToast('Failed to save settings', 'error');
    }
  }

  async resetToDefaults() {
    if (!confirm('Are you sure you want to reset all settings to defaults?')) {
      return;
    }

    this.settings = {
      useCustomApi: false,
      customApiKey: '',
      disabledSites: [],
      enabledGlobally: true,
      chatboxEnabled: true,
      maxTextLength: 5000,
      requestTimeout: 30,
      debugMode: false
    };

    await this.saveSettings();
    this.updateUI();
  }

  async resetStatistics() {
    if (!confirm('Are you sure you want to reset all statistics? This cannot be undone.')) {
      return;
    }

    const defaultStats = {
      textsProcessed: 0,
      wordsProcessed: 0,
      timeSaved: 0,
      favoriteAction: 'improve'
    };

    this.stats = defaultStats;
    await chrome.storage.local.set(defaultStats);
    this.updateUI();
    this.showToast('Statistics reset successfully', 'success');
  }

  exportStatistics() {
    const data = {
      settings: this.settings,
      statistics: this.stats,
      exportDate: new Date().toISOString()
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `dobby-writer-data-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    this.showToast('Data exported successfully', 'success');
  }

  showHelp() {
    const helpContent = `
Dobby Writer - AI Writing Assistant

How to Use:
1. Select text on any webpage
2. Press Tab key or right click and select "Dobby Writer" to open popup
3. Choose an action (Improve, Expand, Shorten, etc.)
4. Copy the improved text or use custom instructions

Quick Actions from Extension Icon:
• Click the extension icon in toolbar for quick access
• Use the compact action buttons for fast improvements

AI Chatbox:
• Click the floating Dobby button (bottom-right)
• Chat freely or enhance text with integrated tools
• Toggle on/off in Settings > Features

Settings:
• Global Toggle: Enable/disable across all websites
• Chatbox: Turn floating chat on/off
• API: Use default Dobby API or custom Fireworks AI key
• Site Management: Control per-website access

Note: Popup only appears when Tab is pressed (not on text selection)
Closing popup with X keeps it closed until Tab is pressed again.
    `;
    
    alert(helpContent);
  }



  showPrivacy() {
    const privacyInfo = `
Dobby Writer Privacy Policy

Data Collection:
• We only store your settings locally in your browser
• No personal data is sent to our servers
• Text processing is done via Fireworks AI API

Data Usage:
• Settings are stored locally using Chrome's storage API
• Statistics are kept locally for your reference
• API calls include only the text you choose to improve

Data Security:
• All data remains on your device
• API communications are encrypted
• No tracking or analytics

For questions about privacy, please contact us.
    `;
    
    alert(privacyInfo);
  }

  showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    container.appendChild(toast);
    
    setTimeout(() => {
      toast.style.animation = 'slideInToast 0.3s ease reverse';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }
}

// Global reference for inline event handlers
let dobbyOptions;

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  dobbyOptions = new DobbyOptions();
});


