// ===== DOM REFS =====
const chatArea = document.getElementById('chatArea');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const suggestionLayer = document.getElementById('suggestionLayer');
const suggestionCard = document.getElementById('suggestionCard');
const statusTime = document.getElementById('statusTime');

// ===== STATE =====
let currentSuggestion = null;  // 'file' | 'time' | null
let demoPhase = 1;             // 1 = file scenario, 2 = time scenario
let scenarioOneDone = false;

// ===== INIT =====
function init() {
  updateStatusTime();
  setInterval(updateStatusTime, 30000);
  loadPresetMessages();
  messageInput.addEventListener('input', onInputChange);
  messageInput.addEventListener('keydown', onKeyDown);
  sendBtn.addEventListener('click', sendCurrentMessage);
  suggestionCard.addEventListener('click', onSuggestionTap);
  addResetButton();
}

function updateStatusTime() {
  const now = new Date();
  let h = now.getHours();
  const m = String(now.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? '' : '';
  statusTime.textContent = `${h > 12 ? h - 12 : h || 12}:${m}`;
}

// ===== PRESET MESSAGES =====
function loadPresetMessages() {
  const presets = [
  { type: 'received', text: "Hey! Could you put together the quarterly report again?", time: '9:23 AM' },
  { type: 'sent',     text: "Wait, didn’t I already make this file earlier?", time: '9:25 AM' },
  { type: 'received', text: "Oh right, but we need the updated version now", time: '9:26 AM' },
  { type: 'sent',     text: "Got it… I’ll redo it, give me a few minutes 👍", time: '9:28 AM' },
];
  presets.forEach((m, i) => {
    addMessage(m.type, m.text, m.time, i * 60);
  });
}

// ===== ADD MESSAGE =====
function addMessage(type, text, time, delay = 0) {
  setTimeout(() => {
    const group = document.createElement('div');
    group.className = `message-group ${type}`;
    group.innerHTML = `
      <div class="message-bubble"><p>${text}</p></div>
      <span class="message-time">${time || getCurrentTime()}</span>
    `;
    chatArea.appendChild(group);
    scrollToBottom();
  }, delay);
}

function addFileMessage(delay = 0) {
  setTimeout(() => {
    const group = document.createElement('div');
    group.className = 'message-group sent';
    group.innerHTML = `
      <div class="message-bubble">
        <p>updated report</p>
        <div class="file-attachment">
          <div class="file-icon"></div>
          <div class="file-details">
            <span class="file-name">report.pdf</span>
            <span class="file-size">2.4 MB · PDF Document</span>
          </div>
        </div>
      </div>
      <span class="message-time">${getCurrentTime()}</span>
    `;
    chatArea.appendChild(group);
    scrollToBottom();
  }, delay);
}

function addTypingIndicator() {
  const el = document.createElement('div');
  el.className = 'message-group received';
  el.id = 'typingIndicator';
  el.innerHTML = `<div class="typing-indicator"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div>`;
  chatArea.appendChild(el);
  scrollToBottom();
  return el;
}

function removeTypingIndicator() {
  const el = document.getElementById('typingIndicator');
  if (el) el.remove();
}

// ===== INPUT HANDLING =====
function onInputChange() {
  const val = messageInput.value.trim().toLowerCase();
  sendBtn.disabled = messageInput.value.trim().length === 0;
  detectSuggestion(val);
}

function onKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendCurrentMessage();
  }
}

function sendCurrentMessage() {
  const text = messageInput.value.trim();
  if (!text) return;
  addMessage('sent', escapeHtml(text));
  messageInput.value = '';
  sendBtn.disabled = true;
  hideSuggestion();
  currentSuggestion = null;

  // After sending in phase 1, trigger phase 2
  if (!scenarioOneDone) {
    scenarioOneDone = true;
    triggerPhaseTwo();
  }
}

// ===== SUGGESTION ENGINE =====
function detectSuggestion(input) {
  if (!input) { hideSuggestion(); currentSuggestion = null; return; }

  // Case 1: File suggestion
  if (input.includes('report') && !scenarioOneDone) {
    if (currentSuggestion !== 'file') {
      currentSuggestion = 'file';
      showFileSuggestion();
    }
    return;
  }

  // Case 2: Time suggestion
  if (input.includes('busy at 4') || input.includes('busy at 4pm')) {
    if (currentSuggestion !== 'time') {
      currentSuggestion = 'time';
      showTimeSuggestion();
    }
    return;
  }

  // No match — hide
  if (currentSuggestion) {
    hideSuggestion();
    currentSuggestion = null;
  }
}

function showFileSuggestion() {
  suggestionCard.innerHTML = `
    <div class="sg-icon file">📄</div>
    <div class="sg-content">
      <div class="sg-title">Attach: report.pdf</div>
      <div class="sg-subtitle">Recently edited file</div>
    </div>
    <div class="sg-action">Tap to attach</div>
  `;
  showSuggestionLayer();
}

function showTimeSuggestion() {
  suggestionCard.innerHTML = `
    <div class="sg-icon time">🕒</div>
    <div class="sg-content">
      <div class="sg-title">Suggest: 6–7pm available</div>
      <div class="sg-subtitle">Based on your calendar</div>
    </div>
    <div class="sg-action">Tap to add</div>
  `;
  showSuggestionLayer();
}

function showSuggestionLayer() {
  suggestionLayer.classList.add('visible');
}

function hideSuggestion() {
  suggestionLayer.classList.remove('visible');
}

// ===== SUGGESTION TAP =====
function onSuggestionTap() {
  // Haptic-like feedback animation
  suggestionCard.classList.add('tapped');
  setTimeout(() => suggestionCard.classList.remove('tapped'), 300);

  if (currentSuggestion === 'file') {
    handleFileSuggestion();
  } else if (currentSuggestion === 'time') {
    handleTimeSuggestion();
  }
}

function handleFileSuggestion() {
  hideSuggestion();
  messageInput.value = '';
  sendBtn.disabled = true;
  currentSuggestion = null;
  addFileMessage(200);
  scenarioOneDone = true;

  // Trigger phase 2 after a pause
  setTimeout(() => triggerPhaseTwo(), 2500);
}

function handleTimeSuggestion() {
  messageInput.value = 'im busy at 4, 6-7pm works for me';
  sendBtn.disabled = false;
  hideSuggestion();
  currentSuggestion = null;

  // Flash the input to draw attention
  messageInput.style.background = 'rgba(0,122,255,0.06)';
  setTimeout(() => { messageInput.style.background = ''; }, 600);
}

// ===== PHASE 2: Meeting scenario =====
function triggerPhaseTwo() {
  demoPhase = 2;

  // Show typing indicator, then Jane's message
  setTimeout(() => {
    addTypingIndicator();
    setTimeout(() => {
      removeTypingIndicator();
      addMessage('received', 'Thanks! Should we hold a meeting today 4pm?', getCurrentTime());
      // Focus input to invite user to type
      setTimeout(() => messageInput.focus(), 400);
    }, 1800);
  }, 800);
}

// ===== UTILITIES =====
function getCurrentTime() {
  const now = new Date();
  let h = now.getHours();
  const m = String(now.getMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h > 12 ? h - 12 : h || 12}:${m} ${ampm}`;
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    chatArea.scrollTop = chatArea.scrollHeight;
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function addResetButton() {
  const btn = document.createElement('button');
  btn.className = 'reset-btn';
  btn.textContent = '↻ Reset Demo';
  btn.onclick = () => location.reload();
  document.body.appendChild(btn);
}

// ===== LAUNCH =====
document.addEventListener('DOMContentLoaded', init);
