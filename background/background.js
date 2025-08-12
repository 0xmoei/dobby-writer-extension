// Dobby Writer Background Script
class DobbyAPI {
  constructor() {
    this.defaultApiKey = '';
    this.model = 'accounts/sentientfoundation-serverless/models/dobby-mini-unhinged-plus-llama-3-1-8b';
    this.endpoint = 'https://api.fireworks.ai/inference/v1/chat/completions';
    this.chatHistory = [];
  }

  async getApiKey() {
    const result = await chrome.storage.sync.get(['customApiKey', 'useCustomApi']);
    if (result.useCustomApi && result.customApiKey) {
      return result.customApiKey;
    }
    return this.defaultApiKey;
  }

  async callAPI(messages, maxTokens = 1242) {
    const apiKey = await this.getApiKey();
    if (!apiKey) {
      throw new Error('No API key configured. Open Dobby Settings and enter your Fireworks AI API key.');
    }
    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: maxTokens,
          top_p: 1,
          top_k: 40,
          presence_penalty: 0,
          frequency_penalty: 0,
          temperature: 0.6,
          messages: messages
        })
      });

      if (!response.ok) {
        throw new Error(`API call failed: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      return data.choices[0].message.content;
    } catch (error) {
      console.error('Dobby API Error:', error);
      throw error;
    }
  }

  async improveText(text, action, customPrompt = null) {
    let systemPrompt = `You are Dobby, a helpful AI writing assistant. Always respond in English. Write in simple, natural, human language. Do not use asterisks, em dashes, en dashes, or quotation marks for formatting. Use simple hyphens (-) instead of dashes. Keep your response conversational and easy to read. Avoid any special symbols or formatting that looks artificial or AI-generated.`;
    let userPrompt;

    switch (action) {
      case 'improve':
        userPrompt = `Please improve the following text by making it clearer, more engaging, and better written while maintaining its original meaning:\n\n${text}`;
        break;
      case 'expand':
        userPrompt = `Please expand the following text by adding more detail, context, and depth while maintaining its core message:\n\n${text}`;
        break;
      case 'shorten':
        userPrompt = `Please shorten the following text while keeping all the important information and maintaining clarity:\n\n${text}`;
        break;
      case 'tone':
        userPrompt = `Please rewrite the following text with a more professional and engaging tone:\n\n${text}`;
        break;
      case 'bullets':
        userPrompt = `Please convert the following text into clear, well-organized bullet points. Use simple hyphens (-) for bullets, not special characters:\n\n${text}`;
        break;
      case 'copy-pasta':
        userPrompt = `Please rewrite the following text as if another human is writing it naturally. Change the wording, sentence structure, and phrasing while keeping the exact same meaning and information. Make it sound fresh and original but convey identical content:\n\n${text}`;
        break;
      case 'custom':
        userPrompt = `${customPrompt}\n\nText to work with:\n${text}`;
        break;
      default:
        userPrompt = `Please improve the following text:\n\n${text}`;
    }

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    return await this.callAPI(messages);
  }

  async chatWithDobby(message) {
    const systemPrompt = `You are Dobby, a helpful AI assistant. Be conversational, friendly, and helpful. Write in simple, natural language without using special formatting symbols like asterisks, em dashes, or quotation marks. Use regular hyphens (-) instead of dashes. Keep your responses clear and easy to read.`;
    
    // Add user message to history
    this.chatHistory.push({ role: 'user', content: message });
    
    // Keep only last 10 messages to avoid token limits
    if (this.chatHistory.length > 10) {
      this.chatHistory = this.chatHistory.slice(-10);
    }
    
    const messages = [
      { role: 'system', content: systemPrompt },
      ...this.chatHistory
    ];
    
    const response = await this.callAPI(messages);
    
    // Add assistant response to history
    this.chatHistory.push({ role: 'assistant', content: response });
    
    return response;
  }
}

// Initialize Dobby API
const dobbyAPI = new DobbyAPI();

// Handle messages from content scripts
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'processText') {
    dobbyAPI.improveText(
      request.text,
      request.type,
      request.customPrompt
    ).then(result => {
      sendResponse({ success: true, result });
    }).catch(error => {
      sendResponse({ success: false, error: error.message });
    });
    return true; // Keep channel open for async response
  }
  
  if (request.action === 'chatWithDobby') {
    dobbyAPI.chatWithDobby(request.message)
      .then(result => {
        sendResponse({ success: true, result });
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }

  if (request.action === 'checkSettings') {
    chrome.storage.sync.get([
      'disabledSites', 
      'language', 
      'enabledGlobally',
      'chatboxEnabled'
    ], (settings) => {
      sendResponse({
        disabledSites: settings.disabledSites || [],
        language: settings.language || 'English',
        enabledGlobally: settings.enabledGlobally !== false,
        chatboxEnabled: settings.chatboxEnabled !== false
      });
    });
    return true;
  }
});

// Context menu for selected text
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'dobbyImprove',
    title: 'Improve with Dobby',
    contexts: ['selection']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'dobbyImprove' && info.selectionText) {
    chrome.tabs.sendMessage(tab.id, {
      action: 'showDobbyPopup',
      text: info.selectionText
    });
  }
});

