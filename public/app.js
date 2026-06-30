const messagesEl = document.getElementById('messages');
const debugOutputEl = document.getElementById('debug-output');
const queryInputEl = document.getElementById('query-input');
const composerEl = document.getElementById('composer');
const sendButtonEl = document.getElementById('send-button');
const statusPillEl = document.getElementById('status-pill');
const quickActionsEl = document.getElementById('quick-actions');
const messageTemplate = document.getElementById('message-template');

function appendMessage(role, text, meta = '') {
  const node = messageTemplate.content.firstElementChild.cloneNode(true);
  node.classList.add(role);
  node.querySelector('.message-meta').textContent = meta || (role === 'user' ? 'You' : 'TaskBridge');
  node.querySelector('.message-text').textContent = text;
  messagesEl.appendChild(node);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return node;
}

function setLoadingState(isLoading) {
  sendButtonEl.disabled = isLoading;
  queryInputEl.disabled = isLoading;
  statusPillEl.textContent = isLoading ? 'Processing query...' : 'Ready';
}

function renderDebug(payload) {
  debugOutputEl.textContent = JSON.stringify(payload, null, 2);
}

async function checkHealth() {
  try {
    const response = await fetch('/api/health');
    const payload = await response.json();
    if (payload.ok) {
      statusPillEl.textContent = payload.mcpReady
        ? `Ready with ${payload.model}`
        : `Model ready, MCP disconnected`;
    } else {
      statusPillEl.textContent = 'Health check returned an error';
    }
  } catch (error) {
    statusPillEl.textContent = `Backend unavailable: ${error.message}`;
  }
}

async function submitQuery(query) {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return;
  }

  appendMessage('user', trimmedQuery, 'User');
  setLoadingState(true);
  renderDebug({ status: 'Routing request...' });

  try {
    const response = await fetch('/api/query', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: trimmedQuery }),
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || 'Request failed.');
    }

    appendMessage('assistant', payload.answer || 'No answer returned.', payload.decision || 'assistant');
    renderDebug(payload);
  } catch (error) {
    appendMessage('assistant', `Error: ${error.message}`, 'System');
    renderDebug({ error: error.message });
  } finally {
    setLoadingState(false);
    queryInputEl.value = '';
    queryInputEl.focus();
  }
}

composerEl.addEventListener('submit', (event) => {
  event.preventDefault();
  submitQuery(queryInputEl.value);
});

queryInputEl.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submitQuery(queryInputEl.value);
  }
});

quickActionsEl.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-query]');
  if (!button) {
    return;
  }
  queryInputEl.value = button.dataset.query || '';
  submitQuery(queryInputEl.value);
});

appendMessage('assistant', 'Ask a question to see routing, tool execution, and direct reasoning in action.', 'TaskBridge');
checkHealth();
